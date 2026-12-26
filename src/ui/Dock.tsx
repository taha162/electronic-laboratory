"use client";
/**
 * The tools over the bench: a column with words beside it on a wide screen; on an upright tablet a row under
 * the bar at the top, on a phone a row in it. The views of the single places of the bench are in the menu of one of them.
 */
import { useEffect, useRef, useState } from "react";
import { canRedo, canUndo, lent, useBench } from "@/store/bench";
import { useLive } from "@/lab/live";
import { MODULES } from "@/lab/modules";
import type { WireColor } from "@/lab/types";
import { PLASTIC_COLORS } from "@/draw/colors";
import { changeBoard } from "./board";
import { StatusHint } from "./Hud";
import { useT, type TKey } from "./i18n";
import { Icon } from "./icons";
import { useUi } from "./uiState";
import { useMenu } from "./useMenu";
import { roomForSix, usePhone } from "./usePhone";

const COLORS: WireColor[] = ["red", "black", "yellow", "blue", "green", "white", "greenyellow"];
const VIEWS = ["module", "meters", "generator", "power", "pots", "scope", "dmm"] as const;

export function Dock() {
  const { t, lang } = useT();
  const color = useBench((s) => s.wireColor);
  const power = useBench((s) => s.power);
  const moduleId = useBench((s) => s.moduleId);
  const nWires = useBench((s) => s.wires.length);
  const borrowed = useBench(lent);
  const undoable = useBench(canUndo);
  const redoable = useBench(canRedo);
  const veil = useUi((s) => s.veil);
  const inside = useUi((s) => s.schematic || s.insight || s.flow);
  // on a phone on its side the schematic takes the start half of the screen
  const docked = useUi((s) => s.schematic);
  const st = useBench.getState();
  const [view, setView] = useState<string>("seat");
  const { phone, landscape, narrow } = usePhone();
  const menu = useMenu<"wire" | "views">();
  const go = (v: string) => {
    setView(v);
    useUi.getState().view(v);
    menu.setOpen(null);
  };
  const kind = phone ? "round" : narrow ? "bar" : "column";
  // what stands beside or above the tools follows their size
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement.style;
    // what stands at the foot of a phone, whatever it is
    if (kind === "round") root.setProperty("--dock-h", "max(var(--strip-h, 0px), var(--nav-h, 0px), env(safe-area-inset-bottom))");
    const ro = new ResizeObserver(() => {
      if (kind === "column") root.setProperty("--tools-w", `${el.offsetWidth + 20}px`);
      // the row of a phone stands in the bar itself and takes no height of its own
      else if (kind === "bar") root.setProperty("--bar-h", `${el.offsetHeight + 6}px`);
    });
    ro.observe(el);
    return () => (ro.disconnect(), ["--dock-h", "--tools-w", "--bar-h"].forEach((n) => root.removeProperty(n)));
  }, [kind]);

  const plain = kind === "round";
  const key = plain ? "round" : "tool";
  const size = plain ? 20 : 21;
  /** a sign, with its word where there is room for it */
  const face = (icon: string, word: string) => (
    <>
      <Icon name={icon} size={size} />
      <span className={plain ? "sr-only" : ""}>{word}</span>
    </>
  );
  const undo = (
    <button key="undo" className={key} data-undo disabled={!undoable} onClick={() => st.undo()} title={`${t("undo")} (Ctrl+Z)`}>
      {face("undo", t("undo"))}
    </button>
  );
  const redo = (
    <button key="redo" className={key} data-redo disabled={!redoable} onClick={() => st.redo()} title={`${t("redo")} (Ctrl+Y)`}>
      {face("redo", t("redo"))}
    </button>
  );
  const swatches = (
    <div role="group" aria-label={t("wire")} className={`popover menu-of-tool z-40 ${plain ? "" : "w-max"}`} data-place={kind}>
      <div className={`flex justify-center p-1.5 ${plain ? "gap-[16px]" : "gap-4"}`}>
        {COLORS.map((c) => (
          <button
            key={c}
            aria-label={`${t("wire")}: ${t(`c_${c}`)}`}
            title={t(`c_${c}`)}
            aria-pressed={color === c}
            data-swatch={c}
            onClick={() => (st.setWireColor(c), menu.setOpen(null))}
            className={`hit-44 relative shrink-0 ${plain ? "h-[28px] w-[28px]" : "h-7 w-7"} rounded-full transition-transform hover:scale-110`}
            style={{ background: PLASTIC_COLORS[c], boxShadow: color === c ? "0 0 0 2px var(--color-panel), 0 0 0 4px var(--accent-ink)" : "inset 0 0 0 1px var(--swatch-rim)" }}
          />
        ))}
      </div>
      {!plain && (
        <button className="task mt-1 border-t border-[var(--color-edge)] !rounded-t-none" data-clear disabled={!nWires} style={nWires ? undefined : { opacity: 0.45 }} onClick={() => (st.clearWires(), menu.setOpen(null))} aria-label={`${t("clearAll")} (${nWires})`}>
          <Icon name="clear" size={18} /> <span className="flex-1">{t("clearAll")}</span> <bdi className="text-[var(--color-mute)]">{nWires}</bdi>
        </button>
      )}
    </div>
  );
  const wire = (
    <div key="wire" className="tool-box">
      <button className={key} data-palette {...menu.button("wire")} aria-label={`${t("wire")}: ${t(`c_${color}`)}`} title={t("wire")}>
        <span className="relative">
          <Icon name="cord" size={size} />
          <i aria-hidden className="absolute -bottom-0.5 -end-1.5 h-2.5 w-2.5 rounded-full" style={{ background: PLASTIC_COLORS[color], boxShadow: "0 0 0 1.5px var(--color-panel), inset 0 0 0 1px var(--swatch-rim)" }} />
        </span>
        {!plain && <span>{t("s_wire")}</span>}
      </button>
      {menu.open === "wire" && swatches}
    </div>
  );
  const onOff = (
    <button key="power" className={key} data-power data-on={power} aria-pressed={power} onClick={() => st.setPower(!power)} title={t("power")}>
      {face("power", t("power"))}
    </button>
  );
  const whole = (
    <button key="whole" className={key} data-seat onClick={() => go("seat")} title={t("v_seat")}>
      {face("fit", t("s_all"))}
    </button>
  );
  const views = (
    <div key="views" className="tool-box">
      <button className={key} data-views {...menu.button("views")} title={t("views")}>
        {face("closer", t("s_views"))}
      </button>
      {menu.open === "views" && (
        <div role="group" aria-label={t("views")} className={`popover menu-of-tool z-40 ${plain ? "grid w-[min(17rem,92vw)] grid-cols-2" : "flex w-44 flex-col gap-0.5"}`} data-place={kind}>
          {VIEWS.map((v) => (
            <button key={v} className="task" data-view={v} aria-current={view === v ? "true" : undefined} onClick={() => go(v)}>
              {t(`v_${v}`)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
  const look = (
    <button
      key="inside"
      className={key}
      data-inside
      data-tour="inside"
      data-on={inside}
      aria-pressed={inside}
      aria-disabled={veil || undefined}
      style={veil ? { opacity: 0.45 } : undefined}
      title={t("insideTip")}
      onClick={() => (veil ? st.notify(t("huntVeil")) : (useUi.getState().setInside(!inside), inside && useLive.getState().select(null)))}
    >
      {face("xray", t("s_inside" as TKey))}
    </button>
  );
  // the key lies under the list of boards that belongs to the browser itself
  const board = (
    <label key="board" className="tool relative" aria-disabled={borrowed || undefined} title={t("module")}>
      {face("board", t("module"))}
      <select data-board disabled={borrowed} value={moduleId} onChange={(e) => changeBoard(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={t("module")}>
        {MODULES.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name[lang]}
          </option>
        ))}
      </select>
    </label>
  );
  const rule = <span aria-hidden className={kind === "column" ? "mx-3 my-0.5 h-px bg-[var(--color-edge)]" : "mx-0.5 h-8 w-px bg-[var(--color-edge)]"} />;

  if (phone)
    return (
      <>
        <i data-dock-room aria-hidden className="invisible absolute bottom-0 h-[var(--dock-h)] w-px" />
        <div ref={menu.box} data-side-on={landscape || undefined} data-drawing={(landscape && docked) || undefined} className={`tools-at pointer-events-none absolute flex ${menu.open ? "z-[35]" : "z-[12]"}`}>
          <div ref={bar} data-dock className="tools-row relative">
            {whole}
            {onOff}
            {wire}
            {views}
            {look}
            {roomForSix(docked) && undo}
          </div>
        </div>
        <StatusHint />
      </>
    );
  if (kind === "bar")
    return (
      <>
        <div className={`between pointer-events-none absolute top-[var(--top-h)] flex flex-col items-center ${menu.open ? "z-[17]" : "z-[12]"}`}>
          <div ref={menu.box} className="flex max-w-full">
            <div ref={bar} data-dock className="glass tool-bar pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-[2rem] px-3 py-1.5">
              {undo}
              {redo}
              {rule}
              {wire}
              {onOff}
              {rule}
              {whole}
              {views}
              {look}
              {board}
            </div>
          </div>
        </div>
        <StatusHint />
      </>
    );
  return (
    <>
      <div ref={menu.box} className="pointer-events-none absolute bottom-3 end-5 top-[var(--top-h)] z-[12] flex items-center">
        <div ref={bar} data-dock className="glass tool-column pointer-events-auto flex flex-col gap-0.5 rounded-[2.4rem] p-2">
          {undo}
          {redo}
          {rule}
          {wire}
          {onOff}
          {rule}
          {whole}
          {views}
          {look}
          {board}
        </div>
      </div>
      <StatusHint />
    </>
  );
}
