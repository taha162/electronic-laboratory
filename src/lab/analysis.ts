/**
 * One reading of the solved circuit shared by the X-ray, the current-flow view, the live schematic
 * and the inspector, so that they can never disagree with each other or with the instruments:
 *  - nets: every group of sockets that is one electrical point, with its potential (or "floating");
 *  - parts: every component, supply and meter, with the current entering each of its pins;
 *  - cords: the current in every patch cord, clip, lead and printed line, by Kirchhoff's current law.
 * Nothing here solves the circuit again: every number comes from the solver's result.
 */
import { sourceValue } from "@/sim/solver";
import type { SimResult, Waveform } from "@/sim/types";
import type { BuiltCircuit } from "./netlist";
import type { CustomPart, ModuleDef, PartDef, PartKind } from "./types";
import { getModule } from "./modules";
import { TRAINER_JACKS, VR_LABELS } from "./trainer";
import { siValue } from "./units";

/** mean, extremes and total RMS (DC and AC together) over the recorded window */
export interface Stats {
  mean: number;
  min: number;
  max: number;
  rms: number;
}
/** which quantity of a time-varying circuit is shown */
export type Quantity = "rms" | "mean" | "inst";

/** Σ coef × branch current */
export type Combo = [branch: string, coef: number][];

export type NetState =
  | "ground"
  /** joined to the circuit: its potential was computed */
  | "live"
  /** nothing sets its potential against ground */
  | "floating";

export interface Net {
  id: number;
  name: string;
  state: NetState;
  /** sockets ("m:a.A", "tr:ps.p5") and lead ends ("dmm.v") that are this electrical point */
  jacks: string[];
  /** relative to the trainer's ground; null = floating */
  v: Stats | null;
  /**
   * Computed potential inside its own circuit. The same as `v` when that circuit is joined to
   * ground; in a circuit that is not (a meter testing a lone diode, a transformer winding on its
   * own) only the difference between two nets of one `group` has a meaning.
   */
  rel: Stats | null;
  /** nets joined to each other through components; 0 = joined to ground, -1 = nothing */
  group: number;
  /** component pins on this net */
  pins: { part: string; pin: number }[];
}

export type PartState =
  | "active"
  /** in the circuit, with practically no current */
  | "idle"
  /** a pin connected to nothing else: no current can flow */
  | "open"
  /** complete, but nothing in its circuit supplies it */
  | "unpowered"
  /** every pin on the same electrical point */
  | "short"
  | "burnt";

/** what kind of thing a part is, for its symbol and its wording */
export type AnyKind = PartKind | "FG" | "DC" | "AC" | "VR" | "SPK" | "VM" | "AMM" | "OHM" | "SCOPE";

export interface PartInfo {
  id: string;
  kind: AnyKind;
  label: string;
  value: string;
  pins: { jack: string; name: string; net: number; into: Combo }[];
  state: PartState;
  /** belongs to the board (or was placed on the breadboard), not to the trainer or an instrument */
  onBoard: boolean;
  def?: PartDef;
}

export interface Cord {
  id: string;
  /** current flowing a -> b */
  a: string;
  b: string;
  i: Combo;
  /** it shares its current with a parallel path; the split assumes equal lead resistances */
  shared: boolean;
  net: number;
}

/** below this a branch counts as carrying no current (A) */
export const NO_CURRENT = 1e-7;
/** below this a potential is shown as ground level (V) */
export const ZERO_V = 1e-3;

/** lead resistance assumed to split current between parallel cords and printed lines (ohm) */
const R_CORD = 0.05,
  R_TRACE = 0.01;

const PIN_NAMES: Partial<Record<AnyKind, string[]>> = {
  CP: ["+", "−"],
  D: ["A", "K"],
  Z: ["A", "K"],
  LED: ["A", "K"],
  NPN: ["C", "B", "E"],
  PNP: ["C", "B", "E"],
  NJF: ["D", "G", "S"],
  NMOS: ["D", "G", "S"],
  POT: ["A", "B", "C"],
  VR: ["A", "B", "C"],
  DC: ["+", "⏚"],
  FG: ["OUT", "⏚"],
  VM: ["+", "−"],
  AMM: ["+", "−"],
  OHM: ["+", "−"],
  SCOPE: ["tip", "⏚"],
};

/** the current entering each pin of a part, in terms of the solver's branch currents */
function pinCurrents(kind: AnyKind, id: string, jfet = false): Combo[] {
  switch (kind) {
    case "POT":
    case "VR":
      return [[[`${id}.ab`, 1]], [[`${id}.ab`, -1], [`${id}.bc`, 1]], [[`${id}.bc`, -1]]];
    case "NPN":
    case "PNP":
      return [[[id, 1]], [[`${id}:b`, 1]], [[id, -1], [`${id}:b`, -1]]];
    case "NJF":
    case "NMOS":
      // the gate junctions of a JFET are diodes of their own, gate -> source and gate -> drain
      return jfet
        ? [[[id, 1], [`${id}.gd`, -1]], [[`${id}.gs`, 1], [`${id}.gd`, 1]], [[id, -1], [`${id}.gs`, -1]]]
        : [[[id, 1]], [], [[id, -1]]];
    default:
      return [[[id, 1]], [[id, -1]]];
  }
}

const TRAINER_GROUNDS = ["fg.gnd", "ps.gnd", "ps.gnd2", "ps.gnd3", "ps.gnd4", "adj.gnd"];
/** names of supply sockets, for naming the nets they feed */
const SUPPLY: Record<string, string> = { "tr:ps.p5": "+5V", "tr:ps.m5": "−5V", "tr:ps.p12": "+12V", "tr:ps.m12": "−12V", "tr:adj.vp": "V+", "tr:adj.vm": "V−", "tr:fg.out": "FG", "tr:ac.a": "9V~a", "tr:ac.b": "9V~b", "tr:ac.ct": "0V~" };

export class Analysis {
  readonly mod: ModuleDef;
  readonly nets = new Map<number, Net>();
  readonly parts = new Map<string, PartInfo>();
  readonly cords = new Map<string, Cord>();
  /** period of the slowed-down view (s); 0 = nothing changes with time */
  readonly period: number;
  readonly points: number;
  private branch = new Map<string, number>();
  private netByJack = new Map<string, number>();
  private groups: Int32Array;
  private waves = new Map<string, Float64Array | null>();

  constructor(
    readonly built: BuiltCircuit,
    readonly result: SimResult | null,
  ) {
    const s = built.snap;
    this.mod = getModule(s.moduleId);
    const d = result?.detail;
    d?.ids.forEach((id, k) => this.branch.set(id, k));
    this.period = d?.period ?? 0;
    this.points = d?.points ?? 0;
    this.groups = this.joined();
    this.addParts();
    this.addNets();
    this.addCords();
    for (const p of this.parts.values()) p.state = this.partState(p);
  }

  /* ---------------------------------------------------------------- */
  /* structure                                                          */
  /* ---------------------------------------------------------------- */
  private part(id: string, kind: AnyKind, label: string, value: string, jacks: string[], opt: { into?: Combo[]; onBoard?: boolean; def?: PartDef; names?: string[] } = {}) {
    const into = opt.into ?? pinCurrents(kind, id, kind === "NJF");
    const names = opt.names ?? PIN_NAMES[kind] ?? [];
    this.parts.set(id, {
      id,
      kind,
      label,
      value,
      pins: jacks.map((jack, i) => ({ jack, name: names[i] ?? String(i + 1), net: this.built.nodeOf(jack), into: into[i] ?? [] })),
      state: "idle",
      onBoard: !!opt.onBoard,
      def: opt.def,
    });
  }

  /** which nodes of the solved circuit are joined through components, to each other and to ground */
  private joined(): Int32Array {
    const { nodeCount, elements } = this.built.circuit;
    const g = Int32Array.from({ length: nodeCount }, (_, i) => i);
    const find = (x: number): number => (g[x] === x ? x : (g[x] = find(g[x])));
    // the lower number wins, so everything joined to ground ends up in group 0
    const join = (a: number, b: number) => ((a = find(a)), (b = find(b)), (g[Math.max(a, b)] = Math.min(a, b)));
    for (const e of elements) {
      if (e.t === "Q") join(e.c, e.b), join(e.b, e.e);
      else if (e.t === "F") join(e.d, e.s); // its gate is insulated
      else if (e.t === "D") join(e.a, e.k);
      else if (e.t !== "OA") join(e.a, e.b);
    }
    return g.map((_, i) => find(i));
  }

  private addParts() {
    const s = this.built.snap,
      k = s.knobs;
    for (const p of this.mod.parts) {
      if (p.deco || p.kind === "EXT" || p.kind === "SW") continue;
      this.part(`m.${p.id}`, p.kind, p.label ?? p.id, siValue(p), p.pins.map((x) => `m:${x}`), { onBoard: true, def: p, into: pinCurrents(p.kind, `m.${p.id}`, p.kind === "NJF") });
    }
    for (const p of s.customParts as CustomPart[]) this.part(`u.${p.id}`, p.kind, p.label ?? p.id, siValue(p), p.gpins, { onBoard: true, def: p });
    if (s.power) {
      const src = (id: string, kind: AnyKind, label: string, a: string, b: string) => this.part(id, kind, label, "", [a, b]);
      src("src.fg", "FG", "FG", "tr:fg.out", "tr:fg.gnd");
      src("src.ps.p5", "DC", "+5V", "tr:ps.p5", "tr:ps.gnd");
      src("src.ps.m5", "DC", "−5V", "tr:ps.m5", "tr:ps.gnd2");
      src("src.ps.p12", "DC", "+12V", "tr:ps.p12", "tr:ps.gnd3");
      src("src.ps.m12", "DC", "−12V", "tr:ps.m12", "tr:ps.gnd4");
      src("src.adj.vp", "DC", "V+", "tr:adj.vp", "tr:adj.gnd");
      src("src.adj.vm", "DC", "V−", "tr:adj.vm", "tr:adj.gnd");
      this.part("src.ac1", "AC", "9V~", "", ["tr:ac.a", "tr:ac.ct"], { names: ["9V", "0V"] });
      this.part("src.ac2", "AC", "9V~", "", ["tr:ac.ct", "tr:ac.b"], { names: ["0V", "9V"] });
    }
    for (const n of [1, 2, 3, 4]) this.part(`vr${n}`, "VR", `VR${n}`, `${VR_LABELS[`vr${n}`]} · ${Math.round((k[`vr${n}`] ?? 0.5) * 100)}%`, ["a", "b", "c"].map((x) => `tr:vr${n}.${x}`));
    // `el2`: a second branch beside the first (the capacitance of a scope input in Real Lab mode)
    const two = (id: string, kind: AnyKind, label: string, a: string, b: string, el = id, el2?: string) =>
      this.part(id, kind, label, "", [a, b], { into: el2 ? [[[el, 1], [el2, 1]], [[el, -1], [el2, -1]]] : [[[el, 1]], [[el, -1]]] });
    two("spk", "SPK", "Speaker", "tr:spk.p", "tr:spk.n");
    two("dvm.v", "VM", "DC VOLTAGE meter", "tr:dvm.v", "tr:dvm.com", "dvm.r");
    two("dvm.a", "AMM", "DC VOLTAGE meter", "tr:dvm.a", "tr:dvm.com", "dvm.am");
    two("m1", "VM", "DC V", "tr:m1.p", "tr:m1.n", "m1.r");
    two("m2", "AMM", "DC mA", "tr:m2.p", "tr:m2.n", "m2.am");
    two("m2.1a", "AMM", "DC 1A", "tr:m2.p1a", "tr:m2.n", "m2.am1");
    two("m3", "VM", "AC V", "tr:m3.p", "tr:m3.n", "m3.r");
    two("m4", "AMM", "AC mA", "tr:m4.p", "tr:m4.n", "m4.am");
    two("m4.1a", "AMM", "AC 1A", "tr:m4.p1a", "tr:m4.n", "m4.am1");
    // the scope's inputs: 1 MΩ to its own common
    if (s.leads["osc.ch1"]) two("ch1", "SCOPE", "CH1", "osc.ch1", "osc.ch1g", "osc.r1", "osc.c1");
    if (s.leads["osc.ch2"]) two("ch2", "SCOPE", "CH2", "osc.ch2", "osc.ch2g", "osc.r2", "osc.c2");
    if (this.built.nodeOf("osc.ch1g") !== 0) this.part("osc.leak", "R", "scope", "1MΩ", ["osc.ch1g", "earth"]);
    for (const [id, mode] of [["dmm", s.dmmMode], ["dmm2", s.dmm2Mode ?? "dca"]] as const) {
      if (mode === "off") continue;
      const amps = mode === "dca" || mode === "aca",
        volts = mode === "dcv" || mode === "acv";
      two(id, amps ? "AMM" : volts ? "VM" : "OHM", id === "dmm" ? "DMM 1" : "DMM 2", `${id}.v`, `${id}.com`, `${id}.${amps ? "am" : volts ? "r" : "src"}`);
    }
  }

  private addNets() {
    const { built, mod } = this;
    const s = built.snap;
    const add = (jack: string) => {
      const n = built.nodeOf(jack);
      this.netByJack.set(jack, n);
      let net = this.nets.get(n);
      if (!net) this.nets.set(n, (net = { id: n, name: "", state: "floating", jacks: [], v: null, rel: null, group: -1, pins: [] }));
      net.jacks.push(jack);
    };
    add("earth");
    for (const j of mod.jacks) add(`m:${j.id}`);
    for (const j of TRAINER_JACKS) add(`tr:${j.id}`);
    for (const p of this.parts.values()) for (const q of p.pins) if (!this.netByJack.has(q.jack)) add(q.jack);
    for (const l of Object.keys(s.leads)) if (!this.netByJack.has(l)) add(l);
    for (const w of s.wires) for (const j of [w.a, w.b]) if (!this.netByJack.has(j)) add(j);
    for (const p of this.parts.values()) p.pins.forEach((q, pin) => this.nets.get(q.net)!.pins.push({ part: p.id, pin }));
    let k = 0;
    const used = new Set<string>();
    for (const net of this.nets.values()) {
      net.rel = this.netStats(net);
      const tie = this.built.tieOf(net.jacks[0]);
      net.group = net.id === 0 ? 0 : tie ? (this.groups[tie.node] ?? 0) : -1;
      net.v = net.group === 0 ? net.rel : null;
      net.state = net.id === 0 ? "ground" : net.v ? "live" : "floating";
      if (net.id === 0) {
        net.name = "GND";
        continue;
      }
      // a net is called after the supply feeding it, or a test point or terminal printed on it
      const supply = net.jacks.map((j) => SUPPLY[j]).find(Boolean);
      const printed = net.jacks
        .filter((j) => j.startsWith("m:"))
        .map((j) => ({ j, d: mod.jacks.find((x) => `m:${x.id}` === j) }))
        .filter((x) => x.d?.label && !mod.breadboard)
        .sort((x, y) => +/^TP/.test(y.d!.label!) - +/^TP/.test(x.d!.label!))[0];
      let name = supply && (net.jacks.length > 1 || !printed) ? supply : printed ? `${printed.d!.label} (${printed.j.slice(2).split(".")[0]})` : "";
      if (!name || used.has(name)) name = `N${++k}`;
      used.add(name);
      net.name = name;
    }
  }

  private netStats(net: Net): Stats | null {
    const r = this.result;
    if (net.id === 0) return { mean: 0, min: 0, max: 0, rms: 0 };
    if (!r || !r.nodeStats.length) return null;
    const tie = this.built.tieOf(net.jacks[0]);
    if (!tie) return null;
    const s = r.nodeStats,
      k = tie.node * 4;
    let out: Stats = tie.node === 0 ? { mean: 0, min: 0, max: 0, rms: 0 } : { mean: s[k], min: s[k + 1], max: s[k + 2], rms: s[k + 3] };
    // an unloaded supply in between: its own voltage on top
    for (const { w, sign } of tie.plus) out = addWave(out, w, sign);
    return out;
  }

  private partState(p: PartInfo): PartState {
    if ((this.built.snap.damaged ?? []).includes(p.id)) return "burnt";
    if (p.kind === "AMM" && (this.built.snap.fuses as string[] | undefined)?.includes(p.id)) return "burnt"; // its fuse
    if (p.pins.length > 1 && p.pins.every((q) => q.net === p.pins[0].net)) return "short";
    const known = p.pins.some((q) => q.into.some(([b]) => this.branch.has(b)));
    if (known) return p.pins.some((q) => Math.max(this.current(q.into).rms, Math.abs(this.current(q.into).mean)) >= NO_CURRENT) ? "active" : "idle";
    const alone = (q: PartInfo["pins"][number]) => {
      const n = this.nets.get(q.net)!;
      return n.id !== 0 && n.pins.filter((x) => x.part !== p.id).length === 0;
    };
    const lone = p.pins.filter(alone).length;
    if (p.pins.length - lone < 2) return "open";
    // everything beyond it is a dead end, or nothing in its circuit is a source
    return p.pins.some((q) => this.nets.get(q.net)!.rel) ? "open" : "unpowered";
  }

  /** current of every cord, clip, lead and printed line */
  private addCords() {
    const { built, mod } = this;
    const s = built.snap;
    interface E {
      id: string;
      a: string;
      b: string;
      r: number;
    }
    const edges: E[] = [];
    const broken = new Set((s.hidden ?? []).map((h) => h.el));
    for (const w of s.wires)
      if (broken.has(`w.${w.id}`)) this.cords.set(w.id, { id: w.id, a: w.a, b: w.b, i: [], shared: false, net: built.nodeOf(w.a) });
      else if (w.a !== w.b) edges.push({ id: w.id, a: w.a, b: w.b, r: R_CORD });
    for (const [l, j] of Object.entries(s.leads)) if (j) edges.push({ id: `lead:${l}`, a: l, b: j, r: R_CORD });
    mod.traces.forEach((tr, t) => {
      let prev: string | null = null,
        k = 0;
      for (const p of tr) {
        if (typeof p !== "string") continue;
        if (prev && prev !== p) edges.push({ id: `trace:${t}:${k++}`, a: `m:${prev}`, b: `m:${p}`, r: R_TRACE });
        prev = p;
      }
    });
    (mod.links ?? []).forEach(([a, b], i) => edges.push({ id: `link:${i}`, a: `m:${a}`, b: `m:${b}`, r: R_TRACE }));
    for (const e of mod.earth ?? []) edges.push({ id: `earth:${e}`, a: `m:${e}`, b: "earth", r: R_TRACE });
    for (const g of TRAINER_GROUNDS) edges.push({ id: `chassis:${g}`, a: `tr:${g}`, b: "earth", r: R_TRACE });
    edges.push({ id: "osc.common", a: "osc.ch1g", b: "osc.ch2g", r: R_TRACE });
    if (!s.leads["osc.ch1g"] && !s.leads["osc.ch2g"]) edges.push({ id: "osc.earth", a: "osc.ch1g", b: "earth", r: R_TRACE });

    // what each socket receives from its cords = what its component pins take
    const take = new Map<string, Map<string, number>>();
    const into = (v: string) => take.get(v) ?? (take.set(v, new Map()), take.get(v)!);
    const addTo = (m: Map<string, number>, c: Iterable<[string, number]>, k: number) => {
      for (const [b, x] of c) {
        const y = (m.get(b) ?? 0) + k * x;
        if (Math.abs(y) < 1e-9) m.delete(b);
        else m.set(b, y);
      }
    };
    for (const p of this.parts.values()) for (const q of p.pins) addTo(into(q.jack), q.into, 1);

    const at = new Map<string, Set<E>>();
    for (const e of edges) for (const v of [e.a, e.b]) (at.get(v) ?? (at.set(v, new Set()), at.get(v)!)).add(e);
    const put = (e: E, i: Combo, shared: boolean) => this.cords.set(e.id, { id: e.id, a: e.a, b: e.b, i, shared, net: built.nodeOf(e.a) });
    // 1) dead ends inwards: the last cord to a socket carries exactly what that socket takes
    const queue = [...at.keys()].filter((v) => at.get(v)!.size === 1);
    while (queue.length) {
      const v = queue.pop()!;
      const es = at.get(v)!;
      if (es.size !== 1) continue;
      const e = [...es][0];
      const o = e.a === v ? e.b : e.a;
      const need = into(v);
      put(e, [...need].map(([b, x]) => [b, e.b === v ? x : -x]), false);
      addTo(into(o), need, 1);
      es.delete(e);
      at.get(o)!.delete(e);
      if (at.get(o)!.size === 1) queue.push(o);
    }
    // 2) what is left are loops of cords: the split follows equal lead resistances
    const seen = new Set<string>();
    for (const v0 of at.keys()) {
      if (seen.has(v0) || !at.get(v0)!.size) continue;
      const vs: string[] = [v0];
      seen.add(v0);
      const es = new Set<E>();
      for (let i = 0; i < vs.length; i++)
        for (const e of at.get(vs[i])!) {
          es.add(e);
          const o = e.a === vs[i] ? e.b : e.a;
          if (!seen.has(o)) {
            seen.add(o);
            vs.push(o);
          }
        }
      this.solveLoops(vs, [...es], into, put);
    }
  }

  private solveLoops(vs: string[], es: { id: string; a: string; b: string; r: number }[], take: (v: string) => Map<string, number>, put: (e: { id: string; a: string; b: string; r: number }, i: Combo, shared: boolean) => void) {
    const idx = new Map(vs.map((v, i) => [v, i]));
    const cols = [...new Set(vs.flatMap((v) => [...take(v).keys()]))];
    const n = vs.length - 1; // the last socket is the reference
    const m = n + cols.length;
    const A = Array.from({ length: n }, () => new Float64Array(m));
    for (const e of es) {
      const i = idx.get(e.a)!,
        j = idx.get(e.b)!,
        g = 1 / e.r;
      if (i < n) A[i][i] += g;
      if (j < n) A[j][j] += g;
      if (i < n && j < n) {
        A[i][j] -= g;
        A[j][i] -= g;
      }
    }
    vs.forEach((v, i) => {
      if (i < n) cols.forEach((c, k) => (A[i][n + k] = -(take(v).get(c) ?? 0)));
    });
    // the matrix is a grounded Laplacian: positive definite, no pivoting needed
    for (let c = 0; c < n; c++)
      for (let r = 0; r < n; r++) {
        if (r === c || !A[r][c]) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < m; k++) A[r][k] -= f * A[c][k];
      }
    const u = (i: number, k: number) => (i < n ? A[i][n + k] / A[i][i] : 0);
    const connectedWithout = (skip: (typeof es)[number]) => {
      const seen = new Set([skip.a]);
      const st = [skip.a];
      while (st.length) {
        const v = st.pop()!;
        if (v === skip.b) return true;
        for (const e of es)
          if (e !== skip && (e.a === v || e.b === v)) {
            const o = e.a === v ? e.b : e.a;
            if (!seen.has(o)) {
              seen.add(o);
              st.push(o);
            }
          }
      }
      return false;
    };
    for (const e of es) {
      const i = idx.get(e.a)!,
        j = idx.get(e.b)!;
      const c: Combo = [];
      cols.forEach((b, k) => {
        const x = (u(i, k) - u(j, k)) / e.r;
        if (Math.abs(x) > 1e-9) c.push([b, x]);
      });
      put(e, c, connectedWithout(e));
    }
  }

  /* ---------------------------------------------------------------- */
  /* values                                                             */
  /* ---------------------------------------------------------------- */
  netOf(jack: string): Net | null {
    const n = this.netByJack.get(jack) ?? this.built.nodeOf(jack);
    return this.nets.get(n) ?? null;
  }

  /** samples of a net's voltage over one period, null when nothing sets it or nothing varies */
  netWave(net: Net): Float64Array | null {
    return this.cached(`v${net.id}`, () => {
      const d = this.result?.detail;
      const K = this.points;
      if (!d || !K || !net.rel) return null;
      const out = new Float64Array(K);
      if (net.id === 0) return out;
      const tie = this.built.tieOf(net.jacks[0]);
      if (!tie) return null;
      for (let j = 0; j < K; j++) {
        let v = tie.node ? d.nodeWave[tie.node * K + j] : 0;
        for (const { w, sign } of tie.plus) v += sign * sourceValue(w, (j / K) * this.period);
        out[j] = v;
      }
      return out;
    });
  }

  private cached(key: string, f: () => Float64Array | null) {
    let w = this.waves.get(key);
    if (w === undefined) this.waves.set(key, (w = f()));
    return w;
  }

  comboWave(c: Combo): Float64Array | null {
    const d = this.result?.detail;
    const K = this.points;
    if (!d || !K) return null;
    return this.cached(JSON.stringify(c), () => {
      const out = new Float64Array(K);
      for (const [b, x] of c) {
        const k = this.branch.get(b);
        if (k !== undefined) for (let j = 0; j < K; j++) out[j] += x * d.wave[k * K + j];
      }
      return out;
    });
  }

  /** a branch the solver left out carries no current: it is not part of any closed circuit */
  current(c: Combo): Stats {
    const d = this.result?.detail;
    const terms = d ? c.filter(([b]) => this.branch.has(b)) : [];
    if (!d || !terms.length) return { mean: 0, min: 0, max: 0, rms: 0 };
    let mean = 0;
    for (const [b, x] of terms) mean += x * d.stats[this.branch.get(b)! * 4];
    if (terms.length === 1) {
      const k = this.branch.get(terms[0][0])! * 4,
        x = terms[0][1];
      const [lo, hi] = [x * d.stats[k + 1], x * d.stats[k + 2]];
      return { mean, min: Math.min(lo, hi), max: Math.max(lo, hi), rms: Math.abs(x) * d.stats[k + 3] };
    }
    const w = this.comboWave(terms);
    return w ? { ...waveStats(w), mean } : { mean, min: mean, max: mean, rms: Math.abs(mean) };
  }

  /** voltage of one net above another (null when nothing sets it) */
  between(a: Net, b: Net): Stats | null {
    if (a.id === b.id) return { mean: 0, min: 0, max: 0, rms: 0 };
    if (!a.rel || !b.rel || a.group !== b.group) return null;
    if (b.id === 0) return a.rel;
    if (a.id === 0) return { mean: -b.rel.mean, min: -b.rel.max, max: -b.rel.min, rms: b.rel.rms };
    const mean = a.rel.mean - b.rel.mean;
    const wa = this.netWave(a),
      wb = this.netWave(b);
    if (!wa || !wb) return { mean, min: mean, max: mean, rms: Math.abs(mean) };
    return { ...waveStats(wa.map((x, j) => x - wb[j])), mean };
  }

  /** mean power a part takes in (negative: it delivers), from the same voltages and currents as shown */
  power(p: PartInfo): number | null {
    const nets = p.pins.map((q) => this.nets.get(q.net)!);
    if (nets.some((n) => !n.rel || n.group !== nets[0].group)) return null;
    // against the last pin, so that a circuit without ground needs no reference
    const ref = nets.length - 1;
    if (!this.period) return p.pins.reduce((s, q, k) => s + (nets[k].rel!.mean - nets[ref].rel!.mean) * this.current(q.into).mean, 0);
    let sum = 0;
    const wr = this.netWave(nets[ref])!;
    p.pins.forEach((q, k) => {
      const v = this.netWave(nets[k]),
        i = this.comboWave(q.into);
      if (k !== ref && v && i) for (let j = 0; j < this.points; j++) sum += (v[j] - wr[j]) * i[j];
    });
    return sum / this.points;
  }

  /** the instant of the slowed-down view: phase 0..1 of the period */
  at(w: Float64Array | null, phase: number): number | null {
    if (!w) return null;
    const x = (((phase % 1) + 1) % 1) * w.length;
    const j = Math.floor(x) % w.length;
    return w[j] + (x - Math.floor(x)) * (w[(j + 1) % w.length] - w[j]);
  }

  /** a voltage as the chosen quantity; DC circuits have only one */
  pickV(net: Net, q: Quantity, phase: number): number | null {
    if (!net.v) return null;
    if (!this.period) return net.v.mean;
    return q === "rms" ? net.v.rms : q === "mean" ? net.v.mean : this.at(this.netWave(net), phase);
  }
  pickI(c: Combo, q: Quantity, phase: number): number {
    if (!this.period) return this.current(c).mean;
    return q === "rms" ? this.current(c).rms : q === "mean" ? this.current(c).mean : (this.at(this.comboWave(c), phase) ?? 0);
  }

  /** the largest absolute potential and current in view, for the scales */
  extremes() {
    let v = 0,
      i = 0;
    for (const n of this.nets.values()) if (n.v && n.pins.length) v = Math.max(v, Math.abs(n.v.min), Math.abs(n.v.max));
    for (const p of this.parts.values()) for (const q of p.pins) if (p.state === "active") i = Math.max(i, this.current(q.into).rms);
    return { v, i };
  }

  /* ---------------------------------------------------------------- */
  /* the electrical path between two places                             */
  /* ---------------------------------------------------------------- */
  /**
   * The shortest chain of cords, printed lines and components that joins two selections, preferring
   * components that carry current and avoiding the common ground when there is another way.
   * Components that are open or burnt conduct nothing and are never crossed. null = not connected.
   */
  path(from: Target, to: Target): Path | null {
    const ends = (t: Target): string[] => (t.kind === "part" ? (this.parts.get(t.id)?.pins.map((p) => p.jack) ?? []) : t.kind === "wire" ? [this.cords.get(t.id)?.a, this.cords.get(t.id)?.b].filter((x): x is string => !!x) : [t.jack]);
    const A = ends(from),
      B = new Set(ends(to));
    if (!A.length || !B.size) return null;
    type Step = { to: string; cost: number; cord?: string; part?: string };
    const adj = new Map<string, Step[]>();
    const link = (a: string, b: string, s: Omit<Step, "to">) => {
      for (const [x, y] of [[a, b], [b, a]]) (adj.get(x) ?? (adj.set(x, []), adj.get(x)!)).push({ ...s, to: y });
    };
    for (const c of this.cords.values()) link(c.a, c.b, { cost: c.a === "earth" || c.b === "earth" ? 8 : 0.05, cord: c.id });
    for (const p of this.parts.values()) {
      if (p.state === "open" || p.state === "burnt" || p.id === (from.kind === "part" ? from.id : "") || p.id === (to.kind === "part" ? to.id : "")) continue;
      const pairs = p.kind === "NJF" || p.kind === "NMOS" ? [[0, 2]] : p.pins.length === 3 && (p.kind === "NPN" || p.kind === "PNP") ? [[0, 2], [1, 2]] : p.pins.length === 3 ? [[0, 1], [1, 2]] : [[0, 1]];
      // a voltmeter or a scope input is no path a student means
      const cost = p.kind === "VM" || p.kind === "SCOPE" || p.id === "osc.leak" ? 40 : p.state === "active" ? 1 : 4;
      for (const [i, j] of pairs) link(p.pins[i].jack, p.pins[j].jack, { cost, part: p.id });
    }
    const dist = new Map<string, number>(A.map((v) => [v, 0]));
    const prev = new Map<string, { v: string; s: Step }>();
    const open = new Set(A);
    let end: string | null = null;
    while (open.size) {
      let v = "",
        best = Infinity;
      for (const x of open) if (dist.get(x)! < best) (best = dist.get(x)!), (v = x);
      open.delete(v);
      if (B.has(v)) {
        end = v;
        break;
      }
      for (const s of adj.get(v) ?? []) {
        const nd = best + s.cost;
        if (nd < (dist.get(s.to) ?? Infinity)) {
          dist.set(s.to, nd);
          prev.set(s.to, { v, s });
          open.add(s.to);
        }
      }
    }
    if (end === null) return null;
    const cords: string[] = [],
      parts: string[] = [],
      jacks = [end];
    for (let v = end; prev.has(v); v = prev.get(v)!.v) {
      const { s } = prev.get(v)!;
      if (s.cord) cords.unshift(s.cord);
      if (s.part) parts.unshift(s.part);
      jacks.unshift(prev.get(v)!.v);
    }
    return { cords, parts, jacks, ground: jacks.includes("earth") };
  }
}

export type Target = { kind: "part"; id: string } | { kind: "net"; jack: string } | { kind: "wire"; id: string };
export interface Path {
  cords: string[];
  /** components crossed, in order (without the two ends) */
  parts: string[];
  jacks: string[];
  /** it goes through the common ground */
  ground: boolean;
}

export function waveStats(w: Float64Array): Stats {
  let s = 0,
    q = 0,
    min = Infinity,
    max = -Infinity;
  for (const x of w) {
    s += x;
    q += x * x;
    if (x < min) min = x;
    if (x > max) max = x;
  }
  return { mean: s / w.length, min, max, rms: Math.sqrt(q / w.length) };
}

/** a source's own voltage added to a steady or unloaded potential */
function addWave(s: Stats, w: Waveform, sign: 1 | -1): Stats {
  if (w.kind === "dc") {
    const d = sign * w.v,
      mean = s.mean + d;
    return { mean, min: s.min + d, max: s.max + d, rms: Math.sqrt(Math.max(s.rms * s.rms + 2 * s.mean * d + d * d, 0)) };
  }
  const ms = (w.amp * w.amp) / (w.kind === "square" ? 1 : w.kind === "sine" ? 2 : 3);
  const d = sign * w.offset;
  // the unloaded end of a source follows a steady point in every circuit of this bench
  return { mean: s.mean + d, min: s.min + d - w.amp, max: s.max + d + w.amp, rms: Math.sqrt(Math.max(s.rms * s.rms + 2 * s.mean * d + d * d + ms, 0)) };
}
