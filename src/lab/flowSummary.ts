/**
 * The whole circuit on one page: what drives it, the part the current passes, and the load.
 * Nothing is solved here: every number is read from the same Analysis as the drawing and the tables.
 *  - source: what gives the circuit its signal: the generator, else the transformer, else the supply that gives most;
 *  - through: the diode or transistor that takes the most power (in a circuit without one, the capacitor or coil with the most current);
 *  - load: the resistor (or the loudspeaker) that takes the most power.
 */
import { waveStats, type Analysis, type AnyKind, type PartInfo, type Stats } from "./analysis";

export interface Side {
  part: PartInfo;
  /** the voltage from its first pin to its second */
  v: Stats;
  /** one period of it; null in a circuit that does not change */
  wave: Float64Array | null;
  /** the current into its first pin */
  i: Stats;
  /** mean power, positive as given by a source and as taken by a load */
  p: number;
}
export interface FlowSummary {
  period: number;
  source: Side;
  through: { part: PartInfo; p: number } | null;
  load: Side | null;
}

const SOURCES: AnyKind[] = ["FG", "AC", "DC", "OHM"];
const ACTIVE = new Set<AnyKind>(["D", "Z", "LED", "NPN", "PNP", "NJF", "NMOS"]);
const STORE = new Set<AnyKind>(["C", "CP", "L"]);
const LOADS = new Set<AnyKind>(["R", "RV", "SPK"]);

function side(an: Analysis, part: PartInfo, sign: 1 | -1): Side | null {
  const [a, b] = part.pins.map((q) => an.nets.get(q.net)!);
  const v = an.between(a, b),
    p = an.power(part);
  if (!v || p === null) return null;
  const [wa, wb] = [an.netWave(a), an.netWave(b)];
  const wave = an.period && wa && wb ? wa.map((x, j) => x - wb[j]) : null;
  return { part, v: wave ? waveStats(wave) : v, wave, i: an.current(part.pins[0].into), p: sign * p };
}
/** the largest of them by `size`, if any */
const most = <T,>(xs: T[], size: (x: T) => number): T | null => xs.reduce<T | null>((best, x) => (best === null || size(x) > size(best) ? x : best), null);

/** null while nothing drives a current */
export function flowSummary(an: Analysis): FlowSummary | null {
  const on = [...an.parts.values()].filter((p) => p.state === "active");
  const sides = (ps: PartInfo[], sign: 1 | -1) => ps.map((p) => side(an, p, sign)).filter((s): s is Side => !!s);
  let source: Side | null = null;
  for (const kind of SOURCES) if ((source = most(sides(on.filter((p) => p.kind === kind), -1), (s) => s.p))) break;
  if (!source) return null;
  const power = (p: PartInfo) => Math.abs(an.power(p) ?? 0);
  const part = most(on.filter((p) => ACTIVE.has(p.kind)), power) ?? most(on.filter((p) => STORE.has(p.kind)), (p) => an.current(p.pins[0].into).rms);
  return { period: an.period, source, through: part && { part, p: an.power(part) ?? 0 }, load: most(sides(on.filter((p) => LOADS.has(p.kind)), 1), (s) => s.p) };
}

/** the value farthest from zero, with its sign */
export const peakOf = (s: Stats) => (Math.abs(s.min) > Math.abs(s.max) ? s.min : s.max);
