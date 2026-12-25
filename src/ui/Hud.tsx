"use client";
import { useEffect, useRef, useState } from "react";
import { useBench } from "@/store/bench";
import { useSim, readDvm } from "@/lab/simController";
import { jackLabel } from "@/lab/experimentActions";
import { currentAnalysis, useLive } from "@/lab/live";
import { reading } from "@/lab/units";
import { fmtEng } from "@/sim/measure";
import { getFrame } from "@/scope/scopeState";
import { GeneratorChip } from "./GeneratorChip";
import { openInstruments, useUi } from "./uiState";
import { useT } from "./i18n";
import { iso } from "./iso";
import { usePhone } from "./usePhone";

export function HoverTip() {
  const hover = useUi((s) => s.hover);
  const moduleId = useBench((s) => s.moduleId);
  const insight = useUi((s) => s.insight);
  const q = useLive((s) => s.quantity);
  const phase = useLive((s) => (hover && insight && s.quantity === "inst" ? s.phase : 0));
  const { t, lang } = useT();
  useSim((s) => (hover && insight ? s.version : 0));
  // nothing is said beside a pointer that has not moved yet
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const h = (e: PointerEvent) => setPos({ x: e.clientX, y: e.clientY });
    window.addEventListener("pointermove", h);
    return () => window.removeEventListener("pointermove", h);
  }, []);
  if (!hover || !pos) return null;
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
    <div className="glass pointer-events-none fixed z-50 rounded-md px-2 py-1 font-mono text-[.6875rem]" style={{ left: pos.x + 14, top: pos.y + 14 }} dir={lang === "ar" ? "rtl" : "ltr"} data-tip>
      {lang === "ar" ? iso(label) : label}
      {volt && <div className="text-accent-ink">{volt}</div>}
    </div>
  );
}

export function StatusHint() {
  const { t, lang } = useT();
  const pending = useBench((s) => s.pending);
  const held = useBench((s) => s.heldLead);
  const placing = useBench((s) => s.placing);
  const sel = useBench((s) => s.selectedWire);
  const busy = useSim((s) => s.busy);
  const err = useSim((s) => s.error);
  const { phone } = usePhone();
  // placing a part has its own bar with the leg to place next
  const module = useBench((s) => s.moduleId);
  const picked = placing ? null : (held ?? pending);
  const name = picked && jackLabel(picked, module);
  const hint = !placing && !picked && sel ? t("hintSelected") : null;
  return (
    <div className="between pointer-events-none absolute bottom-[calc(var(--dock-h)+var(--coach-h,0px)+0.4rem)] z-[14] flex flex-col items-center gap-1.5">
      {name && (
        <div role="status" data-picked={picked} className="pointer-events-auto flex max-w-[94vw] items-center gap-2 rounded-full bg-inv py-0.5 pe-1 ps-4 text-xs text-on-inv shadow-lg [@media(hover:hover)_and_(pointer:fine)]:py-0">
          <span>
            {held ? "" : `${t("hintFrom")} `}
            <b>
              <bdi>{lang === "ar" ? iso(name) : name}</bdi>
            </b>{" "}
            · {t(held ? "hintHeld" : "hintPending")}
          </span>
          <button className="min-h-11 shrink-0 rounded-full px-3 font-semibold underline [@media(hover:hover)_and_(pointer:fine)]:min-h-7 underline-offset-2 focus-visible:outline-2 focus-visible:outline-on-inv" data-cancel-pick onClick={() => useBench.getState().cancel()}>
            {t("cancel")}
            <kbd className="ms-1.5 hidden rounded border border-current px-1 font-mono text-[.625rem] opacity-70 [@media(hover:hover)_and_(pointer:fine)]:inline">Esc</kbd>
          </button>
        </div>
      )}
      {hint && <div className="max-w-[92vw] rounded-full bg-inv px-4 py-1.5 text-center text-xs text-on-inv shadow-lg">{hint}</div>}
      {/* only what a student can act on or wait for; the figures of the calculation are on the instruments page */}
      <div className={`items-center gap-2 text-[.6875rem] text-[var(--color-mute)] ${phone || name || !(err || busy) ? "hidden" : "hidden lg:flex"}`}>
        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: err ? "var(--color-bad)" : "#d9a21b" }} />
        {err ? t(`simFail_${err}`) : t("simBusy")}
      </div>
    </div>
  );
}

/** compact instrument readouts in one line under the bar; a tap opens the instruments panel, where each one is explained */
export function Readings() {
  const { phone, landscape } = usePhone();
  const r = useSim((s) => s.readings);
  useSim((s) => s.version);
  const failed = useSim((s) => s.error !== null);
  const dmmMode = useBench((s) => s.dmmMode);
  const dmm2Mode = useBench((s) => s.dmm2Mode ?? "dca");
  const scope = useBench((s) => s.scope);
  const real = useBench((s) => s.labMode === "real");
  const { t } = useT();
  const knobs = useBench((s) => s.knobs);
  const power = useBench((s) => s.power);
  const alone = useBench((s) => s.panel === "none");
  // what hangs below the line of readouts asks for its height
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = line.current;
    if (!el) return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => root.setProperty("--read-h", `${el.offsetHeight + 6}px`));
    ro.observe(el);
    return () => (ro.disconnect(), void root.removeProperty("--read-h"));
  }, [phone]);
  const d = readDvm(r, knobs, power);
  const dvm = d.text === "" ? "OFF" : `${d.text ?? "OL"} ${d.unit}`;
  // what the oscilloscope itself measures, with its coupling and its limits; null = no measurement
  const ch = failed ? [null, null] : getFrame().meas;
  const meters = [dmmMode === "off" ? "OFF" : `${r.dmm.text} ${r.dmm.unit}`, dmm2Mode === "off" ? "OFF" : `${r.dmm2.text} ${r.dmm2.unit}`];
  if (phone)
    // phones: one compact pill of readings
    return (
      <div ref={line} className={`pointer-events-none absolute top-[var(--top-h)] z-[11] flex ${landscape ? "end-3" : "inset-x-0 justify-center"}`} dir="ltr">
        <button data-readings aria-label={t("instruments")} className="lcd hit-44 pointer-events-auto relative flex max-w-[96vw] items-center gap-2.5 whitespace-nowrap rounded-full px-4 py-1.5 font-mono text-[.8125rem] font-medium" onClick={() => openInstruments("meters")}>
          {real && <span className="font-sans text-[.6875rem] font-bold text-warn-ink">{t("mode_real")}</span>}
          {meters.map((m, i) => (
            <span key={i}>
              <span className="text-[var(--color-mute)]">{i ? "②" : "①"}</span>
              {m}
            </span>
          ))}
          <span className="text-[var(--lcd-dvm)]">{dvm}</span>
          {[0, 1].map((i) =>
            scope.ch[i].on && ch[i] ? (
              <span key={i} style={{ color: `var(--lcd-${i + 1})` }}>
                {fmtEng(ch[i]!.vpp, "Vpp")}
              </span>
            ) : null,
          )}
        </button>
      </div>
    );
  // each keeps its width whatever it shows: a new value must not move the bench
  const pill = "lcd pill pointer-events-auto flex min-w-[8.6rem] items-center justify-between gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 transition-colors hover:bg-card";
  return (
    <div ref={line} data-readings className="between pointer-events-none absolute top-[calc(var(--top-h)+0.35rem)] z-[11] hidden flex-wrap justify-center gap-1.5 md:flex" dir="ltr">
      {real && (
        <button className={`${pill} !min-w-0 text-[.6875rem] font-bold text-warn-ink`} onClick={() => openInstruments("mode")}>
          {t("mode_real")}
        </button>
      )}
      {meters.map((m, i) => (
        <button key={i} className={pill} onClick={() => openInstruments("meters")}>
          <span className="text-[.6875rem] text-[var(--color-mute)]">
            {t("dmm")} {i + 1}
          </span>
          <span className="font-mono text-sm font-semibold">{m}</span>
        </button>
      ))}
      <div className={pill}>
        <span className="text-[.6875rem] text-[var(--color-mute)]">{t("dvm")}</span>
        <span className="font-mono text-sm font-semibold text-[var(--lcd-dvm)]">{dvm}</span>
      </div>
      {[0, 1].map((i) =>
        scope.ch[i].on ? (
          <button key={i} className={`${pill} font-mono text-[.6875rem]`} onClick={() => useBench.getState().panel !== "scope" && useBench.getState().setPanel("scope")}>
            <span className="font-bold" style={{ color: `var(--lcd-${i + 1})` }}>
              CH{i + 1}
            </span>
            <span>{ch[i] ? fmtEng(ch[i]!.vpp, "Vpp") : "----"}</span>
            <span className="text-[var(--color-mute)]">{ch[i] && ch[i]!.freq > 0 ? fmtEng(ch[i]!.freq, "Hz") : ""}</span>
            {/* two pieces, each in its own direction */}
            {ch[i] && alone && (
              <span className="hidden gap-1 text-[var(--color-mute)] xl:flex">
                <bdi>{t("avgOf")}</bdi>
                <bdi>{fmtEng(ch[i]!.mean, "V")}</bdi>
              </span>
            )}
          </button>
        ) : null,
      )}
      <GeneratorChip />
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
  const at = phone && landscape && knob ? "right-[23.5rem] bottom-[4.8rem]" : `inset-x-0 mx-auto ${phone ? "bottom-[calc(var(--dock-h)+var(--knob-h,0px)+3.2rem)]" : "bottom-[calc(var(--dock-h)+var(--knob-h,0px)+3.4rem)]"}`;
  return (
    <div role="status" className={`toast pointer-events-none absolute z-40 w-fit max-w-[min(90vw,34rem)] rounded-3xl px-5 py-2.5 text-center text-sm ${at} ${phone && landscape && knob ? "!max-w-[calc(100vw-24.5rem)]" : ""}`}>
      {toast.text}
    </div>
  );
}
