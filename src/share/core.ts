/**
 * The shared bench as plain data: a bench is a set of keys with values, a change is a few keys with
 * their new values, and the server's order of changes is the truth. No network and no interface here.
 *
 *   conf   what the server has confirmed, up to change number `seq`
 *   queue  one's own changes the server has not answered yet, in order
 *   view   conf with the queue on top: what the page shows
 *
 * A change carries the number of the last change its author had seen (`base`). The server refuses it
 * whole when somebody else changed one of its keys since then; changes to different keys merge.
 */
import { MODULE_BY_ID } from "@/lab/modules";
import type { CustomPart, DmmId, LeadId, PartKind, Wire, WireColor } from "@/lab/types";
import { modelFits } from "@/sim/models";
import { DEFAULT_LEADS, DEFAULT_SCOPE, defaultKnobs, PIN_COUNT, SEQ_TDIV, vdivSteps, type DmmMode, type ScopeSettings, type Snapshot } from "@/store/saved";

export type Entries = Map<string, unknown>;
/** null = the thing is gone */
export type Pair = [key: string, value: unknown];
export type OpKind = "start" | "edit" | "undo";
export interface Op {
  id: string;
  client: string;
  base: number;
  kind: OpKind;
  set: Pair[];
}
/** a change as the server lists it */
export interface Done {
  seq: number;
  id: string;
  by: string | null;
  client: string;
  kind: OpKind;
  set: Pair[];
}
export interface Cell {
  v: unknown;
  seq: number;
  by: string | null;
  client: string;
}
export interface Replica {
  seq: number;
  conf: Map<string, Cell>;
  queue: Op[];
}

// ───────────── a bench as keys

export const wireKey = (a: string, b: string) => `wire/${[a, b].sort().join("--")}`;
const scopeFlat = (s: ScopeSettings): Pair[] => [
  ...s.ch.flatMap((c, i): Pair[] => [
    [`scope/ch${i}.on`, c.on],
    [`scope/ch${i}.vdiv`, c.vdiv],
    [`scope/ch${i}.coupling`, c.coupling],
    [`scope/ch${i}.pos`, c.pos],
    [`scope/ch${i}.probe`, c.probe],
  ]),
  ["scope/tdiv", s.tdiv],
  ["scope/hpos", s.hpos],
  ["scope/trig.src", s.trig.src],
  ["scope/trig.level", s.trig.level],
  ["scope/trig.edge", s.trig.edge],
  ["scope/trig.mode", s.trig.mode],
  ["scope/run", s.run],
  ["scope/cursors", s.cursors],
  ["scope/cur.t1", s.cur.t1],
  ["scope/cur.t2", s.cur.t2],
  ["scope/cur.v1", s.cur.v1],
  ["scope/cur.v2", s.cur.v2],
];

const partValue = (p: CustomPart) => ({ kind: p.kind, gpins: p.gpins, ...(p.value !== undefined ? { value: p.value } : {}), ...(p.model ? { model: p.model } : {}), ...(p.color ? { color: p.color } : {}), ...(p.text ? { text: p.text } : {}), ...(p.label ? { label: p.label } : {}) });

/** `moving`: a part that is in somebody's hand is still theirs to put back, so it stays on the shared bench until it is placed */
export function entriesOf(s: Snapshot, moving?: CustomPart): Entries {
  const e: Entries = new Map<string, unknown>([
    ["module", s.moduleId],
    ["power", s.power],
    ["mode", s.labMode ?? "teach"],
    ["dmm", s.dmmMode],
    ["dmm2", s.dmm2Mode ?? "dca"],
  ]);
  for (const w of s.wires) e.set(wireKey(w.a, w.b), { a: w.a, b: w.b, color: w.color, kind: w.kind, ...(w.by ? { by: w.by } : {}) });
  for (const p of moving ? [...s.customParts, moving] : s.customParts) e.set(`part/${p.id}`, partValue(p));
  for (const [l, j] of Object.entries(s.leads)) if (j) e.set(`lead/${l}`, j);
  for (const [k, v] of Object.entries(s.knobs)) e.set(`knob/${k}`, v);
  for (const [k, v] of scopeFlat(s.scope)) e.set(k, v);
  for (const d of s.damaged ?? []) e.set(`damaged/${d}`, true);
  for (const f of s.fuses ?? []) e.set(`fuse/${f}`, true);
  return e;
}

/** the same value, whatever the order of its fields (the database keeps its own) */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return (a ?? null) === (b ?? null);
  const [x, y] = [a, b] as Record<string, unknown>[];
  const ks = new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of ks) if (!same(x[k], y[k])) return false;
  return true;
}

/** what turns one bench into the other */
export function diff(from: Entries, to: Entries): Pair[] {
  const out: Pair[] = [];
  for (const k of from.keys()) if (!to.has(k)) out.push([k, null]);
  for (const [k, v] of to) if (!same(from.get(k), v)) out.push([k, v]);
  return out;
}

// ───────────── reading what others sent

const oneOf = (...xs: unknown[]) => (v: unknown) => xs.includes(v);
const within = (m: number) => (v: unknown) => typeof v === "number" && Math.abs(v) <= m;
const bool = (v: unknown) => typeof v === "boolean";
const SCOPE: Record<string, (v: unknown) => boolean> = {
  on: bool,
  vdiv: oneOf(...vdivSteps(1), ...vdivSteps(10)),
  coupling: oneOf("AC", "DC", "GND"),
  pos: within(50),
  probe: oneOf(1, 10),
  tdiv: oneOf(...SEQ_TDIV),
  hpos: within(1e4),
  "trig.src": oneOf(0, 1),
  "trig.level": within(1e5),
  "trig.edge": oneOf("rise", "fall"),
  "trig.mode": oneOf("auto", "normal", "single"),
  run: bool,
  cursors: oneOf("off", "t", "v"),
  "cur.t1": within(1e4),
  "cur.t2": within(1e4),
  "cur.v1": within(1e4),
  "cur.v2": within(1e4),
};
const MODES = oneOf("off", "dcv", "acv", "ohm", "diode", "dca", "aca");
const COLORS = oneOf("red", "black", "blue", "yellow", "green", "white", "greenyellow");
const short = (v: unknown) => v === undefined || (typeof v === "string" && v.length <= 60);

/** the server checks the shape and who may; whether a value can be drawn and simulated is checked here */
export function fits(k: string, v: unknown, board: string): boolean {
  const mod = MODULE_BY_ID[board];
  const jack = (id: unknown) => typeof id === "string" && (id.startsWith("tr:") || (id.startsWith("m:") && !!mod?.jacks.some((j) => !j.hidden && `m:${j.id}` === id)));
  const [head, name = ""] = k.split(/\/(.*)/s);
  const o = v as Record<string, unknown>;
  switch (head) {
    case "module":
      return typeof v === "string" && !!MODULE_BY_ID[v];
    case "power":
      return bool(v);
    case "mode":
      return v === "teach" || v === "real";
    case "dmm":
    case "dmm2":
      return MODES(v);
    case "wire":
      return !!o && jack(o.a) && jack(o.b) && o.a !== o.b && COLORS(o.color) && wireKey(o.a as string, o.b as string) === k;
    case "part": {
      const n = PIN_COUNT[o?.kind as PartKind];
      return !!n && Array.isArray(o.gpins) && o.gpins.length === n && o.gpins.every(jack) && modelFits(o.kind as PartKind, o.model as string | undefined) && (o.value === undefined || (typeof o.value === "number" && o.value > 0 && o.value <= 1e12)) && short(o.color) && short(o.text) && short(o.label) && short(o.model);
    }
    case "lead":
      return name in DEFAULT_LEADS && jack(v);
    case "knob":
      return within(1e9)(v);
    case "scope":
      return !!SCOPE[name.replace(/^ch[01]\./, "")]?.(v);
    case "damaged":
      return v === true;
    case "fuse":
      return v === true && (name === "dmm" || name === "dmm2");
    default:
      return false;
  }
}

/** the bench these keys describe; what stayed the same stays the same object, so that nothing is drawn or solved again for it */
export function benchOf(e: Entries, old: Snapshot): Snapshot {
  const board = MODULE_BY_ID[e.get("module") as string] ? (e.get("module") as string) : old.moduleId;
  const ok = [...e].filter(([k, v]) => fits(k, v, board));
  const got = new Map(ok);
  const of = <T,>(head: string) => ok.filter(([k]) => k.startsWith(`${head}/`)).map(([k, v]) => [k.slice(head.length + 1), v as T] as const);
  const keep = <T,>(a: T, b: T): T => (same(a, b) ? a : b);
  const list = <T,>(was: T[] | undefined, now: T[]): T[] => (was && was.length === now.length && was.every((x, i) => x === now[i]) ? was : now);

  const wasWire = new Map(old.wires.map((w) => [wireKey(w.a, w.b), w]));
  const wires = of<Wire>("wire").map(([k, v]): Wire => {
    const w = wasWire.get(`wire/${k}`);
    const now: Wire = { id: w?.id ?? `w.${k}`, a: v.a, b: v.b, color: v.color as WireColor, kind: v.kind === "clip" ? "clip" : "wire", ...(v.by === "app" ? { by: "app" as const } : {}) };
    return w && same({ ...w }, now) ? w : now;
  });
  const wasPart = new Map(old.customParts.map((p) => [p.id, p]));
  const parts = of<CustomPart>("part").map(([id, v]): CustomPart => {
    const p = wasPart.get(id);
    return p && same(partValue(p), partValue(v)) ? p : { ...partValue(v), id, pins: v.gpins } as CustomPart;
  });
  const scope = structuredClone(old.scope ?? DEFAULT_SCOPE) as unknown as Record<string, any>;
  for (const [k, v] of of("scope")) {
    const at = k.startsWith("ch") ? [(scope.ch as any[])[+k[2]], k.slice(4)] : k.includes(".") ? [scope[k.split(".")[0]], k.split(".")[1]] : [scope, k];
    (at[0] as Record<string, unknown>)[at[1] as string] = v;
  }
  return {
    moduleId: board,
    wires: list(old.wires, wires),
    customParts: list(old.customParts, parts),
    leads: keep(old.leads, { ...DEFAULT_LEADS, ...Object.fromEntries(of<string>("lead")) } as Record<LeadId, string | null>),
    knobs: keep(old.knobs, { ...defaultKnobs(), ...Object.fromEntries(of<number>("knob")) }),
    power: (got.get("power") as boolean) ?? true,
    scope: keep(old.scope, scope as unknown as ScopeSettings),
    dmmMode: (got.get("dmm") as DmmMode) ?? "dcv",
    dmm2Mode: (got.get("dmm2") as DmmMode) ?? "dca",
    damaged: keep(old.damaged ?? [], of("damaged").map(([k]) => k)),
    fuses: keep(old.fuses ?? [], of("fuse").map(([k]) => k as DmmId)),
    labMode: got.get("mode") === "real" ? "real" : "teach",
    hidden: undefined,
  };
}

// ───────────── the replica

export const newReplica = (): Replica => ({ seq: 0, conf: new Map(), queue: [] });
const lay = (e: Entries, set: Pair[]) => {
  for (const [k, v] of set) if (v === null) e.delete(k);
  else e.set(k, v);
};
export function viewOf(r: Replica): Entries {
  const e: Entries = new Map();
  for (const [k, c] of r.conf) if (c.v !== null) e.set(k, c.v);
  for (const op of r.queue) lay(e, op.set);
  return e;
}

export type State = [k: string, v: unknown, seq: number, by: string | null, client: string][];
/** the whole bench from the server; what is still in the queue stays there */
export function takeState(r: Replica, seq: number, state: State): Replica {
  return { seq, conf: new Map(state.map(([k, v, s, by, client]) => [k, { v, seq: s, by, client }])), queue: r.queue };
}
/** changes from the server, in order; ones seen before change nothing, and a gap means the rest must be asked for again */
export function takeOps(r: Replica, ops: Done[]): { r: Replica; fresh: Done[]; gap: boolean } {
  const conf = new Map(r.conf);
  const fresh: Done[] = [];
  let { seq, queue } = r,
    gap = false;
  for (const op of ops) {
    if (op.seq <= seq) continue;
    if (op.seq > seq + 1) {
      gap = true;
      break;
    }
    seq = op.seq;
    for (const [k, v] of op.set) {
      // drawn in the order things came: a thing that comes back comes last
      if (v === null || conf.get(k)?.v === null) conf.delete(k);
      conf.set(k, { v, seq, by: op.by, client: op.client });
    }
    queue = queue.filter((q) => q.id !== op.id);
    fresh.push(op);
  }
  return { r: { seq, conf, queue }, fresh, gap };
}

const SETTING = /^(knob|scope)\/|^(power|dmm|dmm2)$/;
export const isSetting = (set: Pair[]) => set.every(([k]) => SETTING.test(k));
/**
 * One's own change joins the queue. A knob that is being turned gives one change where the last one
 * has not left yet (`sent` = how many of the queue are on their way).
 */
export function enqueue(r: Replica, op: Op, sent: number): Replica {
  const last = r.queue.length > sent ? r.queue[r.queue.length - 1] : null;
  if (last && last.kind === "edit" && op.kind === "edit" && last.client === op.client && isSetting(last.set) && isSetting(op.set)) {
    const now = new Map(op.set);
    // a key that is not set again was decided upon at the older state, and is judged by it
    if (last.base === op.base || last.set.every(([k]) => now.has(k))) return { ...r, queue: [...r.queue.slice(0, -1), { ...op, id: last.id, set: [...last.set.filter(([k]) => !now.has(k)), ...op.set] }] };
  }
  return { ...r, queue: [...r.queue, op] };
}

export interface Clash {
  op: Op;
  why: string;
  /** the keys somebody else changed, with what stands there now */
  keys: { k: string; v: unknown; by: string | null }[];
}
export type Verdict = { id: string; ok: boolean; why?: string; keys?: Clash["keys"] };
/** the server's answers; what it refused leaves the queue and is shown */
export function takeVerdicts(r: Replica, res: Verdict[]): { r: Replica; clashes: Clash[] } {
  const bad = new Map(res.filter((x) => !x.ok).map((x) => [x.id, x]));
  const good = new Set(res.filter((x) => x.ok).map((x) => x.id));
  const clashes = r.queue.flatMap((op): Clash[] => {
    const x = bad.get(op.id);
    return x ? [{ op, why: x.why ?? "broken", keys: x.keys ?? [] }] : [];
  });
  return { r: { ...r, queue: r.queue.filter((q) => !good.has(q.id) && !bad.has(q.id)) }, clashes };
}

// ───────────── undo of one's own changes

export interface Step {
  /** the change it takes back */
  id: string;
  /** what it had set, and what stood there before */
  set: Pair[];
  was: Pair[];
}
/** what undo takes back, as on one's own bench: the circuit, not the knobs; a burnt part comes back only with its board */
export function stepOf(id: string, set: Pair[], before: Entries): Step | null {
  const board = set.some(([k]) => k === "module");
  const own = set.filter(([k]) => /^(module$|(wire|part|lead)\/)/.test(k) || (board && k.startsWith("damaged/")));
  return own.length ? { id, set: own, was: own.map(([k]) => [k, before.get(k) ?? null]) } : null;
}
/** null = somebody has changed the same thing since: taking it back would undo their work */
export function takeBack(s: Step, view: Entries): Pair[] | null {
  if (!s.set.every(([k, v]) => same(view.get(k) ?? null, v))) return null;
  if (s.set.some(([k]) => k === "module")) {
    // what others have since plugged into this board would be left hanging
    const mine = new Set(s.set.map(([k]) => k));
    for (const [k, v] of view) if (/^(wire|part|lead)\//.test(k) && !mine.has(k) && JSON.stringify(v).includes('"m:')) return null;
  }
  // the board it stood on may be gone
  const board = (s.was.find(([k]) => k === "module")?.[1] ?? view.get("module")) as string;
  return s.was.every(([k, v]) => v === null || fits(k, v, board)) ? s.was : null;
}
