"use client";
/** The bar under the bench: eight controls. The views of the single instruments are in the menu of the last one. */
import { useEffect, useRef, useState } from "react";
import { canRedo, canUndo, lent, useBench } from "@/store/bench";
import { MODULES } from "@/lab/modules";
import type { WireColor } from "@/lab/types";
import { PLASTIC_COLORS } from "@/draw/colors";
import { changeBoard } from "./board";
import { StatusHint } from "./Hud";
import { useT } from "./i18n";
import { Icon } from "./icons";
import { useUi } from "./uiState";
import { useMenu } from "./useMenu";
import { useTextSize } from "./textSize";
import { extraRows, usePhone } from "./usePhone";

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
  const st = useBench.getState();
  const [view, setView] = useState<string>("seat");
  // on a phone on its side the schematic takes the start half of the screen
  const docked = useUi((s) => s.schematic);
  const { phone, landscape, narrow } = usePhone();
  const large = useTextSize((s) => s.size > 100);
  const menu = useMenu<"wire" | "views">();
  const go = (v: string) => {
    setView(v);
    useUi.getState().view(v);
    menu.setOpen(null);
  };
  // on a narrow window the bar wraps to two rows: what stands above it follows its height
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    if (phone) return extraRows(el, landscape ? 1 : 2, "--dock-x");
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--dock-h", `${el.offsetHeight + 12}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone, landscape]);
  const small = phone || narrow;
  const cap = small ? "btn key-cap" : "btn btn-ghost";
  const size = small ? 18 : 17;

  const undo = (
    <button className={cap} data-undo disabled={!undoable} onClick={() => st.undo()} title={`${t("undo")} (Ctrl+Z)`}>
      <Icon name="undo" size={size} /> <span>{t("undo")}</span>
    </button>
  );
  const redo = (
    <button className={cap} data-redo disabled={!redoable} onClick={() => st.redo()} title={`${t("redo")} (Ctrl+Y)`}>
      <Icon name="redo" size={size} /> <span>{t("redo")}</span>
    </button>
  );
  const clear = (
    <button className={cap} data-clear disabled={!nWires} onClick={() => st.clearWires()} aria-label={`${t("clearAll")} (${nWires})`} title={t("clearAll")}>
      <Icon name="clear" size={size} />{" "}
      <span>
        {t("s_clear")} {nWires}
      </span>
    </button>
  );
  const wire = (
    <div className={phone && !landscape ? "" : "relative"}>
      <button className={cap} data-palette {...menu.button("wire")} aria-label={`${t("wire")}: ${t(`c_${color}`)}`}>
        <span className="inline-block h-[18px] w-[18px] rounded-full" style={{ background: PLASTIC_COLORS[color], boxShadow: "inset 0 0 0 1px var(--swatch-rim)" }} /> <span>{t(small ? "s_wire" : "wire")}</span>
      </button>
      {menu.open === "wire" && (
        <div role="group" aria-label={t("wire")} className={`popover absolute bottom-[calc(100%+0.6rem)] z-40 flex justify-center gap-4 !p-3 ${phone && !landscape ? "inset-x-0" : "start-1/2 w-max ltr:-translate-x-1/2 rtl:translate-x-1/2"}`}>
          {COLORS.map((c) => (
            <button
              key={c}
              aria-label={`${t("wire")}: ${t(`c_${c}`)}`}
              title={t(`c_${c}`)}
              aria-pressed={color === c}
              data-swatch={c}
              onClick={() => (st.setWireColor(c), menu.setOpen(null))}
              className="hit-44 relative h-7 w-7 shrink-0 rounded-full transition-transform hover:scale-110"
              style={{ background: PLASTIC_COLORS[c], boxShadow: color === c ? "0 0 0 2px var(--color-panel), 0 0 0 4px var(--accent-ink)" : "inset 0 0 0 1px var(--swatch-rim)" }}
            />
          ))}
        </div>
      )}
    </div>
  );
  const onOff = (
    <button className={small ? cap : "btn"} data-power data-on={power} aria-pressed={power} onClick={() => st.setPower(!power)}>
      <Icon name="power" size={size} style={small && power ? { color: "var(--color-bad)" } : undefined} /> <span>{t("power")}</span>
    </button>
  );
  const whole = (
    <button className={`${cap} shrink-0`} data-seat onClick={() => go("seat")}>
      <Icon name="fit" size={size} /> <span>{t(phone && (landscape || large) ? "s_seat" : "v_seat")}</span>
    </button>
  );
  const board = (
    <select data-board disabled={borrowed} value={moduleId} onChange={(e) => changeBoard(e.target.value)} className={phone ? "min-w-11 flex-1 !h-11 !text-[.75rem]" : "max-w-[13rem] shrink-0"} title={t("module")} aria-label={t("module")}>
      {MODULES.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name[lang]}
        </option>
      ))}
    </select>
  );
  const instruments = (
    <div className="relative shrink-0">
      <button className={cap} data-views {...menu.button("views")}>
        <Icon name="gauge" size={size} /> <span>{t("instruments")}</span>
      </button>
      {menu.open === "views" && (
        <div role="group" aria-label={t("views")} className="popover absolute bottom-[calc(100%+0.6rem)] end-0 z-40 flex w-44 flex-col gap-0.5">
          {VIEWS.map((v) => (
            <button key={v} className="task" data-view={v} aria-current={view === v ? "true" : undefined} onClick={() => go(v)}>
              {t(`v_${v}`)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
  const rule = <span className="h-6 w-px bg-[var(--color-edge)]" />;

  if (phone)
    return (
      <>
        <div ref={menu.box} style={landscape && docked ? { insetInlineStart: "calc(52vw + 0.5rem)" } : undefined} className="pointer-events-none absolute inset-x-0 bottom-0 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <div ref={bar} data-dock className={`glass pointer-events-auto relative rounded-[1.25rem] p-1.5 ${landscape ? `flex flex-wrap items-center ${docked ? "[&_.key-cap]:!min-w-11 [&_.key-cap]:!px-0" : "gap-0.5"}` : ""}`}>
            {landscape ? (
              <>
                {undo}
                {redo}
                {clear}
                {wire}
                {onOff}
                {whole}
                {board}
                {instruments}
              </>
            ) : (
              <>
                <div className="flex items-center gap-1 border-b border-[var(--color-edge)] pb-1">
                  {whole}
                  {board}
                  {instruments}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-0.5 pt-0.5 [&_.key-cap]:min-w-[min(3.6rem,17vw)]">
                  {undo}
                  {redo}
                  {clear}
                  {wire}
                  {onOff}
                </div>
              </>
            )}
          </div>
        </div>
        <StatusHint />
      </>
    );
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center p-3">
      <StatusHint />
      <div ref={menu.box} className="flex max-w-full">
        <div ref={bar} data-dock className="glass pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-[1.2rem] px-3 py-2">
          {undo}
          {redo}
          {clear}
          {wire}
          {onOff}
          {rule}
          {whole}
          {board}
          {instruments}
        </div>
      </div>
    </div>
  );
}
