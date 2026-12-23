/**
 * Marks what can be marked by rules. Every value is found by solving the circuit that was handed in;
 * nothing the student's page calculated is used. A result keeps what was found and what was asked,
 * so that everybody can see why the marks are what they are. Words are left to a person.
 */
import { Analysis } from "@/lab/analysis";
import { buildWhatIf, type Changes } from "@/lab/changed";
import { circuitVersion } from "@/lab/circuitVersion";
import { modeOf, observe, placeOf, type Solved } from "@/lab/hunt";
import { computeReadings } from "@/lab/instrumentReadings";
import { buildCircuit, SOURCE_LIMITS, type BuiltCircuit } from "@/lab/netlist";
import { parseNum } from "@/lab/results";
import { fgDialFor } from "@/lab/trainer";
import type { CustomPart, PartKind } from "@/lab/types";
import { SOLVER_VERSION } from "@/sim/version";
import type { Snapshot } from "@/store/saved";
import { breaches, type Breach } from "./limits";
import { sameWork, type Taken, type Used } from "./record";
import { byPerson, type Key, type Measure, type Spec, type Task } from "./spec";

/** solves a circuit; null = it has no solution, "slow" = there was no time to find out */
export type Solve = (b: BuiltCircuit, tdiv: number) => Promise<Solved["r"] | "slow" | null>;

/** why a task got its marks */
export type Why =
  | { k: "in" | "low" | "high"; got: number; min: number | null; max: number | null }
  /** the written value against the calculated one */
  | { k: "match" | "differs"; said: number; got: number; tol: number }
  /** nothing written; not a number; measured on another circuit than the one handed in */
  | { k: "empty" | "nan" | "other" }
  /** no solution; still drifting; the place has no voltage, or the instrument is not connected or on another function */
  | { k: "unsolved" | "drift" | "open" }
  /** the server had no time to solve it (a person decides); the hand-in cannot be read */
  | { k: "slow" | "unread" }
  | { k: "same" }
  | { k: "wired"; miss: number; extra: number; parts: number; more: number }
  | { k: "count"; n: number; min: number | null; max: number | null; ok: boolean }
  | { k: "safe" }
  | { k: "unsafe"; limit: string[]; burnt: number; hot: { name: string; w: number; max: number }[] }
  | { k: "person" };
export interface Mark {
  id: string;
  /** null = a person decides */
  points: number | null;
  max: number;
  why: Why;
}
export interface Graded {
  solver: string;
  /** the circuit that was solved */
  circuit: string;
  marks: Mark[];
  /** what was not allowed; the marks above are then not counted until the instructor decides */
  breaches: Breach[];
}
export interface Handed {
  snap: Snapshot;
  readings: Record<string, Taken>;
  used: Used[];
}

/* ---- reading a solved circuit ---- */
type Run = { an: Analysis; solved: Solved; drift: boolean } | "slow" | null;
const TDIV = [1e-6, 2e-6, 5e-6, 10e-6, 20e-6, 50e-6, 100e-6, 200e-6, 500e-6, 1e-3, 2e-3, 5e-3, 10e-3, 20e-3];
export async function run(s: Snapshot, when: Measure["when"], solve: Solve): Promise<Run> {
  const c: Changes = {};
  if (when?.f) (c["knob:fg.range"] = fgDialFor(when.f).range), (c["knob:fg.freq"] = fgDialFor(when.f).dial);
  if (when?.vp) c["v:src.adj.vp"] = when.vp;
  let b: BuiltCircuit;
  try {
    b = Object.keys(c).length ? buildWhatIf(s, c) : buildCircuit(s);
  } catch {
    return null;
  }
  // two or three periods of the slowest source, whatever time base the student left the scope at
  const f = b.activeFreqs.length ? Math.min(...b.activeFreqs) : 0;
  const r = await solve(b, f ? (TDIV.find((t) => t * 10 * f >= 2) ?? 20e-3) : 1e-3);
  if (r === "slow") return r;
  return r?.ok ? { an: new Analysis(b, r), solved: { r, b }, drift: r.settled === false } : null;
}
const swing = (x: { mean: number; min: number; max: number; rms: number }, q: Measure["q"]) => (q === "mean" ? x.mean : q === "pp" ? x.max - x.min : Math.sqrt(Math.max(0, x.rms ** 2 - x.mean ** 2)));

/** the quantity in volts or amperes; null = there is nothing to read there */
export function valueOf(r: Exclude<Run, null | "slow">, m: Measure): number | null {
  const { an, solved } = r;
  const s = solved.b.snap;
  const w = m.where;
  if (w.by === "part") {
    const p = an.parts.get(w.id);
    if (!p || p.state === "open" || p.state === "burnt") return p ? 0 : null;
    return Math.abs(swing(an.current(p.pins[0].into), m.q));
  }
  let at: [string, string] | null;
  if (w.by === "inst") {
    const amps = /^dca|^aca/.test(modeOf(s, w.inst));
    at = placeOf(s, w.inst);
    if (!at || amps !== (m.unit === "A")) return null;
    if (amps) {
      if (w.inst.startsWith("dmm") && (s.fuses ?? []).includes(w.inst as "dmm")) return null;
      const v = observe(solved, w.inst).v;
      return v === null ? null : v / 1000;
    }
  } else at = [w.a, w.b];
  const [a, b] = at.map((j) => an.netOf(j));
  const v = a && b && a.jacks.length && b.jacks.length ? an.between(a, b) : null;
  return v && swing(v, m.q);
}

/* ---- the same circuit? ---- */
/** holes and the sockets of the trainer's own meters have no meaning of their own */
const LOOSE = /^(m:bb|tr:dvm|tr:m2)\./;
/** the circuit without its meters: one for current is a piece of wire, one for voltage is nothing */
function unmetered(s: Snapshot): Snapshot {
  const amps = (["dmm", "dmm2", "dvm", "m2"] as const).flatMap((i) => (modeOf(s, i) === "dca" || modeOf(s, i) === "aca" ? [placeOf(s, i)] : [])).filter((x) => !!x);
  return {
    ...s,
    hidden: undefined,
    leads: Object.fromEntries(Object.keys(s.leads).map((k) => [k, null])) as Snapshot["leads"],
    wires: [...s.wires.filter((w) => ![w.a, w.b].some((j) => /^tr:(dvm|m2)\./.test(j))), ...amps.map(([a, b], i) => ({ id: `amp${i}`, a, b, color: "red" as const, kind: "wire" as const }))],
  };
}
/**
 * Compares two circuits by what is joined, not by which cord or hole was used. Sockets with a name of
 * their own must be joined alike; loose parts are compared by kind, value and by what they lead to,
 * step by step outwards until nothing new can be told.
 */
export function compareWiring(ref: Snapshot, s: Snapshot): Why {
  const bare = buildCircuit({ ...ref, wires: [], customParts: [], hidden: undefined, moduleId: ref.moduleId });
  if (ref.moduleId !== s.moduleId) return { k: "wired", miss: ref.wires.length, extra: 0, parts: ref.customParts.length, more: 0 };
  const read = (with_: Snapshot) => {
    const x = unmetered(with_);
    const { nodeOf } = buildCircuit(x);
    return { x, nodeOf, ends: x.wires.flatMap((w) => [w.a, w.b]).filter((j) => !LOOSE.test(j)) };
  };
  const [r, q] = [read(ref), read(s)];
  const anchors = [...new Set([...r.ends, ...q.ends])];
  const own = (j: string) => bare.nodeOf(j);
  // joins that have to be made, and joins that must not be
  const split = (by: typeof r, inside: typeof r) => {
    const groups = new Map<number, Map<number, Set<number>>>();
    for (const j of anchors) {
      const g = groups.get(by.nodeOf(j)) ?? new Map<number, Set<number>>();
      groups.set(by.nodeOf(j), g.set(inside.nodeOf(j), (g.get(inside.nodeOf(j)) ?? new Set()).add(own(j))));
    }
    return [...groups.values()].reduce((n, g) => n + g.size - 1, 0);
  };
  const colours = (c: typeof r, rounds: number) => {
    const net = new Map<number, string>();
    for (const j of anchors) net.set(c.nodeOf(j), [...new Set([...(net.get(c.nodeOf(j))?.split("+") ?? []), String(own(j))])].sort().join("+"));
    const same = new Set<PartKind>(["R", "C", "L"]);
    let part = new Map<CustomPart, string>();
    let names = new Map(net);
    const ids = new Map<string, string>();
    const short = (x: string) => ids.get(x) ?? (ids.set(x, `#${hash(x)}`), ids.get(x)!);
    for (let k = 0; k < rounds; k++) {
      part = new Map(c.x.customParts.map((p) => {
        const to = p.gpins.map((g) => names.get(c.nodeOf(g)) ?? "");
        return [p, short(JSON.stringify([p.kind, p.value ?? 0, p.model ?? "", same.has(p.kind) ? to.sort() : to]))];
      }));
      const touch = new Map<number, string[]>();
      for (const [p, col] of part) p.gpins.forEach((g, i) => touch.set(c.nodeOf(g), [...(touch.get(c.nodeOf(g)) ?? []), `${col}${same.has(p.kind) ? "" : i}`]));
      names = new Map([...new Set([...net.keys(), ...touch.keys()])].map((n) => [n, short(JSON.stringify([net.get(n) ?? "", (touch.get(n) ?? []).sort()]))]));
    }
    return [...part.values()].sort();
  };
  const without = (a: string[], b: string[]) => {
    const rest = [...b];
    return a.filter((x) => (rest.includes(x) ? (rest.splice(rest.indexOf(x), 1), false) : true)).length;
  };
  const near = [colours(r, 1), colours(q, 1)],
    far = [colours(r, 8), colours(q, 8)];
  const why = { k: "wired" as const, miss: split(r, q), extra: split(q, r), parts: without(near[0], near[1]), more: without(near[1], near[0]) };
  if (!why.miss && !why.extra && far[0].join() === far[1].join()) return { k: "same" };
  // every part is there, but they lead to each other in another way
  return why.miss + why.extra + why.parts + why.more ? why : { ...why, parts: without(far[0], far[1]) || 1 };
}
function hash(s: string): string {
  let a = 0x811c9dc5,
    b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) (a = Math.imul(a ^ s.charCodeAt(i), 0x01000193)), (b = Math.imul(b ^ s.charCodeAt(i), 0x01000193) ^ (b >>> 13));
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/* ---- the marks ---- */
/** a tenth of a per cent of slack: rounding in the solver is no fault of the circuit */
const under = (v: number, min: number | null) => min !== null && v < min - Math.abs(min) * 1e-3 - 1e-9;
const over = (v: number, max: number | null) => max !== null && v > max + Math.abs(max) * 1e-3 + 1e-9;

export async function grade(spec: Spec, key: Key, h: Handed, solve: Solve): Promise<Graded> {
  const runs = new Map<string, Promise<Run>>();
  const at = (s: Snapshot, when?: Measure["when"]) => {
    const id = `${circuitVersion(s)}|${when?.f ?? ""}|${when?.vp ?? ""}`;
    return runs.get(id) ?? (runs.set(id, run(s, when, solve)), runs.get(id)!);
  };
  const judge = async (t: Task): Promise<{ ok: boolean; why: Why }> => {
    const no = (why: Why) => ({ ok: false, why });
    const slow = no({ k: "slow" });
    switch (t.kind) {
      case "value": {
        const r = await at(h.snap, t.m.when);
        if (r === "slow") return slow;
        if (!r) return no({ k: "unsolved" });
        if (r.drift) return no({ k: "drift" });
        const got = valueOf(r, t.m);
        if (got === null) return no({ k: "open" });
        const k = under(got, t.min) ? "low" : over(got, t.max) ? "high" : "in";
        return { ok: k === "in", why: { k, got, min: t.min, max: t.max } };
      }
      case "reading": {
        const x = h.readings[t.id];
        if (!x?.text.trim()) return no({ k: "empty" });
        const n = parseNum(x.text);
        if (n === null) return no({ k: "nan" });
        if (!sameWork(x.snap, h.snap)) return no({ k: "other" });
        const r = await at(x.snap);
        if (r === "slow") return slow;
        if (!r) return no({ k: "unsolved" });
        if (r.drift) return no({ k: "drift" });
        const got = valueOf(r, t.m);
        if (got === null) return no({ k: "open" });
        const said = t.m.unit === "A" ? n / 1000 : n;
        // the last digit that was written, and in Real Lab mode what the instrument itself may be off
        const dec = /[.,٫](\d+|[٠-٩]+)/.exec(x.text)?.[1].length ?? 0;
        let slack = (0.5 * 10 ** -dec) / (t.m.unit === "A" ? 1000 : 1);
        if (t.m.where.by === "inst" && r.solved.b.mode === "real" && t.m.where.inst.startsWith("dmm")) {
          const d = computeReadings(r.solved.r, r.solved.b)[t.m.where.inst as "dmm"];
          slack += (d.limit?.abs ?? 0) / (t.m.unit === "A" ? 1000 : 1);
        }
        // a rough "0" is no measurement of a small voltage
        const ok = Math.abs(said - got) <= t.tol * Math.abs(got) + Math.min(slack, Math.max(0.02 * Math.abs(got), t.m.unit === "A" ? 1e-5 : 5e-3));
        return { ok, why: { k: ok ? "match" : "differs", said, got, tol: t.tol } };
      }
      case "wiring": {
        const why = key.wiring[t.id] ? compareWiring(key.wiring[t.id], h.snap) : ({ k: "person" } as const);
        return { ok: why.k === "same", why };
      }
      case "parts": {
        const n = h.snap.customParts.filter((p) => p.kind === t.part).length;
        const ok = !under(n, t.min) && !over(n, t.max);
        return { ok, why: { k: "count", n, min: t.min, max: t.max, ok } };
      }
      case "safe": {
        const r = await at(h.snap);
        if (r === "slow") return slow;
        if (!r) return no({ k: "unsolved" });
        if (r.drift) return no({ k: "drift" });
        // a bench on which nothing runs is not safe, it is empty
        const x = computeReadings(r.solved.r, r.solved.b);
        const on = [...r.an.parts.values()].some((p) => p.onBoard && p.state === "active");
        if (!h.snap.power || !on) return no({ k: "open" });
        const hot = x.stress.map((p) => ({ name: p.label, w: p.power, max: p.rating }));
        const limit = [...new Set(x.overload.map((o) => SOURCE_LIMITS[o].name))];
        const burnt = (h.snap.damaged ?? []).length + (h.snap.fuses ?? []).length;
        return limit.length || burnt || hot.length ? no({ k: "unsafe", limit, burnt, hot }) : { ok: true, why: { k: "safe" } };
      }
      default:
        return no({ k: "person" });
    }
  };
  const marks: Mark[] = [];
  for (const t of spec.tasks) {
    const { ok, why } = await judge(t);
    marks.push({ id: t.id, max: t.points, points: why.k === "person" || why.k === "slow" ? null : ok ? t.points : 0, why });
  }
  return { solver: SOLVER_VERSION, circuit: circuitVersion(h.snap), marks, breaches: breaches(spec, h.snap, h.used) };
}
/** something that is no hand-in gets no marks; a person can still look at it */
export const unreadable = (spec: Spec): Graded => ({ solver: SOLVER_VERSION, circuit: "", breaches: [], marks: spec.tasks.map((t) => ({ id: t.id, max: t.points, points: byPerson(t) ? null : 0, why: { k: byPerson(t) ? "person" : "unread" } as Why })) });
/** what the rules gave; nothing while something was not allowed */
export const autoPoints = (g: Graded) => (g.breaches.length ? 0 : +g.marks.reduce((n, m) => n + (m.points ?? 0), 0).toFixed(2));
