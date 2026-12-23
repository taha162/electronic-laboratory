/**
 * The instructor's side of a course's assignments: writing, publishing, marking. The draft that is
 * being written stays here while the instructor works at the bench, and is kept in the account by
 * itself a moment after each change. Fetched only by instructors.
 */
import { create } from "zustand";
import { overview, type Board, type Overview } from "@/assign/board";
import { grade, run, valueOf, type Graded, type Solve } from "@/assign/grade";
import { readSubmission, type Submission } from "@/assign/handed";
import { EMPTY_KEY, EMPTY_SPEC, faultsOf, readKey, readSpec, type Key, type Measure, type Spec, type Task } from "@/assign/spec";
import { stepBench } from "@/assign/template";
import * as api from "@/cloud/api";
import { CloudError, whyOf } from "@/cloud/api";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import type { BuiltCircuit } from "@/lab/netlist";
import { solveBeside } from "@/lab/simOnce";
import { snapshotOf, useBench, type Snapshot } from "@/store/bench";
import { act, load, need, say, useCloud } from "../cloud/store";

export interface Terms {
  due: string | null;
  attempts: number | null;
  results: "now" | "released";
}
export interface Draft {
  id: string;
  course: string;
  spec: Spec;
  key: Key;
  /** 0 = the account does not know it yet */
  revision: number;
  terms: Terms;
  /** kept = as in the account; wait, busy = on its way; away, conflict, big, many, other = not kept, and why */
  save: "new" | "kept" | "wait" | "busy" | "away" | "conflict" | "big" | "many" | "other";
}
export interface LogRow {
  at: string;
  actor: string | null;
  what: string;
  task: string | null;
  old: string | null;
  new: string | null;
  reason: string;
}
export interface Partner {
  id: string;
  role: "owner" | "editor" | "viewer" | null;
  changes: number;
}
export interface Handed {
  id: string;
  assignment: string;
  user: string;
  n: number;
  attempt: number;
  sent_at: string;
  late: boolean;
  device_at: string | null;
  spec: Spec;
  key: Key;
  work: Submission | null;
  /** who was at the shared bench, by the server's count when it arrived */
  people: Partner[] | null;
  auto: Graded | null;
  manual: Record<string, number>;
  comments: Record<string, string>;
  feedback: string;
  accepted: boolean;
  final: number | null;
  released_at: string | null;
  revision: number;
  log: LogRow[];
}
export type Page = { at: "list" } | { at: "edit" } | { at: "sent"; id: string } | { at: "hand"; id: string };
interface Studio {
  course: string | null;
  board: Board | null;
  sum: Overview | null;
  page: Page;
  draft: Draft | null;
  hand: Handed | null;
  /** the marking tried on the instructor's own bench; null = not tried since the last change */
  trial: Graded | null;
}
const EMPTY: Studio = { course: null, board: null, sum: null, page: { at: "list" }, draft: null, hand: null, trial: null };
export const useStudio = create<Studio>()(() => EMPTY);
const get = useStudio.getState,
  set = useStudio.setState;
const cloud = useCloud.getState;
const bench = useBench.getState;

// nothing stays for whoever signs in next
useCloud.subscribe((s, p) => {
  if (s.me?.id !== p.me?.id) clearTimeout(timer), set(EMPTY);
});

/** a conflict is told in the words of the page it happened on */
const fits = (r: { ok: boolean; why?: string }, conflict: string) => need(r.why === "conflict" ? { ok: false, why: conflict } : r);

// ───────────── the course
async function board(course: string) {
  const b = await api.rpc<Board>("course_board", { p_course: course });
  if (cloud().course === course) set((s) => ({ course, board: b, sum: overview(b), ...(s.course !== course ? { page: { at: "list" }, hand: null } : {}) }));
}
export const loadBoard = (course: string) =>
  load(async () => {
    await board(course);
    return {};
  });
export const goto = (page: Page) => (set({ page }), useCloud.setState({ said: null }));
/** marks what the server could not mark at once, then asks again */
export const markAll = (course: string, ids: string[]) =>
  act("markall", async () => {
    let n = 0;
    for (const id of ids) if (await api.mark(id)) n++;
    await board(course);
    say(n === ids.length ? "s_marked" : "s_noGrader", { n }, n === ids.length);
  });

// ───────────── writing
let timer: ReturnType<typeof setTimeout> | undefined;
const SAVE_MS = 1200;
const setDraft = (p: Partial<Draft>) => set((s) => (s.draft ? { draft: { ...s.draft, ...p } } : {}));
export function edit(p: { spec?: Partial<Spec>; key?: Partial<Key> }) {
  const d = get().draft;
  if (!d) return;
  setDraft({ spec: { ...d.spec, ...p.spec }, key: { ...d.key, ...p.key }, ...(d.save === "conflict" ? {} : { save: "wait" }) });
  set({ trial: null });
  clearTimeout(timer);
  if (get().draft!.save === "wait") timer = setTimeout(() => void keep(), SAVE_MS);
}
export const setTerms = (p: Partial<Terms>) => setDraft({ terms: { ...get().draft!.terms, ...p } });
let running: Promise<boolean> | null = null;
/** the draft into the account; true when the account has exactly what is on the screen */
export async function keep(over = false): Promise<boolean> {
  clearTimeout(timer);
  while (running) await running;
  const d = get().draft;
  if (!d) return false;
  if (d.save === "kept") return true;
  running = (async () => {
    const same = () => ((n) => n?.id === d.id && n.spec === d.spec && n.key === d.key)(get().draft);
    const put = (save: Draft["save"], revision = d.revision) => get().draft?.id === d.id && setDraft({ save: same() || save === "conflict" ? save : "wait", revision });
    setDraft({ save: "busy" });
    try {
      const r = await api.rpc<{ ok: boolean; why?: string; revision: number }>("put_draft", { p_id: d.id, p_course: d.course, p_spec: d.spec, p_key: d.key, p_base: over ? -1 : d.revision });
      if (!r.ok && r.why === "conflict" && over) {
        // the other version was seen and is not wanted: ours goes on top of it
        const again = await api.rpc<{ ok: boolean; revision: number }>("put_draft", { p_id: d.id, p_course: d.course, p_spec: d.spec, p_key: d.key, p_base: r.revision });
        put(again.ok ? "kept" : "conflict", again.revision);
        return again.ok;
      }
      // what is published is no longer what is written
      if (r.ok) set((x) => (x.board ? { board: { ...x.board, assignments: x.board.assignments.map((a) => (a.id === d.id && a.version ? { ...a, changed: true } : a)) } } : {}));
      put(r.ok ? "kept" : r.why === "conflict" || r.why === "many" ? r.why : "other", r.ok ? r.revision : d.revision);
      return r.ok && same();
    } catch (e) {
      const why = whyOf(e);
      put(why === "away" || why === "wait" || why === "out" ? "away" : why === "big" ? "big" : "other");
      return false;
    }
  })().finally(() => (running = null));
  const ok = await running;
  // something was typed meanwhile
  if (get().draft?.save === "wait") timer = setTimeout(() => void keep(), SAVE_MS);
  return ok;
}
if (typeof window !== "undefined")
  addEventListener("beforeunload", (e) => {
    const d = get().draft;
    if (d && d.save !== "kept" && d.save !== "new") e.preventDefault();
  });

const DAY = 864e5;
const NEW_TERMS: Terms = { due: null, attempts: null, results: "released" };
export type From = { by: "empty" } | { by: "bench" } | { by: "step"; exp: string; step: number };
/** a new assignment: an empty one, one from the circuit on the bench, or one from a step of an experiment */
export function begin(course: string, from: From) {
  const b = bench();
  if (from.by === "bench" && b.stash) return say("busyBench", undefined, false);
  const base: Partial<Spec> =
    from.by === "bench"
      ? { way: "start", start: clean(snapshotOf(b)), experiment: b.experimentId }
      : from.by === "step"
        ? ((e) => ({ way: "start" as const, start: stepBench(from.exp, from.step), experiment: from.exp, title: `${e.title[b.lang]}: ${e.steps[from.step].title[b.lang]}`.slice(0, 160), about: e.objective[b.lang] }))(EXPERIMENT_BY_ID[from.exp])
        : {};
  set({ draft: { id: crypto.randomUUID(), course, spec: { ...EMPTY_SPEC, ...base }, key: EMPTY_KEY, revision: 0, terms: NEW_TERMS, save: "new" }, trial: null, page: { at: "edit" } });
}
/** the prepared circuit is a working one: burnt parts and blown fuses are not handed out */
const clean = (s: Snapshot): Snapshot => ({ ...s, damaged: [], fuses: [], hidden: undefined });
export const benchNow = (): Snapshot => clean(snapshotOf(bench()));

async function drafted(id: string): Promise<{ spec: Spec; key: Key; revision: number }> {
  const [d] = await api.read<{ spec: unknown; key: unknown; revision: number }[]>(`assignment_drafts?select=spec,key,revision&assignment_id=eq.${id}`);
  if (!d) throw new CloudError("denied");
  const spec = readSpec(d.spec);
  if (!spec) throw new CloudError("newer");
  return { spec, key: readKey(d.key), revision: d.revision };
}
const rowOf = (id: string) => get().board?.assignments.find((a) => a.id === id);
export const openDraft = (id: string) =>
  act(`edit:${id}`, async (still) => {
    // what was being written elsewhere goes to the account first
    if (get().draft && get().draft!.save !== "new" && !(await keep())) throw new CloudError("draft_open");
    const d = await drafted(id);
    const a = rowOf(id);
    if (still()) set({ draft: { id, course: cloud().course!, ...d, terms: a ? { due: a.due_at, attempts: a.attempts, results: a.results } : NEW_TERMS, save: "kept" }, trial: null, page: { at: "edit" } });
  });
export const copyOf = (id: string, title: (t: string) => string) =>
  act(`copy:${id}`, async (still) => {
    if (get().draft && get().draft!.save !== "new" && !(await keep())) throw new CloudError("draft_open");
    const d = await drafted(id);
    if (!still()) return;
    set({ draft: { id: crypto.randomUUID(), course: cloud().course!, spec: { ...d.spec, title: title(d.spec.title).slice(0, 160) }, key: d.key, revision: 0, terms: NEW_TERMS, save: "wait" }, trial: null, page: { at: "edit" } });
    void keep();
  });
/** what somebody else wrote meanwhile, instead of what is here */
export const takeTheirs = () =>
  act("theirs", async (still) => {
    const d = await drafted(get().draft!.id);
    if (still()) setDraft({ ...d, save: "kept" });
  });
export async function closeDraft() {
  const d = get().draft;
  if (d && d.save !== "new") await keep();
  // what could not be kept stays open, so that nothing is lost by leaving the page
  const s = get().draft?.save;
  set({ page: { at: "list" }, ...(s === "kept" || s === "new" ? { draft: null } : {}) });
  if (d) void loadBoard(d.course);
}

/** ready to be published? faults are listed on the page */
export const publish = () =>
  act("publish", async (still) => {
    if (!get().draft || faultsOf(get().draft!.spec, get().draft!.key).length) return;
    if (!(await keep())) throw new CloudError("not_kept");
    const { id, course, revision, terms: t } = get().draft!;
    fits(await api.rpc("publish_assignment", { p_id: id, p_base: revision, p_due: t.due, p_attempts: t.attempts, p_results: t.results }), "draft_conflict");
    await board(course);
    if (still()) say("s_published");
  });
const after = (busy: string, f: (d: Draft) => Promise<unknown>, done: Parameters<typeof say>[0]) =>
  act(busy, async (still) => {
    const d = get().draft!;
    await f(d);
    await board(d.course);
    if (still()) say(done);
  });
export const putTerms = () => after("terms", (d) => api.rpc("set_terms", { p_id: d.id, p_due: d.terms.due, p_attempts: d.terms.attempts, p_results: d.terms.results }), "saved");
export const setClosed = (closed: boolean) => after("closed", (d) => api.rpc("close_assignment", { p_id: d.id, p_closed: closed }), closed ? "s_closed" : "s_reopened");
export const deleteDraft = () =>
  act("deldraft", async (still) => {
    const d = get().draft!;
    clearTimeout(timer);
    if (running) await running;
    if (get().draft!.revision > 0) await api.rpc("delete_draft", { p_id: d.id });
    if (!still()) return;
    set({ draft: null, page: { at: "list" } });
    await board(d.course);
  });
/** the time of day in Baghdad, which has no summer time, as a form field has it; and back */
const BAGHDAD = 3 * 36e5;
export const toField = (iso: string | null) => (iso ? new Date(Date.parse(iso) + BAGHDAD).toISOString().slice(0, 16) : "");
export const fromField = (x: string) => (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x) ? new Date(Date.parse(`${x.slice(0, 16)}Z`) - BAGHDAD).toISOString() : null);
export const inAWeek = () => fromField(`${new Date(Date.now() + BAGHDAD + 7 * DAY).toISOString().slice(0, 10)}T23:59`);

// ───────────── the same solver as the server's, on this device
const solve: Solve = async (b: BuiltCircuit, tdiv) => {
  const s = { ...b, snap: { ...b.snap, scope: { ...b.snap.scope, tdiv } } };
  return (await solveBeside(`${tdiv} ${JSON.stringify(b.circuit)}`, () => s))?.r ?? null;
};
/** what a measurement gives on the bench now, in volts or amperes; null = nothing to read */
export async function measureNow(m: Measure): Promise<number | null> {
  const r = await run(benchNow(), m.when, solve);
  return r && r !== "slow" && !r.drift ? valueOf(r, m) : null;
}
/** the draft's marking on the circuit of the bench, as if its readings had been written down correctly */
export const tryOut = () =>
  act("try", async (still) => {
    if (bench().stash) throw new CloudError("busy_bench");
    const { spec, key } = get().draft!;
    const snap = snapshotOf(bench());
    const readings: Submission["readings"] = {};
    for (const t of spec.tasks as Task[])
      if (t.kind === "reading") {
        const r = await run(snap, undefined, solve);
        const v = r && r !== "slow" && !r.drift ? valueOf(r, t.m) : null;
        readings[t.id] = { snap, text: v === null ? "0" : String(+(v * (t.m.unit === "A" ? 1000 : 1)).toPrecision(5)) };
      }
    const g = await grade(spec, key, { snap, readings, used: [] }, solve);
    if (still() && get().draft?.spec === spec) set({ trial: g });
  });

// ───────────── marking
type SubRow = { id: string; assignment_id: string; user_id: string; n: number; attempt: number; sent_at: string; device_at: string | null; data: unknown; people: Partner[] | null };
type GradeDbRow = Pick<Handed, "auto" | "manual" | "comments" | "feedback" | "accepted" | "final" | "released_at" | "revision">;
async function handed(id: string): Promise<Handed> {
  const [[s], [g], log] = await Promise.all([
    api.read<SubRow[]>(`submissions?select=id,assignment_id,user_id,n,attempt,sent_at,device_at,data,people&id=eq.${id}`),
    api.read<GradeDbRow[]>(`grades?select=auto,manual,comments,feedback,accepted,final,released_at,revision&submission_id=eq.${id}`),
    api.read<LogRow[]>(`grade_log?select=at,actor,what,task,old,new,reason&submission_id=eq.${id}&order=id.desc&limit=100`),
  ]);
  if (!s || !g) throw new CloudError("denied");
  const at = `assignment_id=eq.${s.assignment_id}&n=eq.${s.n}`;
  const [[v], [k]] = await Promise.all([api.read<{ spec: unknown }[]>(`assignment_versions?select=spec&${at}`), api.read<{ key: unknown }[]>(`assignment_keys?select=key&${at}`)]);
  const spec = readSpec(v?.spec);
  if (!spec) throw new CloudError("newer");
  return { id, assignment: s.assignment_id, user: s.user_id, n: s.n, attempt: s.attempt, sent_at: s.sent_at, device_at: s.device_at, late: get().board?.sent.find((x) => x.id === id)?.late ?? false, spec, key: readKey(k?.key), work: readSubmission(s.data), people: s.people, ...g, log };
}
export const openHand = (id: string) =>
  act(`hand:${id}`, async (still) => {
    let h = await handed(id);
    if (!h.auto && (await api.mark(id))) h = await handed(id);
    if (still()) set({ hand: h, page: { at: "hand", id } });
  });
const refresh = async (still: () => boolean) => {
  const { hand, course } = get();
  const h = await handed(hand!.id);
  await board(course!);
  if (still()) set({ hand: h });
};
export const setMarks = (x: Pick<Handed, "manual" | "comments" | "feedback" | "accepted">, reason: string) =>
  act("marks", async (still) => {
    const h = get().hand!;
    fits(await api.rpc("set_marks", { p_submission: h.id, p_manual: x.manual, p_comments: Object.fromEntries(Object.entries(x.comments).filter(([, v]) => v.trim())), p_feedback: x.feedback, p_accepted: x.accepted, p_reason: reason, p_base: h.revision }), "marks_conflict");
    await refresh(still);
    if (still()) say("saved");
  });
export const showMarks = (yes: boolean) =>
  act("release", async (still) => {
    const h = get().hand!;
    await api.rpc("release_marks", { p_assignment: h.assignment, p_submission: h.id, p_yes: yes });
    await refresh(still);
    if (still()) say(yes ? "s_shown" : "s_hidden");
  });
export const showAll = (assignment: string) =>
  act("releaseall", async (still) => {
    const n = await api.rpc<number>("release_marks", { p_assignment: assignment });
    await board(get().course!);
    if (still()) say("s_shownAll", { n });
  });
/** by the solver as it is now, for example after it was corrected; written into the log */
export const markAgain = () =>
  act("again", async (still) => {
    if (!(await api.mark(get().hand!.id, true))) throw new CloudError("no_grader");
    await refresh(still);
  });
