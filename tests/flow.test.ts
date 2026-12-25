/** The page "where does the current go": its choice of source, part and load, and its numbers, for every circuit of the sheets. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { allSteps, analyse, emptyBench, stepBench } from "./lib/bench";
import { flowSummary, peakOf } from "../src/lab/flowSummary";

for (const { ex, i, title } of allSteps())
  test(`${ex}.${i + 1} ${title}: the summary agrees with the analysis`, () => {
    const { snap, tdiv } = stepBench(ex, i);
    const { an } = analyse(snap, tdiv);
    const s = flowSummary(an);
    // only a blocked test (the diode meter in reverse) has no current to follow
    if (!s) return assert.ok(![...an.parts.values()].some((p) => p.state === "active" && ["FG", "AC", "DC", "OHM"].includes(p.kind)), "a source gives current, yet there is no summary");
    assert.equal(s.source.part.state, "active");
    assert.ok(["FG", "AC", "DC", "OHM"].includes(s.source.part.kind));
    assert.ok(Math.abs(s.source.p + an.power(s.source.part)!) < 1e-15);
    if (s.load) {
      assert.ok(Math.abs(s.load.p - an.power(s.load.part)!) < 1e-15);
      // nothing resistive on the bench takes more
      for (const p of an.parts.values()) if (p.state === "active" && p.kind === "R") assert.ok(an.power(p)! <= s.load.p + 1e-15, p.id);
      // a resistor: its power is the RMS voltage times the RMS current
      if (s.load.part.kind === "R") assert.ok(Math.abs(s.load.p - s.load.v.rms * s.load.i.rms) <= 0.01 * s.load.p + 1e-12, `${s.load.p} against ${s.load.v.rms * s.load.i.rms}`);
    }
    if (s.through) assert.ok(Math.abs(s.through.p - an.power(s.through.part)!) < 1e-15);
  });

test("the half-wave rectifier: winding, CR5 and R7, with the peak one diode below the winding's", () => {
  const { snap, tdiv } = stepBench("ex3", 0);
  const s = flowSummary(analyse(snap, tdiv).an)!;
  assert.equal(s.source.part.kind, "AC");
  assert.equal(s.through!.part.label, "CR5b"); // the diode of the bridge CR5 between TP1 and TP3
  assert.equal(s.load!.part.label, "R7");
  const drop = Math.abs(peakOf(s.source.v)) - Math.abs(peakOf(s.load!.v));
  assert.ok(drop > 0.5 && drop < 0.9, `${drop} V`);
});
test("an empty bench has no summary", () => {
  assert.equal(flowSummary(analyse(emptyBench()).an), null);
});
