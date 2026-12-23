/** The shared bench, asked by calling the API directly: who may change it, the order of changes, conflicts, the live line. */
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { diff, enqueue, newReplica, takeOps, takeState, takeVerdicts, viewOf, wireKey, type Op, type Pair, type Replica } from "@/share/core";
import { API, call, KEY, person, sql, start, uuid, type Person } from "./lib";

type A = { status: number; body: any };
const no = (a: A, what: string) => assert.ok([401, 403, 404].includes(a.status), `${what}: ${a.status} ${JSON.stringify(a.body)}`);
const yes = (a: A, what: string) => (assert.ok(a.status < 300, `${what}: ${a.status} ${JSON.stringify(a.body)}`), a.body);
const cord = (a: string, b: string, color = "red"): Pair => [wireKey(a, b), { a, b, color, kind: "wire" }];

let ali: Person, sara: Person, omar: Person, eve: Person;
before(async () => {
  [ali, sara, omar, eve] = await Promise.all([person("Ali"), person("Sara"), person("Omar"), person("Eve")]);
});
/** a bench of Ali's with these people on it */
async function made(roles: [Person, "editor" | "viewer"][] = [], state?: Pair[]) {
  const id = uuid();
  yes(await ali.rpc("create_bench", start(id, "Amplifier", state)), "create");
  for (const [p, r] of roles) {
    const v = yes(await ali.rpc("invite_to_session", { p_session: id, p_role: r }), "invite");
    assert.equal(yes(await p.rpc("join_session", { p_token: v.token }), "join").role, r);
  }
  return id;
}
const change = (set: Pair[], base: number, client = uuid(), id = uuid()): Op => ({ id, client, base, kind: "edit", set });
const push = (p: Person, s: string, ops: unknown, seq = 0, rev = 0) => p.rpc("bench_push", { p_session: s, p_seq: seq, p_rev: rev, p_ops: ops });
const pull = (p: Person, s: string, seq = 0, rev = 0) => p.rpc("bench_pull", { p_session: s, p_seq: seq, p_rev: rev });

test("who may do what: owner and editor change it, a viewer reads, nobody else learns that it exists", async () => {
  const s = await made([[sara, "editor"], [omar, "viewer"]]);
  const op = () => [change([["power", false]], 1)];
  assert.equal(yes(await push(ali, s, op()), "owner").results[0].ok, true);
  assert.equal(yes(await push(sara, s, op(), 2), "editor").results[0].ok, true);
  no(await push(omar, s, op()), "a viewer pushes");
  no(await push(eve, s, op()), "a stranger pushes");
  no(await pull(eve, s), "a stranger pulls");
  no(await call("POST", "/rest/v1/rpc/bench_pull", { body: { p_session: s, p_seq: 0, p_rev: 0 } }), "a visitor pulls");
  const seen = yes(await pull(omar, s), "a viewer pulls");
  assert.deepEqual([seen.role, seen.title, seen.state.length], ["viewer", "Amplifier", 2]);
  assert.deepEqual(seen.people.map((p: any) => [p.name, p.role]), [["Ali", "owner"], ["Sara", "editor"], ["Omar", "viewer"]]);
  assert.ok(!JSON.stringify(seen).includes("@"), "nobody's mail is shown to the others");
  // past the functions
  for (const [t, row] of [["bench_state", { session_id: s, k: "power", v: true, seq: 9, client: uuid() }], ["bench_ops", { session_id: s, seq: 99, id: uuid(), client: uuid(), set: [] }], ["bench_comments", { id: uuid(), session_id: s, body: "x" }]] as const) {
    no(await sara.call("POST", t, row), `${t} insert`);
    no(await ali.call("PATCH", `${t}?session_id=eq.${s}`, row), `${t} patch`);
    no(await ali.call("DELETE", `${t}?session_id=eq.${s}`), `${t} delete`);
  }
  assert.equal(yes(await eve.get(`bench_ops?session_id=eq.${s}`), "log").length, 0);
  assert.equal(yes(await omar.get(`bench_ops?session_id=eq.${s}`), "log").length, 3);
  no(await ali.rpc("create_session", { p_id: uuid(), p_title: "Empty" }), "only with a circuit");
  no(await eve.rpc("create_bench", start(s, "Mine")), "take over");
  // a role that is taken away is gone with the next request, without signing in again
  yes(await ali.rpc("set_session_role", { p_session: s, p_user: sara.id, p_role: "viewer" }), "sara watches");
  no(await push(sara, s, op(), 3), "no longer an editor");
  assert.equal(yes(await pull(sara, s, 3, 0), "still reads").role, "viewer");
  yes(await ali.rpc("leave_session", { p_session: s, p_user: sara.id }), "remove");
  no(await pull(sara, s, 3, 0), "removed");
  assert.equal(yes(await sara.get(`bench_ops?session_id=eq.${s}`), "log").length, 0);
});

test("changes merge, conflicts are refused with what stands there, and nothing is done twice", async () => {
  const s = await made([[sara, "editor"]]);
  const [ca, cb] = [uuid(), uuid()];
  yes(await push(ali, s, [change([["knob/fg.freq", 200], cord("tr:a", "tr:b")], 1, ca)], 1), "ali");
  let r = yes(await push(sara, s, [change([["knob/fg.amp", 2]], 1, cb), change([["knob/fg.freq", 300], ["power", false]], 1, cb)], 1), "sara");
  assert.deepEqual(r.results.map((x: any) => [x.ok, x.why]), [[true, undefined], [false, "conflict"]]);
  assert.deepEqual(r.results[1].keys, [{ k: "knob/fg.freq", v: 200, by: ali.id }]);
  assert.deepEqual(r.ops.map((o: any) => [o.seq, o.by]), [[2, ali.id], [3, sara.id]], "the refused one is not in the list, not even in part");
  // decided after seeing it
  const op = change([["knob/fg.freq", 300]], 3, cb);
  r = yes(await push(sara, s, [op], 3), "again");
  assert.equal(r.results[0].seq, 4);
  r = yes(await push(sara, s, [op], 3), "the answer was lost");
  assert.deepEqual([r.results[0].ok, r.results[0].seq, r.seq], [true, 4, 4]);
  // one's own earlier changes are no conflict; the same wish is none either
  r = yes(await push(sara, s, [change([["knob/fg.freq", 301]], 2, cb)], 4), "own");
  assert.equal(r.results[0].ok, true);
  r = yes(await push(ali, s, [change([["knob/fg.freq", 301]], 2, ca)], 5), "same wish");
  assert.equal(r.results[0].ok, true);
  // something somebody removed
  yes(await push(ali, s, [change([[wireKey("tr:a", "tr:b"), null]], 6, ca)], 6), "remove");
  r = yes(await push(sara, s, [change([cord("tr:a", "tr:b", "blue")], 6, cb)], 6), "paint");
  assert.deepEqual(r.results[0].keys, [{ k: wireKey("tr:a", "tr:b"), v: null, by: ali.id }]);
  // the board
  yes(await push(ali, s, [change([["module", "breadboard"]], 7, ca)], 7), "board");
  r = yes(await push(sara, s, [change([cord("m:x", "tr:b")], 7, cb), change([cord("tr:c", "tr:b")], 7, cb)], 7), "cords");
  assert.deepEqual(r.results.map((x: any) => x.ok), [false, true]);
  assert.equal(yes(await pull(ali, s, 9, 0), "state").ops, undefined);
});

test("what is not a change of a bench is refused whole", async () => {
  const s = await made();
  const good = change([["power", false]], 1);
  const bad = [
    { ...good, id: "x" },
    { ...good, set: [] },
    { ...good, set: [["power", "off"]] },
    { ...good, set: [["power", null]] },
    { ...good, set: [["admin", true]] },
    { ...good, set: [["wire/x y", { a: 1 }]] },
    { ...good, set: [["wire/a--b", { a: "x".repeat(5000) }]] },
    { ...good, set: [["power", true, 1]] },
    { ...good, set: Array.from({ length: 1001 }, (_, i) => [`knob/k${i}`, 1]) },
    { ...good, base: "1" },
    "x",
    null,
  ];
  for (const b of bad) {
    const r = await push(ali, s, [b]);
    assert.ok(r.status === 400 || r.body.results[0].why === "bad_change", `${JSON.stringify(b)?.slice(0, 80)} ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  }
  for (const b of [[], "x", null, Array.from({ length: 51 }, () => change([["power", true]], 1))]) assert.equal((await push(ali, s, b)).status, 400);
  assert.equal(yes(await pull(ali, s), "state").seq, 1);
  assert.equal((await ali.rpc("create_bench", start(uuid(), "Bad", [["admin", true]]))).status, 400);
});

test("six people at once with the real rules: every page ends with the server's bench", async () => {
  const more = await Promise.all(["Hana", "Zaid"].map((n) => person(n)));
  const last = await person("Noor");
  const people = [ali, sara, omar, ...more, last];
  const s = await made(people.slice(1).map((p) => [p, "editor"]));
  let clashes = 0;
  const at = await Promise.all(
    people.map(async (p, i) => {
      const client = uuid();
      const first = yes(await pull(p, s), "open");
      let r: Replica = takeState(newReplica(), first.seq, first.state);
      const sync = async () => {
        const x = yes(await push(p, s, r.queue, r.seq), "push");
        if (x.state) r = takeState(r, x.seq, x.state);
        else {
          const t = takeOps(r, x.ops ?? []);
          assert.ok(!t.gap);
          r = t.r;
        }
        const y = takeVerdicts(r, x.results);
        r = y.r;
        clashes += y.clashes.length;
      };
      for (let k = 0; k < 25; k++) {
        const pick = (n: number) => (k * 7 + i * 5 + ((k * k) % 11)) % n;
        const w = cord(`tr:j${pick(3)}`, `tr:q${pick(4)}`);
        r = enqueue(r, change([k % 3 ? [`knob/k${pick(4)}`, k * 10 + i] : viewOf(r).has(w[0]) ? [w[0], null] : w], r.seq, client), 0);
        await sync();
      }
      return async () => {
        const x = yes(await pull(p, s, r.seq), "last");
        return viewOf(x.state ? takeState(r, x.seq, x.state) : takeOps(r, x.ops ?? []).r);
      };
    }),
  );
  const all = await Promise.all(at.map((f) => f()));
  const truth = new Map(JSON.parse(sql(`select jsonb_agg(jsonb_build_array(k, v)) from bench_state where session_id = '${s}' and v is not null`)) as Pair[]);
  for (const v of all) assert.equal(diff(truth, v).length, 0);
  const seqs = sql(`select count(*) || ' ' || max(seq) from bench_ops where session_id = '${s}'`).split(" ");
  assert.equal(seqs[0], seqs[1], "no number is missing or given twice");
  assert.ok(clashes > 0, "they did get into each other's way");
  // a seventh finds no place
  const v = yes(await ali.rpc("invite_to_session", { p_session: s }), "invite");
  assert.equal(yes(await eve.rpc("join_session", { p_token: v.token }), "seventh").why, "full");
});

test("comments: every member writes, the author or the owner removes, they are no part of the circuit's history", async () => {
  const s = await made([[sara, "editor"], [omar, "viewer"]]);
  const say = (p: Person, id: string, body = "The gain is too low", about: string | null = "part/U1", reading: unknown = null) => p.rpc("bench_say", { p_session: s, p_id: id, p_about: about, p_body: body, p_reading: reading });
  const c = uuid();
  yes(await say(omar, c, undefined, undefined, { text: "2.3 V", v: "c1-x" }), "a viewer");
  yes(await say(omar, c), "sent again");
  no(await say(eve, uuid()), "a stranger");
  for (const [b, a, r] of [["", null, null], ["x".repeat(2001), null, null], ["x", "part/ <b>", null], ["x", null, { text: "x".repeat(500) }]]) assert.equal((await say(ali, uuid(), b as string, a as string, r)).status, 400);
  let x = yes(await pull(ali, s, 1, 0), "pull");
  assert.deepEqual([x.comments.length, x.comments[0].by, x.comments[0].reading.text, x.seq], [1, omar.id, "2.3 V", 1]);
  no(await eve.rpc("bench_done", { p_comment: c }), "a stranger settles it");
  yes(await sara.rpc("bench_done", { p_comment: c }), "an editor settles it");
  no(await sara.rpc("bench_unsay", { p_comment: c }), "only the author or the owner removes it");
  yes(await omar.rpc("bench_unsay", { p_comment: c }), "the author");
  x = yes(await pull(ali, s, 1, x.rev), "pull");
  assert.deepEqual([x.comments.length, x.seq], [0, 1]);
});

test("ended: it can still be read, by nobody changed, and joined by nobody; then removed", async () => {
  const s = await made([[sara, "editor"]]);
  yes(await ali.rpc("end_session", { p_session: s }), "end");
  const r = yes(await push(sara, s, [change([["power", false]], 1)], 1), "push");
  assert.deepEqual([r.ended, r.results.length, r.seq], [true, 0, 1]);
  assert.ok(yes(await pull(sara, s), "read").ended_at);
  assert.equal((await sara.rpc("bench_say", { p_session: s, p_id: uuid(), p_about: null, p_body: "late" })).body.message, "ended");
  no(await sara.rpc("delete_session", { p_session: s, p_title: "Amplifier" }), "an editor deletes");
  assert.equal((await ali.rpc("delete_session", { p_session: s, p_title: "Other" })).status, 400);
  yes(await ali.rpc("delete_session", { p_session: s, p_title: "Amplifier" }), "delete");
  assert.equal(sql(`select (select count(*) from bench_state where session_id = '${s}') + (select count(*) from bench_ops where session_id = '${s}')`), "0");
  // one nobody has touched for a year is ended, and goes after the usual time
  const old = await made();
  sql(`update lab_sessions set active_at = now() - interval '366 days' where id = '${old}'; select private.purge()`);
  assert.ok(sql(`select ended_at is not null from lab_sessions where id = '${old}'`) === "t");
  sql(`update lab_sessions set ended_at = now() - interval '91 days' where id = '${old}'; select private.purge()`);
  assert.equal(sql(`select count(*) from lab_sessions where id = '${old}'`), "0");
});

test("a long absence: the whole bench instead of the changes; the log is kept within its size", async () => {
  const s = await made();
  const client = uuid();
  for (let i = 0; i < 5; i++) yes(await push(ali, s, Array.from({ length: 50 }, (_, k) => change([["knob/k", i * 50 + k]], 1, client)), 1 + i * 50), "many");
  const far = yes(await pull(ali, s, 1, 0), "far");
  assert.ok(far.state && !far.ops && far.seq === 251);
  const near = yes(await pull(ali, s, 240, 0), "near");
  assert.equal(near.ops.length, 11);
  assert.deepEqual(yes(await pull(ali, s, 251, near.rev), "nothing"), { seq: 251, rev: near.rev });
});

test("one's own data: one's benches, one's changes and comments, nobody else's", async () => {
  const s = await made([[sara, "editor"]]);
  yes(await push(sara, s, [change([["knob/sara", 5]], 1)], 1), "sara");
  yes(await push(ali, s, [change([["knob/ali", 6]], 2)], 2), "ali");
  yes(await sara.rpc("bench_say", { p_session: s, p_id: uuid(), p_about: null, p_body: "from sara" }), "say");
  const d = yes(await sara.rpc("export_my_data"), "export");
  const mine = JSON.stringify([d.sessions, d.comments]);
  assert.ok(mine.includes("knob/sara") && mine.includes("from sara") && !mine.includes("knob/ali") && !mine.includes(ali.id));
  // whoever leaves the lab takes their name along, the circuit stays for the others
  sql(`delete from auth.users where id = '${sara.id}'`);
  const x = yes(await pull(ali, s), "after");
  assert.ok(!JSON.stringify(x).includes("Sara") && x.state.some(([k]: Pair) => k === "knob/sara"));
  sara = await person("Sara");
});

// ───────────── the live line, spoken directly

function listen(p: Person, topic: string) {
  const heard: any[] = [];
  const ws = new WebSocket(`${API.replace("http", "ws")}/realtime/v1/websocket?apikey=${KEY}&vsn=1.0.0`);
  const room = `realtime:bench:${topic}`;
  let ref = 1;
  const send = (event: string, payload: unknown) => ws.send(JSON.stringify({ topic: room, event, payload, ref: String(++ref), join_ref: "1" }));
  const joined = new Promise<string>((ok, bad) => {
    ws.onopen = () => ws.send(JSON.stringify({ topic: room, event: "phx_join", payload: { config: { broadcast: { ack: true, self: false }, presence: { key: p.id, enabled: true }, private: true }, access_token: p.token }, ref: "1", join_ref: "1" }));
    ws.onmessage = (m) => {
      const x = JSON.parse(String(m.data));
      if (x.event === "phx_reply" && x.ref === "1") ok(x.payload.status);
      heard.push(x);
    };
    ws.onclose = () => ok("closed");
    setTimeout(() => bad(new Error("no answer")), 10_000).unref();
  });
  return { heard, joined, send, close: () => ws.close(), news: () => heard.filter((x) => x.event === "broadcast").map((x) => x.payload.payload) };
}
const until = async (f: () => boolean, what: string, ms = 5000) => {
  const t = Date.now();
  while (!f()) {
    if (Date.now() - t > ms) assert.fail(what);
    await new Promise((r) => setTimeout(r, 20));
  }
  return Date.now() - t;
};

test("the live line: members hear that there is something new, strangers and removed people do not, nobody can call out on it", async () => {
  const s = await made([[sara, "editor"], [omar, "viewer"]]);
  const { topic } = yes(await pull(ali, s), "topic");
  const [a, b, c] = [listen(ali, topic), listen(omar, topic), listen(eve, topic)];
  assert.deepEqual(await Promise.all([a.joined, b.joined]), ["ok", "ok"]);
  assert.notEqual(await c.joined, "ok", "a stranger who knows the name of the line");
  // who is there
  a.send("presence", { type: "presence", event: "track", payload: { u: ali.id } });
  await until(() => JSON.stringify(b.heard).includes(ali.id), "presence");
  // a member cannot pretend to be the server
  b.send("broadcast", { type: "broadcast", event: "new", payload: { seq: 999, rev: 999 } });
  yes(await push(sara, s, [change([["power", false]], 1)], 1), "push");
  const ms = await until(() => a.news().some((x) => x.seq === 2) && b.news().some((x) => x.seq === 2), "news");
  assert.ok(ms < 1000, `${ms} ms`);
  assert.ok(!JSON.stringify(a.news()).includes("power"), "what changed is not said on it");
  assert.ok(!a.news().some((x) => x.seq === 999), "only the server calls out");
  // removed: the line gets another name, which they do not learn
  yes(await ali.rpc("leave_session", { p_session: s, p_user: omar.id }), "remove");
  const now = yes(await pull(ali, s), "topic").topic;
  assert.notEqual(now, topic);
  const d = listen(omar, now);
  assert.notEqual(await d.joined, "ok");
  for (const x of [a, b, c, d]) x.close();
});
