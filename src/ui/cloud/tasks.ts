/** The assignments of a course as a student sees them, and one hand-in with its marks. */
import type { Graded } from "@/assign/grade";
import { readSubmission, type Submission } from "@/assign/handed";
import type { TaskRecord } from "@/assign/record";
import { readSpec, type Spec } from "@/assign/spec";
import * as api from "@/cloud/api";
import { CloudError } from "@/cloud/api";
import { useBench } from "@/store/bench";
import { act, load, say, useCloud } from "./store";

export interface Sent {
  id: string;
  n: number;
  attempt: number;
  sent_at: string;
  late: boolean;
  points: number;
  marked: boolean;
  released_at: string | null;
  final?: number | null;
}
export interface MyTask {
  id: string;
  title: string;
  status: "published" | "closed";
  version: number;
  due_at: string | null;
  attempts: number | null;
  results: "now" | "released";
  points: number;
  sent: Sent[];
}
export interface Mine {
  course: string;
  /** the server's clock when it answered, and ours */
  now: string;
  assignments: MyTask[];
}
export interface Result {
  id: string;
  assignment: string;
  course: string;
  n: number;
  attempt: number;
  sent_at: string;
  late: boolean;
  marked: boolean;
  released_at: string | null;
  spec: Spec;
  work: Submission | null;
  auto?: Graded | null;
  manual?: Record<string, number>;
  comments?: Record<string, string>;
  feedback?: string;
  accepted?: boolean;
  final?: number | null;
}
const get = useCloud.getState,
  set = useCloud.setState;
const bench = useBench.getState;

async function mine(course: string): Promise<Mine> {
  const m = await api.rpc<Omit<Mine, "course">>("my_work", { p_course: course });
  // a deadline that was moved holds for the assignment on the bench too
  const t = bench().task;
  const now = m.assignments.find((a) => a.id === t?.id);
  if (now && now.due_at !== t!.due) bench().setTask(() => ({ due: now.due_at }));
  return { ...m, course };
}
export const loadMine = (course: string) =>
  load(async () => {
    const m = await mine(course);
    // the server that marks may have been busy when this was handed in
    void later(m.assignments.flatMap((a) => a.sent).filter((s) => !s.marked).map((s) => s.id));
    return get().course === course ? { mine: m } : {};
  });
const asked = new Set<string>();
async function later(ids: string[]) {
  for (const id of ids.filter((i) => !asked.has(i)).slice(0, 10)) {
    asked.add(id);
    if (!(await api.mark(id))) return;
  }
}

/** the requirements of one version */
export async function specOf(id: string, n: number): Promise<Spec> {
  const [v] = await api.read<{ spec: unknown }[]>(`assignment_versions?select=spec&assignment_id=eq.${id}&n=eq.${n}`);
  if (!v) throw new CloudError("denied");
  const s = readSpec(v.spec);
  if (!s) throw new CloudError("newer");
  return s;
}
const FRESH = { answers: {}, readings: {}, used: [] };
const put = (a: Pick<MyTask, "id" | "version" | "due_at">, course: string, spec: Spec, before: string, own: Pick<TaskRecord, "answers" | "readings" | "used"> = FRESH) => {
  if (bench().stash) throw new CloudError("busy_bench");
  bench().openTask({ id: a.id, n: a.version, course, user: get().me!.id, due: a.due_at, spec, ...own }, before);
};
export const openOnBench = (a: MyTask, course: string, before: string) =>
  act(`task:${a.id}`, async (still) => {
    const spec = await specOf(a.id, a.version);
    if (!still()) return;
    put(a, course, spec, before);
    bench().setPanel("task");
  });
/** new requirements for work that is under way: the bench, readings and answers stay */
export const takeNewer = (a: MyTask) =>
  act(`newer:${a.id}`, async (still) => {
    const spec = await specOf(a.id, a.version);
    if (!still()) return;
    bench().setTask(() => ({ spec, n: a.version, due: a.due_at }));
    if (spec.mode !== "any") useBench.setState({ labMode: spec.mode });
    bench().setPanel("task");
  });
export const goOn = (save: string, before: string) => {
  if (bench().stash) return say("busyBench", undefined, false);
  if (bench().loadSave(save, before)) bench().setPanel("task");
};

const result = async (id: string): Promise<Result> => {
  const r = await api.rpc<Omit<Result, "spec" | "work"> & { spec: unknown; data: unknown }>("my_result", { p_submission: id });
  const spec = readSpec(r.spec);
  if (!spec) throw new CloudError("newer");
  const { data, ...rest } = r;
  return { ...rest, spec, work: readSubmission(data) };
};
export const openResult = (id: string) =>
  load(async () => {
    let r = await result(id);
    if (!r.marked && (await api.mark(id))) r = await result(id);
    return { result: r };
  });
export const closeResult = () => set({ result: null, said: null });
/** what was handed in, to look at: the own bench is kept aside */
export function seeOnBench(w: Submission) {
  if (bench().stash) return say("busyBench", undefined, false);
  bench().borrowBench("review", w.save.snapshot);
  bench().setPanel("none");
}
/** another attempt that begins where this one ended, under the requirements that hold now */
export const goFrom = (r: Result, a: MyTask, before: string) =>
  act(`from:${r.id}`, async (still) => {
    const spec = await specOf(a.id, a.version);
    if (!still() || !r.work) return;
    put(a, r.course, spec, before, { answers: r.work.answers, readings: r.work.readings, used: r.work.used });
    bench().applySnapshot({ ...r.work.save.snapshot, ...(spec.mode === "any" ? {} : { labMode: spec.mode }) });
    bench().setPanel("task");
  });
