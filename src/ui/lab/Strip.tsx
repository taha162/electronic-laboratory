"use client";
/** An experiment on a phone at the bench: one connection at a time, then one reading at a time, and the rest of the screen is the bench. */
import { useLayoutEffect, useMemo, useRef } from "react";
import { circuitsOf } from "@/lab/circuits";
import { effectiveStep, EXPERIMENT_BY_ID } from "@/lab/experiments";
import { Icon } from "../icons";
import { iso } from "../iso";
import { Back, On } from "../kit";
import { Grip, useSheetHeight } from "../Panel";
import { useUi } from "../uiState";
import { usePhone } from "../usePhone";
import { SaveOffer, useOffers } from "./Do";
import { Predicted, useReadings } from "./Gauges";
import { LayIt, lineTitle, Pair } from "./Line";
import { useChecklist, useFollowBench } from "./useChecklist";
import { useW } from "./words";

export function Strip({ id, step }: { id: string; step: number }) {
  const { w, ar, lang } = useW();
  const { landscape } = usePhone();
  const exp = EXPERIMENT_BY_ID[id];
  const eff = useMemo(() => effectiveStep(exp, step), [exp, step]);
  const list = useChecklist(id, step);
  useFollowBench(list, true);
  const { tasks, at, left, go } = list;
  const offer = useOffers(id, step, tasks);
  const circuit = useMemo(() => circuitsOf(exp).find((c) => c.idx.includes(step))!, [exp, step]);
  const readings = useReadings(exp, circuit, offer.list);
  const t = offer.list.length ? undefined : tasks[at];
  const box = useRef<HTMLElement>(null);
  useSheetHeight(box, !landscape);
  // on a phone that lies the tools and the messages keep to what it leaves free
  useLayoutEffect(() => {
    if (!landscape || !box.current) return;
    const root = document.documentElement.style;
    root.setProperty("--strip-w", `${box.current.offsetWidth + 8}px`);
    return () => void root.removeProperty("--strip-w");
  }, [landscape]);
  const move = (d: number) => go(at < 0 ? tasks.length - 1 : Math.min(tasks.length - 1, Math.max(0, at + d)));
  const open = () => useUi.setState({ sheet: landscape ? "full" : "half" });
  const key = (name: "lineBack" | "lineNext", off: boolean, d: number) => (
    <button className="btn btn-ghost icon-btn shrink-0" aria-label={w(name)} disabled={off} onClick={() => move(d)}>
      {d < 0 ? <Back size={18} /> : <On size={18} />}
    </button>
  );
  const kept = readings.filter((q) => q.text && !q.offered);
  const count = (
    <span className="strip-count" data-count>
      {left ? w("doneOf", { n: tasks.length - left, m: tasks.length }) : circuit.title[lang]}
    </span>
  );
  return (
    <section ref={box} data-strip data-kind={t ? "line" : "reading"} aria-label={w(t ? "wiring" : "readings")} className={`strip pointer-events-auto absolute z-20 ${landscape ? "glass sheet sheet-in scroll-thin bottom-2 end-2 max-h-[calc(100dvh-var(--top-h)-0.8rem)] w-[min(max(16.5rem,252px),45vw)] overflow-y-auto rounded-[1.6rem] p-3" : "sheet dip sheet-up inset-x-0 bottom-0"}`}>
      {!landscape && <Grip up={open} />}
      <div className="strip-keys">
        {landscape && count}
        {key("lineBack", at === 0 || !tasks.length, -1)}
        {key("lineNext", at < 0 || at === tasks.length - 1, 1)}
        <button className="btn btn-ghost icon-btn shrink-0" data-expand aria-label={w("expand")} onClick={open}>
          <Icon name="up" size={18} />
        </button>
      </div>
      <div role="status" className="strip-line">
        {t ? (
          <div data-current={t.id} data-done={t.done || undefined} key={t.id} className="line-in">
            <span className="strip-title">
              {t.done && <Icon name="check" size={17} className="me-1.5 inline align-[-3px] text-ok-ink" />}
              {lineTitle(t, w)}
            </span>
            {!landscape && count}
            {t.names ? <Pair t={t} /> : <span className="mt-1.5 block text-[.875rem] leading-snug">{ar ? iso(t.text) : t.text}</span>}
          </div>
        ) : (
          <>
            {!offer.list.length && <span className="strip-title">{w("allPlaced")}</span>}
            {!landscape && count}
          </>
        )}
      </div>
      {t && <LayIt t={t} step={eff} module={eff.module ?? exp.module} small />}
      {offer.list.length > 0 ? (
        <>
          <SaveOffer id={id} offer={offer} big />
          {!landscape && <Predicted exp={exp} circuit={circuit} />}
        </>
      ) : (
        !t && (
          <div className="strip-foot">
            {!landscape &&
              kept.slice(0, 3).map((q, i) => (
                <span key={q.key} aria-hidden className="petal" style={{ "--i": i } as React.CSSProperties}>
                  <b dir="ltr">
                    {q.text} {q.unit}
                  </b>
                  <bdi>{q.name}</bdi>
                </span>
              ))}
            <button className="cta" data-to-table onClick={open}>
              {w("toTable")} <On size={18} />
            </button>
          </div>
        )
      )}
    </section>
  );
}
