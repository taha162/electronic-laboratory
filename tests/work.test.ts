/** Phase 4 data: cell values and their origin, the work of an experiment, and the save format with its migration. */
import { storage } from "./lib/storage";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { num, parseNum, show, toCell, UNITS, type LiveReading } from "../src/lab/results";
import { EMPTY_WORK, readCells, readWork, sampleWave } from "../src/lab/work";
import { currentSave, readSave, readSaveFile, savedAs, saveFileText, SAVE_VERSION, useBench } from "../src/store/bench";

const st = () => useBench.getState();
const fixture = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const reset = () => useBench.setState({ ...useBench.getInitialState(), saves: [] }, true);

test("numbers are read as students write them, in both languages", () => {
  const want: [string, number | null][] = [["0.7", 0.7], ["0,7", 0.7], ["٠٫٧", 0.7], ["۱۲٫۵", 12.5], ["−3.6", -3.6], ["-3.6 V", -3.6], ["1.6k", 1600], ["1e-3", 1e-3], ["OL", null], ["", null], ["-", null], ["سليم", null], ["0.7-0.8", null], [".5", 0.5]];
  for (const [s, v] of want) assert.equal(parseNum(s), v, s);
});

test("a value is shown with its significant digits, never as a fabricated zero", () => {
  assert.deepEqual([0.00813, 12.7, 1234.5, -3.66, 0].map((x) => num(x)), ["0.00813", "12.7", "1235", "-3.66", "0"]);
  assert.equal(show(-3.66), "−3.66");
  assert.equal(num(NaN), "—");
  assert.equal(num(Infinity), "—");
  assert.notEqual(num(8e-9), "0", "a very small value is not zero");
});

test("a reading enters a column in the column's unit, and only where it belongs", () => {
  const r = (o: Partial<LiveReading>): LiveReading => ({ name: "DMM 1", value: 813e-6, dim: "A", text: "813", unit: "µA", ...o });
  assert.equal(toCell(r({}), "mA"), "0.813", "813 µA is 0.813 mA");
  assert.equal(toCell(r({}), "µA"), "813");
  assert.equal(toCell(r({}), "V"), null, "a current is not offered for a voltage");
  assert.equal(toCell(r({ value: 1.79e-3, text: "1.79", unit: "mA" }), "µA"), "1790");
  assert.equal(toCell(r({ value: 0.578, text: "0.58", dim: "V", unit: "V" }), "V"), "0.58", "no more digits than the display shows");
  assert.equal(toCell(r({ value: null, text: "OL", dim: "V", unit: "V" }), "V"), "OL", "an overload is not a number");
  assert.equal(toCell(r({ value: 5, text: "5.00", dim: "V", unit: "V", volt: "pp" }), "V"), null, "peak to peak is not a DC value");
  assert.equal(toCell(r({ value: 5, text: "5.00", dim: "V", unit: "V", volt: "pp" }), "V p-p"), "5.00");
  for (const u of Object.values(UNITS)) assert.ok(u.k > 0);
});

test("every cell keeps where its value came from", () => {
  reset();
  st().setCell("ex1", "t12", 0, 1, "0.01", "i");
  st().setCell("ex1", "t12", 1, 1, "0.02");
  st().setCell("ex1", "t12", 2, 1, "0.03", "c");
  assert.deepEqual(st().resultSources.ex1.t12.map((r) => r[1]), ["i", "h", "c"]);
  st().setCell("ex1", "t12", 0, 1, "0.05");
  assert.equal(st().resultSources.ex1.t12[0][1], "h", "typing over a reading makes it a written value");
  st().setCell("ex1", "t12", 0, 1, "");
  assert.equal(st().resultSources.ex1.t12[0][1], "", "an empty cell has no origin");
});

test("an experiment opens where it was left, with its written work", () => {
  reset();
  st().setExperiment("ex3");
  st().setStep(4);
  st().setWork("ex3", (w) => ({ predictions: { ...w.predictions, a: { v: "3.8", at: 1 } }, stage: "measure", circuit: "br" }));
  st().setExperiment("ex1");
  assert.equal(st().step, 0);
  st().setExperiment("ex3");
  assert.equal(st().step, 4);
  assert.equal(st().work.ex3.predictions.a.v, "3.8");
  assert.deepEqual(st().results.ex3 ?? {}, {}, "a prediction is never among the results");
});

test("the storage of the present release (phase 3) loads, and nothing in it is lost", async () => {
  const old = JSON.parse(fixture("p3-storage.json"));
  assert.equal(old.version, 5);
  storage.mem.set("mosul-elab-bench-v2", JSON.stringify(old));
  await useBench.persist.rehydrate();
  const s = st();
  assert.equal(s.experimentId, old.state.experimentId);
  assert.equal(s.step, old.state.step);
  for (const k of ["moduleId", "wires", "leads", "knobs", "scope", "dmmMode", "dmm2Mode", "customParts", "damaged", "fuses", "labMode", "lang"] as const) assert.deepEqual(s[k], old.state[k], k);
  for (const [e, tables] of Object.entries(old.state.results as Record<string, Record<string, (string | null)[][]>>))
    for (const [t, rows] of Object.entries(tables)) rows.forEach((r, i) => r?.forEach((v, c) => assert.equal(s.results[e][t][i][c], v ?? "", `${e} ${t} ${i} ${c}`)));
  assert.deepEqual(s.resultModes.ex3, old.state.resultModes.ex3);
  assert.equal(s.saves.length, old.state.saves.length);
  assert.deepEqual(s.saves.map((x) => [x.id, x.name, x.date, x.experimentId, x.step]), old.state.saves.map((x: { id: string; name: string; date: number; experimentId: string; step: number }) => [x.id, x.name, x.date, x.experimentId, x.step]));
  assert.equal(s.resultSources.ex1?.t12?.[0]?.[0] ?? "", "", "the origin of an old value is unknown, not invented");
  assert.equal(s.work.ex3.step, s.step);
  // and each old save opens with its own wiring, meters, damage and tables
  for (const x of old.state.saves) {
    assert.equal(st().loadSave(x.id), true);
    assert.deepEqual(st().wires.map((w) => [w.a, w.b]), x.snapshot.wires.map((w: { a: string; b: string }) => [w.a, w.b]));
    assert.deepEqual([st().damaged, st().fuses, st().labMode, st().step], [x.snapshot.damaged, x.snapshot.fuses, x.snapshot.labMode, x.step]);
    for (const [t, rows] of Object.entries(x.results as Record<string, (string | null)[][]>)) rows.forEach((r, i) => r?.forEach((v, c) => assert.equal(st().results[x.experimentId][t][i][c], v ?? "")));
  }
  // what is written now is the new version
  const now = JSON.parse(storage.mem.get("mosul-elab-bench-v2")!);
  assert.equal(now.version, 7);
  assert.equal(st().design, null, "a bench from before has no design");
});

test("a file exported by phase 3 imports, and a new export comes back the same", () => {
  reset();
  const f = readSaveFile(fixture("p3-export.json"));
  assert.ok(f.ok && f.saves.length === 2 && f.skipped === 0);
  st().importSaves(f.ok ? f.saves : []);
  const second = st().saves[1];
  st().loadSave(second.id);
  st().setWork(second.experimentId!, () => ({ conclusion: "نص", answers: { q0: "a" }, waves: { "2": { at: 1, mode: "teach", dt: 1e-5, t0: 0, ch: [[0, 1, 2], null], tdiv: 1e-3, vdiv: [1, 1], coupling: ["DC", "DC"], meas: [[2, 0, 1, 0], null] } } }));
  st().setCell(second.experimentId!, "t12", 3, 1, "0.001", "i");
  st().saveExperiment("mine");
  const text = saveFileText([st().saves[0]]);
  assert.equal(JSON.parse(text).format, `mosul-elab/${SAVE_VERSION}`);
  const back = readSaveFile(text);
  assert.ok(back.ok);
  const { id: _a, ...x } = back.ok ? back.saves[0] : st().saves[0];
  const { id: _b, ...y } = st().saves[0];
  assert.deepEqual(JSON.parse(JSON.stringify(x)), JSON.parse(JSON.stringify(y)));
});

test("bad files are refused with a reason and change nothing", () => {
  reset();
  st().setCell("ex1", "t12", 0, 0, "0.1");
  const before = JSON.stringify([st().results, st().wires, st().saves]);
  const why = (s: string) => ((r) => (r.ok ? "ok" : r.why))(readSaveFile(s));
  assert.equal(why("{oops"), "json");
  assert.equal(why("[]"), "json");
  assert.equal(why('{"format":"mosul-elab/2"}'), "json");
  assert.equal(why(`{"format":"mosul-elab/${SAVE_VERSION + 1}","saves":[{}]}`), "newer");
  assert.equal(why('{"format":"mosul-elab/2","saves":[{"id":1},null,7]}'), "empty");
  assert.equal(JSON.stringify([st().results, st().wires, st().saves]), before);
  // a usable bench with damaged tables and work: the tables are read as far as they make sense
  const good = JSON.parse(fixture("p3-export.json")).saves[0];
  const hurt = readSave({ ...good, results: { t12: [["1", 2, { a: 1 }, null], "x"], b: 7 }, resultSources: { t12: [["zz", "i"]] }, work: { stage: 4, answers: { q: 3, r: "ok" }, waves: { "1": { dt: 0 }, "2": { dt: 1, ch: [["a"], null] } }, setups: { x: { snap: { moduleId: "gone" } } }, shown: ["a", 2, -1] } })!;
  assert.deepEqual(hurt.results, { t12: [["1", "2", "", ""], []] });
  assert.deepEqual(hurt.resultSources, { t12: [["", "i"]] });
  assert.deepEqual(hurt.work, { ...EMPTY_WORK, answers: { r: "ok" }, shown: [2] });
  assert.equal(readCells("no"), null);
  assert.deepEqual(readWork(null, () => null), EMPTY_WORK);
});

test("opening a save keeps what would be lost, once", () => {
  reset();
  st().setExperiment("ex1");
  st().addWire("tr:ps.p12", "m:p.v12");
  st().saveExperiment("A");
  assert.equal(savedAs(st())?.name, "A");
  st().setCell("ex1", "t12", 0, 0, "0.1");
  assert.equal(savedAs(st()), undefined, "a new value is unsaved work");
  const a = st().saves[0].id;
  assert.equal(st().loadSave(a, "before"), true);
  assert.deepEqual(st().saves.map((x) => [x.name, !!x.auto]), [["before", true], ["A", false]]);
  assert.equal(st().saves[0].results.t12[0][0], "0.1");
  // nothing unsaved now, so no second copy
  st().loadSave(a, "before");
  assert.equal(st().saves.length, 2);
  // copies do not pile up, and never push out a named save
  for (let i = 0; i < 8; i++) st().setCell("ex1", "t12", 0, 0, String(i)), st().loadSave(a, `b${i}`);
  assert.equal(st().saves.filter((x) => x.auto).length, 4);
  assert.ok(st().saves.some((x) => x.name === "A"));
  assert.equal(currentSave(st()).experimentId, "ex1");
});

test("a save says truthfully whether the browser kept it", () => {
  reset();
  assert.equal(st().saveExperiment("x"), true);
  storage.full = true;
  assert.equal(st().saveExperiment("y"), false);
  storage.full = false;
  assert.equal(st().saveExperiment("z"), true);
});

test("a recorded waveform keeps the screen's extremes and stays small", () => {
  const n = 4000;
  const t = Array.from({ length: n }, (_, i) => i * 1e-6),
    v = t.map((x) => 5 * Math.sin(2 * Math.PI * 1000 * x));
  const w = sampleWave(t, [v, null])!;
  assert.equal(w.ch[1], null);
  assert.ok(Math.abs(Math.max(...w.ch[0]!) - 5) < 0.02 && w.ch[0]!.length === 281);
  assert.ok(JSON.stringify(w).length < 3000);
  assert.equal(sampleWave([], [[], null]), null);
});
