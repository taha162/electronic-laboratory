/**
 * A bench as plain data: what a save, an exported file, the account and a submission hold, and how
 * it is read back without trusting it. No interface and no browser here: the server reads
 * submissions with the same code.
 */
import type { CustomPart, DmmId, HiddenFault, LeadId, PartKind, Wire, WireColor } from "@/lab/types";
import type { LabMode } from "@/lab/realism";
import { modelFits } from "@/sim/models";
import { TRAINER_KNOBS } from "@/lab/trainer";
import { MODULE_BY_ID, MODULE_KNOB_DEFAULTS } from "@/lab/modules";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { readDesign, type DesignRecord } from "@/design/record";
import { readTaskRecord, type TaskRecord } from "@/assign/record";
import { readSpec } from "@/assign/spec";
import { readSource, type CellSource } from "@/lab/results";
import { EMPTY_WORK, isObj, readTables, readWork, type Work } from "@/lab/work";

export type DmmMode = "off" | "dcv" | "acv" | "ohm" | "diode" | "dca" | "aca";
export type Coupling = "AC" | "DC" | "GND";

export interface ChannelSettings {
  on: boolean;
  vdiv: number;
  coupling: Coupling;
  /** vertical position, divisions */
  pos: number;
  probe: 1 | 10;
}

export interface ScopeSettings {
  ch: [ChannelSettings, ChannelSettings];
  tdiv: number;
  /** horizontal offset (divisions) */
  hpos: number;
  trig: { src: 0 | 1; level: number; edge: "rise" | "fall"; mode: "auto" | "normal" | "single" };
  run: boolean;
  cursors: "off" | "t" | "v";
  cur: { t1: number; t2: number; v1: number; v2: number };
}

export interface Snapshot {
  moduleId: string;
  wires: Wire[];
  leads: Record<LeadId, string | null>;
  knobs: Record<string, number>;
  power: boolean;
  scope: ScopeSettings;
  dmmMode: DmmMode;
  /** second multimeter (experiments that read two quantities at once) */
  dmm2Mode?: DmmMode;
  customParts: CustomPart[];
  /** burnt-out components (global element ids), behave as open circuits until replaced */
  damaged?: string[];
  /** multimeters whose 400 mA fuse has blown: their mA socket is open until it is replaced */
  fuses?: DmmId[];
  /** Teaching or Real Lab (absent in saves from before phase 3: Teaching) */
  labMode?: LabMode;
  /** faults put in by a Fault Hunt; never part of saved work */
  hidden?: HiddenFault[];
}

/** per result table, the mode each filled cell was taken in: "t", "r", or empty when unknown */
export type CellModes = Record<string, string[][]>;

/** per result table, where each filled cell came from (see CellSource) */
export type CellSources = Record<string, CellSource[][]>;

/**
 * format of saved work and exported files: 1 = up to phase 3, 2 = with cell sources and the
 * experiment's work, 3 = with the design the circuit was made from,
 * 4 = with the assignment it is made for
 */
export const SAVE_VERSION = 5;

export interface SavedExperiment {
  /** absent in saves of format 1 */
  v?: number;
  id: string;
  name: string;
  date: number;
  experimentId: string | null;
  /** step that was open (saves from before phase 1 have none) */
  step?: number;
  snapshot: Snapshot;
  results: Record<string, string[][]>;
  resultModes?: CellModes;
  resultSources?: CellSources;
  work?: Work;
  /** the design on the bench; absent in saves of formats 1 and 2 */
  design?: DesignRecord;
  /** the assignment on the bench; absent before format 4 */
  task?: TaskRecord;
  /** made by the app before other work was opened over it */
  auto?: boolean;
}

/** volts per division; 50 mV/div is the FNIRSI-1013D's most sensitive setting */
export const SEQ_VDIV = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
/** the same steps as seen through a probe: 10X covers ten times the voltage */
export const vdivSteps = (probe: 1 | 10) => SEQ_VDIV.map((v) => v * probe);
export const SEQ_TDIV = [
  1e-6, 2e-6, 5e-6, 10e-6, 20e-6, 50e-6, 100e-6, 200e-6, 500e-6, 1e-3, 2e-3, 5e-3, 10e-3, 20e-3, 50e-3, 100e-3,
];

export const DEFAULT_SCOPE: ScopeSettings = {
  ch: [
    { on: true, vdiv: 5, coupling: "AC", pos: 0, probe: 1 },
    { on: true, vdiv: 5, coupling: "DC", pos: 0, probe: 1 },
  ],
  tdiv: 500e-6,
  hpos: 0,
  trig: { src: 0, level: 0, edge: "rise", mode: "auto" },
  run: true,
  cursors: "off",
  cur: { t1: -2, t2: 2, v1: 1, v2: -1 },
};

export function defaultKnobs(): Record<string, number> {
  const k: Record<string, number> = {};
  for (const kn of TRAINER_KNOBS) k[kn.id] = kn.def;
  Object.assign(k, MODULE_KNOB_DEFAULTS);
  return k;
}

export const DEFAULT_LEADS: Record<LeadId, string | null> = {
  "osc.ch1": null,
  "osc.ch1g": null,
  "osc.ch2": null,
  "osc.ch2g": null,
  "dmm.v": null,
  "dmm.com": null,
  "dmm2.v": null,
  "dmm2.com": null,
};

let uid = 0;
/** the last part keeps two people at one shared bench apart */
export const newId = (p: string) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const PIN_COUNT: Record<PartKind, number> = {
  R: 2, C: 2, CP: 2, L: 2, D: 2, Z: 2, LED: 2, NPN: 3, PNP: 3, NJF: 3, NMOS: 3, POT: 3, RV: 2, OA: 5, EXT: 2, SW: 2,
};

/**
 * Drop wiring that points at sockets a board no longer has (the boards were redrawn
 * from photos of the real KL modules, so saved benches from before can hold stale ids).
 */
export function sanitizeSnapshot<T extends Partial<Snapshot>>(snap: T): T | null {
  const mod = snap.moduleId ? MODULE_BY_ID[snap.moduleId] : undefined;
  if (snap.moduleId && !mod) return null;
  const ok = (id: string | null | undefined) => !id || !id.startsWith("m:") || !!mod?.jacks.some((j) => !j.hidden && `m:${j.id}` === id);
  const out = { ...snap };
  if (snap.wires) out.wires = snap.wires.filter((w) => ok(w.a) && ok(w.b));
  if (snap.leads) out.leads = Object.fromEntries(Object.entries(snap.leads).map(([k, v]) => [k, ok(v) ? v : null])) as Snapshot["leads"];
  if (snap.customParts) out.customParts = snap.customParts.filter((p) => p.gpins.every(ok));
  return out;
}

export const readFuses = (x: unknown): DmmId[] => (Array.isArray(x) ? x.filter((f): f is DmmId => f === "dmm" || f === "dmm2") : []);
export const readModes = (x: unknown): CellModes => readTables(x);

export const readSources = (x: unknown): CellSources => Object.fromEntries(Object.entries(readTables(x)).map(([k, t]) => [k, t.map((r) => r.map(readSource))]));

const CORD_COLORS: WireColor[] = ["red", "black", "blue", "yellow", "green", "white", "greenyellow"];
/** every cord and part goes by a name of its own: a missing or repeated one is replaced */
function ownIds<T extends { id: string }>(xs: T[]): T[] {
  const seen = new Set<string>();
  return xs.map((x) => {
    const id = typeof x.id === "string" && x.id && !seen.has(x.id) ? x.id : newId("i");
    seen.add(id);
    return id === x.id ? x : { ...x, id };
  });
}

/** a bench read from outside: null unless it is usable */
export function readSnapshot(x: unknown): Snapshot | null {
  if (!isObj(x)) return null;
  const s = x as unknown as Snapshot;
  const pins = (p: unknown) => isObj(p) && typeof p.kind === "string" && p.kind in PIN_COUNT && Array.isArray(p.gpins) && p.gpins.length === PIN_COUNT[p.kind as PartKind] && p.gpins.every((g) => typeof g === "string");
  // a model the simulator does not know, or a value that is no component's, would stop it later
  const known = (p: CustomPart) => modelFits(p.kind, p.model) && (p.value === undefined || (Number.isFinite(p.value) && p.value > 0 && p.value <= 1e12));
  if (typeof s.moduleId !== "string" || !MODULE_BY_ID[s.moduleId]) return null;
  if (!Array.isArray(s.wires) || !s.wires.every((w) => isObj(w) && typeof w.a === "string" && typeof w.b === "string")) return null;
  if (!isObj(s.leads) || !isObj(s.knobs) || !Object.values(s.knobs).every((v) => Number.isFinite(v))) return null;
  if (s.customParts !== undefined && !(Array.isArray(s.customParts) && s.customParts.every(pins) && s.customParts.every(known))) return null;
  if (s.scope !== undefined && !(isObj(s.scope) && Array.isArray(s.scope.ch) && s.scope.ch.length === 2 && isObj(s.scope.trig) && s.scope.tdiv > 0)) return null;
  return sanitizeSnapshot({ ...s, wires: ownIds(s.wires).map((w) => ({ ...w, color: CORD_COLORS.includes(w.color) ? w.color : "black", kind: w.kind === "clip" ? "clip" : "wire" })), hidden: undefined, customParts: ownIds(s.customParts ?? []), scope: s.scope ?? DEFAULT_SCOPE, power: s.power !== false, dmmMode: s.dmmMode ?? "dcv", damaged: Array.isArray(s.damaged) ? s.damaged : [], fuses: readFuses(s.fuses), labMode: s.labMode === "real" ? "real" : "teach" });
}

/** a saved experiment read from outside (an imported file, browser storage): null unless it is usable */
export const readTask = (x: unknown) => readTaskRecord(x, readSpec, readSnapshot);
export function readSave(x: unknown, keepId = false): SavedExperiment | null {
  if (!isObj(x)) return null;
  const snap = readSnapshot(x.snapshot);
  if (!snap) return null;
  const experimentId = typeof x.experimentId === "string" && EXPERIMENT_BY_ID[x.experimentId] ? x.experimentId : null;
  const task = readTask(x.task);
  return {
    id: keepId && typeof x.id === "string" ? x.id : newId("s"),
    name: typeof x.name === "string" ? x.name.slice(0, 200) : "",
    date: Number.isFinite(x.date) ? (x.date as number) : Date.now(),
    experimentId,
    step: Number.isInteger(x.step) && (x.step as number) >= 0 ? (x.step as number) : 0,
    snapshot: snap,
    results: readTables(x.results),
    resultModes: readModes(x.resultModes),
    // a save of format 1 has neither: its values are of unknown origin and there is no written work
    resultSources: readSources(x.resultSources),
    work: readWork(x.work, readSnapshot),
    ...(readDesign(x.design) ? { design: readDesign(x.design)! } : {}),
    ...(task ? { task } : {}),
    ...(x.auto === true ? { auto: true } : {}),
    v: SAVE_VERSION,
  };
}

export type FileCheck = { ok: true; saves: SavedExperiment[]; skipped: number } | { ok: false; why: "json" | "newer" | "empty" };
/** an exported file, checked before anything on the bench or in the list is touched */
export function readSaveFile(content: string): FileCheck {
  let j: unknown;
  try {
    j = JSON.parse(content);
  } catch {
    return { ok: false, why: "json" };
  }
  if (!isObj(j) || !Array.isArray(j.saves)) return { ok: false, why: "json" };
  const version = /^mosul-elab\/(\d+)$/.exec(String(j.format ?? "mosul-elab/1"));
  if (version && +version[1] > SAVE_VERSION) return { ok: false, why: "newer" };
  const saves = j.saves.map((x) => readSave(x)).filter((x): x is SavedExperiment => !!x);
  return saves.length ? { ok: true, saves, skipped: j.saves.length - saves.length } : { ok: false, why: "empty" };
}
export const saveFileText = (saves: SavedExperiment[]) => JSON.stringify({ format: `mosul-elab/${SAVE_VERSION}`, saves }, null, 1);

/** what the bench holds for all experiments at once; a save takes the part of the open one */
export interface Kept {
  experimentId: string | null;
  step: number;
  results: Record<string, Record<string, string[][]>>;
  resultModes: Record<string, CellModes>;
  resultSources: Record<string, CellSources>;
  work: Record<string, Work>;
  design: DesignRecord | null;
  task?: TaskRecord | null;
}
export function currentSave(s: Kept & Snapshot): Omit<SavedExperiment, "id" | "name" | "date"> {
  const e = s.experimentId;
  return {
    v: SAVE_VERSION,
    experimentId: e,
    step: s.step,
    snapshot: snapshotOf(s),
    results: e ? s.results[e] ?? {} : {},
    resultModes: e ? s.resultModes[e] ?? {} : {},
    resultSources: e ? s.resultSources[e] ?? {} : {},
    work: e ? s.work[e] ?? EMPTY_WORK : EMPTY_WORK,
    ...(s.design ? { design: s.design } : {}),
    ...(s.task ? { task: s.task } : {}),
  };
}
export function snapshotOf(s: Snapshot): Snapshot {
  return {
    moduleId: s.moduleId,
    wires: s.wires,
    leads: s.leads,
    knobs: s.knobs,
    power: s.power,
    scope: s.scope,
    dmmMode: s.dmmMode,
    dmm2Mode: s.dmm2Mode ?? "dca",
    customParts: s.customParts,
    damaged: s.damaged ?? [],
    fuses: s.fuses ?? [],
    labMode: s.labMode ?? "teach",
    ...(s.hidden?.length ? { hidden: s.hidden } : {}),
  };
}
