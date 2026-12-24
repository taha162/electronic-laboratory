"use client";
import { Icon } from "./icons";
import { useState } from "react";
import { useBench } from "@/store/bench";
import { fgSettings } from "@/lab/netlist";
import { adjVoltage } from "@/lab/trainer";
import { fmtEng } from "@/sim/measure";
import { AdjustSlider, GeneratorForm } from "./GeneratorForm";
import { useT } from "./i18n";
import { usePhone } from "./usePhone";
import { besideBench, useUi } from "./uiState";

const WAVES = ["sine", "triangle", "square"] as const;

/** Shows the function-generator / supply settings derived from the knob positions,
 *  and lets the student dial an exact value (the knobs move accordingly). */
export function GeneratorChip() {
  const { t, lang } = useT();
  const knobs = useBench((s) => s.knobs);
  const docked = useUi((s) => s.schematic);
  const power = useBench((s) => s.power);
  const [open, setOpen] = useState(false);
  const fg = fgSettings(knobs);
  const side = useBench((s) => besideBench(s.panel));
  const strip = useUi((s) => s.sheet === "strip");
  const { phone } = usePhone();
  const picking = useBench((s) => !!(s.pending || s.heldLead));
  // beside the strip of a phone on its side there is no room for it; while a socket is picked its line stands here
  if (picking || (phone && strip && side)) return null;
  // always at the left; in English that is where the schematic is docked, in Arabic where a page opens
  return (
    <div className="pointer-events-auto absolute start-3 bottom-[calc(var(--dock-h,4rem)+0.8rem)] z-10 hidden md:block" dir="ltr" style={docked && lang === "en" ? { insetInlineStart: "calc(min(44rem, 46vw) + 1.5rem)", bottom: "calc(var(--dock-h, 4rem) + 2.4rem)" } : side && lang === "ar" ? { insetInlineStart: "calc(var(--side-w, 0rem) + 0.5rem)" } : undefined}>
      <button className="lcd pill flex items-center gap-2 rounded-lg px-2.5 py-1.5 font-mono text-[.6875rem]" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="font-sans text-[.6875rem] text-[#9aa3aa]">FG</span>
        <Icon name={WAVES[Math.round(knobs["fg.func"] ?? 0)]} size={16} />
        <span>{fmtEng(fg.freq, "Hz")}</span>
        <span>{fg.vpp.toFixed(fg.vpp < 1 ? 3 : 2)} Vpp</span>
        <span className="text-[#9aa3aa]">· ±{adjVoltage(knobs["adj.v"] ?? 0).toFixed(1)} V</span>
        {!power && <span className="text-[#ff6a5c]">OFF</span>}
      </button>
      {open && (
        <div className="glass sheet-in mt-1.5 w-64 rounded-2xl p-3 text-xs">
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
