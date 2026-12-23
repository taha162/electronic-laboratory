/**
 * The instructor's overview, worked out from the rows of a course: nothing here is estimated, and
 * where there is nothing to count the answer is null, never 0. The rules for "struggle" and
 * "may need support" are fixed numbers that the page states beside its lists.
 */
export interface Person {
  id: string;
  name: string;
  student_no: string;
  grp: string;
  joined_at: string;
}
export interface TaskRow {
  id: string;
  text: string;
  kind: string;
  points: number;
}
export interface AssignmentRow {
  id: string;
  title: string;
  status: "draft" | "published" | "closed";
  version: number;
  due_at: string | null;
  attempts: number | null;
  results: "now" | "released";
  created_at: string;
  points: number | null;
  experiment: string | null;
  /** the draft differs from what is published */
  changed: boolean;
  tasks: TaskRow[];
}
export interface SentRow {
  id: string;
  assignment: string;
  n: number;
  user: string;
  attempt: number;
  sent_at: string;
  late: boolean;
  points: number;
  marked: boolean;
  breaches: number;
  accepted: boolean;
  final: number | null;
  released_at: string | null;
  /** the shared bench it was made on */
  session: string | null;
  /** by task; null = to be decided by a person */
  marks: Record<string, number | null>;
}
export interface Board {
  now: string;
  people: Person[];
  assignments: AssignmentRow[];
  sent: SentRow[];
}

/** what counts of a student's attempts: the best finished mark; while none is finished, the newest attempt */
export function counted(sent: SentRow[]): SentRow | null {
  const done = sent.filter((s) => s.final !== null);
  const share = (s: SentRow) => (s.points > 0 ? s.final! / s.points : 0);
  if (done.length) return done.reduce((a, b) => (share(b) > share(a) ? b : a));
  return sent.reduce<SentRow | null>((a, b) => (!a || b.attempt > a.attempt ? b : a), null);
}
const mean = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null);
const share = (s: SentRow) => (s.final === null || !(s.points > 0) ? null : s.final / s.points);

export type State = "none" | "missed" | "judge" | "ready" | "shown";
export interface Cell {
  /** none = not handed in; missed = the deadline has passed without one; judge = something to decide; ready = finished, not shown yet; shown = the student sees it */
  state: State;
  late: boolean;
  attempts: number;
  share: number | null;
  sent: SentRow | null;
}
export interface AssignmentSum {
  a: AssignmentRow;
  handed: number;
  missing: Person[];
  late: number;
  judge: number;
  ready: number;
  shown: number;
  /** of the finished ones */
  mean: number | null;
  finished: number;
  /** by criterion, over the hand-ins of the newest version that count: share of the points, and how many were decided */
  tasks: { t: TaskRow; mean: number | null; n: number }[];
}
export interface PersonSum {
  p: Person;
  cells: Record<string, Cell>;
  handed: number;
  late: number;
  missed: number;
  mean: number | null;
  finished: number;
}
export interface Struggle {
  experiment: string;
  /** students with a finished mark, and how many of them stay below the line */
  n: number;
  low: number;
  mean: number;
}
export interface Support {
  p: Person;
  missed: string[];
  low: { title: string; share: number }[];
}
/** below this share of the points a result counts as weak */
export const WEAK = 0.5;
/** an experiment is listed when at least this many students have a mark in it … */
export const ENOUGH = 3;
/** … and at least this part of them is weak */
export const MANY = 1 / 3;

export interface Overview {
  students: number;
  published: number;
  /** hand-ins that count, of those that were due from everybody */
  handed: number;
  expected: number;
  late: number;
  judge: number;
  ready: number;
  assignments: AssignmentSum[];
  people: PersonSum[];
  struggles: Struggle[];
  support: Support[];
}

export function overview(b: Board): Overview {
  const now = Date.parse(b.now);
  const open = b.assignments.filter((a) => a.version > 0);
  const known = new Set(b.people.map((p) => p.id));
  const by = new Map<string, SentRow[]>();
  // hand-ins of somebody who has left the course stay stored, but are not counted among its students
  for (const s of b.sent) if (known.has(s.user)) by.set(`${s.assignment} ${s.user}`, [...(by.get(`${s.assignment} ${s.user}`) ?? []), s]);
  const cell = (a: AssignmentRow, p: Person): Cell => {
    const all = by.get(`${a.id} ${p.id}`) ?? [];
    const s = counted(all);
    if (!s) return { state: a.due_at && now > Date.parse(a.due_at) ? "missed" : "none", late: false, attempts: 0, share: null, sent: null };
    // in time once is in time
    return { state: s.final === null ? "judge" : s.released_at ? "shown" : "ready", late: all.every((x) => x.late), attempts: all.length, share: share(s), sent: s };
  };
  const people = b.people.map((p): PersonSum => {
    const cells = Object.fromEntries(open.map((a) => [a.id, cell(a, p)]));
    const c = Object.values(cells);
    const got = c.flatMap((x) => (x.share === null ? [] : [x.share]));
    return { p, cells, handed: c.filter((x) => x.sent).length, late: c.filter((x) => x.late).length, missed: c.filter((x) => x.state === "missed").length, mean: mean(got), finished: got.length };
  });
  const assignments = open.map((a): AssignmentSum => {
    const c = people.map((p) => ({ p: p.p, c: p.cells[a.id] }));
    const got = c.flatMap((x) => (x.c.share === null ? [] : [x.c.share]));
    const newest = c.flatMap((x) => (x.c.sent?.n === a.version ? [x.c.sent] : []));
    return {
      a,
      handed: c.filter((x) => x.c.sent).length,
      missing: c.filter((x) => !x.c.sent).map((x) => x.p),
      late: c.filter((x) => x.c.late).length,
      judge: c.filter((x) => x.c.state === "judge").length,
      ready: c.filter((x) => x.c.state === "ready").length,
      shown: c.filter((x) => x.c.state === "shown").length,
      mean: mean(got),
      finished: got.length,
      tasks: a.tasks.map((t) => {
        const v = newest.flatMap((s) => ((m) => (t.points > 0 && typeof m === "number" ? [(s.breaches && !s.accepted ? 0 : m) / t.points] : []))(s.marks?.[t.id]));
        return { t, mean: mean(v), n: v.length };
      }),
    };
  });
  const sum = (k: "handed" | "late" | "judge" | "ready") => assignments.reduce((n, a) => n + a[k], 0);
  const exps = [...new Set(open.flatMap((a) => (a.experiment ? [a.experiment] : [])))];
  const struggles = exps.flatMap((experiment): Struggle[] => {
    const of = open.filter((a) => a.experiment === experiment);
    // one figure for each student, however many assignments the experiment has
    const each = people.flatMap((p) => ((m) => (m === null ? [] : [m]))(mean(of.flatMap((a) => ((x) => (x === null ? [] : [x]))(p.cells[a.id].share)))));
    const low = each.filter((x) => x < WEAK).length;
    return each.length >= ENOUGH && low / each.length >= MANY ? [{ experiment, n: each.length, low, mean: mean(each)! }] : [];
  });
  const support = people.flatMap((p): Support[] => {
    const missed = open.filter((a) => p.cells[a.id].state === "missed").map((a) => a.title);
    const low = open.flatMap((a) => ((x) => (x !== null && x < WEAK ? [{ title: a.title, share: x }] : []))(p.cells[a.id].share));
    return missed.length || low.length ? [{ p: p.p, missed, low }] : [];
  });
  support.sort((x, y) => y.missed.length + y.low.length - x.missed.length - x.low.length);
  struggles.sort((x, y) => x.mean - y.mean);
  return { students: b.people.length, published: open.length, handed: sum("handed"), expected: open.length * b.people.length, late: sum("late"), judge: sum("judge"), ready: sum("ready"), assignments, people, struggles, support };
}
