/** Talks to the backend for whoever is signed in. No texts and no interface here. */
import { CLOUD } from "./config";

/**
 * away = no connection or no answer; out = not (or no longer) signed in; denied = not allowed;
 * wait = too many requests; anything else is the reason the server gave
 */
export class CloudError extends Error {
  constructor(readonly why: string) {
    super(why);
  }
}
export const whyOf = (e: unknown) => (e instanceof CloudError ? e.why : "broken");

export interface Login {
  token: string;
  /** seconds */
  expires: number;
  id: string;
  email: string;
}
let now: { token: string; until: number; id: string } | null = null;
let onOut: () => void = () => {};
/** what happens when the server no longer knows this sign-in */
export const whenOut = (f: () => void) => void (onOut = f);

async function ask(url: string, init: RequestInit): Promise<{ status: number; body: any }> {
  let r: Response;
  try {
    r = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(12000) });
  } catch {
    throw new CloudError("away");
  }
  if (r.status === 429) {
    // too many mails is another matter than too many tries, and lasts longer
    const b = await r.json().catch(() => null);
    throw new CloudError(b?.error_code === "over_email_send_rate_limit" ? b.error_code : "wait");
  }
  if (r.status >= 500) throw new CloudError("away");
  const t = await r.text();
  try {
    return { status: r.status, body: t ? JSON.parse(t) : null };
  } catch {
    // a sign-in page of a network, a maintenance page
    throw new CloudError("away");
  }
}

const own = (method: string, body?: unknown) => ask("/api/session", { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const taken = (r: { status: number; body: any }): Login => {
  if (r.status === 401 || (r.status === 200 && !r.body)) throw new CloudError("out");
  if (r.status !== 200) throw new CloudError("away");
  const s = r.body as Login;
  // a minute early, for clocks and slow answers
  now = { token: s.token, until: Date.now() + (s.expires - 60) * 1000, id: s.id };
  return s;
};
let renewing: Promise<Login> | null = null;
/** a fresh access token from the cookie; several askers share one request */
export const renew = (): Promise<Login> => (renewing ??= own("PUT").then(taken).finally(() => (renewing = null)));

/** the account that is signed in in this browser */
export const whoIs = async (): Promise<string> => (now && Date.now() < now.until ? now.id : (await renew()).id);

/** for the live connection of a shared bench; everything else signs its own requests */
export async function token(): Promise<string> {
  if (now && Date.now() < now.until) return now.token;
  try {
    return (await renew()).token;
  } catch (e) {
    if (whyOf(e) === "out") (now = null), onOut();
    throw e;
  }
}

async function rest(method: string, path: string, body?: unknown): Promise<any> {
  if (!CLOUD) throw new CloudError("off");
  for (let again = false; ; again = true) {
    const { status, body: b } = await ask(`${CLOUD.url}/rest/v1/${path}`, {
      method,
      headers: { apikey: CLOUD.key, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (status < 300) return b;
    if (status === 401 && !again) {
      now = null;
      continue;
    }
    if (status === 401) throw new CloudError("out");
    if (status === 403) throw new CloudError("denied");
    // reasons the database gives are single words; anything else is a fault of ours
    throw new CloudError(/^[a-z_]{2,30}$/.test(b?.message ?? "") ? b.message : "broken");
  }
}
/** has the lab's own server mark a hand-in; false = not now, it is marked when somebody opens it */
export async function mark(submission: string, again = false): Promise<boolean> {
  try {
    const r = await fetch("/api/grade", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ submission, again }), signal: AbortSignal.timeout(60_000) });
    return r.ok;
  } catch {
    return false;
  }
}
export const rpc = <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => rest("POST", `rpc/${fn}`, args);
export const read = <T>(path: string): Promise<T> => rest("GET", path);
export const change = (path: string, body: unknown): Promise<void> => rest("PATCH", path, body);
export const remove = (path: string): Promise<void> => rest("DELETE", path);

// ───────────── signing in: at the service itself, so that no password passes through the lab's server

async function auth(path: string, body: unknown, o: { method?: string; token?: string } = {}): Promise<any> {
  if (!CLOUD) throw new CloudError("off");
  const { status, body: b } = await ask(`${CLOUD.url}/auth/v1/${path}`, {
    method: o.method ?? "POST",
    headers: { apikey: CLOUD.key, "Content-Type": "application/json", ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (status >= 300) throw new CloudError(String(b?.error_code ?? b?.code ?? "broken"));
  return b;
}
const take = async (s: { refresh_token?: string }, stay: boolean) => taken(await own("POST", { refresh: s.refresh_token, stay }));

export const signIn = async (email: string, password: string, stay: boolean) => take(await auth("token?grant_type=password", { email, password }), stay);
/** the account exists after the code from the mail was entered */
export const signUp = async (email: string, password: string, name: string): Promise<void> => void (await auth("signup", { email, password, data: { name } }));
export const sendAgain = async (email: string): Promise<void> => void (await auth("resend", { type: "signup", email }));
export const forgot = async (email: string): Promise<void> => void (await auth("recover", { email }));
export const confirm = async (email: string, code: string, stay: boolean) => take(await auth("verify", { type: "signup", email, token: code }), stay);
/** a code opens once; if the password is then refused, another one can be tried with what it opened */
let opened: { key: string; s: { access_token: string; refresh_token: string } } | null = null;
/** a new password with the code from the mail; whoever is signed in elsewhere is signed out */
export async function newPassword(email: string, code: string, password: string, stay: boolean): Promise<Login> {
  const key = `${email} ${code}`;
  if (opened?.key !== key) opened = { key, s: await auth("verify", { type: "recovery", email, token: code }) };
  const { s } = opened;
  await auth("user", { password }, { method: "PUT", token: s.access_token });
  await auth("logout?scope=others", {}, { token: s.access_token }).catch(() => {});
  opened = null;
  return take(s, stay);
}
/** another tab signed out: this one forgets its token too */
export const drop = () => void (now = null);
export async function signOut(): Promise<void> {
  now = null;
  const r = await own("DELETE");
  if (r.status !== 200) throw new CloudError("away");
}
