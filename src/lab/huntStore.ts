"use client";
/** The challenge that is on the bench: the student's readings and answers, kept over a reload. */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { t } from "@/ui/i18n";
import { flushStorage, useBench, type Snapshot } from "@/store/bench";
import { fixed } from "./dmm";
import { fmtEng } from "@/sim/measure";
import { getFrame } from "@/scope/scopeState";
import { useTour } from "@/ui/tourStore";
import { useUi } from "@/ui/uiState";
import { coolParts } from "./heat";
import { assess, checkRepair, compared, judge, NO_WORK, placeOf, readingNow, reference, sameReading, type HuntReading, type HuntWork, type Inst, type PointCheck, type Verdict } from "./hunt";
import { foundBench, HUNT_BY_ID, sameClaim, type Claim } from "./hunts";
import { wiringKey } from "./live";
import { readDvm, useSim } from "./simController";
import { simOnce } from "./simOnce";

export type HuntTab = "brief" | "evidence" | "diagnose" | "repair" | "result";
export const HUNT_TABS: HuntTab[] = ["brief", "evidence", "diagnose", "repair", "result"];
/** readings kept at most */
export const MAX_READINGS = 24;

interface HuntState {
  id: string | null;
  tab: HuntTab;
  work: HuntWork;
  /** finished or solution shown: everything may be looked at */
  over: boolean;
  /** the best score of each challenge */
  best: Record<string, number>;
  /** the last answer to a diagnosis */
  verdict: { claim: Claim; v: Verdict } | null;
  check: { ok: boolean; points: PointCheck[] } | null;
  /** something is being worked out */
  busy: "diagnose" | "check" | "finish" | null;
  setTab(t: HuntTab): void;
}
const FRESH = { work: NO_WORK, over: false, verdict: null, check: null, busy: null, tab: "brief" as const };

export const useHunt = create<HuntState>()(
  persist((set) => ({ id: null, ...FRESH, best: {}, setTab: (tab) => set({ tab }) }), {
    name: "mosul-elab-hunt",
    version: 1,
    partialize: ({ id, tab, work, over, best }) => ({ id, tab, work, over, best }),
    merge: (p, cur) => {
      const x = (p ?? {}) as Partial<HuntState>;
      const id = x.id && HUNT_BY_ID[x.id] && useBench.getState().stash?.by === "hunt" ? x.id : null;
      return { ...cur, best: x.best && typeof x.best === "object" ? x.best : {}, ...(id ? { id, tab: x.tab ?? "brief", work: { ...NO_WORK, ...x.work }, over: !!x.over } : {}) };
    },
  }),
);
const get = () => useHunt.getState();
const bench = () => useBench.getState();
const set = (p: Partial<HuntState>) => useHunt.setState(p);
const work = (p: Partial<HuntWork>) => set({ work: { ...get().work, ...p } });
export const huntNow = () => (get().id ? HUNT_BY_ID[get().id!] : null);

/** nothing may name the fault until the challenge is over */
function veil() {
  const on = !!get().id && !get().over;
  if (useUi.getState().veil === on) return;
  useUi.setState({ veil: on, ...(on ? { insight: false, flow: false, heat: false, schematic: false, inspect: false } : {}) });
}
if (typeof window !== "undefined") {
  useHunt.subscribe(veil);
  veil();
  // a bench left behind by a tour, or by a challenge that is no longer known, goes back to its owner;
  // this file may arrive a moment after the page, when a tour has just begun
  if (bench().stash && !useTour.getState().on && !["review", "shared"].includes(bench().stash!.by) && !get().id) bench().returnBench();
}

const put = (s: Snapshot, labMode: Snapshot["labMode"]) => {
  bench().borrowBench("hunt", { ...s, labMode });
  coolParts();
  // the fault must never outlive the challenge in the browser's storage
  flushStorage();
};
export function startHunt(id: string) {
  if (bench().stash?.by === "shared") return bench().notify(t(bench().lang, "sharedBusy"));
  put(foundBench(HUNT_BY_ID[id]), bench().labMode);
  set({ id, ...FRESH });
  if (bench().panel !== "hunt") bench().setPanel("hunt");
  useUi.getState().view("seat");
}
/** the bench as the student found it; the readings stay */
export function benchAsFound() {
  const h = huntNow();
  if (!h) return;
  put(foundBench(h), bench().labMode);
  work({ repaired: false });
  set({ check: null });
}
export function leaveHunt() {
  useUi.setState({ mark: null });
  set({ id: null, ...FRESH });
  bench().returnBench();
  coolParts();
}

/* ---- readings ---- */
/** the instruments that are connected, with what each shows now */
export function huntInstruments(): { inst: Inst; text: string | null }[] {
  const s = useSim.getState(),
    b = bench();
  const list: { inst: Inst; text: string | null }[] = [];
  const add = (inst: Inst, text: string | null) => placeOf(b, inst) && list.push({ inst, text });
  if (b.dmmMode !== "off") add("dmm", `${s.readings.dmm.text} ${s.readings.dmm.unit}`);
  if (b.dmm2Mode !== "off") add("dmm2", `${s.readings.dmm2.text} ${s.readings.dmm2.unit}`);
  const d = readDvm(s.readings, b.knobs, b.power);
  if (d.text) add("dvm", `${d.text} ${d.unit}`);
  add("m2", `${fixed(s.readings.meters.m2, 1)} mA`);
  const f = getFrame();
  for (const i of [0, 1] as const) {
    const m = f.meas[i];
    if (b.scope.ch[i].on) add(i ? "ch2" : "ch1", m && f.connected[i] ? `${fmtEng(m.vpp, "Vpp")} · avg ${fmtEng(m.mean, "V")}` : null);
  }
  return list;
}
/** the display belongs to the bench as it stands */
export const settled = () => {
  const s = useSim.getState(),
    b = bench();
  return s.error === null && !s.busy && !!s.result && !!s.built && s.built.snap.knobs === b.knobs && wiringKey(s.built.snap) === wiringKey(b);
};
export function recordReading(inst: Inst): "ok" | "same" | "full" | "wait" {
  const h = huntNow(),
    s = useSim.getState();
  const text = huntInstruments().find((x) => x.inst === inst)?.text;
  if (!h || !settled() || !text) return "wait";
  const rs = get().work.readings;
  // the screen's own settings are part of what was read, though the circuit does not depend on them
  const built = { ...s.built!, snap: { ...s.built!.snap, scope: bench().scope } };
  const r = readingNow(h, { r: s.result!, b: built }, inst, text, 1 + Math.max(0, ...rs.map((x) => x.id)));
  if (!r) return "wait";
  if (rs.some((x) => sameReading(x, r))) return "same";
  if (rs.length >= MAX_READINGS) return "full";
  work({ readings: [...rs, r] });
  void fill(r);
  return "ok";
}
const patch = (id: number, p: Partial<HuntReading>) => work({ readings: get().work.readings.map((r) => (r.id === id ? { ...r, ...p } : r)) });
async function fill(r: HuntReading) {
  const h = huntNow();
  if (!h || r.sus.length) return;
  const c = await compared(h, r, simOnce);
  if (huntNow() === h) patch(r.id, c);
}
export const markReading = (id: number, mark: "y" | "n") => patch(id, { mark });
export const dropReading = (id: number) => work({ readings: get().work.readings.filter((r) => r.id !== id) });

/* ---- hints, diagnosis, repair ---- */
export const moreHints = () => work({ hints: Math.min(get().work.hints + 1, huntNow()!.hints.length) });

export async function diagnose(claim: Claim) {
  const h = huntNow();
  if (!h || get().busy) return;
  set({ busy: "diagnose", verdict: null });
  const v = await judge(h, claim, get().work.readings, simOnce);
  if (huntNow() !== h) return;
  const claims = get().work.claims;
  // the same answer twice counts once
  if (!claims.some((c) => sameClaim(c.claim, claim))) work({ claims: [...claims, { claim, verdict: v.kind }] });
  set({ busy: null, verdict: { claim, v } });
}
/** a new part or a new cord in place of the old one; whether the old one was at fault shows only on the bench */
export function swap(el: string) {
  const h = huntNow();
  if (!h) return;
  const s = bench();
  const burnt = (s.damaged ?? []).includes(el);
  const bad = (s.hidden ?? []).some((x) => x.el === el);
  if (!burnt && !bad) work({ swaps: get().work.swaps + 1 });
  useBench.setState({ hidden: (s.hidden ?? []).filter((x) => x.el !== el), damaged: (s.damaged ?? []).filter((x) => x !== el) });
  set({ check: null });
}
/** the healthy values, worked out once per challenge and lab mode */
const refs = new Map<string, Promise<{ points: number[]; parts: string[] } | null>>();
export function healthy(): Promise<{ points: number[]; parts: string[] } | null> {
  const h = huntNow()!,
    mode = bench().labMode;
  const key = `${h.id}/${mode}`;
  if (!refs.has(key)) refs.set(key, reference(h, mode, simOnce).then((x) => (x ?? refs.delete(key), x)));
  return refs.get(key)!;
}
export async function checkNow() {
  const h = huntNow();
  if (!h || get().busy) return;
  set({ busy: "check", check: null });
  const want = await healthy();
  const { hidden, ...rest } = pick(bench());
  const c = want && (await checkRepair(h, { ...rest, ...(hidden?.length ? { hidden } : {}) }, want.points, simOnce));
  if (huntNow() !== h) return;
  set({ busy: null, check: c });
  if (c) work({ repaired: c.ok });
}
const pick = (s: Snapshot): Snapshot => ({ moduleId: s.moduleId, wires: s.wires, leads: s.leads, knobs: s.knobs, power: s.power, scope: s.scope, dmmMode: s.dmmMode, dmm2Mode: s.dmm2Mode, customParts: s.customParts, damaged: s.damaged, fuses: s.fuses, labMode: s.labMode, hidden: s.hidden });

export const answer = (k: number) => {
  const a = get().work.answers;
  if (!a.includes(k)) work({ answers: [...a, k] });
};
export async function finish(revealed: boolean) {
  const h = huntNow();
  if (!h || get().busy) return;
  set({ busy: "finish" });
  // readings whose comparison was cut short, by a reload for instance
  for (const r of get().work.readings) await fill(r);
  if (huntNow() !== h) return;
  if (revealed) work({ revealed: true });
  const total = assess(h, get().work).total;
  set({ busy: null, over: true, tab: "result", ...(revealed ? {} : { best: { ...get().best, [h.id]: Math.max(total, get().best[h.id] ?? 0) } }) });
}
