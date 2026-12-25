"use client";
/** Whether the introduction is running, and whether it was ever offered. The steps themselves load with their card. */
import { create } from "zustand";
import { useBench } from "@/store/bench";
import { t } from "./i18n";

/** set once the tour was offered, taken or finished: it never opens by itself again */
const SEEN = "mosul-elab-welcomed";
export const useTour = create<{ on: boolean; offer: boolean; /** the present step points at one of the places */ places: boolean }>(() => ({ on: false, offer: false, places: false }));

function welcomed(): boolean {
  try {
    return localStorage.getItem(SEEN) === "1";
  } catch {
    return true;
  }
}
export function setWelcomed() {
  try {
    localStorage.setItem(SEEN, "1");
  } catch {}
  useTour.setState({ offer: false });
}
/**
 * "Enter the lab" was pressed: the home page with the experiments is the first thing in sight, with the tour offered in it on
 * the very first visit only. A link, an assignment or a borrowed bench has already said where to go.
 */
export function enterLab() {
  const s = useBench.getState();
  if (!welcomed()) {
    setWelcomed();
    useTour.setState({ offer: true });
  }
  if (s.panel !== "none" || s.stash || s.task) return;
  s.setPanel("home");
}
export function startTour() {
  const s = useBench.getState();
  if (s.stash?.by === "shared") return s.notify(t(s.lang, "sharedBusy"));
  setWelcomed();
  useTour.setState({ on: true });
}
