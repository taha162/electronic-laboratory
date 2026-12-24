/** Phase 4 content and rules: what the student reads, how values are judged, what counts as done, what is exported. */
import "./lib/storage";
import test from "node:test";
import assert from "node:assert/strict";
import { chartCsv, chartsOf, csv, csvCell, measuredOnly, runs, theoryBeside } from "../src/lab/charts";
import { circuitsOf } from "../src/lab/circuits";
import { circuitProgress, colName, derivedOf, done, guesses, openItems, questionsOf, started, tableOf } from "../src/lab/evaluate";
import { EXPERIMENTS, EXPERIMENT_BY_ID } from "../src/lab/experiments";
import { closePrediction, predict } from "../src/lab/record";
import { buildReport, resultsCsv } from "../src/lab/report";
import { partsOf, pid, predictionsOf, required, STUDY } from "../src/lab/study";
import { compareCell, ctxOf, expected, isWord, judge, plainEq, REASONS, said, unitOf, withUnit, type Ref } from "../src/lab/theory";
import { EMPTY_WORK, type Work } from "../src/lab/work";
import { useBench } from "../src/store/bench";

const NONE = ctxOf(undefined);
const st = () => useBench.getState();
const arabic = /[\u0600-\u06FF]/;
/** every {en, ar} pair inside a value */
function pairs(x: unknown, at: string, out: [string, { en: string; ar: string }][] = []) {
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    if (typeof o.en === "string" && typeof o.ar === "string") out.push([at, o as { en: string; ar: string }]);
    else for (const [k, v] of Object.entries(o)) pairs(v, `${at}.${k}`, out);
  }
  return out;
}

test("every experiment explains its purpose, theory, equations, observations and safety in both languages", () => {
  for (const e of EXPERIMENTS) {
    const s = STUDY[e.id];
    assert.ok(s, e.id);
    assert.ok(s.theory.length && s.eqs.length && s.observe.length && s.safety.length && s.guided.length, e.id);
    for (const [at, p] of pairs(s, e.id)) {
      assert.ok(p.en.trim() && p.ar.trim(), at);
      assert.ok(arabic.test(p.ar), `${at}: ${p.ar}`);
      assert.ok(!arabic.test(p.en), `${at}: ${p.en}`);
    }
    for (const q of s.eqs) assert.ok(!/[_^{}]/.test(plainEq(q.f)) || /\^\(/.test(plainEq(q.f)), q.f);
  }
  for (const [k, r] of Object.entries(REASONS)) assert.ok(r.en && arabic.test(r.ar), k);
});

test("every circuit asks for a prediction that has an answer, and never shows it in the question", () => {
  for (const e of EXPERIMENTS)
    for (const c of circuitsOf(e)) {
      const list = predictionsOf(e, c.id);
      assert.ok(list.length, `${e.id}/${c.id}`);
      assert.equal(new Set(list.map((p) => p.id)).size, list.length);
      for (const g of guesses(e, c.id, undefined, NONE)) {
        assert.ok(g.answer.en && g.answer.en !== "—" && !/NaN/.test(g.answer.en), `${e.id}/${c.id}.${g.id}: ${g.answer.en}`);
        assert.equal(g.right, null);
      }
    }
});

test("every value the procedure asks for belongs to one circuit's table, with a unit and a named column", () => {
  for (const e of EXPERIMENTS) {
    const seen = new Set<string>();
    for (const c of circuitsOf(e))
      for (const p of partsOf(e, c.id)) {
        const t = tableOf(e, p.table);
        for (const r of p.rows) {
          assert.ok(r < t.rows.length, `${e.id} ${p.table}`);
          t.cols.forEach((_, k) => {
            if (required(t.id, r, k, c.id)) seen.add(`${t.id} ${r}`);
            for (const ar of [false, true]) assert.ok(withUnit(t.id, k, colName(t, k, ar)).trim());
          });
        }
      }
    for (const t of e.tables) assert.ok(t.rows.some((_, r) => seen.has(`${t.id} ${r}`)), `${e.id} ${t.id} is asked for`);
  }
  assert.equal(withUnit("t71", 0, colName(tableOf(EXPERIMENT_BY_ID.ex7, "t71"), 0, false)), "VDS = 0.5 V", "a swept voltage is not labelled with the unit of the cells under it");
});

test("theory exists before any measurement only as finite numbers, ranges or OL", () => {
  for (const e of EXPERIMENTS)
    for (const t of e.tables)
      t.rows.forEach((_, r) =>
        t.cols.forEach((_, c) => {
          const ref = expected(t.id, r, c, NONE, t.rows, t.cols);
          if (!ref) return;
          const at = `${t.id} ${r},${c}`;
          assert.ok(ref.ol || ref.range || Number.isFinite(ref.v), at);
          if (ref.range) assert.ok(ref.range[0] < ref.range[1], at);
          assert.ok(ref.tol >= 0 && ref.eq && (ref.ol === true || ref.why.length), at);
          assert.equal(ref.unit, unitOf(t.id, c), at);
        }),
      );
});

test("judging: zero, missing, non-finite and vague values are never given a misleading percentage", () => {
  const ref = (o: Partial<Ref>): Ref => ({ v: 1, tol: 0.05, unit: "V", eq: "V", used: "", basis: "board", why: ["parts"], ...o });
  assert.deepEqual(judge("0.02", ref({ v: 0 })), { kind: "within", diff: 0.02, pct: null });
  assert.equal(judge("0.5", ref({ v: 0 }))!.pct, null);
  assert.equal(judge("0.5", ref({ v: 0 }))!.kind, "differs");
  for (const s of ["", "  ", "abc", "—", "Infinity", "NaN"]) assert.equal(judge(s, ref({})), null, JSON.stringify(s));
  assert.equal(judge("OL", ref({ ol: true, v: undefined }))!.kind, "within");
  assert.equal(judge("OL", ref({}))!.kind, "differs");
  assert.equal(judge("-1.02", ref({}))!.kind, "differs", "the sign counts");
  assert.equal(judge("-1.02", ref({ abs: true }))!.kind, "within", "unless only sizes are compared");
  const v = judge("1.1", ref({}))!;
  assert.equal(v.kind, "within", "one decimal place hides up to 0.05");
  assert.equal(judge("1.10", ref({}))!.kind, "differs");
  assert.ok(Math.abs(judge("1.10", ref({}))!.pct! - 10) < 1e-9);
  assert.equal(judge("0.9", ref({}), 0.7)!.kind, "unresolved", "an instrument with an error of 0.7 V cannot decide about 1 V");
});

test("dividing by a measured zero gives no number and no crash", () => {
  for (const e of EXPERIMENTS) {
    const zero = Object.fromEntries(e.tables.map((t) => [t.id, t.rows.map(() => t.cols.map(() => "0"))]));
    const x = ctxOf(zero);
    for (const d of derivedOf(e, x)) assert.ok(d.value === null || Number.isFinite(d.value), `${e.id}.${d.id}: ${d.value}`);
    for (const t of e.tables)
      t.rows.forEach((_, r) =>
        t.cols.forEach((_, c) => {
          const v = compareCell(t.id, r, c, x, t.rows, t.cols)?.verdict;
          assert.ok(!v || ((v.pct === null || Number.isFinite(v.pct)) && (v.diff === null || Number.isFinite(v.diff))), `${t.id} ${r},${c}`);
        }),
      );
    for (const c of chartsOf(e, x)) for (const s of c.series) for (const p of s.pts) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), c.id);
    assert.ok(!/NaN|Infinity|undefined/.test(resultsCsv(buildReport(e, { results: zero, modes: undefined, sources: undefined, work: undefined }), false)));
  }
});

test("a prediction is kept apart from the results, and one made after a result is marked late", () => {
  useBench.setState({ results: {}, resultSources: {}, resultModes: {}, work: {} });
  const e = EXPERIMENT_BY_ID.ex1;
  predict("ex1", "test", "vf", "0.6");
  assert.deepEqual(st().results, {}, "no cell is filled by a prediction");
  let w = st().work.ex1;
  assert.equal(w.predictions[pid("test", "vf")].late, undefined);
  assert.equal(guesses(e, "test", w, NONE).find((g) => g.id === "vf")!.right, true);
  closePrediction("ex1", "test");
  assert.equal(st().work.ex1.closed.test, "kept");
  closePrediction("ex1", "rev");
  assert.equal(st().work.ex1.closed.rev, "skipped");
  // a value first, the prediction afterwards
  st().setCell("ex1", "t14", 7, 2, "10.0");
  predict("ex1", "zener", "vz", "10");
  w = st().work.ex1;
  assert.equal(w.predictions[pid("zener", "vz")].late, true);
  // emptying a prediction removes it
  predict("ex1", "zener", "vz", " ");
  assert.equal(st().work.ex1.predictions[pid("zener", "vz")], undefined);
});

test("opening, predicting or writing alone does not begin an experiment; every open item is listed", () => {
  for (const e of EXPERIMENTS) {
    const only: Work = { ...EMPTY_WORK, stage: "report", answers: { g0: "text" }, closed: Object.fromEntries(circuitsOf(e).map((c) => [c.id, "kept" as const])) };
    const x = ctxOf(undefined, undefined, only);
    assert.equal(started(e, x), false, e.id);
    const items = openItems(e, x);
    assert.equal(items.filter((o) => o.circuit).length, circuitsOf(e).length, e.id);
    assert.equal(items.filter((o) => o.stage === "analyze").length, 3);
    // everything filled in: nothing is left open
    const full = Object.fromEntries(e.tables.map((t) => [t.id, t.rows.map(() => t.cols.map(() => "1"))]));
    const wave = { at: 1, mode: "teach" as const, dt: 1e-5, t0: 0, ch: [[0, 1], null] as [number[], null], tdiv: 1e-3, vdiv: [1, 1] as [number, number], coupling: ["DC", "DC"] as [string, string], meas: [null, null] as [null, null] };
    const all: Work = { ...only, answers: Object.fromEntries(questionsOf(e).map((q) => [q.key, "x"])), discussion: "x", conclusion: "x", waves: Object.fromEntries(e.steps.map((_, i) => [String(i), wave])) };
    const y = ctxOf(full, undefined, all);
    assert.deepEqual(openItems(e, y), [], e.id);
    assert.ok(circuitsOf(e).every((c) => done(circuitProgress(e, c.id, y))));
  }
});

test("the report never fills in what the student did not do", () => {
  for (const e of EXPERIMENTS) {
    const r = buildReport(e, { results: undefined, modes: undefined, sources: undefined, work: undefined });
    assert.equal(r.started, false);
    assert.equal(r.finishedAt ?? null, null);
    assert.ok(!r.discussion && !r.conclusion && r.questions.every((q) => !q.answer));
    assert.ok(r.circuits.every((c) => !c.done && !c.rows.length && !c.derived.length && !c.charts.length && !c.setups.length && c.guesses.every((g) => !g.given)));
    assert.equal(r.shared.length, 0);
    assert.ok(r.open.length > circuitsOf(e).length);
  }
});

test("charts join only neighbouring readings and keep theory apart", () => {
  const s = { id: "m", name: { en: "", ar: "" }, kind: "measured" as const, slot: 0, join: true, pts: [0, 1, 3, 4, 7].map((row) => ({ x: row, y: row, row })) };
  assert.deepEqual(runs(s).map((r) => r.map((p) => p.row)), [[0, 1], [3, 4], [7]]);
  const e = EXPERIMENT_BY_ID.ex2;
  const x = ctxOf({ t2: [["10", "4.4", "0"]] });
  const c = chartsOf(e, x)[0];
  assert.deepEqual(theoryBeside(c).series.filter((q) => q.kind === "theory").flatMap((q) => q.pts.map((p) => p.x)), [0, 0], "no theory for circuits that were not measured");
  assert.ok(measuredOnly(c).series.every((q) => q.kind === "measured"));
  // −4.4 V stays negative
  const n = chartsOf(e, ctxOf({ t2: [["10", "0.2", "-4.4"]] }))[0];
  assert.ok(n.series.some((q) => q.kind === "measured" && q.pts.some((p) => p.y === -4.4)));
});

test("CSV keeps symbols and cannot run as a formula in a spreadsheet", () => {
  assert.equal(csvCell('a "b", c'), '"a ""b"", c"');
  assert.equal(csvCell("line\nbreak"), '"line\nbreak"');
  for (const s of ["=1+1", "@x", "+cmd", "\tx"]) assert.ok(!/^"?[=@+\t]/.test(csvCell(s)), s);
  assert.equal(csvCell("-0.71"), "-0.71", "a negative number stays a number");
  assert.equal(csvCell(-0.71), "-0.71");
  assert.ok(csv([["µ", "β"]]).startsWith("\ufeff"), "Excel reads it as UTF-8");
  const e = EXPERIMENT_BY_ID.ex1;
  const r = buildReport(e, { results: { t11: [["0.6", "OL", "=HYPERLINK(\"x\")", ""]] }, modes: { t11: [["r"]] }, sources: { t11: [["i0.004", "h"]] }, work: undefined });
  const text = resultsCsv(r, false);
  assert.ok(text.includes("0.6") && text.includes("Real Lab") && !/(^|,)"?=/m.test(text), text.slice(0, 600));
  assert.ok(arabic.test(resultsCsv(r, true)));
  for (const c of chartsOf(e, ctxOf({ t12: [["0.1", "0.001"], ["0.2", "0.002"]] }))) assert.ok(chartCsv(c, true).split("\r\n").length >= 2);
});

test("cells that hold words are not compared", () => {
  for (const e of EXPERIMENTS) for (const t of e.tables) t.cols.forEach((_, c) => isWord(t.id, c) && t.rows.forEach((_, r) => assert.equal(expected(t.id, r, c, NONE, t.rows, t.cols), null)));
});

test("equations and the values put into them have no English words in Arabic", () => {
  const known = /^(arctan|tanh|rms|mean|sat|off|meter|max|min|out|coil)$/;
  for (const e of EXPERIMENTS) {
    const half = Object.fromEntries(e.tables.map((t) => [t.id, t.rows.map((_, r) => t.cols.map((_, c) => String(0.5 + r * 0.3 + c * 0.1)))]));
    for (const x of [NONE, ctxOf(half)]) {
      const all: (string | undefined)[] = [];
      for (const t of e.tables) t.rows.forEach((_, r) => t.cols.forEach((_, c) => ((q) => all.push(q?.eq, q?.used))(expected(t.id, r, c, x, t.rows, t.cols))));
      for (const d of derivedOf(e, x)) all.push(d.eq, d.used, d.ref?.eq, d.ref?.used);
      for (const s of all) if (s) for (const w of said(s, true).match(/[A-Za-z]{3,}/g) ?? []) assert.ok(!/^[a-z]{3,}$/.test(w) || known.test(w), `${e.id}: ${s}`);
    }
  }
});
