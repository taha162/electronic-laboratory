"use client";
/** Whether the introduction is running, and whether it was ever offered. The steps themselves load with their card. */
import { create } from "zustand";
import { useBench } from "@/store/bench";
import { t } from "./i18n";

/** set once the tour was offered, taken or finished: it never opens by itself again */
const SEEN = "mosul-elab-welcomed";
export const useTour = create<{ on: boolean; offer: boolean }>(() => ({ on: false, offer: false }));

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
/** after the intro of the very first visit; a card at the side, and not asked again */
export function offerTour() {
  if (welcomed()) return;
  setWelcomed();
  useTour.setState({ offer: true });
}
export function startTour() {
  const s = useBench.getState();
  if (s.stash?.by === "shared") return s.notify(t(s.lang, "sharedBusy"));
  setWelcomed();
  useTour.setState({ on: true });
}
