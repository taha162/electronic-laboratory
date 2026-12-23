/** A design on the bench: placed, edited, undone, saved, read from older formats, set aside by a challenge. */
import { storage } from "./lib/storage";
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { circuitVersion } from "../src/lab/circuitVersion";
import { designVersion, type DesignRecord } from "../src/design/record";
import type { Proposal } from "../src/design/design";
import { readSave, readSaveFile, savedAs, saveFileText, snapshotOf, useBench } from "../src/store/bench";
import { foundBench, HUNTS } from "../src/lab/hunts";
import { design } from "./lib/design";

const initial = useBench.getState();
const st = () => useBench.getState();
beforeEach(() => useBench.setState({ ...initial, lang: "en" }, true));
let made: Proposal;
const record = (d: Proposal): DesignRecord => ({ kind: d.spec.kind, form: d.spec.v, at: d.at, checked: { version: d.report.version, ok: d.report.ok } });
async function place() {
  made ??= (await design("led", { vs: 12, i: 10e-3 })) as Proposal;
  st().placeDesign(made.snap, record(made), "Automatic copy");
}
const text = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

test("placing keeps unsaved work as a copy, can be undone, and leaves an ordinary circuit", async () => {
  st().setExperiment("ex1");
  st().addWire("tr:ps.p5", "tr:vr1.a");
  st().setLabMode("real");
  await place();
  assert.equal(st().saves[0].name, "Automatic copy");
  assert.equal(st().saves[0].snapshot.wires.length, 1);
  assert.deepEqual([st().moduleId, st().experimentId, st().labMode], ["breadboard", null, "real"]);
  st().setLabMode("teach");
  assert.equal(circuitVersion(st()), made.report.version, "what was simulated is what stands on the bench");
  // it can be handled like any circuit
  st().removeWire(st().wires[0].id);
  st().removeCustomPart("D1");
  while (st().design) st().undo();
  assert.deepEqual([st().moduleId, st().design, st().wires.length], ["kl23001", null, 1]);
  st().redo();
  assert.equal(st().design?.kind, "led");
  // placed again over a saved bench: no second copy
  st().saveExperiment("mine");
  const n = st().saves.length;
  await place();
  assert.equal(st().saves.length, n);
});

test("another value: the label stays, a burnt part is new again, one undo brings the old one back", async () => {
  await place();
  st().damage("u.R1");
  st().setPartValue("R1", { value: 470 });
  const r = () => st().customParts.find((p) => p.id === "R1")!;
  assert.deepEqual([r().value, r().text, r().label, st().damaged], [470, "470", "R1", []]);
  assert.notEqual(circuitVersion(st()), st().design!.checked!.version, "the earlier check is not of this circuit");
  st().undo();
  assert.equal(r().value, made.snap.customParts.find((p) => p.id === "R1")!.value);
  assert.equal(circuitVersion(st()), st().design!.checked!.version);
  st().setPartValue("D1", { model: "LED_GRN" });
  assert.deepEqual([st().customParts.find((p) => p.id === "D1")!.model, st().customParts.find((p) => p.id === "D1")!.color], ["LED_GRN", "#22ff44"]);
  // a loose part carries its value as its name; it follows
  st().startPlacing({ kind: "R", value: 100, text: "100" });
  st().clickJack("m:bb.g3");
  st().clickJack("m:bb.g7");
  const own = st().customParts.at(-1)!.id;
  st().setPartValue(own, { value: 10e3 });
  assert.equal(st().customParts.at(-1)!.label, "10K");
  // a moved part keeps its name
  st().cancel();
  st().cancel();
  st().movePart("R1");
  st().clickJack("m:bb.h3");
  st().clickJack("m:bb.h9");
  assert.equal(r().label, "R1");
});

test("undo does not take back what was written about the same design", async () => {
  await place();
  st().setPartValue("R1", { value: 1200 });
  st().setDesign((d) => ({ ...d, built: { by: "A", on: "2026-12-23", got: {}, note: "", version: "x" } }));
  st().undo();
  assert.equal(st().design!.built!.by, "A");
});

test("the design version: instruments and mode do not make another design, a part does", async () => {
  await place();
  const v = designVersion(st());
  st().attachLead("dmm.v", null);
  st().setDmmMode("dca");
  st().setLabMode("real");
  assert.equal(designVersion(st()), v);
  st().setPartValue("R1", { value: 1200 });
  assert.notEqual(designVersion(st()), v);
});

test("another board, an experiment's step or a cleared bench has no design any more", async () => {
  for (const f of [() => st().setModule("kl23002"), () => st().resetBench(), () => st().applySnapshot({ wires: [] })]) {
    await place();
    f();
    assert.equal(st().design, null);
  }
});

test("save, export, import and reload bring the design back; a changed record is unsaved work", async () => {
  await place();
  st().saveExperiment("with design");
  assert.equal(savedAs(st())?.name, "with design");
  st().setDesign((d) => ({ ...d, built: { by: "سارة", on: "2026-12-23", got: { i: "9.7 mA" }, note: "", version: designVersion(st()) } }));
  assert.equal(savedAs(st()), undefined);
  const own = st().design;
  const f = readSaveFile(saveFileText([{ ...st().saves[0], design: own! }]));
  assert.ok(f.ok);
  st().resetBench();
  st().importSaves(f.ok ? f.saves : []);
  st().loadSave(st().saves[0].id);
  assert.deepEqual(st().design, own);
  const stored = storage.mem.get("mosul-elab-bench-v2")!;
  assert.equal(JSON.parse(stored).version, 8);
  useBench.setState({ ...initial }, true);
  storage.mem.set("mosul-elab-bench-v2", stored);
  await useBench.persist.rehydrate();
  assert.deepEqual(st().design, own);
  // a spoiled record does not stop the circuit from opening
  const s = JSON.parse(JSON.stringify(st().saves[0]));
  assert.equal(readSave({ ...s, design: { kind: "x" } })!.design, undefined);
});

test("files and storage of format 2 open as they were", async () => {
  const f = readSaveFile(text("v2-export.json"));
  assert.ok(f.ok && f.saves.length === 2 && !f.skipped);
  st().importSaves(f.ok ? f.saves : []);
  const old = JSON.parse(text("v2-export.json")).saves;
  for (const [i, x] of st().saves.entries()) {
    assert.equal(st().loadSave(x.id), true);
    assert.deepEqual(st().wires.map((w) => [w.a, w.b, w.color]), old[i].snapshot.wires.map((w: { a: string; b: string; color: string }) => [w.a, w.b, w.color]));
    assert.deepEqual(st().customParts, old[i].snapshot.customParts);
    assert.deepEqual([st().labMode, st().design], [old[i].snapshot.labMode, null]);
  }
  const ex = st().saves.find((x) => x.experimentId === "ex3")!;
  assert.deepEqual([ex.work!.conclusion, ex.work!.answers], ["نص الخلاصة", { q0: "a" }]);
  assert.deepEqual(ex.resultSources, old.find((x: { experimentId: string }) => x.experimentId === "ex3").resultSources);
  useBench.setState({ ...initial }, true);
  storage.mem.set("mosul-elab-bench-v2", text("v2-storage.json"));
  await useBench.persist.rehydrate();
  const was = JSON.parse(text("v2-storage.json")).state;
  assert.deepEqual([st().moduleId, st().customParts, st().saves.length, st().design], [was.moduleId, was.customParts, was.saves.length, null]);
  assert.equal(st().work.ex3.conclusion, "نص الخلاصة");
});

test("a challenge sets the design aside with the bench and gives it back", async () => {
  await place();
  const own = JSON.stringify([snapshotOf(st()), st().design]);
  st().borrowBench("hunt", foundBench(HUNTS[0]));
  assert.equal(st().design, null);
  st().placeDesign(made.snap, record(made), "no");
  assert.equal(st().design, null, "nothing is placed over a challenge");
  const stored = storage.mem.get("mosul-elab-bench-v2")!;
  useBench.setState({ ...initial }, true);
  storage.mem.set("mosul-elab-bench-v2", stored);
  await useBench.persist.rehydrate();
  st().returnBench();
  assert.deepEqual(JSON.parse(JSON.stringify([snapshotOf(st()), st().design])), JSON.parse(own));
});
