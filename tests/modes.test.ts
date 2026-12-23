/** Teaching and Real Lab: what the table says differs, and nothing else. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { adviseDmm, compareIdeal, idealReading } from "../src/lab/advice";
import { limitOf, rangeOf, withError } from "../src/lab/dmm";
import { DMM_FUSE } from "../src/lab/dmm";
import { deviation, EFFECTS, scatter, TOLERANCE } from "../src/lab/realism";
import { buildCircuit } from "../src/lab/netlist";
import { computeReadings } from "../src/lab/simController";
import { acquire } from "../src/scope/renderScope";
import { DEFAULT_SCOPE, snapshotOf, useBench, type DmmMode, type ScopeSettings, type Snapshot } from "../src/store/bench";
import type { DmmId, PartKind } from "../src/lab/types";
import { allSteps, analyse, emptyBench, simulate, stepBench } from "./lib/bench";
import { near } from "./lib/check";

let n = 0;
const w = (a: string, b: string) => ({ id: `w${n++}`, a, b, color: "red" as const, kind: "wire" as const });
const GND = "tr:ps.gnd";
const base = (): Snapshot => emptyBench("breadboard");
const R = (id: string, value: number, a: string, b: string, kind: PartKind = "R") => ({ id, kind, value, label: id, pins: [`bb.${a}`, `bb.${b}`], gpins: [`m:bb.${a}`, `m:bb.${b}`] });
const leads = (v: string | null, com: string | null) => ({ ...base().leads, "dmm.v": v, "dmm.com": com, "osc.ch1": null, "osc.ch2": null });
function read(s: Snapshot, tdiv?: number) {
  useBench.setState({ fuses: [], damaged: [], ...s });
  const x = analyse(s, tdiv);
  assert.ok(x.r.ok, x.r.message);
  return { ...x, rd: computeReadings(x.r, x.b) };
}
const advice = (s: Snapshot, which: DmmId = "dmm", tdiv?: number) => {
  const { an, rd } = read(s, tdiv);
  return adviseDmm(an, which, rd[which]).map((x) => x.id);
};

/* ---- the table ---- */
test("the mode table names every effect once, in both languages", () => {
  assert.equal(new Set(EFFECTS.map((e) => e.id)).size, EFFECTS.length);
  for (const e of EFFECTS) for (const t of [e.name, e.teach, e.real]) assert.ok(t.en.trim() && t.ar.trim(), e.id);
  for (const id of ["loading", "burden", "meter", "digits", "source", "parts", "noise", "band", "sampling"]) assert.ok(EFFECTS.some((e) => e.id === id), id);
});

test("a part's deviation is fixed, inside its tolerance, and absent in Teaching mode", () => {
  const xs = Array.from({ length: 400 }, (_, i) => scatter(`part ${i}`));
  assert.ok(xs.every((x) => Math.abs(x) <= 0.8));
  assert.ok(Math.abs(xs.reduce((a, b) => a + b) / xs.length) < 0.08, "centred");
  for (const kind of Object.keys(TOLERANCE) as PartKind[]) {
    assert.equal(deviation("teach", "b", "x", { kind }), 1);
    const d = deviation("real", "b", "x", { kind });
    assert.equal(d, deviation("real", "b", "x", { kind }));
    assert.ok(Math.abs(d - 1) <= TOLERANCE[kind]!, kind);
  }
});

test("every step also solves in Real Lab mode, with the same elements but for the probe capacitance", () => {
  for (const { ex, i } of allSteps()) {
    const { snap, tdiv } = stepBench(ex, i);
    const t = buildCircuit(snap);
    const { r, b } = simulate({ ...snap, labMode: "real" }, tdiv);
    assert.ok(r.ok, `${ex}.${i}: ${r.message}`);
    assert.deepEqual(b.circuit.elements.map((e) => e.id).filter((id) => !id.startsWith("osc.c")), t.circuit.elements.map((e) => e.id), `${ex}.${i}`);
  }
});

test("tolerances move a divider by what they say, and Teaching gives the printed values", () => {
  const s: Snapshot = { ...base(), customParts: [R("R1", 1000, "a1", "a9"), R("R2", 1000, "b9", "a20")], wires: [w("tr:ps.p12", "m:bb.c1"), w("m:bb.c20", GND)], leads: leads("m:bb.c9", GND) };
  near(read(s).rd.dmm.value!, 6, 1e-3, "exact");
  const { rd, b } = read({ ...s, labMode: "real" });
  const r = (id: string) => (b.circuit.elements.find((e) => e.id === id) as { r: number }).r;
  const v = (b.circuit.elements.find((e) => e.id === "src.ps.p12") as { w: { v: number } }).w.v;
  assert.ok(r("u.R1") !== 1000 && Math.abs(r("u.R1") / 1000 - 1) <= 0.05);
  assert.ok(v !== 12 && Math.abs(v / 12 - 1) <= 0.02);
  near(rd.dmm.exact!, (v * r("u.R2")) / (r("u.R1") + r("u.R2")), 1e-3, "Ohm's law with the real values");
});

/* ---- multimeter ---- */
test("the meter's own error stays inside its limits on every range, and is the same every time", () => {
  for (const which of ["dmm", "dmm2"] as const)
    for (const mode of ["dcv", "acv", "dca", "aca", "diode"] as DmmMode[])
      for (const v of [0.012, 0.35, 1.9, 3.2, 27, 210, 390]) {
        if (mode === "diode" && v > 1.5) continue;
        const e = withError(which, mode, v)!;
        assert.equal(e, withError(which, mode, v));
        assert.ok(Math.abs(e - v) <= limitOf(mode, v)!.abs + 1e-9, `${which} ${mode} ${v}: ${e}`);
      }
});

test("ranges: 3999 counts, 600 V at most, and no 400 mV range for AC", () => {
  assert.equal(rangeOf("dcv", 0.3999)!.unit, "mV");
  assert.equal(rangeOf("dcv", 0.41)!.unit, "V");
  assert.equal(rangeOf("acv", 0.1)!.unit, "V");
  assert.equal(rangeOf("dcv", 601), null);
  assert.equal(rangeOf("acv", 599)!.dec, 0);
  assert.equal(rangeOf("dca", 401), null);
  // the manual: ±(0.5 % + 4) on the 40 V range
  near(limitOf("dcv", 12)!.abs, 0.06 + 0.04, 1e-9, "12 V");
  assert.equal(limitOf("ohm", 100)!.spec, false);
});

test("an average-responding AC range is right for a sine and wrong for a square wave", () => {
  const s = (fn: number): Snapshot => ({ ...base(), labMode: "real", dmmMode: "acv", knobs: { ...base().knobs, "fg.func": fn, "fg.amp": 1 }, leads: leads("tr:fg.out", "tr:fg.gnd") });
  const sine = read(s(0)).rd.dmm,
    square = read(s(2)).rd.dmm;
  near(sine.exact! / sine.trueAc!, 1, 2e-3, "sine");
  near(square.exact! / square.trueAc!, Math.PI / (2 * Math.SQRT2), 5e-3, "square reads 11 % high");
  near(read({ ...s(2), labMode: "teach" }).rd.dmm.value! / square.trueAc!, 1, 0.04, "Teaching shows the true RMS");
});

test("loose leads and a blown fuse get no invented error", () => {
  const s: Snapshot = { ...base(), labMode: "real", leads: leads("tr:ps.p12", null) };
  assert.equal(read(s).rd.dmm.value, 0);
  assert.equal(read({ ...s, dmmMode: "dca", fuses: ["dmm"], leads: leads("tr:ps.p12", GND) }).rd.dmm.value, 0);
});

/* ---- what the meter has to say about itself ---- */
const loop = (over: Partial<Snapshot>): Snapshot => ({ ...base(), customParts: [R("R1", 1000, "a1", "a9"), R("R2", 1000, "a10", "a20")], wires: [w("tr:ps.p12", "m:bb.c1"), w("m:bb.c20", GND)], ...over });
test("advice: a correct connection has no complaint", () => {
  const joined = loop({ leads: leads("m:bb.c9", GND) });
  joined.wires.push(w("m:bb.c9", "m:bb.c10"));
  assert.deepEqual(advice(joined), []);
  const amps = loop({ dmmMode: "dca", leads: leads("m:bb.c9", "m:bb.c10") });
  assert.deepEqual(advice(amps), ["burden"], "5.99 mA × 4.7 Ω = 28 mV");
});
test("advice: leads missing, on one point, reversed", () => {
  assert.deepEqual(advice(loop({ leads: leads(null, null) })), ["noLeads"]);
  assert.deepEqual(advice(loop({ leads: leads("m:bb.c9", null) })), ["noCom"]);
  assert.deepEqual(advice(loop({ leads: leads(null, "m:bb.c9") })), ["noRed"]);
  assert.deepEqual(advice(loop({ leads: leads("m:bb.c9", "m:bb.d9") })), ["samePoint"]);
  assert.deepEqual(advice(loop({ dmmMode: "dca", leads: leads("m:bb.c9", "m:bb.d9") })), ["samePointA"]);
  assert.deepEqual(advice(loop({ leads: leads(GND, "tr:ps.p12") })), ["reversed"]);
  assert.deepEqual(advice(loop({ dmmMode: "dca", leads: leads("m:bb.c10", "m:bb.c9") })), ["burden", "reversed"]);
});
test("advice: a voltmeter in series, an ammeter across a source, an ammeter across a part", () => {
  const series = loop({ leads: leads("m:bb.c9", "m:bb.c10") });
  assert.deepEqual(advice(series), ["series"]);
  near(read(series).rd.dmm.value!, 12, 1e-3, "it shows the whole source voltage");
  const across = advice(loop({ dmmMode: "dca", leads: leads("tr:ps.p12", GND) }));
  assert.deepEqual(across, ["shortsSource", "olA"]);
  const part = loop({ dmmMode: "dca", leads: leads("m:bb.c1", "m:bb.c9") });
  part.wires.push(w("m:bb.c9", "m:bb.c10"));
  assert.deepEqual(advice(part), ["acrossPart"]);
  assert.deepEqual(advice(loop({ dmmMode: "dca", fuses: ["dmm"], leads: leads("m:bb.c9", "m:bb.c10") })), ["fuse"]);
});
test("advice: open circuit, and a real zero, are told apart", () => {
  assert.deepEqual(advice(loop({ wires: [], leads: leads("m:bb.c1", "m:bb.c20") })), ["openV"]);
  const off = loop({ power: false, leads: leads("m:bb.c1", "m:bb.c9") });
  const { rd } = read(off);
  assert.equal(rd.dmm.value, 0);
});
test("advice: ohms on a live circuit, in parallel, across a diode, and open", () => {
  const live = loop({ dmmMode: "ohm", leads: leads("m:bb.c9", GND) });
  live.wires.push(w("m:bb.c9", "m:bb.c10"));
  assert.deepEqual(advice(live), ["powered"]);
  const two = { ...base(), power: false, dmmMode: "ohm" as const, customParts: [R("R1", 1000, "a1", "a9"), R("R2", 1000, "b1", "b9")], leads: leads("m:bb.c1", "m:bb.c9") };
  assert.deepEqual(advice(two), ["parallel2"]);
  near(read(two).rd.dmm.value!, 500, 1e-2, "both together");
  const d = { ...two, customParts: [{ ...R("D1", 0, "a1", "a9", "D"), model: "1N4148" }] };
  assert.deepEqual(advice(d), ["junction"]);
  assert.deepEqual(advice({ ...d, dmmMode: "diode" }), ["vf"]);
  assert.deepEqual(advice({ ...d, dmmMode: "diode", leads: leads("m:bb.c9", "m:bb.c1") }), ["olR"]);
  // a supply that shares only the ground is not in the circuit under test
  assert.deepEqual(advice({ ...two, power: true, customParts: [R("R1", 1000, "a1", "a9"), R("R2", 1000, "a15", "a22")], wires: [w("m:bb.b9", GND), w("tr:ps.p12", "m:bb.b15"), w("m:bb.b22", "tr:ps.gnd2")] }), []);
});
test("advice: no step of the experiments is told that its meters are connected wrongly", () => {
  const fine = ["vf", "olR", "hasAc", "hasDc", "burden", "reversed", "noCurrent"];
  for (const { ex, i } of allSteps()) {
    const { snap, tdiv } = stepBench(ex, i);
    for (const which of ["dmm", "dmm2"] as const) if (snap.leads[`${which}.v`]) for (const a of advice(snap, which, tdiv)) assert.ok(fine.includes(a), `${ex}.${i} ${which}: ${a}`);
  }
});
test("advice: the part of the signal a function leaves out", () => {
  const { snap, tdiv } = stepBench("ex2", 0);
  const s = { ...snap, dmmMode: "dcv" as const, leads: { ...snap.leads, "dmm.v": "tr:fg.out", "dmm.com": "tr:fg.gnd" } };
  assert.deepEqual(advice(s, "dmm", tdiv), ["hasAc"]);
  assert.deepEqual(advice(loop({ dmmMode: "acv", leads: leads("tr:ps.p12", GND) })), ["hasDc", "noAc"]);
});

test("the ideal meter: loading of a high-resistance divider and the ammeter's burden", () => {
  const s: Snapshot = { ...base(), customParts: [R("R1", 1e6, "a1", "a9"), R("R2", 1e6, "b9", "a20")], wires: [w("tr:ps.p12", "m:bb.c1"), w("m:bb.c20", GND)], leads: leads("m:bb.c9", GND) };
  const { rd, b } = read(s);
  near(idealReading(b, "dmm", "dcv")!, 6, 1e-3, "without the meter");
  near(rd.dmm.exact!, (12 * 10 / 11) / (1 + 10 / 11), 2e-3, "with 10 MΩ across R2");
  assert.ok(compareIdeal("dcv", rd.dmm.exact!, 6));
  const low: Snapshot = { ...base(), dmmMode: "dca", customParts: [R("R1", 100, "a1", "a9")], wires: [w("tr:ps.p5", "m:bb.c1")], leads: leads("m:bb.c9", GND) };
  const a = read(low);
  near(idealReading(a.b, "dmm", "dca")!, 50, 2e-3, "5 V / 100 Ω");
  near(a.rd.dmm.exact!, 5000 / 104.75, 2e-3, "with 4.7 Ω more");
  assert.equal(idealReading(read({ ...low, leads: leads("m:bb.c9", null) }).b, "dmm", "dca"), null);
  assert.ok(DMM_FUSE === 0.4);
});

/* ---- sources ---- */
test("sources: output resistance, current limit, and the state shown is the state calculated", () => {
  // the generator into its own 50 Ω gives half
  const fg = (r: number): Snapshot => ({ ...base(), knobs: { ...base().knobs, "fg.func": 0, "fg.amp": 1 }, customParts: [R("R1", r, "a1", "a9")], wires: [w("tr:fg.out", "m:bb.c1"), w("m:bb.c9", "tr:fg.gnd")] });
  const vpp = (s: Snapshot) => {
    const { an } = read(s);
    const v = an.netOf("tr:fg.out")!.v!;
    return v.max - v.min;
  };
  near(vpp(fg(50)) / vpp(fg(1e6)), 0.5, 2e-3, "50 Ω into 50 Ω");
  // +12 V, 1 A: 100 Ω is a load, 2 Ω is an overload, a short is a short
  const at = (r: number) => {
    const { an, rd } = read({ ...base(), customParts: [R("R1", r, "a1", "a9")], wires: [w("tr:ps.p12", "m:bb.c1"), w("m:bb.c9", GND)] });
    return { v: an.netOf("tr:ps.p12")!.v!.mean, over: rd.overload, i: Math.abs(an.current(an.parts.get("src.ps.p12")!.pins[0].into).mean) };
  };
  const ok = at(100);
  near(ok.v, 12 - 0.05 * 0.12, 1e-4, "0.05 Ω inside");
  assert.deepEqual(ok.over, []);
  const bad = at(2);
  assert.deepEqual(bad.over, ["src.ps.p12"]);
  near(bad.i, 1, 1e-3, "held at 1 A");
  near(bad.v, 2, 5e-3, "so 2 Ω get 2 V");
  assert.deepEqual(read({ ...base(), power: false, wires: [w("tr:ps.p12", GND)] }).rd.overload, []);
});

/* ---- oscilloscope ---- */
const scope = (p: Partial<ScopeSettings> & { c?: Partial<ScopeSettings["ch"][0]> } = {}): ScopeSettings => ({ ...DEFAULT_SCOPE, tdiv: 5e-4, ...p, ch: [{ ...DEFAULT_SCOPE.ch[0], on: true, coupling: "DC", vdiv: 5, pos: 0, ...p.c }, { ...DEFAULT_SCOPE.ch[1], on: true, coupling: "DC", vdiv: 5, pos: 0 }] });
const gen = (o: Partial<Snapshot> = {}): Snapshot => ({ ...base(), knobs: { ...base().knobs, "fg.func": 0, "fg.amp": Math.sqrt(0.5), "fg.range": 2 }, leads: { ...leads(null, null), "osc.ch1": "tr:fg.out" }, ...o });

test("scope: a free probe measures nothing, a grounded channel measures zero", () => {
  const { r, b } = simulate(gen(), 5e-4);
  const f = acquire(scope(), r, { open: b.open });
  assert.deepEqual(f.connected, [true, false]);
  assert.equal(f.meas[1], null);
  near(f.meas[0]!.vpp, 10, 5e-3, "10 Vpp");
  const g = acquire(scope({ c: { coupling: "GND" } }), r, { open: b.open });
  assert.equal(g.meas[0]!.vpp, 0);
});

test("scope: normal and single mode acquire nothing until the signal crosses the level", () => {
  const { r, b } = simulate(gen(), 5e-4);
  for (const mode of ["normal", "single"] as const) {
    const miss = acquire(scope({ trig: { ...DEFAULT_SCOPE.trig, src: 0, mode, level: 7 } }), r, { open: b.open });
    assert.ok(miss.waiting && !miss.triggered && miss.meas[0] === null && miss.t === null);
    const hit = acquire(scope({ trig: { ...DEFAULT_SCOPE.trig, src: 0, mode, level: 2 } }), r, { open: b.open });
    assert.ok(hit.triggered && !hit.waiting && hit.meas[0]);
  }
  const auto = acquire(scope({ trig: { ...DEFAULT_SCOPE.trig, src: 0, mode: "auto", level: 7 } }), r, { open: b.open });
  assert.ok(!auto.triggered && !auto.waiting && auto.meas[0], "auto runs freely");
});

test("scope: a signal beyond the screen is reported; in Real Lab mode it is cut off and misread", () => {
  const { r } = simulate(gen(), 5e-4);
  const s = scope({ c: { vdiv: 1, pos: 1 } }); // the screen shows −5 … +3 V
  const t = acquire(s, r);
  assert.equal(t.clip[0], "hi");
  near(t.meas[0]!.max, 5, 5e-3, "Teaching still knows the peak");
  const q = acquire(s, r, { real: true });
  near(q.meas[0]!.max, 3, 1e-6, "cut off at the top of the screen");
  assert.equal(acquire(scope(), r, { real: true }).clip[0], "");
});

test("scope in Real Lab mode: noise and error of the stated size, 256 levels, and the same record twice", () => {
  const { r } = simulate(gen({ labMode: "real" }), 5e-4);
  const a = acquire(scope(), r, { real: true }),
    b = acquire(scope(), r, { real: true });
  assert.deepEqual(a.v[0], b.v[0]);
  const lsb = 40 / 256;
  assert.ok(a.v[0]!.every((v) => Math.abs(v / lsb - Math.round(v / lsb)) < 1e-6), "on the 8-bit grid");
  const flat = acquire(scope({ c: { coupling: "GND" } }), r, { real: true }).meas[0]!;
  const div = flat.acRms / 5;
  assert.ok(div > 0.01 && div < 0.03, `noise ${div} divisions rms`);
  assert.equal(flat.freq, 0, "noise has no frequency");
  const f = acquire(scope(), r, { real: true }).meas[0]!;
  assert.ok(Math.abs(f.vpp - 10) / 10 < 0.03 + 0.02 + 0.03 && f.vpp !== 10, `Vpp ${f.vpp}`);
  assert.ok(f.freq > 0);
});

test("scope: a 10X probe loads the circuit ten times less and shows the true volts", () => {
  const s = (probe: 1 | 10): Snapshot => ({
    ...gen(), customParts: [R("R1", 1e6, "a1", "a9")], wires: [w("tr:fg.out", "m:bb.c1")], leads: { ...leads(null, null), "osc.ch1": "m:bb.c9" },
    scope: { ...DEFAULT_SCOPE, ch: [{ ...DEFAULT_SCOPE.ch[0], probe }, DEFAULT_SCOPE.ch[1]] },
  });
  const v = (probe: 1 | 10) => acquire(scope({ c: { probe } }), simulate(s(probe), 5e-4).r).meas[0]!.vpp;
  near(v(1), 5, 5e-3, "1 MΩ behind 1 MΩ: half");
  near(v(10), 10 * (10 / 11), 5e-3, "10 MΩ behind 1 MΩ");
});

/* ---- the store ---- */
test("changing the mode keeps the bench and the recorded results, and each result its mode", () => {
  const st = () => useBench.getState();
  st().resetBench();
  useBench.setState({ results: {}, resultModes: {}, saves: [], labMode: "teach" });
  st().setExperiment("ex1");
  st().addWire("tr:ps.p12", "tr:vr2.a");
  st().setCell("ex1", "t", 0, 0, "1.00");
  const before = JSON.stringify([st().wires, st().leads, st().knobs, st().results, st().customParts]);
  st().setLabMode("real");
  assert.equal(JSON.stringify([st().wires, st().leads, st().knobs, st().results, st().customParts]), before);
  st().setCell("ex1", "t", 0, 1, "1.02");
  assert.deepEqual(st().resultModes.ex1.t[0], ["t", "r"]);
  st().setLabMode("teach");
  assert.deepEqual(st().resultModes.ex1.t[0], ["t", "r"]);
  st().setCell("ex1", "t", 0, 1, "");
  assert.equal(st().resultModes.ex1.t[0][1], "");
  // undo is for the wiring: it leaves the mode alone
  st().setLabMode("real");
  st().undo();
  assert.equal(st().labMode, "real");
  // a save brings everything back
  st().setCell("ex1", "t", 0, 1, "9");
  st().blowFuse("dmm2");
  st().saveExperiment("x");
  st().setLabMode("teach");
  st().replaceFuse("dmm2");
  st().setCell("ex1", "t", 0, 1, "");
  st().loadSave(st().saves[0].id);
  assert.deepEqual([st().labMode, st().fuses, st().resultModes.ex1.t[0], st().results.ex1.t[0]], ["real", ["dmm2"], ["t", "r"], ["1.00", "9"]]);
  assert.equal(snapshotOf(st()).labMode, "real");
});

test("a save from before the modes existed opens in Teaching mode, its results unmarked", () => {
  const st = () => useBench.getState();
  st().setLabMode("real");
  st().saveExperiment("old");
  const old = JSON.parse(JSON.stringify(st().saves[0]));
  delete old.snapshot.labMode;
  delete old.snapshot.fuses;
  delete old.resultModes;
  useBench.setState({ saves: [] });
  st().importSaves([{ ...old, id: "old1" }] as never);
  st().loadSave(st().saves[0].id);
  assert.equal(st().labMode, "teach");
  assert.deepEqual(st().fuses, []);
  assert.deepEqual(st().resultModes[old.experimentId] ?? {}, {});
});
