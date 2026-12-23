"use client";
/**
 * The page's side of a shared bench. The bench store stays the one place everything reads from and
 * writes to: what changes there is noticed, sent as a change of a few keys, and what others change is
 * laid back into it. So every tool of the lab works on a shared bench as on one's own.
 */
import { create } from "zustand";
import * as api from "@/cloud/api";
import { whyOf } from "@/cloud/api";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { coolParts } from "@/lab/heat";
import { benchOf, diff, enqueue, entriesOf, fits, isSetting, newReplica, same, stepOf, takeBack, takeOps, takeState, takeVerdicts, viewOf, wireKey, type Clash, type Done, type Entries, type Op, type Pair, type Replica, type State, type Step, type Verdict } from "@/share/core";
import type { Target } from "@/lab/analysis";
import { openLine, type Line } from "@/share/live";
import { readDesign } from "@/design/record";
import type { TaskRecord } from "@/assign/record";
import { ownSteps, SAVE_VERSION, snapshotOf, useBench, type BenchState } from "@/store/bench";
import { useCloud } from "../cloud/store";
import { t } from "../i18n";
import { useUi } from "../uiState";
import { keepRecord, recordOf } from "./group";
import { W, type Word } from "./words";

export type Role = "owner" | "editor" | "viewer";
export interface Person {
  id: string;
  name: string;
  role: Role;
}
export interface Comment {
  id: string;
  by: string | null;
  at: string;
  about: string | null;
  body: string;
  reading: { text: string; v: string } | null;
  done_at: string | null;
  done_by: string | null;
}
/** what the server says about the bench apart from the circuit */
export interface Info {
  id: string;
  rev: number;
  title: string;
  course: string | null;
  experiment: string | null;
  /** the assignment a group works on here, and the version of its requirements */
  assignment: string | null;
  assignment_n: number | null;
  /** what a designed circuit is meant to do; the same for everybody and as long as the bench stands */
  design: unknown;
  topic: string;
  ended_at: string | null;
  role: Role;
  people: Person[];
  names: Record<string, string>;
  comments: Comment[];
}
export interface Row {
  id: string;
  title: string;
  owner: string;
  created_at: string;
  active_at: string;
  ended_at: string | null;
}
export interface Invite {
  id: string;
  role: Role;
  expires_at: string;
  revoked_at: string | null;
  uses: number;
}
/**
 * live = heard at once; asking = the page asks every few seconds; away = no connection;
 * out = signed out; gone = no longer a member
 */
export type LinkState = "joining" | "live" | "asking" | "away" | "out" | "gone";
export type Page = "people" | "talk" | "log";
export interface Mark {
  k: string;
  by: string | null;
  at: number;
}
interface ShareState {
  list: Row[] | null;
  said: { ok: boolean; k: Word; v?: Record<string, string | number> } | null;
  /** from a link that was opened before the person was signed in */
  token: string | null;
  now: Info | null;
  link: LinkState;
  /** people whose page is open */
  here: string[];
  unsent: number;
  clashes: Clash[];
  /** what others changed in the last seconds */
  marks: Mark[];
  page: Page;
  /** what a new comment is about */
  about: string | null;
  invites: Invite[] | null;
  /** the link just made; it cannot be shown again */
  fresh: { id: string; url: string; role: Role; until: string } | null;
  log: Done2[] | null;
  /** comments seen, by their number */
  seen: number;
}
export type Done2 = { seq: number; actor: string | null; at: string; kind: "start" | "edit" | "undo"; set: Pair[] };

const NOTHING = { now: null, link: "joining" as LinkState, here: [], unsent: 0, clashes: [], marks: [], page: "people" as Page, about: null, invites: null, fresh: null, log: null, seen: 0 };
export const useShare = create<ShareState>()(() => ({ list: null, said: null, token: null, ...NOTHING }));
const get = useShare.getState;
const set = useShare.setState;
const bench = useBench.getState;

const word = (why: string): Word => (`e_${why}` in W ? (`e_${why}` as Word) : "e_broken");
export const say = (k: Word, v?: Record<string, string | number>, ok = true) => set({ said: { ok, k, v } });
/** on the bench itself, for whoever has the panel closed */
const tell = (k: Word, v: Record<string, string> = {}) => bench().notify(W[k][bench().lang].replace(/\{(\w+)\}/g, (m, x) => (x in v ? `\u2068${v[x]}\u2069` : m)));
export const nameOf = (id: string | null, now = get().now) => (id && (now?.people.find((p) => p.id === id)?.name ?? now?.names[id])) || W.someone[bench().lang];
export const mayEdit = (now: Info | null) => !!now && now.role !== "viewer" && !now.ended_at;

export async function act(busy: string, f: () => Promise<void>): Promise<boolean> {
  // the buttons are those of the account (ui/cloud/parts.tsx): one thing at a time there and here
  if (useCloud.getState().busy) return false;
  useCloud.setState({ busy });
  set({ said: null });
  try {
    await f();
    return true;
  } catch (e) {
    say(word(whyOf(e)), undefined, false);
    return false;
  } finally {
    useCloud.setState({ busy: null });
  }
}
const need = (r: { ok: boolean; why?: string }) => {
  if (!r.ok) throw new api.CloudError(r.why ?? "broken");
};

// ───────────── the open bench: what is not drawn

let r: Replica = newReplica();
let shown: Entries = new Map();
let undoes: Step[] = [],
  redoes: Step[] = [];
/** how many of the queue are on their way */
let sent = 0;
/** this page: its own earlier changes are no conflict for it */
let client = "";
let me = "";
let line: Line | null = null;
let ends: (() => void)[] = [];
let painting = false,
  noticed = false;
/** belongs to one opening of one bench: what comes late for another is dropped */
let turn = 0;

const steps = () => useBench.setState({ mine: { undo: undoes.length, redo: redoes.length } });
const held = () => bench().placing?.moving;

/** lays what is now true into the bench store */
function paint() {
  const b = bench();
  const view = viewOf(r);
  const snap = benchOf(view, snapshotOf(b));
  const patch: Partial<BenchState> = {};
  const hand = held();
  if (hand) {
    const now = snap.customParts.find((p) => p.id === hand.id);
    if (now) {
      snap.customParts = snap.customParts.filter((p) => p !== now);
      if (snap.customParts.length === b.customParts.length && snap.customParts.every((p, i) => p === b.customParts[i])) snap.customParts = b.customParts;
      if (now.value !== hand.value || now.model !== hand.model) patch.placing = { ...b.placing!, value: now.value, model: now.model, color: now.color, text: now.text, moving: now };
    } else {
      patch.placing = null;
      tell("partGone");
    }
  }
  if (snap.moduleId !== b.moduleId) {
    if (b.pending?.startsWith("m:")) patch.pending = null;
    if (b.placing) patch.placing = null;
  }
  if (b.heldLead && snap.leads[b.heldLead]) patch.heldLead = null;
  if (b.selectedWire && !snap.wires.some((w) => w.id === b.selectedWire)) patch.selectedWire = null;
  for (const [k, v] of Object.entries(snap)) if (b[k as keyof BenchState] !== v) (patch as Record<string, unknown>)[k] = v;
  if (Object.keys(patch).length) {
    painting = true;
    useBench.setState(patch);
    painting = false;
  }
  shown = entriesOf(snapshotOf(bench()), held());
}

/** what somebody who may not change it has touched goes back at once */
function refuse() {
  const b = bench();
  painting = true;
  if (b.pending || b.heldLead || b.placing) useBench.setState({ pending: null, heldLead: null, placing: null });
  painting = false;
  paint();
  const k: Word = get().link === "gone" ? "noGone" : get().now?.ended_at ? "noEnded" : "noViewer";
  const text = W[k][b.lang];
  if (!(b.toast?.text === text && Date.now() - b.toast.t < 2500)) b.notify(text);
}

/** everything one action changed on the bench becomes one change */
function collect(kind: "edit" | "undo" = "edit", step?: { from: "undo" | "redo"; to: Step }): void {
  noticed = false;
  const b = bench();
  if (b.stash?.by !== "shared" || !get().now) return;
  const now = entriesOf(snapshotOf(b), held());
  const pairs = diff(shown, now);
  const may = mayEdit(get().now) && get().link !== "gone";
  if (!may && (pairs.length || b.pending || b.heldLead || b.placing)) return refuse();
  if (!pairs.length) return;
  if (pairs.length > 1000) {
    paint();
    return tell("tooMuch");
  }
  const op: Op = { id: crypto.randomUUID(), client, base: r.seq, kind, set: pairs };
  const back = stepOf(op.id, pairs, shown);
  if (step) {
    if (back) (step.from === "undo" ? redoes : undoes).push(back);
  } else if (back) {
    undoes.push(back);
    if (undoes.length > 120) undoes.shift();
    redoes = [];
  }
  shown = now;
  r = enqueue(r, op, sent);
  // whoever changes the same thing again has decided
  const touched = new Set(pairs.map(([k]) => k));
  const clashes = get().clashes.filter((c) => !c.keys.some((x) => touched.has(x.k)));
  set({ unsent: r.queue.length, ...(clashes.length < get().clashes.length ? { clashes } : {}) });
  steps();
  keepSoon();
  pumpSoon(isSetting(pairs) ? 250 : 0);
}
const WATCHED = ["moduleId", "wires", "customParts", "leads", "knobs", "power", "scope", "dmmMode", "dmm2Mode", "damaged", "fuses", "labMode", "pending", "heldLead", "placing"] as const;
function watch(s: BenchState, p: BenchState) {
  if (painting) return;
  if (s.stash?.by !== "shared") return void (get().now && shut());
  if (s.task !== p.task) keepSoon();
  if (noticed || WATCHED.every((k) => s[k] === p[k])) return;
  noticed = true;
  // one action may write several times before it is done
  queueMicrotask(() => noticed && collect());
}
/** lays keys on the bench as if done by hand; what cannot stand on this board is left out */
function put(pairs: Pair[]) {
  if (noticed) collect();
  const e = viewOf(r);
  const board = (pairs.find(([k]) => k === "module")?.[1] ?? e.get("module")) as string;
  for (const [k, v] of pairs) if (v === null) e.delete(k);
  else if (fits(k, v, board)) e.set(k, v);
  painting = true;
  useBench.setState({ ...benchOf(e, snapshotOf(bench())), pending: null, heldLead: null, selectedWire: null, placing: null });
  painting = false;
}
function go(from: "undo" | "redo") {
  if (noticed) collect();
  const list = from === "undo" ? undoes : redoes;
  const s = list.pop();
  if (!s) return;
  if (!mayEdit(get().now)) return void (steps(), refuse());
  const pairs = takeBack(s, viewOf(r));
  if (!pairs) {
    steps();
    const other = s.set.map(([k, v]) => (same(viewOf(r).get(k) ?? null, v) ? null : r.conf.get(k)?.by)).find(Boolean);
    return tell(other && other !== me ? "undoOther" : "undoGone", { n: nameOf(other ?? null) });
  }
  put(pairs);
  collect("undo", { from, to: s });
  steps();
}

// ───────────── to the server and back

interface News {
  seq: number;
  rev: number;
  ops?: Done[];
  state?: State;
  ended?: boolean;
  results?: Verdict[];
}
const MARK = 6000;
/** takes in what the server said; false = something is missing in between and must be asked for */
function absorb(x: News & Partial<Info>): boolean {
  if (noticed) collect();
  const was = get().now!;
  let gap = false,
    fresh: Done[] = [];
  if (x.state) {
    if (x.seq >= r.seq) {
      const before = viewOf(r);
      r = takeState(r, x.seq, x.state);
      const after = viewOf(r);
      fresh = [{ seq: x.seq, id: "", by: null, client: "", kind: "edit", set: before.size ? diff(before, after) : [] }];
    }
  } else if (x.ops) {
    const y = takeOps(r, x.ops);
    ({ r, gap } = y);
    fresh = y.fresh.filter((o) => o.client !== client);
  }
  const bad: Clash[] = [];
  if (x.results) {
    const y = takeVerdicts(r, x.results);
    r = y.r;
    bad.push(...y.clashes);
  }
  const patch: Partial<ShareState> = { unsent: r.queue.length };
  if (x.rev !== was.rev && x.title !== undefined) {
    const { seq: _s, ops: _o, state: _t, ended: _e, results: _r, ...rest } = x;
    patch.now = { ...was, ...rest } as Info;
    if (x.topic !== was.topic) dial(x.topic!);
    if (was.role !== x.role) tell(x.role === "viewer" ? "nowViewer" : "nowEditor");
    if (!was.ended_at && x.ended_at) tell("nowEnded");
    const more = x.comments!.filter((c) => c.by !== me && !was.comments.some((o) => o.id === c.id));
    if (more.length && was.rev) tell("newComment", { n: nameOf(more[0].by, patch.now) });
  }
  if (bad.length) {
    const gone = new Set(bad.map((c) => c.op.id));
    undoes = undoes.filter((s) => !gone.has(s.id));
    redoes = redoes.filter((s) => !gone.has(s.id));
    let list = get().clashes;
    for (const c of bad) {
      // the same thing refused twice is one question, about what was wanted last
      const twin = list.find((o) => o.keys.some((a) => c.keys.some((b) => a.k === b.k)));
      const now = new Map([...(twin?.op.set ?? []), ...c.op.set]);
      const keys = [...c.keys, ...(twin?.keys.filter((a) => !c.keys.some((b) => b.k === a.k)) ?? [])];
      list = [...list.filter((o) => o !== twin), twin ? { ...c, op: { ...c.op, set: [...now] }, keys } : c];
    }
    patch.clashes = list.slice(-20);
    steps();
  }
  if (fresh.length) {
    const at = Date.now();
    const seen = new Map(get().marks.filter((m) => at - m.at < MARK).map((m) => [m.k, m]));
    for (const o of fresh) for (const [k] of o.set) seen.set(k, { k, by: o.by, at });
    patch.marks = [...seen.values()].slice(-40);
    setTimeout(() => set((s) => ({ marks: s.marks.filter((m) => Date.now() - m.at < MARK) })), MARK + 50);
    if (get().page === "log" && get().log) void loadLog();
  }
  set(patch);
  paint();
  keepSoon();
  return !gap;
}

let pumping = false,
  pulling = false,
  wanted = false,
  fails = 0;
let pumpAt: ReturnType<typeof setTimeout> | undefined, retry: ReturnType<typeof setTimeout> | undefined, asker: ReturnType<typeof setTimeout> | undefined;
let last = 0;
/** knobs are gathered; everything else leaves at once */
function pumpSoon(gather: number) {
  if (pumping) return;
  const wait = Math.max(0, last + gather - Date.now());
  clearTimeout(pumpAt);
  pumpAt = setTimeout(() => void pump(), wait);
}
/** a request that failed: what is waiting stays, and is sent when there is a connection */
function failed(e: unknown) {
  const why = whyOf(e);
  if (why === "denied") {
    // no longer a member; what stands on the table can still be copied
    r = { ...r, queue: [] };
    line?.close();
    line = null;
    return set({ link: "gone", unsent: 0, here: [] });
  }
  if (why === "out") return set({ link: "out" });
  if (why !== "away" && why !== "wait") {
    // a change the server cannot read must not stand in the way of the next
    r = { ...r, queue: r.queue.slice(sent) };
    set({ unsent: r.queue.length });
    paint();
    tell("e_broken");
  } else set({ link: "away" });
  clearTimeout(retry);
  retry = setTimeout(() => void again(), Math.min(1500 * 2 ** fails++, 20_000));
}
const well = () => {
  fails = 0;
  if (get().link !== "live") set({ link: lineUp ? "live" : "asking" });
};
async function again() {
  if (!get().now || get().link === "gone") return;
  // the page came back without a connection: whose it is could not be asked yet, nor the line opened
  if (!line && !(await arrive())) return;
  if (r.queue.length) await pump();
  else await pull();
}
async function pump() {
  const mine = turn;
  const now = get().now;
  if (pumping || !now || !r.queue.length || ["gone", "out"].includes(get().link)) return;
  // nothing leaves before it is known that the same person is still signed in
  if (!line) return void again();
  pumping = true;
  sent = Math.min(r.queue.length, 20);
  last = Date.now();
  let more = false;
  try {
    const x = await api.rpc<News>("bench_push", { p_session: now.id, p_seq: r.seq, p_rev: now.rev, p_ops: r.queue.slice(0, sent) });
    if (mine !== turn) return;
    sent = 0;
    if (x.ended) {
      const lost = r.queue.length;
      r = { ...r, queue: [] };
      if (lost) tell("endedUnsent");
    }
    if (!absorb(x)) wanted = true;
    well();
    more = r.queue.length > 0;
  } catch (e) {
    if (mine !== turn) return;
    failed(e);
  } finally {
    if (mine === turn) {
      pumping = false;
      sent = 0;
    }
  }
  if (more) pumpSoon(isSetting(r.queue[0].set) ? 250 : 0);
  if (wanted) void pull();
}
async function pull() {
  const mine = turn;
  const now = get().now;
  if (!now || ["gone", "out"].includes(get().link)) return;
  if (pulling || pumping) return void (wanted = true);
  pulling = true;
  wanted = false;
  try {
    const x = await api.rpc<News>("bench_pull", { p_session: now.id, p_seq: r.seq, p_rev: now.rev });
    if (mine !== turn) return;
    if (!absorb(x)) wanted = true;
    well();
    if (r.queue.length) pumpSoon(0);
  } catch (e) {
    if (mine === turn) failed(e);
  } finally {
    if (mine === turn) pulling = false;
  }
  if (mine === turn && wanted) void pull();
}

let lineUp = false;
function dial(topic: string) {
  line?.close();
  lineUp = false;
  line = openLine(topic, client, me, {
    // one's own change is announced to oneself as well; the answer to it brings what is new
    news: (seq, rev) => (seq > r.seq || rev > (get().now?.rev ?? 0)) && void pull(),
    here: (here) => set({ here }),
    up: (yes) => {
      const was = lineUp;
      lineUp = yes;
      const l = get().link;
      if (l === "live" || l === "asking" || (l === "joining" && yes)) set({ link: yes ? "live" : "asking" });
      // something may have been called out before the line stood; and where it cannot stand at all
      // (a network that lets no such line through) the page asks from the first moment on
      if (yes || l === "joining") void pull();
      if (yes !== was) ask();
    },
  });
}
/** without the live line the page asks by itself; with it, now and then, in case a call was lost */
function ask() {
  clearTimeout(asker);
  asker = setTimeout(() => {
    if (document.visibilityState === "visible" && ["live", "asking"].includes(get().link)) void pull();
    ask();
  }, lineUp ? 20_000 : 2500);
}

// ───────────── what is kept on the device, so that nothing is lost with the connection or the page

const KEPT = "mosul-elab-share:";
interface Kept {
  user: string;
  seq: number;
  conf: State;
  queue: Op[];
  info: Info;
}
let keepAt: ReturnType<typeof setTimeout> | undefined;
function keep() {
  clearTimeout(keepAt);
  keepAt = undefined;
  const now = get().now;
  if (!now) return;
  const k: Kept = { user: me, seq: r.seq, conf: [...r.conf].map(([k, c]) => [k, c.v, c.seq, c.by, c.client]), queue: r.queue, info: { ...now, comments: [] , rev: 0 } };
  try {
    localStorage.setItem(`${KEPT}${now.id}:${client}`, JSON.stringify(k));
    localStorage.setItem(`${KEPT}open`, now.id);
  } catch {}
  keepRecord(me, now.id, bench().task);
}
const keepSoon = () => void (keepAt ??= setTimeout(keep, 400));
const keys = (head = KEPT) => {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(head));
  } catch {
    return [];
  }
};
/** what earlier pages of this person had not sent. A page that is still open may send it too: the server does nothing twice */
function leftOver(id: string, user: string): { queue: Op[]; kept: Kept | null } {
  const queue: Op[] = [];
  let best: Kept | null = null;
  for (const k of keys(`${KEPT}${id}:`)) {
    try {
      const x = JSON.parse(localStorage.getItem(k)!) as Kept;
      if (x.user === user || !user) {
        queue.push(...x.queue.filter((q) => !queue.some((o) => o.id === q.id)));
        if (!best || x.seq > best.seq) best = x;
      }
      localStorage.removeItem(k);
    } catch {}
  }
  return { queue, kept: best };
}
/** nothing of a shared bench stays on the device of somebody who signs out */
const forget = () => keys().forEach((k) => localStorage.removeItem(k));

// ───────────── opening and closing

function begin(info: Info, replica: Replica, task: TaskRecord | null) {
  turn++;
  pumping = pulling = wanted = noticed = false;
  sent = fails = last = 0;
  r = replica;
  undoes = [];
  redoes = [];
  const b = bench();
  if (b.stash?.by !== "shared") {
    b.borrowBench("shared", benchOf(viewOf(r), snapshotOf(b)));
    const e = info.experiment && EXPERIMENT_BY_ID[info.experiment] ? info.experiment : null;
    if (e) bench().setExperiment(e);
    // first of all the circuit: the tray of parts would cover half of it on a phone
    useUi.getState().setPartsOpen(false);
    // the parts of one's own bench were as warm as they were
    coolParts();
  }
  useBench.setState((s) => ({ stash: { ...s.stash!, title: info.title }, task, design: readDesign(info.design) }));
  set({ ...NOTHING, now: info, unsent: r.queue.length, seen: seenOf(info.id) });
  paint();
  steps();
  ownSteps.undo = () => go("undo");
  ownSteps.redo = () => go("redo");
  ends = [useBench.subscribe(watch)];
  const back = () => document.visibilityState === "visible" && void (fails = 0, again());
  const hide = () => keep();
  addEventListener("online", back);
  document.addEventListener("visibilitychange", back);
  addEventListener("pagehide", hide);
  ends.push(() => (removeEventListener("online", back), document.removeEventListener("visibilitychange", back), removeEventListener("pagehide", hide)));
  keep();
  ask();
}
/** stops listening; the table is somebody else's business */
function shut() {
  turn++;
  keepAt && keep();
  for (const t of [pumpAt, retry, asker, keepAt]) clearTimeout(t);
  keepAt = undefined;
  ends.forEach((f) => f());
  ends = [];
  line?.close();
  line = null;
  lineUp = false;
  ownSteps.undo = ownSteps.redo = null;
  const id = get().now?.id;
  if (id && !r.queue.length) keys(`${KEPT}${id}:`).forEach((k) => localStorage.removeItem(k));
  try {
    localStorage.removeItem(`${KEPT}open`);
  } catch {}
  useBench.setState({ mine: null });
  set(NOTHING);
}
/** back to one's own bench; what was not sent yet waits on the device until the shared one is opened again */
export function close() {
  shut();
  const { stash, task } = bench();
  if (stash?.by === "shared") {
    // the same assignment on one's own bench: what was written at the group's goes on there
    if (task && stash.task?.id === task.id && stash.task.user === task.user) useBench.setState({ stash: { ...stash, task } });
    bench().returnBench();
  }
  coolParts();
}

export async function open(id: string): Promise<void> {
  if (get().now?.id === id) return;
  if (bench().stash && bench().stash!.by !== "shared") throw new api.CloudError("busy_bench");
  const user = await api.whoIs();
  const x = await api.rpc<News & Info & { state: State }>("bench_pull", { p_session: id, p_seq: 0, p_rev: 0 });
  if (get().now) close();
  me = user;
  client = crypto.randomUUID();
  const { state, seq, ops: _o, ...info } = x;
  const task = await recordOf({ ...info, id }, me, bench().task, false);
  begin({ ...info, id }, { ...takeState(newReplica(), seq, state), queue: leftOver(id, me).queue }, task);
  dial(info.topic);
  if (r.queue.length) pumpSoon(0);
}
/** after a reload: the bench goes on from what the device kept, with or without a connection */
export async function resume(): Promise<void> {
  if (get().now) return;
  let id: string | null = null;
  try {
    id = localStorage.getItem(`${KEPT}open`);
  } catch {}
  const { queue, kept } = id ? leftOver(id, "") : { queue: [], kept: null };
  if (!id || !kept) {
    if (bench().stash?.by === "shared") bench().returnBench();
    return;
  }
  me = kept.user;
  client = crypto.randomUUID();
  // the table still shows it; what stands there and what was kept are the same thing
  if (bench().stash?.by === "shared") bench().returnBench();
  begin(kept.info, { ...takeState(newReplica(), kept.seq, kept.conf), queue }, await recordOf(kept.info, me, bench().task, true));
  await again();
}
let arriving = false;
/** after a reload: is it still the same person? then the live line */
async function arrive(): Promise<boolean> {
  if (arriving) return false;
  arriving = true;
  const mine = turn;
  try {
    const user = await api.whoIs();
    if (mine !== turn) return false;
    if (user !== me) {
      // somebody else has signed in on this device since
      close();
      forget();
      return false;
    }
    dial(get().now!.topic);
    return true;
  } catch (e) {
    if (mine === turn) failed(e);
    return false;
  } finally {
    arriving = false;
  }
}
useCloud.subscribe((s, p) => {
  if (s.who === p.who) return;
  if (s.who === "out" && p.who === "in") {
    set({ list: null });
    // the sign-in ran out: the bench waits for it to be renewed. Signing out by hand ends it here.
    if (s.said?.k === "e_out") return void (get().now && set({ link: "out" }));
    if (get().now) close();
    forget();
  }
  // back to the invitation that led to signing in
  if (s.who === "in" && get().token && s.me?.name) useBench.setState({ panel: "share" });
  if (s.who === "in" && get().now) {
    if (s.me!.id !== me) return close(), forget();
    if (get().link === "out") set({ link: "joining" }), get().now && dial(get().now!.topic), void again();
  }
});

// ───────────── conflicts

/** what the others did stays */
export const letBe = (c: Clash) => set((s) => ({ clashes: s.clashes.filter((x) => x !== c) }));
/** one's own version after all, now that both have been seen */
export function insist(c: Clash) {
  letBe(c);
  put(c.op.set);
  collect();
}

// ───────────── the panel

export async function loadList() {
  try {
    set({ list: await api.read<Row[]>("lab_sessions?select=id,title,owner,created_at,active_at,ended_at&order=active_at.desc&limit=100") });
  } catch (e) {
    say(word(whyOf(e)), undefined, false);
  }
}
/** makes a shared bench and opens it. For an assignment it is the bench of a group; somebody who is in a group already gets to that one */
export const makeBench = (title: string, fromHere: boolean, assignment: string | null = null) =>
  act("make", async () => {
    const b = bench();
    if (b.stash && b.stash.by !== "shared") throw new api.CloudError("busy_bench");
    const id = crypto.randomUUID();
    const design = fromHere && b.design ? { kind: b.design.kind, form: b.design.form, given: b.design.given, at: b.design.at } : null;
    const from = fromHere ? entriesOf({ ...snapshotOf(b), hidden: undefined }) : new Map<string, unknown>([["module", b.moduleId], ["power", true], ["mode", b.labMode ?? "teach"]]);
    const x = await api.rpc<{ ok: boolean; why?: string; session?: string }>("create_bench", { p_id: id, p_title: title.trim(), p_course: null, p_experiment: b.experimentId, p_client: crypto.randomUUID(), p_state: [...from], p_assignment: assignment, p_design: design });
    if (!x.session) need(x);
    await open(x.session ?? id);
    set({ page: "people" });
  });
export const openRow = (id: string) => act(`open:${id}`, () => open(id));
/** the secret part of a link, also when the whole link was pasted */
export const tokenIn = (x: string) => /(?:^|#bench=)([0-9a-f]{64})\s*$/.exec(x.trim())?.[1] ?? null;
export const join = (token: string) =>
  act("join", async () => {
    const a = await api.rpc<{ ok: boolean; why?: string; session: string }>("join_session", { p_token: token });
    if (!a.ok) {
      set({ token: null });
      throw new api.CloudError(`join_${a.why}`);
    }
    set({ token: null });
    await open(a.session);
  });
const id = () => get().now!.id;
export const loadInvites = async () => {
  try {
    const list = await api.read<Invite[]>(`session_invites?select=id,role,expires_at,revoked_at,uses&session_id=eq.${id()}&revoked_at=is.null&expires_at=gt.${new Date().toISOString()}&order=created_at.desc`);
    set({ invites: list });
  } catch {}
};
export const invite = (role: Role, hours: number) =>
  act("invite", async () => {
    const i = await api.rpc<{ id: string; token: string; expires_at: string }>("invite_to_session", { p_session: id(), p_role: role, p_hours: hours });
    set({ fresh: { id: i.id, url: `${location.origin}/#bench=${i.token}`, role, until: i.expires_at } });
    await loadInvites();
  });
export const revoke = (i: string) =>
  act(`revoke:${i}`, async () => {
    await api.rpc("revoke_invite", { p_invite: i });
    if (get().fresh?.id === i) set({ fresh: null });
    await loadInvites();
  });
export const setRole = (p: Person, role: Role) => act(`role:${p.id}`, async () => (await api.rpc("set_session_role", { p_session: id(), p_user: p.id, p_role: role }), await pull()));
export const removePerson = (p: Person) => act(`out:${p.id}`, async () => (await api.rpc("leave_session", { p_session: id(), p_user: p.id }), await pull(), await loadInvites()));
export const rename = (title: string) => act("rename", async () => (await api.rpc("set_bench", { p_session: id(), p_title: title }), await pull()));
export const leave = () =>
  act("leave", async () => {
    if (r.queue.length) await pump();
    const s = id();
    await api.rpc("leave_session", { p_session: s });
    close();
    keys(`${KEPT}${s}:`).forEach((k) => localStorage.removeItem(k));
    set({ list: null });
  });
export const end = () => act("end", async () => (await pump(), await api.rpc("end_session", { p_session: id() }), await pull()));
export const erase = (row: Pick<Row, "id" | "title">) =>
  act(`erase:${row.id}`, async () => {
    await api.rpc("delete_session", { p_session: row.id, p_title: row.title });
    if (get().now?.id === row.id) close();
    keys(`${KEPT}${row.id}:`).forEach((k) => localStorage.removeItem(k));
    await loadList();
  });

export const comment = (body: string, about: string | null, reading: Comment["reading"]) =>
  act("comment", async () => {
    await api.rpc("bench_say", { p_session: id(), p_id: crypto.randomUUID(), p_about: about, p_body: body, p_reading: reading });
    set({ about: null });
    await pull();
  });
/** what is selected on the bench or in the schematic becomes the subject of a new comment */
export function talkAbout(x: Target) {
  const own = x.kind === "part" && x.id.startsWith("u.") ? `part/${x.id.slice(2)}` : null;
  const cord = x.kind === "wire" ? bench().wires.find((w) => w.id === x.id) : null;
  const about = x.kind === "net" ? x.jack : (own ?? (cord ? wireKey(cord.a, cord.b) : x.id.startsWith("lead:") ? `lead/${x.id.slice(5)}` : x.id));
  set({ about: /^[A-Za-z0-9_.:/-]{1,90}$/.test(about) ? about : null, page: "talk", said: null });
  useBench.setState({ panel: "share" });
}
export const settle = (c: Comment, yes: boolean) => act(`done:${c.id}`, async () => (await api.rpc("bench_done", { p_comment: c.id, p_yes: yes }), await pull()));
export const unsay = (c: Comment) => act(`unsay:${c.id}`, async () => (await api.rpc("bench_unsay", { p_comment: c.id }), await pull()));

const LOG = 60;
export async function loadLog(more = false) {
  const now = get().now;
  if (!now) return;
  const old = more ? (get().log ?? []) : [];
  try {
    const rows = await api.read<Done2[]>(`bench_ops?select=seq,actor,at,kind,set&session_id=eq.${now.id}${old.length ? `&seq=lt.${old[old.length - 1].seq}` : ""}&order=seq.desc&limit=${LOG}`);
    if (get().now?.id === now.id) set({ log: [...old, ...rows] });
  } catch (e) {
    say(word(whyOf(e)), undefined, false);
  }
}
/** the circuit as it stands, among one's own saved work */
export function copy(name: string) {
  const b = bench();
  return useBench.getState().importSaves([{ v: SAVE_VERSION, id: "", name, date: Date.now(), experimentId: b.experimentId, step: b.step, snapshot: snapshotOf(b), results: {}, ...(b.design ? { design: b.design } : {}) }]) === 1;
}

const SEEN = "mosul-elab-share-seen";
function seenOf(s: string): number {
  try {
    return +(JSON.parse(localStorage.getItem(SEEN) ?? "{}")[s] ?? 0);
  } catch {
    return 0;
  }
}
/** the comments have been looked at */
export function sawTalk() {
  const now = get().now;
  if (!now?.comments.length) return;
  const at = Date.parse(now.comments[now.comments.length - 1].at);
  if (at <= get().seen) return;
  set({ seen: at });
  try {
    localStorage.setItem(SEEN, JSON.stringify({ ...JSON.parse(localStorage.getItem(SEEN) ?? "{}"), [now.id]: at }));
  } catch {}
}
export const unseen = (s: ShareState) => s.now?.comments.filter((c) => c.by !== me && Date.parse(c.at) > s.seen).length ?? 0;
export const isMe = (u: string | null) => u === me;
/** a link of an invitation; the part after # is never sent to a server */
export function takeLink() {
  const x = tokenIn(location.hash);
  if (!x) return;
  history.replaceState(null, "", location.pathname + location.search);
  set({ token: x });
}
