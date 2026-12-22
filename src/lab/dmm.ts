/**
 * The Pro'sKit MT-1232: ranges, display, accuracy, fuse.
 * From its user's manual (as quoted by manual archives, see docs/SIMULATOR.md): 3999 counts; DC and AC
 * voltage ranges with their accuracy, 600 V maximum; DC current accuracy; the 400 mA fuse.
 * ASSUMED: accuracy of AC current, resistance and diode test, the 4.7 Ω shunt, the test sources,
 * and that the AC ranges respond to the average (the panel does not say "true RMS").
 */
import type { DmmMode } from "@/store/bench";
import type { DmmId } from "./types";
import { scatter } from "./realism";

export const COUNTS = 3999;

export interface DmmRange {
  /** full scale, in the function's base unit (V, mA, Ω) */
  fs: number;
  /** value of one count, base unit */
  res: number;
  dec: number;
  unit: string;
  /** display value = base value × k */
  k: number;
  /** accuracy: ± (pct % of the reading + digits) */
  pct: number;
  digits: number;
}
const R = (fs: number, dec: number, unit: string, k: number, pct: number, digits: number): DmmRange => ({ fs, dec, unit, k, pct, digits, res: 10 ** -dec / k });

export const DMM_RANGES: Record<Exclude<DmmMode, "off">, { ranges: DmmRange[]; max?: number; spec: boolean }> = {
  dcv: { spec: true, max: 600, ranges: [R(0.4, 1, "mV", 1e3, 0.5, 4), R(4, 3, "V", 1, 0.5, 4), R(40, 2, "V", 1, 0.5, 4), R(400, 1, "V", 1, 0.5, 4), R(4000, 0, "V", 1, 1, 4)] },
  // the manual lists no 400 mV range for AC
  acv: { spec: true, max: 600, ranges: [R(4, 3, "V", 1, 0.8, 6), R(40, 2, "V", 1, 0.8, 6), R(400, 1, "V", 1, 0.8, 6), R(4000, 0, "V", 1, 1, 6)] },
  dca: { spec: true, ranges: [R(0.4, 1, "µA", 1e3, 1, 10), R(4, 0, "µA", 1e3, 1, 10), R(40, 2, "mA", 1, 1, 10), R(400, 1, "mA", 1, 1, 10)] },
  aca: { spec: false, ranges: [R(0.4, 1, "µA", 1e3, 1.5, 10), R(4, 0, "µA", 1e3, 1.5, 10), R(40, 2, "mA", 1, 1.5, 10), R(400, 1, "mA", 1, 1.5, 10)] },
  ohm: { spec: false, ranges: [R(400, 1, "Ω", 1, 1, 4), R(4e3, 3, "kΩ", 1e-3, 1, 4), R(40e3, 2, "kΩ", 1e-3, 1, 4), R(400e3, 1, "kΩ", 1e-3, 1, 4), R(4e6, 3, "MΩ", 1e-6, 1, 4), R(40e6, 2, "MΩ", 1e-6, 2, 5)] },
  diode: { spec: false, max: 2, ranges: [R(4, 3, "V", 1, 1, 4)] },
};

/** frequencies for which the manual gives the AC accuracy (Hz) */
export const AC_BAND: [number, number] = [50, 200];

/** the input fuse of the mA socket: 400 mA, 250 V, fast (manual). Blowing model: see thermal.ts */
export const DMM_FUSE = 0.4;
/** shunt of the mA range (Ω), ASSUMED */
export const DMM_SHUNT = 4.7;
export const DMM_INPUT = 10e6;
/** resistance of the test leads as an ohmmeter sees it in Real Lab mode (Ω), ASSUMED */
const LEADS = 0.2;

/** toFixed without a minus sign in front of a zero */
export function fixed(v: number, dec: number): string {
  const s = v.toFixed(dec);
  return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s;
}

/** the range the automatic selection settles on, or null beyond the last one */
export function rangeOf(mode: DmmMode, value: number | null): DmmRange | null {
  if (mode === "off" || value === null || !Number.isFinite(value)) return null;
  const f = DMM_RANGES[mode];
  if (f.max !== undefined && Math.abs(value) > f.max) return null;
  return f.ranges.find((r) => Math.abs(value) <= (r.fs * COUNTS) / 4000 + r.res / 2) ?? null;
}

export function formatDmm(mode: DmmMode, value: number | null): { text: string; unit: string } {
  if (mode === "off") return { text: "", unit: "" };
  const r = rangeOf(mode, value);
  if (!r) return { text: "OL", unit: DMM_RANGES[mode].ranges.at(-1)!.unit };
  return { text: fixed(value! * r.k, r.dec), unit: r.unit };
}

/** the accuracy limit of a reading in the function's base unit (V, mA, Ω) */
export function limitOf(mode: DmmMode, value: number | null): { abs: number; pct: number; digits: number; spec: boolean } | null {
  const r = rangeOf(mode, value);
  if (!r || mode === "off") return null;
  return { abs: (Math.abs(value!) * r.pct) / 100 + r.digits * r.res, pct: r.pct, digits: r.digits, spec: DMM_RANGES[mode].spec };
}

/** what this particular meter makes of a value in Real Lab mode: a fixed error inside its limits */
export function withError(which: DmmId, mode: DmmMode, value: number | null): number | null {
  const v = value !== null && mode === "ohm" ? value + LEADS : value;
  const r = rangeOf(mode, v);
  if (!r) return v;
  // the offset of a real meter is a small part of its permitted digits
  const digits = Math.round(r.digits * 0.4 * scatter(`${which}/${mode}/zero`));
  return v! * (1 + (r.pct / 100) * scatter(`${which}/${mode}`)) + digits * r.res;
}
