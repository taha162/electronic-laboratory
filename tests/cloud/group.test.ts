/** Assignments of a group at one shared bench, by calling the API directly: who may be in it, whose work a hand-in is, what the instructor sees. */
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { EMPTY_SPEC } from "../../src/assign/spec";
import { SAVE_VERSION } from "../../src/store/saved";
import { emptyBench } from "../lib/bench";
import { person, sql, start, uuid, type Person } from "./lib";

type A = { status: number; body: any };
const no = (a: A, what: string) => assert.ok([401, 403, 404].includes(a.status), `${what}: ${a.status} ${JSON.stringify(a.body)}`);
const yes = (a: A, what: string) => (assert.ok(a.status < 300, `${what}: ${a.status} ${JSON.stringify(a.body)}`), a.body);
let prof: Person, ali: Person, sara: Person, omar: Person, hana: Person, stranger: Person, course: string;

async function published(group: number) {
  const id = uuid();
  const spec = { ...EMPTY_SPEC, title: "Together", group, tasks: [{ id: "a", kind: "answer", text: "Why?", points: 10 }] };
  const d = yes(await prof.rpc("put_draft", { p_id: id, p_course: course, p_spec: spec, p_key: { wiring: {}, notes: {} }, p_base: 0 }), "draft");
  yes(await prof.rpc("publish_assignment", { p_id: id, p_base: d.revision, p_due: null, p_attempts: null, p_results: "released" }), "publish");
  return id;
}
const make = (p: Person, a: string, id = uuid()) => p.rpc("create_bench", { ...start(id, "Group 1"), p_assignment: a });
async function group(a: string, others: Person[]) {
  const id = uuid();
  assert.equal(yes(await make(ali, a, id), "make").ok, true);
  const link = yes(await ali.rpc("invite_to_session", { p_session: id, p_role: "editor" }), "invite").token;
  for (const p of others) assert.equal(yes(await p.rpc("join_session", { p_token: link }), "join").ok, true);
  return { id, link };
}
const work = { format: SAVE_VERSION, save: { v: SAVE_VERSION, name: "", snapshot: emptyBench("breadboard"), results: {}, work: {} }, answers: { a: "Because." }, readings: {}, used: [] };
const send = (p: Person, a: string, id = uuid()) => p.rpc("submit_work", { p_id: id, p_assignment: a, p_n: 1, p_data: work });
const change = (p: Person, s: string, v: boolean, base = 1) => p.rpc("bench_push", { p_session: s, p_seq: 0, p_rev: 0, p_ops: [{ id: uuid(), client: uuid(), base, kind: "edit", set: [["power", v]] }] });

before(async () => {
  [prof, ali, sara, omar, hana, stranger] = await Promise.all([person("Prof", "instructor"), person("Ali"), person("Sara"), person("Omar"), person("Hana"), person("Zaid")]);
  course = uuid();
  yes(await prof.rpc("create_course", { p_id: course, p_title: "Electronics" }), "course");
  const code = sql(`select code from course_codes where course_id = '${course}'`);
  for (const p of [ali, sara, omar, hana]) yes(await p.rpc("join_course", { p_code: code }), "join");
});

test("a group: only students of the course, no more than the assignment allows, and one group each", async () => {
  const a = await published(3);
  no(await make(stranger, a), "somebody from outside");
  no(await make(prof, a), "the instructor has no hand-in to make");
  const { id, link } = await group(a, [sara]);
  assert.equal(yes(await stranger.rpc("join_session", { p_token: link }), "stranger").why, "course");
  const again = yes(await make(sara, a), "a second group");
  assert.deepEqual([again.ok, again.why, again.session], [false, "in_group", id]);
  // the other way round: with a group of one's own the link of another opens nothing
  const own = uuid();
  assert.equal(yes(await make(omar, a, own), "omar's own").ok, true);
  assert.equal(yes(await omar.rpc("join_session", { p_token: link }), "omar").why, "in_group");
  yes(await omar.rpc("end_session", { p_session: own }), "end");
  assert.equal(yes(await omar.rpc("join_session", { p_token: link }), "omar, free again").ok, true);
  assert.equal(yes(await hana.rpc("join_session", { p_token: link }), "a fourth").why, "full");
  const mine = yes(await sara.rpc("my_work", { p_course: course }), "list").assignments.find((x: any) => x.id === a);
  assert.deepEqual([mine.group, mine.bench], [3, id]);
  const info = yes(await sara.rpc("bench_pull", { p_session: id, p_seq: 0, p_rev: 0 }), "pull");
  assert.deepEqual([info.assignment, info.assignment_n, info.course], [a, 1, course]);
  // pressed on two devices at the same moment
  const b = await published(3);
  const both = await Promise.all([1, 2, 3, 4].map(() => make(hana, b)));
  assert.deepEqual(both.map((x) => yes(x, "at once").ok).sort(), [false, false, false, true]);
  // nobody widens it from the page
  assert.equal(yes(await make(ali, await published(1)), "alone").why, "alone");
  assert.equal((await prof.rpc("put_draft", { p_id: uuid(), p_course: course, p_spec: { ...EMPTY_SPEC, group: 60 }, p_key: { wiring: {}, notes: {} }, p_base: 0 })).body.message, "bad_assignment");
});

test("each hands in their own work; the server writes down who was there and what they changed", async () => {
  const a = await published(4);
  const { id } = await group(a, [sara, omar]);
  yes(await change(ali, id, false), "ali");
  yes(await change(sara, id, true, 2), "sara");
  yes(await change(sara, id, false, 3), "sara");
  yes(await omar.rpc("leave_session", { p_session: id }), "omar leaves without having changed anything");
  const sub = uuid();
  const first = yes(await send(ali, a, sub), "ali hands in");
  assert.deepEqual([first.ok, first.attempt], [true, 1]);
  assert.equal(yes(await send(ali, a, sub), "sent twice").attempt, 1);
  const row = (await prof.get(`submissions?select=user_id,session_id,people&id=eq.${sub}`)).body[0];
  assert.deepEqual(row, { user_id: ali.id, session_id: id, people: [{ id: ali.id, role: "owner", changes: 1 }, { id: sara.id, role: "editor", changes: 2 }] });
  // sara's attempts, work and marks are her own
  assert.equal(yes(await sara.get(`submissions?assignment_id=eq.${a}`), "ali's").length, 0);
  no(await sara.rpc("my_result", { p_submission: sub }), "ali's result");
  assert.equal(yes(await send(sara, a), "sara hands in").attempt, 1);
  assert.equal(yes(await ali.rpc("my_result", { p_submission: sub }), "own").group, 2);
  const board = yes(await prof.rpc("course_board", { p_course: course }), "board").sent.filter((x: any) => x.assignment === a);
  assert.deepEqual(board.map((x: any) => x.session), [id, id]);
  no(await prof.rpc("bench_pull", { p_session: id, p_seq: 0, p_rev: 0 }), "the shared bench itself stays its members'");
});

test("whose group a hand-in belongs to is the server's to say, and it is not lost with the bench", async () => {
  const a = await published(4);
  const { id } = await group(a, [sara, omar]);
  const sent = async (p: Person) => {
    const sub = uuid();
    assert.equal(yes(await send(p, a, sub), "hand in").ok, true);
    return (await prof.get(`submissions?select=session_id,people&id=eq.${sub}`)).body[0];
  };
  assert.deepEqual(await sent(hana), { session_id: null, people: null }, "alone");
  assert.equal((await p_session()).status, 404, "a page has no say in it");
  async function p_session() {
    return hana.rpc("submit_work", { p_id: uuid(), p_assignment: a, p_n: 1, p_data: work, p_session: id });
  }
  yes(await change(omar, id, false), "omar changes something");
  yes(await omar.rpc("leave_session", { p_session: id }), "and leaves before handing in");
  assert.deepEqual(await sent(omar), { session_id: id, people: [{ id: ali.id, role: "owner", changes: 0 }, { id: sara.id, role: "editor", changes: 0 }, { id: omar.id, role: null, changes: 1 }] });
  yes(await ali.rpc("end_session", { p_session: id }), "end");
  assert.equal((await sent(sara)).people.length, 3, "ended is not undone");
  const before = uuid();
  yes(await send(sara, a, before), "before");
  yes(await ali.rpc("delete_session", { p_session: id, p_title: "Group 1" }), "deleted by its owner");
  assert.equal((await prof.get(`submissions?select=people&id=eq.${before}`)).body[0].people.length, 3, "what was handed in stays as it was");
  sql(`delete from auth.users where id = '${ali.id}'`);
  assert.equal((await prof.get(`submissions?select=people&id=eq.${before}`)).body[0].people.length, 3);
});

test("a designed circuit brings its goal; it is an object of a sensible size", async () => {
  const id = uuid();
  const design = { kind: "divider", form: { vin: 12, vout: 5 }, at: { out: "m:bb.a5" } };
  yes(await sara.rpc("create_bench", { ...start(id, "Divider"), p_design: design }), "make");
  assert.deepEqual(yes(await sara.rpc("bench_pull", { p_session: id, p_seq: 0, p_rev: 0 }), "pull").design, design);
  for (const d of [[1], "x", { x: Array.from({ length: 9000 }, () => uuid()).join() }]) assert.ok((await sara.rpc("create_bench", { ...start(uuid(), "Divider"), p_design: d })).status >= 400);
});
