/**
 * A careful student: wires each circuit as the sheet says, turns the knobs until the instruments
 * show the setting asked for, and writes down what the instruments show, through the same readings
 * the app offers in the tables. Used to check theory, charts and report against real measurements.
 */
import "./storage";
import { stepBench } from "./bench";
import { SEQ_VDIV, useBench, type DmmMode, type Snapshot } from "../../src/store/bench";
import { EXPERIMENT_BY_ID } from "../../src/lab/experiments";
import { buildCircuit, planTiming } from "../../src/lab/netlist";
import { runSimulation } from "../../src/sim/solver";
import { computeReadings, useSim } from "../../src/lab/simController";
import { measure } from "../../src/sim/measure";
import { currentSetup, currentWave, instrumentReadings } from "../../src/lab/readings";
import { sourceOf, toCell, type LiveReading } from "../../src/lab/results";
import { calcOf, ctxOf, unitOf } from "../../src/lab/theory";
import type { LabMode } from "../../src/lab/realism";
import type { LeadId } from "../../src/lab/types";

const st = () => useBench.getState();
let n = 0;
/** compute the bench as it stands and put the result on the instruments */
export function settle() {
  const s = st();
  const built = buildCircuit(s as Snapshot);
  const res = runSimulation({ seq: ++n, circuit: built.circuit, probes: built.probes, ...planTiming(built, s.scope.tdiv), maxPoints: 8000 });
  if (!res.ok) throw new Error(`no solution: ${res.message}`);
  // the snapshot keeps the store's own knobs object, as the app's does
  built.snap.knobs = s.knobs;
  useSim.setState({ result: res, built, readings: computeReadings(res, built), ch: [res.data.ch1 ? measure(res.t, res.data.ch1) : null, res.data.ch2 ? measure(res.t, res.data.ch2) : null], busy: false, error: null, version: n });
}
export function open(ex: string, i: number, mode: LabMode, patch: Partial<Snapshot> = {}, knobs: Record<string, number> = {}) {
  const { snap, step } = stepBench(ex, i);
  if (st().experimentId !== ex) st().setExperiment(ex);
  st().setStep(i);
  const sc = snap.scope;
  const ch = step.scope?.ch;
  useBench.setState({ ...snap, ...patch, leads: { ...snap.leads, ...(patch.leads ?? {}) }, labMode: mode, knobs: { ...snap.knobs, ...knobs }, scope: { ...sc, tdiv: step.scope?.tdiv ?? sc.tdiv, ch: [{ ...sc.ch[0], ...ch?.[0] }, { ...sc.ch[1], ...ch?.[1] }] as typeof sc.ch } });
  settle();
}
export const knob = (id: string, v: number) => (st().setKnob(id, v), settle());
const base = (f: LiveReading | undefined) => f?.value ?? null;
export function read(name: string): LiveReading {
  // the range switch of the panel meter, and the volts per division, as the signal needs them
  if (name === "DC VOLTAGE") {
    const fine = Math.abs(useSim.getState().readings.dvm.v) < 9.995 ? 1 : 0;
    if ((st().knobs["dvm.rng"] ?? 0) !== fine) knob("dvm.rng", fine);
  }
  const ch = name.startsWith("CH1") ? 0 : name.startsWith("CH2") ? 1 : null;
  if (ch !== null && !name.endsWith(" f")) {
    const m = useSim.getState().ch[ch]!;
    const span = st().scope.ch[ch].coupling === "AC" ? m.vpp : 2 * Math.max(Math.abs(m.max), Math.abs(m.min));
    const vdiv = SEQ_VDIV.find((v) => span <= 7.5 * v) ?? 10;
    useBench.setState((s) => ({ scope: { ...s.scope, ch: s.scope.ch.map((c, i) => (i === ch ? { ...c, vdiv } : c)) as typeof s.scope.ch } }));
  }
  const { ready, list } = instrumentReadings();
  if (!ready) throw new Error("the instruments are not settled");
  const r = list.find((x) => x.name.startsWith(name));
  if (!r) throw new Error(`no reading ${name} among ${list.map((x) => x.name)}`);
  return r;
}
/** turn a knob until a reading (in base units) reaches the target; the reading must change one way with the knob */
export function turn(id: string, get: () => number | null, want: number, lo = 0, hi = 1, steps = 16): boolean {
  knob(id, lo);
  const a = get() ?? 0;
  knob(id, hi);
  const b = get() ?? 0;
  const up = b > a;
  if (want < Math.min(a, b) - 1e-12 || want > Math.max(a, b) + 1e-12) {
    // the end of the knob's travel is good enough when it is this close
    const end = Math.abs(a - want) < Math.abs(b - want) ? lo : hi;
    if (Math.min(Math.abs(a - want), Math.abs(b - want)) > 0.03 * Math.abs(want)) return false;
    knob(id, end);
    return true;
  }
  let x = lo,
    y = hi;
  for (let k = 0; k < steps; k++) {
    const m = (x + y) / 2;
    knob(id, m);
    if ((get() ?? 0) < want === up) x = m;
    else y = m;
  }
  knob(id, (x + y) / 2);
  return true;
}
/** the exact value behind an instrument (the display's digits are too coarse to steer by) */
const exact = {
  dvm: () => useSim.getState().readings.dvm.v,
  dmm: () => useSim.getState().readings.dmm.value,
  dmm2: () => useSim.getState().readings.dmm2.value,
};
/** a suite can look at the bench each time a reading is about to be written down */
let onWrite: ((ex: string, table: string, r: number, c: number, x: LiveReading) => void) | null = null;
export const watchWrites = (f: typeof onWrite) => void (onWrite = f);
/** write a reading into a cell the way the table's buttons do */
export function write(ex: string, table: string, r: number, c: number, x: LiveReading) {
  onWrite?.(ex, table, r, c, x);
  const text = toCell(x, unitOf(table, c));
  if (text === null) throw new Error(`${x.name} (${x.unit}) does not belong in ${table} column ${c}`);
  st().setCell(ex, table, r, c, text, sourceOf(x, unitOf(table, c)));
}
/** keep the scope's screen the way the "record waveform" button does */
export function record(ex: string, step: number) {
  const w = currentWave(1);
  if (!w) throw new Error(`${ex} step ${step}: no waveform`);
  st().setWork(ex, (k) => ({ waves: { ...k.waves, [step]: w }, setups: { ...k.setups, [step]: currentSetup(step, 1) } }));
}
/** move the panel meter's two cords somewhere else, read it, and put them back */
function dvmAt(red: string, black: string): LiveReading {
  const wires = st().wires;
  useBench.setState({ wires: wires.map((w) => (w.a === "tr:dvm.v" ? { ...w, b: red } : w.a === "tr:dvm.com" ? { ...w, b: black } : w)) });
  settle();
  const r = read("DC VOLTAGE");
  useBench.setState({ wires });
  settle();
  return r;
}
function calc(ex: string, table: string, r: number, c: number, meters?: { ie?: number; ic?: number }) {
  const v = calcOf(table, r, c, ctxOf(st().results[ex], st().resultSources[ex]), meters);
  if (!v) throw new Error(`nothing to calculate ${table} ${r} ${c} from`);
  st().setCell(ex, table, r, c, v.text, "c");
}
const rows = (ex: string, t: string) => EXPERIMENT_BY_ID[ex].tables.find((x) => x.id === t)!.rows;
const FINE = { "dvm.rng": 1 };
const mode = (dmmMode: DmmMode, dmm2Mode: DmmMode = "dca") => ({ dmmMode, dmm2Mode });

/** the cells a real sweep cannot reach on this bench, by table */
export const unreached: string[] = [];

export const LABS: Record<string, (m: LabMode) => void> = {
  ex1(m) {
    const ex = "ex1";
    // diode test, both ways round, of each diode's own sockets
    const pins: [string, string][] = [["m:a.d1a", "m:a.d1k"], ["m:a.d2a", "m:a.d2k"], ["m:a.d3a", "m:a.d3k"], ["m:e.A", "m:e.k4"]];
    pins.forEach(([a, k], r) => {
      open(ex, 0, m, { leads: { "dmm.v": a, "dmm.com": k } as Record<LeadId, string> });
      write(ex, "t11", r, 0, read("DMM 1"));
      open(ex, 0, m, { leads: { "dmm.v": k, "dmm.com": a } as Record<LeadId, string> });
      write(ex, "t11", r, 1, read("DMM 1"));
    });
    const sweep = (i: number, t: string, id: string) => {
      open(ex, i, m, {}, FINE);
      rows(ex, t).forEach((x, r) => {
        if (!turn(id, exact.dvm, Number(x))) return void unreached.push(`${t} ${x}`);
        write(ex, t, r, 0, read("DC VOLTAGE"));
        write(ex, t, r, 1, read("DMM 1"));
      });
    };
    sweep(2, "t12", "vr2");
    sweep(4, "t12g", "vr2");
    sweep(3, "t13", "vr2");
    sweep(5, "t14f", "vr2");
    sweep(7, "t15", "vr3");
    sweep(8, "t16", "vr3");
    open(ex, 6, m, {}, {});
    rows(ex, "t14").forEach((x, r) => {
      if (!turn("adj.v", exact.dmm2, Number(x))) return void unreached.push(`t14 ${x}`);
      write(ex, "t14", r, 0, read("DMM 2"));
      write(ex, "t14", r, 1, read("DMM 1"));
      write(ex, "t14", r, 2, read("DC VOLTAGE"));
    });
  },
  ex2(m) {
    rows("ex2", "t2").forEach((_, r) => {
      open("ex2", r + 1, m, {}, r === 1 ? { "fg.func": 0, "fg.amp": Math.SQRT1_2, "fg.range": 2, "fg.freq": 0 } : [2, 3, 4, 5, 6, 7].includes(r) ? { "fg.func": 0, "fg.amp": Math.SQRT1_2, "fg.range": 2, "fg.freq": 0 } : r >= 9 && r <= 14 ? { "fg.func": 2, "fg.amp": Math.SQRT1_2, "fg.range": 2, "fg.freq": 0 } : {});
      useBench.setState((s) => ({ scope: { ...s.scope, ch: [{ ...s.scope.ch[0], coupling: "DC" }, { ...s.scope.ch[1], coupling: "DC" }] } }));
      // bias knob of ADJUST POWER at its minimum of 3 V, as the steps say
      settle();
      write("ex2", "t2", r, 0, read("CH1 Vpp"));
      write("ex2", "t2", r, 1, read("CH2 max"));
      write("ex2", "t2", r, 2, read("CH2 min"));
      read("CH1 Vpp");
      read("CH2 Vpp");
      record("ex2", r + 1);
    });
  },
  ex3(m) {
    const both = (r: number) => {
      useBench.setState(mode("dcv"));
      settle();
      write("ex3", "t31", r, 0, read("DMM 1"));
      useBench.setState(mode("acv"));
      settle();
      write("ex3", "t31", r, 1, read("DMM 1"));
    };
    [[0, 1], [2, 4], [4, 7]].forEach(([i, r]) => (open("ex3", i, m), both(r)));
    [[1, 2], [3, 5], [5, 8]].forEach(([i, r]) => {
      open("ex3", i, m, {}, { vr4: 0 });
      both(r);
      open("ex3", i, m, {}, { vr4: 1 });
      both(r + 1);
    });
    open("ex3", 0, m, { leads: { "dmm.v": "tr:ac.a", "dmm.com": "tr:ac.ct" } as never });
    both(0);
  },
  ex4(m) {
    const bb = (s: string) => `m:bb.${s}`;
    // NPN in a1 a3 a5 (C B E), PNP in a7 a9 a11
    [["b", 1, 3, 5], ["b", 7, 9, 11]].forEach(([, c, b, e], r) => {
      const rd = (red: unknown, blk: unknown, k: number) => {
        open("ex4", 0, m, { leads: { "dmm.v": bb(`e${red}`), "dmm.com": bb(`e${blk}`) } as never });
        write("ex4", "t40", r, k, read("DMM 1"));
      };
      if (r === 0) rd(b, e, 0), rd(b, c, 1), rd(c, e, 2);
      else rd(e, b, 0), rd(c, b, 1), rd(c, e, 2);
    });
    const table = (i: number, t: string) => {
      rows("ex4", t).forEach((x, r) => {
        open("ex4", i, m, {}, FINE);
        const want = x === "cut-off" ? 0 : x === "saturation" ? null : Number(x) / 1e3;
        if (want === null) knob("vr2", 0);
        else if (want === 0) knob("vr2", t === "t41" ? 1 : 0);
        else if (!turn("vr2", exact.dmm, want)) return void unreached.push(`${t} ${x}`);
        write("ex4", t, r, 0, read("DMM 1"));
        write("ex4", t, r, 1, read("mA meter"));
        write("ex4", t, r, 2, read("DC VOLTAGE"));
        write("ex4", t, r, 5, read("DMM 2"));
        const [b, e] = t === "t41" ? ["m:a.q2b", "m:a.q2e"] : ["m:a.q1b", "m:a.q1e"];
        if (r && want !== null) write("ex4", t, r, 3, dvmAt("m:a.s7", "tr:ps.gnd"));
        write("ex4", t, r, 4, dvmAt("m:p.v12", "tr:ps.gnd"));
        if (r) write("ex4", t, r, 6, dvmAt(b, e));
        if (r && want !== null) calc("ex4", t, r, 7);
      });
    };
    table(1, "t41");
    table(2, "t42pnp");
    EXPERIMENT_BY_ID.ex4.tables.find((x) => x.id === "t42")!.rows.forEach((_, r) => {
      if (!r) return;
      open("ex4", 3, m, {}, FINE);
      turn("vr2", exact.dmm, (r * 10) / 1e3);
      EXPERIMENT_BY_ID.ex4.tables.find((x) => x.id === "t42")!.cols.forEach((v, c) => {
        if (!turn("vr1", exact.dvm, Number(v), 0, 1, 14)) return void unreached.push(`t42 ${r} ${v}`);
        write("ex4", "t42", r, c, read("DMM 2"));
      });
    });
  },
  ex5(m) {
    // operating point: no signal; V_CE = 6 V for A and C, V_C = 6 V for B
    [[0, 0, "vr4", false], [2, 2, "vr4", true], [3, 4, "vr4", true], [4, 6, "vr2", false]].forEach(([i, r, id, vc]) => {
      open("ex5", i as number, m, vc ? { wires: stepBench("ex5", i as number).snap.wires.map((w) => (w.a === "tr:dvm.com" ? { ...w, b: "tr:ps.gnd" } : w)) } : {}, { ...FINE, "fg.amp": 0 });
      if (!turn(id as string, exact.dvm, 6)) throw new Error(`ex5 step ${i}: no operating point`);
      const kn = { ...st().knobs };
      open("ex5", i as number, m, {}, { ...kn, "fg.amp": 0 });
      write("ex5", "t51", r as number, 0, read("DMM 2"));
      write("ex5", "t51", r as number, 1, read("DMM 1"));
      write("ex5", "t51", r as number, 3, read("DC VOLTAGE"));
      write("ex5", "t51", r as number, 4, dvmAt("m:a.qb", "m:a.qe"));
      calc("ex5", "t51", r as number, 2);
      const q = (r as number) / 2;
      const ac = (row: number, step: number) => {
        // a signal small enough to stay undistorted
        open("ex5", step, m, {}, { ...kn, "fg.amp": Math.sqrt(0.01 / 20), "fg.func": 0, "fg.range": 2, "fg.freq": 0 });
        write("ex5", "t52", row, 0, read("CH1 Vpp"));
        write("ex5", "t52", row, 1, read("CH2 Vpp"));
        calc("ex5", "t52", row, 2);
      };
      if (q === 0) ac(0, 1);
      if (q === 1) ac(1, 2);
      if (q === 2) ac(2, 3);
      if (q === 3) ac(3, 4), ac(4, 5);
    });
  },
  ex6(m) {
    open("ex6", 0, m, {}, { ...FINE, "fg.amp": 0 });
    turn("vr2", exact.dvm, 6);
    const kn = { ...st().knobs };
    const probe = (i: number, ch2: string, knobs: Record<string, number>, t: string, r: number, c: number) => {
      open("ex6", i, m, { leads: { "osc.ch2": ch2 } as never }, knobs);
      write("ex6", t, r, c, read("CH2 Vpp"));
    };
    open("ex6", 0, m, {}, { ...kn, "fg.amp": 0.1 });
    write("ex6", "t61", 0, 0, read("CH1 Vpp"));
    write("ex6", "t61", 0, 2, read("CH2 Vpp"));
    const meters = { ie: base(read("DMM 1"))! * 1e3, ic: base(read("DMM 2"))! * 1e3 };
    calc("ex6", "t61", 0, 3, meters);
    calc("ex6", "t61", 0, 5, meters);
    record("ex6", 0);
    probe(0, "m:b.qe", { ...kn, "fg.amp": 0.1 }, "t61", 0, 1);
    calc("ex6", "t61", 0, 4);
    // switch: V_BE with a third meter lead after the currents
    open("ex6", 1, m, {}, FINE);
    write("ex6", "t62", 0, 1, read("DMM 1"));
    write("ex6", "t62", 0, 2, read("DMM 2"));
    write("ex6", "t62", 0, 3, read("DC VOLTAGE"));
    write("ex6", "t62", 0, 0, dvmAt("m:c.qb", "m:c.qe"));
    const w = st().wires.filter((x) => x.a !== "tr:ps.p5");
    open("ex6", 1, m, { wires: w });
    write("ex6", "t62", 1, 1, read("DMM 1"));
    write("ex6", "t62", 1, 2, read("DMM 2"));
    write("ex6", "t62", 1, 3, read("DC VOLTAGE"));
    write("ex6", "t62", 1, 0, dvmAt("m:c.qb", "m:c.qe"));
    for (const [i, r] of [[2, 2], [3, 3]]) {
      open("ex6", i, m);
      write("ex6", "t63", r, 0, read("CH1 Vpp"));
      write("ex6", "t63", r, 4, read("CH2 Vpp"));
    }
    probe(2, "m:a.qb", {}, "t63", 0, 1);
    probe(2, "m:a.qc", {}, "t63", 0, 2);
    open("ex6", 2, m);
    write("ex6", "t63", 0, 0, read("CH1 Vpp"));
    probe(2, "m:c.qb", {}, "t63", 1, 3);
    probe(2, "m:c.c1", {}, "t63", 1, 4);
  },
  ex7(m) {
    const T = EXPERIMENT_BY_ID.ex7.tables.find((x) => x.id === "t71")!;
    T.rows.forEach((name, r) => {
      const vgs = r === 7 ? -4 : -0.5 * r;
      open("ex7", r ? 2 : 1, m, {}, r ? { vr4: 1 + vgs / 12, ...FINE } : {});
      if (r) turn("vr4", exact.dvm, vgs, 0.5, 1);
      T.cols.forEach((v, c) => {
        if (!turn("adj.v", exact.dmm, Number(v))) return void unreached.push(`t71 ${name} ${v}`);
        write("ex7", "t71", r, c, read("DMM 2"));
      });
    });
    open("ex7", 1, m);
    turn("adj.v", exact.dmm, 10);
    write("ex7", "t72", 0, 0, read("DMM 2"));
    open("ex7", 3, m);
    // the knob is turned until the ammeter first shows 0.00
    let k = 0.8;
    do knob("vr4", (k -= 0.0025));
    while (Math.abs(exact.dmm2()!) > 0.005 && k > 0);
    write("ex7", "t72", 0, 1, read("DMM 1"));
    calc("ex7", "t72", 0, 2);
    const T3 = EXPERIMENT_BY_ID.ex7.tables.find((x) => x.id === "t73")!;
    T3.cols.forEach((v, c) => {
      open("ex7", 4, m);
      if (Number(v) === 0) knob("vr4", 1);
      else turn("vr4", exact.dmm, Number(v), 0.5, 1);
      write("ex7", "t73", 0, c, read("DMM 2"));
    });
  },
  rc(m) {
    [0, 1, 2].forEach((i) => {
      open("rc", i, m);
      read("CH1 Vpp");
      read("CH2 Vpp");
      record("rc", i);
    });
    const T = EXPERIMENT_BY_ID.rc.tables[0];
    T.rows.forEach((x, r) => {
      const f = Number(x.replace("k", "e3"));
      const range = f >= 1e3 ? 2 : 1;
      open("rc", 3, m, {}, { "fg.range": range, "fg.freq": (f / (range === 2 ? 1e3 : 100) - 1) / 9 });
      useBench.setState((s) => ({ scope: { ...s.scope, tdiv: f < 1e3 ? 1e-3 : f < 4e3 ? 2e-4 : 5e-5 } }));
      settle();
      write("rc", "trc", r, 0, read("CH1 f"));
      write("rc", "trc", r, 1, read("CH1 Vpp"));
      write("rc", "trc", r, 2, read("CH2 Vpp"));
      // time cursors on the rising zero crossings of both channels (the sheet's 360·f·Δt)
      const w = currentWave(1)!;
      const cross = (d: number[]) => d.findIndex((y, k) => k > 0 && d[k - 1] < 0 && y >= 0);
      const at = (d: number[], from = 0) => ((k) => k + from - d[k + from] / (d[k + from] - d[k + from - 1]))(cross(d.slice(from)));
      const a = at(w.ch[0]!);
      const b = at(w.ch[1]!, Math.floor(a));
      useBench.setState((s) => ({ scope: { ...s.scope, cursors: "t", cur: { ...s.scope.cur, t1: 0, t2: ((b - a) * w.dt) / s.scope.tdiv } } }));
      write("rc", "trc", r, 3, read("360°·f·Δt"));
      useBench.setState((s) => ({ scope: { ...s.scope, cursors: "off" } }));
    });
  },
};
