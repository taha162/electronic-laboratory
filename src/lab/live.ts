"use client";
/**
 * What the X-ray, the current view, the schematic and the inspector share: the reading of the last
 * solution (analysis.ts), what is selected, which quantity is shown, and one clock for the
 * slowed-down view. One solution, one clock, so the views always agree.
 */
import { startTransition, useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { useBench, type Snapshot } from "@/store/bench";
import { useUi } from "@/ui/uiState";
import { Analysis, type Path, type Quantity, type Target } from "./analysis";
import { circuitVersion } from "./circuitVersion";
import { niceMax } from "./scale";
import { useSim } from "./simController";

/** one period of the circuit is stretched over this many seconds */
export const SLOW_PERIOD = 4;
/** redraws per second of the slowed-down view: enough to follow, cheap on a phone */
const FPS = 12;

interface LiveState {
  quantity: Quantity;
  /** instant shown, 0..1 of a period */
  phase: number;
  playing: boolean;
  sel: Target | null;
  /** second selection: the path between the two is shown */
  sel2: Target | null;
  /** the next tap chooses `sel2` */
  picking: boolean;
  setQuantity(q: Quantity): void;
  setPhase(p: number): void;
  setPlaying(p: boolean): void;
  /** choose something in any of the views (null = nothing) */
  select(t: Target | null): void;
  setPicking(v: boolean): void;
}

export const sameTarget = (a: Target | null, b: Target | null) =>
  !!a && !!b && a.kind === b.kind && (a.kind === "net" ? a.jack === (b as typeof a).jack : a.id === (b as typeof a).id);

export const useLive = create<LiveState>((set, get) => ({
  quantity: "rms",
  phase: 0,
  playing: true,
  sel: null,
  sel2: null,
  picking: false,
  setQuantity: (quantity) => set({ quantity }),
  setPhase: (phase) => set({ phase: ((phase % 1) + 1) % 1 }),
  setPlaying: (playing) => set({ playing }),
  select: (t) => {
    const s = get();
    if (s.picking && t && s.sel) {
      if (!sameTarget(t, s.sel)) set({ sel2: t, picking: false });
      return;
    }
    set({ sel: t, sel2: null, picking: false });
    // a cord is also selected on the bench, with its colours and its delete button
    const wire = t?.kind === "wire" && useBench.getState().wires.some((w) => w.id === t.id) ? t.id : null;
    if (useBench.getState().selectedWire !== wire) useBench.setState({ selectedWire: wire });
  },
  setPicking: (picking) => set({ picking }),
}));

// a cord tapped on the bench is the selection of every view; what is gone is no longer selected
useBench.subscribe((s, p) => {
  const l = useLive.getState();
  if (s.selectedWire !== p.selectedWire && s.selectedWire && !(l.sel?.kind === "wire" && l.sel.id === s.selectedWire)) {
    if (l.picking) l.select({ kind: "wire", id: s.selectedWire });
    else useLive.setState({ sel: { kind: "wire", id: s.selectedWire }, sel2: null });
  } else if (s.selectedWire !== p.selectedWire && !s.selectedWire && l.sel?.kind === "wire" && !l.sel.id.includes(":")) useLive.setState({ sel: null, sel2: null, picking: false });
  if (s.moduleId !== p.moduleId) useLive.setState({ sel: null, sel2: null, picking: false });
  else if (s.wires !== p.wires || s.customParts !== p.customParts) {
    const gone = (t: Target | null) =>
      !!t && ((t.kind === "wire" && !t.id.includes(":") && !s.wires.some((w) => w.id === t.id)) || (t.kind === "part" && t.id.startsWith("u.") && !s.customParts.some((q) => `u.${q.id}` === t.id)));
    if (gone(l.sel)) useLive.setState({ sel: null, sel2: null, picking: false });
    else if (gone(l.sel2)) useLive.setState({ sel2: null });
  }
});

/* ---- the reading of the last solution ---- */
let last: { result: unknown; an: Analysis } | null = null;
/** built once per solution, and only when some view asks for it */
function analysisNow(): Analysis | null {
  const { built, result, error } = useSim.getState();
  if (!built || !result || error || !result.detail) return null;
  if (last?.result !== result) last = { result, an: new Analysis(built, result) };
  return last.an;
}

const keys = new WeakMap<object, string>();
const wiresKey = (w: Snapshot["wires"]) => {
  let k = keys.get(w);
  if (k === undefined) keys.set(w, (k = w.map((x) => `${x.id},${x.a},${x.b}`).join(";")));
  return k;
};
/** everything that decides what is connected to what (not knobs, not cord colours) */
export function wiringKey(s: Snapshot): string {
  const l = s.leads;
  return [s.moduleId, wiresKey(s.wires), Object.values(l).join(), Object.keys(l).join(), s.power, s.dmmMode, s.dmm2Mode, s.customParts.map((p) => `${p.id},${p.kind},${p.value},${p.model},${p.gpins}`).join(";"), (s.damaged ?? []).join(), (s.fuses ?? []).join(), s.labMode, (s.hidden ?? []).map((h) => h.el + h.what).join()].join("|");
}

/** the reading as it stands, or null while it does not belong to the present wiring */
export function currentAnalysis(): Analysis | null {
  const an = analysisNow();
  return an && wiringKey(an.built.snap) === wiringKey(useBench.getState()) ? an : null;
}
/** whether a reading was computed for exactly the circuit now on the bench, its knobs included */
export const isFresh = (an: Analysis): boolean => !useSim.getState().error && circuitVersion(an.built.snap) === circuitVersion(useBench.getState());

/**
 * A value the views redraw from, taken up just after the next painted frame: the knob or the cord in
 * hand answers first, the drawings follow. Several changes within a frame count as one.
 */
export function useAfterPaint<T>(get: () => T): T {
  const [v, set] = useState(get);
  useEffect(() => {
    let raf = 0,
      t: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        t = setTimeout(() => {
          raf = 0;
          startTransition(() => set(get));
        }, 0);
      });
    };
    const a = useSim.subscribe((s, p) => (s.version !== p.version || s.error !== p.error || s.result !== p.result) && later());
    const b = useBench.subscribe(later);
    later();
    return () => {
      a();
      b();
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [get]);
  return v;
}
export const useAnalysis = (): Analysis | null => useAfterPaint(currentAnalysis);

/** the electrical path between the two selections */
export function usePath(an: Analysis | null): Path | null {
  const a = useLive((s) => s.sel),
    b = useLive((s) => s.sel2);
  return useMemo(() => (an && a && b ? an.path(a, b) : null), [an, a, b]);
}

/** the end of the voltage scale; it changes in round steps, so colours do not flicker */
export const scaleMax = (an: Analysis | null) => niceMax(Math.max(an?.extremes().v ?? 1, 0.5));

export const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---- one clock for the slowed-down view and the running dashes ---- */
let timer: ReturnType<typeof setTimeout> | null = null;
let at = 0;
/** which parts of the clock are needed now */
function needs() {
  const l = useLive.getState(),
    u = useUi.getState();
  return {
    phase: l.quantity === "inst" && l.playing && (u.insight || u.flow || u.schematic) && !!useSim.getState().result?.detail?.period,
    // a paused instant stands still, its currents too
    dash: u.flow && !(l.quantity === "inst" && !l.playing) && !reducedMotion(),
  };
}
function tick() {
  const n = needs();
  if (!n.phase && !n.dash) return void (timer = null);
  const now = performance.now();
  const dt = Math.min(now - at, 400) / 1000;
  at = now;
  if (!document.hidden) {
    if (n.phase) useLive.setState((s) => ({ phase: (s.phase + dt / SLOW_PERIOD) % 1 }));
    if (n.dash)
      for (const el of document.querySelectorAll<SVGPathElement>("[data-flow]")) {
        const [v, len] = el.dataset.flow!.split(" ").map(Number);
        // never more than a third of a dash and gap at once, or it would seem to run backwards
        const by = Math.sign(v) * Math.min(Math.abs(v) * dt, len / 3);
        el.style.strokeDashoffset = String(((parseFloat(el.style.strokeDashoffset) || 0) + by) % len);
      }
  }
  // a slow phone gets fewer frames, not a busy one: the drawing takes at most about a third of the time
  requestAnimationFrame(() => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      const cost = performance.now() - now;
      timer = setTimeout(tick, Math.min(Math.max(1000 / FPS - cost, cost * 2), 300));
    };
    ch.port2.postMessage(0);
  });
}
function runClock() {
  if (timer) return;
  const n = needs();
  if (!n.phase && !n.dash) return;
  at = performance.now();
  timer = setTimeout(tick, 1000 / FPS);
}
if (typeof window !== "undefined") {
  if (reducedMotion()) useLive.setState({ playing: false });
  useLive.subscribe((s, p) => {
    if (s.quantity !== p.quantity || s.playing !== p.playing) runClock();
  });
  useUi.subscribe(runClock);
  useSim.subscribe(runClock);
}
