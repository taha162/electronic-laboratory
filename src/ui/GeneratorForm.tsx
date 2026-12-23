"use client";
import { useState } from "react";
import { useBench } from "@/store/bench";
import { fgSettings } from "@/lab/netlist";
import { fgDialFor } from "@/lab/trainer";
import { Icon } from "./icons";
import { useT } from "./i18n";

const WAVES = ["sine", "triangle", "square"] as const;

/** exact values for the generator and the ADJUST supply; the knobs of the bench move accordingly */
export function GeneratorForm() {
  const { t } = useT();
  const knobs = useBench((s) => s.knobs);
  const fg = fgSettings(knobs);
  // what is being typed; null = the box follows the knobs
  const [f, setF] = useState<string | null>(null);
  const [a, setA] = useState<string | null>(null);
  const st = useBench.getState();
  const apply = () => {
    const hz = parseFloat(f ?? ""),
      v = parseFloat(a ?? "");
    const freq = Math.min(Math.max(10, Number.isFinite(hz) ? hz : fg.freq), 100e3);
    const { range: r, dial } = fgDialFor(freq);
    const vpp = Math.min(Math.max(Number.isFinite(v) ? v : fg.vpp, 0), 20);
    useBench.setState((s) => ({ knobs: { ...s.knobs, "fg.range": r, "fg.freq": dial, "fg.amp": Math.sqrt(vpp / 20) } }));
    setF(null);
    setA(null);
  };
  return (
    <form
      className="flex flex-col gap-2 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      <div className="flex gap-1.5" role="radiogroup" aria-label={t("waveform")}>
        {WAVES.map((w, i) => (
          <button type="button" key={w} role="radio" aria-checked={Math.round(knobs["fg.func"] ?? 0) === i} className="btn icon-btn flex-1 justify-center" aria-label={t(`wave${i as 0 | 1 | 2}`)} data-on={Math.round(knobs["fg.func"] ?? 0) === i} onClick={() => st.setKnob("fg.func", i)}>
            <Icon name={w} size={18} />
          </button>
        ))}
      </div>
      <label className="flex items-center justify-between gap-2">
        <span>
          {t("frequency")} <bdi>(Hz)</bdi>
        </span>
        <input type="number" inputMode="decimal" min={10} max={100000} step="any" dir="ltr" className="w-28" value={f ?? String(+fg.freq.toPrecision(4))} onChange={(e) => setF(e.target.value)} />
      </label>
      <label className="flex items-center justify-between gap-2">
        <span>
          {t("amplitude")} <bdi>(Vpp)</bdi>
        </span>
        <input type="number" inputMode="decimal" min={0} max={20} step="any" dir="ltr" className="w-28" value={a ?? String(+fg.vpp.toFixed(3))} onChange={(e) => setA(e.target.value)} />
      </label>
      <button className="btn w-full justify-center" disabled={f === null && a === null}>
        {t("setExact")}
      </button>
    </form>
  );
}

export function AdjustSlider() {
  const v = useBench((s) => s.knobs["adj.v"] ?? 0);
  return (
    <label className="flex min-h-11 items-center justify-between gap-2 text-xs" dir="ltr">
      ADJUST ±V
      <input type="range" min={0} max={1} step={0.001} value={v} onChange={(e) => useBench.getState().setKnob("adj.v", +e.target.value)} className="h-8 flex-1 accent-[var(--color-accent)]" />
    </label>
  );
}
