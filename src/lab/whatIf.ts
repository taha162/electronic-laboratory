/**
 * "What if ...?": the present circuit with a few values changed, solved by the same engine beside the
 * bench. Nothing here writes to the bench; a change exists only in the request for the run.
 */
import { circuitAt, T_NOMINAL, T_RANGE } from "@/sim/temperature";
import type { Element } from "@/sim/types";
import type { Snapshot } from "@/store/bench";
import { Analysis, type PartInfo } from "./analysis";
import { buildCircuit, type BuiltCircuit } from "./netlist";
import type { L10n } from "./experiments";
import { solveBeside } from "./simOnce";
import { fgAmplitudeVpp } from "./trainer";

/** what is changed, by key: "temp", "v:<source>", "knob:<id>" or "<field>:<element>" */
export type Changes = Record<string, number>;

/** a quantity that may be varied: its present value and the range offered */
export interface Dial {
  key: string;
  name: string;
  /** what is meant, where the name alone does not say it */
  what?: L10n;
  unit: string;
  now: number;
  min: number;
  max: number;
  /** a ratio scale: every step multiplies */
  log?: boolean;
  step?: number;
  group: "own" | "temp" | "source" | "other";
}

type Of<T extends Element["t"]> = Extract<Element, { t: T }>;
const find = <T extends Element["t"]>(b: BuiltCircuit, id: string, t: T) => b.circuit.elements.find((e): e is Of<T> => e.id === id && e.t === t);

/** the bench with the changed knobs, and the circuit built from it with the other changes put in */
export function buildWhatIf(s: Snapshot, changes: Changes): BuiltCircuit {
  const knobs = { ...s.knobs };
  for (const [k, v] of Object.entries(changes)) if (k.startsWith("knob:")) knobs[k.slice(5)] = v;
  const b = buildCircuit({ ...s, knobs });
  let elements = b.circuit.elements;
  const set = (id: string, f: (e: Element) => Element) => (elements = elements.map((e) => (e.id === id ? f(e) : e)));
  for (const [key, v] of Object.entries(changes)) {
    const at = key.indexOf(":");
    const [field, id] = [key.slice(0, at), key.slice(at + 1)];
    if (field === "v") set(id, (e) => (e.t !== "V" ? e : { ...e, w: e.w.kind === "dc" ? { ...e.w, v } : { ...e.w, amp: v } }));
    else if (field === "r") set(id, (e) => (e.t === "R" ? { ...e, r: v } : e));
    else if (field === "c") set(id, (e) => (e.t === "C" ? { ...e, c: v } : e));
    else if (field === "l") set(id, (e) => (e.t === "L" ? { ...e, l: v } : e));
    else if (field === "bv") set(id, (e) => (e.t === "D" ? { ...e, m: { ...e.m, bv: v } } : e));
    else if (field === "bf") set(id, (e) => (e.t === "Q" ? { ...e, m: { ...e.m, bf: v } } : e));
    else if (field === "vto") set(id, (e) => (e.t === "F" ? { ...e, m: { ...e.m, vto: v } } : e));
  }
  let circuit = { ...b.circuit, elements };
  if (changes.temp !== undefined) ({ circuit } = circuitAt(circuit, changes.temp));
  return { ...b, circuit, key: `${b.key}|${JSON.stringify(Object.entries(changes).sort())}` };
}

/** parts in the same circuit as this one; two circuits that share only the ground do not act on each other */
function neighbours(b: BuiltCircuit, id: string): Set<string> {
  const ends = (e: Element) => (e.t === "D" ? [e.a, e.k] : e.t === "Q" ? [e.c, e.b, e.e] : e.t === "F" ? [e.d, e.g, e.s] : e.t === "OA" ? [e.inp, e.inn, e.out] : [e.a, e.b]).filter((n) => n !== 0);
  const own = b.circuit.elements.filter((e) => e.id === id || e.id.startsWith(`${id}.`));
  const nodes = new Set(own.flatMap(ends));
  const out = new Set(own.map((e) => e.id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const e of b.circuit.elements)
      if (!out.has(e.id) && ends(e).some((n) => nodes.has(n))) {
        out.add(e.id);
        for (const n of ends(e)) nodes.add(n);
        grew = true;
      }
  }
  return out;
}

const decade = (now: number) => ({ min: now / 10, max: now * 10, log: true as const });

/** everything that may be varied around a part: its own property, the temperature, the supplies and values of its circuit */
export function dialsOf(an: Analysis, p: PartInfo): Dial[] {
  const b = an.built;
  const out: Dial[] = [];
  const near = neighbours(b, p.id);
  const value = (q: PartInfo, group: Dial["group"]) => {
    const r = find(b, q.id, "R"),
      c = find(b, q.id, "C"),
      l = find(b, q.id, "L");
    if ((q.kind === "RV" || q.kind === "POT" || q.kind === "VR") && (q.def?.knob || q.kind === "VR")) {
      const knob = q.kind === "VR" ? q.id : q.def!.knob!;
      out.push({ key: `knob:${knob}`, name: q.label, what: { en: "position of its knob", ar: "موضع مقبضها" }, unit: "%", now: b.snap.knobs[knob] ?? 0.5, min: 0, max: 1, step: 0.01, group });
    } else if (r) out.push({ key: `r:${q.id}`, name: q.label, unit: "Ω", now: r.r, ...decade(r.r), group });
    else if (c) out.push({ key: `c:${q.id}`, name: q.label, unit: "F", now: c.c, ...decade(c.c), group });
    else if (l) out.push({ key: `l:${q.id}`, name: q.label, unit: "H", now: l.l, ...decade(l.l), group });
  };
  if (!near.size) return out;
  const d = find(b, p.id, "D"),
    q = find(b, p.id, "Q"),
    f = find(b, p.id, "F");
  if (d?.m.bv) out.push({ key: `bv:${p.id}`, name: "V_Z", what: { en: "breakdown voltage", ar: "جهد الانهيار" }, unit: "V", now: d.m.bv, min: 3, max: 15, step: 0.1, group: "own" });
  if (q) out.push({ key: `bf:${p.id}`, name: "β", what: { en: "current gain", ar: "كسب التيار" }, unit: "", now: q.m.bf, min: 20, max: 500, log: true, group: "own" });
  if (f) out.push({ key: `vto:${p.id}`, name: f.m.jfet ? "V_{GS(off)}" : "V_{th}", what: f.m.jfet ? { en: "cut-off voltage", ar: "جهد القطع" } : { en: "threshold voltage", ar: "جهد العتبة" }, unit: "V", now: f.m.vto, ...(f.m.jfet ? { min: -6, max: -0.5 } : { min: 0.5, max: 5 }), step: 0.05, group: "own" });
  if (!d && !q && !f) value(p, "own");
  if ((d && d.m.heat) || (q && q.m.heat)) out.push({ key: "temp", name: "T", what: { en: "junction temperature", ar: "حرارة الوصلات" }, unit: "°C", now: T_NOMINAL, min: T_RANGE[0], max: T_RANGE[1], step: 1, group: "temp" });
  for (const e of b.circuit.elements) {
    if (e.t !== "V" || !e.id.startsWith("src.") || !near.has(e.id)) continue;
    const s = an.parts.get(e.id);
    if (!s) continue;
    const ac = e.w.kind !== "dc";
    const now = e.w.kind === "dc" ? e.w.v : e.w.amp;
    const top = e.id === "src.fg" ? fgAmplitudeVpp(1) / 2 : 20;
    out.push({ key: `v:${e.id}`, name: s.label, what: ac ? { en: "peak voltage", ar: "جهد القمة" } : { en: "supply voltage", ar: "جهد التغذية" }, unit: "V", now, min: ac || now > 0 ? 0 : -top, max: ac || now > 0 ? top : 0, step: 0.1, group: "source" });
  }
  for (const s of an.parts.values()) {
    if (s.id === p.id || !(s.onBoard || s.kind === "VR") || !(near.has(s.id) || near.has(`${s.id}.ab`))) continue;
    value(s, "other");
  }
  return out;
}

/** changes that still mean something on this circuit and really differ from it */
export function liveChanges(dials: Dial[], changes: Changes): Changes {
  const by = new Map(dials.map((d) => [d.key, d]));
  return Object.fromEntries(Object.entries(changes).filter(([k, v]) => by.has(k) && Number.isFinite(v) && Math.abs(v - by.get(k)!.now) > 1e-9 * Math.max(1e-6, Math.abs(by.get(k)!.now))));
}

/** solve the bench with these changes, beside the bench; null = no solution, or a newer question came */
export const solveWhatIf = (s: Snapshot, changes: Changes) => solveBeside(`${JSON.stringify(s)}|${JSON.stringify(Object.entries(changes).sort())}`, () => buildWhatIf(s, changes), "what-if");

/** the same, read as an analysis: the views of the bench and of the hypothesis are made in one way */
export async function analyseWhatIf(s: Snapshot, changes: Changes): Promise<Analysis | null> {
  const y = await solveWhatIf(s, changes);
  return y && new Analysis(y.b, y.r);
}

/** the step used to find out what matters most: 10 % up, a knob by a tenth of its way, 10 °C */
export const nudge = (d: Dial): number => (d.key === "temp" ? d.now + 10 : d.unit === "%" ? (d.now <= 0.9 ? d.now + 0.1 : d.now - 0.1) : d.now * 1.1);
