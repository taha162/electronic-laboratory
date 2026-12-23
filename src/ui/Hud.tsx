"use client";
import { useEffect, useState } from "react";
import { useBench } from "@/store/bench";
import { useSim, readDvm } from "@/lab/simController";
import { jackLabel } from "@/lab/experimentActions";
import { currentAnalysis, useLive } from "@/lab/live";
import { reading } from "@/lab/units";
import { fmtEng } from "@/sim/measure";
import { getFrame } from "@/scope/scopeState";
import { openInstruments, useUi } from "./uiState";
import { useT } from "./i18n";
import { usePhone } from "./usePhone";

export function HoverTip() {
  const hover = useUi((s) => s.hover);
  const moduleId = useBench((s) => s.moduleId);
  const insight = useUi((s) => s.insight);
  const q = useLive((s) => s.quantity);
  const phase = useLive((s) => (hover && insight && s.quantity === "inst" ? s.phase : 0));
  const { t } = useT();
  useSim((s) => (hover && insight ? s.version : 0));
  const [pos, setPos] = useState({ x: 0, y: 0 });
  useEffect(() => {
    const h = (e: PointerEvent) => setPos({ x: e.clientX, y: e.clientY });
    window.addEventListener("pointermove", h);
    return () => window.removeEventListener("pointermove", h);
  }, []);
  if (!hover) return null;
  let label = hover.label;
  let volt: string | null = null;
  if (hover.id.startsWith("tr:") || hover.id.startsWith("m:")) {
    label = jackLabel(hover.id, moduleId);
    if (insight) {
      const an = currentAnalysis();
      const net = an?.netOf(hover.id);
      if (an && net) {
        const v = an.pickV(net, q, phase);
        volt = net.state === "ground" ? "0 V ⏚" : v === null ? t("floating") : `${reading(v, "V")}${an.period ? ` ${t(`q_${q}`)}` : ""}`;
      }
    }
  }
  if (hover.id.startsWith("lead:")) label = jackLabel(hover.id.slice(5), moduleId);
  if (hover.id.startsWith("knob:")) {
    const k = hover.id.slice(5);
    const v = useBench.getState().knobs[k] ?? 0;
    label = `${k.toUpperCase()} · ${k.includes("range") || k.includes("func") ? v : `${Math.round(v * 100)}%`}`;
  }
  return (
    <div className="glass pointer-events-none fixed z-50 rounded-md px-2 py-1 font-mono text-[11px]" style={{ left: pos.x + 14, top: pos.y + 14 }} dir="ltr">
      {label}
      {volt && <div className="text-accent-ink">{volt}</div>}
    </div>
  );
}

export function StatusHint() {
  const { t } = useT();
  const pending = useBench((s) => s.pending);
  const held = useBench((s) => s.heldLead);
  const placing = useBench((s) => s.placing);
  const sel = useBench((s) => s.selectedWire);
  const busy = useSim((s) => s.busy);
  const err = useSim((s) => s.error);
  const stats = useSim((s) => s.result?.stats);
  // placing a part has its own bar with the leg to place next
  const hint = placing ? null : held ? t("hintHeld") : pending ? t("hintPending") : sel ? t("hintSelected") : null;
  const { phone, landscape } = usePhone();
  // on a desktop the dock stacks this line above itself, however many rows it needs
  return (
    <div className={`pointer-events-none flex flex-col items-center gap-1.5 ${phone ? `absolute inset-x-0 ${landscape ? "bottom-[4.2rem]" : "bottom-[calc(7.4rem+var(--coach-h,0px))]"}` : "mb-1.5"}`}>
      {hint && <div className="max-w-[92vw] rounded-full bg-inv px-4 py-1.5 text-center text-xs text-on-inv shadow-lg">{hint}</div>}
      <div className={`items-center gap-2 text-[11px] text-[var(--color-mute)] ${phone ? "hidden" : "hidden lg:flex"}`} dir="ltr">
        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: err ? "var(--color-bad)" : busy ? "#d9a21b" : "var(--color-lamp)" }} />
        {err ? t(`simFail_${err}`) : busy ? t("simBusy") : stats ? (
          // each piece in its own direction, or the Arabic word pulls the next number to itself
          <>
            <bdi>{`MNA ${stats.unknowns}×${stats.unknowns}`}</bdi>·<bdi data-steps>{`${stats.steps} ${t("simSteps")}`}</bdi>·<bdi>{`${stats.ms.toFixed(0)} ms`}</bdi>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** compact instrument readouts; a tap opens the instruments panel, where each one is explained */
export function Readings() {
  const { phone, landscape } = usePhone();
  const r = useSim((s) => s.readings);
  useSim((s) => s.version);
  const failed = useSim((s) => s.error !== null);
  const dmmMode = useBench((s) => s.dmmMode);
  const dmm2Mode = useBench((s) => s.dmm2Mode ?? "dca");
  const scope = useBench((s) => s.scope);
  const real = useBench((s) => s.labMode === "real");
  const { t, lang } = useT();
  const knobs = useBench((s) => s.knobs);
  const power = useBench((s) => s.power);
  const d = readDvm(r, knobs, power);
  const dvm = d.text === "" ? "OFF" : `${d.text ?? "OL"} ${d.unit}`;
  // what the oscilloscope itself measures, with its coupling and its limits; null = no measurement
  const ch = failed ? [null, null] : getFrame().meas;
  const meters = [dmmMode === "off" ? "OFF" : `${r.dmm.text} ${r.dmm.unit}`, dmm2Mode === "off" ? "OFF" : `${r.dmm2.text} ${r.dmm2.unit}`];
  if (phone)
    // phones: one compact line of readings under the top bar
    return (
      <div className={`pointer-events-none absolute flex ${landscape ? `top-[3.9rem] ${lang === "ar" ? "left-2" : "right-2"}` : "inset-x-0 top-[4.1rem] justify-center"}`} dir="ltr">
        <button data-readings aria-label={t("instruments")} className="lcd hit-44 pointer-events-auto relative flex max-w-[96vw] items-center gap-2.5 whitespace-nowrap rounded-full px-3.5 py-1.5 font-mono text-[11px]" onClick={() => openInstruments("meters")}>
          {real && <span className="font-sans text-[11px] font-bold text-[#ffb84a]">{t("mode_real")}</span>}
          {meters.map((m, i) => (
            <span key={i}>
              <span className="text-[#9aa3aa]">{i ? "②" : "①"}</span>
              {m}
            </span>
          ))}
          <span className="text-[#ff5a3c]">{dvm}</span>
          {[0, 1].map((i) =>
            scope.ch[i].on && ch[i] ? (
              <span key={i} style={{ color: i ? "#22c3f0" : "#f7e521" }}>
                {fmtEng(ch[i]!.vpp, "Vpp")}
              </span>
            ) : null,
          )}
        </button>
      </div>
    );
  const pill = "lcd pill pointer-events-auto flex items-center gap-2 rounded-lg px-2.5 py-1.5";
  return (
    <div className={`pointer-events-none absolute top-[var(--top-h,4.4rem)] hidden flex-col gap-1.5 md:flex ${lang === "ar" ? "left-3 items-start" : "right-3 items-end"}`} dir="ltr">
      {real && (
        <button className={`${pill} text-[11px] font-bold text-[#ffb84a]`} onClick={() => openInstruments("mode")}>
          {t("mode_real")}
        </button>
      )}
      {meters.map((m, i) => (
        <button key={i} className={pill} onClick={() => openInstruments("meters")}>
          <span className="text-[11px] text-[#9aa3aa]">
            {t("dmm")} {i + 1}
          </span>
          <span className="font-mono text-sm font-semibold">{m}</span>
        </button>
      ))}
      <div className={pill}>
        <span className="text-[11px] text-[#9aa3aa]">{t("dvm")}</span>
        <span className="font-mono text-sm font-semibold text-[#ff5a3c]">{dvm}</span>
      </div>
      {[0, 1].map((i) =>
        scope.ch[i].on ? (
          <button key={i} className={`${pill} !py-1 font-mono text-[11px]`} onClick={() => useBench.getState().panel !== "scope" && useBench.getState().setPanel("scope")}>
            <span className="font-bold" style={{ color: i ? "#22c3f0" : "#f7e521" }}>
              CH{i + 1}
            </span>
            <span>{ch[i] ? fmtEng(ch[i]!.vpp, "Vpp") : "----"}</span>
            <span className="text-[#9aa3aa]">{ch[i] && ch[i]!.freq > 0 ? fmtEng(ch[i]!.freq, "Hz") : ""}</span>
            {/* two pieces, each in its own direction */}
            {ch[i] && (
              <span className="hidden gap-1 text-[#9aa3aa] lg:flex">
                <bdi>{t("avgOf")}</bdi>
                <bdi>{fmtEng(ch[i]!.mean, "V")}</bdi>
              </span>
            )}
          </button>
        ) : null,
      )}
    </div>
  );
}

export function Toast() {
  const toast = useBench((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const id = setTimeout(() => setVisible(false), 2600);
    return () => clearTimeout(id);
  }, [toast]);
  const { phone, landscape } = usePhone();
  const knob = useUi((s) => s.ctrl !== null);
  if (!toast || !visible) return null;
  // clear of the dock, and of the knob sheet while it is open
  const at = !knob ? "inset-x-0 mx-auto bottom-[10rem] sm:bottom-[7.6rem]" : phone && landscape ? "right-[23.5rem] bottom-[4.8rem]" : phone ? "inset-x-0 mx-auto bottom-[17.2rem]" : "inset-x-0 mx-auto bottom-[14.4rem]";
  return (
    <div role="status" className={`glass pointer-events-none absolute z-30 w-fit max-w-[min(90vw,34rem)] rounded-3xl px-4 py-2 text-center text-sm ${at} ${phone && landscape && knob ? "!max-w-[calc(100vw-24.5rem)]" : ""}`}>
      {toast.text}
    </div>
  );
}
