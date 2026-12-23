/** What a student hands in: the bench with its results, the answers and the readings, exactly as they were at that moment. */
import { isObj } from "@/lab/work";
import { readSave, readSnapshot, SAVE_VERSION, type SavedExperiment } from "@/store/saved";
import type { Handed } from "./grade";
import { readAnswers, readTaken, readUsed, type Taken, type TaskRecord, type Used } from "./record";

export interface Submission {
  format: number;
  /** the bench, its tables and written work; without the assignment itself, which the server has */
  save: SavedExperiment;
  answers: Record<string, string>;
  readings: Record<string, Taken>;
  used: Used[];
}
/** the largest one the server takes (bytes) */
export const SUBMISSION_MAX = 1024 * 1024;
export const submissionOf = (save: SavedExperiment, t: TaskRecord): Submission => {
  const { task: _t, ...bench } = save as SavedExperiment & { task?: unknown };
  return { format: SAVE_VERSION, save: bench, answers: t.answers, readings: t.readings, used: t.used };
};
export function readSubmission(x: unknown): Submission | null {
  if (!isObj(x) || (typeof x.format === "number" && x.format > SAVE_VERSION)) return null;
  const save = readSave(x.save, true);
  // more than any bench holds: made to keep the server busy
  if (!save || save.snapshot.customParts.length > 300 || save.snapshot.wires.length > 500) return null;
  return { format: SAVE_VERSION, save, answers: readAnswers(x.answers), readings: readTaken(x.readings, readSnapshot), used: readUsed(x.used) };
}
export const handedOf = (s: Submission): Handed => ({ snap: s.save.snapshot, readings: s.readings, used: s.used });
