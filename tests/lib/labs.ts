/** All the results of an experiment, taken by the careful student of student.ts, checked end to end. */
import test from "node:test";
import assert from "node:assert/strict";
import { LABS } from "./student";
import { useBench } from "../../src/store/bench";
import { EXPERIMENT_BY_ID } from "../../src/lab/experiments";
import { chartsOf, chartCsv, hasData, runs } from "../../src/lab/charts";
import { circuitProgress, done, derivedOf } from "../../src/lab/evaluate";
import { buildReport, resultsCsv, settingsOf } from "../../src/lab/report";
import { partsOf, required } from "../../src/lab/study";
import { circuitsOf } from "../../src/lab/circuits";
import { parseNum } from "../../src/lab/results";
import type { LabMode } from "../../src/lab/realism";

const DIFF_OK: Record<string, string[]> = {};
/** cells the robot leaves for the eye or for a question */
const BY_EYE = new Set(["t11.2", "t11.3", "t14.3", "t14f.2", "t15.2", "t16.2", "t40.3", "t2.3"]);

export function checkLab(ex: string, mode: LabMode) {
  test(`${ex}, ${mode === "real" ? "Real Lab" : "Teaching"}: theory, calculations, charts and report agree with the bench`, () => {
    useBench.setState({ lang: "en" });
    LABS[ex](mode);
    const exp = EXPERIMENT_BY_ID[ex];
    const s = useBench.getState();
    const rep = buildReport(exp, { results: s.results[ex], modes: s.resultModes[ex], sources: s.resultSources[ex], work: s.work[ex] });
    // no reading of a correctly built circuit is called wrong
    const bad = rep.circuits.flatMap((c) => c.rows.filter((r) => r.verdict?.kind === "differs").map((r) => `${r.table.id} ${r.table.rows[r.r]} ${r.table.cols[r.c]}: ${r.raw} against ${r.ref.v ?? r.ref.range}`));
    assert.deepEqual(bad, DIFF_OK[ex] ?? []);
    assert.deepEqual(rep.circuits.flatMap((c) => c.derived.filter((d) => d.verdict?.kind === "differs").map((d) => d.id)), []);
    assert.ok(rep.circuits.some((c) => c.rows.length > 0));
    // in Teaching mode the instruments settle nearly everything
    if (mode === "teach") {
      const open = rep.circuits.flatMap((c) => c.rows.filter((r) => r.verdict?.kind === "unresolved").map((r) => `${r.table.id} ${r.r}`));
      assert.ok(open.length <= 1, open.join());
    }
    // charts: every measured point is a number of the table, nothing is invented, gaps stay gaps
    for (const c of chartsOf(exp, rep.x)) {
      for (const q of c.series) for (const p of q.pts) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${c.id} ${q.id}`);
      for (const q of c.series.filter((y) => y.kind === "measured" && y.pts[0]?.row !== undefined))
        for (const run of runs(q)) for (let k = 1; k < run.length; k++) assert.equal(run[k].row, run[k - 1].row! + 1, `${c.id} joins a gap`);
      if (hasData(c)) assert.equal(chartCsv(c, false).trim().split("\r\n").length, 2 + c.series.reduce((n, y) => n + y.pts.length, 0));
    }
    // what is filled counts, what is missing is listed
    for (const c of circuitsOf(exp)) {
      const p = circuitProgress(exp, c.id, rep.x);
      const missing = partsOf(exp, c.id).flatMap((q) =>
        q.rows.flatMap((r) => exp.tables.find((t) => t.id === q.table)!.cols.flatMap((_, k) => (required(q.table, r, k, c.id) && !rep.x.raw(q.table, r, k) && !BY_EYE.has(`${q.table}.${k}`) ? [`${q.table} ${r} ${k}`] : []))),
      );
      assert.equal(p.need - p.have >= missing.length, true);
      if (!done(p)) assert.ok(rep.open.some((o) => o.circuit === c.id), `${c.id} is not listed as open`);
      if (process.env.SHOW) console.log(ex, c.id, `${p.have}/${p.need}`, p.waveOnly ? `wave ${p.wave}` : "", missing.join("; "));
    }
    // the CSV holds each value exactly as it stands in the table
    const text = resultsCsv(rep, false);
    const filled = exp.tables.flatMap((t) => t.rows.flatMap((_, r) => t.cols.map((_, k) => rep.x.raw(t.id, r, k)).filter((v) => v.trim())));
    assert.equal(text.trim().split("\r\n").length, 2 + filled.length + rep.circuits.reduce((n, c) => n + c.derived.length, 0));
    for (const v of filled) assert.ok(text.includes(v), v);
    // the report keeps the circuit as it was wired
    for (const c of rep.circuits) for (const q of c.setups) assert.ok(settingsOf(q.setup.snap).length >= 3 && q.setup.snap.wires.length > 0);
    assert.ok(rep.open.some((o) => o.stage === "analyze"), "unwritten answers are listed");
    assert.equal(mode === "real" ? rep.taken.teach : rep.taken.real, 0);
    void parseNum;
    void derivedOf;
  });
}
