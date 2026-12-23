/** Bench state: wiring, undo, boards, saves, damage, tables, and the reference set-up of every step. */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import { storage } from "./lib/storage"; // before the store: it reads localStorage when it loads
import { useBench, snapshotOf, readSave } from "../src/store/bench";
import { applyStep, checkStep } from "../src/lab/experimentActions";
import { EXPERIMENTS, effectiveStep } from "../src/lab/experiments";
import { buildCircuit } from "../src/lab/netlist";
import { getModule } from "../src/lab/modules";
import { runSimulation } from "../src/sim/solver";
import { computeReadings } from "../src/lab/simController";
import { simulate } from "./lib/bench";
import { foundBench, HUNTS } from "../src/lab/hunts";
import { difference, ownWork } from "../src/lab/experimentActions";

const initial = useBench.getState();
const st = () => useBench.getState();
beforeEach(() => useBench.setState({ ...initial, lang: "en" }, true));
const wiring = () => JSON.stringify([st().moduleId, st().wires.map((w) => [w.a, w.b, w.color]), st().leads, st().customParts.map((p) => p.gpins)]);

test("wires: add, refuse duplicates, recolour, remove, clear, and undo / redo each", () => {
  const trail = [wiring()];
  const act = (f: () => void) => (f(), trail.push(wiring()));
  act(() => (st().clickJack("tr:ps.p12"), st().clickJack("tr:vr1.a")));
  st().addWire("tr:vr1.a", "tr:ps.p12"); // the same cord the other way round
  assert.equal(st().wires.length, 1);
  act(() => st().addWire("tr:vr1.c", "tr:ps.gnd", "black"));
  act(() => st().recolorWire(st().wires[0].id, "blue"));
  act(() => st().attachLead("osc.ch1", "tr:vr1.b"));
  act(() => st().removeWire(st().wires[1].id));
  act(() => st().clearWires());
  assert.equal(st().wires.length, 0);
  assert.equal(st().leads["osc.ch1"], null);
  for (let k = trail.length - 2; k >= 0; k--) (st().undo(), assert.equal(wiring(), trail[k], `undo to ${k}`));
  st().undo(); // nothing left: harmless
  assert.equal(wiring(), trail[0]);
  for (let k = 1; k < trail.length; k++) (st().redo(), assert.equal(wiring(), trail[k], `redo to ${k}`));
});

test("undo after changing the board brings the board back with its own wiring", () => {
  st().setModule("kl23001");
  st().addWire("m:a.r1t", "tr:ps.p12");
  const before = wiring();
  st().setModule("kl23002");
  assert.equal(st().wires.length, 0);
  st().addWire("tr:ps.p5", "tr:vr1.a");
  st().undo();
  st().undo();
  assert.equal(wiring(), before);
  st().redo();
  assert.equal(st().moduleId, "kl23002");
  // every cord on the bench always has both ends on the board that is in
  const ok = (id: string) => !id.startsWith("m:") || getModule(st().moduleId).jacks.some((j) => `m:${j.id}` === id);
  assert.ok(st().wires.every((w) => ok(w.a) && ok(w.b)));
});

test("switching experiments and boards leaves no module wiring behind and keeps each result table", () => {
  for (const e of EXPERIMENTS) {
    st().setExperiment(e.id);
    applyStep(e.steps[0].module ?? e.module, effectiveStep(e, 0));
    if (e.tables[0]) st().setCell(e.id, e.tables[0].id, 0, 0, e.id);
  }
  for (const e of EXPERIMENTS) if (e.tables[0]) assert.equal(st().results[e.id][e.tables[0].id][0][0], e.id);
  st().setModule("breadboard");
  assert.ok(st().wires.every((w) => !w.a.startsWith("m:") && !w.b.startsWith("m:")));
  assert.deepEqual(st().customParts, []);
});

test("tables: cells are independent of each other and of other tables", () => {
  const ids = EXPERIMENTS.flatMap((e) => e.tables.map((t) => `${e.id}/${t.id}`));
  assert.equal(new Set(ids).size, ids.length, "no two tables share data");
  st().setCell("ex4", "a", 2, 3, "1.5");
  st().setCell("ex4", "b", 0, 0, "x");
  st().setCell("ex4", "a", 0, 1, "0.7");
  assert.equal(st().results.ex4.a[2][3], "1.5");
  assert.equal(st().results.ex4.a[0][1], "0.7");
  assert.equal(st().results.ex4.a[1]?.[0], undefined);
  assert.equal(st().results.ex4.b[0][0], "x");
});

for (const e of EXPERIMENTS)
  test(`${e.id}: "Show me" passes the wiring check at every step, in both languages`, () => {
    for (const lang of ["ar", "en"] as const) {
      st().setLang(lang);
      e.steps.forEach((s, i) => {
        const eff = effectiveStep(e, i);
        const mod = eff.module ?? e.module;
        st().setModule("breadboard");
        applyStep(mod, eff);
        const c = checkStep(mod, eff);
        assert.ok(c.ok, `${e.id}.${i} ${lang}: ${c.missing.join("; ")}`);
        // removing any one needed cord is noticed, unless another path joins the same points
        for (const w of st().wires.slice(0, 3)) {
          const all = st().wires;
          useBench.setState({ wires: all.filter((x) => x.id !== w.id) });
          const b = buildCircuit(snapshotOf(st()));
          if (b.nodeOf(w.a) !== b.nodeOf(w.b)) assert.equal(checkStep(mod, eff).ok, false, `${e.id}.${i} without ${w.a}–${w.b}`);
          useBench.setState({ wires: all });
        }
        assert.equal(useBench.getState().lang, lang);
      });
    }
  });

test("language: changing it touches nothing but the language", () => {
  const e = EXPERIMENTS[4];
  applyStep(e.module, effectiveStep(e, 1));
  const a = JSON.stringify(snapshotOf(st()));
  st().setLang("ar");
  st().setLang("en");
  assert.equal(JSON.stringify(snapshotOf(st())), a);
});

test("save, change everything, load: the bench, its results and its step come back, and loading can be undone", () => {
  const e = EXPERIMENTS.find((x) => x.id === "ex3")!;
  st().setExperiment("ex3");
  st().setStep(4);
  applyStep(e.module, effectiveStep(e, 4));
  st().setCell("ex3", e.tables[0].id, 1, 0, "3.72");
  st().saveExperiment("mine");
  const saved = JSON.stringify(snapshotOf(st()));
  const values = simulate(snapshotOf(st())).r.data.dmm;
  st().setExperiment("ex5");
  st().setStep(5);
  st().setModule("kl23003");
  st().setPower(false);
  st().setCell("ex3", e.tables[0].id, 1, 0, "0");
  const other = wiring();
  assert.equal(st().loadSave(st().saves[0].id), true);
  assert.equal(JSON.stringify(snapshotOf(st())), saved);
  assert.equal(st().step, 4);
  assert.equal(st().experimentId, "ex3");
  assert.equal(st().results.ex3[e.tables[0].id][1][0], "3.72");
  assert.deepEqual(simulate(snapshotOf(st())).r.data.dmm, values, "same circuit, same readings");
  st().undo();
  assert.equal(wiring(), other);
  assert.equal(st().loadSave("no such save"), false);
});

test("export and import round trip; foreign and damaged files are refused, not stored", () => {
  const e = EXPERIMENTS[0];
  applyStep(e.module, effectiveStep(e, 2));
  st().saveExperiment("one");
  const file = JSON.parse(JSON.stringify({ saves: st().saves }));
  assert.equal(st().importSaves(file.saves), 1);
  assert.equal(st().saves.length, 2);
  assert.notEqual(st().saves[0].id, st().saves[1].id, "an import never reuses an id");
  assert.deepEqual(st().saves[0].snapshot.wires, st().saves[1].snapshot.wires);
  const good = file.saves[0];
  const bad: unknown[] = [null, 5, "x", {}, { snapshot: null }, { ...good, snapshot: { ...good.snapshot, moduleId: "kl99" } }, { ...good, snapshot: { ...good.snapshot, wires: "no" } }, { ...good, snapshot: { ...good.snapshot, wires: [{ a: 1 }] } }, { ...good, snapshot: { ...good.snapshot, knobs: { vr1: "NaN" } } }, { ...good, snapshot: { ...good.snapshot, customParts: [{ kind: "R", gpins: ["m:bb.1"] }] } }, { ...good, snapshot: { ...good.snapshot, scope: { ch: [] } } }];
  for (const b of bad) assert.equal(readSave(b), null, JSON.stringify(b)?.slice(0, 60));
  assert.equal(st().importSaves(bad), 0);
  assert.equal(st().importSaves({ not: "a list" }), 0);
  assert.equal(st().importSaves(undefined), 0);
  assert.equal(st().saves.length, 2);
  // wires to sockets that do not exist are dropped, the rest is kept
  const stale = readSave({ ...good, snapshot: { ...good.snapshot, wires: [...good.snapshot.wires, { id: "z", a: "m:zz.9", b: "tr:ps.p12", color: "red", kind: "wire" }] } })!;
  assert.equal(stale.snapshot.wires.length, good.snapshot.wires.length);
});

test("a borrowed bench: the student's own comes back whole, and nothing of the hidden fault reaches a save", async () => {
  const e = EXPERIMENTS.find((x) => x.id === "ex3")!;
  st().setExperiment("ex3");
  st().setStep(2);
  applyStep(e.module, effectiveStep(e, 2));
  st().setCell("ex3", e.tables[0].id, 0, 0, "1.5");
  st().saveExperiment("before");
  const own = JSON.stringify(snapshotOf(st())),
    saves = JSON.stringify(st().saves),
    results = JSON.stringify(st().results);
  const h = HUNTS.find((x) => foundBench(x).hidden?.length)!;
  st().borrowBench("hunt", foundBench(h));
  assert.ok(st().hidden?.length);
  assert.equal(st().saveExperiment("cheat"), false, "a challenge cannot be saved as own work");
  assert.equal(st().loadSave(st().saves[0].id), false, "nor a save opened over it");
  st().setModule("breadboard");
  assert.equal(st().moduleId, foundBench(h).moduleId, "nor its board changed");
  // a reload in the middle
  const stored = storage.mem.get("mosul-elab-bench-v2")!;
  useBench.setState({ ...initial }, true);
  storage.mem.set("mosul-elab-bench-v2", stored);
  await useBench.persist.rehydrate();
  assert.equal(st().stash?.by, "hunt");
  assert.ok(st().hidden?.length);
  st().returnBench();
  assert.equal(JSON.stringify(snapshotOf(st())), own);
  assert.deepEqual([st().experimentId, st().step, st().stash, st().hidden], ["ex3", 2, null, undefined]);
  assert.deepEqual(JSON.parse(JSON.stringify(st().saves)), JSON.parse(saves));
  assert.equal(JSON.stringify(st().results), results);
  assert.ok(!JSON.stringify(st().saves).includes("hidden"));
});

test("Show me: tells its cords from the student's, keeps or replaces them as asked, and one undo takes all back", () => {
  const e = EXPERIMENTS.find((x) => x.id === "ex3")!,
    s = effectiveStep(e, 0);
  st().setModule(e.module);
  st().addWire("tr:ac.a", "m:c.tp1"); // right, laid by hand
  st().addWire("tr:ps.p5", "tr:vr1.a"); // the student's own idea
  assert.deepEqual(ownWork(e.module, s), { wires: 1, parts: 0 });
  const before = snapshotOf(st());
  applyStep(e.module, s, true);
  assert.equal(checkStep(e.module, s).ok, true, "keeping the student's cords, the step is complete");
  assert.ok(st().wires.some((w) => w.a === "tr:ps.p5" && !w.by));
  assert.ok(st().wires.some((w) => w.a === "tr:ac.a" && w.b === "m:c.tp1" && !w.by), "a right cord stays the student's");
  const d = difference(before, snapshotOf(st()));
  assert.equal(d.removed, 0);
  assert.equal(d.added, st().wires.filter((w) => w.by === "app").length);
  st().saveExperiment("marks");
  assert.deepEqual(readSave(JSON.parse(JSON.stringify(st().saves[0])))!.snapshot.wires.map((w) => w.by), st().wires.map((w) => w.by), "who laid a cord is kept in a save");
  st().undo();
  assert.deepEqual(st().wires, before.wires);
  assert.deepEqual(st().leads, before.leads);
  applyStep(e.module, s);
  assert.ok(!st().wires.some((w) => w.a === "tr:ps.p5"));
  assert.deepEqual(ownWork(e.module, s), { wires: 0, parts: 0 }, "asked again it has nothing to ask about");
});

test("everything survives a reload through browser storage", async () => {
  st().addWire("tr:ps.p5", "tr:vr2.a");
  st().setKnob("vr2", 0.123);
  st().saveExperiment("kept");
  const stored = storage.mem.get("mosul-elab-bench-v2")!;
  useBench.setState({ ...initial }, true);
  storage.mem.set("mosul-elab-bench-v2", stored);
  await useBench.persist.rehydrate();
  assert.equal(st().wires.length, 1);
  assert.equal(st().knobs.vr2, 0.123);
  assert.equal(st().saves[0].name, "kept");
  // one damaged save in storage does not take the others with it
  const j = JSON.parse(stored);
  j.state.saves.push({ id: "broken" });
  storage.mem.set("mosul-elab-bench-v2", JSON.stringify(j));
  await useBench.persist.rehydrate();
  assert.equal(st().saves.length, 1);
  storage.mem.set("mosul-elab-bench-v2", "{not json");
  await useBench.persist.rehydrate(); // must not throw
});

test("full browser storage: the bench keeps working and says so once", async () => {
  storage.full = true;
  try {
    st().addWire("tr:ps.p5", "tr:vr2.a");
    st().addWire("tr:vr2.c", "tr:ps.gnd");
    await Promise.resolve();
    assert.equal(st().wires.length, 2);
    assert.match(st().toast!.text, /cannot save/);
  } finally {
    storage.full = false;
  }
});

test("a burnt part is an open circuit until replaced; the check names it; Show me uses working parts", () => {
  const e = EXPERIMENTS.find((x) => x.id === "ex3")!;
  applyStep(e.module, effectiveStep(e, 0));
  const vdc = () => {
    const { r, b } = simulate(snapshotOf(st()));
    return computeReadings(r, b).dmm.value!;
  };
  const ok = vdc();
  assert.ok(ok > 3);
  st().damage("m.CR5");
  st().damage("m.CR5b");
  st().damage("m.CR5c");
  st().damage("m.CR5d");
  assert.ok(Math.abs(vdc()) < 0.01, "no rectified voltage");
  const c = checkStep(e.module, effectiveStep(e, 0));
  assert.equal(c.ok, false);
  assert.match(c.missing.join(), /burnt/);
  st().undo(); // undoing the wiring does not repair a part
  st().redo();
  assert.equal(st().damaged!.length, 4);
  st().repairAll();
  assert.equal(vdc(), ok);
  st().damage("m.CR5");
  applyStep(e.module, effectiveStep(e, 0));
  assert.deepEqual(st().damaged, []);
});

test("overheating is reported from the simulated power", () => {
  st().setModule("breadboard");
  // 100 Ω, ¼ W across 12 V, between two holes in different strips
  const holes = getModule("breadboard").jacks.map((x) => `m:${x.id}`);
  const nodeOf = buildCircuit(snapshotOf(st())).nodeOf;
  const p = holes[0],
    q = holes.find((x) => nodeOf(x) !== nodeOf(p))!;
  useBench.setState({ customParts: [{ id: "U1", kind: "R", value: 100, pins: [p, q], gpins: [p, q] }] });
  st().addWire("tr:ps.p12", p);
  st().addWire(q, "tr:ps.gnd");
  const { r, b } = simulate(snapshotOf(st()));
  const s = computeReadings(r, b).stress;
  assert.equal(s.length, 1);
  assert.ok(Math.abs(s[0].power - 1.44) < 0.01, `V²/R = ${s[0].power}`);
  assert.equal(s[0].rating, 0.25);
});

test("moving, turning and cancelling a breadboard part never loses it", () => {
  st().setModule("breadboard");
  const jacks = getModule("breadboard").jacks.map((x) => `m:${x.id}`);
  st().startPlacing({ kind: "D", model: "1N4148", text: "1N4148" });
  st().clickJack(jacks[20]);
  st().clickJack(jacks[40]);
  st().cancel();
  assert.equal(st().customParts.length, 1);
  const p = st().customParts[0];
  st().reversePart(p.id);
  assert.deepEqual(st().customParts[0].gpins, [...p.gpins].reverse());
  st().undo();
  assert.deepEqual(st().customParts[0].gpins, p.gpins);
  st().movePart(p.id);
  assert.equal(st().customParts.length, 0);
  st().cancel();
  assert.deepEqual(st().customParts[0].gpins, p.gpins);
});

test("a failed run carries no readings", () => {
  const r = runSimulation({ seq: 1, circuit: { nodeCount: 2, elements: [{ t: "V", id: "a", a: 1, b: 0, w: { kind: "dc", v: 1 }, rs: 0 }, { t: "V", id: "b", a: 1, b: 0, w: { kind: "dc", v: 2 }, rs: 0 }] }, probes: [{ id: "dmm", kind: "v", a: 1, b: 0 }], tStop: 0, tCapture: 0, dtMax: 1, maxPoints: 2 });
  assert.equal(r.ok, false);
  assert.deepEqual(r.data, {});
});
