/** Parts heat with the power really calculated, cool without it, and fail for good only when far overloaded. */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { advanceHeat, coolParts, useHeat, type Loads } from "../src/lab/heat";
import { celsius, FAIL, FUSE, heatOf, levelOf, stepHeat, timeToFail } from "../src/lab/thermal";
import { computeReadings } from "../src/lab/simController";
import { useBench, type Snapshot } from "../src/store/bench";
import type { PartKind } from "../src/lab/types";
import { analyse, emptyBench, simulate, stepBench, allSteps } from "./lib/bench";
import { near } from "./lib/check";

const st = () => useBench.getState();
const load = (power: number, rating = 0.25, tau = 20): Loads => ({ parts: { "u.R": { id: "u.R", label: "R", power, rating, tau } }, fuse: { dmm: 0, dmm2: 0 } });
const none: Loads = { parts: {}, fuse: { dmm: 0, dmm2: 0 } };
const h = () => useHeat.getState().h["u.R"] ?? 0;
/** seconds of real time, in the ticks the app uses */
const run = (l: Loads, s: number, known = true) => {
  for (let i = 0; i < Math.round(s / 0.2); i++) advanceHeat(l, 0.2, known);
};
beforeEach(() => {
  coolParts();
  useBench.setState({ damaged: [], fuses: [], labMode: "real" });
});

/** one resistor across +12 V on the breadboard */
const resistor = (value: number, extra: Partial<Snapshot> = {}): Snapshot => {
  const [p, q] = ["m:bb.a1", "m:bb.a9"];
  return { ...emptyBench("breadboard"), customParts: [{ id: "R", kind: "R", value, label: "R", pins: ["bb.a1", "bb.a9"], gpins: [p, q] }], wires: [{ id: "1", a: "tr:ps.p12", b: p, color: "red", kind: "wire" }, { id: "2", a: q, b: "tr:ps.gnd", color: "black", kind: "wire" }], ...extra };
};

test("heat rises along an exponential to P / Prated and does not depend on the step", () => {
  near(stepHeat(0, 1, 20, 20), 1 - Math.exp(-1), 1e-12, "63 % after one time constant");
  let a = 0;
  for (let i = 0; i < 100; i++) a = stepHeat(a, 0.8, 20, 0.2);
  near(a, stepHeat(0, 0.8, 20, 20), 1e-9, "100 small steps = one large one");
  run(load(0.25), 100);
  near(h(), 1, 0.011, "at the rated power: the rated rise");
});

test("no power, no heat", () => {
  run(load(0), 60);
  assert.deepEqual(useHeat.getState().h, {});
});

test("the levels follow the heat, and a part cools when the power goes", () => {
  assert.deepEqual([0, 0.69, 0.7, 1, 1.01, 2.49, 2.5].map(levelOf), ["normal", "normal", "elevated", "elevated", "excessive", "excessive", "failed"]);
  run(load(0.4), 100);
  assert.equal(levelOf(h()), "excessive");
  assert.deepEqual(st().damaged, [], "1.6 times the rating is too hot, not yet destroyed");
  const hot = h();
  run(none, 10);
  near(h(), hot * Math.exp(-10 / 20), 0.02, "cooling with the same time constant");
  run(none, 200);
  assert.deepEqual(useHeat.getState().h, {});
});

test("the clock stops when nothing changes any more", () => {
  let n = 0;
  while (advanceHeat(load(0.1), 0.2) && n < 5000) n++;
  assert.ok(n > 10 && n < 1000, String(n));
  n = 0;
  while (advanceHeat(none, 0.2) && n < 5000) n++;
  assert.ok(n > 10 && n < 1000, String(n));
});

test("while there is no valid solution nothing heats or cools", () => {
  run(load(0.25), 20);
  const a = h();
  run(load(0.25), 20, false);
  assert.equal(h(), a);
});

test("Teaching mode runs the same model five times faster", () => {
  run(load(0.25), 20);
  const slow = h();
  coolParts();
  useBench.setState({ labMode: "teach" });
  run(load(0.25), 4);
  near(h(), slow, 0.011, "20 s and 4 s");
});

test("far above its rating a part fails after the predicted time, is open, and a new one is cold", () => {
  const P = 1.44; // 100 Ω at 12 V
  const s = resistor(100);
  useBench.setState({ ...s, labMode: "real" });
  const { r, b } = simulate(s);
  const rd = computeReadings(r, b);
  near(rd.loads.parts["u.R"].power, P, 0.01, "the calculated power");
  assert.equal(rd.stress.length, 1);
  const t = timeToFail(0, P / 0.25, 20)!;
  run(rd.loads, t - 0.6);
  assert.deepEqual(st().damaged, []);
  run(rd.loads, 1.2);
  assert.deepEqual(st().damaged, ["u.R"]);
  // the circuit without it: no current, no power, and the part says so
  const after = analyse({ ...s, damaged: st().damaged });
  assert.equal(after.an.parts.get("u.R")!.state, "burnt");
  assert.deepEqual(computeReadings(after.r, after.b).loads.parts, {});
  // it cools although it is destroyed
  const hot = h();
  run(none, 10);
  assert.ok(h() < hot);
  st().repair("u.R");
  coolParts(["u.R"]);
  assert.deepEqual([st().damaged, h()], [[], 0]);
  assert.ok(computeReadings(r, b).loads.parts["u.R"]);
});

test("half the overload the threshold needs never destroys a part", () => {
  assert.equal(timeToFail(0, 2.5, 20), null);
  run(load(0.6), 600);
  assert.deepEqual(st().damaged, []);
});

test("the multimeter's fuse carries 400 mA for ever and opens above 640 mA; volts still work", () => {
  const amps = (a: number): Loads => ({ parts: {}, fuse: { dmm: a, dmm2: 0 } });
  run(amps(0.4), 100);
  run(amps(0.6), 100);
  assert.deepEqual(st().fuses, []);
  run(none, 10); // cold again
  run(amps(1), 0.4);
  assert.deepEqual(st().fuses, []);
  run(amps(1), 0.6);
  assert.deepEqual(st().fuses, ["dmm"]);
  assert.ok(FUSE.fail > 1.5 * 1.5);
  const s: Snapshot = { ...emptyBench("breadboard"), leads: { ...emptyBench().leads, "dmm.v": "tr:ps.p12", "dmm.com": "tr:ps.gnd" }, fuses: ["dmm"] };
  const read = (dmmMode: "dca" | "dcv") => {
    useBench.setState({ ...s, dmmMode });
    const { r, b } = simulate({ ...s, dmmMode });
    return computeReadings(r, b);
  };
  assert.equal(read("dca").dmm.value, 0);
  assert.deepEqual(read("dca").overload, [], "an open fuse no longer loads the supply");
  assert.equal(read("dcv").dmm.text, "12.00");
  st().replaceFuse("dmm");
  assert.deepEqual(st().fuses, []);
});

test("a temperature is given only where a maker's figure supports it", () => {
  const of = (kind: PartKind, model?: string) => heatOf({ id: "x", kind, pins: [], model })!;
  near(celsius(of("R"), 1)!, 110, 1e-9, "¼ W: 25 + 85");
  near(celsius(of("NPN", "2N3904"), 1)!, 150, 1e-9, "2N3904 at 625 mW, 200 K/W");
  near(celsius(of("D", "1N4148"), 1)!, 175, 1e-9, "1N4148");
  for (const x of [of("LED"), of("Z"), of("POT"), of("NPN", "C1815")]) assert.equal(celsius(x, 1), null);
  for (const k of ["C", "CP", "L", "SW"] as PartKind[]) assert.equal(heatOf({ id: "x", kind: k, pins: [] }), null);
});

test("in no step of the experiments does a part pass its rating or a fuse 400 mA", () => {
  for (const { ex, i } of allSteps()) {
    const { snap, tdiv } = stepBench(ex, i);
    useBench.setState({ ...snap });
    const { r, b } = simulate(snap, tdiv);
    const l = computeReadings(r, b).loads;
    for (const p of Object.values(l.parts)) assert.ok(p.power <= p.rating, `${ex}.${i} ${p.label}: ${p.power} W of ${p.rating} W`);
    assert.ok(Math.max(l.fuse.dmm, l.fuse.dmm2) < 0.4, `${ex}.${i}`);
  }
  assert.ok(FAIL > 1);
});
