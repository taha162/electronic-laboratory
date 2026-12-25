"use client";
/** What the Physics Microscope looks at. Presentation only: it is not saved, and nothing here is on the bench. */
import { create } from "zustand";
import type { Changes } from "@/lab/whatIf";
import { useLive } from "@/lab/live";
import { useBench, type PanelId } from "@/store/bench";
import { useUi } from "../uiState";
import { t } from "../i18n";

export type MicroLevel = "edu" | "eng" | "phy";
interface MicroState {
  /** the part under the microscope (a solver id: "m.Q1", "u.S2") */
  id: string | null;
  level: MicroLevel;
  /** instant of a changing circuit, 0..1; null = where the part's current is largest */
  phase: number | null;
  /** the hypothetical values; empty = the real circuit only */
  changes: Changes;
  /** the drawings move */
  moving: boolean;
  /** the part stands large beside its page and covers the bench (a wide screen) */
  stage: boolean;
  /** on the stage: the picture of the crystal instead of the part */
  crystal: boolean;
  /** the panel to go back to */
  back: PanelId;
}
/** this file may arrive after a part was chosen: that one counts too */
const chosen = () => {
  const { sel } = useLive.getState();
  return sel?.kind === "part" ? sel.id : null;
};
export const useMicro = create<MicroState>(() => ({
  id: chosen(),
  level: "edu",
  phase: null,
  changes: {},
  moving: typeof matchMedia === "undefined" || !matchMedia("(prefers-reduced-motion: reduce)").matches,
  stage: true,
  crystal: false,
  back: "none",
}));

/** a part chosen in any of the views is the one under the microscope */
useLive.subscribe((s, p) => {
  if (s.sel !== p.sel && s.sel?.kind === "part" && s.sel.id !== useMicro.getState().id) useMicro.setState({ id: s.sel.id, phase: null });
});

/** another board: its Q1 is another transistor, and what was supposed of the last one does not carry over */
useBench.subscribe((s, p) => {
  if (s.moduleId !== p.moduleId) useMicro.setState({ id: null, phase: null, changes: {} });
});

/** choose a part, here and in every view */
export function lookAt(id: string | null) {
  useMicro.setState({ id, phase: null });
  useLive.getState().select(id ? { kind: "part", id } : null);
}

export function openMicro(id?: string) {
  const st = useBench.getState();
  if (useUi.getState().veil) return st.notify(t(st.lang, "huntVeil"));
  if (!st.may({ k: "micro" })) return;
  st.using("micro");
  if (id) lookAt(id);
  if (st.panel === "micro") return;
  useMicro.setState({ back: st.panel === "experiment" ? "experiment" : "none", stage: true });
  st.setPanel("micro");
}
/** closing goes back to the experiment's page if it was opened over it */
export function closeMicro() {
  const { back } = useMicro.getState();
  useBench.setState({ panel: back });
}
