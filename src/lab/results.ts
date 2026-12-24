/**
 * What a result cell holds: a number in the column's unit, where it came from, and how instrument
 * readings are turned into it. Everything else (comparison, charts, report, CSV) reads cells
 * through here, so they cannot disagree about a value.
 */
import type { L10n } from "./experiments";

/**
 * Where a value came from: an instrument (in Real Lab mode with the instrument's error limit in the
 * column's unit, "i0.02"), the student's hand, a calculation, or a theoretical formula;
 * "" = unknown (saved before phase 4).
 */
export type CellSource = "" | "h" | "c" | "th" | `i${string}`;
export type SourceKind = "" | "i" | "h" | "c" | "th";
export const readSource = (x: unknown): CellSource => (x === "h" || x === "c" || x === "th" || (typeof x === "string" && /^i(\d+(\.\d+)?(e-?\d+)?)?$/.test(x)) ? (x as CellSource) : "");
export const sourceKind = (s: CellSource | undefined): SourceKind => (!s ? "" : s[0] === "i" ? "i" : (s as SourceKind));
/** the instrument's error limit kept with a value, in the column's unit */
export const sourceErr = (s: CellSource | undefined) => (s && s[0] === "i" ? Number(s.slice(1)) || 0 : 0);

export type Dim = "V" | "A" | "Ω" | "Hz" | "s" | "°" | "dB" | "";
/** units used by the tables: the dimension and the size of one unit */
export const UNITS: Record<string, { dim: Dim; k: number }> = {
  V: { dim: "V", k: 1 },
  mV: { dim: "V", k: 1e-3 },
  "V p-p": { dim: "V", k: 1 },
  "mV p-p": { dim: "V", k: 1e-3 },
  "V RMS": { dim: "V", k: 1 },
  "mV RMS": { dim: "V", k: 1e-3 },
  A: { dim: "A", k: 1 },
  mA: { dim: "A", k: 1e-3 },
  "µA": { dim: "A", k: 1e-6 },
  Ω: { dim: "Ω", k: 1 },
  kΩ: { dim: "Ω", k: 1e3 },
  MΩ: { dim: "Ω", k: 1e6 },
  Hz: { dim: "Hz", k: 1 },
  kHz: { dim: "Hz", k: 1e3 },
  ms: { dim: "s", k: 1e-3 },
  "°": { dim: "°", k: 1 },
  "": { dim: "", k: 1 },
};
/** the volts of a column are peak to peak, RMS, or plain */
export const voltKind = (unit: string): "pp" | "rms" | "" => (unit.endsWith("p-p") ? "pp" : unit.endsWith("RMS") ? "rms" : "");

/**
 * A number as students write it: "0,7", "٠٫٧", "−3.6", "1.6k" and "0.7 V" are numbers;
 * "OL", "good" and an empty cell are not.
 */
export function parseNum(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[−–‒]/g, "-")
    .replace(/[\u200e\u200f\u2066-\u2069\s]/g, "")
    .replace(/[٫،]/g, ".");
  const m = /^([-+]?)(\d+(?:[.,]\d*)?|[.,]\d+)(e[-+]?\d+)?(k)?(?:[a-zµμΩ°%/-]*)$/i.exec(t);
  if (!m) return null;
  const v = Number(`${m[1]}${m[2].replace(",", ".")}${m[3] ?? ""}`) * (m[4] ? 1000 : 1);
  return Number.isFinite(v) ? v : null;
}

/** a number for a cell or a sentence: `sig` significant digits, no exponent, a plain minus */
export function num(x: number, sig = 3): string {
  if (!Number.isFinite(x)) return "—";
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a < 1e-6) return x.toExponential(1);
  const dec = Math.max(0, Math.min(9, sig - 1 - Math.floor(Math.log10(a) + 1e-12)));
  const s = x.toFixed(dec);
  return Number(s) === 0 ? "0" : s;
}
/** the same for reading: real minus sign */
export const show = (x: number, sig = 3) => num(x, sig).replace("-", "−");

/** a reading of an instrument that can be put into a cell */
export interface LiveReading {
  /** which instrument and quantity, as shown on its button */
  name: string;
  /** the same for the program, in every language: dmm, dmm2, dvm, m2, ch1.pp, ch1.max, ch1.min, ch1.avg, ch1.rms, ch1.f, phase */
  from: string;
  /** in base units (V, A, Ω, Hz); null = the display shows OL */
  value: number | null;
  dim: Dim;
  /** what the display shows */
  text: string;
  /** unit on the display */
  unit: string;
  volt?: "pp" | "rms" | "";
  /** Real Lab mode: how far this instrument may be off, in base units */
  err?: number;
}
/** the source to keep with a reading written into a column of this unit */
export const sourceOf = (r: LiveReading, unit: string): CellSource => (r.err ? `i${+(r.err / UNITS[unit].k).toPrecision(2)}` : "i");

/** the text a reading gives in a column of this unit, or null when it does not belong there */
export function toCell(r: LiveReading, unit: string): string | null {
  const u = UNITS[unit];
  if (!u || u.dim !== r.dim) return null;
  if (u.dim === "V" && (r.volt ?? "") !== voltKind(unit)) return null;
  if (r.value === null) return "OL";
  const shown = UNITS[r.unit];
  // keep the digits the display really shows, only move the decimal point
  const n = parseNum(r.text);
  if (n === null || !shown) return num(r.value / u.k, 4);
  const shift = Math.round(Math.log10(shown.k / u.k));
  const dec = (r.text.split(".")[1]?.length ?? 0) - shift;
  return ((n * shown.k) / u.k).toFixed(Math.max(0, Math.min(9, dec)));
}

/** sources in words */
export const SOURCE_NAMES: Record<Exclude<SourceKind, "">, L10n> = {
  i: { en: "read from an instrument", ar: "مقروءة من جهاز" },
  h: { en: "written by hand", ar: "مكتوبة باليد" },
  c: { en: "calculated from other cells", ar: "محسوبة من خلايا أخرى" },
  th: { en: "theoretical formula", ar: "من المعادلة النظرية" },
};
/** the mark beside a value of each source (never colour alone) */
export const SOURCE_MARK: Record<SourceKind, string> = { "": "", i: "", h: "✎", c: "ƒ", th: "T" };
