/**
 * A full course: sixty students who hand in at the same moment, on this machine's copy of the server.
 * The times say something about the database and the marking, not about a hosted service or its limits.
 */
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { overview, type Board } from "../../src/assign/board";
import type { Graded } from "../../src/assign/grade";
import { finalOf } from "../../src/assign/points";
import { EMPTY_KEY, EMPTY_SPEC, type Task } from "../../src/assign/spec";
import { SAVE_VERSION, type Snapshot } from "../../src/store/saved";
import { emptyBench } from "../lib/bench";
import { API, KEY, graderKey, person, sql, uuid, type Person } from "./lib";

const N = 60;
let prof: Person, class60: Person[], course: string;
let POST: (r: Request) => Promise<Response>;
const divider: Snapshot = {
  ...emptyBench("breadboard"),
  dmm2Mode: "off",
  customParts: [["R1", "tp1", "a5", 1000], ["R2", "b5", "tn1", 2000]].map(([id, a, b, v]) => ({ id, kind: "R", value: v, pins: [`m:bb.${a}`, `m:bb.${b}`], gpins: [`m:bb.${a}`, `m:bb.${b}`] })) as Snapshot["customParts"],
  wires: [{ id: "w1", a: "tr:ps.p12", b: "m:bb.tp", color: "red", kind: "wire" }, { id: "w2", a: "tr:ps.gnd", b: "m:bb.tn", color: "black", kind: "wire" }],
  leads: { ...emptyBench().leads, "dmm.v": "m:bb.c5", "dmm.com": "m:bb.tn3" },
};
const m = { where: { by: "inst", inst: "dmm" }, unit: "V", q: "mean" } as const;
const TASKS: Task[] = [
  { id: "v", kind: "value", text: "8 V", points: 4, m, min: 7.6, max: 8.4 },
  { id: "r", kind: "reading", text: "Measure it", points: 4, m, tol: 0.05 },
];

before(async () => {
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: API, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY, LAB_GRADER_KEY: graderKey() });
  ({ POST } = await import("../../src/app/api/grade/route"));
  prof = await person("Prof", "instructor");
  course = uuid();
  await prof.rpc("create_course", { p_id: course, p_title: "Sixty" });
  const code = sql(`select code from course_codes where course_id = '${course}'`);
  class60 = [];
  for (let k = 0; k < N; k += 10)
    class60.push(...(await Promise.all(Array.from({ length: 10 }, async (_, i) => {
      const p = await person(`Student ${String.fromCharCode(97 + ((k + i) % 26))}`);
      assert.equal((await p.rpc("join_course", { p_code: code })).body.ok, true);
      return p;
    }))));
});

test("sixty hand in at once: every one is taken once, marked, and counted", async (t) => {
  const id = uuid();
  const d = await prof.rpc("put_draft", { p_id: id, p_course: course, p_spec: { ...EMPTY_SPEC, title: "At once", tasks: TASKS }, p_key: EMPTY_KEY, p_base: 0 });
  assert.equal((await prof.rpc("publish_assignment", { p_id: id, p_base: d.body.revision, p_due: new Date(Date.now() + 6e5).toISOString(), p_attempts: 1, p_results: "released" })).body.ok, true);
  const took: number[] = [];
  await Promise.all(
    class60.map(async (p, k) => {
      const from = performance.now();
      const text = k % 3 ? "7.9" : "5";
      const send = { p_id: uuid(), p_assignment: id, p_n: 1, p_data: { format: SAVE_VERSION, save: { v: SAVE_VERSION, name: "", snapshot: divider, results: {}, work: {} }, answers: {}, readings: { r: { text, snap: divider } }, used: [] } };
      // the answer to the first is lost on the way and the page sends again: still one attempt
      const [a, b] = await Promise.all([p.rpc("submit_work", send), p.rpc("submit_work", send)]);
      assert.ok(a.body?.ok && b.body?.ok, JSON.stringify([a, b]));
      assert.equal(a.body.attempt, 1);
      const r = await POST(new Request("http://localhost/api/grade", { method: "POST", headers: { Authorization: `Bearer ${p.token}` }, body: JSON.stringify({ submission: send.p_id }) }));
      assert.equal(r.status, 200, await r.text());
      took.push(performance.now() - from);
    }),
  );
  took.sort((a, b) => a - b);
  const from = performance.now();
  const b = (await prof.rpc("course_board", { p_course: course })).body as Board;
  const read = performance.now() - from;
  const o = overview(b);
  assert.deepEqual([o.students, o.handed, o.judge, o.ready, b.sent.length], [N, N, 0, N, N]);
  assert.equal(o.assignments[0].mean, (40 * 8 + 20 * 4) / (N * 8));
  t.diagnostic(`handed in and marked: median ${took[N / 2].toFixed(0)} ms, last ${took[N - 1].toFixed(0)} ms; the instructor's page: ${read.toFixed(0)} ms, ${(JSON.stringify(b).length / 1000).toFixed(0)} kB`);
  assert.ok(took[N - 1] < 30_000);
});

test("the page and the database add the marks up the same way", () => {
  const spec = [...TASKS, { id: "a", kind: "answer", text: "Why?", points: 3 }, { id: "j", kind: "review", text: "Look", points: 1.5 }] as Task[];
  const auto = (breaches: number, r: number | null): Graded => ({ solver: "x", marks: [{ id: "v", points: 4 }, { id: "r", points: r }, { id: "a", points: null }, { id: "j", points: null }], breaches: Array(breaches).fill({ k: "added" }) }) as unknown as Graded;
  const rows: { auto: Graded | null; manual: Record<string, number>; accepted: boolean }[] = [];
  for (const a of [null, auto(0, 4), auto(2, 0), auto(0, null), auto(1, null)]) for (const manual of [{}, { a: 1.25 }, { a: 1.25, j: 0 }, { a: 3, j: 1.5, v: 0 }, { a: 0, j: 0, v: 1, r: 2.25 }] as Record<string, number>[]) for (const accepted of [false, true]) rows.push({ auto: a, manual, accepted });
  const q = JSON.stringify(rows).replace(/'/g, "''");
  const there = JSON.parse(sql(`select json_agg(private.final_of('${JSON.stringify({ tasks: spec }).replace(/'/g, "''")}'::jsonb, jsonb_populate_record(null::grades, x)) order by i) from jsonb_array_elements('${q}'::jsonb) with ordinality y(x, i)`));
  assert.equal(there.length, 50);
  rows.forEach((r, i) => assert.equal(there[i], finalOf(spec, r), JSON.stringify(r)));
});
