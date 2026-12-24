/** An assignment on the bench: opened, limited, saved, read back, set aside by a challenge; older storage opens as it was. */
import { storage } from "./lib/storage";
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyStep } from "../src/lab/experimentActions";
import { EXPERIMENT_BY_ID } from "../src/lab/experiments";
import type { TaskRecord } from "../src/assign/record";
import { EMPTY_SPEC, type Spec } from "../src/assign/spec";
import { foundBench, HUNTS } from "../src/lab/hunts";
import { currentSave, readSaveFile, savedAs, saveFileText, snapshotOf, useBench, worthKeeping } from "../src/store/bench";

const initial = useBench.getState();
const st = () => useBench.getState();
beforeEach(() => useBench.setState({ ...initial, lang: "en" }, true));
const id = "11111111-1111-4111-8111-111111111111";
const R = (n: string, value: number) => ({ id: n, kind: "R" as const, value, pins: ["m:bb.a5", "m:bb.a9"], gpins: ["m:bb.a5", "m:bb.a9"] });
const prepared = () => ({ ...snapshotOf(initial), moduleId: "breadboard", wires: [{ id: "w1", a: "tr:ps.p5", b: "m:bb.b5", color: "red" as const, kind: "wire" as const }], customParts: [R("P1", 1000)] });
const task = (spec: Partial<Spec> = {}): TaskRecord => ({ id, n: 1, course: id, user: id, due: "2026-12-30T20:00:00Z", spec: { ...EMPTY_SPEC, title: "Divider", start: prepared(), ...spec }, answers: {}, readings: {}, used: [] });

test("opening keeps unsaved work and puts the prepared circuit on the bench", () => {
  st().addWire("tr:ps.p5", "tr:vr1.a");
  st().openTask(task({ experiment: "ex1", mode: "real" }), "Before the assignment");
  assert.deepEqual(st().saves.map((s) => [s.name, s.auto, s.snapshot.wires.length]), [["Before the assignment", true, 1]]);
  assert.deepEqual([st().moduleId, st().wires.length, st().customParts.length, st().experimentId, st().labMode, st().past.length], ["breadboard", 1, 1, "ex1", "real", 0]);
  // the prepared circuit itself is not the student's work until something is done with it
  st().setTask((t) => ({ answers: { ...t.answers, a: "because" } }));
  assert.equal(st().task?.answers.a, "because");
  assert.ok(worthKeeping(st()));
  st().closeTask("Divider");
  // the bench from before the assignment is back, with its cord
  assert.deepEqual([st().task, st().wires.map((w) => w.b), st().saves[0].name], [null, ["tr:vr1.a"], "Divider"]);
  st().loadSave(st().saves[0].id, "x");
  assert.deepEqual([st().task?.answers.a, st().task?.spec.title, st().wires.length], ["because", "Divider", 1]);
});

test("the shared bench of a group carries the assignment and its rules; one's own bench waits with its own", () => {
  st().openTask(task({ group: 3, aids: { design: false, micro: true, show: true, theory: true }, range: { R: [100, 1e4], C: null } }), "x");
  st().setTask(() => ({ answers: { a: "alone" } }));
  const mine = st().task!;
  st().borrowBench("shared", prepared());
  assert.equal(st().task, null, "until the group's own record is laid beside it");
  assert.equal(st().may({ k: "design" }), true);
  useBench.setState({ task: { ...mine, answers: {} } });
  assert.equal(st().may({ k: "design" }), false);
  assert.equal(st().may({ k: "value", kind: "R", value: 2e4 }), false);
  st().setTask(() => ({ answers: { a: "together" } }));
  st().using("micro");
  assert.deepEqual([st().task!.answers.a, st().task!.used], ["together", ["micro"]]);
  // neither closed nor replaced while the bench is common
  st().closeTask("x");
  st().openTask(task({ title: "Another" }), "x");
  assert.equal(st().task!.spec.title, "Divider");
  st().returnBench();
  assert.deepEqual([st().task!.answers.a, st().stash], ["alone", null]);
});

test("what an assignment does not allow is refused and said; the rest works", () => {
  st().openTask(task({ way: "complete", fixed: true, range: { R: [100, 1e4], C: null }, mode: "teach", aids: { design: false, micro: true, show: false, theory: true } }), "x");
  st().setModule("kl23001");
  assert.equal(st().moduleId, "breadboard");
  assert.match(st().toast!.text, /board/);
  st().setLabMode("real");
  assert.equal(st().labMode, "teach");
  const f = st().knobs["fg.freq"];
  st().setKnob("fg.freq", f + 0.1);
  st().setKnob("vr1", 0.3);
  assert.deepEqual([st().knobs["fg.freq"], st().knobs["vr1"]], [f, 0.3], "a potentiometer is no source");
  st().setPartValue("P1", { value: 2200 });
  assert.equal(st().customParts[0].value, 1000);
  st().startPlacing({ kind: "R", value: 1e6 });
  assert.equal(st().placing, null);
  st().startPlacing({ kind: "R", value: 1e3 });
  assert.ok(st().placing);
  st().cancel();
  assert.deepEqual([st().may({ k: "show" }), st().may({ k: "design" }), st().may({ k: "micro" })], [false, false, true]);
  st().using("micro");
  st().using("micro");
  assert.deepEqual(st().task!.used, ["micro"]);
  // without an assignment nothing is held back
  st().closeTask("y");
  st().setLabMode("real");
  st().setKnob("fg.freq", f + 0.1);
  assert.deepEqual([st().labMode, st().may({ k: "show" })], ["real", true]);
});

test("a step wired by the app leaves the sources of the assignment alone", () => {
  st().openTask(task({ fixed: true, start: null }), "x");
  const before = st().knobs["fg.freq"];
  const e = EXPERIMENT_BY_ID.ex2,
    step = e.steps.find((x) => x.knobs && "fg.freq" in x.knobs)!;
  applyStep(step.module ?? e.module, step);
  assert.equal(st().knobs["fg.freq"], before);
});

test("saves, files and storage bring the assignment back with its readings", async () => {
  st().openTask(task(), "x");
  st().setTask(() => ({ answers: { a: "words" }, readings: { r: { text: "4.98", snap: snapshotOf(st()) } } }));
  st().saveExperiment("mine");
  assert.ok(savedAs(st()));
  st().setTask((t) => ({ answers: { ...t.answers, a: "other words" } }));
  assert.equal(savedAs(st()), undefined, "another answer is unsaved work");
  const file = readSaveFile(saveFileText([{ ...currentSave(st()), id: "s", name: "n", date: 1 }]));
  assert.ok(file.ok);
  assert.deepEqual([file.saves[0].task?.answers.a, file.saves[0].task?.readings.r.text, file.saves[0].task?.readings.r.snap.customParts.length], ["other words", "4.98", 1]);
  await new Promise((r) => setTimeout(r, 700));
  const kept = JSON.parse(storage.mem.get("mosul-elab-bench-v2")!);
  assert.equal(kept.version, 9);
  assert.equal(kept.state.task.spec.title, "Divider");
  // a damaged one costs the assignment, not the bench
  const bad = JSON.parse(saveFileText([{ ...currentSave(st()), id: "s", name: "n", date: 1 }]));
  bad.saves[0].task.id = 7;
  const r = readSaveFile(JSON.stringify(bad));
  assert.ok(r.ok);
  assert.deepEqual([r.saves[0].task, r.saves[0].snapshot.customParts.length], [undefined, 1]);
});

test("a challenge or a hand-in on the bench sets the assignment aside and gives it back", () => {
  st().openTask(task({ mode: "teach", aids: { design: false, micro: false, show: false, theory: false } }), "x");
  for (const by of ["hunt", "review"] as const) {
    st().borrowBench(by, foundBench(HUNTS[0]));
    assert.equal(st().task, null);
    assert.ok(st().may({ k: "micro" }), "the rules belong to the student's own bench");
    st().setLabMode("real");
    assert.equal(st().labMode, "real");
    st().returnBench();
    assert.deepEqual([st().task?.id, st().labMode, st().customParts.length], [id, "teach", 1]);
  }
});

test("undo does not lead out of an assignment", () => {
  st().addWire("tr:ps.p5", "tr:vr1.a");
  st().saveExperiment("free");
  st().openTask(task(), "x");
  st().addWire("tr:ps.p5", "tr:vr1.a");
  st().loadSave(st().saves.find((s) => s.name === "free")!.id, "before");
  assert.deepEqual([st().task, st().past.length], [null, 0]);
});

test("files and storage of format 3 open as they were", async () => {
  const text = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
  const f = readSaveFile(text("v2s3-export.json"));
  assert.ok(f.ok && f.saves.length === 2 && !f.skipped);
  const old = JSON.parse(text("v2s3-export.json")).saves;
  for (const [i, x] of f.saves.entries()) assert.deepEqual(JSON.parse(JSON.stringify([x.snapshot, x.results, x.design ?? null, x.name, x.task ?? null])), [old[i].snapshot, old[i].results, old[i].design ?? null, old[i].name, null]);
  storage.mem.set("mosul-elab-bench-v2", text("v2s3-storage.json"));
  await useBench.persist.rehydrate();
  const was = JSON.parse(text("v2s3-storage.json"));
  assert.equal(was.version, 7);
  assert.deepEqual([st().design, st().customParts, st().saves.length, st().task, st().work.ex3.conclusion], [was.state.design, was.state.customParts, 2, null, "نص الخلاصة"]);
});
