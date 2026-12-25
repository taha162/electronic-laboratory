"use client";
import { useEffect, useRef, useState } from "react";
import { useBench } from "@/store/bench";
import type { DmmMode } from "@/store/saved";
import { TRAINER_KNOBS, VR_LABELS, VR_VALUES, adjVoltage, fgAmplitudeVpp, fgDialFor, fgFrequency } from "@/lab/trainer";
import type { DmmId } from "@/lab/types";
import { fmtEng } from "@/sim/measure";
import { Icon } from "./icons";
import { useT, type TKey } from "./i18n";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";

const WAVE_ICONS = ["sine", "triangle", "square"] as const;
/** the functions on the dial of a multimeter, with the sign each has there */
const FUNCTIONS: [DmmMode, string][] = [["off", "OFF"], ["dcv", "V ⎓"], ["acv", "V ~"], ["dca", "mA ⎓"], ["aca", "mA ~"], ["ohm", "Ω"], ["diode", "▷|"]];

/** a control that can also be set by its value: what the box holds, in which unit, and what setting it does */
const EXACT: Record<string, { unit: string; min: number; max: number; now: (k: Record<string, number>) => string; set: (x: number) => Record<string, number> }> = {
  "fg.freq": {
    unit: "Hz",
    min: 10,
    max: 100e3,
    now: (k) => String(+fgFrequency(k["fg.range"] ?? 2, k["fg.freq"] ?? 0).toPrecision(4)),
    set: (x) => ((d) => ({ "fg.range": d.range, "fg.freq": d.dial }))(fgDialFor(x)),
  },
  "fg.amp": { unit: "Vpp", min: 0, max: 20, now: (k) => String(+fgAmplitudeVpp(k["fg.amp"] ?? 0).toFixed(3)), set: (x) => ({ "fg.amp": Math.sqrt(x / 20) }) },
  "adj.v": { unit: "± V", min: 3, max: 18, now: (k) => String(+adjVoltage(k["adj.v"] ?? 0).toFixed(2)), set: (x) => ({ "adj.v": (x - 3) / 15 }) },
};

function Exact({ id }: { id: string }) {
  const { t } = useT();
  const knobs = useBench((s) => s.knobs);
  const [text, setText] = useState<string | null>(null);
  const x = EXACT[id];
  const put = () => {
    const v = parseFloat(text ?? "");
    setText(null);
    if (Number.isFinite(v)) useBench.setState((s) => ({ knobs: { ...s.knobs, ...x.set(Math.min(Math.max(v, x.min), x.max)) } }));
  };
  return (
    <form className="mt-2 flex items-center justify-center gap-2 text-[.8125rem]" onSubmit={(e) => (e.preventDefault(), put())}>
      <input type="number" inputMode="decimal" step="any" min={x.min} max={x.max} aria-label={`${t("setExact")} (${x.unit})`} data-exact={id} className="w-28 text-center" value={text ?? x.now(knobs)} onChange={(e) => setText(e.target.value)} />
      <span className="font-mono text-[var(--color-mute)]">{x.unit}</span>
      <button className="btn" disabled={text === null}>
        {t("setExact")}
      </button>
    </form>
  );
}

/**
 * Large on-screen control for the knob that was tapped: a slider (or the
 * switch positions) with the physical value it sets — easy with a finger.
 */
export function KnobSheet() {
  const id = useUi((s) => s.ctrl);
  const knobs = useBench((s) => s.knobs);
  const modes = { dmm: useBench((s) => s.dmmMode), dmm2: useBench((s) => s.dmm2Mode) };
  const { t } = useT();
  const { phone, landscape } = usePhone();
  const box = useRef<HTMLDivElement>(null);
  // opened from the keyboard: the control has the focus, and gives it back to the bench
  useEffect(() => {
    if (id && document.activeElement?.matches("[data-bench]:focus-visible")) box.current?.querySelector<HTMLElement>("[data-on=true],input,[data-on]")?.focus();
  }, [id]);
  // a message stands above it
  useEffect(() => {
    if (!id) return;
    const root = document.documentElement.style;
    root.setProperty("--knob-h", `${(box.current?.offsetHeight ?? 0) + 6}px`);
    return () => void root.removeProperty("--knob-h");
  }, [id]);
  if (!id) return null;
  const meter = id.startsWith("dial:") ? (id.slice(5) as DmmId) : null;
  const v = knobs[id] ?? 0;
  const def = TRAINER_KNOBS.find((k) => k.id === id);
  const set = (x: number) => useBench.getState().setKnob(id, x);
  const close = () => {
    const back = box.current?.querySelector(":focus-visible");
    useUi.getState().setCtrl(null);
    if (back) document.querySelector<HTMLElement>("[data-bench]")?.focus();
  };

  let title = def?.label || id;
  let reading = `${Math.round(v * 100)} %`;
  if (id === "fg.amp") reading = `${fgAmplitudeVpp(v).toFixed(2)} Vpp`;
  if (id === "fg.freq") reading = fmtEng(fgFrequency(knobs["fg.range"] ?? 2, v), "Hz");
  if (id === "adj.v") {
    title = "ADJUST POWER";
    reading = `± ${adjVoltage(v).toFixed(1)} V`;
  }
  if (VR_VALUES[id]) {
    title = `${def?.label} · ${VR_LABELS[id]}`;
    const R = VR_VALUES[id];
    reading = `A–B ${fmtEng(v * R, "Ω")} · B–C ${fmtEng((1 - v) * R, "Ω")}`;
  }
  const detents = def?.detents ?? 0;
  if (detents) reading = def?.marks?.[Math.round(v)] ?? String(Math.round(v));
  if (meter) {
    title = `${t("dmm")} ${meter === "dmm" ? 1 : 2}`;
    reading = t(`fn_${modes[meter]}` as TKey);
  }

  const pos = phone ? (landscape ? "bottom-[calc(var(--dock-h)+0.4rem)] end-2 w-[22rem]" : "inset-x-2 bottom-[calc(var(--dock-h)+0.4rem)]") : "inset-x-0 mx-auto bottom-[calc(var(--dock-h)+0.6rem)] w-[26rem]";

  return (
    <div ref={box} role="group" aria-label={title} data-knob-sheet={id} onKeyDown={(e) => e.key === "Escape" && close()} className={`glass sheet-in pointer-events-auto absolute z-30 rounded-[1.8rem] p-3.5 ${pos}`} dir="ltr">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon name="knob" size={18} className="text-accent-ink" />
          <span className="text-sm font-semibold">{title}</span>
        </div>
        <span className={`text-sm text-accent-ink ${meter ? "" : "font-mono"}`}>{reading}</span>
        <button className="btn btn-ghost icon-btn" onClick={close} aria-label={t("close")}>
          <Icon name="close" size={16} />
        </button>
      </div>
      {meter ? (
        <div className="grid grid-cols-4 gap-1.5">
          {FUNCTIONS.map(([m, sign]) => (
            <button key={m} data-function={m} aria-label={t(`fn_${m}` as TKey)} title={t(`fn_${m}` as TKey)} aria-pressed={modes[meter] === m} data-on={modes[meter] === m} className="btn min-h-11 justify-center !px-1 font-mono" onClick={() => useBench.getState().setDmmMode(m, meter)}>
              {sign}
            </button>
          ))}
        </div>
      ) : detents ? (
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${detents}, minmax(0, 1fr))` }}>
          {Array.from({ length: detents }).map((_, i) => (
            <button key={i} aria-label={`${title} ${def?.marks?.[i] ?? i}`} aria-pressed={Math.round(v) === i} className="btn justify-center !py-2.5 font-mono" data-on={Math.round(v) === i} onClick={() => set(i)}>
              {id === "fg.func" ? <Icon name={WAVE_ICONS[i]} size={20} /> : (def?.marks?.[i] ?? i)}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button className="btn icon-btn" onClick={() => set(Math.max(0, v - 0.01))} aria-label={t("less")}>
            <Icon name="minus" size={16} />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            aria-label={title}
            aria-valuetext={reading}
            value={v}
            onChange={(e) => set(+e.target.value)}
            className="h-8 flex-1 accent-[var(--color-accent)]"
          />
          <button className="btn icon-btn" onClick={() => set(Math.min(1, v + 0.01))} aria-label={t("plus")}>
            <Icon name="plus" size={16} />
          </button>
        </div>
      )}
      {!meter && !detents && (EXACT[id] ? <Exact key={id} id={id} /> : <div className="mt-1.5 text-center font-mono text-xs text-[var(--color-mute)]">{reading}</div>)}
    </div>
  );
}
