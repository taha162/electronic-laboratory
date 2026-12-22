/**
 * Every instrument value of every step against the last accepted baseline.
 * A difference is either a regression, or a correction: then explain it in PROGRESS.md and
 * record a new baseline with `npm run baseline`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import accepted from "./baseline/accepted.json";
import { collect, type StepValues } from "./baseline/step-values";

const FIELDS = ["mean", "min", "max", "acRms"] as const;

test("step results equal the accepted baseline", () => {
  const now = collect();
  const old = accepted.steps as unknown as Record<string, StepValues>;
  assert.deepEqual(Object.keys(now), Object.keys(old), "same steps");
  const diffs: string[] = [];
  for (const k in now) {
    if (!now[k].ok) diffs.push(`${k}: no solution`);
    for (const id of new Set([...Object.keys(now[k].probes), ...Object.keys(old[k].probes)])) {
      const a = old[k].probes[id],
        b = now[k].probes[id];
      if (!a || !b) {
        diffs.push(`${k} ${id}: ${a ? "no longer" : "newly"} reads something`);
        continue;
      }
      const scale = Math.max(Math.abs(a.max), Math.abs(a.min), 1e-6);
      for (const f of FIELDS) if (Math.abs(a[f] - b[f]) > 1e-3 * scale) diffs.push(`${k} ${id} ${f}: ${a[f]} → ${b[f]}`);
    }
  }
  assert.deepEqual(diffs, []);
});
