"use client";
/** The guide's memory (which remark was told how far, what was skipped) and what it may do when asked. */
import { create } from "zustand";
import { useBench } from "@/store/bench";
import { getFrame } from "@/scope/scopeState";
import { changeBoard } from "@/ui/board";
import { useUi } from "@/ui/uiState";
import { effectiveStep, EXPERIMENT_BY_ID } from "./experiments";
import { guideNow, type Act, type Issue } from "./guide";
import { currentAnalysis } from "./live";
import { goStage, recordWave } from "./record";
import { useSim } from "./simController";
import type { WireColor } from "./types";

interface GuideState {
  issue: Issue | null;
  /** how many remarks of the present issue have been told */
  level: number;
  skipped: Set<string>;
  /** the student asked to be shown the sockets in this step: the next cords start there */
  showing: string | null;
  /** short word on what was just settled */
  solved: number;
}
export const useGuide = create<GuideState>(() => ({ issue: null, level: 1, skipped: new Set(), showing: null, solved: 0 }));

const B = () => useBench.getState();
const panel = () => B().panel !== "experiment" && B().setPanel("experiment");
const stepKey = () => `${B().experimentId}/${B().step}`;
/** levels already reached: a remark that comes back is not begun again from the start */
const told = new Map<string, number>();

export function look() {
  const { built, result, error, readings, busy } = useSim.getState();
  const an = currentAnalysis();
  return guideNow({ fresh: !busy && (error !== null || !!an), built, result, error, readings, an, frame: result ? getFrame() : null }, useGuide.getState().skipped);
}
/** read the bench again and show what comes first now */
export function refresh() {
  const issue = look();
  const g = useGuide.getState();
  if (issue === "wait") return;
  if (issue.key === g.issue?.key) {
    // the wording may carry a new reading; the level stays
    if (JSON.stringify(issue) !== JSON.stringify(g.issue)) useGuide.setState({ issue });
    return mark();
  }
  if (g.issue) told.set(g.issue.key, g.level);
  const cord = issue.kind === "missing" && !!issue.pair;
  const start = Math.max(told.get(issue.key) ?? 1, cord && g.showing === stepKey() ? 2 : 1);
  useGuide.setState({ issue, level: Math.min(start, issue.say.length), solved: g.issue && g.issue.kind !== "next" ? g.solved + 1 : g.solved });
  mark();
}
/** what is ringed on the bench follows the remark that is shown */
function mark() {
  const { issue, level } = useGuide.getState();
  const on = useUi.getState().guide && issue && (level >= 2 || issue.free);
  const next = on ? { pair: issue.pair ?? null, ghost: level >= 3, sels: issue.marks } : null;
  if (JSON.stringify(next) !== JSON.stringify(useUi.getState().mark)) useUi.setState({ mark: next });
}
export function more() {
  const { issue, level } = useGuide.getState();
  if (!issue || level >= issue.say.length) return;
  useGuide.setState({ level: level + 1, ...(issue.pair ? { showing: stepKey() } : {}) });
  mark();
}
export function skip() {
  const { issue, skipped } = useGuide.getState();
  if (issue) useGuide.setState({ skipped: new Set(skipped).add(issue.key) });
  refresh();
}
export function openGuide() {
  useUi.getState().setGuide(true);
  refresh();
}
export function closeGuide() {
  useUi.setState({ guide: false, mark: null });
}

/** done only when the student asks for it; every change of the bench can be undone */
export function perform(a: Act) {
  const s = B();
  switch (a.do) {
    case "experiments":
      return panel();
    case "power":
      return s.setPower(!s.power);
    case "repair":
      return s.repairAll();
    case "undo":
      return s.undo();
    case "board":
      return changeBoard(a.id);
    case "fuse":
      return s.replaceFuse(a.id);
    case "remove":
      return s.removeWire(a.id);
    case "wire":
      if (!s.may({ k: "show" })) return;
      s.using("show");
      s.addWire(a.pair[0], a.pair[1], a.color as WireColor | undefined, a.kind, "app");
      return;
    case "lead":
      if (!s.may({ k: "show" })) return;
      s.using("show");
      return s.attachLead(a.id, a.to);
    case "mode":
      return a.which === "dmm" ? s.setDmmMode(a.mode) : s.setDmmMode(a.mode, "dmm2");
    case "knob":
      return s.setKnob(a.id, a.v);
    case "scope":
      return s.setScope((x) => ({ ...x, ch: x.ch.map((c, i) => (i === a.ch ? { ...c, ...a.set } : c)) as typeof x.ch }));
    case "tdiv":
      return s.setScope((x) => ({ ...x, tdiv: a.v }));
    case "step":
      s.setStep(a.id);
      goStage(s.experimentId!, "do");
      return;
    case "table":
    case "analyze":
      goStage(s.experimentId!, a.do === "table" ? "do" : "analyze");
      // on a phone the table is in the page, not in the strip
      if (useUi.getState().sheet === "strip") useUi.setState({ sheet: "half" });
      return panel();
    case "wave":
      return void recordWave(s.experimentId!);
  }
}
/** the step's own title, for the head of the card */
export function stepTitle() {
  const { experimentId, step, lang } = B();
  const e = experimentId ? EXPERIMENT_BY_ID[experimentId] : null;
  return e ? effectiveStep(e, step).title[lang] : null;
}
