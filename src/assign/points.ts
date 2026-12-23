/** How the marks by rules and by a person come together. The database counts the same way (private.final_of); a test holds the two together. */
import type { Graded } from "./grade";
import type { Task } from "./spec";

export interface GradeRow {
  auto?: Graded | null;
  manual?: Record<string, number>;
  /** the instructor counts the marks by rules although something was not allowed */
  accepted?: boolean;
}
/** null = still to be decided by a person, or not marked yet */
export function pointsOf(t: Pick<Task, "id" | "kind">, g: GradeRow): number | null {
  const own = g.manual?.[t.id];
  if (own !== undefined) return own;
  if (t.kind === "answer" || t.kind === "review" || !g.auto) return null;
  if (g.auto.breaches.length && !g.accepted) return 0;
  return g.auto.marks.find((m) => m.id === t.id)?.points ?? null;
}
export function finalOf(tasks: Pick<Task, "id" | "kind">[], g: GradeRow): number | null {
  let sum = 0;
  for (const t of tasks) {
    const p = pointsOf(t, g);
    if (p === null) return null;
    sum += p;
  }
  return +sum.toFixed(2);
}
