/** The record of one student at the bench of a group: whose it is, where it is kept, which one counts. */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { TaskRecord } from "../src/assign/record";
import { EMPTY_SPEC } from "../src/assign/spec";
import { keepRecord, recordOf } from "../src/ui/share/group";

const u = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const [me, other, task, course] = [u(1), u(2), u(3), u(4)];
const rec = (answers: Record<string, string>, x: Partial<TaskRecord> = {}): TaskRecord => ({ id: task, n: 1, course, user: me, due: null, spec: { ...EMPTY_SPEC, title: "T", group: 3 }, answers, readings: {}, used: ["design"], ...x });
const info = (id: string, x = {}) => ({ id, assignment: task, assignment_n: 1, course, ...x });
/** as in a browser: what is stored can be listed */
const shelf = { getItem(k: string) { return (this as never)[k] ?? null; }, setItem(k: string, v: string) { (this as Record<string, unknown>)[k] = v; }, removeItem(k: string) { delete (this as Record<string, unknown>)[k]; } };
beforeEach(() => void ((globalThis as { localStorage?: unknown }).localStorage = Object.create(shelf)));

test("what stands on one's own bench goes on at the group's; after a reload the newer one from there counts", async () => {
  keepRecord(me, "s1", rec({ a: "kept" }));
  assert.equal((await recordOf(info("s1"), me, null, false))!.answers.a, "kept");
  assert.equal((await recordOf(info("s1"), me, rec({ a: "own" }), false))!.answers.a, "own");
  assert.equal((await recordOf(info("s1"), me, rec({ a: "own" }), true))!.answers.a, "kept");
  assert.deepEqual((await recordOf(info("s1"), me, null, false))!.used, ["design"], "aids used before are not forgotten");
});

test("nobody gets the record of another person, assignment or bench", async () => {
  keepRecord(me, "s1", rec({ a: "mine" }));
  keepRecord(other, "s1", rec({ a: "not theirs" }));
  const nothing = { assignment: null };
  assert.equal(await recordOf(info("s1", nothing), me, rec({}), false), null, "a bench without an assignment");
  // the requirements cannot be fetched here: there is nothing to go on with, and the bench opens without
  assert.equal(await recordOf(info("s1"), other, rec({ a: "mine" }), false), null);
  assert.equal(await recordOf(info("s2"), me, rec({}, { id: u(5) }), false), null);
});

test("only the newest are kept, and broken ones do no harm", async () => {
  for (let k = 0; k < 15; k++) keepRecord(me, `s${k}`, rec({ a: String(k) }));
  assert.equal(Object.keys(localStorage).filter((k) => k.startsWith("mosul-elab-group:")).length, 12);
  localStorage.setItem(`mosul-elab-group:${me}:s14`, "{");
  assert.equal(await recordOf(info("s14"), me, null, false), null);
});
