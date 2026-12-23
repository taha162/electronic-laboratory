"use client";
/** The design being worked on in the panel. Nothing here is on the bench or saved; placing it is a step of its own. */
import { create } from "zustand";
import { circuitVersion } from "@/lab/circuitVersion";
import { parseNum } from "@/lab/results";
import { solveBeside } from "@/lab/simOnce";
import { snapshotOf, useBench } from "@/store/bench";
import { checkDesign, tryBuilds, type Report, type Solve } from "@/design/check";
import { designCircuit, type Outcome } from "@/design/design";
import type { DesignKind } from "@/design/record";
import { bestUnit, fieldsOf, readSpec, specOf, type Fault, type Field, type Spec } from "@/design/spec";
import { readText, type Reading } from "@/design/understand";
import { LED_COLOR, valueText } from "@/lab/stock";
import { useUi } from "../uiState";
import type { Exchange } from "../ValueSelect";
import { W } from "./words";

/** a field as it is typed: its text and the size of its unit; "none" = the field's word for nothing */
export type Raw = Record<string, { t: string; k: number }>;
type Busy = "design" | "check" | "builds" | "bench";
interface DesignState {
  page: "choose" | "form" | "review" | "bench";
  kind: DesignKind;
  raw: Raw;
  /** the sentence and what was read from it */
  text: string;
  reading: Reading | null;
  /** faults are shown once the form was sent */
  sent: boolean;
  busy: Busy | null;
  /** working points solved since the work began */
  runs: number;
  out: Outcome | null;
  /** the parts as they were designed, where the person took another */
  was: Record<string, string>;
  builds: Awaited<ReturnType<typeof tryBuilds>> | "none" | null;
  /** the last check of the circuit on the bench */
  live: Report | null;
}
export const useDesign = create<DesignState>(() => ({
  page: useBench.getState().design ? "bench" : "choose",
  kind: "divider",
  raw: {},
  text: "",
  reading: null,
  sent: false,
  busy: null,
  runs: 0,
  out: null,
  was: {},
  builds: null,
  live: null,
}));
const get = useDesign.getState,
  set = useDesign.setState;

/* ---- the form ---- */
/** the form's answers, as readSpec takes them */
export function answers(kind: DesignKind, raw: Raw): Record<string, number | string | undefined> {
  return Object.fromEntries(
    fieldsOf(kind).map((f) => {
      const r = raw[f.id];
      if (!r || !r.t.trim()) return [f.id, undefined];
      if (f.type === "choice") return [f.id, r.t];
      return [f.id, r.t === "none" ? 0 : (parseNum(r.t) ?? NaN) * r.k];
    }),
  );
}
export const typed = (f: Field, x: number | string): Raw[string] => {
  if (typeof x === "string") return { t: x, k: 1 };
  if (f.none && x === 0) return { t: "none", k: f.units![0][1] };
  const [, k] = bestUnit(f, x);
  return { t: String(+(x / k).toPrecision(6)), k };
};
const rawOf = (kind: DesignKind, form: Record<string, number | string>): Raw => Object.fromEntries(fieldsOf(kind).filter((f) => f.id in form).map((f) => [f.id, typed(f, form[f.id])]));
export const formFaults = (s: Pick<DesignState, "kind" | "raw">): Fault[] => readSpec(s.kind, answers(s.kind, s.raw)).faults;

export function choose(kind: DesignKind) {
  set((s) => ({ kind, page: "form", sent: false, reading: null, raw: Object.fromEntries(Object.entries(s.raw).filter(([id]) => fieldsOf(kind).some((f) => f.id === id))) }));
}
export function readSentence() {
  const reading = readText(get().text);
  set({ reading });
  if (reading.kind) set({ kind: reading.kind, page: "form", sent: false, raw: rawOf(reading.kind, reading.form) });
}

/* ---- the work: one thing at a time; a new one or "stop" makes the old one's answer unwanted ---- */
let turn = 0;
export function stop() {
  turn++;
  // a design that was given up leaves its form, ready to be sent again
  set((s) => ({ busy: null, ...(s.page === "review" && !s.out ? { page: "form" as const } : {}) }));
}
async function work<T>(busy: Busy, job: (solve: Solve, wanted: () => boolean) => Promise<T>, then: (x: T) => void) {
  const mine = ++turn;
  const wanted = () => mine === turn;
  set({ busy, runs: 0 });
  const solve: Solve = async (key, build) => {
    if (!wanted()) return null;
    const y = await solveBeside(key, build);
    if (wanted()) set((s) => ({ runs: s.runs + 1 }));
    return y;
  };
  const x = await job(solve, wanted);
  if (!wanted()) return;
  set({ busy: null });
  then(x);
}

export function send() {
  const { kind, raw } = get();
  const { spec, faults } = readSpec(kind, answers(kind, raw));
  set({ sent: true });
  if (faults.length) return false;
  runDesign(spec);
  return true;
}
function runDesign(spec: Spec) {
  set({ page: "review", out: null, was: {}, builds: null });
  void work("design", (solve, wanted) => designCircuit(spec, solve, wanted), (out) => set({ out }));
}
/** the reasons behind the design on the bench: the same wishes give the same design */
export function openSheet() {
  const d = useBench.getState().design,
    spec = d && specOf(d);
  if (!spec) return;
  set({ kind: d.kind, raw: rawOf(d.kind, Object.fromEntries(Object.entries(d.form).filter(([id]) => spec.given.includes(id)))), reading: null });
  runDesign(spec);
}

/** another part of the drawer in the proposal; it counts for nothing until it is simulated */
export function exchange(id: string, to: Exchange) {
  const { out } = get();
  if (!out?.ok) return;
  stop();
  const old = out.snap.customParts.find((p) => p.id === id)!;
  const text = "value" in to ? valueText(old.kind, to.value) : to.model;
  const p = { ...old, ...to, ...("model" in to && old.kind === "LED" ? { color: LED_COLOR[to.model] } : { text }) };
  const snap = { ...out.snap, customParts: out.snap.customParts.map((q) => (q.id === id ? p : q)) };
  set((s) => {
    const first = s.was[id] ?? old.text ?? old.model ?? "";
    const { [id]: _, ...rest } = s.was;
    return { out: { ...out, snap }, builds: null, was: (p.text ?? p.model) === first ? rest : { ...rest, [id]: first } };
  });
}
export function recheck() {
  const { out } = get();
  if (!out?.ok) return;
  const { snap, at, spec } = out;
  void work("check", (solve) => checkDesign(snap, spec, at, solve), (report) => set((s) => (s.out?.ok && s.out.snap === snap ? { out: { ...s.out, report } } : {})));
}
export function sixBuilds() {
  const { out } = get();
  if (!out?.ok) return;
  void work("builds", (solve) => tryBuilds(out.snap, out.spec, out.at, solve), (b) => set({ builds: b ?? "none" }));
}

/* ---- the bench ---- */
export function place() {
  const { out } = get();
  const st = useBench.getState();
  if (!out?.ok || st.stash) return;
  stop();
  const { spec, snap, at, report } = out;
  const current = report.version === circuitVersion(snap);
  st.placeDesign(snap, { kind: spec.kind, form: spec.v, given: spec.given, at, ...(current ? { checked: { version: report.version, ok: report.ok } } : {}) }, W.backup[st.lang]);
  st.notify(W.placed[st.lang]);
  useUi.getState().setPartsOpen(false);
  set({ page: "bench", live: current && circuitVersion(useBench.getState()) === report.version ? report : null });
  // once the panel has made room for it
  setTimeout(() => useUi.getState().view("module"), 60);
}
export function checkBench() {
  const s = useBench.getState(),
    d = s.design,
    spec = d && !s.stash && specOf(d);
  const version = circuitVersion(s);
  if (!spec || get().live?.version === version) return;
  void work("bench", (solve) => checkDesign(snapshotOf(s), spec, d.at, solve), (live) => {
    set({ live });
    const now = useBench.getState().design;
    if (now && (now.checked?.version !== live.version || now.checked.ok !== live.ok) && circuitVersion(useBench.getState()) === live.version) useBench.getState().setDesign((q) => ({ ...q, checked: { version: live.version, ok: live.ok } }));
  });
}
// the circuit on the bench is another one (opened, undone, cleared): what was found belongs to the last
useBench.subscribe((s, p) => {
  if (s.design === p.design) return;
  if (!s.design) return set((d) => ({ live: null, ...(d.page === "bench" ? { page: "choose" as const } : {}) }));
  if (s.design.form !== p.design?.form) set({ live: null });
});
