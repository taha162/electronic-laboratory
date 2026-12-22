/** What a student can do wrong with every step: a missing cord, a short, knobs at their ends, power off. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { TRAINER_JACKS } from "../../src/lab/trainer";
import { getModule } from "../../src/lab/modules";
import type { LeadId } from "../../src/lab/types";
import type { Snapshot } from "../../src/store/bench";
import { allSteps, simulate, stats, stepBench } from "./bench";

const failures: string[] = [];

/** a run either gives finite numbers that obey Kirchhoff, or says it has none */
function sound(what: string, snap: Snapshot, tdiv: number) {
  const { r, b } = simulate(snap, tdiv);
  if (!r.ok) {
    assert.ok(r.code, `${what}: a failure has a reason`);
    assert.equal(Object.keys(r.data).length, 0, `${what}: a failure has no readings`);
    failures.push(`${what}: ${r.message}`);
    return { r, b };
  }
  assert.ok(r.stats.kcl!.ratio <= 1, `${what}: Kirchhoff`);
  for (const id in r.data) for (const x of r.data[id]) if (!Number.isFinite(x)) assert.fail(`${what}: ${id} not finite`);
  for (const id of b.open) for (const x of r.data[id] ?? []) if (x !== 0) assert.fail(`${what}: ${id} has an open lead and still reads ${x}`);
  // 36 V is the most this trainer can put between two points; energy storage can at most triple it
  for (const x of r.nodeStats) assert.ok(Math.abs(x) < 110, `${what}: impossible voltage ${x}`);
  return { r, b };
}

export function checkFaults(experiments: string[]) {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (const { ex, i, title } of allSteps().filter((s) => experiments.includes(s.ex)))
    test(`${ex}.${i} ${title}`, () => {
      const { snap, tdiv } = stepBench(ex, i);
      const first = simulate(snap, tdiv).r;
      for (const w of snap.wires) sound(`${ex}.${i} without ${w.a}–${w.b}`, { ...snap, wires: snap.wires.filter((x) => x !== w) }, tdiv);
      for (const [l, at] of Object.entries(snap.leads)) if (at) sound(`${ex}.${i} without ${l}`, { ...snap, leads: { ...snap.leads, [l as LeadId]: null } }, tdiv);
      const jacks = [...TRAINER_JACKS.map((j) => `tr:${j.id}`), ...getModule(snap.moduleId).jacks.filter((j) => !j.hidden).map((j) => `m:${j.id}`)];
      const pick = () => jacks[Math.floor(rnd() * jacks.length)];
      const used = snap.wires.flatMap((w) => [w.a, w.b]);
      for (let k = 0; k < 4; k++) {
        const a = used.length ? used[Math.floor(rnd() * used.length)] : pick(),
          b = k % 2 ? pick() : ["tr:ps.p12", "tr:ps.m12", "tr:ps.gnd"][Math.floor(rnd() * 3)];
        sound(`${ex}.${i} plus ${a}–${b}`, { ...snap, wires: [...snap.wires, { id: "x", a, b, color: "red", kind: "wire" }] }, tdiv);
      }
      for (const e of [0, 1]) sound(`${ex}.${i} pots at ${e}`, { ...snap, knobs: { ...snap.knobs, vr1: e, vr2: e, vr3: e, vr4: e, "adj.v": e, "fg.amp": e } }, tdiv);
      const off = sound(`${ex}.${i} power off`, { ...snap, power: false }, tdiv);
      for (const id of ["dvm.v", "dvm.a", "m1", "m2", "m3", "m4", "ch1", "ch2"]) {
        const m = stats(off.r, id);
        if (m && snap.dmmMode !== "ohm" && snap.dmmMode !== "diode") assert.ok(Math.abs(m.max) < 1e-6 && Math.abs(m.min) < 1e-6, `${id} reads ${m.max} with the trainer off`);
      }
      // nothing of the faults above is left behind
      const again = simulate(snap, tdiv).r;
      for (const id in first.data) assert.deepEqual(again.data[id], first.data[id], `${id} unchanged after the faults`);
    });
  test(`${experiments.join(", ")}: nearly every fault still has a solution`, () => {
    if (failures.length) console.log("   no solution (reported to the student):\n   " + failures.join("\n   "));
    assert.ok(failures.length <= 2, `${failures.length} faults without a solution`);
  });
}
