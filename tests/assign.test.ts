/**
 * Marking (src/assign): the same code the server runs. Expected values are worked out by hand here;
 * the forged hand-ins show that nothing a student's page says about its circuit is believed.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { autoPoints, compareWiring, grade, type Handed, type Solve, type Why } from "../src/assign/grade";
import { handedOf, readSubmission, submissionOf } from "../src/assign/handed";
import { breaches } from "../src/assign/limits";
import { EMPTY_KEY, EMPTY_SPEC, faultsOf, readKey, readSpec, total, type Key, type Measure, type Spec, type Task } from "../src/assign/spec";
import { readTaskRecord, sameWork } from "../src/assign/record";
import { requestFor } from "../src/lab/netlist";
import { placeOf } from "../src/lab/hunt";
import type { CustomPart } from "../src/lab/types";
import { runSimulation } from "../src/sim/solver";
import { SOLVER_VERSION } from "../src/sim/version";
import { currentSave, readSave, SAVE_VERSION, type Snapshot } from "../src/store/saved";
import { allSteps, emptyBench, stepBench } from "./lib/bench";

const solve: Solve = async (b, tdiv) => runSimulation(requestFor(b, tdiv, 1));
const part = (id: string, kind: CustomPart["kind"], pins: string[], value?: number, model?: string): CustomPart => ({ id, kind, pins: pins.map((p) => `m:bb.${p}`), gpins: pins.map((p) => `m:bb.${p}`), ...(value !== undefined ? { value } : {}), ...(model ? { model } : {}) });
const cord = (a: string, b: string, i: number): Snapshot["wires"][number] => ({ id: `w${i}`, a, b, color: "red", kind: "wire" });
/** 12 V over R1 and R2 in series; the middle in column 5 */
const divider = (r1 = 1000, r2 = 2000, o: Partial<Snapshot> = {}): Snapshot => ({
  ...emptyBench("breadboard"),
  dmm2Mode: "off",
  customParts: [part("R1", "R", ["tp1", "a5"], r1), part("R2", "R", ["b5", "tn1"], r2)],
  wires: [cord("tr:ps.p12", "m:bb.tp", 1), cord("tr:ps.gnd", "m:bb.tn", 2)],
  leads: { ...emptyBench().leads, "dmm.v": "m:bb.c5", "dmm.com": "m:bb.tn3" },
  ...o,
});
const out: Measure = { where: { by: "inst", inst: "dmm" }, unit: "V", q: "mean" };
const task = (t: Record<string, unknown>): Task => ({ id: "t", text: "?", points: 10, ...t }) as Task;
const spec = (tasks: Task[], o: Partial<Spec> = {}): Spec => ({ ...EMPTY_SPEC, title: "x", tasks, ...o });
const hand = (snap: Snapshot, o: Partial<Handed> = {}): Handed => ({ snap, readings: {}, used: [], ...o });
const one = async (t: Task, h: Handed, key: Key = EMPTY_KEY, o: Partial<Spec> = {}) => (await grade(spec([t], o), key, h, solve)).marks[0];

test("a value in its range gets the points and says what was found", async () => {
  const t = task({ kind: "value", m: out, min: 7.5, max: 8.5 });
  const ok = await one(t, hand(divider()));
  assert.equal(ok.points, 10);
  assert.equal(ok.why.k, "in");
  assert.ok(Math.abs((ok.why as { got: number }).got - 8) < 0.02, JSON.stringify(ok.why));
  const low = await one(t, hand(divider(2000, 1000)));
  assert.deepEqual([low.points, low.why.k], [0, "low"]);
  const high = await one(t, hand(divider(100, 2000)));
  assert.deepEqual([high.points, high.why.k], [0, "high"]);
});

test("a current through a part, a voltage between two sockets, and a changed supply", async () => {
  const i = await one(task({ kind: "value", m: { where: { by: "part", id: "u.R1" }, unit: "A", q: "mean" }, min: 3.9e-3, max: 4.1e-3 }), hand(divider()));
  assert.equal(i.why.k, "in", JSON.stringify(i.why));
  const v = await one(task({ kind: "value", m: { where: { by: "points", a: "tr:ps.p12", b: "tr:ps.gnd" }, unit: "V", q: "mean" }, min: 11.9, max: 12.1 }), hand(divider()));
  assert.equal(v.why.k, "in", JSON.stringify(v.why));
  const s = divider(1000, 1000);
  s.wires[0] = cord("tr:adj.vp", "m:bb.tp", 1);
  s.knobs = { ...s.knobs, "adj.v": 0.9 };
  const at = await one(task({ kind: "value", m: { ...out, when: { vp: 10 } }, min: 4.9, max: 5.1 }), hand(s));
  assert.equal(at.why.k, "in", JSON.stringify(at.why));
});

test("an RC low-pass is tested at its cut-off, wherever the student left the generator", async () => {
  // 1 kΩ and 159 nF: 1 kHz; there the peak-to-peak value has fallen to 70.7 %
  const s: Snapshot = { ...emptyBench("breadboard"), customParts: [part("R1", "R", ["a1", "a5"], 1000), part("C1", "C", ["b5", "tn1"], 159.15e-9)], wires: [cord("tr:fg.out", "m:bb.b1", 1), cord("tr:fg.gnd", "m:bb.tn", 2)] };
  const seen = async (f: number) => (await one(task({ kind: "value", m: { where: { by: "points", a: "m:bb.a5", b: "m:bb.tn" }, unit: "V", q: "pp", when: { f } }, min: 0, max: 100 }), hand(s))).why as { got: number };
  const [flat, cut] = [await seen(20), await seen(1000)];
  assert.ok(flat.got > 1, JSON.stringify(flat));
  assert.ok(Math.abs(cut.got / flat.got - 0.707) < 0.04, `${cut.got / flat.got}`);
});

test("a written reading is compared with the circuit that was handed in", async () => {
  const s = divider();
  const t = task({ kind: "reading", m: out, tol: 0.05 });
  const said = (text: string, snap = s) => one(t, hand(s, { readings: { t: { text, snap } } }));
  assert.deepEqual([(await said("8.0")).points, (await said("8.2")).why.k], [10, "match"]);
  assert.deepEqual([(await said("9")).points, (await said("9")).why.k], [0, "differs"]);
  assert.equal((await said("٨٫٠")).why.k, "match", "Arabic digits are digits");
  assert.equal((await said("eight")).why.k, "nan");
  assert.equal((await one(t, hand(s))).why.k, "empty");
  // the rounding of a rough answer may not carry it far
  assert.equal((await said("0")).points, 0);
  // read on another circuit, where it was true
  assert.equal((await said("4", divider(2000, 1000))).why.k, "other");
  // the same circuit with the meter somewhere else is the same work, but then this is not that quantity
  const moved = divider(1000, 2000, { leads: { ...s.leads, "dmm.v": "m:bb.tp5" } });
  assert.ok(sameWork(moved, s));
  assert.equal((await said("8", moved)).why.k, "differs");
  assert.equal((await said("8", { ...s, dmmMode: "ohm" as never })).points, 0);
  assert.equal((await said("8", { ...s, leads: { ...s.leads, "dmm.v": null } })).why.k, "open");
});

test("a forged hand-in gets no marks", async () => {
  const t = [task({ id: "v", kind: "value", m: out, min: 7.5, max: 8.5 }), task({ id: "r", kind: "reading", m: out, tol: 0.05 }), task({ id: "w", kind: "wiring" }), task({ id: "s", kind: "safe" })];
  const key: Key = { wiring: { w: divider() }, notes: {} };
  const bench = emptyBench("breadboard");
  // the page claims marks, a score, results and a reading; the circuit is an empty board
  const raw = { format: SAVE_VERSION, save: { ...JSON.parse(JSON.stringify(currentSave({ experimentId: null, step: 0, results: {}, resultModes: {}, resultSources: {}, work: {}, design: null, ...bench } as never))) }, answers: {}, readings: { r: { text: "8.0", snap: bench, points: 10 } }, used: [], marks: [{ id: "v", points: 10 }], score: 40, graded: { solver: SOLVER_VERSION, marks: [] } };
  const sub = readSubmission(raw);
  assert.ok(sub);
  assert.ok(!("score" in sub) && !("marks" in sub) && !("graded" in sub));
  const g = await grade(spec(t), key, handedOf(sub), solve);
  assert.equal(autoPoints(g), 0, JSON.stringify(g.marks));
  // a reading that points at a prepared bench where it would be true, while another circuit is handed in
  const g2 = await grade(spec(t), key, hand(divider(2000, 1000), { readings: { r: { text: "8.0", snap: divider() } } }), solve);
  assert.deepEqual(g2.marks.map((m) => m.points), [0, 0, 0, 10]);
  // and the honest one
  const g3 = await grade(spec(t), key, hand(divider(), { readings: { r: { text: "8.0", snap: divider() } } }), solve);
  assert.equal(autoPoints(g3), 40, JSON.stringify(g3.marks));
  assert.equal(g3.solver, SOLVER_VERSION);
});

test("words are never judged by the program", async () => {
  for (const kind of ["answer", "review"]) {
    const m = await one(task({ kind }), hand(divider()));
    assert.deepEqual([m.points, m.why.k], [null, "person"]);
  }
});

test("wiring: what is joined counts, not which hole, cord or meter", () => {
  const ref = divider();
  const say = (s: Snapshot): Why => compareWiring(ref, s);
  assert.equal(say(ref).k, "same");
  // other holes, other ids, another order, and an extra jumper that joins nothing new
  const other: Snapshot = { ...ref, customParts: [part("Z9", "R", ["tn7", "a20"], 2000), part("Z1", "R", ["c22", "tp9"], 1000)], wires: [cord("m:bb.d20", "m:bb.d22", 1), cord("m:bb.tn", "tr:ps.gnd2", 2), cord("m:bb.tp4", "tr:ps.p12", 3), cord("m:bb.e20", "m:bb.e22", 4)] };
  assert.equal(say(other).k, "same", JSON.stringify(say(other)));
  // an ammeter in the line is a piece of wire
  const amp: Snapshot = { ...other, wires: other.wires.slice(1, 3), leads: { ...ref.leads, "dmm.v": null, "dmm.com": null, "dmm2.v": "m:bb.d20", "dmm2.com": "m:bb.d22" }, dmm2Mode: "dca" };
  assert.equal(say(amp).k, "same", JSON.stringify(say(amp)));
  // R1 and R2 the other way round is another divider
  assert.equal(say(divider(2000, 1000)).k, "wired");
  assert.deepEqual(say(divider(1000, 2200)), { k: "wired", miss: 0, extra: 0, parts: 1, more: 1 });
  assert.deepEqual(say({ ...ref, wires: [cord("tr:ps.p5", "m:bb.tp", 1), ref.wires[1]] }).k, "wired");
  assert.equal(say({ ...ref, wires: ref.wires.slice(1) }).k, "wired");
  assert.equal(say(emptyBench("kl23001")).k, "wired");
  // a diode knows its direction, a resistor does not
  const d = (a: string, k: string): Snapshot => ({ ...ref, customParts: [ref.customParts[0], part("D1", "D", [a, k], undefined, "1N4148")] });
  assert.equal(compareWiring(d("b5", "tn1"), d("tn1", "b5")).k, "wired");
  assert.equal(compareWiring(ref, { ...ref, customParts: [part("R1", "R", ["a5", "tp1"], 1000), ref.customParts[1]] }).k, "same");
});

test("wiring: every circuit of the manual equals itself, and one cord less is noticed", () => {
  let lost = 0;
  for (const { ex, i } of allSteps()) {
    const s = stepBench(ex, i).snap;
    assert.equal(compareWiring(s, s).k, "same", `${ex} step ${i + 1}`);
    const at = s.wires.findIndex((w) => !/tr:(dvm|m2)\./.test(w.a + w.b));
    if (at < 0) continue;
    const less = compareWiring(s, { ...s, wires: s.wires.filter((_, k) => k !== at) });
    assert.equal(less.k, "wired", `${ex} step ${i + 1}`);
    lost++;
  }
  assert.ok(lost > 30, `${lost}`);
});

test("safe: overload, heat, a burnt part and an idle bench are told apart", async () => {
  const t = task({ kind: "safe" });
  assert.equal((await one(t, hand(divider()))).why.k, "safe");
  const hot = await one(t, hand(divider(47, 47)));
  assert.equal(hot.why.k, "unsafe", JSON.stringify(hot.why));
  assert.ok((hot.why as { hot: unknown[] }).hot.length);
  assert.deepEqual([(await one(t, hand(divider(1000, 2000, { damaged: ["u.R1"] })))).points], [0]);
  assert.equal((await one(t, hand(emptyBench("breadboard")))).points, 0);
  assert.equal((await one(t, hand(divider(1000, 2000, { power: false })))).points, 0);
});

test("parts are counted", async () => {
  const t = task({ kind: "parts", part: "R", min: 1, max: 2 });
  assert.equal((await one(t, hand(divider()))).points, 10);
  assert.equal((await one(t, hand(emptyBench("breadboard")))).points, 0);
});

test("what an assignment does not allow is named, and the rules then give nothing", async () => {
  const start = divider();
  const o: Partial<Spec> = { way: "start", start, fixed: true, range: { R: [500, 5000], C: null }, added: 1, mode: "teach", aids: { ...EMPTY_SPEC.aids, design: false } };
  const s = spec([task({ kind: "value", m: out, min: 0, max: 12 })], o);
  assert.deepEqual(breaches(s, start), []);
  assert.deepEqual(breaches(s, divider(1500, 2000)), [], "values may change");
  const k = (x: Snapshot, used: never[] = []) => breaches(s, x, used).map((b) => b.k);
  assert.deepEqual(k(divider(100, 2000)), ["range"]);
  assert.deepEqual(k({ ...start, wires: start.wires.slice(1) }), ["cords"]);
  assert.deepEqual(k({ ...start, customParts: start.customParts.slice(1) }), ["part"]);
  assert.deepEqual(k({ ...start, knobs: { ...start.knobs, "adj.v": 0.5 } }), ["sources"]);
  assert.deepEqual(k({ ...start, moduleId: "kl23001" }), ["board"]);
  assert.deepEqual(k({ ...start, labMode: "real" }), ["mode"]);
  assert.deepEqual(k(start, ["design"] as never[]), ["aid"]);
  assert.deepEqual(k({ ...start, customParts: [...start.customParts, part("X1", "R", ["a9", "b10"], 1000), part("X2", "R", ["a11", "b12"], 1000)] }), ["added"]);
  assert.deepEqual(breaches({ ...s, way: "complete" }, divider(1500, 2000)).map((b) => b.k), ["value"]);
  const g = await grade(s, EMPTY_KEY, hand(divider(100, 2000)), solve);
  assert.equal(g.marks[0].points, 10);
  assert.equal(autoPoints(g), 0);
});

test("an assignment is read back as it was written, and nonsense is thrown away", () => {
  const s = spec([task({ id: "a", kind: "value", m: out, min: 1, max: null }), task({ id: "b", kind: "reading", m: out, tol: 0.05 }), task({ id: "c", kind: "answer" })], { way: "start", start: readSave(JSON.parse(JSON.stringify(currentSave({ experimentId: null, step: 0, results: {}, resultModes: {}, resultSources: {}, work: {}, design: null, ...divider() } as never))), true)!.snapshot });
  const back = readSpec(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(JSON.parse(JSON.stringify(back)), JSON.parse(JSON.stringify(s)));
  assert.equal(total(s), 30);
  // written before groups existed, or by somebody who asks for sixty
  assert.deepEqual([{}, { group: 3 }, { group: 60 }, { group: -1 }, { group: "x" }].map((x) => readSpec(x)!.group), [1, 3, 6, 1, 1]);
  assert.equal(readSpec(null), null);
  assert.equal(readSpec({ format: 99 }), null);
  const odd = readSpec({ title: 5, tasks: [{ id: "x", kind: "value" }, { id: "y y", kind: "answer" }, { id: "z", kind: "answer", points: -5 }, { id: "z", kind: "answer" }, { id: "p", kind: "value", m: { where: { by: "part", id: "m.r1" }, unit: "V" } }], range: { R: [5, 1] }, way: "?" })!;
  assert.deepEqual(odd.tasks.map((t) => [t.id, t.points]), [["z", 0]]);
  assert.deepEqual([odd.way, odd.range.R, odd.title], ["free", null, ""]);
  assert.deepEqual(readKey("x"), EMPTY_KEY);
});

test("an assignment that cannot be marked is not published", () => {
  const f = (s: Spec, k: Key = EMPTY_KEY) => faultsOf(s, k).map((x) => x.k);
  assert.deepEqual(f(EMPTY_SPEC), ["title", "tasks"]);
  assert.deepEqual(f(spec([task({ kind: "answer", points: 0 })])), ["points"]);
  assert.deepEqual(f(spec([task({ kind: "wiring" })])), ["wiring"]);
  assert.deepEqual(f(spec([task({ kind: "wiring" })]), { wiring: { t: divider() }, notes: {} }), []);
  assert.deepEqual(f(spec([task({ kind: "value", m: out, min: 5, max: 1 })])), ["range"]);
  assert.deepEqual(f(spec([task({ kind: "answer" })], { way: "complete" })), ["start"]);
  assert.deepEqual(f(spec([task({ kind: "value", m: { ...out, where: { by: "points", a: "m:nowhere", b: "tr:ps.gnd" } }, min: 0, max: 1 })], { way: "start", start: divider() })), ["point"]);
});

test("what is handed in is the bench, without the assignment itself", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const rec = readTaskRecord({ id, n: 1, course: id, user: id, due: "2026-12-30T20:00:00Z", spec: EMPTY_SPEC, answers: { a: "words" }, readings: { r: { text: "8", snap: divider() }, q: { text: "8" } }, used: ["design", "x"] }, readSpec, (x) => (x ? (x as Snapshot) : null))!;
  assert.deepEqual([rec.used, Object.keys(rec.readings), rec.due], [["design"], ["r"], "2026-12-30T20:00:00Z"]);
  assert.equal(readTaskRecord({ ...rec, id: "1" }, readSpec, () => null), null);
  const save = { ...currentSave({ experimentId: null, step: 0, results: {}, resultModes: {}, resultSources: {}, work: {}, design: null, ...divider() } as never), task: rec };
  assert.ok(!("task" in submissionOf(save as never, rec).save));
  assert.ok(placeOf(divider(), "dmm"));
});
