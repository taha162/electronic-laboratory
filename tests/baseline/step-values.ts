/** Every number the instruments can show for every experiment step (volts, amperes, hertz). */
import { allSteps, simulate, stats, stepBench } from "../lib/bench";

export const PROBES = ["ch1", "ch2", "dmm", "dmm2", "dvm.v", "dvm.a", "m1", "m2", "m2.1a", "m3", "m4", "m4.1a"];
export type StepValues = { title: string; ok: boolean; probes: Record<string, { mean: number; min: number; max: number; acRms: number; freq: number }> };

const round = (x: number) => (Math.abs(x) < 1e-12 ? 0 : +x.toPrecision(7));

export function collect(): Record<string, StepValues> {
  const out: Record<string, StepValues> = {};
  for (const { ex, i, title } of allSteps()) {
    const { snap, tdiv } = stepBench(ex, i);
    const { r } = simulate(snap, tdiv);
    const probes: StepValues["probes"] = {};
    for (const id of PROBES) {
      const m = stats(r, id);
      if (!m || (m.min === 0 && m.max === 0)) continue;
      probes[id] = { mean: round(m.mean), min: round(m.min), max: round(m.max), acRms: round(m.acRms), freq: round(m.freq) };
    }
    out[`${ex}.${i}`] = { title, ok: r.ok, probes };
  }
  return out;
}
