/** The client of the backend, against answers made up here: what the lab does when the network misbehaves. */
import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";

type Answer = { status: number; body?: unknown } | "dead";
let api: typeof import("../src/cloud/api");
let calls: string[] = [];
let give: (path: string, method: string) => Answer;
const login = (token = "t1", expires = 3600) => ({ status: 200, body: { token, expires, id: "u", email: "a@b.cd" } });

before(async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://cloud.test";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "public";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const path = String(url).replace("https://cloud.test", "");
    calls.push(`${init.method} ${path}`);
    await new Promise((r) => setTimeout(r, 1));
    const a = give(path, init.method!);
    if (a === "dead") throw new TypeError("Failed to fetch");
    return new Response(typeof a.body === "string" ? a.body : a.body === undefined ? "" : JSON.stringify(a.body), { status: a.status });
  }) as typeof fetch;
  api = await import("../src/cloud/api");
});
beforeEach(() => {
  api.drop();
  api.whenOut(() => {});
  calls = [];
});
const why = (p: Promise<unknown>) => p.then(() => "fine", api.whyOf);

test("several questions at once share one renewal, and the token is used until it runs out", async () => {
  give = (p) => (p === "/api/session" ? login() : { status: 200, body: [] });
  await Promise.all([api.read("a"), api.read("b"), api.read("c")]);
  await api.read("d");
  assert.equal(calls.filter((c) => c.includes("session")).length, 1);
  api.drop();
  give = (p) => (p === "/api/session" ? login("t", 30) : { status: 200, body: [] });
  await api.read("e");
  await api.read("f");
  assert.equal(calls.filter((c) => c.includes("session")).length, 3, "a token about to run out is not relied on");
});

test("a refused token is renewed once, not for ever", async () => {
  let n = 0;
  give = (p) => (p === "/api/session" ? login(`t${++n}`) : n < 2 ? { status: 401, body: {} } : { status: 200, body: [1] });
  assert.deepEqual(await api.read("a"), [1]);
  give = (p) => (p === "/api/session" ? login() : { status: 401, body: {} });
  calls = [];
  assert.equal(await why(api.read("a")), "out");
  assert.equal(calls.filter((c) => c.includes("/rest/")).length, 2);
});

test("a sign-in that ended is told once; no network is not taken for it", async () => {
  let out = 0;
  api.whenOut(() => void out++);
  give = () => ({ status: 200, body: null });
  assert.equal(await why(api.read("a")), "out");
  assert.equal(out, 1);
  for (const a of ["dead", { status: 503, body: { why: "away" } }, { status: 200, body: "<html>Welcome to the hotel</html>" }] as Answer[]) {
    give = () => a;
    assert.equal(await why(api.read("a")), "away");
  }
  assert.equal(out, 1);
});

test("reasons come through as single words, and nothing else does", async () => {
  const say = (status: number, body: unknown) => (give = (p) => (p === "/api/session" ? login() : { status, body }));
  say(400, { message: "last_instructor" });
  assert.equal(await why(api.rpc("x")), "last_instructor");
  say(400, { message: 'duplicate key value violates "users_pkey"' });
  assert.equal(await why(api.rpc("x")), "broken");
  say(403, { message: "not_allowed" });
  assert.equal(await why(api.rpc("x")), "denied");
  say(429, {});
  assert.equal(await why(api.rpc("x")), "wait");
  say(429, { error_code: "over_email_send_rate_limit" });
  assert.equal(await why(api.forgot("a@b.cd")), "over_email_send_rate_limit");
  say(400, { error_code: "invalid_credentials" });
  assert.equal(await why(api.signIn("a@b.cd", "x", false)), "invalid_credentials");
});

test("a code from the mail survives a refused password", async () => {
  let tries = 0;
  give = (p) => (p === "/api/session" ? login() : p.includes("verify") ? { status: 200, body: { access_token: "a", refresh_token: "r" } } : p.includes("/user") ? (tries++ ? { status: 200, body: {} } : { status: 422, body: { error_code: "weak_password" } }) : { status: 204 });
  assert.equal(await why(api.newPassword("a@b.cd", "123456", "short", false)), "weak_password");
  assert.equal((await api.newPassword("a@b.cd", "123456", "long enough", false)).id, "u");
  assert.equal(calls.filter((c) => c.includes("verify")).length, 1);
  assert.ok(calls.some((c) => c.includes("logout?scope=others")));
});

test("signing out without a network is said to have failed, not pretended", async () => {
  give = () => "dead";
  assert.equal(await why(api.signOut()), "away");
});
