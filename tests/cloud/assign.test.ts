/**
 * Assignments, hand-ins and marks, by calling the API directly as every role. The marking route is the
 * one the lab serves; it runs here with a key made on this copy of the server.
 */
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { API, KEY, call, graderKey, person, sql, uuid, type Person } from "./lib";
import { EMPTY_SPEC, type Spec, type Task } from "../../src/assign/spec";
import { SAVE_VERSION, type Snapshot } from "../../src/store/saved";
import { emptyBench } from "../lib/bench";

let prof: Person, other: Person, ali: Person, sara: Person, stranger: Person, course: string;
let POST: (r: Request) => Promise<Response>;
const no = (a: { status: number; body: any }, what: string) => assert.ok([401, 403, 404].includes(a.status), `${what}: ${a.status} ${JSON.stringify(a.body)}`);
const yes = (a: { status: number; body: any }, what: string) => (assert.ok(a.status < 300, `${what}: ${a.status} ${JSON.stringify(a.body)}`), a.body);
const why = (a: { status: number; body: any }) => a.body?.message ?? a.body?.why;

/** 12 V over two resistors; the meter on their middle */
const divider = (r1 = 1000, r2 = 2000): Snapshot => ({
  ...emptyBench("breadboard"),
  dmm2Mode: "off",
  customParts: [["R1", "tp1", "a5", r1], ["R2", "b5", "tn1", r2]].map(([id, a, b, v]) => ({ id, kind: "R", value: v, pins: [`m:bb.${a}`, `m:bb.${b}`], gpins: [`m:bb.${a}`, `m:bb.${b}`] })) as Snapshot["customParts"],
  wires: [{ id: "w1", a: "tr:ps.p12", b: "m:bb.tp", color: "red", kind: "wire" }, { id: "w2", a: "tr:ps.gnd", b: "m:bb.tn", color: "black", kind: "wire" }],
  leads: { ...emptyBench().leads, "dmm.v": "m:bb.c5", "dmm.com": "m:bb.tn3" },
});
const m = { where: { by: "inst", inst: "dmm" }, unit: "V", q: "mean" } as const;
const TASKS: Task[] = [
  { id: "v", kind: "value", text: "8 V at the output", points: 40, m, min: 7.6, max: 8.4 },
  { id: "r", kind: "reading", text: "Measure it", points: 20, m, tol: 0.05 },
  { id: "w", kind: "wiring", text: "As in the drawing", points: 20 },
  { id: "a", kind: "answer", text: "Why 8 V?", points: 20 },
];
const spec = (o: Partial<Spec> = {}): Spec => ({ ...EMPTY_SPEC, title: "Divider", tasks: TASKS, ...o });
const secret = { wiring: { w: divider() }, notes: { a: "MODEL ANSWER" } };
const work = (snap: Snapshot, o: Record<string, unknown> = {}) => ({ format: SAVE_VERSION, save: { v: SAVE_VERSION, name: "", snapshot: snap, results: {}, work: {} }, answers: { a: "Because." }, readings: { r: { text: "8.0", snap } }, used: [], ...o });

async function published(o: { spec?: Spec; due?: string | null; attempts?: number | null; results?: string } = {}) {
  const id = uuid();
  const d = yes(await prof.rpc("put_draft", { p_id: id, p_course: course, p_spec: o.spec ?? spec(), p_key: secret, p_base: 0 }), "draft");
  assert.deepEqual(yes(await prof.rpc("publish_assignment", { p_id: id, p_base: d.revision, p_due: o.due ?? null, p_attempts: o.attempts ?? null, p_results: o.results ?? "released" }), "publish"), { ok: true, version: 1 });
  return id;
}
const send = (p: Person, a: string, data: unknown, o: Record<string, unknown> = {}) => p.rpc("submit_work", { p_id: uuid(), p_assignment: a, p_n: 1, p_data: data, ...o });
const mark = async (p: Person, submission: string, again = false) => {
  const r = await POST(new Request("http://localhost/api/grade", { method: "POST", headers: { Authorization: `Bearer ${p.token}` }, body: JSON.stringify({ submission, again }) }));
  return { status: r.status, body: await r.json() };
};
const grade = (id: string) => JSON.parse(sql(`select row_to_json(g) from grades g where submission_id = '${id}'`));

before(async () => {
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: API, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY, LAB_GRADER_KEY: graderKey() });
  ({ POST } = await import("../../src/app/api/grade/route"));
  [prof, other, ali, sara, stranger] = await Promise.all([person("Prof", "instructor"), person("Other", "instructor"), person("Ali"), person("Sara"), person("Zaid")]);
  course = uuid();
  yes(await prof.rpc("create_course", { p_id: course, p_title: "Electronics" }), "course");
  const code = sql(`select code from course_codes where course_id = '${course}'`);
  for (const p of [ali, sara]) assert.equal(yes(await p.rpc("join_course", { p_code: code }), "join").ok, true);
});

test("only the instructors of a course write its assignments, and a draft is theirs alone", async () => {
  const id = uuid();
  const d = { p_id: id, p_course: course, p_spec: spec(), p_key: secret, p_base: 0 };
  for (const p of [ali, other, stranger]) no(await p.rpc("put_draft", d), "draft");
  assert.deepEqual(yes(await prof.rpc("put_draft", d), "own"), { ok: true, revision: 1 });
  assert.deepEqual(yes(await prof.rpc("put_draft", d), "sent again"), { ok: true, revision: 1 });
  assert.deepEqual(yes(await prof.rpc("put_draft", { ...d, p_spec: spec({ about: "x" }), p_base: 1 }), "change"), { ok: true, revision: 2 });
  assert.equal(why(await prof.rpc("put_draft", { ...d, p_spec: spec({ about: "y" }), p_base: 1 })), "conflict");
  for (const p of [ali, other]) {
    for (const t of ["assignments", "assignment_drafts", "assignment_versions", "assignment_keys", "assignment_log"]) assert.equal(yes(await p.get(`${t}?select=*${t === "assignments" ? `&id=eq.${id}` : `&assignment_id=eq.${id}`}`), t).length, 0, t);
    no(await p.rpc("publish_assignment", { p_id: id, p_base: 2, p_due: null, p_attempts: null, p_results: "now" }), "publish");
    no(await p.rpc("delete_draft", { p_id: id }), "delete");
    no(await p.rpc("course_board", { p_course: course }), "board");
  }
  no(await ali.call("POST", "assignments", { id: uuid(), course_id: course, status: "published" }), "around the function");
  no(await call("POST", "/rest/v1/rpc/my_work", { body: { p_course: course } }), "nobody");
  no(await ali.rpc("submit_work", { p_id: uuid(), p_assignment: id, p_n: 1, p_data: work(divider()) }), "hand in for a draft");
  for (const [what, s] of Object.entries({ "no tasks": { title: "x" }, "two of one name": spec({ tasks: [TASKS[0], TASKS[0]] }), points: spec({ tasks: [{ ...TASKS[0], points: -1 }] }), text: "x" })) assert.equal((await prof.rpc("put_draft", { ...d, p_id: uuid(), p_spec: s })).status, 400, what);
  assert.equal(why(await prof.rpc("put_draft", { ...d, p_id: uuid(), p_spec: spec({ about: "x".repeat(1_100_000) }) })), "big");
  yes(await prof.rpc("delete_draft", { p_id: id }), "delete own");
  assert.equal(sql(`select count(*) from assignments where id = '${id}'`), "0");
});

test("a student sees what is asked, never the reference or the notes for marking", async () => {
  const id = await published();
  assert.equal(yes(await ali.get(`assignment_versions?select=spec&assignment_id=eq.${id}`), "spec")[0].spec.title, "Divider");
  assert.equal(yes(await ali.get(`assignment_keys?assignment_id=eq.${id}`), "key").length, 0);
  assert.equal(yes(await ali.get(`assignment_drafts?assignment_id=eq.${id}`), "draft").length, 0);
  assert.ok(!JSON.stringify([yes(await ali.rpc("my_work", { p_course: course }), "list"), yes(await ali.get("assignments"), "a"), yes(await ali.get("assignment_versions"), "v")]).includes("MODEL ANSWER"));
  assert.equal(yes(await stranger.get(`assignment_versions?assignment_id=eq.${id}`), "stranger").length, 0);
  no(await stranger.rpc("my_work", { p_course: course }), "stranger");
});

test("published is frozen: a later edit makes a new version, and older hand-ins keep theirs", async () => {
  const id = await published();
  const s1 = yes(await send(ali, id, work(divider())), "hand in 1");
  const edit = spec({ title: "Divider 2", tasks: [{ ...TASKS[0], min: 1, max: 2 } as Task] });
  yes(await prof.rpc("put_draft", { p_id: id, p_course: course, p_spec: edit, p_key: {}, p_base: 1 }), "edit");
  assert.equal(yes(await ali.rpc("my_work", { p_course: course }), "list").assignments.find((a: any) => a.id === id).title, "Divider", "not yet published");
  assert.equal(yes(await prof.rpc("publish_assignment", { p_id: id, p_base: 2, p_due: null, p_attempts: null, p_results: "released" }), "2").version, 2);
  assert.equal(yes(await prof.rpc("publish_assignment", { p_id: id, p_base: 2, p_due: null, p_attempts: null, p_results: "released" }), "again").version, 2);
  assert.equal(yes(await prof.get(`assignment_versions?assignment_id=eq.${id}&n=eq.1`), "v1")[0].spec.title, "Divider");
  assert.throws(() => sql(`update assignment_versions set points = 0 where assignment_id = '${id}'`), /frozen/);
  no(await prof.call("PATCH", `assignment_versions?assignment_id=eq.${id}`, { points: 1 }), "by the API");
  assert.equal((await mark(ali, s1.id)).status, 200);
  assert.equal(grade(s1.id).auto.marks.length, 4, "marked by the version it was done with");
  // who has the older page open may still hand in; a version that never was may not
  assert.equal(yes(await send(sara, id, work(divider())), "v1").ok, true);
  assert.equal(why(await send(sara, id, work(divider()), { p_n: 9 })), "version");
  assert.equal(why(await prof.rpc("delete_draft", { p_id: id })), "published");
});

test("what was handed in does not change, and nobody hands in for another", async () => {
  const id = await published({ attempts: 2 });
  const p = { p_id: uuid(), p_assignment: id, p_n: 1, p_data: work(divider()) };
  const one = yes(await ali.rpc("submit_work", p), "first");
  assert.deepEqual([one.ok, one.attempt, one.late, one.left], [true, 1, false, 1]);
  const again = yes(await ali.rpc("submit_work", { ...p, p_data: work(divider(1, 1)) }), "sent again");
  assert.deepEqual([again.attempt, again.sent_at], [1, one.sent_at]);
  assert.equal(yes(await ali.get(`submissions?select=data&id=eq.${p.p_id}`), "read")[0].data.save.snapshot.customParts[0].value, 1000);
  no(await ali.call("PATCH", `submissions?id=eq.${p.p_id}`, { data: {} }), "change");
  no(await ali.call("DELETE", `submissions?id=eq.${p.p_id}`), "delete");
  no(await ali.call("POST", "submissions", { id: uuid(), assignment_id: id, n: 1, user_id: sara.id, attempt: 1, data: {}, bytes: 1 }), "in another's name");
  no(await sara.rpc("submit_work", p), "with another's id");
  assert.equal(yes(await sara.get(`submissions?id=eq.${p.p_id}`), "another's").length, 0);
  no(await sara.rpc("my_result", { p_submission: p.p_id }), "another's result");
  no(await sara.rpc("grade_take", { p_key: "x", p_submission: p.p_id }), "another's data");
  no(await prof.rpc("submit_work", { ...p, p_id: uuid() }), "an instructor hands nothing in");
  no(await stranger.rpc("submit_work", { ...p, p_id: uuid() }), "a stranger");
  assert.throws(() => sql(`update submissions set data = '{}' where id = '${p.p_id}'`), /frozen/);
  // two at the same moment for the last attempt
  const both = await Promise.all([send(ali, id, work(divider())), send(ali, id, work(divider()))]);
  assert.deepEqual(both.map((x) => x.body.why ?? "ok").sort(), ["attempts", "ok"]);
  assert.equal((await send(sara, id, "text")).status, 400);
  assert.equal(yes(await send(sara, id, { ...work(divider()), x: "y".repeat(1_100_000) }), "big").why, "big");
});

test("the deadline is the server's: late is late, an extension helps, moving it forward harms nobody", async () => {
  const past = new Date(Date.now() - 3600e3).toISOString(),
    next = new Date(Date.now() + 3600e3).toISOString();
  const id = await published({ due: past });
  const s = yes(await send(ali, id, work(divider()), { p_device_at: new Date(Date.now() - 7200e3).toISOString() }), "late");
  assert.deepEqual([s.ok, s.late], [true, true], "what the device's clock says does not count");
  const late = async (p: Person) => yes(await p.rpc("my_work", { p_course: course }), "list").assignments.find((a: any) => a.id === id).sent[0].late;
  yes(await prof.rpc("set_terms", { p_id: id, p_due: next, p_attempts: null, p_results: "released" }), "extend");
  assert.equal(await late(ali), false);
  assert.equal(yes(await send(sara, id, work(divider())), "in time").late, false);
  yes(await prof.rpc("set_terms", { p_id: id, p_due: past, p_attempts: null, p_results: "released" }), "forward");
  assert.equal(await late(sara), false);
  assert.equal(await late(ali), true);
  assert.deepEqual(yes(await prof.get(`assignment_log?assignment_id=eq.${id}&order=id`), "log").map((x: any) => x.what), ["published", "due", "due"]);
  no(await ali.rpc("set_terms", { p_id: id, p_due: next, p_attempts: null, p_results: "now" }), "a student moves it");
  yes(await prof.rpc("close_assignment", { p_id: id, p_closed: true }), "close");
  assert.equal(why(await send(ali, id, work(divider()))), "closed");
  no(await ali.rpc("close_assignment", { p_id: id, p_closed: false }), "a student reopens it");
});

test("marks come from the server's own solution; a forged hand-in gets none", async () => {
  const id = await published({ results: "now" });
  const good = yes(await send(ali, id, work(divider())), "good");
  assert.deepEqual((await mark(ali, good.id)).body, { done: true });
  const g = grade(good.id);
  assert.deepEqual(g.auto.marks.map((x: any) => x.points), [40, 20, 20, null]);
  assert.match(g.auto.solver, /^mna-/);
  assert.equal(g.final, null, "the written answer waits for a person");
  const bad = yes(await send(sara, id, { ...work(emptyBench("breadboard")), marks: [{ id: "v", points: 40 }], auto: { marks: TASKS.map((t) => ({ id: t.id, points: t.points })) }, score: 100, final: 100 }), "forged");
  await mark(sara, bad.id);
  assert.deepEqual(grade(bad.id).auto.marks.map((x: any) => x.points), [0, 0, 0, null]);
  const junk = yes(await send(sara, id, { save: { snapshot: { moduleId: "nowhere" } } }), "junk");
  assert.equal((await mark(sara, junk.id)).status, 200);
  assert.deepEqual(grade(junk.id).auto.marks.map((x: any) => x.why.k), ["unread", "unread", "unread", "person"]);
  // nobody writes marks but the server with its key
  const forged = { solver: "x", marks: TASKS.map((t) => ({ id: t.id, points: t.points })), breaches: [] };
  const more = yes(await send(sara, id, work(divider())), "more");
  for (const k of ["", "grader_x", KEY, null]) no(await sara.rpc("grade_put", { p_key: k, p_submission: more.id, p_result: forged }), `key ${k}`);
  no(await sara.call("PATCH", `grades?submission_id=eq.${more.id}`, { final: 100 }), "directly");
  no(await sara.rpc("set_marks", { p_submission: more.id, p_manual: { v: 40 }, p_comments: {}, p_feedback: "", p_accepted: true, p_reason: "", p_base: 0 }), "as an instructor");
  no(await sara.rpc("release_marks", { p_assignment: id }), "release");
  assert.equal(yes(await sara.get("grades"), "read").length, 0);
  assert.equal(yes(await sara.get("grade_log"), "log").length, 0);
  // the route itself: not for another's work, not twice, not without a sign-in
  no(await mark(ali, more.id), "another's");
  no(await mark(ali, good.id, true), "again by the student");
  assert.equal((await POST(new Request("http://localhost/api/grade", { method: "POST", body: JSON.stringify({ submission: more.id }) }))).status, 400);
  no(await mark({ ...ali, token: `${ali.token}x` } as Person, good.id), "a made-up sign-in");
  assert.equal((await mark(prof, more.id)).status, 200, "an instructor's page has it marked when the student's did not");
  // the old key is worth nothing after a new one was made (taken back afterwards: other suites use the old one)
  const tried = sql(`select private.new_grader_key() as neu \\gset
    select private.is_grader(:'neu'), private.is_grader('${process.env.LAB_GRADER_KEY}'), count(*), :'neu' ~ '^grader_[0-9a-f]{64}$' from private.grader;
    rollback;`);
  assert.equal(tried, "t|f|1|t");
  assert.equal((await mark(prof, good.id, true)).status, 200);
});

test("what was not allowed is named and counts nothing until the instructor says otherwise", async () => {
  const id = await published({ spec: spec({ range: { R: [500, 5000], C: null }, tasks: TASKS.slice(0, 1), aids: { ...EMPTY_SPEC.aids, design: false } }) });
  const s = yes(await send(ali, id, work(divider(100, 200), { used: ["design"] })), "hand in");
  await mark(ali, s.id);
  const g = grade(s.id);
  assert.deepEqual([g.auto.breaches.map((b: any) => b.k), g.auto.marks[0].points, g.final], [["range", "range", "aid"], 40, 0]);
  const r = yes(await prof.rpc("set_marks", { p_submission: s.id, p_manual: {}, p_comments: {}, p_feedback: "", p_accepted: true, p_reason: "announced in class", p_base: g.revision }), "accept");
  assert.equal(r.final, 40);
});

test("a person marks words, adjusts with a reason, and releases", async () => {
  const id = await published();
  const s = yes(await send(ali, id, work(divider())), "hand in");
  await mark(ali, s.id);
  const set = (o: Record<string, unknown>) => prof.rpc("set_marks", { p_submission: s.id, p_manual: {}, p_comments: {}, p_feedback: "", p_accepted: false, p_reason: "", p_base: grade(s.id).revision, ...o });
  const mine = async () => yes(await ali.rpc("my_result", { p_submission: s.id }), "mine");
  assert.ok(!("auto" in (await mine())) && !("final" in (await mine())), "nothing before the release");
  assert.equal(yes(await prof.rpc("release_marks", { p_assignment: id }), "too early"), 0);
  for (const bad of [{ a: 21 }, { a: -1 }, { nothing: 1 }, { a: "20" }]) assert.equal((await set({ p_manual: bad })).status, 400, JSON.stringify(bad));
  assert.equal(yes(await set({ p_manual: { a: 15 }, p_comments: { a: "Almost" }, p_feedback: "Good work" }), "marks").final, 95);
  assert.equal(why(await set({ p_manual: { a: 1 }, p_base: 0 })), "conflict");
  assert.ok(!JSON.stringify(await mine()).includes("Good work"));
  assert.equal(yes(await prof.rpc("release_marks", { p_assignment: id }), "release"), 1);
  const seen = await mine();
  assert.deepEqual([seen.final, seen.feedback, seen.comments.a, seen.auto.marks[0].points], [95, "Good work", "Almost", 40]);
  assert.equal(why(await set({ p_manual: { a: 20 }, p_comments: { a: "Almost" }, p_feedback: "Good work" })), "reason");
  assert.equal(why(await set({ p_manual: {}, p_reason: "x" })), "unfinished");
  assert.equal(yes(await set({ p_manual: { a: 20, v: 30 }, p_comments: { a: "Almost" }, p_feedback: "Good work", p_reason: "read again" }), "adjust").final, 90);
  const log = yes(await prof.get(`grade_log?submission_id=eq.${s.id}&order=id`), "log");
  assert.deepEqual(log.map((x: any) => [x.what, x.task, x.old, x.new, x.reason]), [["auto", null, null, null, ""], ["points", "a", null, "15", ""], ["released", null, null, "95", ""], ["points", "a", "15", "20", "read again"], ["points", "v", null, "30", "read again"]]);
  no(await other.rpc("set_marks", { p_submission: s.id, p_manual: {}, p_comments: {}, p_feedback: "", p_accepted: false, p_reason: "", p_base: 0 }), "an instructor of another course");
  assert.equal(yes(await other.get("submissions"), "other").length, 0);
  const x = yes(await ali.rpc("export_my_data"), "export").submissions.find((y: any) => y.id === s.id);
  assert.deepEqual([x.final, x.data.answers.a], [90, "Because."]);
});

test("the overview holds real rows only, and 60 hand-ins at once all arrive and are marked", async () => {
  const c = uuid();
  yes(await prof.rpc("create_course", { p_id: c, p_title: "Big" }), "course");
  const empty = yes(await prof.rpc("course_board", { p_course: c }), "empty");
  assert.deepEqual([empty.people, empty.assignments, empty.sent], [[], [], []]);
  const id = uuid();
  yes(await prof.rpc("put_draft", { p_id: id, p_course: c, p_spec: spec(), p_key: secret, p_base: 0 }), "draft");
  yes(await prof.rpc("publish_assignment", { p_id: id, p_base: 1, p_due: new Date(Date.now() + 600e3).toISOString(), p_attempts: 1, p_results: "now" }), "publish");
  // sixty members by the server; two of them really sign in, the hand-ins of the rest go through their own identity in the database
  sql(`insert into auth.users (id, email, aud, role) select gen_random_uuid(), 'load' || i || '.${c}@example.test', 'authenticated', 'authenticated' from generate_series(1, 60) i;
       insert into course_members (course_id, user_id) select '${c}', id from auth.users where email like 'load%.${c}@example.test'`);
  const ids = sql(`select string_agg(user_id::text, ' ') from course_members where course_id = '${c}' and role = 'student'`).split(" ");
  const data = JSON.stringify(work(divider())).replace(/'/g, "''");
  const t0 = Date.now();
  sql(ids.map((u) => `select set_config('request.jwt.claims', '{"sub":"${u}"}', false); select submit_work(gen_random_uuid(), '${id}', 1, '${data}');`).join("\n"));
  const sent: string[] = sql(`select string_agg(id::text, ' ') from submissions where assignment_id = '${id}'`).split(" ");
  assert.equal(sent.length, 60);
  const took = await Promise.all(sent.map(async (s) => (assert.equal((await mark(prof, s)).status, 200), 0)));
  assert.equal(took.length, 60);
  console.log(`# 60 hand-ins stored and marked in ${Date.now() - t0} ms, in one process`);
  const b = yes(await prof.rpc("course_board", { p_course: c }), "board");
  assert.deepEqual([b.people.length, b.sent.length, b.sent.every((s: any) => s.marked && s.marks.v === 40 && s.final === null)], [60, 60, true]);
  assert.ok(!JSON.stringify(b).includes("MODEL ANSWER"));
  sql(`delete from auth.users where email like 'load%.${c}@example.test'`);
  assert.equal(sql(`select count(*) from submissions where assignment_id = '${id}'`), "0", "hand-ins go with the account");
  yes(await prof.rpc("close_course", { p_course: c, p_closed: true }), "close");
  yes(await prof.rpc("delete_course", { p_course: c, p_title: "Big" }), "delete");
  assert.equal(sql(`select count(*) from assignments where course_id = '${c}'`), "0");
});
