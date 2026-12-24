"use client";
import { changeBoard } from "./board";
import { Icon } from "./icons";
import { StatusHint } from "./Hud";
import { useEffect, useRef, useState } from "react";
import { canRedo, canUndo, lent, useBench } from "@/store/bench";
import { MODULES } from "@/lab/modules";
import type { WireColor } from "@/lab/types";
import { PLASTIC_COLORS } from "@/draw/colors";
import { useUi } from "./uiState";
import { useT } from "./i18n";
import { usePhone, useRoomy } from "./usePhone";

const COLORS: WireColor[] = ["red", "black", "yellow", "blue", "green", "white", "greenyellow"];
const VIEWS = ["seat", "meters", "module", "generator", "power", "pots", "scope", "dmm"] as const;

export function Dock() {
  const { t, lang } = useT();
  const color = useBench((s) => s.wireColor);
  const power = useBench((s) => s.power);
  const moduleId = useBench((s) => s.moduleId);
  const nWires = useBench((s) => s.wires.length);
  const borrowed = useBench(lent);
  const undoable = useBench(canUndo);
  const redoable = useBench(canRedo);
  const st = useBench.getState();
  const [view, setView] = useState<string>("seat");
  // on a phone on its side the schematic takes the start half of the screen, with the view chips
  const docked = useUi((s) => s.schematic);
  const [palette, setPalette] = useState(false);
  const { phone, landscape } = usePhone();
  // seven swatches a finger can tell apart need more room than a tablet's bar has
  const roomy = useRoomy();
  const go = (v: string) => {
    setView(v);
    useUi.getState().view(v);
  };
  const swatch = (c: WireColor, size = "h-6 w-6") => (
    <button
      key={c}
      aria-label={`${t("wire")}: ${t(`c_${c}`)}`}
      title={t(`c_${c}`)}
      aria-pressed={color === c}
      data-swatch={c}
      onClick={() => {
        st.setWireColor(c);
        setPalette(false);
      }}
      className={`${size} hit-44 relative shrink-0 rounded-full transition-transform hover:scale-110`}
      style={{
        background: PLASTIC_COLORS[c],
        boxShadow: color === c ? "0 0 0 2px var(--color-panel), 0 0 0 4px var(--accent-ink)" : "inset 0 0 0 1px var(--swatch-rim)",
      }}
    />
  );
  // on a narrow desktop window the bar wraps to two rows: what stands above it follows its height
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--dock-h", `${el.offsetHeight + 12}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone]);
  return (
    <>
    {/* phones: view chips and the bench controls (stacked in portrait, side by side in landscape) */}
    {phone && (
    <div style={landscape && docked ? { insetInlineStart: "calc(52vw + 0.5rem)" } : undefined} className="pointer-events-none absolute inset-x-0 bottom-0 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <div className={`glass pointer-events-auto rounded-[1.25rem] p-1.5 ${landscape ? "flex items-center gap-2" : ""}`}>
        <div className={`no-bar gap-0.5 overflow-x-auto ${landscape && docked ? "hidden" : "flex"} ${landscape ? "min-w-0 flex-1" : "border-b border-[var(--color-edge)]"}`}>
          {VIEWS.map((v) => (
            <button key={v} className="seg shrink-0" data-on={view === v} aria-pressed={view === v} onClick={() => go(v)}>
              {t(`v_${v}` as "v_seat")}
            </button>
          ))}
        </div>
        {palette && (
          <div className={`flex justify-center gap-4 ${landscape ? "glass absolute bottom-[calc(100%+6px)] end-2 rounded-2xl p-2.5" : "py-2.5"}`}>
            {COLORS.map((c) => swatch(c, "h-7 w-7"))}
          </div>
        )}
        <div className={`flex items-center gap-0.5 ${landscape ? (docked ? "min-w-0 flex-1" : "shrink-0") : ""}`}>
          <button className="btn key-cap" data-power data-on={power} aria-pressed={power} onClick={() => st.setPower(!power)} aria-label={t("power")}>
            <Icon name="power" size={18} style={{ color: power ? "var(--color-bad)" : undefined }} />
            {t("power")}
          </button>
          <button className="btn key-cap" data-palette data-on={palette} aria-expanded={palette} onClick={() => setPalette(!palette)} aria-label={`${t("wire")}: ${t(`c_${color}`)}`}>
            <span className="inline-block h-[18px] w-[18px] rounded-full" style={{ background: PLASTIC_COLORS[color], boxShadow: "inset 0 0 0 1px var(--swatch-rim)" }} />
            {t("s_wire")}
          </button>
          <button className="btn key-cap" disabled={!undoable} onClick={() => st.undo()} aria-label={t("undo")}>
            <Icon name="undo" size={18} />
            {t("undo")}
          </button>
          <button className="btn key-cap" disabled={!nWires} onClick={() => st.clearWires()} aria-label={t("clearAll")}>
            <Icon name="clear" size={18} />
            {t("s_clear")} {nWires}
          </button>
          <select data-board disabled={borrowed} value={moduleId} onChange={(e) => changeBoard(e.target.value)} className={`ms-1 !h-11 !text-[12px] ${landscape && !docked ? "w-40" : "min-w-0 flex-1"}`} title={t("module")} aria-label={t("module")}>
            {MODULES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name[lang]}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
    )}
    {phone && <StatusHint />}
    {!phone && (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center p-3">
      <StatusHint />
      {!roomy && palette && <div className="glass sheet-in pointer-events-auto mb-1.5 flex gap-4 rounded-2xl p-2.5">{COLORS.map((c) => swatch(c, "h-7 w-7"))}</div>}
      <div ref={bar} className="glass pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 overflow-x-auto rounded-[1.2rem] px-3 py-2 scroll-thin">
        {roomy ? (
          <div role="group" aria-label={t("wire")} className="flex items-center gap-1.5 px-1">
            {COLORS.map((c) => swatch(c))}
          </div>
        ) : (
          <button className="btn btn-ghost" data-palette data-on={palette} aria-expanded={palette} onClick={() => setPalette(!palette)} aria-label={`${t("wire")}: ${t(`c_${color}`)}`}>
            <span className="inline-block h-[18px] w-[18px] rounded-full" style={{ background: PLASTIC_COLORS[color], boxShadow: "inset 0 0 0 1px var(--swatch-rim)" }} />
            {t("s_wire")}
          </button>
        )}
        <span className="h-6 w-px bg-[var(--color-edge)]" />
        <button className="btn btn-ghost !px-2" disabled={!undoable} onClick={() => st.undo()} aria-label={t("undo")} title={`${t("undo")} (Ctrl+Z)`}>
          <Icon name="undo" />
        </button>
        <button className="btn btn-ghost !px-2" disabled={!redoable} onClick={() => st.redo()} aria-label={t("redo")} title={`${t("redo")} (Ctrl+Y)`}>
          <Icon name="redo" />
        </button>
        <button className="btn btn-ghost" disabled={!nWires} onClick={() => st.clearWires()} aria-label={`${t("clearAll")} (${nWires})`} title={t("clearAll")}>
          <Icon name="clear" /> {nWires}
        </button>
        <button className="btn" data-power data-on={power} aria-pressed={power} onClick={() => st.setPower(!power)}>
          <Icon name="power" size={16} />
          {t("power")}
        </button>
        <select data-board disabled={borrowed} value={moduleId} onChange={(e) => changeBoard(e.target.value)} className="max-w-[12rem]" title={t("module")} aria-label={t("module")}>
          {MODULES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name[lang]}
            </option>
          ))}
        </select>
        <span className="h-6 w-px bg-[var(--color-edge)]" />
        <div className="hidden items-center gap-1 lg:flex">
          {VIEWS.map((v) => (
            <button key={v} className="seg" data-on={view === v} aria-pressed={view === v} onClick={() => go(v)}>
              {t(`v_${v}` as "v_seat")}
            </button>
          ))}
        </div>
        <select className="lg:hidden" defaultValue="" onChange={(e) => e.target.value && go(e.target.value)} title={t("views")} aria-label={t("views")}>
          <option value="" disabled>
            {t("views")}
          </option>
          {VIEWS.map((v) => (
            <option key={v} value={v}>
              {t(`v_${v}` as "v_seat")}
            </option>
          ))}
        </select>
      </div>
    </div>
    )}
    </>
  );
}
