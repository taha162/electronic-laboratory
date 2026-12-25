"use client";
import { Icon } from "./icons";
import { useState } from "react";
import { useBench } from "@/store/bench";
import { fgSettings } from "@/lab/netlist";
import { adjVoltage } from "@/lab/trainer";
import { fmtEng } from "@/sim/measure";
import { AdjustSlider, GeneratorForm } from "./GeneratorForm";
import { useT } from "./i18n";

const WAVES = ["sine", "triangle", "square"] as const;

/** Shows the function-generator / supply settings derived from the knob positions,
 *  and lets the student dial an exact value (the knobs move accordingly). */
export function GeneratorChip() {
  const { t } = useT();
  const knobs = useBench((s) => s.knobs);
  const power = useBench((s) => s.power);
  const [open, setOpen] = useState(false);
  const fg = fgSettings(knobs);
  // stands in the line of readouts (Hud.tsx); what it opens hangs below it
  return (
    <div className="pointer-events-auto relative max-w-full" dir="ltr">
      <button className="lcd pill flex min-h-full max-w-full flex-wrap items-center gap-x-2 whitespace-nowrap rounded-full px-3.5 py-1.5 font-mono text-[.6875rem] transition-colors hover:bg-card" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="font-sans text-[.6875rem] text-[var(--color-mute)]">FG</span>
        <Icon name={WAVES[Math.round(knobs["fg.func"] ?? 0)]} size={16} />
        <span>{fmtEng(fg.freq, "Hz")}</span>
        <span>{fg.vpp.toFixed(fg.vpp < 1 ? 3 : 2)} Vpp</span>
        <span className="text-[var(--color-mute)]">· ±{adjVoltage(knobs["adj.v"] ?? 0).toFixed(1)} V</span>
        {!power && <span className="text-bad-ink">OFF</span>}
      </button>
      {open && (
        <div className="popover absolute end-0 top-[calc(100%+0.4rem)] z-30 w-72 !p-4 text-xs">
          <div className="mb-2 font-semibold">{t("generator")}</div>
          <GeneratorForm />
          <div className="mt-2">
            <AdjustSlider />
          </div>
        </div>
      )}
    </div>
  );
}
