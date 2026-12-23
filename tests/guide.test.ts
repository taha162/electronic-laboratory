/** The contextual guide: it leads from an empty table to a working step, finds wrong cords, and does not repeat itself. */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import "./lib/storage"; // before the store: it reads localStorage when it loads
import { useBench, snapshotOf } from "../src/store/bench";
import { Analysis } from "../src/lab/analysis";
import { applyStep, checkStep, difference, ownWork } from "../src/lab/experimentActions";
import { EXPERIMENTS, effectiveStep } from "../src/lab/experiments";
import { guideNow, reference, SUPPLY, type Issue, type Live } from "../src/lab/guide";
import { more, perform, refresh, useGuide } from "../src/lab/guideStore";
import { computeReadings, NO_READINGS, useSim } from "../src/lab/simController";
import { acquire } from "../src/scope/renderScope";
import { useUi } from "../src/ui/uiState";
import { simulate } from "./lib/bench";

const initial = useBench.getState();
const st = () => useBench.getState();
beforeEach(() => {
  useBench.setState({ ...initial, lang: "en" }, true);
  useSim.setState({ built: null, result: null, readings: NO_READINGS, error: null, busy: false });
  useGuide.setState({ issue: null, level: 1, skipped: new Set(), showing: null, solved: 0 });
});
/** wiring questions only: an instrument that has nothing to say */
const QUIET: Live = { fresh: true, built: null, result: null, error: null, readings: NO_READINGS, an: null, frame: null };
function solved(): Live {
  const s = snapshotOf(st());
  const { r, b } = simulate(s, s.scope.tdiv, 1, true);
  return { fresh: true, built: b, result: r, error: null, readings: computeReadings(r, b), an: new Analysis(b, r), frame: acquire(s.scope, r) };
}
const ask = (l: Live = QUIET, skip?: Set<string>) => {
  const i = guideNow(l, skip);
  assert.notEqual(i, "wait");
  return i as Issue;
};
const put = (exp: string, i: number) => {
  const e = EXPERIMENTS.find((x) => x.id === exp)!;
  st().setExperiment(exp);
  st().setStep(i);
  const eff = effectiveStep(e, i);
  return { e, eff, mod: eff.module ?? e.module };
};

for (const e of EXPERIMENTS)
  test(`${e.id}: followed from an empty table, the guide builds every step, one new remark at a time, in both languages`, () => {
    for (let i = 0; i < e.steps.length; i++) {
      useBench.setState({ ...initial, lang: i % 2 ? "ar" : "en" }, true);
      const { eff, mod } = put(e.id, i);
      const seen = new Set<string>();
      for (let k = 0; ; k++) {
        const q = ask();
        assert.ok(k < 60, `${e.id}/${i}: does not end at ${q.key}`);
        assert.ok(!seen.has(q.key), `${e.id}/${i}: ${q.key} again, though its advice was followed`);
        seen.add(q.key);
        assert.ok(q.say.length >= 1 && q.say.length <= 3 && q.say.every((x) => x.length > 15 && !/undefined|NaN|\[object/.test(x)), q.say.join(" / "));
        if (st().lang === "ar") assert.ok(q.say.every((x) => /[\u0600-\u06ff]/.test(x)), q.say.join(" / "));
        // the first remark does not give the sockets away
        if (q.pair) assert.ok(!q.say[0].includes("Connect "), q.say[0]);
        if (q.kind === "next" || q.key === "none") break;
        if (q.key.startsWith("part/")) {
          const [, kind, pins] = q.key.split("/");
          const p = eff.parts!.find((x) => x.kind === kind && x.pins.join() === pins)!;
          useBench.setState((s) => ({ customParts: [...s.customParts, { id: `U${k}`, kind: p.kind, value: p.value, model: p.model, label: p.text, pins: p.pins, gpins: p.pins }] }));
          continue;
        }
        assert.ok(q.act, `${q.key} has no act`);
        perform(q.act);
      }
      const c = checkStep(mod, eff);
      assert.ok(c.ok, `${e.id}/${i}: ${c.missing.join("; ")}`);
      assert.ok(st().wires.every((w) => w.by === "app"));
    }
  });

for (const e of EXPERIMENTS)
  test(`${e.id}: with a finished step the instruments raise no false alarm`, () => {
    for (let i = 0; i < e.steps.length; i++) {
      useBench.setState({ ...initial, lang: "en" }, true);
      const { eff, mod } = put(e.id, i);
      applyStep(mod, eff);
      let q = ask(solved());
      // a signal too small for the step's V/div is a true remark; after its remedy nothing is left
      for (let k = 0; k < 2 && q.key.startsWith("scope/small"); k++) (perform(q.act!), (q = ask(solved())));
      assert.equal(q.kind, "next", `${e.id}/${i}: ${q.key}: ${q.say.join(" / ")}`);
    }
  });

test("a cord that joins two separate points is found, named, and only that one is taken out", () => {
  let n = 0;
  for (const e of EXPERIMENTS)
    for (let i = 0; i < e.steps.length; i++) {
      useBench.setState({ ...initial, lang: "en" }, true);
      const { eff, mod } = put(e.id, i);
      if (!eff.wires?.length) continue;
      applyStep(mod, eff);
      const ref = reference(e, i, eff, mod);
      const ends = [...new Set(eff.wires.flatMap((w) => [w[0], w[1]]))];
      for (const [k, a] of ends.entries()) {
        const b = [...ends.slice(k + 1), "tr:ps.gnd"].find((x) => ref.node(x) !== ref.node(a));
        if (!b) continue;
        const before = st().wires;
        st().addWire(a, b);
        const bad = st().wires.at(-1)!;
        const q = ask();
        assert.equal(q.key, `wrong/${bad.id}`, `${e.id}/${i}: ${a} – ${b}`);
        assert.ok(!q.say[0].includes("cord from"), "the first remark does not name it");
        perform(q.act!);
        assert.deepEqual(st().wires, before);
        n++;
      }
    }
  assert.ok(n > 200, `${n}`);
});

test("another socket on the same line is as good as the one in the drawing", () => {
  const { eff, mod } = put("ex5", 0);
  applyStep(mod, eff);
  const w = st().wires.find((x) => x.b === "m:a.g4" || x.a === "m:a.g4")!;
  assert.ok(w);
  st().removeWire(w.id);
  assert.equal(ask().key.split("/")[0], "wire");
  const other = w.a === "m:a.g4" ? w.b : w.a;
  st().addWire(other, "tr:ps.gnd");
  assert.ok(!/^(wire|wrong|stray)/.test(ask().key), ask().key);
});

test("a cord that ends on an unused socket is told apart from a missing one", () => {
  const { eff, mod } = put("ex3", 0);
  applyStep(mod, eff);
  const w = st().wires.find((x) => x.a === "tr:ac.a")!;
  st().removeWire(w.id);
  st().addWire("tr:ac.a", "tr:spk.p");
  const q = ask();
  assert.equal(q.kind, "wrong");
  assert.ok(q.key.startsWith("stray/"), q.key);
  assert.ok(/Speaker/.test(q.say[1]), q.say[1]);
});

test("a moved end: the guide keeps the right end and says where the other one goes", () => {
  const { eff, mod } = put("ex3", 0);
  applyStep(mod, eff);
  st().removeWire(st().wires.find((x) => x.a === "m:c.r7")!.id); // R7 should go to the return line
  st().addWire("m:c.r7", "tr:ac.a");
  const q = ask();
  assert.equal(q.kind, "wrong");
  assert.match(q.say[2], /probably right/);
});

test("faults are explained from the circuit: a shorted supply, a burnt part, a blown fuse, a wrong function, no power", () => {
  const { eff, mod } = put("ex5", 0);
  applyStep(mod, eff);
  st().addWire("tr:ps.p12", "tr:ps.gnd");
  let q = ask(solved());
  assert.equal(q.kind, "wrong");
  assert.match(q.say[0], /short circuit.*current limit/);
  st().undo();
  useBench.setState({ damaged: ["m.R5"] });
  assert.equal(ask().key, "burnt/m.R5");
  assert.match(ask().say[1], /Likely/);
  useBench.setState({ damaged: [], fuses: ["dmm"], dmmMode: "dca" });
  assert.equal(ask().key, "fuse/dmm");
  useBench.setState({ fuses: [], dmmMode: "ohm" });
  q = ask();
  assert.ok(q.key.startsWith("mode/dmm/"), q.key);
  perform(q.act!);
  st().setPower(false);
  assert.equal(ask().key, "power");
  // without an experiment: the same faults, and nothing about steps
  useBench.setState({ ...initial, lang: "en" }, true);
  st().addWire("tr:ps.p5", "tr:ps.gnd");
  q = ask(solved());
  assert.ok(q.key.startsWith("limit/+5V/"), q.key);
  perform(q.act!);
  assert.equal(st().wires.length, 0);
  assert.equal(ask(solved()).key, "none");
});

test("the scope's settings are told from the circuit's behaviour", () => {
  const { eff, mod } = put("ex2", 1);
  applyStep(mod, eff);
  const ch = (i: 0 | 1, x: object) => st().setScope((s) => ({ ...s, ch: s.ch.map((c, k) => (k === i ? { ...c, ...x } : c)) as typeof s.ch }));
  const base = st().scope;
  const expect = (key: string) => {
    const q = ask(solved());
    assert.ok(q.key.startsWith(`scope/${key}`), `${key}: ${q.key}`);
    perform(q.act!);
    assert.ok(!ask(solved()).key.startsWith(`scope/${key}`), `${key} stays after its remedy`);
    st().setScope(() => base);
  };
  ch(0, { vdiv: 0.5 });
  expect("clip0");
  ch(1, { coupling: "GND" });
  expect("gnd1");
  ch(1, { coupling: "AC" });
  expect("ac1");
  st().setScope((s) => ({ ...s, tdiv: 0.1 }));
  expect("tdiv");
  // a proposal can be left aside
  ch(1, { coupling: "AC" });
  const q = ask(solved());
  assert.equal(ask(solved(), new Set([q.key])).kind, "next");
});

test("hints grow only when asked, start again for something new, and are not begun anew when nothing changed", () => {
  put("ex5", 0);
  useUi.setState({ guide: true });
  /** the guide waits for the solution of the bench as it is now */
  const settle = () => {
    refresh();
    const { built, result, readings } = solved();
    useSim.setState({ built, result, readings });
    refresh();
  };
  settle();
  perform(useGuide.getState().issue!.act!); // the board
  settle();
  const first = useGuide.getState().issue!;
  assert.equal(useGuide.getState().level, 1);
  assert.equal(useUi.getState().mark, null, "nothing is ringed before it is asked for");
  more();
  assert.deepEqual(useUi.getState().mark?.pair, first.pair);
  assert.equal(useUi.getState().mark?.ghost, false);
  settle();
  assert.equal(useGuide.getState().level, 2);
  more();
  assert.equal(useUi.getState().mark?.ghost, true);
  // laid by the student: the next cord is another remark, and the sockets stay shown in this step
  st().addWire(...first.pair!);
  assert.equal(st().wires.at(-1)!.by, undefined);
  settle();
  assert.notEqual(useGuide.getState().issue!.key, first.key);
  assert.equal(useGuide.getState().level, 2);
  // taken out again: the old remark comes back as far as it was told
  st().undo();
  settle();
  assert.equal(useGuide.getState().issue!.key, first.key);
  assert.equal(useGuide.getState().level, 3);
  useUi.setState({ guide: false, mark: null });
});

test("Show me: the student's cords are counted before, kept on request, and what changed is reported", () => {
  const { eff, mod } = put("ex5", 0);
  st().setModule(mod);
  st().addWire("tr:ps.p12", "m:p.v12", "blue");
  st().addWire("tr:ps.p5", "tr:vr3.a");
  assert.deepEqual(ownWork(mod, eff), { wires: 1, parts: 0 });
  const p = snapshotOf(st());
  applyStep(mod, eff, true);
  assert.ok(checkStep(mod, eff).ok);
  let d = difference(p, st());
  assert.deepEqual([d.removed, d.own], [0, 0]);
  assert.ok(st().wires.some((w) => w.a === "tr:ps.p5" && !w.by));
  st().undo();
  assert.equal(st().wires.length, 2, "one undo takes all of it back");
  applyStep(mod, eff);
  d = difference(p, st());
  assert.deepEqual([d.removed, d.own], [1, 1]);
  assert.equal(st().wires.find((w) => w.b === "m:p.v12")!.color, "blue", "a cord already there stays the student's");
  assert.equal(ownWork(mod, eff).wires, 0);
  void SUPPLY;
});
