/** The instruments show what the circuit does: right sign, right range, and nothing when nothing is connected. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReadings, formatDmm, NO_READINGS, readDvm } from "../src/lab/simController";
import { DEFAULT_SCOPE, useBench, type DmmMode, type Snapshot } from "../src/store/bench";
import { acquire } from "../src/scope/renderScope";
import { measure } from "../src/sim/measure";
import { buildCircuit } from "../src/lab/netlist";
import { emptyBench, simulate, stepBench } from "./lib/bench";
import { fundamental, near } from "./lib/check";

let n = 0;
const w = (a: string, b: string) => ({ id: `w${n++}`, a, b, color: "red" as const, kind: "wire" as const });
function read(snap: Snapshot, tdiv?: number) {
  useBench.setState({ ...snap });
  const { r, b } = simulate(snap, tdiv);
  assert.ok(r.ok, r.message);
  return { ...computeReadings(r, b), r, b };
}
const base = () => emptyBench("breadboard");
const GND = "tr:ps.gnd";
/** +12 V across VR2 (10 kΩ) at half travel */
const divider = (): Snapshot => ({ ...base(), knobs: { ...base().knobs, vr2: 0.5 }, wires: [w("tr:ps.p12", "tr:vr2.a"), w("tr:vr2.c", GND)] });

test("voltmeter: value, polarity, and nothing with one lead in the air", () => {
  const d = divider();
  const at = (v: string | null, com: string | null) => read({ ...d, leads: { ...d.leads, "dmm.v": v, "dmm.com": com } }).dmm;
  near(at("tr:vr2.b", GND).value!, 6, 1.5e-3, "half of 12 V");
  near(at(GND, "tr:vr2.b").value!, -6, 1.5e-3, "leads swapped");
  assert.equal(at("tr:ps.p12", GND).text, "12.00");
  for (const [v, c] of [["tr:ps.p12", null], [null, "tr:ps.p12"], [null, null], ["tr:ps.p12", "tr:vr4.a"]] as const) {
    const x = at(v, c);
    assert.equal(x.value, 0, `${v} / ${c}`);
    assert.equal(x.text, "0.0");
  }
});

test("panel meters: value with both cords, zero with one", () => {
  const d = divider();
  const both = read({ ...d, wires: [...d.wires, w("tr:vr2.b", "tr:m1.p"), w("tr:m1.n", GND), w("tr:vr2.b", "tr:dvm.v"), w("tr:dvm.com", GND)] });
  near(both.meters.m1, 6, 0.01, "moving coil, with its 600 kΩ load");
  near(both.dvm.v, 6, 0.01, "digital meter");
  const one = read({ ...d, wires: [...d.wires, w("tr:ps.p12", "tr:m1.p"), w("tr:ps.p12", "tr:dvm.v")] });
  assert.equal(one.meters.m1, 0);
  assert.equal(one.dvm.v, 0);
});

test("ammeter: in series it reads the branch current with its sign; across a supply it overloads the supply and shows OL", () => {
  const d = base();
  const series = (flip: boolean) => read({ ...d, dmmMode: "dca", wires: [w("tr:vr2.c", GND)], leads: { ...d.leads, [flip ? "dmm.com" : "dmm.v"]: "tr:ps.p12", [flip ? "dmm.v" : "dmm.com"]: "tr:vr2.a" } }).dmm;
  near(series(false).value!, 1.2, 2e-3, "12 V / 10 kΩ, in mA");
  near(series(true).value!, -1.2, 2e-3, "reversed");
  const bad = read({ ...d, dmmMode: "dca", leads: { ...d.leads, "dmm.v": "tr:ps.p12", "dmm.com": GND } });
  assert.equal(bad.dmm.text, "OL");
  assert.deepEqual(bad.overload, ["src.ps.p12"]);
});

test("ohmmeter and diode test", () => {
  const d = { ...base(), power: false };
  const at = (mode: DmmMode, v: string | null, c: string | null, s: Snapshot = d) => read({ ...s, dmmMode: mode, leads: { ...s.leads, "dmm.v": v, "dmm.com": c } }).dmm;
  near(at("ohm", "tr:vr2.a", "tr:vr2.c").value!, 1e4, 2e-3, "VR2");
  assert.equal(at("ohm", null, null).text, "OL");
  assert.equal(at("diode", null, null).text, "OL", "open leads are not a short");
  assert.equal(at("diode", "tr:vr2.a", null).text, "OL");
  const { snap } = stepBench("ex1", 0);
  const on = (v: string, c: string) => at("diode", v, c, { ...snap, wires: [], power: false });
  const fwd = on("m:a.d1a", "m:a.d1k");
  assert.ok(fwd.value! > 0.4 && fwd.value! < 0.8, `forward ${fwd.text}`);
  assert.equal(on("m:a.d1k", "m:a.d1a").text, "OL", "reverse");
  assert.ok(on("m:a.d2a", "m:a.d2k").value! < fwd.value!, "germanium drops less than silicon");
});

test("AC functions: true rms, AC only; the transformer's three taps", () => {
  const d = base();
  const at = (mode: DmmMode, a: string, b: string) => read({ ...d, dmmMode: mode, leads: { ...d.leads, "dmm.v": a, "dmm.com": b } }).dmm.value!;
  near(at("acv", "tr:ac.a", "tr:ac.b"), 18, 5e-3, "outer taps");
  near(at("acv", "tr:ac.a", "tr:ac.ct"), 9, 5e-3, "half winding");
  near(at("dcv", "tr:ac.a", "tr:ac.ct"), 0, 0, "no DC in it", 1e-3);
  near(at("acv", "tr:ps.p12", GND), 0, 0, "no AC in a DC supply", 1e-6);
});

test("multimeter display: ranges, over-range, no minus in front of zero", () => {
  const f = (m: DmmMode, v: number | null) => {
    const x = formatDmm(m, v);
    return `${x.text} ${x.unit}`.trim();
  };
  assert.equal(f("dcv", 0.1234), "123.4 mV");
  assert.equal(f("dcv", 1.2345), "1.234 V".replace("1.234", (1.2345).toFixed(3)));
  assert.equal(f("dcv", -12.3), "-12.30 V");
  assert.equal(f("dcv", 1500), "OL V");
  assert.equal(f("dcv", -1e-6), "0.0 mV");
  assert.equal(f("dca", -1e-7), "0.0 µA");
  assert.equal(f("dca", 0.0178), "17.8 µA");
  assert.equal(f("dca", 12.34), "12.34 mA");
  assert.equal(f("dca", 450), "OL mA");
  assert.equal(f("ohm", null), "OL MΩ");
  assert.equal(f("ohm", 4700), "4.70 kΩ");
  assert.equal(f("off", 3), "");
});

test("DC panel meter: ranges, over-range, off and failure", () => {
  const r = (v: number, a = 0) => ({ ...NO_READINGS, dvm: { v, a } });
  assert.equal(readDvm(r(12.34), {}, true).text, "12.3");
  assert.equal(readDvm(r(5.678), { "dvm.rng": 1 }, true).text, "5.68");
  assert.equal(readDvm(r(12.34), { "dvm.rng": 1 }, true).text, null);
  assert.deepEqual([readDvm(r(1, 7.5), { "dvm.sel": 1 }, true).text, readDvm(r(1, 7.5), { "dvm.sel": 1 }, true).unit], ["7.5", "mA"]);
  assert.equal(readDvm(r(-0.001), {}, true).text, "0.0");
  assert.equal(readDvm(r(12), {}, false).text, "");
  assert.equal(readDvm(NO_READINGS, {}, true).text, "--", "no solution");
});

test("oscilloscope: trace and measurements are the simulated signal", () => {
  const { snap, tdiv } = stepBench("ex2", 0);
  const { r } = read(snap, tdiv);
  const s = { ...DEFAULT_SCOPE, tdiv, ch: DEFAULT_SCOPE.ch.map((c) => ({ ...c, coupling: "DC" as const })) as typeof DEFAULT_SCOPE.ch };
  const f = acquire(s, r);
  near(f.meas[0]!.vpp, 10, 5e-3, "10 Vpp");
  near(f.meas[0]!.freq, 1e3, 1e-3, "1 kHz");
  near(f.meas[0]!.acRms, 10 / 2 / Math.SQRT2, 5e-3, "rms");
  assert.ok(f.triggered);
  // the trigger point is at t = 0: rising through the level
  let k = 0;
  while (f.t![k] < 0) k++;
  assert.ok(Math.abs(f.v[0]![k]) < 0.1 && f.v[0]![k + 5] > f.v[0]![k], "rising zero crossing in the middle");
  near(fundamental(f.t!, f.v[0]!, 1e3).amp, 5, 0.01, "trace amplitude");
  // falling edge
  const g = acquire({ ...s, trig: { ...s.trig, edge: "fall" } }, r);
  k = 0;
  while (g.t![k] < 0) k++;
  assert.ok(g.v[0]![k + 5] < g.v[0]![k], "falling edge");
});

test("oscilloscope: coupling, settings and both channels keep the signal's values", () => {
  const { snap, tdiv } = stepBench("ex3", 0);
  const { r } = read(snap, tdiv);
  const raw = measure(r.t, r.data.ch2);
  const ch = (coupling: "AC" | "DC" | "GND") => acquire({ ...DEFAULT_SCOPE, tdiv, ch: [DEFAULT_SCOPE.ch[0], { ...DEFAULT_SCOPE.ch[1], coupling }] }, r).meas[1]!;
  near(ch("DC").mean, raw.mean, 1e-9, "DC coupling keeps the mean");
  near(ch("AC").mean, 0, 0, "AC coupling removes it", 1e-2);
  near(ch("AC").vpp, raw.vpp, 1e-6, "and keeps the swing");
  assert.equal(ch("GND").vpp, 0);
  for (const td of [1e-3, 5e-3, 2e-2]) {
    const m = acquire({ ...DEFAULT_SCOPE, tdiv: td, ch: [DEFAULT_SCOPE.ch[0], { ...DEFAULT_SCOPE.ch[1], coupling: "DC" }] }, read(snap, td).r).meas[1]!;
    near(m.vpp, raw.vpp, 5e-3, `Vpp at ${td * 1e3} ms/div`);
    near(m.mean, raw.mean, 5e-3, `mean at ${td * 1e3} ms/div`);
  }
  assert.equal(acquire(DEFAULT_SCOPE, null).t, null, "no solution, no trace");
});

test("a loose probe shows no signal; a meter does not disturb the circuit beyond its own resistance", () => {
  const { snap, tdiv } = stepBench("ex2", 1);
  const off = read({ ...snap, leads: { ...snap.leads, "osc.ch2": null } }, tdiv);
  assert.ok(off.r.data.ch2.every((x) => x === 0));
  const d = { ...divider(), knobs: { ...base().knobs, vr4: 0.5 }, wires: [w("tr:ps.p12", "tr:vr4.a"), w("tr:vr4.c", GND)] };
  // 1 MΩ pot at half travel seen by a 10 MΩ meter: 6 V · 10 / (10 + 0.25)
  near(read({ ...d, leads: { ...d.leads, "dmm.v": "tr:vr4.b", "dmm.com": GND } }).dmm.value!, (6 * 10) / 10.25, 1.5e-3, "loading");
});

test("switching functions and settings never changes the circuit's own state", () => {
  const { snap, tdiv } = stepBench("ex5", 1);
  const key = buildCircuit(snap).key;
  const a = read(snap, tdiv);
  for (const m of ["ohm", "diode", "acv", "off", "dca", "aca", "dcv"] as DmmMode[]) read({ ...snap, dmmMode: m }, tdiv);
  read({ ...snap }, 2e-3);
  assert.equal(buildCircuit(snap).key, key);
  const b = read(snap, tdiv);
  assert.deepEqual(b.dmm, a.dmm);
  assert.deepEqual(b.r.data.ch2, a.r.data.ch2);
});
