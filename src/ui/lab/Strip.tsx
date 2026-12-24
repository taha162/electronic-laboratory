"use client";
/** An experiment on a phone while its circuit is being wired: one connection at a time, and the rest of the screen is the bench. */
import { useEffect, useRef } from "react";
import { Icon } from "../icons";
import { iso } from "../iso";
import { useUi } from "../uiState";
import { usePhone } from "../usePhone";
import { SaveOffer, useOffers } from "./Do";
import { useChecklist, useFollowBench } from "./useChecklist";
import { useW } from "./words";

export function Strip({ id, step }: { id: string; step: number }) {
  const { w, ar } = useW();
  const { landscape } = usePhone();
  const list = useChecklist(id, step);
  useFollowBench(list, true);
  const { tasks, at, left, go } = list;
  const offer = useOffers(id, step, tasks);
  const t = tasks[at];
  const box = useRef<HTMLElement>(null);
  // the line that names a picked socket stands above the strip
  useEffect(() => {
    const el = box.current;
    if (!el || landscape) return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => root.setProperty("--strip-h", `${el.offsetHeight + 6}px`));
    ro.observe(el);
    return () => (ro.disconnect(), void root.removeProperty("--strip-h"));
  }, [landscape]);
  const move = (d: number) => go(at < 0 ? tasks.length - 1 : Math.min(tasks.length - 1, Math.max(0, at + d)));
  const back = (
    <button className="btn icon-btn shrink-0" aria-label={w("lineBack")} disabled={at === 0 || !tasks.length} onClick={() => move(-1)}>
      <Icon name={ar ? "next" : "prev"} size={18} />
    </button>
  );
  const next = (
    <button className="btn icon-btn shrink-0" aria-label={w("lineNext")} disabled={at < 0 || at === tasks.length - 1} onClick={() => move(1)}>
      <Icon name={ar ? "prev" : "next"} size={18} />
    </button>
  );
  const open = () => useUi.setState({ sheet: landscape ? "full" : "half" });
  const more = (
    <button className="btn icon-btn shrink-0" data-expand aria-label={w("expand")} onClick={open}>
      <Icon name="up" size={18} />
    </button>
  );
  return (
    <section ref={box} data-strip aria-label={w("wiring")} className={`glass sheet-in pointer-events-auto absolute z-20 rounded-2xl p-1.5 ${landscape ? "bottom-[calc(4.4rem+var(--dock-x,0px))] end-2 w-[13rem]" : "inset-x-2 bottom-[calc(7.3rem+var(--dock-x,0px)+env(safe-area-inset-bottom))]"}`}>
      <div className={landscape ? "" : "flex items-center gap-1.5"}>
        {!landscape && back}
        <div className={`min-w-0 flex-1 ${landscape ? "mb-1.5 px-1.5 pt-0.5" : ""}`} role="status">
          <span className="block text-[.6875rem] text-[var(--color-mute)]" data-count>
            {w("doneOf", { n: tasks.length - left, m: tasks.length })}
          </span>
          {t && !offer.list.length ? (
            <span className="block text-[.84375rem] font-medium leading-snug" data-current={t.id} data-done={t.done || undefined}>
              {t.done && <Icon name="check" size={14} className="me-1 inline align-[-2px] text-ok-ink" />}
              {ar ? iso(t.text) : t.text}
            </span>
          ) : offer.list.length ? (
            <SaveOffer id={id} offer={offer} />
          ) : (
            <button className="btn btn-primary mt-0.5 w-full justify-center" data-to-table onClick={open}>
              {w("allIn")}
            </button>
          )}
        </div>
        {landscape ? (
          <div className="flex justify-between gap-1">
            {back}
            {next}
            {more}
          </div>
        ) : (
          <>
            {next}
            {more}
          </>
        )}
      </div>
    </section>
  );
}
