/**
 * Modified Nodal Analysis (MNA) transient circuit solver.
 *
 *  - Linear elements: R, C and L (trapezoidal companions; backward Euler after an edge)
 *  - Independent sources: V (with series resistance and optional current limit, own branch row), I
 *  - Nonlinear: Shockley diode with Zener breakdown, Ebers-Moll / Gummel-Poon-lite BJT
 *    with Early effect, square-law JFET / MOSFET channel, op-amp (saturating VCVS with
 *    output resistance)
 *  - Newton-Raphson with SPICE-style pn-junction voltage limiting
 *  - DC operating point with gmin- and source-stepping fall-backs
 *  - Fixed step transient with automatic step subdivision on non-convergence
 *  - Every accepted solution is checked against Kirchhoff's current law with the devices'
 *    own equations (kcl()), independently of the matrix that produced it
 *
 * Deliberate simplifications (see docs/SIMULATOR.md): 27 °C everywhere, no junction or diffusion
 * capacitance, no diode series resistance, no reverse breakdown except in Zeners.
 */
import type {
  SimDetail,
  Circuit,
  Element,
  KclReport,
  ProbeSpec,
  SimRequest,
  SimFailure,
  SimResult,
  Waveform,
  DiodeModel,
  FetModel,
} from "./types";
import { opampMacro } from "./models";

const VT = 0.025852; // thermal voltage @ 27C
const GMIN = 1e-12;
const NODE_GMIN = 1e-10; // 10 GΩ from every node to ground (insulation leakage): keeps floating nets solvable
const CAP_GMIN = 1e-12; // a capacitor's leakage in the DC operating point
const L_DC = 1e3; // an inductor's conductance in the DC operating point (S)
/** slope of a current-limited source beyond its limit (Ω): 12 V of overload adds 0.12 mA */
const R_LIMIT = 1e5;
/** Kirchhoff tolerance: 1 nA or a millionth of the largest branch current */
export const KCL_ABS = 1e-9;
export const KCL_REL = 1e-6;

export function sourceValue(w: Waveform, t: number): number {
  if (w.kind === "dc") return w.v;
  const ph = w.phase ?? 0;
  const x = 2 * Math.PI * w.freq * t + ph;
  switch (w.kind) {
    case "sine":
      return w.offset + w.amp * Math.sin(x);
    case "square": {
      const duty = w.duty ?? 0.5;
      // a step that ends exactly on an edge still belongs to the old level and the next one starts
      // with the new level: the response begins at the edge, and rounding does not decide
      let frac = (x / (2 * Math.PI) - 1e-7) % 1;
      if (frac < 0) frac += 1;
      return w.offset + (frac < duty ? w.amp : -w.amp);
    }
    case "triangle": {
      let frac = (x / (2 * Math.PI) + 0.25) % 1;
      if (frac < 0) frac += 1;
      // 0 at t=0 rising, like sine
      const tri = frac < 0.5 ? -1 + 4 * frac : 3 - 4 * frac;
      return w.offset + w.amp * tri;
    }
  }
}

/**
 * Source value used while solving: the DC operating point takes a periodic source at its
 * average (offset), so capacitors start near their steady-state charge. Taking the value at
 * t = 0 instead (e.g. +Vp for a square wave) pre-charges clamp capacitors to the full peak,
 * and a capacitor that can only discharge through a large resistor (the 1 MΩ of a biased
 * clamper) then needs far longer than the settle window to reach steady state.
 */
function srcAt(w: Waveform, t: number, mode: "dc" | "tran"): number {
  return mode === "dc" && w.kind !== "dc" ? w.offset : sourceValue(w, t);
}

function pnjlim(vnew: number, vold: number, vt: number, vcrit: number): number {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / vt;
      vnew = arg > 0 ? vold + vt * Math.log(arg) : vcrit;
    } else {
      vnew = vt * Math.log(Math.max(vnew / vt, 1e-30));
    }
  }
  return vnew;
}

/** limited exponential to avoid overflow */
function sexp(x: number): number {
  if (x > 80) return Math.exp(80) * (1 + (x - 80));
  return Math.exp(x);
}

interface DiodeEval {
  i: number;
  g: number;
}

function diodeEval(v: number, m: DiodeModel): DiodeEval {
  const nvt = m.n * VT;
  const e = sexp(v / nvt);
  let i = m.is * (e - 1) + GMIN * v;
  let g = (m.is * e) / nvt + GMIN;
  if (m.bv && m.bv > 0) {
    const ibv = m.ibv ?? 1e-3;
    const nbv = VT; // sharp knee
    const eb = sexp(-(v + m.bv) / nbv);
    i -= ibv * eb;
    g += (ibv * eb) / nbv;
  }
  return { i, g };
}

interface FetEval {
  /** current into the drain (polarity frame) */
  id: number;
  /** dId/dVd, dId/dVg, dId/dVs (polarity frame) */
  gd: number;
  gg: number;
  gs: number;
}

/** square law in the forward frame (vds >= 0): current and gm, gds */
function fetSq(m: FetModel, vgs: number, vds: number) {
  const vov = vgs - m.vto;
  if (vov <= 0) return { i: 0, gm: 0, gds: 0 };
  const cl = 1 + m.lambda * vds;
  if (vds < vov) {
    const q = vds * (2 * vov - vds);
    return { i: m.beta * q * cl, gm: 2 * m.beta * vds * cl, gds: m.beta * (2 * vov - 2 * vds) * cl + m.beta * q * m.lambda };
  }
  return { i: m.beta * vov * vov * cl, gm: 2 * m.beta * vov * cl, gds: m.beta * vov * vov * m.lambda };
}

/** channel current with drain and source swapping roles when vds < 0 */
function fetEval(m: FetModel, vgs: number, vds: number): FetEval {
  if (vds >= 0) {
    const r = fetSq(m, vgs, vds);
    return { id: r.i + GMIN * vds, gd: r.gds + GMIN, gg: r.gm, gs: -(r.gm + r.gds) - GMIN };
  }
  // reversed: the drain terminal acts as source
  const r = fetSq(m, vgs - vds, -vds);
  return { id: -r.i + GMIN * vds, gd: r.gm + r.gds + GMIN, gg: -r.gm, gs: -r.gds - GMIN };
}

/** Dense LU solve with partial pivoting, in place. Returns false if singular. */
function solveDense(A: Float64Array, b: Float64Array, n: number, x: Float64Array): boolean {
  for (let k = 0; k < n; k++) {
    let piv = k;
    let max = Math.abs(A[k * n + k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.abs(A[i * n + k]);
      if (v > max) {
        max = v;
        piv = i;
      }
    }
    if (max < 1e-30) return false;
    if (piv !== k) {
      for (let j = 0; j < n; j++) {
        const t = A[k * n + j];
        A[k * n + j] = A[piv * n + j];
        A[piv * n + j] = t;
      }
      const t = b[k];
      b[k] = b[piv];
      b[piv] = t;
    }
    const akk = A[k * n + k];
    for (let i = k + 1; i < n; i++) {
      const f = A[i * n + k] / akk;
      if (f === 0) continue;
      A[i * n + k] = 0;
      for (let j = k + 1; j < n; j++) A[i * n + j] -= f * A[k * n + j];
      b[i] -= f * b[k];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < n; j++) s -= A[i * n + j] * x[j];
    x[i] = s / A[i * n + i];
  }
  return true;
}

export class MnaSolver {
  readonly n: number; // unknowns
  readonly nodes: number; // non-ground nodes
  readonly els: Element[];
  private oaNodes = new Set<number>();
  private branchOf = new Map<string, number>();
  private A: Float64Array;
  private rhs: Float64Array;
  x: Float64Array;
  private xNew: Float64Array;
  /** per-element state: capacitor voltage, inductor current */
  private capV = new Map<string, number>();
  private capI = new Map<string, number>();
  private indI = new Map<string, number>();
  private indV = new Map<string, number>();
  /** integration method for the step being solved */
  private trap = false;
  /** junction voltages for limiting */
  private junc = new Map<string, number[]>();
  /** op-amp rails cache */
  private rails = new Map<string, [number, number]>();
  iterations = 0;
  private nonlinear: boolean;
  /** set during assemble when a junction voltage had to be limited */
  private limited = false;
  /** Newton iteration index within the current solve */
  private iterInNewton = 0;

  constructor(c: Circuit) {
    this.els = c.elements;
    this.nodes = c.nodeCount - 1;
    this.nonlinear = c.elements.some((e) => e.t === "D" || e.t === "Q" || e.t === "F" || e.t === "OA" || (e.t === "V" && !!e.ilim));
    let k = this.nodes;
    for (const e of c.elements) {
      if (e.t === "V" || e.t === "AM" || e.t === "OA") this.branchOf.set(e.id, k++);
      if (e.t === "OA" && e.int) this.oaNodes.add(e.int);
    }
    this.n = k;
    this.A = new Float64Array(k * k);
    this.rhs = new Float64Array(k);
    this.x = new Float64Array(k);
    this.xNew = new Float64Array(k);
    this.flowBuf = new Float64Array(c.elements.length + c.elements.filter((e) => e.t === "Q").length);
  }

  /** node voltage from a solution vector */
  private nv(x: Float64Array, node: number): number {
    return node === 0 ? 0 : x[node - 1];
  }

  private stampG(a: number, b: number, g: number) {
    const n = this.n,
      A = this.A;
    if (a) A[(a - 1) * n + (a - 1)] += g;
    if (b) A[(b - 1) * n + (b - 1)] += g;
    if (a && b) {
      A[(a - 1) * n + (b - 1)] -= g;
      A[(b - 1) * n + (a - 1)] -= g;
    }
  }

  /** current source injecting `i` into node a and drawing it from node b */
  private stampI(a: number, b: number, i: number) {
    if (a) this.rhs[a - 1] += i;
    if (b) this.rhs[b - 1] -= i;
  }

  private stampAt(row: number, colNode: number, v: number) {
    // row is a matrix row (0-based) ; colNode is a circuit node
    if (colNode) this.A[row * this.n + (colNode - 1)] += v;
  }

  /**
   * Stamp a nonlinear multi-terminal device.
   * I[i]: current flowing INTO the device at terminal i, J[i][j] = dI_i/dV_j
   */
  private stampNonlinear(nodes: number[], I: number[], J: number[][], V: number[]) {
    for (let i = 0; i < nodes.length; i++) {
      const ni = nodes[i];
      if (!ni) continue;
      let ieq = I[i];
      for (let j = 0; j < nodes.length; j++) {
        ieq -= J[i][j] * V[j];
        const nj = nodes[j];
        if (nj) this.A[(ni - 1) * this.n + (nj - 1)] += J[i][j];
      }
      this.rhs[ni - 1] -= ieq;
    }
  }

  private getJ(id: string, k: number): number[] {
    let j = this.junc.get(id);
    if (!j) {
      j = new Array(k).fill(0);
      this.junc.set(id, j);
    }
    return j;
  }

  /**
   * Assemble the linearised system around the current guess `x`.
   * mode: "dc" => capacitors open, inductors ~short
   */
  private assemble(x: Float64Array, t: number, dt: number, mode: "dc" | "tran", srcScale: number, gminExtra: number) {
    this.A.fill(0);
    this.rhs.fill(0);
    const n = this.n;
    for (let i = 0; i < this.nodes; i++) this.A[i * n + i] += NODE_GMIN + gminExtra;

    for (const e of this.els) {
      switch (e.t) {
        case "R":
          this.stampG(e.a, e.b, 1 / Math.max(e.r, 1e-6));
          break;
        case "C": {
          if (mode === "dc") {
            this.stampG(e.a, e.b, CAP_GMIN);
          } else {
            const vp = this.capV.get(e.id) ?? 0;
            if (this.trap) {
              const g = (2 * e.c) / dt;
              const ip = this.capI.get(e.id) ?? 0;
              this.stampG(e.a, e.b, g);
              this.stampI(e.a, e.b, g * vp + ip);
            } else {
              const g = e.c / dt;
              this.stampG(e.a, e.b, g);
              this.stampI(e.a, e.b, g * vp);
            }
          }
          break;
        }
        case "L": {
          if (mode === "dc") {
            this.stampG(e.a, e.b, L_DC);
          } else {
            const ip = this.indI.get(e.id) ?? 0;
            if (this.trap) {
              const g = dt / (2 * e.l);
              const vp = this.indV.get(e.id) ?? 0;
              this.stampG(e.a, e.b, g);
              this.stampI(e.a, e.b, -(ip + g * vp));
            } else {
              const g = dt / e.l;
              this.stampG(e.a, e.b, g);
              this.stampI(e.a, e.b, -ip);
            }
          }
          break;
        }
        case "V": {
          const k = this.branchOf.get(e.id)!;
          const val = srcAt(e.w, t, mode) * srcScale;
          this.stampAt(k, e.a, 1);
          this.stampAt(k, e.b, -1);
          if (e.a) this.A[(e.a - 1) * n + k] += 1;
          if (e.b) this.A[(e.b - 1) * n + k] -= 1;
          this.A[k * n + k] -= e.rs;
          this.rhs[k] = val;
          // beyond the limit the terminal voltage falls steeply with current: constant current
          const ib = x[k];
          if (e.ilim && Math.abs(ib) > e.ilim) {
            this.A[k * n + k] -= R_LIMIT;
            this.rhs[k] -= R_LIMIT * e.ilim * Math.sign(ib);
          }
          break;
        }
        case "AM": {
          const k = this.branchOf.get(e.id)!;
          this.stampAt(k, e.a, 1);
          this.stampAt(k, e.b, -1);
          if (e.a) this.A[(e.a - 1) * n + k] += 1;
          if (e.b) this.A[(e.b - 1) * n + k] -= 1;
          this.A[k * n + k] -= e.r ?? 1e-3; // shunt (burden) resistance
          break;
        }
        case "I": {
          const val = srcAt(e.w, t, mode) * srcScale;
          this.stampI(e.b, e.a, val);
          break;
        }
        case "D": {
          const m = e.m;
          const v = this.nv(x, e.a) - this.nv(x, e.k);
          const st = this.getJ(e.id, 2);
          const nvt = m.n * VT;
          const vcrit = nvt * Math.log(nvt / (Math.SQRT2 * m.is));
          let vl = pnjlim(v, st[0], nvt, vcrit);
          if (m.bv && m.bv > 0) {
            // limit in breakdown direction too
            const u = -(vl + m.bv);
            const uo = -(st[0] + m.bv);
            const ul = pnjlim(u, uo, VT, VT * Math.log(VT / (Math.SQRT2 * (m.ibv ?? 1e-3))));
            vl = -ul - m.bv;
          }
          if (Math.abs(vl - v) > 1e-9) this.limited = true;
          st[0] = vl;
          const { i, g } = diodeEval(vl, m);
          // linear companion: I = i + g (v - vl)
          this.stampG(e.a, e.k, g);
          this.stampI(e.k, e.a, i - g * vl);
          break;
        }
        case "Q": {
          const m = e.m;
          const s = m.polarity;
          const vb = this.nv(x, e.b),
            vc = this.nv(x, e.c),
            ve = this.nv(x, e.e);
          const st = this.getJ(e.id, 2);
          const nfv = m.nf * VT,
            nrv = m.nr * VT;
          const vcritF = nfv * Math.log(nfv / (Math.SQRT2 * m.is));
          const vcritR = nrv * Math.log(nrv / (Math.SQRT2 * m.is));
          const vbe0 = s * (vb - ve);
          const vbc0 = s * (vb - vc);
          const vbe = pnjlim(vbe0, st[0], nfv, vcritF);
          const vbc = pnjlim(vbc0, st[1], nrv, vcritR);
          if (Math.abs(vbe - vbe0) > 1e-9 || Math.abs(vbc - vbc0) > 1e-9) this.limited = true;
          st[0] = vbe;
          st[1] = vbc;
          const ef = sexp(vbe / nfv),
            er = sexp(vbc / nrv);
          const If = m.is * (ef - 1),
            Ir = m.is * (er - 1);
          const gif = (m.is * ef) / nfv + GMIN,
            gir = (m.is * er) / nrv + GMIN;
          const qf = Math.max(1 - vbc / m.vaf, 0.05);
          const Ic = (If - Ir) * qf - Ir / m.br;
          const Ib = If / m.bf + Ir / m.br;
          const dIc_dvbe = gif * qf;
          const dIc_dvbc = -gir * qf - (If - Ir) / m.vaf - gir / m.br;
          const dIb_dvbe = gif / m.bf;
          const dIb_dvbc = gir / m.br;
          // terminal currents into device: C: s*Ic, B: s*Ib, E: -s*(Ic+Ib)
          // dvbe/dVb = s, dvbe/dVe = -s ; dvbc/dVb = s, dvbc/dVc = -s  => s*s = 1
          const Jc = [-dIc_dvbc, dIc_dvbe + dIc_dvbc, -dIc_dvbe]; // wrt [Vc, Vb, Ve]
          const Jb = [-dIb_dvbc, dIb_dvbe + dIb_dvbc, -dIb_dvbe];
          const Je = [-(Jc[0] + Jb[0]), -(Jc[1] + Jb[1]), -(Jc[2] + Jb[2])];
          // terminal voltages consistent with the (limited) junction voltages
          const Vvec = [vb - s * vbc, vb, vb - s * vbe];
          this.stampNonlinear([e.c, e.b, e.e], [s * Ic, s * Ib, -s * (Ic + Ib)], [Jc, Jb, Je], Vvec);
          break;
        }
        case "F": {
          const m = e.m;
          const p = m.polarity;
          const vd = this.nv(x, e.d),
            vg = this.nv(x, e.g),
            vs = this.nv(x, e.s);
          const st = this.getJ(e.id, 2);
          const vgs0 = p * (vg - vs),
            vds0 = p * (vd - vs);
          // damp large Newton steps so the square law doesn't overshoot into cutoff and back
          const vgs = st[0] + Math.max(-2, Math.min(2, vgs0 - st[0]));
          const vds = st[1] + Math.max(-6, Math.min(6, vds0 - st[1]));
          if (Math.abs(vgs - vgs0) > 1e-9 || Math.abs(vds - vds0) > 1e-9) this.limited = true;
          st[0] = vgs;
          st[1] = vds;
          const f = fetEval(m, vgs, vds);
          // polarity cancels in the Jacobian (p * p = 1)
          const Jd = [f.gd, f.gg, f.gs];
          const Js = [-f.gd, -f.gg, -f.gs];
          const Jg = [0, 0, 0];
          const Vvec = [vs + p * vds, vs + p * vgs, vs];
          this.stampNonlinear([e.d, e.g, e.s], [p * f.id, 0, -p * f.id], [Jd, Jg, Js], Vvec);
          break;
        }
        case "OA": {
          const k = this.branchOf.get(e.id)!;
          const vdRaw = this.nv(x, e.inp) - this.nv(x, e.inn);
          let rail: [number, number];
          const vccV = e.vcc != null ? this.nv(x, e.vcc) : 15;
          const veeV = e.vee != null ? this.nv(x, e.vee) : -15;
          const hi = vccV - e.m.headroom;
          const lo = veeV + e.m.headroom;
          if (hi > lo) rail = [lo, hi];
          // supplies not solved yet on the very first Newton iteration: assume nominal rails
          else rail = this.iterInNewton === 0 && !this.rails.has(e.id) ? [-13.5, 13.5] : [0, 0];
          this.rails.set(e.id, rail);
          const mid = (rail[0] + rail[1]) / 2;
          const half = Math.max((rail[1] - rail[0]) / 2, 1e-6);
          const st = this.getJ(e.id, 1);
          if (e.int != null) {
            // ---- two-stage macromodel: gm stage (slew-limited) -> Cc/Rint -> output buffer
            const mm = opampMacro(e.m);
            // Newton limiting of the (tanh) input stage: walk through the linear region
            const stg = this.getJ(e.id + "#g", 1);
            let u = (mm.gm * vdRaw) / mm.imax;
            const uOld = stg[0];
            if (Math.sign(u) !== Math.sign(uOld) && Math.abs(uOld) > 2 && Math.abs(u) > 2) {
              u = 0;
              this.limited = true;
            } else if (Math.abs(uOld) < 3 && Math.abs(u - uOld) > 2.5) {
              u = uOld + Math.sign(u - uOld) * 2.5;
              this.limited = true;
            }
            stg[0] = u;
            const vdL = (u * mm.imax) / mm.gm;
            const thg = Math.tanh(u);
            const iIn = mm.imax * thg;
            const gIn = mm.gm * (1 - thg * thg) + 1e-15;
            // current injected into the internal node: iIn + gIn*(vd - vd0)
            if (e.int) {
              this.rhs[e.int - 1] += iIn - gIn * vdL;
              this.stampAt(e.int - 1, e.inp, -gIn);
              this.stampAt(e.int - 1, e.inn, gIn);
            }
            // internal node clamp (a real op-amp's second stage cannot swing beyond its rails;
            // this also gives microsecond saturation recovery)
            const vInt = this.nv(x, e.int);
            if (e.int) {
              const top = mid + 1.6 * half + 0.3,
                bot = mid - 1.6 * half - 0.3;
              const Gc = 1e-3,
                sw = 0.05;
              const sp = (z: number) => (z > 30 ? z : Math.log1p(Math.exp(z)));
              const sg = (z: number) => 1 / (1 + Math.exp(-z));
              const ic = Gc * sw * (sp((vInt - top) / sw) - sp((bot - vInt) / sw));
              const gc = Gc * (sg((vInt - top) / sw) + sg((bot - vInt) / sw)) + 1e-15;
              this.A[(e.int - 1) * n + (e.int - 1)] += gc;
              this.rhs[e.int - 1] -= ic - gc * vInt;
            }
            // output buffer: linear between the rails with a sharp soft knee
            let arg = (vInt - mid) / half;
            const argOld = st[0];
            if (Math.sign(arg) !== Math.sign(argOld) && Math.abs(argOld) > 1.5 && Math.abs(arg) > 1.5) {
              arg = 0;
              this.limited = true;
            } else if (Math.abs(argOld) < 3 && Math.abs(arg - argOld) > 2) {
              arg = argOld + Math.sign(arg - argOld) * 2;
              this.limited = true;
            }
            st[0] = arg;
            const vIntL = mid + arg * half;
            const P = 8;
            const q = 1 + Math.pow(Math.abs(arg), P);
            const sc = arg / Math.pow(q, 1 / P);
            const f = mid + half * sc;
            const fp = Math.pow(q, -(P + 1) / P) + 1e-9;
            // Vout - Rout*i - fp*vInt = f - fp*vIntL
            this.stampAt(k, e.out, 1);
            this.stampAt(k, e.int, -fp);
            this.A[k * n + k] -= e.m.rout;
            if (e.out) this.A[(e.out - 1) * n + k] += 1;
            this.rhs[k] = f - fp * vIntL;
            break;
          }
          // ---- single-stage model
          // Newton limiting for the saturating output (like pnjlim for junctions):
          // re-enter the linear region from the centre when flipping rails, and
          // leave it gradually.
          let arg = (e.m.gain * vdRaw) / half;
          const argOld = st[0];
          if (Math.sign(arg) !== Math.sign(argOld) && Math.abs(argOld) > 1.5 && Math.abs(arg) > 1.5) {
            arg = 0;
            this.limited = true;
          } else if (Math.abs(argOld) < 3 && Math.abs(arg - argOld) > 2) {
            arg = argOld + Math.sign(arg - argOld) * 2;
            this.limited = true;
          }
          st[0] = arg;
          const vd = (arg * half) / e.m.gain;
          const th = Math.tanh(arg);
          const f = mid + half * th;
          const fp = e.m.gain * (1 - th * th);
          // Vout - Rout*i - fp*(Vp - Vn) = f - fp*vd
          this.stampAt(k, e.out, 1);
          this.stampAt(k, e.inp, -fp);
          this.stampAt(k, e.inn, fp);
          this.A[k * n + k] -= e.m.rout;
          if (e.out) this.A[(e.out - 1) * n + k] += 1;
          this.rhs[k] = f - fp * vd;
          break;
        }
      }
    }
  }

  private newton(t: number, dt: number, mode: "dc" | "tran", srcScale = 1, gminExtra = 0, maxIt = 80): boolean {
    const n = this.n;
    for (let it = 0; it < maxIt; it++) {
      this.iterations++;
      this.limited = false;
      this.iterInNewton = it;
      this.assemble(this.x, t, dt, mode, srcScale, gminExtra);
      if (!solveDense(this.A, this.rhs, n, this.xNew)) return false;
      // A net floating on picoampere leakage (a transformer while every diode is off) keeps jittering
      // by rounding alone. After many iterations its voltage may move a little more, but then the
      // currents must balance a thousand times better than required.
      const stubborn = it > 12;
      let conv = true;
      for (let i = 0; i < n; i++) {
        const xn = this.xNew[i];
        if (!Number.isFinite(xn)) return false;
        const d = Math.abs(xn - this.x[i]);
        // tight enough that the exponential junctions satisfy KCL to a millionth
        const tol = i < this.nodes ? 1e-7 + 1e-5 * Math.abs(xn) : 1e-10 + 1e-5 * Math.abs(xn);
        if (d > (stubborn ? 100 * tol : tol)) conv = false;
      }
      // damp very large node jumps (helps op-amp / bjt start-up)
      for (let i = 0; i < n; i++) {
        let d = this.xNew[i] - this.x[i];
        if (i < this.nodes && Math.abs(d) > 20) d = Math.sign(d) * 20;
        this.x[i] += d;
      }
      // small steps alone do not prove a solution: Kirchhoff's law must hold as well
      if (conv && it > 0 && !this.limited && (!this.nonlinear || srcScale !== 1 || gminExtra || this.kcl(t, mode, dt).ratio <= (stubborn ? 1e-3 : 0.5))) return true;
    }
    return false;
  }

  /** Compute DC operating point at time t (sources evaluated at t). */
  operatingPoint(t = 0): boolean {
    this.x.fill(0);
    this.junc.clear();
    if (this.newton(t, 1, "dc")) return this.commitDc();
    // gmin stepping
    this.x.fill(0);
    this.junc.clear();
    // follow the solution as the extra conductance is removed, with smaller steps where it turns sharply
    let ok = this.newton(t, 1, "dc", 1, 1e-1, 150);
    for (let g = 1e-1, f = 10; ok && g > 1e-12; ) {
      const good = this.x.slice();
      if (this.newton(t, 1, "dc", 1, g / f, 150)) {
        g /= f;
        f = Math.min(f * f, 10);
      } else {
        this.x.set(good);
        this.junc.clear();
        f = Math.sqrt(f);
        ok = f > 1.02;
      }
    }
    if (ok && this.newton(t, 1, "dc", 1, 0, 150)) return this.commitDc();
    // source stepping
    this.x.fill(0);
    this.junc.clear();
    for (let s = 0.05; s <= 1.0001; s += 0.05) {
      if (!this.newton(t, 1, "dc", Math.min(s, 1), 0, 150)) return false;
    }
    return this.commitDc();
  }

  private commitDc(): boolean {
    for (const e of this.els) {
      if (e.t === "C") {
        this.capV.set(e.id, this.nv(this.x, e.a) - this.nv(this.x, e.b));
        this.capI.set(e.id, 0);
      }
      if (e.t === "L") {
        const v = this.nv(this.x, e.a) - this.nv(this.x, e.b);
        this.indI.set(e.id, v * L_DC);
        this.indV.set(e.id, 0);
      }
    }
    return true;
  }

  private xSave: Float64Array | null = null;
  /**
   * advance one transient step from t to t+dt; returns success.
   * `useTrap` selects trapezoidal integration; backward Euler is used after
   * discontinuities to suppress trapezoidal ringing.
   */
  step(t: number, dt: number, useTrap = true): boolean {
    if (!this.xSave) this.xSave = new Float64Array(this.n);
    this.xSave.set(this.x);
    // junction states are small arrays; snapshot only their values
    const jvals: number[][] = [];
    for (const v of this.junc.values()) jvals.push(v.slice());
    this.trap = useTrap;
    if (this.newton(t + dt, dt, "tran")) {
      this.commitTran(dt);
      return true;
    }
    // subdivide with backward Euler
    this.x.set(this.xSave);
    let ji = 0;
    for (const v of this.junc.values()) {
      const sv = jvals[ji++];
      if (sv) for (let q = 0; q < v.length; q++) v[q] = sv[q];
    }
    this.trap = false;
    const sub = 10;
    const h = dt / sub;
    for (let i = 0; i < sub; i++) {
      if (!this.newton(t + h * (i + 1), h, "tran", 1, 0, 300)) return false;
      this.commitTran(h);
    }
    return true;
  }

  /** current of a capacitor after a step of length dt to the present solution (committed value without dt) */
  private capCurrent(e: Extract<Element, { t: "C" }>, dt?: number): number {
    const ip = this.capI.get(e.id) ?? 0;
    if (dt === undefined) return ip;
    const dv = this.nv(this.x, e.a) - this.nv(this.x, e.b) - (this.capV.get(e.id) ?? 0);
    return this.trap ? ((2 * e.c) / dt) * dv - ip : (e.c / dt) * dv;
  }

  private indCurrent(e: Extract<Element, { t: "L" }>, dt?: number): number {
    const ip = this.indI.get(e.id) ?? 0;
    if (dt === undefined) return ip;
    const v = this.nv(this.x, e.a) - this.nv(this.x, e.b);
    return this.trap ? ip + (dt / (2 * e.l)) * (v + (this.indV.get(e.id) ?? 0)) : ip + (dt / e.l) * v;
  }

  private commitTran(dt: number) {
    for (const e of this.els) {
      if (e.t === "C") {
        this.capI.set(e.id, this.capCurrent(e, dt));
        this.capV.set(e.id, this.nv(this.x, e.a) - this.nv(this.x, e.b));
      } else if (e.t === "L") {
        this.indI.set(e.id, this.indCurrent(e, dt));
        this.indV.set(e.id, this.nv(this.x, e.a) - this.nv(this.x, e.b));
      }
    }
  }

  /** true if any square-wave source jumps inside (t, t+dt] */
  hasEdge(t: number, dt: number): boolean {
    for (const e of this.els) {
      if ((e.t === "V" || e.t === "I") && e.w.kind === "square") {
        if (Math.sign(sourceValue(e.w, t) - e.w.offset) !== Math.sign(sourceValue(e.w, t + dt) - e.w.offset)) return true;
      }
    }
    return false;
  }

  /** read a probe value from the present solution */
  probe(p: ProbeSpec, t: number): number {
    if (p.kind === "v") return this.nv(this.x, p.a) - this.nv(this.x, p.b);
    const k = this.branchOf.get(p.el);
    if (k !== undefined) {
      const el = this.els.find((e) => e.id === p.el)!;
      // MNA branch current is current entering "+" node into the element;
      // for a source we report the current it DELIVERS (out of +).
      return el.t === "V" ? -this.x[k] : this.x[k];
    }
    const el = this.elById(p.el);
    if (!el) return 0;
    const x = this.x;
    switch (el.t) {
      case "R":
        return (this.nv(x, el.a) - this.nv(x, el.b)) / el.r;
      case "D": {
        const v = this.nv(x, el.a) - this.nv(x, el.k);
        return diodeEval(v, el.m).i;
      }
      case "L":
        return this.indI.get(el.id) ?? 0;
      case "C":
        return this.capI.get(el.id) ?? 0;
      case "Q": {
        // collector current (into collector)
        return this.bjt(el).ic;
      }
      case "F": {
        // drain current (into the drain)
        const p = el.m.polarity;
        return p * fetEval(el.m, p * (this.nv(x, el.g) - this.nv(x, el.s)), p * (this.nv(x, el.d) - this.nv(x, el.s))).id;
      }
      default:
        return 0;
    }
  }

  /** instantaneous power dissipated in a component (W) */
  elementPower(e: Element): number {
    const x = this.x;
    switch (e.t) {
      case "R": {
        const v = this.nv(x, e.a) - this.nv(x, e.b);
        return (v * v) / e.r;
      }
      case "D": {
        const v = this.nv(x, e.a) - this.nv(x, e.k);
        return Math.abs(v * diodeEval(v, e.m).i);
      }
      case "Q": {
        const { ic, ib, vbe, vbc } = this.bjt(e);
        return Math.abs((vbe - vbc) * ic * e.m.polarity + vbe * ib * e.m.polarity);
      }
      case "F": {
        const p = e.m.polarity;
        const vds = p * (this.nv(x, e.d) - this.nv(x, e.s));
        return Math.abs(vds * fetEval(e.m, p * (this.nv(x, e.g) - this.nv(x, e.s)), vds).id);
      }
      default:
        return 0;
    }
  }

  /**
   * Net current leaving every node, summed from the element equations at the present solution.
   * Independent of the MNA matrix, so it catches a solution that "converged" to a wrong point.
   * `dt` is given while a transient step is still being solved (its reactive currents are not
   * committed yet).
   */
  kcl(t: number, mode: "dc" | "tran", dt?: number): KclReport {
    const x = this.x;
    const sum = (this.kclSum ??= new Float64Array(this.nodes + 1));
    const out = this.flowBuf;
    let branch = 0,
      slot = 0;
    for (let i = 1; i <= this.nodes; i++) sum[i] = NODE_GMIN * x[i - 1];
    const flow = (a: number, b: number, i: number) => {
      out[slot++] = i;
      sum[a] += i;
      sum[b] -= i;
      if (Math.abs(i) > branch) branch = Math.abs(i);
    };
    for (const e of this.els) {
      switch (e.t) {
        case "R":
          flow(e.a, e.b, (this.nv(x, e.a) - this.nv(x, e.b)) / Math.max(e.r, 1e-6));
          break;
        case "C":
          flow(e.a, e.b, mode === "dc" ? CAP_GMIN * (this.nv(x, e.a) - this.nv(x, e.b)) : this.capCurrent(e, dt));
          break;
        case "L":
          flow(e.a, e.b, mode === "dc" ? L_DC * (this.nv(x, e.a) - this.nv(x, e.b)) : this.indCurrent(e, dt));
          break;
        case "V": {
          // current from the source's own equation, except for an ideal source (rs = 0)
          let i = x[this.branchOf.get(e.id)!];
          if (e.rs > 0) {
            const drop = this.nv(x, e.a) - this.nv(x, e.b) - srcAt(e.w, t, mode);
            const knee = e.ilim ? e.ilim * e.rs : Infinity;
            i = Math.abs(drop) <= knee ? drop / e.rs : Math.sign(drop) * (e.ilim! + (Math.abs(drop) - knee) / (e.rs + R_LIMIT));
          }
          flow(e.a, e.b, i);
          break;
        }
        case "AM":
          flow(e.a, e.b, (this.nv(x, e.a) - this.nv(x, e.b)) / (e.r ?? 1e-3));
          break;
        case "I":
          flow(e.a, e.b, srcAt(e.w, t, mode));
          break;
        case "D":
          flow(e.a, e.k, diodeEval(this.nv(x, e.a) - this.nv(x, e.k), e.m).i);
          break;
        case "Q": {
          const { ic, ib } = this.bjt(e);
          flow(e.c, e.e, ic);
          flow(e.b, e.e, ib);
          break;
        }
        case "F":
          flow(e.d, e.s, this.probe({ id: "", kind: "i", el: e.id }, t));
          break;
        case "OA": {
          // the output is fed from the supplies, which are ideal pins of this macromodel
          flow(e.out, 0, x[this.branchOf.get(e.id)!]);
          break;
        }
      }
    }
    // the op-amp's compensation node carries only its own macromodel currents
    const skip = this.oaNodes;
    let residual = 0;
    for (let i = 1; i <= this.nodes; i++) if (!skip.has(i)) residual = Math.max(residual, Math.abs(sum[i]));
    return { residual, branch, ratio: residual / Math.max(KCL_ABS, KCL_REL * branch) };
  }
  private kclSum: Float64Array | null = null;
  /** every branch current of the last kcl() call, in the order of flowIds() */
  readonly flowBuf: Float64Array;
  /** names of the branch currents: the element's id (flowing a -> b, anode -> cathode, C -> E, D -> S,
   *  into an op-amp's output), and "id:b" for a transistor's base current (B -> E) */
  flowIds(): string[] {
    return this.els.flatMap((e) => (e.t === "Q" ? [e.id, `${e.id}:b`] : [e.id]));
  }

  /** terminal currents into the collector and base */
  private bjt(e: Extract<Element, { t: "Q" }>) {
    const x = this.x,
      m = e.m,
      s = m.polarity;
    const vbe = s * (this.nv(x, e.b) - this.nv(x, e.e)),
      vbc = s * (this.nv(x, e.b) - this.nv(x, e.c));
    const If = m.is * (sexp(vbe / (m.nf * VT)) - 1),
      Ir = m.is * (sexp(vbc / (m.nr * VT)) - 1);
    return { ic: s * ((If - Ir) * Math.max(1 - vbc / m.vaf, 0.05) - Ir / m.br), ib: s * (If / m.bf + Ir / m.br), vbe, vbc };
  }

  nodeVoltage(i: number) {
    return this.nv(this.x, i);
  }

  private elCache: Map<string, Element> | null = null;
  private elById(id: string) {
    if (!this.elCache) {
      this.elCache = new Map();
      for (const e of this.els) this.elCache.set(e.id, e);
    }
    return this.elCache.get(id);
  }
}

/** a circuit has settled when what is left of its transient is below this share of each node's swing */
const SETTLE_REL = 1e-3;
const SETTLE_ABS = 2e-5; // V

const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Run the full analysis requested. Pure function: usable in a worker or in Node tests. */
export function runSimulation(req: SimRequest): SimResult {
  const t0 = clock();
  const solver = new MnaSolver(req.circuit);
  const N = req.circuit.nodeCount;
  let op: Record<string, number> = {};
  const fail = (code: SimFailure, message: string): SimResult => ({
    seq: req.seq,
    ok: false,
    code,
    message,
    t: new Float64Array(0),
    data: {},
    op,
    stats: { steps: 0, iterations: solver.iterations, ms: clock() - t0, nodes: solver.nodes, unknowns: solver.n },
    nodeStats: new Float64Array(0),
    power: {},
  });
  const watched = req.circuit.elements.filter((e) => (e.id.startsWith("m.") || e.id.startsWith("u.")) && (e.t === "R" || e.t === "D" || e.t === "Q" || e.t === "F"));
  if (!solver.operatingPoint(0)) return fail("op", "DC operating point did not converge");
  let worst = solver.kcl(0, "dc");
  if (worst.ratio > 1) return fail("kcl", `KCL residual ${worst.residual.toExponential(2)} A in the operating point`);
  op = {};
  for (const p of req.probes) op[p.id] = solver.probe(p, 0);

  if (req.tStop <= 0) {
    const data: Record<string, Float64Array> = {};
    for (const p of req.probes) data[p.id] = Float64Array.of(op[p.id], op[p.id]);
    const nodeStats = new Float64Array(N * 4);
    for (let i = 1; i < N; i++) {
      const v = solver.nodeVoltage(i);
      nodeStats.set([v, v, v, Math.abs(v)], i * 4);
    }
    const power: Record<string, number> = {};
    for (const e of watched) power[e.id] = solver.elementPower(e);
    return {
      seq: req.seq,
      ok: true,
      settled: true,
      t: Float64Array.of(0, 1),
      data,
      op,
      stats: { steps: 0, iterations: solver.iterations, ms: clock() - t0, nodes: solver.nodes, unknowns: solver.n, kcl: worst },
      nodeStats,
      power,
      ...(req.detail ? { detail: dcDetail(solver) } : {}),
    };
  }

  let t = 0;
  let stepsDone = 0;
  let beSteps = 2; // start-up with backward Euler
  let failure: SimResult | null = null;
  /**
   * One step of length h; false (with `failure` set) when it cannot be solved. A step that starts
   * on a square-wave edge is split just after it, so the jump itself is resolved (and recorded).
   */
  const advance = (h: number, onEdge?: (h: number) => void): boolean => {
    if (solver.hasEdge(t, h)) {
      const tiny = h * 1e-3;
      beSteps = 2;
      if (!solver.hasEdge(t + tiny, h - tiny)) {
        if (!one(tiny)) return false;
        onEdge?.(tiny);
        beSteps = 2;
        return one(h - tiny);
      }
    }
    return one(h);
  };
  const one = (h: number): boolean => {
    const useTrap = beSteps <= 0;
    beSteps--;
    if (!solver.step(t, h, useTrap)) {
      failure = fail("transient", `Transient failed at t=${t.toExponential(3)} s`);
      return false;
    }
    t += h;
    if ((++stepsDone & 255) === 0 && req.maxMs && clock() - t0 > req.maxMs) {
      failure = fail("timeout", `Stopped after ${req.maxMs} ms at t=${t.toExponential(3)} s`);
      return false;
    }
    return true;
  };

  // ---- settling: until the circuit repeats itself from one period to the next ----
  const dt = req.dtMax;
  const dtS = Math.max(req.dtSettle ?? dt, dt);
  let settled = true;
  if (req.tCapture > 0 && req.period) {
    const T = req.period;
    const perT = 2 * Math.max(8, Math.round(T / dtS / 2)); // even: edges fall on step ends
    const maxPeriods = Math.max(1, Math.round(req.tCapture / T));
    const minPeriods = Math.min(Math.max(8, Math.ceil((req.settleMin ?? 0) / T)), maxPeriods);
    // compared a little after a third of the period, clear of a square wave's edges
    const mark = Math.floor(perT * 0.37);
    const swing = new Float64Array(N);
    const snaps: Float64Array[] = []; // node voltages at the same phase of each period
    settled = false;
    for (let p = 0; p < maxPeriods && !settled; p++) {
      swing.fill(0);
      for (let k = 0; k < perT; k++) {
        if (!advance(T / perT)) return failure!;
        for (let i = 1; i < N; i++) swing[i] = Math.max(swing[i], Math.abs(solver.nodeVoltage(i)));
        if (k === mark) snaps.push(solver.x.slice(0, N - 1));
      }
      t = (p + 1) * T; // no accumulated rounding
      if (p + 1 >= minPeriods) settled = hasSettled(snaps, swing);
    }
  } else if (req.tCapture > 0) {
    const n = Math.max(1, Math.round(req.tCapture / dtS));
    for (let s = 0; s < n; s++) if (!advance(req.tCapture / n)) return failure!;
  }
  const tCap = t;

  // ---- the recorded window ----
  const capSteps = Math.max(1, Math.ceil((req.tStop - req.tCapture) / dt));
  const stride = Math.max(1, Math.ceil(capSteps / req.maxPoints));
  const edges = req.circuit.elements.reduce((n, e) => n + ((e.t === "V" || e.t === "I") && e.w.kind === "square" ? Math.ceil(2 * e.w.freq * (req.tStop - req.tCapture)) + 2 : 0), 0);
  const nPts = Math.floor((capSteps - 1) / stride) + 1 + edges;
  const tArr = new Float64Array(nPts);
  const data: Record<string, Float64Array> = {};
  for (const p of req.probes) data[p.id] = new Float64Array(nPts);
  let idx = 0;
  const nSum = new Float64Array(N),
    nSq = new Float64Array(N),
    nMin = new Float64Array(N).fill(Infinity),
    nMax = new Float64Array(N).fill(-Infinity);
  const pSum = new Float64Array(watched.length);
  let span = 0;
  // averages are taken over whole periods of the slowest source, as the meters take them: a window
  // that ends part-way through a period would weigh one half of the wave more than the other
  const T1 = req.wavePeriod ?? 0;
  const whole = T1 ? Math.floor((capSteps * dt) / T1 + 1e-6) * T1 : 0;
  const tEnd = whole ? tCap + whole + dt / 2 : Infinity;
  /** add the present solution, reached by a step of length h, to the statistics */
  const rec = req.detail && req.wavePeriod ? new DetailRecorder(solver, N, t, req.wavePeriod) : null;
  const tally = (h: number) => {
    if (t > tEnd) return;
    span += h;
    rec?.step(t, h);
    for (let i = 1; i < N; i++) {
      const v = solver.nodeVoltage(i);
      nSum[i] += v * h;
      nSq[i] += v * v * h;
      if (v < nMin[i]) nMin[i] = v;
      if (v > nMax[i]) nMax[i] = v;
    }
    for (let k = 0; k < watched.length; k++) pSum[k] += solver.elementPower(watched[k]) * h;
  };
  const record = () => {
    if (idx >= nPts) return;
    tArr[idx] = t - tCap;
    for (const p of req.probes) data[p.id][idx] = solver.probe(p, t);
    idx++;
    const k = solver.kcl(t, "tran");
    if (k.ratio > worst.ratio) worst = k;
  };
  const onEdge = (h: number) => (tally(h), record());
  beSteps = Math.max(beSteps, 1);
  for (let s = 0; s < capSteps; s++) {
    if (!advance(dt, onEdge)) return failure!;
    tally(dt);
    if (s % stride === 0) record();
  }
  if (worst.ratio > 1) return fail("kcl", `KCL residual ${worst.residual.toExponential(2)} A in the transient`);
  const nodeStats = new Float64Array(N * 4);
  for (let i = 1; i < N; i++) nodeStats.set([nSum[i] / span, nMin[i], nMax[i], Math.sqrt(nSq[i] / span)], i * 4);
  const power: Record<string, number> = {};
  watched.forEach((e, k) => (power[e.id] = pSum[k] / span));
  return {
    seq: req.seq,
    ok: true,
    settled,
    t: tArr.slice(0, idx),
    data: Object.fromEntries(Object.entries(data).map(([k, d]) => [k, d.slice(0, idx)])),
    op,
    stats: { steps: stepsDone, iterations: solver.iterations, ms: clock() - t0, nodes: solver.nodes, unknowns: solver.n, kcl: worst },
    nodeStats,
    power,
    ...(rec ? { detail: rec.result() } : {}),
  };
}

/** points of one period kept per node and per branch for the slowed-down view */
export const WAVE_POINTS = 256;

function dcDetail(solver: MnaSolver): SimDetail {
  solver.kcl(0, "dc");
  const ids = solver.flowIds();
  const stats = new Float64Array(ids.length * 4);
  ids.forEach((_, k) => {
    const i = solver.flowBuf[k];
    stats.set([i, i, i, Math.abs(i)], k * 4);
  });
  return { ids, stats, period: 0, points: 0, wave: new Float32Array(0), nodeWave: new Float32Array(0) };
}

/**
 * Branch currents over the recorded window (time-weighted mean, extremes and RMS, like the node
 * voltages) and one period of every node voltage and branch current, sampled at equal phases.
 */
class DetailRecorder {
  private ids: string[];
  private sum: Float64Array;
  private sq: Float64Array;
  private min: Float64Array;
  private max: Float64Array;
  private span = 0;
  private wave: Float32Array;
  private nodeWave: Float32Array;
  private prevI: Float64Array;
  private prevV: Float64Array;
  private j = 1;
  constructor(
    private solver: MnaSolver,
    private N: number,
    private t0: number,
    private period: number,
  ) {
    this.ids = solver.flowIds();
    const n = this.ids.length;
    this.sum = new Float64Array(n);
    this.sq = new Float64Array(n);
    this.min = new Float64Array(n).fill(Infinity);
    this.max = new Float64Array(n).fill(-Infinity);
    this.wave = new Float32Array(n * WAVE_POINTS);
    this.nodeWave = new Float32Array(N * WAVE_POINTS);
    this.prevI = new Float64Array(n);
    this.prevV = new Float64Array(N);
    this.keep(t0);
    for (let k = 0; k < n; k++) this.wave[k * WAVE_POINTS] = this.prevI[k];
    for (let i = 1; i < N; i++) this.nodeWave[i * WAVE_POINTS] = this.prevV[i];
  }
  private keep(t: number) {
    this.solver.kcl(t, "tran");
    this.prevI.set(this.solver.flowBuf);
    for (let i = 1; i < this.N; i++) this.prevV[i] = this.solver.nodeVoltage(i);
  }
  /** take in the solution at t, reached by a step of length h */
  step(t: number, h: number) {
    const s = this.solver;
    s.kcl(t, "tran");
    const I = s.flowBuf;
    this.span += h;
    for (let k = 0; k < I.length; k++) {
      const i = I[k];
      this.sum[k] += i * h;
      this.sq[k] += i * i * h;
      if (i < this.min[k]) this.min[k] = i;
      if (i > this.max[k]) this.max[k] = i;
    }
    for (; this.j < WAVE_POINTS; this.j++) {
      const ts = this.t0 + (this.j * this.period) / WAVE_POINTS;
      if (ts > t) break;
      const f = 1 - (t - ts) / h;
      for (let k = 0; k < I.length; k++) this.wave[k * WAVE_POINTS + this.j] = this.prevI[k] + f * (I[k] - this.prevI[k]);
      for (let i = 1; i < this.N; i++) this.nodeWave[i * WAVE_POINTS + this.j] = this.prevV[i] + f * (s.nodeVoltage(i) - this.prevV[i]);
    }
    if (this.j < WAVE_POINTS) {
      this.prevI.set(I);
      for (let i = 1; i < this.N; i++) this.prevV[i] = s.nodeVoltage(i);
    }
  }
  result(): SimDetail {
    const stats = new Float64Array(this.ids.length * 4);
    for (let k = 0; k < this.ids.length; k++) stats.set([this.sum[k] / this.span, this.min[k], this.max[k], Math.sqrt(this.sq[k] / this.span)], k * 4);
    return { ids: this.ids, stats, period: this.period, points: WAVE_POINTS, wave: this.wave, nodeWave: this.nodeWave };
  }
}

/**
 * Has every node stopped drifting? Compares the latest period with the one halfway back in time,
 * and that one with the one a quarter back. A transient that is dying out changes much less over
 * the second stretch than over the first; one that is merely slow changes as much or more, and is
 * recognised however little a single period moves it.
 */
function hasSettled(snaps: Float64Array[], swing: Float64Array): boolean {
  const n = snaps.length - 1;
  const now = snaps[n],
    half = snaps[n >> 1],
    quarter = snaps[n >> 2];
  for (let i = 0; i < now.length; i++) {
    const tol = SETTLE_ABS + SETTLE_REL * swing[i + 1];
    const late = Math.abs(now[i] - half[i]);
    if (late < tol / 50) continue; // as good as still
    if (late > tol || late > Math.abs(half[i] - quarter[i]) / 2) return false;
  }
  return true;
}
