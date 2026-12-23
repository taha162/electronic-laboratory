"use client";
import { create } from "zustand";
import { useBench } from "@/store/bench";

export type InstTab = "meters" | "sources" | "heat" | "mode";

/** transient UI state that should not be persisted */
interface UiState {
  hover: { id: string; label: string } | null;
  /** knob whose touch-friendly control sheet is open */
  ctrl: string | null;
  /** last requested view of the bench (Dock chips) */
  viewCmd: { name: string; t: number } | null;
  /** first frame drawn */
  ready: boolean;
  /** "X-ray": show node voltages on every connected socket */
  insight: boolean;
  /** show the current in every cord, printed line and component */
  flow: boolean;
  /** the live schematic is open beside the bench */
  schematic: boolean;
  /** its contents: the drawing, or the same values as tables */
  schematicView: "drawing" | "table";
  /** a tap on the bench reads the socket or component instead of wiring */
  inspect: boolean;
  /** the guide's card is open */
  guide: boolean;
  /** what the guide or the tour points at: elements by selector, and two points of the bench to join */
  mark: { sels: string[]; pair: [string, string] | null; ghost: boolean } | null;
  /** on an upright phone the experiment's panel leaves the upper half of the bench in view */
  low: boolean;
  /** the free breadboard's parts drawer is open; it stands where the analysis dock does, so opening a view closes it */
  partsOpen: boolean;
  /** a Fault Hunt is on: no view, alert or explanation may name what is wrong */
  veil: boolean;
  /** page of the instruments panel */
  instTab: InstTab;
  setHover(h: UiState["hover"]): void;
  setCtrl(id: string | null): void;
  view(name: string): void;
  setReady(r: boolean): void;
  setInsight(v: boolean): void;
  setFlow(v: boolean): void;
  setSchematic(v: boolean): void;
  setInspect(v: boolean): void;
  setGuide(v: boolean): void;
  setPartsOpen(v: boolean): void;
}
/** while a fault is hidden (`veil`) nothing opens a view that would show it */
export const useUi = create<UiState>((set) => ({
  hover: null,
  ctrl: null,
  viewCmd: null,
  ready: false,
  insight: false,
  flow: false,
  schematic: false,
  schematicView: "drawing",
  inspect: false,
  guide: false,
  mark: null,
  low: false,
  partsOpen: true,
  instTab: "meters",
  veil: useBench.getState().stash?.by === "hunt",
  setHover: (hover) => set({ hover }),
  setCtrl: (ctrl) => set({ ctrl }),
  view: (name) => set({ viewCmd: { name, t: Date.now() } }),
  setReady: (ready) => set({ ready }),
  setInsight: (insight) => set((s) => (s.veil && insight ? {} : { insight, inspect: s.inspect && (insight || s.flow || s.schematic), partsOpen: s.partsOpen && !insight })),
  setFlow: (flow) => set((s) => (s.veil && flow ? {} : { flow, inspect: s.inspect && (flow || s.insight || s.schematic), partsOpen: s.partsOpen && !flow })),
  setSchematic: (schematic) => set((s) => (s.veil && schematic ? {} : { schematic, inspect: s.inspect && (schematic || s.insight || s.flow), partsOpen: s.partsOpen && !schematic })),
  setInspect: (inspect) => set((s) => (s.veil && inspect ? {} : { inspect })),
  setGuide: (guide) => set((s) => (s.veil && guide ? {} : { guide })),
  setPartsOpen: (partsOpen) => set({ partsOpen }),
}));

/** open the instruments panel at one of its pages */
export function openInstruments(instTab: InstTab) {
  useUi.setState({ instTab });
  if (useBench.getState().panel !== "dmm") useBench.getState().setPanel("dmm");
}
