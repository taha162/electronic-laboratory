"use client";
import { useMemo } from "react";
import { useBench, type SavedExperiment } from "@/store/bench";
import { EMPTY_WORK } from "@/lab/work";
import { ctxOf } from "@/lab/theory";
import { show } from "@/lab/results";
import type { Ref } from "@/lab/theory";

const NONE: Record<string, never> = {};
export const useWork = (exp: string) => useBench((s) => s.work[exp] ?? EMPTY_WORK);
/** the student's results of one experiment, as theory, charts and report read them */
export function useCtx(exp: string) {
  const results = useBench((s) => s.results[exp] ?? (NONE as SavedExperiment["results"]));
  const sources = useBench((s) => s.resultSources[exp]);
  const work = useWork(exp);
  return useMemo(() => ctxOf(results, sources, work), [results, sources, work]);
}
/** a reference value the way it is written beside a measurement */
export const refText = (r: Ref) => {
  const unit = r.unit === "°" ? "°" : r.unit ? ` ${r.unit}` : "";
  return r.ol ? "OL" : r.v !== undefined ? `${show(r.v)}${unit}` : r.range ? `${show(r.range[0])} … ${show(r.range[1])}${unit}` : "—";
};
export const withU = (v: string, unit: string) => (unit === "°" ? `${v}°` : unit ? `${v} ${unit}` : v);
