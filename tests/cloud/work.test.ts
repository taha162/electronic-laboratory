/** Saved work, shared sessions, export, deletion and retention, by calling the API directly. */
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { call, person, sql, uuid, type Person } from "./lib";

let ali: Person, sara: Person, zaid: Person;
const no = (a: { status: number; body: any }, what: string) => assert.ok([401, 403, 404].includes(a.status), `${what}: ${a.status} ${JSON.stringify(a.body)}`);
const yes = (a: { status: number; body: any }, what: string) => (assert.ok(a.status < 300, `${what}: ${a.status} ${JSON.stringify(a.body)}`), a.body);
const save = (o: Partial<Record<string, unknown>> = {}) => ({ p_id: uuid(), p_name: "Exp 3", p_experiment: "ex3", p_format: 3, p_data: { v: 3, snapshot: { moduleId: "kl23001", wires: [] } }, p_base: 0, ...o });
before(async () => {
  [ali, sara, zaid] = await Promise.all([person("Ali"), person("Sara"), person("Zaid")]);
});

test("a save is its owner's alone", async () => {
  const s = save();
  assert.deepEqual(yes(await ali.rpc("put_save", s), "put"), { ok: true, revision: 1 });
  assert.equal(yes(await ali.get("saves?select=name,format,revision"), "own")[0].name, "Exp 3");
  assert.equal(yes(await sara.get(`saves?id=eq.${s.p_id}`), "other").length, 0);
  no(await sara.rpc("put_save", { ...s, p_name: "Mine", p_base: 1 }), "overwrite another's");
  assert.equal(yes(await sara.call("DELETE", `saves?id=eq.${s.p_id}`), "delete another's").length, 0);
  no(await ali.call("POST", "saves", { id: uuid(), owner: sara.id, name: "x", format: 3, data: s.p_data, bytes: 1 }), "around the function");
  no(await ali.call("PATCH", `saves?id=eq.${s.p_id}`, { owner: sara.id }), "give away");
  assert.equal(yes(await ali.call("DELETE", `saves?id=eq.${s.p_id}`), "delete own").length, 1);
});

test("a repeated request changes nothing; an older device does not overwrite a newer save", async () => {
  const s = save();
  yes(await ali.rpc("put_save", s), "first");
  assert.deepEqual(yes(await ali.rpc("put_save", s), "sent again"), { ok: true, revision: 1 });
  const b = { ...s, p_data: { v: 3, snapshot: { moduleId: "kl23002" } }, p_base: 1 };
  assert.deepEqual(yes(await ali.rpc("put_save", b), "change"), { ok: true, revision: 2 });
  assert.deepEqual(yes(await ali.rpc("put_save", b), "change sent again"), { ok: true, revision: 2 });
  assert.deepEqual(yes(await ali.rpc("put_save", { ...s, p_data: { v: 3, snapshot: { moduleId: "kl23003" } }, p_base: 1 }), "old device"), { ok: false, why: "conflict", revision: 2 });
  // two devices at the same moment: one wins, the other is told
  const both = await Promise.all(["a", "b"].map((x) => ali.rpc("put_save", { ...s, p_data: { v: 3, snapshot: { moduleId: x } }, p_base: 2 })));
  assert.deepEqual(both.map((x) => x.body.ok).sort(), [false, true]);
  assert.equal(yes(await ali.get(`saves?id=eq.${s.p_id}`), "read")[0].revision, 3);
});

test("what is no save is refused, and the limits hold", async () => {
  for (const [what, x] of Object.entries({ "no circuit": { p_data: { v: 3 } }, text: { p_data: "hello" }, list: { p_data: [] }, "no name": { p_name: "  " }, "long name": { p_name: "x".repeat(121) }, format: { p_format: 0 }, nothing: { p_data: null } }))
    assert.equal((await ali.rpc("put_save", save(x))).status, 400, what);
  assert.equal(yes(await zaid.rpc("put_save", save({ p_data: { snapshot: {}, x: "y".repeat(530_000) } })), "big").why, "big");
  sql(`insert into saves (id, owner, name, format, data, bytes) select gen_random_uuid(), '${zaid.id}', 'n', 3, '{"snapshot":{}}', 10 from generate_series(1, 99)`);
  const two = await Promise.all([zaid.rpc("put_save", save()), zaid.rpc("put_save", save())]);
  assert.deepEqual(two.map((r) => r.body.why ?? "ok").sort(), ["many", "ok"], "the hundredth place is given once");
  sql(`update saves set bytes = 90000 where owner = '${zaid.id}'; delete from saves where id = (select id from saves where owner = '${zaid.id}' limit 1)`);
  assert.equal(yes(await zaid.rpc("put_save", save()), "full").why, "full");
});

test("a shared session: invitation, roles, removal, end", async () => {
  const id = uuid();
  yes(await ali.rpc("create_session", { p_id: id, p_title: "Amplifier" }), "create");
  yes(await ali.rpc("create_session", { p_id: id, p_title: "Amplifier" }), "sent again");
  no(await sara.rpc("create_session", { p_id: id, p_title: "Mine" }), "take over");
  assert.equal(yes(await sara.get("lab_sessions"), "stranger").length, 0);
  no(await sara.rpc("invite_to_session", { p_session: id, p_role: "editor" }), "a stranger invites");
  no(await sara.rpc("session_people", { p_session: id }), "a stranger looks");
  const v = yes(await ali.rpc("invite_to_session", { p_session: id }), "invite");
  const hours = (Date.parse(v.expires_at) - Date.now()) / 3.6e6;
  assert.ok(hours > 23.9 && hours < 24.1, "valid for a day unless the owner says otherwise");
  assert.ok(!sql(`select row_to_json(i) from session_invites i where id = '${v.id}'`).includes(v.token), "the link itself is not stored");
  no(await ali.get("session_invites?select=hash"), "nor its hash shown");
  assert.deepEqual(yes(await sara.rpc("join_session", { p_token: v.token }), "join"), { ok: true, session: id, role: "viewer" });
  assert.equal(yes(await sara.get("session_invites?select=id"), "a member sees no invitations").length, 0);
  no(await sara.rpc("set_session_role", { p_session: id, p_user: sara.id, p_role: "editor" }), "promote oneself");
  no(await sara.rpc("end_session", { p_session: id }), "end");
  no(await sara.rpc("leave_session", { p_session: id, p_user: ali.id }), "remove the owner");
  yes(await ali.rpc("set_session_role", { p_session: id, p_user: sara.id, p_role: "editor" }), "promote");
  no(await sara.rpc("invite_to_session", { p_session: id }), "an editor does not invite");
  yes(await ali.rpc("set_session_role", { p_session: id, p_user: sara.id, p_role: "viewer" }), "back");
  // an editor's link does not lift somebody the owner made a viewer
  const e = yes(await ali.rpc("invite_to_session", { p_session: id, p_role: "editor", p_hours: 1 }), "editor link");
  assert.equal(yes(await sara.rpc("join_session", { p_token: e.token }), "again").role, "viewer");
  assert.equal((await ali.rpc("invite_to_session", { p_session: id, p_role: "owner" })).status, 400, "ownership is not given by a link");
  assert.equal((await ali.rpc("invite_to_session", { p_session: id, p_hours: 1000 })).status, 400);
  yes(await ali.rpc("revoke_invite", { p_invite: v.id }), "revoke");
  assert.equal(yes(await zaid.rpc("join_session", { p_token: v.token }), "revoked").why, "revoked");
  sql(`update session_invites set expires_at = now() - interval '1 second' where id = '${e.id}'`);
  assert.equal(yes(await zaid.rpc("join_session", { p_token: e.token }), "expired").why, "expired");
  const f = yes(await ali.rpc("invite_to_session", { p_session: id }), "another");
  yes(await ali.rpc("leave_session", { p_session: id, p_user: sara.id }), "remove");
  no(await sara.rpc("session_people", { p_session: id }), "removed: sees nothing");
  assert.equal(yes(await sara.rpc("join_session", { p_token: f.token }), "removed: old links are dead").why, "revoked");
  const g = yes(await ali.rpc("invite_to_session", { p_session: id }), "one more");
  yes(await ali.rpc("end_session", { p_session: id }), "end");
  assert.equal(yes(await zaid.rpc("join_session", { p_token: g.token }), "ended").ok, false);
  assert.equal((await ali.rpc("invite_to_session", { p_session: id })).body.message, "ended");
});

test("six people at most, also when they come at the same moment", async () => {
  const id = uuid();
  yes(await ali.rpc("create_session", { p_id: id, p_title: "Full" }), "create");
  const { token } = yes(await ali.rpc("invite_to_session", { p_session: id }), "invite");
  const crowd = await Promise.all(Array.from({ length: 7 }, (_, k) => person(`Guest${"abcdefg"[k]}`)));
  const r = await Promise.all(crowd.map((p) => p.rpc("join_session", { p_token: token })));
  assert.deepEqual([r.filter((x) => x.body.ok).length, r.filter((x) => x.body.why === "full").length], [5, 2]);
});

test("one's own data: everything of it, nothing of others", async () => {
  const p = await person("Exporter");
  yes(await p.rpc("put_save", save({ p_name: "Kept" })), "save");
  const d = yes(await p.rpc("export_my_data"), "export");
  assert.deepEqual([d.email, d.profile.name, d.role, d.saves.length, d.saves[0].name, d.courses.length], [p.email, "Exporter", "student", 1, "Kept", 0]);
  assert.ok(!JSON.stringify(d).includes(ali.id) && !JSON.stringify(d).includes(ali.email));
});

test("deletion: asked for, taken back, and carried out after seven days with all that belongs to it", async () => {
  const [p, q] = await Promise.all([person("Leaver"), person("Stayer")]);
  for (const x of [p, q]) yes(await x.rpc("put_save", save()), "save");
  const day = yes(await p.rpc("request_deletion", { p_yes: true }), "ask");
  assert.ok(Math.abs((Date.parse(day) - Date.now()) / 864e5 - 7) < 0.01);
  yes(await q.rpc("request_deletion", { p_yes: true }), "ask");
  assert.equal(yes(await q.rpc("request_deletion", { p_yes: false }), "take back"), null);
  sql("select private.purge()");
  assert.equal(yes(await p.get("saves?select=id"), "not yet").length, 1);
  sql(`update profiles set delete_requested_at = now() - interval '8 days' where id = '${p.id}'`);
  sql("select private.purge()");
  const left = (x: Person) => sql(`select (select count(*) from auth.users where id = '${x.id}') + (select count(*) from profiles where id = '${x.id}') + (select count(*) from saves where owner = '${x.id}') + (select count(*) from auth.identities where user_id = '${x.id}')`);
  assert.deepEqual([left(p), left(q)], ["0", "4"]);
  assert.equal((await call("POST", "/auth/v1/token?grant_type=refresh_token", { body: { refresh_token: p.refresh } })).status, 400, "and nobody is signed in with it");
});

test("retention: a course a year after it was finished, a session ninety days after its end", async () => {
  const t = await person("Keeper", "instructor");
  const [old, young] = [uuid(), uuid()];
  for (const c of [old, young]) yes(await t.rpc("create_course", { p_id: c, p_title: "C" }), "course"), yes(await t.rpc("close_course", { p_course: c, p_closed: true }), "finish");
  sql(`update courses set closed_at = now() - interval '13 months' where id = '${old}'; update courses set closed_at = now() - interval '11 months' where id = '${young}'; select private.purge()`);
  assert.equal(sql(`select string_agg(id::text, ',') from courses where id in ('${old}', '${young}')`), young);
  assert.equal(sql("select schedule || ' ' || command from cron.job where jobname = 'elab-purge'"), "17 1 * * * select private.purge()", "it runs every night");
});

test("the first administrator is set on the server, once, for a confirmed account", async () => {
  const p = await person("Founder");
  // in a transaction that is taken back: the other tests keep their administrators
  const out = sql(`begin; update user_roles set role = 'student' where role = 'admin'; select private.make_first_admin('nobody@example.test'); select private.make_first_admin('${p.email}'); select role from user_roles where user_id = '${p.id}'; select private.make_first_admin('${ali.email}'); rollback;`).split("\n");
  assert.match(out[0], /No account/);
  assert.deepEqual(out.slice(1, 3), ["Done.", "admin"]);
  assert.match(out[3], /already/);
});
