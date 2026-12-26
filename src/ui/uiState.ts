"use client";
import { create } from "zustand";
import { useBench, type PanelId } from "@/store/bench";

/** transient UI state that should not be persisted */
interface UiState {
  hover: { id: string; label: string } | null;
  /** knob whose touch-friendly control sheet is open */
  ctrl: string | null;
  /** last requested view of the bench (Dock chips) */
  viewCmd: { name: string; t: number } | null;
  /** first frame drawn */
  ready: boolean;
  // the Inside View: the bench coloured by its voltages, its currents or its heat, one of the three, beside the drawing of the circuit
  /** the voltage of every point */
  insight: boolean;
  /** the current in every cord, printed line and component */
  flow: boolean;
  /** how hot each part is */
  heat: boolean;
  /** the live schematic is open beside the bench */
  schematic: boolean;
  /** its contents: the drawing, the same values as tables, or the whole circuit on one page */
  schematicView: "drawing" | "table" | "flow";
  /** a tap on the bench reads the socket or component instead of wiring */
  inspect: boolean;
  /** the guide's card is open */
  guide: boolean;
  /** what the guide or the tour points at: elements by selector, and two points of the bench to join */
  mark: { sels: string[]; pair: [string, string] | null; ghost: boolean } | null;
  /** a place on the bench to bring into view: elements by selector, the one that is needed now, and whether to go close to it */
  follow: { at: string[]; focus: number; zoom: boolean; t: number } | null;
  /** how much of a phone's screen the open page takes: all of it, the lower half, or (an experiment while wiring) one strip */
  sheet: "strip" | "half" | "full";
  /** the half of the stage at the bench that the student asked for; null = wiring until everything is in place, then measuring */
  half: "wire" | "measure" | null;
  /** what has just been finished: a circuit, or the whole experiment; its page lies over everything */
  done: { exp: string; circuit: string | null } | null;
  /** the page of experiments shows their list, also while one of them is open */
  expList: boolean;
  /** a tap that could have meant several sockets: the student says which */
  choose: { x: number; y: number; ids: string[]; /** a second tap at once was meant to zoom in */ again?: () => void } | null;
  /** the free breadboard's parts drawer is open; it stands where the analysis dock does, so opening a view closes it */
  partsOpen: boolean;
  /** the first page of the design lab covers the bench */
  sky: boolean;
  /** a Fault Hunt is on: no view, alert or explanation may name what is wrong */
  veil: boolean;
  setHover(h: UiState["hover"]): void;
  setCtrl(id: string | null): void;
  view(name: string): void;
  setReady(r: boolean): void;
  setInsight(v: boolean): void;
  setFlow(v: boolean): void;
  setHeat(v: boolean): void;
  setSchematic(v: boolean): void;
  setInside(v: boolean): void;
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
  heat: false,
  schematic: false,
  schematicView: "drawing",
  inspect: false,
  guide: false,
  mark: null,
  follow: null,
  sheet: "full",
  half: null,
  done: null,
  expList: false,
  choose: null,
  partsOpen: true,
  sky: false,
  veil: useBench.getState().stash?.by === "hunt",
  setHover: (hover) => set({ hover }),
  setCtrl: (ctrl) => set({ ctrl }),
  view: (name) => set({ viewCmd: { name, t: Date.now() } }),
  setReady: (ready) => set({ ready }),
  setInsight: (insight) => set((s) => (s.veil && insight ? {} : { insight, flow: s.flow && !insight, heat: s.heat && !insight, inspect: s.inspect && (insight || s.flow || s.schematic), partsOpen: s.partsOpen && !insight })),
  setFlow: (flow) => set((s) => (s.veil && flow ? {} : { flow, insight: s.insight && !flow, heat: s.heat && !flow, inspect: s.inspect && (flow || s.insight || s.schematic), partsOpen: s.partsOpen && !flow })),
  setHeat: (heat) => set((s) => (s.veil && heat ? {} : heat ? { heat, schematic: true, insight: false, flow: false, inspect: false, partsOpen: false } : { heat })),
  setSchematic: (schematic) => set((s) => (s.veil && schematic ? {} : { schematic, heat: s.heat && schematic, inspect: s.inspect && (schematic || s.insight || s.flow), partsOpen: s.partsOpen && !schematic })),
  setInside: (on) => set((s) => (s.veil && on ? {} : on ? { schematic: true, insight: !s.flow && !s.heat, partsOpen: false } : { schematic: false, insight: false, flow: false, heat: false, inspect: false })),
  setInspect: (inspect) => set((s) => (s.veil && inspect ? {} : { inspect })),
  setGuide: (guide) => set((s) => (s.veil && guide ? {} : { guide })),
  setPartsOpen: (partsOpen) => set({ partsOpen }),
}));

// opened again, the page is where the student was working
useBench.subscribe((s, p) => p.panel === "experiment" && s.panel !== "experiment" && useUi.setState({ expList: false }));

/** pages that stand beside the bench (the scope's floats over it, the parts drawer is on the other side) */
export const besideBench = (p: PanelId) => p !== "none" && p !== "scope" && p !== "parts";

/** "where does the current go": the whole circuit on one page, coloured by its currents on the bench */
export function openFlow() {
  const ui = useUi.getState();
  if (ui.veil) return;
  useUi.setState({ schematicView: "flow" });
  ui.setFlow(true);
  ui.setInside(true);
}
