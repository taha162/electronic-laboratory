/** Every experiment has a bench of its own, and free work has one; an experiment opens where its work is not finished. */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { storage } from "./lib/storage";
import { FREE, readSaveFile, snapshotOf, useBench } from "../src/store/bench";
import { applyStep } from "../src/lab/experimentActions";
import { circuitsOf, grouped } from "../src/lab/circuits";
import { effectiveStep, EXPERIMENT_BY_ID } from "../src/lab/experiments";
import { closePrediction, firstStage } from "../src/lab/record";
import { STAGES } from "../src/lab/work";

const st = () => useBench.getState();
const KEY = "mosul-elab-bench-v2";
beforeEach(() => {
  storage.mem.delete(KEY);
  useBench.setState({ ...useBench.getInitialState(), lang: "en" }, true);
});
const wire = (id: string, step: number) => {
  const e = EXPERIMENT_BY_ID[id];
  applyStep(effectiveStep(e, step).module ?? e.module, effectiveStep(e, step));
};
const now = () => JSON.stringify([snapshotOf(st()), st().design, st().step]);
/** what a reload finds: the stored text alone */
async function reload() {
  await new Promise((r) => setTimeout(r, 600));
  const text = storage.mem.get(KEY)!;
  useBench.setState(useBench.getInitialState(), true);
  await new Promise((r) => setTimeout(r, 600));
  storage.mem.set(KEY, text);
  await useBench.persist.rehydrate();
}

test("from Experiment 1 to 3 and back keeps all 9 cords, also after a reload", async () => {
  st().setExperiment("ex1");
  st().setStep(2);
  wire("ex1", 2);
  st().setKnob("vr2", 0.42);
  assert.equal(st().wires.length, 9);
  const one = now();
  st().setExperiment("ex3");
  assert.deepEqual([st().moduleId, st().wires.length], [EXPERIMENT_BY_ID.ex3.module, 0], "a new bench with its own board");
  wire("ex3", 1);
  const three = now();
  st().setExperiment("ex1");
  assert.equal(now(), one);
  st().undo(); // the bench's own history came back with it
  assert.equal(st().wires.length, 0);
  st().redo();
  st().setExperiment("ex3");
  await reload();
  assert.deepEqual([st().experimentId, now()], ["ex3", three]);
  st().setExperiment("ex1");
  assert.equal(now(), one);
  assert.equal(st().wires.length, 9);
});

test("free work has its own bench, and the list of experiments leaves the present one on the table", () => {
  st().addWire("tr:ps.p5", "tr:vr1.a");
  st().setExperiment("ex1");
  assert.equal(st().wires.length, 0);
  wire("ex1", 2);
  st().setExperiment(null);
  assert.deepEqual([st().owner, st().wires.length], ["ex1", 9]);
  st().openFree();
  assert.deepEqual([st().owner, st().experimentId, st().wires.map((w) => w.b)], [FREE, null, ["tr:vr1.a"]]);
  st().setExperiment("ex1");
  assert.equal(st().wires.length, 9);
});

test("opening a save of another experiment keeps this one's cords, and one Undo goes back", () => {
  st().setExperiment("ex1");
  wire("ex1", 2);
  st().saveExperiment("one");
  st().setExperiment("ex3");
  wire("ex3", 1);
  const three = now();
  st().loadSave(st().saves[0].id);
  assert.deepEqual([st().owner, st().wires.length], ["ex1", 9]);
  st().undo();
  assert.deepEqual([st().owner, st().experimentId, now()], ["ex3", "ex3", three]);
});

test("storage of the present release: its one bench belongs to the experiment that was open, and the old stages have a place", async () => {
  const text = readFileSync(new URL("./fixtures/ui-storage.json", import.meta.url), "utf8");
  const was = JSON.parse(text).state;
  storage.mem.set(KEY, text);
  await useBench.persist.rehydrate();
  assert.deepEqual([st().owner, st().wires.length, st().benches], [was.experimentId ?? FREE, was.wires.length, {}]);
  for (const [old, now] of Object.entries({ goal: "prepare", predict: "prepare", build: "do", measure: "do", analyze: "analyze", explain: "analyze", report: "report", nonsense: "prepare" })) {
    const f = JSON.parse(readFileSync(new URL("./fixtures/ui-export.json", import.meta.url), "utf8"));
    f.saves[0].work.stage = old;
    const r = readSaveFile(JSON.stringify(f));
    assert.ok(r.ok);
    assert.equal(r.saves[0].work!.stage, now, old);
  }
  assert.deepEqual(STAGES, ["prepare", "do", "analyze", "report"]);
});

test("a circuit opens at its first unfinished stage", () => {
  st().setExperiment("ex1");
  assert.equal(firstStage("ex1", "fwd"), "prepare");
  closePrediction("ex1", "fwd");
  assert.equal(firstStage("ex1", "fwd"), "do");
  const e = EXPERIMENT_BY_ID.ex1;
  for (const t of e.tables) for (let r = 0; r < t.rows.length; r++) for (let c = 0; c < t.cols.length; c++) st().setCell("ex1", t.id, r, c, "1");
  assert.equal(firstStage("ex1", "fwd"), "analyze");
});

test("the 19 circuits of Experiment 2 stand in four groups, in the order of the sheets", () => {
  const all = circuitsOf(EXPERIMENT_BY_ID.ex2);
  const g = grouped(all);
  assert.deepEqual(g.map((x) => x.group), ["series", "parallel", "clamp", "extra"]);
  assert.equal(g.reduce((n, x) => n + x.list.length, 0), 19);
  assert.deepEqual(new Set(g.flatMap((x) => x.list.map((c) => c.id))).size, 19);
  assert.ok(g[0].list.every((c) => c.id.startsWith("s-")) && g[1].list.length > 5);
  assert.deepEqual(grouped(circuitsOf(EXPERIMENT_BY_ID.ex1)).map((x) => x.group), [null]);
});
