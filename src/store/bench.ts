"use client";
import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";
import type { CustomPart, DmmId, HiddenFault, LeadId, PartKind, Wire, WireColor } from "@/lab/types";
import type { LabMode } from "@/lab/realism";
import { modelFits } from "@/sim/models";
import { TRAINER_KNOBS } from "@/lab/trainer";
import { MODULE_BY_ID, MODULE_KNOB_DEFAULTS, getModule } from "@/lab/modules";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { LED_COLOR, valueText } from "@/lab/stock";
import { readDesign, sameDesign, type DesignRecord } from "@/design/record";
import { legsShorted, reversePins, rotatePins } from "@/lab/partGeometry";
import { readSource, type CellSource } from "@/lab/results";
import { EMPTY_WORK, NO_STUDENT, hasWork, isObj, readStudent, readTables, readWork, type Student, type Work } from "@/lab/work";

export type Lang = "ar" | "en";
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

export interface DevicePose {
  x: number;
  z: number;
  rot: number;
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
 * experiment's work, 3 = with the design the circuit was made from
 */
export const SAVE_VERSION = 3;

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
  /** made by the app before other work was opened over it */
  auto?: boolean;
}

export type PanelId = "none" | "scope" | "dmm" | "experiment" | "saves" | "parts" | "help" | "hunt" | "micro" | "design" | "account";

export interface Placing {
  kind: PartKind;
  value?: number;
  model?: string;
  color?: string;
  text?: string;
  pins: string[];
  /** which stored leg each click places, in click order (turned with rotatePlacing) */
  order?: number[];
  /** the part being moved, put back as it was if the move is cancelled */
  moving?: CustomPart;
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

/** phones and tablets start in the light renderer; desktops in the full one */
export function defaultQuality(): "high" | "low" {
  if (typeof window === "undefined") return "high";
  const coarse = !!window.matchMedia?.("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  return coarse || small ? "low" : "high";
}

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

export const DEFAULT_DEVICES: Record<"osc" | "dmm", DevicePose> = {
  osc: { x: -0.31, z: 0.27, rot: 0.32 },
  dmm: { x: 0.38, z: 0.3, rot: -0.22 },
};

let uid = 0;
export const newId = (p: string) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;

/** the student's own bench while a challenge or the tour has the table */
export interface Stash {
  by: "hunt" | "tour";
  snap: Snapshot;
  experimentId: string | null;
  step: number;
  design?: DesignRecord | null;
}

const HANDS_FREE = { pending: null, heldLead: null, selectedWire: null, placing: null };

export interface BenchState extends Snapshot {
  stash: Stash | null;
  /** the design that stands on the bench, if one was placed */
  design: DesignRecord | null;
  lang: Lang;
  wireColor: WireColor;
  pending: string | null; // jack where a new wire starts
  heldLead: LeadId | null;
  selectedWire: string | null;
  devices: Record<"osc" | "dmm", DevicePose>;
  experimentId: string | null;
  step: number;
  results: Record<string, Record<string, string[][]>>;
  /** the mode each result was recorded in, cell by cell */
  resultModes: Record<string, CellModes>;
  /** where each result came from, cell by cell */
  resultSources: Record<string, CellSources>;
  /** predictions, waveforms, answers and place in each experiment */
  work: Record<string, Work>;
  student: Student;
  saves: SavedExperiment[];
  panel: PanelId;
  placing: Placing | null;
  quality: "high" | "low";
  showHints: boolean;
  toast: { text: string; t: number } | null;
  /** undo / redo history of the wiring (not persisted) */
  past: HistoryEntry[];
  future: HistoryEntry[];
  sound: boolean;

  undo(): void;
  redo(): void;
  damage(id: string): void;
  repairAll(): void;
  /** put a new part in place of a burnt one */
  repair(id: string): void;
  blowFuse(which: DmmId): void;
  replaceFuse(which: DmmId): void;
  setLabMode(m: LabMode): void;
  setSound(on: boolean): void;
  setLang(l: Lang): void;
  setPanel(p: PanelId): void;
  setWireColor(c: WireColor): void;
  setKnob(id: string, v: number): void;
  setPower(on: boolean): void;
  setModule(id: string): void;
  clickJack(jack: string): void;
  cancel(): void;
  addWire(a: string, b: string, color?: WireColor, kind?: "wire" | "clip", by?: "app"): void;
  removeWire(id: string): void;
  /** paint an existing wire another colour */
  recolorWire(id: string, color: WireColor): void;
  selectWire(id: string | null): void;
  clearWires(): void;
  pickLead(l: LeadId): void;
  attachLead(l: LeadId, jack: string | null): void;
  setScope(fn: (s: ScopeSettings) => ScopeSettings): void;
  setDmmMode(m: DmmMode, which?: DmmId): void;
  moveDevice(d: "osc" | "dmm", p: Partial<DevicePose>): void;
  setExperiment(id: string | null): void;
  setStep(n: number): void;
  setCell(exp: string, table: string, r: number, c: number, v: string, source?: CellSource): void;
  /** change the work of an experiment */
  setWork(exp: string, fn: (w: Work) => Partial<Work>): void;
  /** empty the tables and the written work of an experiment, keeping a copy among the saves */
  clearWork(exp: string, backupName: string): void;
  setStudent(p: Partial<Student>): void;
  startPlacing(p: Omit<Placing, "pins">): void;
  removeCustomPart(id: string): void;
  /** while placing: start with the next leg instead (turns the part round before it goes in) */
  rotatePlacing(): void;
  /** a quarter turn of a placed part about its first leg */
  rotatePart(id: string): boolean;
  /** swap a placed part's legs end for end */
  reversePart(id: string): void;
  /** put another value or type in the place of a part */
  setPartValue(id: string, to: { value: number } | { model: string }): void;
  /** put a designed circuit on the table; unsaved work is first kept under `backupName` */
  placeDesign(snap: Snapshot, design: DesignRecord, backupName: string): void;
  /** change what is recorded about the design on the bench */
  setDesign(fn: (d: DesignRecord) => DesignRecord | null): void;
  /** take a placed part off the board and place it again leg by leg */
  movePart(id: string): void;
  /** false when the browser refused to keep it */
  saveExperiment(name: string, auto?: boolean): boolean;
  /** false when the save cannot be used; work that would be lost is first kept under `backupName` */
  loadSave(id: string, backupName?: string): boolean;
  /** add saves from an exported file, leaving out entries that are not saved work; returns how many were added */
  importSaves(list: unknown): number;
  /** a save fetched from the account, under the id it had there unless another save has it; returns its id */
  takeSave(x: unknown): string | null;
  deleteSave(id: string): void;
  applySnapshot(s: Partial<Snapshot>): void;
  setQuality(q: "high" | "low"): void;
  setShowHints(v: boolean): void;
  notify(text: string): void;
  resetBench(): void;
  /** put another bench on the table; the student's own is kept aside until `returnBench` */
  borrowBench(by: Stash["by"], snap: Snapshot): void;
  /** the student's own bench as it was left */
  returnBench(): void;
}

export interface HistoryEntry {
  /** sockets belong to a board, so the board is part of what undo restores */
  moduleId: string;
  damaged?: string[];
  wires: Wire[];
  leads: Record<LeadId, string | null>;
  customParts: CustomPart[];
  design: DesignRecord | null;
}
const HISTORY_MAX = 120;
const entryOf = (s: HistoryEntry): HistoryEntry => ({ moduleId: s.moduleId, damaged: s.damaged, wires: s.wires, leads: s.leads, customParts: s.customParts, design: s.design });
function hist(s: HistoryEntry & { past: HistoryEntry[] }) {
  const past = [...s.past, entryOf(s)];
  if (past.length > HISTORY_MAX) past.shift();
  return { past, future: [] as HistoryEntry[] };
}
/** the bench as it was; undoing a cord does not un-burn a part, but going back to another board does bring that board's parts */
const restore = (s: HistoryEntry, e: HistoryEntry) => ({
  ...e,
  damaged: e.moduleId === s.moduleId ? s.damaged : e.damaged,
  // what was since written about the same design is not a change of the wiring
  design: sameDesign(s.design, e.design) ? s.design : e.design,
});

const PIN_COUNT: Record<PartKind, number> = {
  R: 2, C: 2, CP: 2, L: 2, D: 2, Z: 2, LED: 2, NPN: 3, PNP: 3, NJF: 3, NMOS: 3, POT: 3, RV: 2, OA: 5, EXT: 2, SW: 2,
};

/**
 * Drop wiring that points at sockets a board no longer has (the boards were redrawn
 * from photos of the real KL modules, so saved benches from before can hold stale ids).
 */
function sanitizeSnapshot<T extends Partial<Snapshot>>(snap: T): T | null {
  const mod = snap.moduleId ? MODULE_BY_ID[snap.moduleId] : undefined;
  if (snap.moduleId && !mod) return null;
  const ok = (id: string | null | undefined) => !id || !id.startsWith("m:") || !!mod?.jacks.some((j) => !j.hidden && `m:${j.id}` === id);
  const out = { ...snap };
  if (snap.wires) out.wires = snap.wires.filter((w) => ok(w.a) && ok(w.b));
  if (snap.leads) out.leads = Object.fromEntries(Object.entries(snap.leads).map(([k, v]) => [k, ok(v) ? v : null])) as Snapshot["leads"];
  if (snap.customParts) out.customParts = snap.customParts.filter((p) => p.gpins.every(ok));
  return out;
}

const readFuses = (x: unknown): DmmId[] => (Array.isArray(x) ? x.filter((f): f is DmmId => f === "dmm" || f === "dmm2") : []);
const readModes = (x: unknown): CellModes => readTables(x);

const readSources = (x: unknown): CellSources => Object.fromEntries(Object.entries(readTables(x)).map(([k, t]) => [k, t.map((r) => r.map(readSource))]));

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
function readSnapshot(x: unknown): Snapshot | null {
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
export function readSave(x: unknown, keepId = false): SavedExperiment | null {
  if (!isObj(x)) return null;
  const snap = readSnapshot(x.snapshot);
  if (!snap) return null;
  const experimentId = typeof x.experimentId === "string" && EXPERIMENT_BY_ID[x.experimentId] ? x.experimentId : null;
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

/** what a save keeps, as text: two benches with the same content give the same text */
const content = (x: { experimentId: string | null; snapshot: Snapshot; results: unknown; resultSources?: unknown; work?: Work; design?: DesignRecord }) => {
  const { wires, customParts, ...rest } = x.snapshot;
  const { stage: _s, circuit: _c, step: _t, ...written } = x.work ?? EMPTY_WORK;
  return JSON.stringify([x.experimentId, wires.map((w) => [w.a, w.b, w.color, w.kind]), customParts.map((p) => [p.kind, p.value, p.model, p.gpins]), rest.moduleId, rest.leads, rest.knobs, rest.power, rest.scope, rest.dmmMode, rest.dmm2Mode, rest.damaged, rest.fuses, rest.labMode, x.results, written, x.design && [x.design.kind, x.design.form, x.design.built]]);
};
export function currentSave(s: Pick<BenchState, "experimentId" | "step" | "results" | "resultModes" | "resultSources" | "work" | "design"> & Snapshot): Omit<SavedExperiment, "id" | "name" | "date"> {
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
  };
}
/** the save that holds exactly what is on the bench now, if there is one */
export const savedAs = (s: BenchState): SavedExperiment | undefined => {
  const now = content(currentSave(s));
  return s.saves.find((x) => content(x) === now);
};
/** something would be lost if other work were opened over this */
export const worthKeeping = (s: BenchState) => {
  const c = currentSave(s);
  return s.wires.length + s.customParts.length > 0 || Object.values(s.leads).some(Boolean) || hasWork(c.work) || Object.values(c.results).some((t) => t.some((r) => r?.some((v) => v?.trim())));
};
/** automatic copies kept at most */
const AUTO_MAX = 4;

/**
 * localStorage that cannot break the lab: when it is full or blocked (private window) the bench
 * keeps working and the student is told once that it will not be kept.
 */
let warned = false;
/** the last write reached the browser's storage */
let stored = true;
let waiting: { name: string; value: StorageValue<unknown> } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
/** write what is waiting now; false when the browser refused it */
export function flushStorage(): boolean {
  clearTimeout(timer);
  timer = undefined;
  if (!waiting) return stored;
  const { name, value } = waiting;
  waiting = null;
  try {
    localStorage.setItem(name, JSON.stringify(value));
    warned = false;
    return (stored = true);
  } catch {
    if (!warned) {
      warned = true;
      queueMicrotask(() => {
        const s = useBench.getState();
        s.notify(s.lang === "ar" ? "تعذر الحفظ في هذا المتصفح (الذاكرة ممتلئة أو محجوبة). صدّر عملك كملف قبل إغلاق الصفحة." : "This browser cannot save (storage full or blocked). Export your work to a file before closing the page.");
      });
    }
    return (stored = false);
  }
}
/** a turning knob changes the store many times a second: its writes are gathered, and none is left behind when the page is hidden */
// the shape is checked by merge(), not here
const benchStorage: PersistStorage<any> = {
  getItem: (k) => {
    try {
      const s = localStorage.getItem(k);
      return s ? (JSON.parse(s) as StorageValue<unknown>) : null;
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    waiting = { name, value };
    if (typeof window === "undefined") flushStorage();
    else timer ??= setTimeout(flushStorage, 250);
  },
  removeItem: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {}
  },
};
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushStorage);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flushStorage());
}

export const useBench = create<BenchState>()(
  persist(
    (set, get) => ({
      moduleId: "kl23001",
      wires: [],
      leads: { ...DEFAULT_LEADS },
      knobs: defaultKnobs(),
      power: true,
      scope: DEFAULT_SCOPE,
      dmmMode: "dcv",
      dmm2Mode: "dca",
      customParts: [],
      damaged: [],
      fuses: [],
      labMode: "teach",
      stash: null,
      design: null,

      lang: "ar",
      wireColor: "red",
      pending: null,
      heldLead: null,
      selectedWire: null,
      devices: DEFAULT_DEVICES,
      experimentId: null,
      step: 0,
      results: {},
      resultModes: {},
      resultSources: {},
      work: {},
      student: NO_STUDENT,
      saves: [],
      panel: "none",
      placing: null,
      quality: defaultQuality(),
      showHints: true,
      toast: null,
      past: [],
      future: [],
      sound: true,

      undo: () =>
        set((s) => {
          const prev = s.past[s.past.length - 1];
          if (!prev) return {};
          return {
            ...restore(s, prev),
            past: s.past.slice(0, -1),
            future: [...s.future, entryOf(s)],
            pending: null,
            heldLead: null,
            selectedWire: null,
          };
        }),
      redo: () =>
        set((s) => {
          const nxt = s.future[s.future.length - 1];
          if (!nxt) return {};
          return {
            ...restore(s, nxt),
            future: s.future.slice(0, -1),
            past: [...s.past, entryOf(s)],
            pending: null,
            heldLead: null,
            selectedWire: null,
          };
        }),
      setSound: (sound) => set({ sound }),
      damage: (id) => set((s) => ((s.damaged ?? []).includes(id) ? {} : { damaged: [...(s.damaged ?? []), id] })),
      repairAll: () => set({ damaged: [] }),
      repair: (id) => set((s) => ({ damaged: (s.damaged ?? []).filter((x) => x !== id) })),
      blowFuse: (which) => set((s) => ((s.fuses ?? []).includes(which) ? {} : { fuses: [...(s.fuses ?? []), which] })),
      replaceFuse: (which) => set((s) => ({ fuses: (s.fuses ?? []).filter((x) => x !== which) })),
      setLabMode: (labMode) => set({ labMode }),
      setLang: (lang) => set({ lang }),
      setPanel: (panel) => set({ panel: get().panel === panel ? "none" : panel }),
      setWireColor: (wireColor) => set({ wireColor }),
      setKnob: (id, v) => set((s) => ({ knobs: { ...s.knobs, [id]: v } })),
      setPower: (power) => set({ power }),
      setModule: (id) =>
        set((s) => (s.stash ? {} : {
          ...(s.moduleId !== id ? hist(s) : {}),
          moduleId: id,
          wires: s.wires.filter((w) => !w.a.startsWith("m:") && !w.b.startsWith("m:")),
          leads: Object.fromEntries(
            Object.entries(s.leads).map(([k, v]) => [k, v && v.startsWith("m:") ? null : v]),
          ) as Record<LeadId, string | null>,
          customParts: [],
          design: null,
          damaged: [],
          pending: null,
        })),
      clickJack: (jack) => {
        const s = get();
        if (s.placing) {
          if (s.placing.pins.includes(jack)) return;
          const pins = [...s.placing.pins, jack];
          const n = PIN_COUNT[s.placing.kind];
          if (pins.length >= n) {
            const p = s.placing;
            // click k placed leg order[k]; store the legs in their own order
            const order = p.order ?? pins.map((_, k) => k);
            const legs: string[] = new Array(n);
            pins.forEach((j, k) => (legs[order[k]] = j));
            const part: CustomPart = {
              id: p.moving?.id ?? newId("U"),
              kind: p.kind,
              value: p.value,
              model: p.model,
              color: p.color,
              text: p.text,
              pins: legs,
              gpins: legs,
              label: p.moving?.label ?? p.text,
            };
            // a moved part is done once it is back; a new one keeps the tool ready for the next
            const shorted = legsShorted(getModule(s.moduleId), legs);
            set({
              // undo after a move puts the part back where it was before the move
              ...hist(p.moving ? { ...s, customParts: [...s.customParts, p.moving] } : s),
              customParts: [...s.customParts, part],
              placing: p.moving ? null : { ...p, pins: [] },
              ...(shorted ? { toast: { text: s.lang === "ar" ? "طرفان من هذه القطعة في نفس الشريط، لذا هما موصولان ببعضهما." : "Two legs of this part sit in the same strip, so they are joined together.", t: Date.now() } } : {}),
            });
          } else set({ placing: { ...s.placing, pins } });
          return;
        }
        if (s.heldLead) {
          s.attachLead(s.heldLead, jack);
          return;
        }
        if (s.pending === null) {
          set({ pending: jack, selectedWire: null });
          return;
        }
        if (s.pending === jack) {
          set({ pending: null });
          return;
        }
        // neighbouring sockets on a module get a short-circuit clip, like on the real KL boards
        let kind: "wire" | "clip" = "wire";
        if (s.pending.startsWith("m:") && jack.startsWith("m:") && s.moduleId !== "breadboard") {
          const m = getModule(s.moduleId);
          const a = m.jacks.find((j) => `m:${j.id}` === s.pending);
          const b = m.jacks.find((j) => `m:${j.id}` === jack);
          if (a && b && Math.hypot(a.x - b.x, a.y - b.y) <= 34 && (a.x === b.x || a.y === b.y)) kind = "clip";
        }
        s.addWire(s.pending, jack, kind === "clip" ? (s.wireColor === "black" ? "black" : "red") : undefined, kind);
        set({ pending: null });
      },
      cancel: () => {
        const s = get();
        if (s.placing && s.placing.pins.length) set({ placing: { ...s.placing, pins: [] } });
        else {
          // a part that was being moved goes back where it was
          const back = s.placing?.moving ? [...s.customParts, s.placing.moving] : s.customParts;
          set({ pending: null, heldLead: null, selectedWire: null, placing: null, customParts: back });
        }
      },
      addWire: (a, b, color, kind, by) =>
        set((s) => {
          if (s.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) return {};
          return {
            ...hist(s),
            wires: [...s.wires, { id: newId("w"), a, b, color: color ?? s.wireColor, kind: kind ?? "wire", ...(by ? { by } : {}) }],
          };
        }),
      removeWire: (id) => set((s) => ({ ...hist(s), wires: s.wires.filter((w) => w.id !== id), selectedWire: null })),
      recolorWire: (id, color) =>
        set((s) => (s.wires.some((w) => w.id === id && w.color !== color) ? { ...hist(s), wires: s.wires.map((w) => (w.id === id ? { ...w, color } : w)), wireColor: color } : {})),
      selectWire: (id) => set({ selectedWire: id, pending: null }),
      clearWires: () => set((s) => ({ ...hist(s), wires: [], leads: { ...DEFAULT_LEADS }, pending: null, heldLead: null })),
      pickLead: (l) =>
        set((s) => ({
          ...(s.leads[l] ? hist(s) : {}),
          heldLead: s.heldLead === l ? null : l,
          pending: null,
          leads: { ...s.leads, [l]: null },
        })),
      attachLead: (l, jack) =>
        set((s) => ({ ...(s.leads[l] !== jack && jack ? hist(s) : {}), leads: { ...s.leads, [l]: jack }, heldLead: null })),
      setScope: (fn) => set((s) => ({ scope: fn(s.scope) })),
      setDmmMode: (m, which = "dmm") => set(which === "dmm2" ? { dmm2Mode: m } : { dmmMode: m }),
      moveDevice: (d, p) => set((s) => ({ devices: { ...s.devices, [d]: { ...s.devices[d], ...p } } })),
      // an experiment opens where it was left
      setExperiment: (experimentId) => set((s) => ({ experimentId, step: experimentId ? Math.min(s.work[experimentId]?.step ?? 0, (EXPERIMENT_BY_ID[experimentId]?.steps.length ?? 1) - 1) : 0 })),
      setStep: (step) => set((s) => ({ step, ...(s.experimentId ? { work: { ...s.work, [s.experimentId]: { ...(s.work[s.experimentId] ?? EMPTY_WORK), step } } } : {}) })),
      setWork: (exp, fn) =>
        set((s) => {
          const w = s.work[exp] ?? EMPTY_WORK;
          return { work: { ...s.work, [exp]: { ...w, ...fn(w) } } };
        }),
      clearWork: (exp, backupName) => {
        if (get().experimentId === exp && worthKeeping(get()) && !savedAs(get())) get().saveExperiment(backupName, true);
        const drop = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== exp));
        set((s) => ({ results: drop(s.results), resultModes: drop(s.resultModes), resultSources: drop(s.resultSources), work: drop(s.work), step: s.experimentId === exp ? 0 : s.step }));
      },
      setStudent: (p) => set((s) => ({ student: { ...s.student, ...p } })),
      setCell: (exp, table, r, c, v, source = "h") =>
        set((s) => {
          const e = { ...(s.results[exp] ?? {}) };
          const t = (e[table] ?? []).map((row) => row.slice());
          while (t.length <= r) t.push([]);
          // what was written keeps the mode it was written in, whatever mode comes later
          const old = s.resultModes[exp]?.[table] ?? [];
          const m = Array.from({ length: Math.max(old.length, r + 1) }, (_, i) => [...(old[i] ?? [])]);
          if ((t[r][c] ?? "") !== v) m[r][c] = v.trim() ? (s.labMode === "real" ? "r" : "t") : "";
          const oldSrc = s.resultSources[exp]?.[table] ?? [];
          const src = Array.from({ length: Math.max(oldSrc.length, r + 1) }, (_, i) => [...(oldSrc[i] ?? [])]);
          if ((t[r][c] ?? "") !== v || source !== "h") src[r][c] = v.trim() ? source : "";
          t[r][c] = v;
          // no holes: a skipped cell is an empty one, here and in the saved file
          for (const row of [t[r], m[r], src[r]] as string[][]) for (let k = 0; k < row.length; k++) row[k] ??= "";
          e[table] = t;
          return {
            results: { ...s.results, [exp]: e },
            resultModes: { ...s.resultModes, [exp]: { ...(s.resultModes[exp] ?? {}), [table]: m } },
            resultSources: { ...s.resultSources, [exp]: { ...(s.resultSources[exp] ?? {}), [table]: src } },
          };
        }),
      startPlacing: (p) => {
        const s = get();
        // switching tools while a part is being moved puts that part back first
        const back = s.placing?.moving ? [...s.customParts, s.placing.moving] : s.customParts;
        set({ customParts: back, placing: { ...p, pins: [], order: [...Array(PIN_COUNT[p.kind]).keys()] }, pending: null, heldLead: null });
      },
      rotatePlacing: () =>
        set((s) => {
          if (!s.placing) return {};
          const order = s.placing.order ?? [...Array(PIN_COUNT[s.placing.kind]).keys()];
          return { placing: { ...s.placing, pins: [], order: [...order.slice(1), order[0]] } };
        }),
      rotatePart: (id) => {
        const s = get();
        const p = s.customParts.find((q) => q.id === id);
        if (!p) return false;
        const pins = rotatePins(getModule(s.moduleId), p.gpins);
        if (!pins) return false;
        const shorted = legsShorted(getModule(s.moduleId), pins);
        set({ ...hist(s), customParts: s.customParts.map((q) => (q.id === id ? { ...q, pins, gpins: pins } : q)), ...(shorted ? { toast: { text: s.lang === "ar" ? "طرفان من هذه القطعة في نفس الشريط، لذا هما موصولان ببعضهما." : "Two legs of this part sit in the same strip, so they are joined together.", t: Date.now() } } : {}) });
        return true;
      },
      reversePart: (id) =>
        set((s) => ({
          ...hist(s),
          customParts: s.customParts.map((q) => (q.id === id ? { ...q, pins: reversePins(q.gpins), gpins: reversePins(q.gpins) } : q)),
        })),
      setPartValue: (id, to) =>
        set((s) => {
          const p = s.customParts.find((q) => q.id === id);
          if (!p || ("value" in to ? p.value === to.value : p.model === to.model)) return {};
          const text = "value" in to ? valueText(p.kind, to.value) : p.kind === "LED" ? undefined : to.model;
          const next: CustomPart = { ...p, ...to, text, ...("model" in to && p.kind === "LED" ? { color: LED_COLOR[to.model] } : {}), ...(p.label === p.text ? { label: text } : {}) };
          // it is another part: a burnt one is gone
          return { ...hist(s), customParts: s.customParts.map((q) => (q.id === id ? next : q)), damaged: (s.damaged ?? []).filter((x) => x !== `u.${id}`) };
        }),
      placeDesign: (snap, design, backupName) => {
        const now = get();
        if (now.stash) return;
        if (worthKeeping(now) && !savedAs(now)) now.saveExperiment(backupName, true);
        // the student's choice of Teaching or Real Lab mode stays
        set((s) => ({ ...hist(s), ...snap, labMode: s.labMode, design, experimentId: null, step: 0, ...HANDS_FREE }));
      },
      setDesign: (fn) => set((s) => (s.design ? { design: fn(s.design) } : {})),
      movePart: (id) =>
        set((s) => {
          const p = s.customParts.find((q) => q.id === id);
          if (!p) return {};
          return {
            customParts: s.customParts.filter((q) => q.id !== id),
            placing: { kind: p.kind, value: p.value, model: p.model, color: p.color, text: p.text, pins: [], order: [...Array(PIN_COUNT[p.kind]).keys()], moving: p },
            pending: null,
            heldLead: null,
          };
        }),
      removeCustomPart: (id) => set((s) => ({ ...hist(s), customParts: s.customParts.filter((p) => p.id !== id) })),
      saveExperiment: (name, auto = false) => {
        // what is on the table is not the student's work
        if (get().stash) return false;
        set((s) => {
          let copies = auto ? 1 : 0;
          const older = s.saves.filter((x) => !x.auto || ++copies <= AUTO_MAX);
          return { saves: [{ ...currentSave(s), id: newId("s"), name, date: Date.now(), ...(auto ? { auto: true } : {}) }, ...older] };
        });
        return flushStorage();
      },
      loadSave: (id, backupName) => {
        if (get().stash) return false;
        const sv = get().saves.find((x) => x.id === id);
        const snap = sv && sanitizeSnapshot(sv.snapshot);
        if (!sv || !snap) return false;
        // the save replaces the tables and the written work of its experiment too, so those are what must not be lost
        const now = get();
        if (backupName && worthKeeping(now) && !savedAs(now)) now.saveExperiment(backupName, true);
        const e = sv.experimentId;
        if (backupName && e && e !== now.experimentId && (Object.keys(now.results[e] ?? {}).length || hasWork(now.work[e]))) {
          // the same experiment's work was left open earlier, under another bench
          set({ experimentId: e, step: now.work[e]?.step ?? 0 });
          if (!savedAs(get())) get().saveExperiment(backupName, true);
        }
        set((s) => ({
          ...hist(s),
          ...snap,
          // settings a save from an older version does not have yet
          knobs: { ...defaultKnobs(), ...snap.knobs },
          leads: { ...DEFAULT_LEADS, ...snap.leads },
          dmm2Mode: snap.dmm2Mode ?? "dca",
          damaged: snap.damaged ?? [],
          fuses: snap.fuses ?? [],
          labMode: snap.labMode ?? "teach",
          experimentId: e,
          step: sv.step ?? 0,
          placing: null,
          selectedWire: null,
          results: e ? { ...s.results, [e]: sv.results } : s.results,
          resultModes: e ? { ...s.resultModes, [e]: sv.resultModes ?? {} } : s.resultModes,
          resultSources: e ? { ...s.resultSources, [e]: sv.resultSources ?? {} } : s.resultSources,
          work: e ? { ...s.work, [e]: sv.work ?? { ...EMPTY_WORK, step: sv.step ?? 0 } } : s.work,
          design: sv.design ?? null,
          pending: null,
          heldLead: null,
        }));
        return true;
      },
      importSaves: (list) => {
        const good = (Array.isArray(list) ? list : []).map((x) => readSave(x)).filter((x): x is SavedExperiment => !!x);
        if (good.length) set((s) => ({ saves: [...good, ...s.saves] }));
        return good.length;
      },
      takeSave: (x) => {
        const y = readSave(x, true);
        if (!y) return null;
        const old = get().saves.find((q) => q.id === y.id);
        if (old && content(old) === content(y)) return old.id;
        if (old) y.id = newId("s");
        set((s) => ({ saves: [y, ...s.saves] }));
        return y.id;
      },
      deleteSave: (id) => set((s) => ({ saves: s.saves.filter((x) => x.id !== id) })),
      applySnapshot: (snap) => set((s) => ({ ...hist(s), design: null, ...snap, pending: null, heldLead: null })),
      setQuality: (quality) => set({ quality }),
      setShowHints: (showHints) => set({ showHints }),
      notify: (text) => set({ toast: { text, t: Date.now() } }),
      borrowBench: (by, snap) =>
        set((s) => ({
          stash: s.stash ? { ...s.stash, by } : { by, snap: snapshotOf(s), experimentId: s.experimentId, step: s.step, design: s.design },
          design: null,
          hidden: undefined,
          ...snap,
          experimentId: null,
          step: 0,
          past: [],
          future: [],
          ...HANDS_FREE,
        })),
      returnBench: () => set((s) => (s.stash ? { hidden: undefined, ...s.stash.snap, experimentId: s.stash.experimentId, step: s.stash.step, design: s.stash.design ?? null, stash: null, past: [], future: [], ...HANDS_FREE } : {})),
      resetBench: () =>
        set((s) => ({
          ...hist(s),
          wires: [],
          leads: { ...DEFAULT_LEADS },
          knobs: defaultKnobs(),
          scope: DEFAULT_SCOPE,
          dmmMode: "dcv",
          dmm2Mode: "dca",
          customParts: [],
          design: null,
          damaged: [],
          fuses: [],
          devices: DEFAULT_DEVICES,
          pending: null,
          heldLead: null,
          placing: null,
          selectedWire: null,
          power: true,
        })),
    }),
    {
      name: "mosul-elab-bench-v2",
      storage: benchStorage,
      // v3: the KL-21001 panel was re-laid out from the photographs (sockets, generator ranges).
      // Keep the student's saved work, results and settings; start the bench wiring fresh.
      // v4: the render quality is chosen per device again (phones start in the light renderer)
      // v6: the origin of each result and the work of each experiment are kept (merge() fills them for older states:
      // unknown origin, no written work), and the open step moves into that work
      // v7: the design on the bench is kept (older states have none)
      version: 7,
      migrate: (persisted, version) => {
        let p = { ...((persisted ?? {}) as Record<string, unknown>) };
        if (version < 3) {
          const keep: Record<string, unknown> = {};
          for (const k of ["saves", "results", "lang", "showHints", "sound", "experimentId", "step"]) if (p[k] !== undefined) keep[k] = p[k];
          p = keep;
        }
        if (version < 4) delete p.quality;
        if (version < 5) {
          // boards rebuilt from the real KL modules: new socket ids, the KL-25001 is gone
          const cur = sanitizeSnapshot(p as Partial<Snapshot>);
          p = { ...p, ...(cur ?? { moduleId: "kl23001", wires: [], customParts: [], leads: { ...DEFAULT_LEADS } }), damaged: [] };
          if (typeof p.experimentId === "string" && !EXPERIMENT_BY_ID[p.experimentId]) {
            p.experimentId = null;
            p.step = 0;
          }
          if (Array.isArray(p.saves))
            p.saves = (p.saves as SavedExperiment[])
              .map((sv) => {
                const snap = sanitizeSnapshot(sv.snapshot);
                return snap ? { ...sv, snapshot: snap } : null;
              })
              .filter(Boolean);
        }
        if (version < 6) {
          const e = typeof p.experimentId === "string" ? p.experimentId : null;
          p.resultSources = {};
          p.work = e ? { [e]: { ...EMPTY_WORK, step: Number.isInteger(p.step) ? p.step : 0 } } : {};
        }
        // merge() below fills everything else from the defaults
        return p as never;
      },
      partialize: (s) => ({
        moduleId: s.moduleId,
        wires: s.wires,
        leads: s.leads,
        knobs: s.knobs,
        power: s.power,
        scope: s.scope,
        dmmMode: s.dmmMode,
        dmm2Mode: s.dmm2Mode,
        customParts: s.customParts,
        damaged: s.damaged,
        fuses: s.fuses,
        labMode: s.labMode,
        hidden: s.hidden,
        stash: s.stash,
        design: s.design,
        lang: s.lang,
        devices: s.devices,
        experimentId: s.experimentId,
        step: s.step,
        results: s.results,
        resultModes: s.resultModes,
        resultSources: s.resultSources,
        work: s.work,
        student: s.student,
        saves: s.saves,
        quality: s.quality,
        showHints: s.showHints,
        sound: s.sound,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<BenchState>;
        const own = isObj(p.stash) ? readSnapshot(p.stash.snap) : null;
        const stash: Stash | null = own && p.stash ? { ...p.stash, snap: own, design: readDesign(p.stash.design) } : null;
        return {
          ...current,
          ...p,
          // a damaged entry must not stop the saves panel from opening
          saves: (Array.isArray(p.saves) ? p.saves : []).map((x) => readSave(x, true)).filter((x): x is SavedExperiment => !!x),
          knobs: { ...defaultKnobs(), ...(p.knobs ?? {}) },
          leads: { ...DEFAULT_LEADS, ...(p.leads ?? {}) },
          fuses: readFuses(p.fuses),
          labMode: p.labMode === "real" ? "real" : "teach",
          stash,
          design: readDesign(p.design),
          // only a borrowed bench can have hidden faults
          hidden: stash && Array.isArray(p.hidden) ? p.hidden : undefined,
          results: isObj(p.results) ? Object.fromEntries(Object.entries(p.results).map(([k, t]) => [k, readTables(t)])) : {},
          resultModes: isObj(p.resultModes) ? Object.fromEntries(Object.entries(p.resultModes).map(([k, t]) => [k, readModes(t)])) : {},
          resultSources: isObj(p.resultSources) ? Object.fromEntries(Object.entries(p.resultSources).map(([k, t]) => [k, readSources(t)])) : {},
          work: isObj(p.work) ? Object.fromEntries(Object.entries(p.work).filter(([k]) => EXPERIMENT_BY_ID[k]).map(([k, w]) => [k, readWork(w, readSnapshot)])) : {},
          student: readStudent(p.student),
        };
      },
    },
  ),
);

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
