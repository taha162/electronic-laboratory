"use client";
import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";
import type { CustomPart, DmmId, LeadId, PartKind, Wire, WireColor } from "@/lab/types";
import type { LabMode } from "@/lab/realism";
import { MODULE_BY_ID, getModule } from "@/lab/modules";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { LED_COLOR, valueText } from "@/lab/stock";
import { readDesign, sameDesign, type DesignRecord } from "@/design/record";
import type { TaskRecord, Used } from "@/assign/record";
import { refusal, type Tried } from "@/assign/rules";
import { legsShorted, reversePins, rotatePins } from "@/lab/partGeometry";
import type { CellSource } from "@/lab/results";
import { EMPTY_WORK, NO_STUDENT, hasWork, isObj, readStudent, readTables, readWork, type Student, type Work } from "@/lab/work";
import {
  currentSave, DEFAULT_LEADS, DEFAULT_SCOPE, defaultKnobs, newId, PIN_COUNT, readFuses, readModes, readSave, readSnapshot, readSources, readTask, sanitizeSnapshot, snapshotOf,
  type CellModes, type CellSources, type DmmMode, type SavedExperiment, type ScopeSettings, type Snapshot,
} from "./saved";

export * from "./saved";
export type Lang = "ar" | "en";
export interface DevicePose {
  x: number;
  z: number;
  rot: number;
}

export type PanelId = "none" | "scope" | "dmm" | "experiment" | "saves" | "parts" | "help" | "hunt" | "micro" | "design" | "account" | "task" | "share";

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

/** phones and tablets start in the light renderer; desktops in the full one */
export function defaultQuality(): "high" | "low" {
  if (typeof window === "undefined") return "high";
  const coarse = !!window.matchMedia?.("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  return coarse || small ? "low" : "high";
}

export const DEFAULT_DEVICES: Record<"osc" | "dmm", DevicePose> = {
  osc: { x: -0.31, z: 0.27, rot: 0.32 },
  dmm: { x: 0.38, z: 0.3, rot: -0.22 },
};

/** the student's own bench while a challenge, the tour, a hand-in or a shared bench has the table */
export interface Stash {
  by: "hunt" | "tour" | "review" | "shared";
  /** what the shared bench is called */
  title?: string;
  snap: Snapshot;
  experimentId: string | null;
  step: number;
  design?: DesignRecord | null;
  task?: TaskRecord | null;
}

/** the bench of an experiment (or of free work) while another one is on the table */
export interface Parked {
  snap: Snapshot;
  design: DesignRecord | null;
  /** its undo history, for as long as the page is open */
  past?: HistoryEntry[];
  future?: HistoryEntry[];
}
/** whose bench is on the table: an experiment's, the one for free work, or an assignment's */
export const FREE = "free",
  TASK = "task";

/** the table is lent for something that is not to be changed freely; a shared bench is worked on like one's own */
export const lent = (s: Pick<BenchState, "stash">) => !!s.stash && s.stash.by !== "shared";
/**
 * On a shared bench undo takes back one's own changes only, which the wiring as it was cannot say:
 * the shared bench then answers for it (ui/share/store.ts).
 */
export const ownSteps: { undo: (() => void) | null; redo: (() => void) | null } = { undo: null, redo: null };

const HANDS_FREE = { pending: null, heldLead: null, selectedWire: null, placing: null };

export interface BenchState extends Snapshot {
  stash: Stash | null;
  /** an experiment's id, "free" or "task"; it stays while the list of experiments is open */
  owner: string;
  /** the benches that are not on the table, by owner */
  benches: Record<string, Parked>;
  /** the design that stands on the bench, if one was placed */
  design: DesignRecord | null;
  /** the assignment the bench is used for, with what was written for it */
  task: TaskRecord | null;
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
  /** on a shared bench: how many of one's own changes can be taken back and made again */
  mine: { undo: number; redo: number } | null;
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
  /** open an experiment with its own bench; null = none is open, the table stays as it is */
  setExperiment(id: string | null): void;
  /** the bench for free work, which belongs to no experiment */
  openFree(): void;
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
  /** put an assignment on the table with its prepared circuit; unsaved work is first kept under `backupName` */
  openTask(task: TaskRecord, backupName: string): void;
  /** write into the assignment on the bench */
  setTask(fn: (t: TaskRecord) => Partial<TaskRecord>): void;
  /** the bench is the student's own again; the assignment stays among the saved work under this name */
  closeTask(saveName: string): void;
  /** true = may be done now; otherwise the reason is said */
  may(what: Tried): boolean;
  /** note that an aid was used for the assignment on the bench */
  using(what: Used): void;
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
  /** put a set-up on the bench as one change; `since`: the bench it began from, when it took more than one move */
  applySnapshot(s: Partial<Snapshot>, since?: BenchState): void;
  setQuality(q: "high" | "low"): void;
  setShowHints(v: boolean): void;
  notify(text: string): void;
  resetBench(): void;
  /** put another bench on the table; the student's own is kept aside until `returnBench` */
  borrowBench(by: Stash["by"], snap: Snapshot): void;
  /** the student's own bench as it was left */
  returnBench(): void;
}

/** a table with nothing on it but the free breadboard */
const EMPTY_TABLE: Snapshot = { moduleId: "breadboard", wires: [], leads: { ...DEFAULT_LEADS }, knobs: defaultKnobs(), power: true, scope: DEFAULT_SCOPE, dmmMode: "dcv", dmm2Mode: "dca", customParts: [], damaged: [], fuses: [] };

export interface HistoryEntry {
  /** sockets belong to a board, so the board is part of what undo restores */
  moduleId: string;
  damaged?: string[];
  wires: Wire[];
  leads: Record<LeadId, string | null>;
  customParts: CustomPart[];
  design: DesignRecord | null;
  /** the dials, controls and scope, kept with a change that sets them as well ("Show me"); a cord changes the wiring only */
  set?: Pick<Snapshot, "knobs" | "scope" | "dmmMode" | "dmm2Mode" | "power" | "fuses">;
  /** whose bench it was, kept with a change that also puts another bench on the table (opening a save) */
  on?: { owner: string; experimentId: string | null; step: number };
}
const HISTORY_MAX = 120;
const entryOf = (s: HistoryEntry): HistoryEntry => ({ moduleId: s.moduleId, damaged: s.damaged, wires: s.wires, leads: s.leads, customParts: s.customParts, design: s.design });
const settingsOf = (s: Snapshot): HistoryEntry["set"] => ({ knobs: s.knobs, scope: s.scope, dmmMode: s.dmmMode, dmm2Mode: s.dmm2Mode, power: s.power, fuses: s.fuses });
function hist(s: HistoryEntry & { past: HistoryEntry[] }, set?: HistoryEntry["set"]) {
  const past = [...s.past, set ? { ...entryOf(s), set } : entryOf(s)];
  if (past.length > HISTORY_MAX) past.shift();
  return { past, future: [] as HistoryEntry[] };
}
const whose = (s: BenchState): HistoryEntry["on"] => ({ owner: s.owner, experimentId: s.experimentId, step: s.step });
/** where undo or redo leads, from the bench as it stands */
const backTo = (s: BenchState, e: HistoryEntry): HistoryEntry => ({ ...entryOf(s), ...(e.set ? { set: settingsOf(s) } : {}), ...(e.on ? { on: whose(s) } : {}) });
/** the bench as it was; undoing a cord does not un-burn a part, but going back to another board does bring that board's parts */
const restore = (s: BenchState, { set, on, ...e }: HistoryEntry) => ({
  ...e,
  ...set,
  ...(on && on.owner !== s.owner ? { ...on, benches: parked(s, on.owner) } : {}),
  damaged: e.moduleId === s.moduleId && !set ? s.damaged : e.damaged,
  // what was since written about the same design is not a change of the wiring
  design: sameDesign(s.design, e.design) ? s.design : e.design,
});

/** the benches beside the table when `next` takes it: the present one is put with them (an assignment keeps its own place) */
const parked = (s: BenchState, next: string): Record<string, Parked> => {
  const { [next]: _out, ...rest } = s.benches;
  return s.owner === TASK ? rest : { ...rest, [s.owner]: { snap: snapshotOf(s), design: s.design, past: s.past, future: s.future } };
};
/** `next`'s bench on the table as it was left; a new one has the experiment's board and nothing else on it */
const swap = (s: BenchState, next: string): Partial<BenchState> => {
  const b = s.benches[next];
  return {
    ...(b?.snap ?? { ...EMPTY_TABLE, knobs: defaultKnobs(), moduleId: EXPERIMENT_BY_ID[next]?.module ?? s.moduleId }),
    // the student's choice of Teaching or Real Lab mode stays
    labMode: s.labMode,
    design: b?.design ?? null,
    past: b?.past ?? [],
    future: b?.future ?? [],
    owner: next,
    benches: parked(s, next),
    ...HANDS_FREE,
  };
};
/** a borrowed table and an assignment's have no other bench behind them */
const ownTable = (s: BenchState) => !s.stash && !s.task;

/** what a save keeps, as text: two benches with the same content give the same text */
const content = (x: { experimentId: string | null; snapshot: Snapshot; results: unknown; resultSources?: unknown; work?: Work; design?: DesignRecord; task?: TaskRecord }) => {
  const { wires, customParts, ...rest } = x.snapshot;
  const { stage: _s, circuit: _c, step: _t, ...written } = x.work ?? EMPTY_WORK;
  return JSON.stringify([x.experimentId, wires.map((w) => [w.a, w.b, w.color, w.kind]), customParts.map((p) => [p.kind, p.value, p.model, p.gpins]), rest.moduleId, rest.leads, rest.knobs, rest.power, rest.scope, rest.dmmMode, rest.dmm2Mode, rest.damaged, rest.fuses, rest.labMode, x.results, written, x.design && [x.design.kind, x.design.form, x.design.built], ...(x.task ? [[x.task.id, x.task.n, x.task.answers, Object.entries(x.task.readings).map(([k, r]) => [k, r.text])]] : [])]);
};
/** the save that holds exactly what is on the bench now, if there is one */
export const savedAs = (s: BenchState): SavedExperiment | undefined => {
  const now = content(currentSave(s));
  return s.saves.find((x) => content(x) === now);
};
const hasTask = (t: TaskRecord | null) => !!t && (Object.keys(t.readings).length > 0 || Object.values(t.answers).some((v) => v.trim()));
export const canUndo = (s: BenchState) => (s.mine ? s.mine.undo : s.past.length) > 0;
export const canRedo = (s: BenchState) => (s.mine ? s.mine.redo : s.future.length) > 0;
/** something would be lost if other work were opened over this */
export const worthKeeping = (s: BenchState) => {
  const c = currentSave(s);
  return s.wires.length + s.customParts.length > 0 || Object.values(s.leads).some(Boolean) || hasTask(s.task) || hasWork(c.work) || Object.values(c.results).some((t) => t.some((r) => r?.some((v) => v?.trim())));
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

const known = (id: unknown): id is string => typeof id === "string" && (id === FREE || !!EXPERIMENT_BY_ID[id]);
/** the benches read from storage; before v9 there was one, which belonged to the open experiment */
function readBenches(p: Partial<BenchState>, stash: Stash | null): Pick<BenchState, "owner" | "benches"> {
  const at = stash ?? p;
  const owner = at.task ? TASK : known(p.owner) ? p.owner : known(at.experimentId) ? at.experimentId : FREE;
  const benches = Object.entries(isObj(p.benches) ? p.benches : {}).flatMap(([k, b]) => {
    const snap = known(k) && k !== owner && isObj(b) ? readSnapshot(b.snap) : null;
    return snap ? [[k, { snap, design: readDesign(b.design) }] as const] : [];
  });
  return { owner, benches: Object.fromEntries(benches) };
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
      owner: FREE,
      benches: {},
      design: null,
      task: null,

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
      mine: null,
      sound: true,

      undo: () =>
        ownSteps.undo ? ownSteps.undo() : set((s) => {
          const prev = s.past[s.past.length - 1];
          if (!prev) return {};
          return {
            ...restore(s, prev),
            past: s.past.slice(0, -1),
            future: [...s.future, backTo(s, prev)],
            pending: null,
            heldLead: null,
            selectedWire: null,
          };
        }),
      redo: () =>
        ownSteps.redo ? ownSteps.redo() : set((s) => {
          const nxt = s.future[s.future.length - 1];
          if (!nxt) return {};
          return {
            ...restore(s, nxt),
            future: s.future.slice(0, -1),
            past: [...s.past, backTo(s, nxt)],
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
      setLabMode: (labMode) => void (labMode !== get().labMode && get().may({ k: "mode" }) && set({ labMode })),
      setLang: (lang) => set({ lang }),
      setPanel: (panel) => set({ panel: get().panel === panel ? "none" : panel }),
      setWireColor: (wireColor) => set({ wireColor }),
      setKnob: (id, v) => void (get().may({ k: "knob", id }) && set((s) => ({ knobs: { ...s.knobs, [id]: v } }))),
      setPower: (power) => set({ power }),
      setModule: (id) =>
        void ((id === get().moduleId || get().may({ k: "board" })) && set((s) => (lent(s) ? {} : {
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
        }))),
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
      // an experiment opens where it was left, with its cords
      setExperiment: (experimentId) => set((s) => ({ ...(experimentId && experimentId !== s.owner && ownTable(s) ? swap(s, experimentId) : {}), experimentId, step: experimentId ? Math.min(s.work[experimentId]?.step ?? 0, (EXPERIMENT_BY_ID[experimentId]?.steps.length ?? 1) - 1) : 0 })),
      openFree: () => set((s) => (ownTable(s) ? { ...(s.owner !== FREE ? swap(s, FREE) : {}), experimentId: null, step: 0 } : {})),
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
        if (!s.may({ k: "value", kind: p.kind, value: p.value })) return;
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
          if (p && !get().may({ k: "value", kind: p.kind, value: "value" in to ? to.value : undefined, was: p })) return {};
          if (!p || ("value" in to ? p.value === to.value : p.model === to.model)) return {};
          const text = "value" in to ? valueText(p.kind, to.value) : p.kind === "LED" ? undefined : to.model;
          const next: CustomPart = { ...p, ...to, text, ...("model" in to && p.kind === "LED" ? { color: LED_COLOR[to.model] } : {}), ...(p.label === p.text ? { label: text } : {}) };
          // it is another part: a burnt one is gone
          return { ...hist(s), customParts: s.customParts.map((q) => (q.id === id ? next : q)), damaged: (s.damaged ?? []).filter((x) => x !== `u.${id}`) };
        }),
      placeDesign: (snap, design, backupName) => {
        const now = get();
        if (now.stash || !now.may({ k: "design" }) || !now.may({ k: "board" })) return;
        if (worthKeeping(now) && !savedAs(now)) now.saveExperiment(backupName, true);
        now.using("design");
        // the student's choice of Teaching or Real Lab mode stays
        set((s) => {
          // it is free work: the bench of an open experiment is put aside with all its cords
          const moves = s.owner !== FREE && !s.task;
          const past = moves ? [...s.past.slice(-HISTORY_MAX + 1), { ...entryOf(s), set: settingsOf(s), on: whose(s) }] : hist(s).past;
          return { ...snap, past, future: [], ...(moves ? { owner: FREE, benches: parked(s, FREE) } : {}), labMode: s.labMode, design, experimentId: null, step: 0, ...HANDS_FREE };
        });
      },
      setDesign: (fn) => set((s) => (s.design ? { design: fn(s.design) } : {})),
      openTask: (task, backupName) => {
        const now = get();
        if (now.stash) return;
        if (worthKeeping(now) && !savedAs(now)) now.saveExperiment(backupName, true);
        set((s) => {
          const x = task.spec;
          return { ...EMPTY_TABLE, ...(x.start ?? {}), labMode: x.mode === "any" ? s.labMode : x.mode, damaged: [], fuses: [], hidden: undefined, task, owner: TASK, benches: parked(s, TASK), design: null, experimentId: x.experiment, step: x.experiment ? (s.work[x.experiment]?.step ?? 0) : 0, past: [], future: [], ...HANDS_FREE };
        });
      },
      setTask: (fn) => set((s) => (s.task ? { task: { ...s.task, ...fn(s.task) } } : {})),
      closeTask: (saveName) => {
        const now = get();
        if (now.stash || !now.task) return;
        if (!savedAs(now)) now.saveExperiment(saveName);
        set((s) => ({ ...EMPTY_TABLE, ...swap({ ...s, moduleId: EMPTY_TABLE.moduleId }, FREE), task: null, experimentId: null, step: 0 }));
      },
      may: (what) => {
        const s = get();
        const no = refusal(s, what);
        // a knob that is dragged asks many times
        if (no && !(s.toast?.text === no[s.lang] && Date.now() - s.toast.t < 2500)) s.notify(no[s.lang]);
        return !no;
      },
      using: (what) => set((s) => (s.task && !s.task.used.includes(what) ? { task: { ...s.task, used: [...s.task.used, what] } } : {})),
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
        const owner = sv.task ? TASK : (e ?? FREE);
        const beside = owner !== now.owner ? now.benches[owner] : undefined;
        if (backupName && (e ?? FREE) !== (now.experimentId ?? FREE) && ((e && (Object.keys(now.results[e] ?? {}).length || hasWork(now.work[e]))) || (beside && worthKeeping({ ...now, ...beside.snap, experimentId: e, task: null })))) {
          // the same experiment was left open earlier, with a bench of its own
          const was = { ...snapshotOf(now), design: now.design, task: now.task, experimentId: now.experimentId, step: now.step };
          set({ ...(beside ? { ...beside.snap, design: beside.design, task: null } : {}), experimentId: e, step: (e && now.work[e]?.step) || 0 });
          if (!savedAs(get())) get().saveExperiment(backupName, true);
          set(was);
        }
        set((s) => ({
          ...hist(s, settingsOf(s)),
          // the save comes with its experiment: the bench of another one keeps its cords
          ...(owner !== s.owner ? { past: [...s.past.slice(-HISTORY_MAX + 1), { ...entryOf(s), set: settingsOf(s), on: whose(s) }], owner, benches: parked(s, owner) } : {}),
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
          task: sv.task ?? null,
          // undo does not lead from one assignment into another, or out of one
          ...((sv.task ?? null)?.id !== s.task?.id ? { past: [], future: [] } : {}),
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
      applySnapshot: (snap, since) => set((s) => ({ ...hist(since ?? s, settingsOf(since ?? s)), design: null, ...snap, pending: null, heldLead: null })),
      setQuality: (quality) => set({ quality }),
      setShowHints: (showHints) => set({ showHints }),
      notify: (text) => set({ toast: { text, t: Date.now() } }),
      borrowBench: (by, snap) =>
        set((s) => ({
          stash: s.stash ? { ...s.stash, by } : { by, snap: snapshotOf(s), experimentId: s.experimentId, step: s.step, design: s.design, task: s.task },
          design: null,
          task: null,
          hidden: undefined,
          ...snap,
          experimentId: null,
          step: 0,
          past: [],
          future: [],
          ...HANDS_FREE,
        })),
      returnBench: () => set((s) => (s.stash ? { hidden: undefined, ...s.stash.snap, experimentId: s.stash.experimentId, step: s.stash.step, design: s.stash.design ?? null, task: s.stash.task ?? null, stash: null, past: [], future: [], ...HANDS_FREE } : {})),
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
      // v8: so is the assignment (older states have none)
      // v9: every experiment has a bench of its own (merge() says whose the present one is), and four stages (readWork)
      version: 9,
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
        owner: s.owner,
        benches: Object.fromEntries(Object.entries(s.benches).map(([k, b]) => [k, { snap: b.snap, design: b.design }])),
        design: s.design,
        task: s.task,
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
        const stash: Stash | null = own && p.stash ? { ...p.stash, snap: own, design: readDesign(p.stash.design), task: readTask(p.stash.task) } : null;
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
          task: readTask(p.task),
          ...readBenches(p, stash),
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

