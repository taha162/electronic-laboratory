/** The instructor's overview from the rows of a course; marks added up as the database does it; prepared benches from experiment steps. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { counted, overview, type AssignmentRow, type Board, type SentRow } from "../src/assign/board";
import type { Graded } from "../src/assign/grade";
import { finalOf, pointsOf } from "../src/assign/points";
import { stepBench } from "../src/assign/template";
import { circuitVersion } from "../src/lab/circuitVersion";
import { applyStep } from "../src/lab/experimentActions";
import { effectiveStep, EXPERIMENTS } from "../src/lab/experiments";
import { snapshotOf, useBench } from "../src/store/bench";

const a = (id: string, x: Partial<AssignmentRow> = {}): AssignmentRow => ({ id, title: id, status: "published", version: 1, due_at: null, attempts: null, results: "released", created_at: "2026-12-01T00:00:00Z", points: 10, experiment: null, changed: false, tasks: [{ id: "t1", text: "", kind: "value", points: 6 }, { id: "t2", text: "", kind: "answer", points: 4 }], ...x });
let k = 0;
const s = (assignment: string, user: string, final: number | null, x: Partial<SentRow> = {}): SentRow => ({ id: `s${k++}`, assignment, n: 1, user, attempt: 1, sent_at: "2026-12-10T00:00:00Z", late: false, points: 10, marked: true, breaches: 0, accepted: false, final, released_at: null, session: null, marks: { t1: 6, t2: null }, ...x });
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `u${i}`, name: `S${i}`, student_no: "", grp: "", joined_at: "2026-12-01T00:00:00Z" }));
const board = (x: Partial<Board>): Board => ({ now: "2026-12-20T00:00:00Z", people: [], assignments: [], sent: [], ...x });

test("an empty course has no figures, not zeros made to look like results", () => {
  const o = overview(board({}));
  assert.deepEqual([o.students, o.published, o.assignments, o.people, o.struggles, o.support], [0, 0, [], [], [], []]);
  const one = overview(board({ people: people(2), assignments: [a("A"), a("D", { version: 0, status: "draft" })] }));
  assert.equal(one.published, 1, "a draft is not counted");
  assert.deepEqual([one.assignments[0].mean, one.assignments[0].finished, one.assignments[0].tasks.map((t) => t.mean), one.people[0].mean], [null, 0, [null, null], null]);
  assert.deepEqual([one.support, one.expected], [[], 2], "nobody is behind while no deadline has passed");
});

test("the best finished mark counts; before that, the newest attempt", () => {
  assert.equal(counted([])?.id, undefined);
  assert.equal(counted([s("A", "u0", 4), s("A", "u0", 9, { attempt: 2 }), s("A", "u0", null, { attempt: 3 })])?.attempt, 2);
  assert.equal(counted([s("A", "u0", null), s("A", "u0", null, { attempt: 2 })])?.attempt, 2);
  // versions may be worth different numbers of points
  assert.equal(counted([s("A", "u0", 8), s("A", "u0", 9, { attempt: 2, points: 20 })])?.attempt, 1);
});

test("states, lateness, criteria and those who are missing", () => {
  const o = overview(
    board({
      people: people(4),
      assignments: [a("A", { due_at: "2026-12-15T00:00:00Z" })],
      sent: [
        s("A", "u0", 8, { marks: { t1: 6, t2: 2 }, released_at: "2026-12-16T00:00:00Z" }),
        s("A", "u1", null, { late: true, marks: { t1: 0, t2: null } }),
        s("A", "u2", 4, { marks: { t1: 6, t2: 4 }, breaches: 1, late: true }),
        s("A", "u2", 3, { attempt: 2, late: false }),
        s("A", "gone", 10),
      ],
    }),
  );
  const x = o.assignments[0];
  assert.deepEqual([x.handed, x.late, x.judge, x.ready, x.shown, x.finished], [3, 1, 1, 1, 1, 2]);
  assert.deepEqual(x.missing.map((p) => p.id), ["u3"]);
  assert.equal(+x.mean!.toFixed(3), 0.6);
  // u1 has 0 of 6; the marks of u2 do not count while the breach is not accepted
  assert.deepEqual(x.tasks.map((t) => [+t.mean!.toFixed(3), t.n]), [[0.333, 3], [0.25, 2]]);
  assert.deepEqual(o.support.map((p) => [p.p.id, p.missed, p.low.map((l) => l.share)]), [["u2", [], [0.4]], ["u3", ["A"], []]]);
  assert.equal(o.people[3].cells.A.state, "missed");
});

test("an experiment is listed only when enough students have marks and enough of them are weak", () => {
  const sent = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => s("A", `u${i}`, f(i)));
  const of = (n: number, f: (i: number) => number) => overview(board({ people: people(9), assignments: [a("A", { experiment: "ex2" })], sent: sent(n, f) })).struggles;
  assert.deepEqual(of(2, () => 1), []);
  assert.deepEqual(of(6, (i) => (i ? 9 : 1)), []);
  assert.deepEqual(of(6, (i) => (i > 2 ? 9 : 1)).map((x) => [x.experiment, x.n, x.low, +x.mean.toFixed(2)]), [["ex2", 6, 3, 0.5]]);
});

test("marks by rules and by a person come together", () => {
  const tasks = a("A").tasks as never as Parameters<typeof finalOf>[0];
  const auto = (breach = false): Graded => ({ solver: "x", circuit: "", breaches: breach ? [{ k: "board" }] : [], marks: [{ id: "t1", points: 6, max: 6, why: { k: "safe" } }, { id: "t2", points: null, max: 4, why: { k: "person" } }] });
  assert.equal(finalOf(tasks, { auto: auto() }), null);
  assert.equal(finalOf(tasks, { auto: auto(), manual: { t2: 2.5 } }), 8.5);
  assert.equal(finalOf(tasks, { auto: auto(true), manual: { t2: 2 } }), 2);
  assert.equal(finalOf(tasks, { auto: auto(true), manual: { t2: 2 }, accepted: true }), 8);
  assert.equal(finalOf(tasks, { auto: null, manual: { t1: 1, t2: 2 } }), 3);
  assert.equal(pointsOf(tasks[0], { auto: null }), null);
});

test("a prepared bench is the one the step's own reference gives", () => {
  const initial = useBench.getState();
  for (const e of EXPERIMENTS)
    e.steps.forEach((_, i) => {
      useBench.setState({ ...initial }, true);
      const st = effectiveStep(e, i);
      applyStep(st.module ?? e.module, st);
      assert.equal(circuitVersion(stepBench(e.id, i)), circuitVersion(snapshotOf(useBench.getState())), `${e.id} step ${i + 1}`);
    });
});
