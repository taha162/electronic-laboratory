/**
 * Keeps the long-lived half of a sign-in out of the page. The browser signs in at Supabase itself and
 * hands the refresh token over once; it is exchanged at once for a new one, which stands only in a
 * cookie that scripts cannot read. The page gets access tokens, which live an hour, and keeps them in memory.
 *   POST   take over a sign-in    PUT   a new access token    DELETE   sign out
 */
import { cookies } from "next/headers";
import { CLOUD } from "@/cloud/config";

export const dynamic = "force-dynamic";
const DAYS_30 = 30 * 24 * 3600;

const answer = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const secure = (r: Request) => (r.headers.get("x-forwarded-proto") ?? new URL(r.url).protocol).startsWith("https");
const cookieName = (r: Request) => (secure(r) ? "__Host-elab" : "elab");
/** only the lab's own page may ask: a form or a script of another site carries another origin */
const ours = (r: Request) => {
  const o = r.headers.get("origin");
  try {
    return !!o && new URL(o).host === (r.headers.get("x-forwarded-host") ?? r.headers.get("host"));
  } catch {
    return false;
  }
};

const auth = (path: string, body: unknown, token?: string) =>
  fetch(`${CLOUD!.url}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: CLOUD!.key, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

async function keep(r: Request, refresh: string, stay: boolean) {
  (await cookies()).set(cookieName(r), `${stay ? "s" : "t"}.${refresh}`, { httpOnly: true, secure: secure(r), sameSite: "strict", path: "/", ...(stay ? { maxAge: DAYS_30 } : {}) });
}
const forget = async (r: Request) => (await cookies()).set(cookieName(r), "", { httpOnly: true, secure: secure(r), sameSite: "strict", path: "/", maxAge: 0 });

/** a refresh token for a new pair; null = it is no longer good */
async function exchange(r: Request, refresh: string, stay: boolean) {
  const x = await auth("token?grant_type=refresh_token", { refresh_token: refresh });
  if (x.status >= 500 || x.status === 429) throw new Error(`auth ${x.status}`);
  const b = x.ok ? await x.json() : null;
  if (typeof b?.refresh_token !== "string" || typeof b.access_token !== "string") return null;
  await keep(r, b.refresh_token, stay);
  return { token: b.access_token as string, expires: Number(b.expires_in) || 3600, id: String(b.user?.id ?? ""), email: String(b.user?.email ?? "") };
}

async function handle(r: Request, what: "take" | "renew" | "end") {
  if (!CLOUD) return answer(404, { why: "off" });
  if (!ours(r)) return answer(403, { why: "origin" });
  try {
    if (what === "take") {
      const b = await r.json().catch(() => null);
      if (typeof b?.refresh !== "string" || b.refresh.length > 4000) return answer(400, { why: "bad" });
      const s = await exchange(r, b.refresh, b.stay === true);
      return s ? answer(200, s) : answer(401, { why: "out" });
    }
    const [, stay, refresh] = /^([st])\.(.+)$/.exec((await cookies()).get(cookieName(r))?.value ?? "") ?? [];
    // nobody is signed in: that is an answer, not an error
    if (!refresh) return answer(200, null);
    if (what === "renew") {
      const s = await exchange(r, refresh, stay === "s");
      if (!s) await forget(r);
      return answer(200, s);
    }
    // the cookie goes in any case; the server is told as well, so that a copy of it is worth nothing
    const s = await exchange(r, refresh, false).catch(() => null);
    await forget(r);
    const told = !!s && (await auth("logout?scope=local", {}, s.token).then((x) => x.ok, () => false));
    return answer(200, { told });
  } catch {
    // the service does not answer: the cookie stays, the lab goes on without it
    return answer(503, { why: "away" });
  }
}
export const POST = (r: Request) => handle(r, "take");
export const PUT = (r: Request) => handle(r, "renew");
export const DELETE = (r: Request) => handle(r, "end");
