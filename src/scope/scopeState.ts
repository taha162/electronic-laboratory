"use client";
import { create } from "zustand";
import { useBench, SEQ_TDIV, vdivSteps, type ScopeSettings } from "@/store/bench";
import { useSim } from "@/lab/simController";
import { canvasBlob, saveFile } from "@/ui/download";
import { acquire, DIV_X, NO_FRAME, KEYS, renderScope, SCREEN_H, SCREEN_W, type AcquireOpts, type ScopeFrame } from "./renderScope";
import type { SimResult } from "@/sim/types";

/** UI-only scope state */
export const useScopeUi = create<{ measure: boolean; key: number | null; toggleMeasure(): void; flash(k: number): void }>((set) => ({
  measure: false,
  key: null,
  toggleMeasure: () => set((s) => ({ measure: !s.measure })),
  flash: (k) => {
    set({ key: k });
    setTimeout(() => set({ key: null }), 180);
  },
}));

let lastRes: SimResult | null = null;
let lastS: ScopeSettings | null = null;
let lastOpts: AcquireOpts = {};
let frame: ScopeFrame = NO_FRAME;

/** current displayed acquisition (memoised; frozen while STOPped) */
export function getFrame(): ScopeFrame {
  const s = useBench.getState().scope;
  const { result: res, built } = useSim.getState();
  if (!s.run && frame.t) {
    if (s !== lastS) {
      // allow re-scaling of a stopped record
      lastS = s;
      frame = acquire(s, lastRes, lastOpts);
    }
    return frame;
  }
  if (res !== lastRes || s !== lastS) {
    lastRes = res;
    lastS = s;
    // a stopped record keeps the mode it was taken in
    lastOpts = { real: built?.mode === "real", open: built?.open };
    frame = acquire(s, res, lastOpts);
    // a frame may be asked for while React renders, so the store is changed just after
    if (s.trig.mode === "single" && frame.triggered) queueMicrotask(() => useBench.getState().setScope((x) => (x.run ? { ...x, run: false } : x)));
  }
  return frame;
}

export function drawScopeTo(ctx: CanvasRenderingContext2D, time: number) {
  const s = useBench.getState().scope;
  const sim = useSim.getState();
  const ui = useScopeUi.getState();
  renderScope(ctx, { frame: getFrame(), s, on: true, busy: sim.busy, failed: sim.error !== null, time, showMeasureTable: ui.measure, highlightKey: ui.key, real: lastOpts.real });
}

function nearest(seq: number[], target: number, roundUp = true) {
  for (const v of seq) if (roundUp ? v >= target : v >= target * 0.999) return v;
  return seq[seq.length - 1];
}

/** AUTO SET: choose V/div, time/div and trigger from the measured signals */
export function autoSet() {
  const st = useBench.getState();
  const sim = useSim.getState();
  if (!sim.result || !sim.built) return;
  const open = sim.built.open;
  const ms = sim.ch;
  st.setScope((s) => {
    const ch = s.ch.map((c, i) => {
      const m = ms[i];
      // a channel without a signal keeps its settings
      if (!m || open.has(`ch${i + 1}`)) return c;
      const span = c.coupling === "AC" ? m.vpp : Math.max(Math.abs(m.max), Math.abs(m.min)) * 2;
      const vdiv = nearest(vdivSteps(c.probe), Math.max(span, 0.02) / 6);
      return { ...c, on: true, vdiv, pos: 0 };
    }) as ScopeSettings["ch"];
    const fs = [ms[0]?.freq ?? 0, ms[1]?.freq ?? 0].filter((f) => f > 0);
    let tdiv = s.tdiv;
    if (fs.length) tdiv = nearest(SEQ_TDIV, 2.5 / Math.min(...fs) / DIV_X);
    const src: 0 | 1 = ms[0] && ms[0].vpp > 1e-3 ? 0 : 1;
    const m = ms[src];
    const level = m ? (ch[src].coupling === "AC" ? 0 : (m.max + m.min) / 2) : 0;
    return { ...s, ch, tdiv, hpos: 0, run: true, trig: { ...s.trig, src, level, mode: "auto" } };
  });
}

export function saveScreenshot() {
  const c = document.createElement("canvas");
  c.width = SCREEN_W * 2;
  c.height = SCREEN_H * 2;
  drawScopeTo(c.getContext("2d")!, performance.now() / 1000);
  canvasBlob(c).then((b) => saveFile(b, `FNIRSI_${new Date().toISOString().replace(/[:.]/g, "-")}.png`));
}

function nothing() {
  const st = useBench.getState();
  st.notify(st.lang === "ar" ? "لا توجد موجة على الشاشة لحفظها" : "There is no waveform on the screen to save");
}

export function saveWaveCsv() {
  const f = getFrame();
  if (!f.t || useSim.getState().error) return nothing();
  const on = useBench.getState().scope.ch;
  const rows = ["t_s,ch1_V,ch2_V"];
  for (let i = 0; i < f.t.length; i++) rows.push(`${f.t[i].toExponential(6)},${on[0].on ? (f.v[0]?.[i]?.toFixed(5) ?? "") : ""},${on[1].on ? (f.v[1]?.[i]?.toFixed(5) ?? "") : ""}`);
  saveFile(new Blob([rows.join("\n")], { type: "text/csv" }), `FNIRSI_wave_${lastOpts.real ? "reallab" : "teaching"}_${Date.now()}.csv`);
}

/** handle a touch on the scope screen (native 800 x 480 pixel coordinates) — returns true if consumed */
export function screenTouch(px: number, py: number): boolean {
  const st = useBench.getState();
  const ui = useScopeUi.getState();
  if (px >= KEYS.x && py >= KEYS.y && py < KEYS.y + 8 * KEYS.pitch) {
    const k = Math.floor((py - KEYS.y) / KEYS.pitch);
    ui.flash(k);
    switch (k) {
      case 0:
        st.setPanel("scope");
        break;
      case 1:
        st.setScope((s) => ({ ...s, run: !s.run }));
        break;
      case 2:
        autoSet();
        break;
      case 3:
        st.setScope((s) => ({ ...s, cursors: s.cursors === "t" ? "off" : "t" }));
        break;
      case 4:
        st.setScope((s) => ({ ...s, cursors: s.cursors === "v" ? "off" : "v" }));
        break;
      case 5:
        ui.toggleMeasure();
        break;
      case 6:
        saveScreenshot();
        break;
      case 7:
        saveWaveCsv();
        break;
    }
    return true;
  }
  if (py < 44) {
    if (px >= 150 && px < 285) st.setScope((s) => ({ ...s, ch: [{ ...s.ch[0], on: !s.ch[0].on }, s.ch[1]] }));
    else if (px >= 290 && px < 425) st.setScope((s) => ({ ...s, ch: [s.ch[0], { ...s.ch[1], on: !s.ch[1].on }] }));
    else if (px < 90) st.setPanel("scope");
    else if (px >= 90 && px < 145) st.setScope((s) => ({ ...s, run: !s.run }));
    else st.setPanel("scope");
    return true;
  }
  return false;
}
