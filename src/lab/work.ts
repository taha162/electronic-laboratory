/**
 * A student's work on one experiment beside the result tables: where they are, what they predicted,
 * how the circuit was wired when a reading was taken, recorded waveforms, and their own words.
 * Everything here is plain data; `readWork` accepts it from files and storage without trusting it.
 */
import type { Snapshot } from "@/store/saved";
import type { LabMode } from "./realism";

export const STAGES = ["prepare", "do", "analyze", "report"] as const;
export type Stage = (typeof STAGES)[number];
/** work kept before there were four stages names one of seven */
const WAS: Record<string, Stage> = { goal: "prepare", predict: "prepare", build: "do", measure: "do", explain: "analyze" };

export interface Prediction {
  v: string;
  at: number;
  /** written after the theory or a measurement of this circuit was already seen */
  late?: boolean;
}

/** the circuit exactly as it stood when an instrument was read or a waveform recorded */
export interface Setup {
  snap: Snapshot;
  step: number;
  at: number;
}

export interface Wave {
  at: number;
  mode: LabMode;
  /** seconds from the first point to the next, and the time of the first point relative to the trigger */
  dt: number;
  t0: number;
  /** volts; null = the channel was off or not connected */
  ch: [number[] | null, number[] | null];
  tdiv: number;
  vdiv: [number, number];
  coupling: [string, string];
  /** what the scope measured over its whole record: [max, min, mean, frequency] */
  meas: [WaveMeas | null, WaveMeas | null];
}
export type WaveMeas = [max: number, min: number, mean: number, freq: number];

export interface Work {
  stage: Stage;
  circuit: string | null;
  step: number;
  predictions: Record<string, Prediction>;
  /** circuits whose prediction page was closed: theory may be shown from then on */
  closed: Record<string, "kept" | "skipped">;
  answers: Record<string, string>;
  discussion: string;
  conclusion: string;
  setups: Record<string, Setup>;
  /** by step index */
  waves: Record<string, Wave>;
  finishedAt: number | null;
}

/** optional details for the report's title page; printed only when written here */
export interface Student {
  name: string;
  group: string;
  partners: string;
  date: string;
}
export const NO_STUDENT: Student = { name: "", group: "", partners: "", date: "" };

export const EMPTY_WORK: Work = {
  stage: "prepare",
  circuit: null,
  step: 0,
  predictions: {},
  closed: {},
  answers: {},
  discussion: "",
  conclusion: "",
  setups: {},
  waves: {},
  finishedAt: null,
};
Object.freeze(EMPTY_WORK);

export const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const text = (x: unknown, max = 20_000) => (typeof x === "string" ? x.slice(0, max) : "");
const time = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const entries = <T>(x: unknown, read: (v: unknown) => T | null): Record<string, T> =>
  isObj(x) ? Object.fromEntries(Object.entries(x).slice(0, 500).flatMap(([k, v]) => ((r) => (r === null ? [] : [[k, r]]))(read(v)))) : {};

/** a table of cells from outside: rows of strings, whatever was in the file */
export function readCells(x: unknown): string[][] | null {
  if (!Array.isArray(x)) return null;
  return x.slice(0, 200).map((row) => (Array.isArray(row) ? Array.from(row.slice(0, 50), (c) => (typeof c === "string" ? c.slice(0, 500) : typeof c === "number" && Number.isFinite(c) ? String(c) : "")) : []));
}
export const readTables = (x: unknown): Record<string, string[][]> => entries(x, readCells);

function readWave(x: unknown): Wave | null {
  if (!isObj(x) || !Array.isArray(x.ch) || x.ch.length !== 2 || !(time(x.dt) > 0)) return null;
  const ch = x.ch.map((c) => (Array.isArray(c) && c.length > 1 && c.length <= 2000 && c.every((v) => typeof v === "number" && Number.isFinite(v)) ? (c as number[]) : null)) as Wave["ch"];
  if (!ch[0] && !ch[1]) return null;
  const pair = (p: unknown, d: number): [number, number] => (Array.isArray(p) && p.length === 2 && p.every((v) => time(v) > 0) ? (p as [number, number]) : [d, d]);
  const cp = Array.isArray(x.coupling) && x.coupling.length === 2 ? x.coupling.map((c) => text(c, 4)) : ["", ""];
  return { at: time(x.at), mode: x.mode === "real" ? "real" : "teach", dt: x.dt as number, t0: time(x.t0), ch, tdiv: time(x.tdiv) || 1e-3, vdiv: pair(x.vdiv, 1), coupling: cp as [string, string], meas: [0, 1].map((i) => ((m) => (Array.isArray(m) && m.length === 4 && m.every((v) => typeof v === "number" && Number.isFinite(v)) ? (m as WaveMeas) : null))(Array.isArray(x.meas) ? x.meas[i] : null)) as Wave["meas"] };
}

export function readWork(x: unknown, readSnap: (s: unknown) => Snapshot | null): Work {
  if (!isObj(x)) return EMPTY_WORK;
  return {
    stage: STAGES.includes(x.stage as Stage) ? (x.stage as Stage) : (typeof x.stage === "string" && WAS[x.stage]) || "prepare",
    circuit: typeof x.circuit === "string" ? x.circuit : null,
    step: Number.isInteger(x.step) && (x.step as number) >= 0 ? (x.step as number) : 0,
    predictions: entries(x.predictions, (p) => (isObj(p) && typeof p.v === "string" && p.v ? { v: text(p.v, 200), at: time(p.at), ...(p.late === true ? { late: true } : {}) } : null)),
    closed: entries(x.closed, (c) => (c === "kept" || c === "skipped" ? c : null)),
    answers: entries(x.answers, (a) => (typeof a === "string" ? text(a) : null)),
    discussion: text(x.discussion),
    conclusion: text(x.conclusion),
    setups: entries(x.setups, (s) => {
      const snap = isObj(s) ? readSnap(s.snap) : null;
      return snap ? { snap, step: time((s as { step?: unknown }).step), at: time((s as { at?: unknown }).at) } : null;
    }),
    waves: entries(x.waves, readWave),
    finishedAt: time(x.finishedAt) || null,
  };
}
export function readStudent(x: unknown): Student {
  const o = isObj(x) ? x : {};
  return { name: text(o.name, 120), group: text(o.group, 120), partners: text(o.partners, 300), date: text(o.date, 40) };
}

/** anything the student put in (being on a page is not work) */
export const hasWork = (w: Work | undefined) =>
  !!w && (Object.keys(w.predictions).length > 0 || Object.values(w.answers).some((a) => a.trim()) || !!w.discussion.trim() || !!w.conclusion.trim() || Object.keys(w.waves).length > 0);

/** a uniform, rounded record of one screen, small enough to keep with the work */
export function sampleWave(t: ArrayLike<number>, v: [ArrayLike<number> | null, ArrayLike<number> | null], n = 281): Pick<Wave, "dt" | "t0" | "ch"> | null {
  const N = t.length;
  if (N < 2 || !(t[N - 1] > t[0])) return null;
  const dt = (t[N - 1] - t[0]) / (n - 1);
  const take = (d: ArrayLike<number> | null) => {
    if (!d) return null;
    const out: number[] = [];
    for (let k = 0, j = 0; k < n; k++) {
      const at = Math.min(t[0] + k * dt, t[N - 1]);
      while (j < N - 2 && t[j + 1] < at) j++;
      const f = Math.min(1, Math.max(0, (at - t[j]) / (t[j + 1] - t[j] || 1)));
      const y = d[j] + f * (d[j + 1] - d[j]);
      if (!Number.isFinite(y)) return null;
      out.push(+y.toPrecision(4));
    }
    return out;
  };
  const ch: Wave["ch"] = [take(v[0]), take(v[1])];
  return ch[0] || ch[1] ? { dt: +dt.toPrecision(8), t0: +t[0].toPrecision(6), ch } : null;
}
