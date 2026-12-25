"use client";
/** What has just been finished, a circuit or a whole experiment: its readings on one page, and the lab's seal with the day it was stamped. */
import { useEffect, useMemo, useRef } from "react";
import { circuitsOf } from "@/lab/circuits";
import { circuitProgress, colName, compareCircuit, done as isDone, rowName } from "@/lab/evaluate";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { predictionsOf } from "@/lab/study";
import { unitOf } from "@/lab/theory";
import { useBench } from "@/store/bench";
import { sfx } from "@/audio/audio";
import { Icon } from "./icons";
import { iso } from "./iso";
import { Duo, Mascot, On } from "./kit";
import { refText, useCtx, useWork, withU } from "./lab/hooks";
import { useNoTheory } from "./lab/stages";
import { useW } from "./lab/words";
import { openCircuit } from "./openExperiment";
import { sealedAt } from "./progress";
import { Seal } from "./Seal";
import { sealDate } from "./sealed";
import { useUi } from "./uiState";

const close = () => useUi.setState({ done: null });
const ROWS = 5;

export function Done() {
  const what = useUi((s) => s.done)!;
  const { ar, lang, w } = useW();
  const exp = EXPERIMENT_BY_ID[what.exp];
  const circuits = useMemo(() => circuitsOf(exp), [exp]);
  const x = useCtx(exp.id);
  const work = useWork(exp.id);
  const at = circuits.findIndex((c) => c.id === what.circuit),
    circuit = circuits[at];
  const hidden = useNoTheory();
  const theory = !!circuit && !hidden && (!!work.closed[circuit.id] || !predictionsOf(exp, circuit.id).length);
  const rows = useMemo(() => (circuit ? compareCircuit(exp, circuit.id, x) : []), [exp, circuit, x]);
  const day = circuit ? (sealedAt(circuit.idx, work) ?? Date.now()) : (work.finishedAt ?? Date.now());
  // where it goes on: the next circuit that still has something open
  const next = circuits.find((c, i) => i > at && !isDone(circuitProgress(exp, c.id, x))) ?? circuits.find((c) => c.id !== circuit?.id && !isDone(circuitProgress(exp, c.id, x)));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const id = setTimeout(() => sfx("button"), 620);
    return () => (clearTimeout(id), from?.isConnected ? from.focus({ preventScroll: true }) : undefined);
  }, []);
  const list = () => {
    close();
    useUi.setState({ expList: true });
    useBench.setState({ panel: "experiment" });
    useUi.setState({ expList: true });
  };
  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-labelledby="done-title"
      tabIndex={-1}
      data-done-page={circuit ? circuit.id : "experiment"}
      className="done-page"
      onKeyDown={(e) => {
        if (e.key === "Escape") return e.stopPropagation(), close();
        if (e.key !== "Tab") return;
        const keys = [...e.currentTarget.querySelectorAll<HTMLElement>("button")];
        const edge = e.shiftKey ? keys[0] : keys.at(-1);
        if (document.activeElement === edge || document.activeElement === e.currentTarget) (e.preventDefault(), (e.shiftKey ? keys.at(-1) : keys[0])?.focus());
      }}
    >
      <button className="round done-close" aria-label={w("d_stay")} onClick={close}>
        <Icon name="close" size={22} />
      </button>
      <div className="done-hero" aria-hidden>
        <i className="done-sun" />
        <Mascot pose="happy" alive className="done-bot" />
      </div>
      <section className="done-card">
        <div className="done-seal">
          <Seal at={day} ar={ar} size={148} stamp />
        </div>
        <p className="text-[.9375rem] text-[var(--color-mute)]">{circuit ? circuit.title[lang] : exp.title[lang]}</p>
        <Duo as="h2" id="done-title" className="done-title">
          {circuit ? w("d_circuit", { n: at + 1, m: circuits.length }) : w("d_exp", { n: exp.no })}
        </Duo>
        <ul className="done-rows">
          {circuit
            ? rows.slice(0, ROWS).map((r, i) => (
                <li key={`${r.table.id}${r.r},${r.c}`} className="rise" style={{ "--i": i + 2 } as React.CSSProperties}>
                  <span className="min-w-0 flex-1">
                    {ar ? iso(`${colName(r.table, r.c, ar).replace(/ \(.*\)$/, "")} · ${rowName(r.table, r.r, ar)}`) : `${colName(r.table, r.c, ar)} · ${rowName(r.table, r.r, ar)}`}
                    {theory && (
                      <small>
                        {w("theoryShort")} <bdi dir="ltr">{refText(r.ref)}</bdi>
                      </small>
                    )}
                  </span>
                  <b dir="ltr">{withU(r.raw.trim().replace("-", "−"), /^\s*o/i.test(r.raw) ? "" : unitOf(r.table.id, r.c))}</b>
                </li>
              ))
            : circuits.map((c, i) => {
                const ok = isDone(circuitProgress(exp, c.id, x));
                return (
                  <li key={c.id} className="rise" style={{ "--i": Math.min(i, 6) + 2 } as React.CSSProperties}>
                    <span className="min-w-0 flex-1">{c.title[lang]}</span>
                    <Icon name={ok ? "check" : "minus"} size={20} className={ok ? "text-ok-ink" : "text-[var(--color-mute)]"} />
                  </li>
                );
              })}
        </ul>
        <div className="done-keys">
          {next ? (
            <button className="cta w-full" data-done-next onClick={() => (close(), openCircuit(exp.id, next))}>
              <span className="min-w-0 truncate">
                {w("nextCircuit")}: {next.title[lang]}
              </span>
              <On />
            </button>
          ) : (
            <button className="cta w-full" data-done-list onClick={list}>
              {w("d_list")} <On />
            </button>
          )}
          <button className="btn btn-ghost mx-auto min-h-11" data-done-stay onClick={close}>
            {w("d_stay")}
          </button>
        </div>
        <span className="sr-only">{w("d_sealed", { d: sealDate(day) })}</span>
      </section>
    </div>
  );
}
