"use client";
/** The four places of the lab, for the pills at the top and the bar at a phone's foot, and what covers the bench. */
import { useBench, type BenchState } from "@/store/bench";
import { useUi } from "./uiState";
import type { TKey } from "./i18n";

const st = () => useBench.getState();
const hunting = (s: BenchState) => s.stash?.by === "hunt";

/** an experiment is open and shown, not the list of them */
const inExperiment = (s: BenchState, list: boolean) => s.panel === "experiment" && !!s.experimentId && !list && !hunting(s);
export function useInExperiment() {
  const list = useUi((s) => s.expList);
  return useBench((s) => inExperiment(s, list));
}
/** a page that takes the whole screen: the bench and its tools rest behind it */
export type Full = "home" | "experiments" | "design" | null;
export function useFull(): Full {
  const list = useUi((s) => s.expList);
  const sky = useUi((s) => s.sky);
  return useBench((s) => (hunting(s) ? null : s.panel === "design" && sky ? "design" : s.panel === "home" ? "home" : s.panel === "experiment" && !inExperiment(s, list) ? "experiments" : null));
}

export const goHome = () => st().panel !== "home" && st().setPanel("home");
/** from the bench back to the experiment that is open on it; from anywhere else to the list */
export function goExperiments() {
  const s = st();
  if (s.panel === "none" || s.panel === "scope" || s.panel === "parts") return s.setPanel("experiment");
  useUi.setState({ expList: true });
  if (s.panel !== "experiment") {
    useBench.setState({ panel: "experiment" });
    useUi.setState({ expList: true });
  }
}
export const goBench = () => useBench.setState({ panel: "none" });

export interface Place {
  id: "home" | "experiments" | "bench" | "saves";
  icon: string;
  word: TKey;
  on: boolean;
  go(): void;
  mark: Record<string, string>;
}
/** a challenge or an assignment takes the place of the experiments while it has the bench */
export function usePlaces(): Place[] {
  const panel = useBench((s) => s.panel);
  const hunt = useBench(hunting),
    task = useBench((s) => !!s.task);
  const second: Place = hunt
    ? { id: "experiments", icon: "target", word: "s_hunt", on: panel === "hunt", go: () => panel !== "hunt" && st().setPanel("hunt"), mark: { "data-tour": "experiments", "data-hunt-open": "" } }
    : task
      ? { id: "experiments", icon: "flask", word: "s_task", on: panel === "task", go: () => panel !== "task" && st().setPanel("task"), mark: { "data-tour": "experiments", "data-task": "" } }
      : { id: "experiments", icon: "flask", word: "experiments", on: panel === "experiment" || panel === "hunt" || panel === "design", go: goExperiments, mark: { "data-tour": "experiments" } };
  return [
    { id: "home", icon: "home", word: "home", on: panel === "home", go: goHome, mark: { "data-home": "" } },
    second,
    { id: "bench", icon: "bench", word: "s_seat", on: panel === "none" || panel === "scope" || panel === "parts" || panel === "dmm" || panel === "micro", go: goBench, mark: { "data-to-bench": "" } },
    { id: "saves", icon: "saves", word: "myWork", on: panel === "saves", go: () => panel !== "saves" && st().setPanel("saves"), mark: { "data-tour": "saves" } },
  ];
}
