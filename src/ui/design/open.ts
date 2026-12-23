"use client";
/** The way into the design panel. It is part of the first page, so it brings nothing of the panel with it. */
import { useBench, type PanelId } from "@/store/bench";
import { t } from "../i18n";

let back: PanelId = "none";
export function openDesign() {
  const st = useBench.getState();
  // a challenge or the tour has the table
  if (!st.may({ k: "design" })) return;
  // on a shared bench or a hand-in that came with a design, its circuit can be checked against its goal
  if (st.stash && !st.design) return st.notify(t(st.lang, st.stash.by === "tour" ? "tourSaves" : st.stash.by === "shared" ? "sharedBusy" : "designNotNow"));
  if (!st.stash && !st.may({ k: "board" })) return;
  if (st.panel === "design") return;
  back = st.panel === "experiment" ? "experiment" : "none";
  st.setPanel("design");
}
/** closing goes back to the experiment's page if the panel was opened over it and the bench is still that one */
export function closeDesign() {
  useBench.setState((s) => ({ panel: s.experimentId ? back : "none" }));
}
