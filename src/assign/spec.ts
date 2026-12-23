/**
 * An assignment as data: what is asked, what may be changed, which aids are allowed and what each
 * task is worth. The builder writes it, the bench follows it, the server marks by it. What a student
 * may not see (reference circuits, notes for the marker) is kept apart in `Key`.
 */
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import type { Inst } from "@/lab/hunt";
import { getModule } from "@/lab/modules";
import type { PartKind } from "@/lab/types";
import { isObj } from "@/lab/work";
import { PIN_COUNT, readSnapshot, type Snapshot } from "@/store/saved";

export const SPEC_FORMAT = 1;
/** free = any circuit; start = the prepared circuit stays, values may change; complete = it stays as it is, parts are missing; goal = any circuit that reaches the goal */
export const WAYS = ["free", "start", "complete", "goal"] as const;
export type Way = (typeof WAYS)[number];
export const AIDS = ["design", "micro", "show", "theory"] as const;
export type Aid = (typeof AIDS)[number];

/** between two sockets, wherever the student has put an instrument, or through a part */
export type Where = { by: "points"; a: string; b: string } | { by: "inst"; inst: Inst } | { by: "part"; id: string };
/** mean value, peak to peak, RMS of the alternating part */
export const QUANTITIES = ["mean", "pp", "ac"] as const;
export type Quantity = (typeof QUANTITIES)[number];
export interface Measure {
  where: Where;
  unit: "V" | "A";
  q: Quantity;
  /** only for `value`: tested with the generator at this frequency (Hz) or the adjustable supply at this voltage instead of where the student left them */
  when?: { f?: number; vp?: number };
}

interface Base {
  id: string;
  /** what the student reads */
  text: string;
  points: number;
}
export type Task = Base &
  (
    | { kind: "value"; m: Measure; min: number | null; max: number | null }
    /** the student writes down what they measured; compared with the same quantity of the circuit they hand in */
    | { kind: "reading"; m: Measure; tol: number }
    /** electrically the same as the reference circuit in the key */
    | { kind: "wiring" }
    /** how many loose parts of a kind */
    | { kind: "parts"; part: PartKind; min: number | null; max: number | null }
    /** no overload, nothing burnt, every part within its rating */
    | { kind: "safe" }
    /** written words, judged by a person */
    | { kind: "answer" }
    /** something else a person judges */
    | { kind: "review" }
  );
export type TaskKind = Task["kind"];
export const TASK_KINDS: TaskKind[] = ["value", "reading", "wiring", "parts", "safe", "answer", "review"];
export const byPerson = (t: Task) => t.kind === "answer" || t.kind === "review";

export interface Spec {
  format: number;
  title: string;
  about: string;
  goals: string[];
  steps: string;
  way: Way;
  /** the circuit the student finds on the bench; null = an empty one */
  start: Snapshot | null;
  /** an experiment of the manual whose pages and tables belong to it */
  experiment: string | null;
  /** the sources stay as they were set */
  fixed: boolean;
  /** values the student may use, in ohms and farads */
  range: { R: [number, number] | null; C: [number, number] | null };
  /** loose parts the student may add at most */
  added: number | null;
  aids: Record<Aid, boolean>;
  mode: "any" | "teach" | "real";
  /** how many may work at one shared bench; 1 = everybody alone. Readings, answers and marks stay each student's own */
  group: number;
  tasks: Task[];
}
/** for instructors and the marker only */
export interface Key {
  wiring: Record<string, Snapshot>;
  notes: Record<string, string>;
}
export const MAX_TASKS = 30;
export const MAX_GROUP = 6;
export const TOLERANCE = 0.05;

export const EMPTY_SPEC: Spec = {
  format: SPEC_FORMAT, title: "", about: "", goals: [], steps: "", way: "free", start: null, experiment: null, fixed: false,
  range: { R: null, C: null }, added: null, aids: { design: true, micro: true, show: true, theory: true }, mode: "any", group: 1, tasks: [],
};
export const EMPTY_KEY: Key = { wiring: {}, notes: {} };
export const total = (s: Pick<Spec, "tasks">) => +s.tasks.reduce((n, t) => n + t.points, 0).toFixed(2);

const text = (x: unknown, n: number) => (typeof x === "string" ? x.slice(0, n) : "");
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1e12 ? x : null);
const INSTS: Inst[] = ["dmm", "dmm2", "dvm", "m2", "ch1", "ch2"];
const socket = (x: unknown): x is string => typeof x === "string" && /^(tr|m):[\w.]{1,40}$/.test(x);

export function readMeasure(x: unknown): Measure | null {
  if (!isObj(x) || !isObj(x.where)) return null;
  const w = x.where;
  const where: Where | null =
    w.by === "points" && socket(w.a) && socket(w.b) ? { by: "points", a: w.a, b: w.b } : w.by === "inst" && INSTS.includes(w.inst as Inst) ? { by: "inst", inst: w.inst as Inst } : w.by === "part" && typeof w.id === "string" && /^[mu]\.[\w.~-]{1,60}$/.test(w.id) ? { by: "part", id: w.id } : null;
  if (!where) return null;
  const unit = x.unit === "A" ? "A" : "V";
  // volts through a part and amperes between two sockets are no quantities
  if ((where.by === "part") !== (unit === "A") && where.by !== "inst") return null;
  const h = isObj(x.when) ? x.when : {};
  const f = num(h.f),
    vp = num(h.vp);
  const when = { ...(f !== null && f >= 10 && f <= 1e5 ? { f } : {}), ...(vp !== null && vp >= 3 && vp <= 18 ? { vp } : {}) };
  return { where, unit, q: QUANTITIES.includes(x.q as Quantity) ? (x.q as Quantity) : "mean", ...(Object.keys(when).length ? { when } : {}) };
}
function readTask(x: unknown): Task | null {
  if (!isObj(x) || typeof x.id !== "string" || !/^[\w-]{1,24}$/.test(x.id)) return null;
  const base = { id: x.id, text: text(x.text, 1000), points: Math.min(Math.max(+(num(x.points) ?? 0).toFixed(2), 0), 1000) };
  const m = readMeasure(x.m);
  switch (x.kind) {
    case "value":
      return m && { ...base, kind: "value", m, min: num(x.min), max: num(x.max) };
    case "reading":
      return m && { ...base, kind: "reading", m: { where: m.where, unit: m.unit, q: m.q }, tol: Math.min(Math.max(num(x.tol) ?? TOLERANCE, 0.001), 0.5) };
    case "parts":
      return typeof x.part === "string" && x.part in PIN_COUNT ? { ...base, kind: "parts", part: x.part as PartKind, min: num(x.min), max: num(x.max) } : null;
    case "wiring":
    case "safe":
    case "answer":
    case "review":
      return { ...base, kind: x.kind };
  }
  return null;
}
const pair = (x: unknown): [number, number] | null => {
  const [a, b] = Array.isArray(x) ? [num(x[0]), num(x[1])] : [null, null];
  return a !== null && b !== null && a > 0 && b >= a ? [a, b] : null;
};
/** an assignment read from outside: null unless it can be used */
export function readSpec(x: unknown): Spec | null {
  if (!isObj(x) || (typeof x.format === "number" && x.format > SPEC_FORMAT)) return null;
  const aids = isObj(x.aids) ? x.aids : {};
  const range = isObj(x.range) ? x.range : {};
  const ids = new Set<string>();
  const added = num(x.added);
  return {
    format: SPEC_FORMAT,
    title: text(x.title, 160),
    about: text(x.about, 6000),
    goals: (Array.isArray(x.goals) ? x.goals : []).map((g) => text(g, 400)).filter((g) => g.trim()).slice(0, 12),
    steps: text(x.steps, 10_000),
    way: WAYS.includes(x.way as Way) ? (x.way as Way) : "free",
    start: x.start ? readSnapshot(x.start) : null,
    experiment: typeof x.experiment === "string" && EXPERIMENT_BY_ID[x.experiment] ? x.experiment : null,
    fixed: x.fixed === true,
    range: { R: pair(range.R), C: pair(range.C) },
    added: added !== null && added >= 0 ? Math.round(added) : null,
    aids: Object.fromEntries(AIDS.map((a) => [a, aids[a] !== false])) as Spec["aids"],
    mode: x.mode === "teach" || x.mode === "real" ? x.mode : "any",
    group: Math.min(Math.max(Math.round(num(x.group) ?? 1), 1), MAX_GROUP),
    tasks: (Array.isArray(x.tasks) ? x.tasks : []).slice(0, MAX_TASKS).map(readTask).filter((t): t is Task => !!t && !ids.has(t.id) && !!ids.add(t.id)),
  };
}
export function readKey(x: unknown): Key {
  const o = isObj(x) ? x : {};
  const w = isObj(o.wiring) ? o.wiring : {},
    n = isObj(o.notes) ? o.notes : {};
  return {
    wiring: Object.fromEntries(Object.entries(w).slice(0, MAX_TASKS).flatMap(([k, s]) => ((r) => (r ? [[k, r]] : []))(readSnapshot(s)))),
    notes: Object.fromEntries(Object.entries(n).slice(0, MAX_TASKS).map(([k, s]) => [k, text(s, 4000)]).filter(([, s]) => s)),
  };
}

/** what still keeps an assignment from being published */
export type Fault = { k: "title" | "start" | "tasks" | "points"; task?: string } | { k: "text" | "range" | "wiring" | "point"; task: string };
export function faultsOf(s: Spec, key: Key): Fault[] {
  const out: Fault[] = [];
  if (!s.title.trim()) out.push({ k: "title" });
  if ((s.way === "start" || s.way === "complete") && !s.start) out.push({ k: "start" });
  if (!s.tasks.length) out.push({ k: "tasks" });
  else if (!(total(s) > 0)) out.push({ k: "points" });
  for (const t of s.tasks) {
    if (!t.text.trim()) out.push({ k: "text", task: t.id });
    if ((t.kind === "value" || t.kind === "parts") && ((t.min === null && t.max === null) || (t.min !== null && t.max !== null && t.min > t.max))) out.push({ k: "range", task: t.id });
    if (t.kind === "wiring" && !key.wiring[t.id]) out.push({ k: "wiring", task: t.id });
    // sockets of a board the student will not have
    if ((t.kind === "value" || t.kind === "reading") && t.m.where.by === "points") {
      const board = s.start && s.way !== "free" ? getModule(s.start.moduleId) : null;
      if (board && [t.m.where.a, t.m.where.b].some((j) => j.startsWith("m:") && !board.jacks.some((x) => `m:${x.id}` === j))) out.push({ k: "point", task: t.id });
    }
  }
  return out;
}
