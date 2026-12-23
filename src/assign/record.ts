/**
 * An assignment on the bench: which one, and what the student has written and measured for it so far.
 * It stands beside the circuit and is saved with it. Part of the first page, so it is kept small.
 */
import { isObj } from "@/lab/work";
import type { Snapshot } from "@/store/saved";
import type { Aid, Spec } from "./spec";

/** what a student used that the assignment may forbid; the two modes are noted as well */
export type Used = Aid | "teach" | "real";
export const USED: Used[] = ["design", "micro", "show", "theory", "teach", "real"];
/** a value the student wrote down, with the bench it was read on: an instrument stands in one place at a time */
export interface Taken {
  text: string;
  snap: Snapshot;
}
export interface TaskRecord {
  /** the assignment, the version of its requirements, and the course it belongs to */
  id: string;
  n: number;
  course: string;
  /** whose account it was opened from: only that account hands it in */
  user: string;
  /** server time, ISO */
  due: string | null;
  /** the requirements, so that the work goes on without a connection */
  spec: Spec;
  answers: Record<string, string>;
  readings: Record<string, Taken>;
  used: Used[];
}
const texts = (x: unknown, max: number) => (isObj(x) ? Object.fromEntries(Object.entries(x).filter((e): e is [string, string] => typeof e[1] === "string").slice(0, 40).map(([k, v]) => [k, v.slice(0, max)])) : {});
export const readAnswers = (x: unknown) => texts(x, 10_000);
export const readUsed = (x: unknown): Used[] => (Array.isArray(x) ? USED.filter((u) => x.includes(u)) : []);
export const readTaken = (x: unknown, readSnap: (s: unknown) => Snapshot | null): Record<string, Taken> =>
  isObj(x) ? Object.fromEntries(Object.entries(x).slice(0, 40).flatMap(([k, r]) => ((snap) => (snap && isObj(r) && typeof r.text === "string" && r.text.trim() ? [[k, { text: r.text.slice(0, 40), snap }]] : []))(isObj(r) ? readSnap(r.snap) : null))) : {};

const uuid = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x);
export function readTaskRecord(x: unknown, readSpec: (s: unknown) => Spec | null, readSnap: (s: unknown) => Snapshot | null): TaskRecord | null {
  if (!isObj(x) || !uuid(x.id) || !uuid(x.course) || !uuid(x.user) || !Number.isInteger(x.n)) return null;
  const spec = readSpec(x.spec);
  return spec && { id: x.id, n: x.n as number, course: x.course, user: x.user, due: typeof x.due === "string" && Number.isFinite(Date.parse(x.due)) ? x.due : null, spec, answers: readAnswers(x.answers), readings: readTaken(x.readings, readSnap), used: readUsed(x.used) };
}
/** cords that may differ: a meter for current is put in the place of a cord */
const METER_CORDS = 2;
/**
 * Was this measured on the circuit that stands here now? Instruments may have moved and a cord may
 * have made room for a meter; other parts, values, sources or wiring make it another circuit.
 */
export function sameWork(a: Snapshot, b: Snapshot): boolean {
  const parts = (s: Snapshot) => s.customParts.map((p) => JSON.stringify([p.kind, p.value ?? 0, p.model ?? "", p.gpins])).sort().join();
  const knobs = (s: Snapshot) => JSON.stringify(Object.entries(s.knobs).filter(([k]) => !k.startsWith("dvm.")).map(([k, v]) => [k, +v.toPrecision(6)]).sort());
  const cords = (s: Snapshot) => new Set(s.wires.map((w) => [w.a, w.b].sort().join()));
  if (a.moduleId !== b.moduleId || a.power !== b.power || (a.labMode ?? "teach") !== (b.labMode ?? "teach") || parts(a) !== parts(b) || knobs(a) !== knobs(b)) return false;
  const [x, y] = [cords(a), cords(b)];
  return [...x].filter((c) => !y.has(c)).length <= METER_CORDS && [...y].filter((c) => !x.has(c)).length <= METER_CORDS;
}
