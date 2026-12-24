"use client";
import { Icon } from "./icons";
import { useScopeCanvas } from "@/scope/useScopeCanvas";
import { useRef,  useState } from "react";
import { useBench, SEQ_TDIV, vdivSteps, type ScopeSettings } from "@/store/bench";
import { SCREEN_H, SCREEN_W } from "@/scope/renderScope";
import { autoSet, getFrame, saveScreenshot, saveWaveCsv, screenTouch, useScopeUi } from "@/scope/scopeState";
import { useSim } from "@/lab/simController";
import { adviseScope } from "@/lab/adviseScope";
import { useT } from "./i18n";
import { useUi } from "./uiState";

function stepSeq(seq: number[], v: number, d: number) {
  let i = seq.findIndex((x) => Math.abs(x - v) < v * 1e-6);
  if (i < 0) i = seq.findIndex((x) => x >= v);
  i = Math.min(Math.max(i + d, 0), seq.length - 1);
  return seq[i];
}
const fmtV = (v: number) => (v >= 1 ? `${v} V` : `${Math.round(v * 1000)} mV`);
const fmtT = (v: number) => (v >= 1e-3 ? `${+(v * 1e3).toFixed(3)} ms` : `${+(v * 1e6).toFixed(3)} µs`);

/** what keeps the screen from being a measurement: no probe, no trigger, a signal beyond the screen */
function ScopeNotes() {
  const { t, dir } = useT();
  const s = useBench((x) => x.scope);
  useSim((x) => x.version);
  const failed = useSim((x) => x.error);
  const real = useBench((x) => x.labMode === "real");
  const veil = useUi((x) => x.veil);
  if (failed) return null;
  const f = getFrame();
  const notes: string[] = [];
  if (f.waiting) notes.push(t("scopeWaiting"));
  ([0, 1] as const).forEach((i) => {
    if (!s.ch[i].on) return;
    if (!f.connected[i]) notes.push(`\u2066CH${i + 1}\u2069: ${t("scopeNoProbe")}`);
    else if (f.clip[i]) notes.push(`\u2066CH${i + 1}\u2069: ${t(real ? "scopeClipReal" : "scopeClip")}`);
  });
  // in a challenge the student finds out alone what a setting does to the picture
  const res = useSim.getState().result;
  if (res && !veil) for (const r of adviseScope(f, s, res)) if (!/^(clip|trig)/.test(r.id)) notes.push(dir === "rtl" ? r.ar : r.en);
  if (s.ch.some((c) => c.on && c.probe === 10)) notes.push(t("scopeProbe10"));
  if (!notes.length) return null;
  return (
    <ul className="mt-2 flex flex-col gap-1 rounded-lg bg-[var(--color-wash)] px-3 py-2 text-[.75rem] leading-relaxed" dir={dir} data-scope-notes>
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}

export function ScopePanel() {
  const { t } = useT();
  const s = useBench((x) => x.scope);
  const set = (fn: (s: ScopeSettings) => ScopeSettings) => useBench.getState().setScope(fn);
  const measure = useScopeUi((x) => x.measure);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  useScopeCanvas(canvasRef);

  const ch = (i: 0 | 1, patch: Partial<ScopeSettings["ch"][0]>) =>
    set((x) => {
      const c = [...x.ch] as ScopeSettings["ch"];
      c[i] = { ...c[i], ...patch };
      return { ...x, ch: c };
    });

  return (
    <aside
      aria-label={t("scopeTitle")}
      className={`glass sheet-in pointer-events-auto absolute z-30 flex max-h-[calc(100dvh-5.2rem-var(--top-x,0px))] w-[min(46rem,calc(100vw-1.5rem))] flex-col rounded-2xl ${pos ? "" : "inset-x-0 top-[calc(4.4rem+var(--top-x,0px))] mx-auto"}`}
      style={pos ? { left: pos.x, top: pos.y } : undefined}
      dir="ltr"
    >
      <header
        className="flex shrink-0 cursor-move touch-none items-center justify-between border-b border-[var(--color-edge)] px-4 py-2"
        onPointerDown={(e) => {
          const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
          drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => drag.current && setPos({ x: Math.min(Math.max(e.clientX - drag.current.dx, 120 - e.currentTarget.offsetWidth), window.innerWidth - 120), y: Math.min(Math.max(e.clientY - drag.current.dy, 0), window.innerHeight - 60) })}
        onPointerUp={() => (drag.current = null)}
      >
        <h2 className="text-sm font-semibold">{t("scopeTitle")}</h2>
        <button className="btn btn-ghost icon-btn" aria-label={t("close")} onClick={() => useBench.getState().setPanel("none")}>
          <Icon name="close" />
        </button>
      </header>
      <div className="scroll-thin min-h-0 overflow-y-auto p-3">
        <div className="rounded-xl bg-[#e9e9e6] p-2 shadow-inner ring-1 ring-black/5">
          <div className="rounded-lg bg-black p-1.5">
            <canvas
              ref={canvasRef}
              width={SCREEN_W * 2}
              height={SCREEN_H * 2}
              className="block w-full cursor-pointer rounded"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                screenTouch(((e.clientX - r.left) / r.width) * SCREEN_W, ((e.clientY - r.top) / r.height) * SCREEN_H);
              }}
              onWheel={(e) => set((x) => ({ ...x, tdiv: stepSeq(SEQ_TDIV, x.tdiv, e.deltaY > 0 ? 1 : -1) }))}
            />
          </div>
        </div>
        <ScopeNotes />
        <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          {([0, 1] as const).map((i) => (
            <div key={i} className="rounded-xl border border-[var(--color-edge)] p-2">
              <div className="mb-2 flex items-center justify-between">
                <button className="btn !py-1 font-bold" style={s.ch[i].on ? { background: i ? "#0a7399" : "#f7e521", color: i ? "#fff" : "#141b24" } : { color: i ? "var(--draw-ch2)" : "var(--draw-ch1)" }} data-on={s.ch[i].on} aria-pressed={s.ch[i].on} onClick={() => ch(i, { on: !s.ch[i].on })}>
                  CH{i + 1}
                </button>
                <select aria-label={`CH${i + 1}: ${t("coupling")}`} value={s.ch[i].coupling} onChange={(e) => ch(i, { coupling: e.target.value as "AC" })}>
                  <option>DC</option>
                  <option>AC</option>
                  <option>GND</option>
                </select>
                <select
                  aria-label={`CH${i + 1}: ${t("probe")}`}
                  title={t("scopeProbe10")}
                  value={s.ch[i].probe}
                  onChange={(e) => {
                    // the same volts per division stays chosen if the other setting has it
                    const probe = +e.target.value as 1 | 10;
                    const steps = vdivSteps(probe);
                    ch(i, { probe, vdiv: Math.min(Math.max(s.ch[i].vdiv, steps[0]), steps[steps.length - 1]) });
                  }}
                >
                  <option value={1}>1X</option>
                  <option value={10}>10X</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[var(--color-mute)]">{t("vdiv")}</span>
                <button className="btn icon-btn" aria-label={`CH${i + 1} ${t("vdiv")} −`} onClick={() => ch(i, { vdiv: stepSeq(vdivSteps(s.ch[i].probe), s.ch[i].vdiv, -1) })}>
                  <Icon name="minus" size={16} />
                </button>
                <span className="w-16 text-center font-mono">{fmtV(s.ch[i].vdiv)}</span>
                <button className="btn icon-btn" aria-label={`CH${i + 1} ${t("vdiv")} +`} onClick={() => ch(i, { vdiv: stepSeq(vdivSteps(s.ch[i].probe), s.ch[i].vdiv, 1) })}>
                  <Icon name="plus" size={16} />
                </button>
              </div>
              <label className="mt-2 flex items-center gap-2">
                <span className="text-[var(--color-mute)]">{t("position")}</span>
                <input type="range" min={-4} max={4} step={0.1} value={s.ch[i].pos} onChange={(e) => ch(i, { pos: +e.target.value })} className="flex-1 accent-[var(--color-accent)]" />
              </label>
            </div>
          ))}
          <div className="rounded-xl border border-[var(--color-edge)] p-2">
            <div data-tdiv className="flex items-center justify-between gap-1">
              <span className="text-[var(--color-mute)]">{t("tdiv")}</span>
              <button className="btn icon-btn" aria-label={`${t("tdiv")} −`} onClick={() => set((x) => ({ ...x, tdiv: stepSeq(SEQ_TDIV, x.tdiv, -1) }))}>
                <Icon name="minus" size={16} />
              </button>
              <span className="w-16 text-center font-mono">{fmtT(s.tdiv)}</span>
              <button className="btn icon-btn" aria-label={`${t("tdiv")} +`} onClick={() => set((x) => ({ ...x, tdiv: stepSeq(SEQ_TDIV, x.tdiv, 1) }))}>
                <Icon name="plus" size={16} />
              </button>
            </div>
            <label className="mt-2 flex items-center gap-2">
              <span className="text-[var(--color-mute)]">{t("hpos")}</span>
              <input type="range" min={-6} max={6} step={0.1} value={s.hpos} onChange={(e) => set((x) => ({ ...x, hpos: +e.target.value }))} className="flex-1 accent-[var(--color-accent)]" />
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <span className="text-[var(--color-mute)]">{t("trigger")}</span>
              <select aria-label={`${t("trigger")}: ${t("trigSource")}`} value={s.trig.src} onChange={(e) => set((x) => ({ ...x, trig: { ...x.trig, src: +e.target.value as 0 | 1 } }))}>
                <option value={0}>CH1</option>
                <option value={1}>CH2</option>
              </select>
              <select aria-label={`${t("trigger")}: ${t("trigEdge")}`} value={s.trig.edge} onChange={(e) => set((x) => ({ ...x, trig: { ...x.trig, edge: e.target.value as "rise" } }))}>
                <option value="rise">{t("rise")}</option>
                <option value="fall">{t("fall")}</option>
              </select>
              <select aria-label={`${t("trigger")}: ${t("trigMode")}`} value={s.trig.mode} onChange={(e) => set((x) => ({ ...x, run: true, trig: { ...x.trig, mode: e.target.value as "auto" } }))}>
                <option value="auto">{t("tAuto")}</option>
                <option value="normal">{t("tNormal")}</option>
                <option value="single">{t("tSingle")}</option>
              </select>
            </div>
            <label className="mt-2 flex items-center gap-2">
              <span className="text-[var(--color-mute)]">{t("level")}</span>
              <input
                type="range"
                min={-4 * s.ch[s.trig.src].vdiv}
                max={4 * s.ch[s.trig.src].vdiv}
                step={s.ch[s.trig.src].vdiv / 25}
                value={s.trig.level}
                onChange={(e) => set((x) => ({ ...x, trig: { ...x.trig, level: +e.target.value } }))}
                className="flex-1 accent-[#21c421]"
              />
            </label>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <button className="btn" data-on={!s.run} onClick={() => set((x) => ({ ...x, run: !x.run }))}>
            <Icon name={s.run ? "stop" : "play"} size={14} /> {s.run ? "STOP" : "RUN"}
          </button>
          <button className="btn" onClick={autoSet}>
            {t("autoset")}
          </button>
          <button className="btn" data-on={s.cursors === "t"} onClick={() => set((x) => ({ ...x, cursors: x.cursors === "t" ? "off" : "t" }))}>
            T-{t("cursors")}
          </button>
          <button className="btn" data-on={s.cursors === "v"} onClick={() => set((x) => ({ ...x, cursors: x.cursors === "v" ? "off" : "v" }))}>
            V-{t("cursors")}
          </button>
          <button className="btn" data-on={measure} onClick={() => useScopeUi.getState().toggleMeasure()}>
            {t("measure")}
          </button>
          <button className="btn" onClick={saveScreenshot}>
            {t("savePic")}
          </button>
          <button className="btn" onClick={saveWaveCsv}>
            {t("saveWave")}
          </button>
        </div>
        {s.cursors !== "off" && (
          <div className="mt-2 grid grid-cols-2 gap-3 text-xs">
            {(s.cursors === "t" ? (["t1", "t2"] as const) : (["v1", "v2"] as const)).map((k) => (
              <label key={k} className="flex items-center gap-2">
                <span className="font-mono text-[var(--color-mute)]">{k}</span>
                <input
                  type="range"
                  min={s.cursors === "t" ? -6 : -4}
                  max={s.cursors === "t" ? 6 : 4}
                  step={0.02}
                  value={s.cur[k]}
                  onChange={(e) => set((x) => ({ ...x, cur: { ...x.cur, [k]: +e.target.value } }))}
                  className="flex-1 accent-[#35e035]"
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
