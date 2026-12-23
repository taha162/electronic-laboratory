/**
 * People for the tests of the backend: real accounts of the local Supabase (`npx supabase start`), who
 * call its API directly, as somebody would who does not use the interface. Nothing here is mocked.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

export const API = process.env.SUPABASE_TEST_URL ?? "http://127.0.0.1:54321";
const MAIL = process.env.SUPABASE_TEST_MAIL ?? "http://127.0.0.1:54324";
const DB = process.env.SUPABASE_TEST_DB ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
// the key every local copy of Supabase starts with; it opens nothing by itself
export const KEY = process.env.SUPABASE_TEST_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(`${API}/`) || !/@(127\.0\.0\.1|localhost)[:/]/.test(DB)) throw new Error("These tests create and delete accounts. They run against a local copy only.");

export interface Answer {
  status: number;
  body: any;
}
export async function call(method: string, path: string, o: { token?: string; body?: unknown; prefer?: string } = {}): Promise<Answer> {
  const r = await fetch(API + path, {
    method,
    headers: { apikey: KEY, "Content-Type": "application/json", ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}), ...(o.prefer ? { Prefer: o.prefer } : {}) },
    body: o.body === undefined ? undefined : JSON.stringify(o.body),
  });
  const t = await r.text();
  let body: unknown = t;
  try {
    body = t ? JSON.parse(t) : null;
  } catch {}
  return { status: r.status, body };
}
/** what only the owner of the server can do */
export const sql = (q: string): string => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-qAt1", "-f", "-"], { input: q, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();

/** the six digits in the newest mail to an address */
export async function mailCode(email: string): Promise<string> {
  for (let k = 0; k < 40; k++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const m = list.messages?.[0]?.Subject.match(/^\d{6}/);
    if (m) return m[0];
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no mail for ${email}`);
}

export interface Person {
  id: string;
  email: string;
  name: string;
  token: string;
  refresh: string;
  rpc(fn: string, args?: Record<string, unknown>): Promise<Answer>;
  get(path: string): Promise<Answer>;
  call(method: string, path: string, body?: unknown): Promise<Answer>;
}
export const PASSWORD = "correct horse 42";
export const asPerson = (x: Omit<Person, "rpc" | "get" | "call">): Person => ({
  ...x,
  rpc: (fn, args = {}) => call("POST", `/rest/v1/rpc/${fn}`, { token: x.token, body: args }),
  get: (path) => call("GET", `/rest/v1/${path}`, { token: x.token }),
  call: (method, path, body) => call(method, `/rest/v1/${path}`, { token: x.token, body, prefer: "return=representation" }),
});
/** signs up, reads the code from the mail, confirms it */
export async function person(name: string, role: "student" | "instructor" | "admin" = "student", meta: Record<string, unknown> = {}): Promise<Person> {
  const email = `${name.toLowerCase().replace(/[^a-z]/g, "")}.${randomUUID().slice(0, 8)}@example.test`;
  const up = await call("POST", "/auth/v1/signup", { body: { email, password: PASSWORD, data: { name, ...meta } } });
  if (up.status !== 200) throw new Error(`signup ${up.status} ${JSON.stringify(up.body)}`);
  const v = await call("POST", "/auth/v1/verify", { body: { type: "signup", email, token: await mailCode(email) } });
  if (v.status !== 200) throw new Error(`verify ${v.status} ${JSON.stringify(v.body)}`);
  // for the tests roles are set on the server; the way through the API has tests of its own
  if (role !== "student") sql(`update public.user_roles set role = '${role}' where user_id = '${v.body.user.id}'`);
  return asPerson({ id: v.body.user.id, email, name, token: v.body.access_token, refresh: v.body.refresh_token });
}
export const uuid = () => randomUUID();
/** The key of the marking service on this local copy. It is the same for every suite, so that they can run side by side. */
export function graderKey(): string {
  const k = "grader_of_this_local_copy_only";
  sql(`insert into private.grader (hash) values (sha256(convert_to('${k}', 'utf8'))) on conflict (one) do update set hash = excluded.hash`);
  return k;
}
/** a shared bench with almost nothing on it */
export const start = (id: string, title: string, state: [string, unknown][] = [["module", "kl23001"], ["power", true]]) => ({ p_id: id, p_title: title, p_course: null, p_experiment: null, p_client: uuid(), p_state: state });
