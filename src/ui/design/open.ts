"use client";
/** The way into the design panel. It is part of the first page, so it brings nothing of the panel with it. */
import { useBench, type PanelId } from "@/store/bench";
import { t } from "../i18n";

let back: PanelId = "none";
export function openDesign() {
  const st = useBench.getState();
  // a challenge or the tour has the table
  if (st.stash) return st.notify(t(st.lang, st.stash.by === "tour" ? "tourSaves" : st.stash.by === "shared" ? "sharedBusy" : "designNotNow"));
  if (!st.may({ k: "design" }) || !st.may({ k: "board" })) return;
  if (st.panel === "design") return;
  back = st.panel === "experiment" ? "experiment" : "none";
  st.setPanel("design");
}
/** closing goes back to the experiment's page if the panel was opened over it and the bench is still that one */
export function closeDesign() {
  useBench.setState((s) => ({ panel: s.experimentId ? back : "none" }));
}
