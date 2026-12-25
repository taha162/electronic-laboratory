"use client";
import { useEffect, useState } from "react";
import { useBench } from "@/store/bench";
import { useSim } from "@/lab/simController";
import { jackLabel } from "@/lab/experimentActions";
import { currentAnalysis, useLive } from "@/lab/live";
import { reading } from "@/lab/units";
import { useUi } from "./uiState";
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
      {/* only what a student can act on or wait for */}
      <div className={`items-center gap-2 text-[.6875rem] text-[var(--color-mute)] ${phone || name || !(err || busy) ? "hidden" : "hidden lg:flex"}`}>
        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: err ? "var(--color-bad)" : "#d9a21b" }} />
        {err ? t(`simFail_${err}`) : t("simBusy")}
      </div>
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
