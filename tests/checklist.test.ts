/** The checklist of a step: made from the step's data, ticked by the bench. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { useBench } from "@/store/bench";
import { checklist, startsReached } from "@/lab/checklist";
import { applyStep, checkStep } from "@/lab/experimentActions";
import { effectiveStep, EXPERIMENTS } from "@/lab/experiments";

const st = () => useBench.getState();
beforeEach(() => {
  st().resetBench();
  st().setLang("en");
});
const list = (e: (typeof EXPERIMENTS)[number], i: number, reached?: Set<string>) => checklist(e, i, effectiveStep(e, i), st(), 0, reached);

test("every connection, lead, part and meter setting of the 58 steps is a line, open on an empty bench and ticked after Show me", () => {
  let steps = 0;
  for (const e of EXPERIMENTS)
    for (let i = 0; i < e.steps.length; i++, steps++) {
      const f = effectiveStep(e, i);
      st().resetBench();
      st().setModule(f.module === "kl23001" ? "kl23002" : "kl23001");
      const before = list(e, i);
      const n = (k: string) => before.filter((t) => t.kind === k).length;
      assert.equal(n("wire"), f.wires?.length ?? 0, `${e.id}/${i}`);
      assert.equal(n("lead"), Object.values(f.leads ?? {}).filter(Boolean).length, `${e.id}/${i}`);
      assert.equal(n("part"), f.parts?.length ?? 0, `${e.id}/${i}`);
      assert.ok(before.filter((t) => ["board", "wire", "lead", "part"].includes(t.kind)).every((t) => !t.done), `${e.id}/${i}: nothing is ticked on another board`);
      assert.equal(new Set(before.map((t) => t.id)).size, before.length, `${e.id}/${i}: each line has its own key`);
      applyStep(f.module ?? e.module, f);
      const left = list(e, i).filter((t) => !t.done);
      assert.deepEqual(left, [], `${e.id}/${i}`);
      assert.ok(checkStep(f.module ?? e.module, f).ok, `${e.id}/${i}`);
    }
  assert.equal(steps, 58);
});

test("a line ticks itself when its two points are joined, whichever way", () => {
  const e = EXPERIMENTS[0],
    f = effectiveStep(e, 2);
  st().setModule(e.module);
  const [a, b] = f.wires![0];
  const line = () => list(e, 2).find((t) => t.id === `wire/${a}/${b}`)!;
  assert.equal(line().done, false);
  assert.deepEqual(line().at, [`[data-jack="${a}"]`, `[data-jack="${b}"]`]);
  st().addWire(b, a);
  assert.equal(line().done, true);
  st().undo();
  assert.equal(line().done, false);
});

test("a cord that joins what the step keeps apart is a line of its own until it is out", () => {
  const e = EXPERIMENTS[0],
    f = effectiveStep(e, 2);
  applyStep(e.module, f);
  st().addWire("tr:ps.p12", "tr:ps.gnd");
  const fix = list(e, 2).filter((t) => t.kind === "fix");
  assert.equal(fix.length, 1);
  assert.match(fix[0].text, /^Take out: /);
  st().undo();
  assert.equal(list(e, 2).filter((t) => t.kind === "fix").length, 0);
});

test("a starting position stays ticked when the control is turned on for the measurement", () => {
  const e = EXPERIMENTS[0],
    f = effectiveStep(e, 2);
  applyStep(e.module, f);
  const reached = new Set(startsReached(f, st().knobs));
  assert.ok(reached.has("vr2"));
  st().setKnob("vr2", 0.95);
  const vr = (r?: Set<string>) => list(e, 2, r).find((t) => t.id === "knob/vr2")!;
  assert.equal(vr().done, false);
  assert.equal(vr(reached).done, true);
  // a control that the step does not wire is not asked for
  assert.ok(!list(e, 2).some((t) => /^knob\/(fg|adj)/.test(t.id)));
});
