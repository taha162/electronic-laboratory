/**
 * Independent references for the simulator. Shares only the circuit description and the device
 * parameters with src/sim/solver.ts: the device equations are written out again here, and the
 * nodal equations are solved with finite-difference Jacobians, a line search and gmin continuation
 * instead of companion models and junction limiting.
 */
import type { Circuit, Element } from "../../src/sim/types";

const VT = 0.025852;
const ex = (x: number) => (x > 80 ? Math.exp(80) * (x - 79) : Math.exp(x));

/** currents leaving each node into one element */
function currents(e: Element, v: (n: number) => number, vsrc: (e: Extract<Element, { t: "V" }>) => number): [number, number][] {
  const two = (a: number, b: number, i: number): [number, number][] => [[a, i], [b, -i]];
  switch (e.t) {
    case "R":
      return two(e.a, e.b, (v(e.a) - v(e.b)) / e.r);
    case "AM":
      return two(e.a, e.b, (v(e.a) - v(e.b)) / (e.r ?? 1e-3));
    case "C":
      return two(e.a, e.b, 1e-12 * (v(e.a) - v(e.b)));
    case "L":
      return two(e.a, e.b, 1e3 * (v(e.a) - v(e.b)));
    case "V": {
      let i = (v(e.a) - v(e.b) - vsrc(e)) / e.rs;
      if (e.ilim && Math.abs(i) > e.ilim) i = Math.sign(i) * e.ilim + (i * e.rs - Math.sign(i) * e.ilim * e.rs) / 1e5;
      return two(e.a, e.b, i);
    }
    case "D": {
      const u = v(e.a) - v(e.k);
      let i = e.m.is * (ex(u / (e.m.n * VT)) - 1) + 1e-12 * u;
      if (e.m.bv) i -= (e.m.ibv ?? 1e-3) * ex(-(u + e.m.bv) / VT);
      return two(e.a, e.k, i);
    }
    case "Q": {
      // Ebers-Moll transport form with the Early effect
      const p = e.m.polarity;
      const be = p * (v(e.b) - v(e.e)),
        bc = p * (v(e.b) - v(e.c));
      const f = e.m.is * (ex(be / (e.m.nf * VT)) - 1),
        r = e.m.is * (ex(bc / (e.m.nr * VT)) - 1);
      const ic = (f - r) * Math.max(1 - bc / e.m.vaf, 0.05) - r / e.m.br,
        ib = f / e.m.bf + r / e.m.br;
      return [[e.c, p * ic], [e.b, p * ib], [e.e, -p * (ic + ib)]];
    }
    case "F": {
      const p = e.m.polarity;
      let ds = p * (v(e.d) - v(e.s)),
        gs = p * (v(e.g) - v(e.s)),
        sg = 1;
      if (ds < 0) {
        gs -= ds;
        ds = -ds;
        sg = -1;
      }
      const ov = Math.max(gs - e.m.vto, 0);
      const i = e.m.beta * (ds < ov ? ds * (2 * ov - ds) : ov * ov) * (1 + e.m.lambda * ds) + 1e-12 * ds;
      return two(e.d, e.s, p * sg * i);
    }
    default:
      throw new Error(`reference has no ${e.t}`);
  }
}

/** every node an element's currents depend on (a FET's gate carries none itself) */
const terminals = (e: Element): number[] => [...new Set(e.t === "F" ? [e.d, e.g, e.s] : e.t === "Q" ? [e.c, e.b, e.e] : e.t === "D" ? [e.a, e.k] : e.t === "OA" ? [] : [e.a, e.b])].filter((k) => k);

function gauss(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
    [A[k], A[p]] = [A[p], A[k]];
    [b[k], b[p]] = [b[p], b[k]];
    for (let i = k + 1; i < n; i++) {
      const f = A[i][k] / A[k][k];
      if (!f) continue;
      for (let j = k; j < n; j++) A[i][j] -= f * A[k][j];
      b[i] -= f * b[k];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j];
    x[i] = s / A[i][i];
  }
  return x;
}

/** node voltages of the DC operating point (index = node), or null when this method finds none */
export function referenceDC(c: Circuit): number[] | null {
  const n = c.nodeCount - 1;
  const src = (e: Extract<Element, { t: "V" }>) => (e.w.kind === "dc" ? e.w.v : e.w.offset);
  const F = (x: number[], g: number) => {
    const s = x.map((u) => (g + 1e-10) * u);
    const v = (k: number) => (k ? x[k - 1] : 0);
    for (const e of c.elements) for (const [k, i] of currents(e, v, src)) if (k) s[k - 1] += i;
    return s;
  };
  const J = (x: number[], g: number) => {
    const A = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) A[i][i] = g + 1e-10;
    for (const e of c.elements) {
      const v = (k: number) => (k ? x[k - 1] : 0);
      const nodes = terminals(e);
      for (const j of nodes) {
        const h = 1e-6;
        const up = currents(e, (k) => v(k) + (k === j ? h : 0), src),
          dn = currents(e, (k) => v(k) - (k === j ? h : 0), src);
        up.forEach(([k, i], q) => k && (A[k - 1][j - 1] += (i - dn[q][1]) / (2 * h)));
      }
    }
    return A;
  };
  const norm = (f: number[]) => Math.sqrt(f.reduce((a, b) => a + b * b, 0));
  let x = new Array(n).fill(0);
  for (const g of [1, 0.1, 1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-8, 1e-9, 1e-10, 1e-11, 0]) {
    for (let it = 0; it < 400; it++) {
      const f = F(x, g);
      const nf = norm(f);
      if (nf < 1e-13) break;
      const dx = gauss(J(x, g), f.map((u) => -u));
      const big = Math.max(...dx.map(Math.abs));
      if (!Number.isFinite(big)) return null;
      let a = 1;
      let y = x.map((u, i) => u + a * dx[i]);
      while (a > 1e-9 && !(norm(F(y, g)) < nf)) {
        a /= 2;
        y = x.map((u, i) => u + a * dx[i]);
      }
      if (a <= 1e-9) break; // rounding floor
      x = y;
      if (big * a < 1e-12) break;
    }
  }
  const f = F(x, 0);
  return Math.max(...f.map(Math.abs)) < 1e-9 ? [0, ...x] : null;
}

/** small-signal phasors [re, im] of every node at `freq`, linearised at `op`, for unit sources `amp` */
export function referenceAC(c: Circuit, op: number[], freq: number): [number, number][] {
  const n = c.nodeCount - 1;
  const w = 2 * Math.PI * freq;
  // real 2n system: [G -B; B G]
  const A = Array.from({ length: 2 * n }, () => new Array(2 * n).fill(0));
  const b = new Array(2 * n).fill(0);
  const add = (i: number, j: number, g: number, s: number) => {
    if (!i || !j) return;
    A[i - 1][j - 1] += g;
    A[n + i - 1][n + j - 1] += g;
    A[i - 1][n + j - 1] -= s;
    A[n + i - 1][j - 1] += s;
  };
  const y2 = (a: number, k: number, g: number, s: number) => (add(a, a, g, s), add(k, k, g, s), add(a, k, -g, -s), add(k, a, -g, -s));
  for (let i = 1; i <= n; i++) add(i, i, 1e-10, 0);
  for (const e of c.elements) {
    if (e.t === "C") y2(e.a, e.b, 0, w * e.c);
    else if (e.t === "L") y2(e.a, e.b, 0, -1 / (w * e.l));
    else if (e.t === "V") {
      y2(e.a, e.b, 1 / e.rs, 0);
      const amp = e.w.kind === "sine" ? e.w.amp : 0;
      if (e.a) b[e.a - 1] += amp / e.rs;
      if (e.b) b[e.b - 1] -= amp / e.rs;
    } else {
      const v = (k: number) => op[k];
      const nodes = terminals(e);
      for (const j of nodes) {
        const h = 1e-5;
        const up = currents(e, (k) => v(k) + (k === j ? h : 0), () => 0),
          dn = currents(e, (k) => v(k) - (k === j ? h : 0), () => 0);
        up.forEach(([k, i], q) => add(k, j, (i - dn[q][1]) / (2 * h), 0));
      }
    }
  }
  const x = gauss(A, b);
  return [[0, 0], ...Array.from({ length: n }, (_, i) => [x[i], x[n + i]] as [number, number])];
}
