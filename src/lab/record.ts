"use client";
/** Writing into the notebook: a reading with the bench it was taken on, a waveform, a finished prediction. */
import { useBench } from "@/store/bench";
import { currentSetup, currentWave } from "./readings";
import { sourceOf, toCell, type LiveReading } from "./results";
import { partsOf, pid, predictionsOf } from "./study";
import { ctxOf, unitOf } from "./theory";
import { circuitProgress, done } from "./evaluate";
import { EXPERIMENT_BY_ID } from "./experiments";
import type { Stage } from "./work";

const st = () => useBench.getState();

/** a live reading into a cell, with the set-up that gave it; false when it does not belong in this column */
export function takeReading(exp: string, table: string, r: number, c: number, reading: LiveReading): boolean {
  const unit = unitOf(table, c);
  const text = toCell(reading, unit);
  if (text === null) return false;
  st().setCell(exp, table, r, c, text, sourceOf(reading, unit));
  keepSetup(exp);
  return true;
}
function keepSetup(exp: string) {
  const step = st().step;
  st().setWork(exp, (w) => ({ setups: { ...w.setups, [step]: currentSetup(step, Date.now()) } }));
}
export function recordWave(exp: string): boolean {
  const w = currentWave(Date.now());
  if (!w) return false;
  const step = st().step;
  st().setWork(exp, (k) => ({ waves: { ...k.waves, [step]: w } }));
  keepSetup(exp);
  return true;
}
export const dropWave = (exp: string, step: number) => st().setWork(exp, (k) => ({ waves: Object.fromEntries(Object.entries(k.waves).filter(([i]) => i !== String(step))) }));

/** the student has seen a result of this circuit, or its theory: a prediction from now on is a late one */
export function seen(exp: string, circuit: string): boolean {
  const w = st().work[exp];
  if (w?.closed[circuit]) return true;
  return partsOf(EXPERIMENT_BY_ID[exp], circuit).some((p) => p.rows.some((r) => st().results[exp]?.[p.table]?.[r]?.some((v) => v?.trim())));
}
export function predict(exp: string, circuit: string, id: string, v: string) {
  const late = seen(exp, circuit);
  st().setWork(exp, (w) => {
    const key = pid(circuit, id);
    const { [key]: old, ...rest } = w.predictions;
    if (!v.trim()) return { predictions: rest };
    return { predictions: { ...w.predictions, [key]: { v, at: Date.now(), ...(late || old?.late ? { late: true } : {}) } } };
  });
}
/** from here on theory may be shown for this circuit */
export function closePrediction(exp: string, circuit: string) {
  st().setWork(exp, (w) => {
    const some = predictionsOf(EXPERIMENT_BY_ID[exp], circuit).some((p) => w.predictions[pid(circuit, p.id)]);
    return w.closed[circuit] ? {} : { closed: { ...w.closed, [circuit]: some ? "kept" : "skipped" } };
  });
}
/** where a circuit is taken up: its predictions, then the bench, then the comparison with theory */
export function firstStage(exp: string, circuit: string): Stage {
  const s = st(),
    e = EXPERIMENT_BY_ID[exp];
  if (predictionsOf(e, circuit).length && !seen(exp, circuit)) return "prepare";
  return done(circuitProgress(e, circuit, ctxOf(s.results[exp], s.resultSources[exp], s.work[exp]))) ? "analyze" : "do";
}
export const goStage = (exp: string, stage: Stage) => st().setWork(exp, () => ({ stage }));
