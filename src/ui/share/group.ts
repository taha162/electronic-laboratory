/**
 * The bench of a group that works on an assignment. The circuit is common; what a student writes down
 * for the assignment is their own: it is kept here, on their device, and leaves it only when they hand in.
 */
import { readTaskRecord, type TaskRecord } from "@/assign/record";
import { readSpec } from "@/assign/spec";
import { dueOf, specOf } from "@/cloud/task";
import { readSnapshot } from "@/store/saved";
import type { Info } from "./store";

const KEPT = "mosul-elab-group:";
const MOST = 12;
interface Kept {
  at: number;
  task: TaskRecord;
}
const read = (k: string): Kept | null => {
  try {
    const x = JSON.parse(localStorage.getItem(k)!);
    const task = readTaskRecord(x.task, readSpec, readSnapshot);
    return task && { at: +x.at || 0, task };
  } catch {
    return null;
  }
};
export function keepRecord(user: string, session: string, task: TaskRecord | null) {
  if (!task || task.user !== user) return;
  try {
    localStorage.setItem(`${KEPT}${user}:${session}`, JSON.stringify({ at: Date.now(), task } satisfies Kept));
    // the oldest make room
    const all = Object.keys(localStorage).filter((k) => k.startsWith(KEPT));
    if (all.length > MOST) for (const [k] of all.map((k) => [k, read(k)?.at ?? 0] as const).sort((a, b) => a[1] - b[1]).slice(0, all.length - MOST)) localStorage.removeItem(k);
  } catch {}
}
/**
 * One's own record for the assignment of this bench: the one that stands on one's own bench, or as it was
 * left here. After a reload in the middle of the work (`again`) the one from here is the newer.
 */
export async function recordOf(info: Pick<Info, "id" | "assignment" | "assignment_n" | "course">, user: string, own: TaskRecord | null, again: boolean): Promise<TaskRecord | null> {
  if (!info.assignment || !info.course) return null;
  const mine = (t: TaskRecord | null | undefined) => (t?.id === info.assignment && t?.user === user ? t : null);
  const here = mine(read(`${KEPT}${user}:${info.id}`)?.task),
    there = mine(own);
  const was = again ? (here ?? there) : (there ?? here);
  const n = info.assignment_n ?? was?.n ?? 1;
  if (was && was.n >= n) return was;
  // the requirements the group works by; without them the bench is still a bench
  try {
    const [spec, due] = await Promise.all([specOf(info.assignment, n), dueOf(info.assignment)]);
    return { answers: {}, readings: {}, used: [], ...was, id: info.assignment, n, course: info.course, user, due, spec };
  } catch {
    return was;
  }
}
