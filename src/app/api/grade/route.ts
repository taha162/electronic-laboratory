/**
 * Marks one hand-in. The page only says which one; the circuit, the requirements and the reference
 * come from the database, the values from the solver that runs here, and the result goes back to the
 * database with a key that only this server has. The database decides whether the caller may ask.
 */
import { grade, unreadable, type Graded, type Solve } from "@/assign/grade";
import { handedOf, readSubmission } from "@/assign/handed";
import { readKey, readSpec } from "@/assign/spec";
import { CLOUD } from "@/cloud/config";
import { requestFor } from "@/lab/netlist";
import { runSimulation } from "@/sim/solver";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
/** for one circuit, and for all circuits of one hand-in (ms) */
const ONE = 8_000,
  ALL = 40_000;

const answer = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(r: Request) {
  const key = process.env.LAB_GRADER_KEY?.trim();
  if (!CLOUD) return answer(404, { why: "off" });
  if (!key) return answer(503, { why: "no_grader" });
  const token = r.headers.get("authorization") ?? "";
  const b = await r.json().catch(() => null);
  if (!/^Bearer \S+$/.test(token) || typeof b?.submission !== "string" || !/^[0-9a-f-]{36}$/i.test(b.submission)) return answer(400, { why: "bad" });
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const x = await fetch(`${CLOUD!.url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: CLOUD!.key, Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({ p_key: key, p_submission: b.submission, p_again: b.again === true, ...args }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const t = await x.text();
    return { status: x.status, body: t ? JSON.parse(t) : null };
  };
  try {
    const got = await rpc("grade_take", {});
    if (got.status === 401 || got.status === 403) return answer(got.status, { why: got.status === 401 ? "out" : "denied" });
    if (got.status >= 300) return answer(503, { why: "away" });
    if (got.body.done) return answer(200, { done: true });
    const spec = readSpec(got.body.spec);
    if (!spec) return answer(422, { why: "newer" });
    const until = Date.now() + ALL;
    const solve: Solve = async (c, tdiv) => {
      const left = until - Date.now();
      if (left < 200) return "slow";
      const x = runSimulation({ ...requestFor(c, tdiv, 1), maxMs: Math.min(ONE, left) });
      return x.code === "timeout" ? "slow" : x;
    };
    const work = readSubmission(got.body.data);
    const result: Graded = work ? await grade(spec, readKey(got.body.key), handedOf(work), solve) : unreadable(spec);
    const put = await rpc("grade_put", { p_result: result });
    return put.status < 300 ? answer(200, { done: true }) : answer(503, { why: "away" });
  } catch {
    // it stays unmarked, and is marked when somebody opens it
    return answer(503, { why: "away" });
  }
}
