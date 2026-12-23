/**
 * How a Fault Hunt is judged. Every statement about the circuit ("a healthy one would read …",
 * "if R3 were open …") is a simulation of the bench as it stood when the reading was taken, with
 * the fault taken out or another one put in. The caller supplies the simulator.
 */
import type { SimResult } from "@/sim/types";
import { measure } from "@/sim/measure";
import { DEFAULT_LEADS, type Snapshot } from "@/store/saved";
import { Analysis } from "./analysis";
import type { L10n } from "./experiments";
import { asFault, foundBench, healed, healthyBench, METERS, sameClaim, stillFaulty, type Claim, type Hunt, type Point } from "./hunts";
import type { BuiltCircuit } from "./netlist";
import { computeReadings } from "./instrumentReadings";

export interface Solved {
  r: SimResult;
  b: BuiltCircuit;
}
/** null = this bench has no solution */
export type Sim = (s: Snapshot) => Promise<Solved | null>;

export type Inst = "dmm" | "dmm2" | "dvm" | "m2" | "ch1" | "ch2";
/** what an instrument shows, in base units; the scope gives peak to peak and mean. null = OL */
export type Obs = { v: number | null; mean?: number; u: "V" | "mA" | "Ω" };

export interface HuntReading {
  id: number;
  inst: Inst;
  /** meter function, or the coupling of a scope channel */
  mode: string;
  /** sockets of the two leads */
  red: string;
  com: string;
  /** the electrical points they stand on, to recognise the same measurement made at another socket */
  net: string;
  text: string;
  obs: Obs;
  /** the same instrument in the same place on a healthy circuit */
  ref: Obs | null;
  /** and with each of the challenge's other possible causes; null = cannot be simulated */
  sus: (Obs | null)[];
  power: boolean;
  /** the fault was still in when this was read */
  faulty: boolean;
  /** the student's answer: would a healthy circuit read this here? */
  mark: "y" | "n" | null;
  snap: Snapshot;
}

/* ---- readings ---- */
const LEADS: Record<Inst, [string, string]> = {
  dmm: ["dmm.v", "dmm.com"],
  dmm2: ["dmm2.v", "dmm2.com"],
  ch1: ["osc.ch1", "osc.ch1g"],
  ch2: ["osc.ch2", "osc.ch2g"],
  dvm: ["tr:dvm.v", "tr:dvm.com"],
  m2: ["tr:m2.p", "tr:m2.n"],
};
/** the sockets an instrument reads between; null while a lead is loose. A probe's ground clip may stay off: it joins the bench's ground through the mains */
export function placeOf(s: Snapshot, inst: Inst): [string, string] | null {
  const far = (j: string) => {
    const w = s.wires.find((x) => x.a === j || x.b === j);
    return w ? (w.a === j ? w.b : w.a) : null;
  };
  const [p, q] = LEADS[inst];
  const get = (x: string) => (x.startsWith("tr:") ? far(x) : s.leads[x as keyof typeof DEFAULT_LEADS] ?? null);
  if (inst === "dvm" && (s.knobs["dvm.sel"] ?? 0) > 0.5) {
    const a = far("tr:dvm.a"),
      c = get(q);
    return a && c ? [a, c] : null;
  }
  const a = get(p),
    b = get(q);
  return a && (b || inst.startsWith("ch")) ? [a, b ?? "tr:ps.gnd"] : null;
}
export const modeOf = (s: Snapshot, inst: Inst): string =>
  inst === "dmm" ? s.dmmMode : inst === "dmm2" ? (s.dmm2Mode ?? "dca") : inst === "ch1" || inst === "ch2" ? s.scope.ch[inst === "ch1" ? 0 : 1].coupling : inst === "m2" || (s.knobs["dvm.sel"] ?? 0) > 0.5 ? "dca" : "dcv";

/** what this instrument gives on a solved bench, without the instrument's own error */
export function observe({ r, b }: Solved, inst: Inst): Obs {
  if (inst === "ch1" || inst === "ch2") {
    const d = r.data[inst],
      c = b.snap.scope.ch[inst === "ch1" ? 0 : 1].coupling;
    if (!d || b.open.has(inst) || c === "GND") return { v: 0, mean: 0, u: "V" };
    const m = measure(r.t, d);
    return { v: m.vpp, mean: c === "AC" ? 0 : m.mean, u: "V" };
  }
  const x = computeReadings(r, b);
  if (inst === "dvm") return modeOf(b.snap, inst) === "dca" ? { v: x.dvm.a, u: "mA" } : { v: x.dvm.v, u: "V" };
  if (inst === "m2") return { v: x.meters.m2, u: "mA" };
  const d = x[inst];
  return { v: d.exact ?? null, u: d.mode === "ohm" ? "Ω" : d.mode === "dca" || d.mode === "aca" ? "mA" : "V" };
}
/** far enough apart that a student sees it: 8 %, and more than the last digits */
export function differs(a: Obs, b: Obs): boolean {
  const far = (x: number | null | undefined, y: number | null | undefined, floor: number) =>
    x === undefined || y === undefined ? false : x === null || y === null ? x !== y : Math.abs(x - y) > Math.max(0.08 * Math.max(Math.abs(x), Math.abs(y)), floor);
  const floor = a.u === "Ω" ? 2 : 0.03;
  const swing = Math.max(a.v ?? 0, b.v ?? 0);
  // on the scope the mean counts against the size of the wave, and small signals against themselves
  if (a.mean !== undefined) return far(a.v, b.v, 0.004) || far(a.mean, b.mean, Math.max(0.03, 0.05 * swing));
  return far(a.v, b.v, floor);
}
const apart = (a: Obs, b: Obs) => (a.v === null || b.v === null ? 9 : Math.abs(a.v - b.v) / Math.max(Math.abs(a.v), Math.abs(b.v), 1e-3)) + (a.mean !== undefined ? Math.abs(a.mean - (b.mean ?? 0)) / Math.max(a.v ?? 0, b.v ?? 0, Math.abs(a.mean), 1e-3) : 0);

/** this bench, had this been the cause instead of the fault that is in it */
export function supposed(h: Hunt, s: Snapshot, c: Claim & { as?: (s: Snapshot) => Snapshot }): Snapshot | null {
  const base: Snapshot = { ...healed(h, s), damaged: s.damaged };
  if (c.as) return c.as(base);
  // a dead supply: nothing comes through any of its cords
  if (c.where.startsWith("s.") && c.what === "open")
    return { ...base, hidden: base.wires.filter((w) => [w.a, w.b].some((e) => e.startsWith(`tr:${c.where.slice(2)}`))).map((w) => ({ el: `w.${w.id}`, what: "open" as const })) };
  const f = asFault(c);
  return f && { ...base, hidden: [f] };
}

/** what an instrument shows, as a record; null while its leads are loose */
export function readingNow(h: Hunt, now: Solved, inst: Inst, text: string, id: number): HuntReading | null {
  const s = now.b.snap;
  const at = placeOf(s, inst);
  if (!at) return null;
  return { id, inst, mode: modeOf(s, inst), red: at[0], com: at[1], net: `${now.b.nodeOf(at[0])}/${now.b.nodeOf(at[1])}`, text, obs: observe(now, inst), ref: null, sus: [], power: s.power, faulty: stillFaulty(h, s), mark: null, snap: s };
}
/** what the same instrument would show in the other cases */
export async function compared(h: Hunt, r: HuntReading, sim: Sim): Promise<Pick<HuntReading, "ref" | "sus">> {
  const see = async (x: Snapshot | null) => {
    const y = x && (await sim(x));
    return y ? observe(y, r.inst) : null;
  };
  const ref = r.faulty && h.kind === "circuit" ? await see(healed(h, r.snap)) : r.obs;
  const sus: (Obs | null)[] = [];
  for (const c of h.suspects) sus.push(r.faulty ? await see(supposed(h, r.snap, c)) : null);
  return { ref, sus };
}
export async function takeReading(h: Hunt, now: Solved, inst: Inst, text: string, id: number, sim: Sim): Promise<HuntReading | null> {
  const r = readingNow(h, now, inst, text, id);
  return r && { ...r, ...(await compared(h, r, sim)) };
}
/** the same measurement once more */
export const sameReading = (a: HuntReading, b: HuntReading) => a.inst === b.inst && a.mode === b.mode && a.red === b.red && a.com === b.com && a.power === b.power && a.faulty === b.faulty && !differs(a.obs, b.obs);

/* ---- what the readings are worth ---- */
/** this reading speaks against the suspect */
function against(h: Hunt, k: number, r: HuntReading): boolean {
  if (!r.faulty) return false;
  const c = h.suspects[k];
  // an instrument is cleared by a second one at the same point
  if (c.where.startsWith("i.")) return `i.${r.inst}` !== c.where && r.net.split("/")[0] === pointNet(h, r);
  return !!r.sus[k] && differs(r.obs, r.sus[k]!);
}
/** the net of the challenge's first point, as this reading's bench numbers it */
const pointNet = (h: Hunt, r: HuntReading) => (r.red === h.points[0].red ? r.net.split("/")[0] : "");
export const ruledOut = (h: Hunt, rs: HuntReading[]): boolean[] => h.suspects.map((_, k) => rs.some((r) => against(h, k, r)));
export const showsSymptom = (r: HuntReading) => r.faulty && !!r.ref && differs(r.obs, r.ref);
/** the reading shows the symptom or rules something out */
export const informative = (h: Hunt, r: HuntReading) => showsSymptom(r) || h.suspects.some((_, k) => against(h, k, r));
/** was the student right about "a healthy circuit would read this"? null = not answered, or not known */
export const markRight = (r: HuntReading): boolean | null => (r.mark === null || !r.ref ? null : (r.mark === "y") === !differs(r.obs, r.ref));

/* ---- the diagnosis ---- */
export type Verdict =
  | { kind: "right" }
  /** true, but not the cause */
  | { kind: "partial"; say: L10n }
  /** one of the readings speaks against it */
  | { kind: "against"; reading: number; would: Obs }
  /** nothing recorded so far speaks against it, but it is not the cause */
  | { kind: "fits" }
  /** can be seen on the bench without measuring */
  | { kind: "look"; say: L10n };

const LOOK: Record<string, L10n> = {
  socket: { en: "This cord joins exactly the two sockets that the diagram joins. Follow it on the bench.", ar: "هذا السلك يصل بالضبط بين المقبسين الموصولين في المخطط. تتبّعه على المنضدة." },
  setting: { en: "This control stands where the experiment asks for it.", ar: "هذا المقبض في الوضع الذي تطلبه التجربة." },
  function: { en: "As you found it, this instrument was set to a suitable function. Its reading can be trusted.", ar: "كما وجدته، كان هذا الجهاز على وظيفة مناسبة، ويمكن الوثوق بقراءته." },
  leads: { en: "As you found it, this instrument stood on the right points or was not connected at all. It is not the reason.", ar: "كما وجدته، كان هذا الجهاز على النقاط الصحيحة أو غير موصول أصلًا، فليس هو السبب." },
  coupling: { en: "As you found it, this channel had a suitable coupling. What it shows is real.", ar: "كما وجدتها، كانت هذه القناة على اقتران مناسب، وما تعرضه حقيقي." },
  short: { en: "A shorted or overloaded supply shows as a voltage near zero at its own sockets. Measure there: it is healthy.", ar: "المصدر المقصور أو المحمّل فوق طاقته يظهر جهده قرب الصفر عند مقبسيه. قِس هناك: هو سليم." },
};
export async function judge(h: Hunt, c: Claim, rs: HuntReading[], sim: Sim): Promise<Verdict> {
  if (sameClaim(c, h.truth)) return { kind: "right" };
  const p = h.partial?.find((x) => sameClaim(x.claim, c));
  if (p) return { kind: "partial", say: p.say };
  if (!supposed(h, foundBench(h), c)) return { kind: "look", say: LOOK[c.what] ?? LOOK.function };
  let best: { r: HuntReading; would: Obs; d: number } | null = null;
  for (const r of rs) {
    if (!r.faulty) continue;
    const s = supposed(h, r.snap, c)!;
    const y = await sim(s);
    if (!y) continue;
    const would = observe(y, r.inst);
    const d = apart(r.obs, would);
    if (differs(r.obs, would) && (!best || d > best.d)) best = { r, would, d };
  }
  return best ? { kind: "against", reading: best.r.id, would: best.would } : { kind: "fits" };
}

/* ---- the repair ---- */
export interface PointCheck {
  want: number;
  got: number | null;
  ok: boolean;
}
const TOL = 0.05;
export function pointValue(an: Analysis, p: Point): number | null {
  const a = an.netOf(p.red),
    b = an.netOf(p.com);
  const v = a && b ? an.between(a, b) : null;
  return v ? (p.as === "dc" ? v.mean : v.max - v.min) : null;
}
/** the values of a healthy circuit at the challenge's points, and the parts that take part in it */
export async function reference(h: Hunt, labMode: Snapshot["labMode"], sim: Sim): Promise<{ points: number[]; parts: string[] } | null> {
  const y = await sim({ ...healthyBench(h), labMode });
  if (!y) return null;
  const an = new Analysis(y.b, y.r);
  const parts = [...an.parts.values()].filter((p) => p.onBoard && (p.state === "active" || p.state === "idle")).map((p) => p.id);
  return { points: h.points.map((p) => pointValue(an, p) ?? 0), parts };
}
export async function checkRepair(h: Hunt, s: Snapshot, want: number[], sim: Sim): Promise<{ ok: boolean; points: PointCheck[] }> {
  const y = await sim(s);
  const an = y && new Analysis(y.b, y.r);
  const points = h.points.map((p, k) => {
    const got = an && pointValue(an, p);
    return { want: want[k], got, ok: got !== null && Math.abs(got - want[k]) <= Math.max(TOL * Math.abs(want[k]), 0.01) };
  });
  const ok = !!an && s.power && !(s.damaged ?? []).length && (h.works ? h.works(an, s) : points.every((p) => p.ok));
  return { ok, points };
}

/* ---- the assessment ---- */
export interface HuntWork {
  readings: HuntReading[];
  /** hints opened */
  hints: number;
  /** diagnoses given, in order */
  claims: { claim: Claim; verdict: Verdict["kind"] }[];
  /** healthy parts replaced on suspicion */
  swaps: number;
  repaired: boolean;
  /** answers given to the question on the physics, in order */
  answers: number[];
  /** the student asked for the solution */
  revealed: boolean;
}
export const NO_WORK: HuntWork = { readings: [], hints: 0, claims: [], swaps: 0, repaired: false, answers: [], revealed: false };
/** readings that tell something, needed for full marks */
export const ENOUGH = 3;

export interface Score {
  measure: number;
  symptoms: number;
  evidence: number;
  diagnosis: number;
  repair: number;
  physics: number;
  hints: number;
  total: number;
}
export const MAX = { measure: 25, symptoms: 10, evidence: 20, diagnosis: 20, repair: 15, physics: 10 } as const;
export const HINT_COST = 5;

export function assess(h: Hunt, w: HuntWork): Score {
  const rs = w.readings;
  const good = rs.filter((r) => informative(h, r)).length;
  // three telling readings; aimless ones beyond twice as many cost a little
  const measure = Math.round(MAX.measure * Math.min(1, good / ENOUGH) * (rs.length > 2 * Math.max(good, ENOUGH) ? 0.8 : 1));
  const right = rs.filter((r) => markRight(r)).length,
    wrong = rs.filter((r) => markRight(r) === false).length;
  const symptoms = Math.round(MAX.symptoms * Math.min(1, right / ENOUGH) * (right + wrong ? right / (right + wrong) : 0));
  const out = ruledOut(h, rs);
  const evidence = Math.round((MAX.evidence * out.filter(Boolean).length) / out.length);
  const at = w.claims.filter((c) => c.verdict !== "partial").findIndex((c) => c.verdict === "right");
  const diagnosis = w.revealed || at < 0 ? 0 : ([20, 14, 8][at] ?? 4);
  const repair = w.repaired && !w.revealed ? Math.max(0, MAX.repair - 5 * w.swaps) : 0;
  const physics = w.answers[0] === h.ask.right ? MAX.physics : w.answers.includes(h.ask.right) ? 4 : 0;
  const hints = -HINT_COST * Math.max(0, w.hints - 1);
  const total = w.revealed ? 0 : Math.max(0, measure + symptoms + evidence + diagnosis + repair + physics + hints);
  return { measure, symptoms, evidence, diagnosis, repair, physics, hints, total };
}
export { METERS };
