"use client";
/** How far the student has come: taken from the readings themselves, for the home page, the list and the seals. */
import { useDeferredValue, useMemo } from "react";
import { useBench } from "@/store/bench";
import { circuitsOf } from "@/lab/circuits";
import { circuitProgress, done, openItems, type Progress } from "@/lab/evaluate";
import { EXPERIMENTS, EXPERIMENT_BY_ID, type ExperimentDef } from "@/lab/experiments";
import { ctxOf } from "@/lab/theory";
import type { Work } from "@/lab/work";
import { useSealed } from "./sealed";

export interface Standing {
  exp: ExperimentDef;
  /** circuits with every value the sheet asks for */
  n: number;
  of: number;
  /** something has been recorded */
  any: boolean;
  /** when it was finished, and whether something was still open then */
  finishedAt: number | null;
  open: number;
}
export const TOTAL = EXPERIMENTS.reduce((n, e) => n + circuitsOf(e).length, 0);

export function useStanding(): Standing[] {
  const results = useDeferredValue(useBench((s) => s.results)),
    work = useDeferredValue(useBench((s) => s.work));
  return useMemo(
    () =>
      EXPERIMENTS.map((exp) => {
        const x = ctxOf(results[exp.id], undefined, work[exp.id]);
        const ps = circuitsOf(exp).map((c) => circuitProgress(exp, c.id, x));
        const finishedAt = work[exp.id]?.finishedAt ?? null;
        return { exp, n: ps.filter(done).length, of: ps.length, any: ps.some((p) => p.have > 0 || p.wave), finishedAt, open: finishedAt ? openItems(exp, x).length : 0 };
      }),
    [results, work],
  );
}

/** where the student stopped, or null when nothing was begun */
export function useStopped(): { exp: ExperimentDef; circuit: ReturnType<typeof circuitsOf>[number] | undefined; p: Progress | null } | null {
  const id = useBench((s) => s.experimentId ?? (EXPERIMENT_BY_ID[s.owner] ? s.owner : null));
  const results = useBench((s) => (id ? s.results[id] : undefined)),
    work = useBench((s) => (id ? s.work[id] : undefined));
  return useMemo(() => {
    const exp = id ? EXPERIMENT_BY_ID[id] : undefined;
    if (!exp) return null;
    const circuit = circuitsOf(exp).find((c) => c.id === work?.circuit);
    return { exp, circuit, p: circuit ? circuitProgress(exp, circuit.id, ctxOf(results, undefined, work)) : null };
  }, [id, results, work]);
}

/**
 * The day on a circuit's seal: when the last reading of it was written down. Values typed by hand carry
 * no day; then it is the day the experiment was finished, or null.
 */
export function sealedAt(steps: number[], work: Work | undefined): number | null {
  const at = steps.flatMap((i) => [work?.setups[String(i)]?.at, work?.waves[String(i)]?.at]).filter((t): t is number => !!t && t > 1e12);
  return at.length ? Math.max(...at) : (work?.finishedAt ?? null);
}
/** keeps the day of the newest seal beside the lab's name */
export function watchSeals() {
  const look = () => {
    const { results, work } = useBench.getState();
    let last = 0;
    for (const exp of EXPERIMENTS) {
      const w = work[exp.id];
      if (!w) continue;
      const x = ctxOf(results[exp.id], undefined, w);
      for (const c of circuitsOf(exp)) if (done(circuitProgress(exp, c.id, x))) last = Math.max(last, sealedAt(c.idx, w) ?? 0);
    }
    useSealed.setState({ at: last || null });
  };
  look();
  let due: ReturnType<typeof setTimeout> | undefined;
  const off = useBench.subscribe((s, p) => {
    if (s.results === p.results && s.work === p.work) return;
    clearTimeout(due);
    due = setTimeout(look, 600);
  });
  return () => (clearTimeout(due), off());
}
