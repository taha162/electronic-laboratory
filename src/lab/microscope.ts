/**
 * What happens inside one part, read from the solution of the circuit it sits in: its operating state,
 * the equations that give it, and what of all this is calculated, derived, only illustrated, or not
 * modelled at all. Pure data; the panel (src/ui/micro) only draws it.
 *
 * Every number comes from the solver's result (analysis.ts) or from the solver's own device equations
 * (src/sim/devices.ts) with the model that part really has. Nothing here is typed in.
 */
import { bjtEval, diodeEval, fetEval, VT } from "@/sim/devices";
import { thermalVoltage, T_NOMINAL } from "@/sim/temperature";
import type { BjtModel, DiodeModel, Element, FetModel } from "@/sim/types";
import type { Analysis, Combo, PartInfo, PartState } from "./analysis";
import { NO_CURRENT } from "./analysis";
import type { L10n } from "./experiments";
import { bjtModel, diodeModel, fetModel } from "./netlist";
import { deviation } from "./realism";
import { celsius, heatOf } from "./thermal";
import { reading, siValue } from "./units";

/** where a number comes from: the solver's solution, or an equation applied to it */
export type Basis = "calc" | "derived";
/** "full": also the internal physics; "two": the two outer levels only; "none": not explained here */
export type Level = "full" | "two" | "none";

export interface Qty {
  id: string;
  /** symbol, in the notation of the equations (V_{BE}) */
  sym: string;
  name: L10n;
  value: number | null;
  unit: string;
  basis: Basis;
  /** the equation behind a derived value */
  eq?: string;
}
export interface Equation {
  id: string;
  name: L10n;
  eq: string;
  /** the same with the numbers of this instant put in */
  used?: string;
  /** what it gives */
  gives?: string;
}
export interface Param {
  sym: string;
  name: L10n;
  value: number;
  unit: string;
}
export interface Region {
  id: string;
  name: L10n;
  why: L10n;
}
export interface Curve {
  x: { sym: string; unit: string; min: number; max: number };
  y: { sym: string; unit: string; min: number; max: number };
  /** `main` is the curve the part is on now */
  lines: { name: string; main: boolean; pts: [number, number][] }[];
  /** the way the operating point goes during one period */
  locus: [number, number][] | null;
  op: [number, number] | null;
}
export interface Wave {
  sym: string;
  unit: string;
  w: Float64Array;
}
/** drivers of the drawing, all 0..1 (or signed) and QUALITATIVE: none of them is a physical size */
export interface Shape {
  /** width of the depletion region between its narrowest and its widest */
  dep: number;
  /** the same for the second junction (collector-base) */
  dep2: number;
  /** how much current flows, on a logarithmic scale, with its sign */
  flow: number;
  /** base current likewise */
  flow2: number;
  /** how far the channel is open at the source end, and how much of that is left at the drain end */
  open: number;
  taper: number;
}
export interface View {
  id: string;
  label: string;
  kind: PartInfo["kind"];
  /** type number or value as printed */
  type: string;
  level: Level;
  state: PartState;
  /** an operating point exists: every voltage across the part is defined */
  known: boolean;
  /** the circuit changes with time, so the values are those of one instant */
  ac: boolean;
  /** the instant, 0..1 of the period */
  phase: number;
  period: number;
  rows: Qty[];
  region: Region | null;
  /** share of the period spent in each region */
  shares: { id: string; name: L10n; share: number }[];
  eqs: Equation[];
  params: Param[];
  curve: Curve | null;
  waves: Wave[];
  shape: Shape;
  /** something about this state that the student should know */
  warn: L10n | null;
}

const l = (en: string, ar: string): L10n => ({ en, ar });
const FULL = new Set(["D", "Z", "LED", "NPN", "PNP", "NJF", "NMOS"]);
const TWO = new Set(["R", "RV", "POT", "VR", "C", "CP", "L"]);
export const levelOfPart = (kind: string): Level => (FULL.has(kind) ? "full" : TWO.has(kind) ? "two" : "none");

/* ---------------------------------------------------------------- */
/* numbers as text                                                    */
/* ---------------------------------------------------------------- */
const PREFIX: [number, string][] = [[1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"]];
/** any quantity with its unit; very small ones as a power of ten (in the notation of Eq) */
export function show(x: number | null, unit: string): string {
  if (x === null || !Number.isFinite(x)) return "—";
  if (unit === "V" || unit === "W" || (unit === "A" && (x === 0 || Math.abs(x) >= 1e-12))) return reading(x, unit as "V" | "A" | "W");
  const a = Math.abs(x),
    minus = x < 0 ? "−" : "";
  if (unit === "" || unit === "°C" || unit === "1/V" || unit === "%") return `${minus}${+a.toPrecision(3)}${unit ? ` ${unit}` : ""}`;
  if (a === 0) return `0 ${unit}`;
  if (unit === "A" || a < 0.9995e-12) {
    const e = Math.floor(Math.log10(a));
    return `${minus}${(a / 10 ** e).toFixed(1)}×10^{${e < 0 ? "−" : ""}${Math.abs(e)}} ${unit}`;
  }
  const [k, p] = PREFIX.find(([s]) => a >= s * 0.9995) ?? PREFIX[PREFIX.length - 1];
  return `${minus}${+(a / k).toPrecision(3)} ${p}${unit}`;
}
/** a voltage inside an exponent needs more digits than one that is read */
const fine = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(4)}`;

/* ---------------------------------------------------------------- */
/* signals of the part                                                */
/* ---------------------------------------------------------------- */
interface Sig {
  mean: number;
  w: Float64Array | null;
}
const flat = (x: number): Sig => ({ mean: x, w: null });
function volt(an: Analysis, p: PartInfo, i: number, j: number): Sig | null {
  const [a, b] = [an.nets.get(p.pins[i].net)!, an.nets.get(p.pins[j].net)!];
  const s = an.between(a, b);
  if (!s) return null;
  if (a.id === b.id) return flat(0);
  const [wa, wb] = [an.netWave(a), an.netWave(b)];
  return { mean: s.mean, w: an.period && wa && wb ? wa.map((x, k) => x - wb[k]) : null };
}
const amp = (an: Analysis, c: Combo): Sig => ({ mean: an.current(c).mean, w: an.period ? an.comboWave(c) : null });
const neg = (c: Combo): Combo => c.map(([b, x]) => [b, -x]);
const val = (s: Sig, k: number) => (s.w ? s.w[k] : s.mean);

/** the model the part has in the solved circuit: Real Lab deviations and hypothetical changes included */
export function modelOf(an: Analysis, p: PartInfo): DiodeModel | BjtModel | FetModel | null {
  const e = an.built.circuit.elements.find((x) => x.id === p.id) as Element | undefined;
  if (e && "m" in e && e.t !== "OA") return e.m;
  if (!p.def) return null;
  const dev = deviation(an.built.mode, an.mod.id, p.id, p.def);
  if (p.kind === "D" || p.kind === "Z" || p.kind === "LED") return diodeModel(p.def, dev);
  if (p.kind === "NPN" || p.kind === "PNP") return bjtModel(p.def, dev);
  if (p.kind === "NJF" || p.kind === "NMOS") return fetModel(p.def, dev);
  return null;
}

/* ---------------------------------------------------------------- */
/* operating regions                                                  */
/* ---------------------------------------------------------------- */
const R = {
  zero: { id: "zero", name: l("No bias", "بلا انحياز"), why: l("There is no voltage across it, so nothing drives a current.", "لا جهد على طرفيه، فلا شيء يدفع تيارًا.") },
  forward: { id: "forward", name: l("Forward bias, conducting", "انحياز أمامي، موصل"), why: l("The anode is positive enough against the cathode: the barrier is low and carriers cross the junction.", "الأنود موجب بما يكفي بالنسبة إلى الكاثود: الحاجز منخفض فتعبر الحاملات الوصلة.") },
  weak: { id: "weak", name: l("Forward bias, below the knee", "انحياز أمامي تحت الركبة"), why: l("The anode is positive, but by too little: less than 0.1 µA crosses the barrier.", "الأنود موجب لكن بقدر قليل: يعبر الحاجز أقل من 0.1 µA.") },
  reverse: { id: "reverse", name: l("Reverse bias, blocking", "انحياز عكسي، غير موصل"), why: l("The cathode is positive against the anode: the barrier is higher, and only a tiny leakage is left.", "الكاثود موجب بالنسبة إلى الأنود: الحاجز أعلى، ولا يبقى إلا تسرب ضئيل.") },
  breakdown: { id: "breakdown", name: l("Reverse breakdown, regulating", "انهيار عكسي، ينظم الجهد"), why: l("The reverse voltage has reached V_Z. The current rises steeply while the voltage hardly changes: this is where a Zener works.", "بلغ الجهد العكسي V_Z. يرتفع التيار بشدة والجهد لا يكاد يتغير: هنا يعمل الزينر.") },
  cutoff: { id: "cutoff", name: l("Cut-off", "القطع"), why: l("The base-emitter junction lets less than 0.1 µA through, so the collector carries practically nothing.", "وصلة القاعدة-الباعث تمرر أقل من 0.1 µA، فلا يحمل الجامع عمليًا أي تيار.") },
  active: { id: "active", name: l("Forward-active", "المنطقة الفعالة"), why: l("The base-emitter junction conducts and the collector junction is not forward-biased enough to matter: the collector current follows β·I_B.", "وصلة القاعدة-الباعث موصلة، ووصلة الجامع ليست منحازة أماميًا بما يؤثر: تيار الجامع يتبع β·I_B.") },
  sat: { id: "sat", name: l("Saturation", "التشبع"), why: l("The collector junction conducts forward too. The circuit cannot give β·I_B any more, so I_C/I_B is below β and V_CE is small.", "وصلة الجامع موصلة أماميًا أيضًا. لم تعد الدائرة تعطي β·I_B، فتكون I_C/I_B أقل من β ويكون V_CE صغيرًا.") },
  inverse: { id: "inverse", name: l("Reverse-active", "الفعالة المعكوسة"), why: l("The collector junction conducts and the emitter junction does not: the transistor is used backwards, with a very small gain.", "وصلة الجامع موصلة ووصلة الباعث غير موصلة: الترانزستور مستعمل بالمقلوب وكسبه صغير جدًا.") },
  fetOff: { id: "cutoff", name: l("Cut-off", "القطع"), why: l("The gate voltage leaves no channel between source and drain.", "جهد البوابة لا يترك قناة بين المنبع والمصرف.") },
  ohmic: { id: "ohmic", name: l("Ohmic (triode) region", "المنطقة الأومية"), why: l("V_DS is smaller than the overdrive voltage: the channel is open all the way and behaves like a resistor set by the gate.", "V_DS أصغر من جهد القيادة الزائد: القناة مفتوحة على طولها وتتصرف كمقاومة تضبطها البوابة.") },
  pinch: { id: "sat", name: l("Saturation (pinch-off)", "التشبع (الاختناق)"), why: l("V_DS is at least the overdrive voltage: the channel is pinched off at the drain end, and the gate alone sets the current.", "V_DS لا يقل عن جهد القيادة الزائد: القناة مختنقة عند طرف المصرف، والبوابة وحدها تحدد التيار.") },
  swapped: { id: "swapped", name: l("Drain below source", "المصرف أدنى من المنبع"), why: l("V_DS is negative: in this symmetrical model drain and source change roles.", "V_DS سالب: في هذا النموذج المتناظر يتبادل المصرف والمنبع الدورين.") },
} satisfies Record<string, Region>;
export const REGIONS: Record<string, Region> = R;

export function diodeRegion(m: DiodeModel, v: number, i: number): Region {
  if (Math.abs(v) < 1e-3) return R.zero;
  if (v > 0) return i >= NO_CURRENT ? R.forward : R.weak;
  return m.bv && -i >= NO_CURRENT ? R.breakdown : R.reverse;
}
/** voltages in the frame of an NPN */
export function bjtRegion(m: BjtModel, vbe: number, vbc: number): Region {
  const { ic, ib, If, Ir } = bjtEval(m, vbe, vbc);
  if (If < NO_CURRENT) return Ir < NO_CURRENT ? R.cutoff : R.inverse;
  // in the active region the collector carries β·I_B, with the Early effect; 10 % less counts as saturated
  return ic < 0.9 * m.bf * ib * Math.max(1 - vbc / m.vaf, 0.05) ? R.sat : R.active;
}
export function fetRegion(m: FetModel, vgs: number, vds: number): Region {
  if (vds < -1e-3) return vgs - vds > m.vto ? R.swapped : R.fetOff;
  if (vgs <= m.vto) return R.fetOff;
  return vds < vgs - m.vto ? R.ohmic : R.pinch;
}

/* ---------------------------------------------------------------- */
/* curves                                                             */
/* ---------------------------------------------------------------- */
const steps = (n: number) => Array.from({ length: n + 1 }, (_, k) => k / n);
/** a round number at or above x */
export function roundUp(x: number): number {
  const p = 10 ** Math.floor(Math.log10(x));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((s) => s >= x * 0.9999)!;
}
const peak = (s: Sig) => (s.w ? s.w.reduce((a, x) => Math.max(a, Math.abs(x)), 0) : Math.abs(s.mean));
const low = (s: Sig) => (s.w ? s.w.reduce((a, x) => Math.min(a, x), Infinity) : s.mean);

function diodeCurve(m: DiodeModel, v: Sig, i: Sig, k: number): Curve {
  const top = roundUp(Math.max(peak(i) * 1.15, 1e-3));
  const nvt = m.n * VT;
  // the current is chosen and the voltage follows: an even spacing along the steep parts
  const up = steps(60).map((x): [number, number] => ((y) => [nvt * Math.log(y / m.is + 1), y])(x * x * top));
  const down = m.bv ? steps(60).map((x): [number, number] => ((y) => [-(m.bv! + VT * Math.log(y / (m.ibv ?? 1e-3))), -y])(Math.max(x * x * top, 1e-9))) : [];
  const left = m.bv ? -roundUp(m.bv * 1.1) : -Math.max(roundUp(Math.max(-low(v), 0.1) * 1.05), 1);
  const flatPart: [number, number][] = [[m.bv ? down[0][0] : left, diodeEval(m.bv ? down[0][0] : left, { ...m, bv: undefined }).i]];
  return {
    x: { sym: "V_{AK}", unit: "V", min: left, max: Math.max(roundUp(up[60][0] * 1.1), 1) },
    y: { sym: "I", unit: "A", min: m.bv ? -top : -top * 0.1, max: top },
    lines: [{ name: "", main: true, pts: [...down.reverse(), ...flatPart, ...up] }],
    locus: v.w && i.w ? Array.from(v.w, (x, j): [number, number] => [x, i.w![j]]) : null,
    op: [val(v, k), val(i, k)],
  };
}

/** collector current at a constant base current (NPN frame), from the solver's equations solved for V_BE */
export function icAt(m: BjtModel, ib: number, vce: number): number {
  const vt = m.nf * VT;
  const a = m.is / m.bf,
    b = m.is / m.br;
  const vbe = vt * Math.log((ib + a + b) / (a + b * Math.exp(-vce / vt)));
  return bjtEval(m, vbe, vbe - vce).ic;
}
function bjtCurve(m: BjtModel, vce: Sig, ic: Sig, ib: Sig, k: number): Curve {
  const s = m.polarity;
  const [x0, y0, b0] = [s * val(vce, k), s * val(ic, k), s * val(ib, k)];
  const on = b0 >= NO_CURRENT;
  const xm = roundUp(Math.max(peak(vce) * 1.1, 1));
  const main = on ? b0 : 0;
  const others = on ? [0.5, 1.5].map((q) => q * b0) : [1e-5, 2e-5, 3e-5];
  const pts = (b: number) => steps(80).map((q): [number, number] => ((x) => [x, b ? icAt(m, b, x) : 0])(q * q * xm));
  const lines = [main, ...others].map((b, j) => ({ name: `I_B = ${show(b, "A")}`, main: !j, pts: pts(b) }));
  const top = roundUp(Math.max(...lines.map((q) => q.pts[80][1]), peak(ic), 1e-6) * 1.05);
  return {
    x: { sym: s > 0 ? "V_{CE}" : "|V_{CE}|", unit: "V", min: 0, max: xm },
    y: { sym: s > 0 ? "I_C" : "|I_C|", unit: "A", min: 0, max: top },
    lines,
    locus: vce.w && ic.w ? Array.from(vce.w, (x, j): [number, number] => [s * x, s * ic.w![j]]) : null,
    op: [x0, y0],
  };
}
function fetCurve(m: FetModel, vgs: Sig, vds: Sig, id: Sig, k: number): Curve {
  const g0 = val(vgs, k);
  const xm = roundUp(Math.max(peak(vds) * 1.1, 5));
  const std = m.jfet ? [0, 0.25, 0.5].map((q) => q * m.vto) : [1, 2, 3].map((q) => m.vto + q);
  const others = std.filter((g) => Math.abs(g - g0) > 0.12 * Math.abs(m.vto));
  const pts = (g: number) => steps(60).map((q): [number, number] => ((x) => [x, fetEval(m, g, x).id])(q * q * xm));
  const lines = [g0, ...others].map((g, j) => ({ name: `V_{GS} = ${show(g, "V")}`, main: !j, pts: pts(g) }));
  const top = roundUp(Math.max(...lines.map((q) => q.pts[60][1]), peak(id), 1e-4) * 1.05);
  return {
    x: { sym: "V_{DS}", unit: "V", min: Math.min(0, low(vds)), max: xm },
    y: { sym: "I_D", unit: "A", min: Math.min(0, low(id)), max: top },
    lines,
    locus: vds.w && id.w ? Array.from(vds.w, (x, j): [number, number] => [x, id.w![j]]) : null,
    op: [val(vds, k), val(id, k)],
  };
}
function ohmCurve(r: number, v: Sig, i: Sig, k: number): Curve {
  const xm = roundUp(Math.max(peak(v) * 1.15, 1e-3));
  const lo = low(v) < -1e-9 ? -xm : 0;
  return {
    x: { sym: "V", unit: "V", min: lo, max: xm },
    y: { sym: "I", unit: "A", min: lo / r, max: xm / r },
    lines: [{ name: "", main: true, pts: [[lo, lo / r], [xm, xm / r]] }],
    locus: v.w && i.w ? Array.from(v.w, (x, j): [number, number] => [x, i.w![j]]) : null,
    op: [val(v, k), val(i, k)],
  };
}

/* ---------------------------------------------------------------- */
/* one part                                                           */
/* ---------------------------------------------------------------- */
const N = {
  V: l("Voltage across it", "الجهد على طرفيه"),
  I: l("Current through it", "التيار المار فيه"),
  P: l("Power it turns into heat", "القدرة التي يحولها إلى حرارة"),
  Pnow: l("Power at this instant", "القدرة في هذه اللحظة"),
  Pmean: l("Mean power over a period", "متوسط القدرة خلال دورة"),
};
const unitless = (x: number) => +x.toPrecision(3);
/** log scale from 0.1 µA (0) to 10 mA (1) */
const strength = (i: number) => Math.sign(i) * Math.min(Math.max(Math.log10(Math.abs(i) / NO_CURRENT + 1e-30) / 5, 0), 1);
/** qualitative width of a depletion region: narrow forward, wide reverse; no doping is known */
const width = (v: number) => Math.min(Math.max((Math.sqrt(Math.max(1 - v / 0.8, 0.02)) - 0.14) / 2.6, 0), 1);

export interface Extra {
  /** the instant to look at, 0..1; null = where the part's current is largest */
  phase?: number | null;
  /** thermal state from heat.ts: share of the rated temperature rise */
  heat?: number;
  /** junction temperature assumed for a hypothetical run (°C) */
  temp?: number;
}

export function inspectPart(an: Analysis, id: string, x: Extra = {}): View | null {
  const p = an.parts.get(id);
  if (!p) return null;
  const level = levelOfPart(p.kind);
  const view: View = {
    id,
    label: p.label,
    kind: p.kind,
    type: p.kind === "LED" || p.kind === "NMOS" ? "" : p.value || (p.def ? siValue(p.def) : ""),
    level,
    state: p.state,
    known: false,
    ac: false,
    phase: 0,
    period: an.period,
    rows: [],
    region: null,
    shares: [],
    eqs: [],
    params: [],
    curve: null,
    waves: [],
    warn: null,
    shape: { dep: width(0), dep2: width(0), flow: 0, flow2: 0, open: 0, taper: 1 },
  };
  if (level === "none") return view;
  const m = modelOf(an, p);
  if (m) view.params = paramsOf(p, m, x.temp);
  // a burnt part is an open circuit: it has no state of its own any more
  if (p.state === "burnt") return view;

  // the solver keeps V_T and carries another temperature in n·V_T: taken apart here for the reader
  const vt = thermalVoltage(x.temp ?? T_NOMINAL);
  const bjt = p.kind === "NPN" || p.kind === "PNP",
    fet = p.kind === "NJF" || p.kind === "NMOS";
  const lead = amp(an, p.pins[0].into);
  const sigs: { sym: string; name: L10n; unit: string; s: Sig | null }[] = bjt
    ? [
        { sym: "V_{BE}", name: l("Base above emitter", "القاعدة فوق الباعث"), unit: "V", s: volt(an, p, 1, 2) },
        { sym: "V_{CE}", name: l("Collector above emitter", "الجامع فوق الباعث"), unit: "V", s: volt(an, p, 0, 2) },
        { sym: "V_{BC}", name: l("Base above collector", "القاعدة فوق الجامع"), unit: "V", s: volt(an, p, 1, 0) },
        { sym: "I_C", name: l("Into the collector", "الداخل إلى الجامع"), unit: "A", s: lead },
        { sym: "I_B", name: l("Into the base", "الداخل إلى القاعدة"), unit: "A", s: amp(an, p.pins[1].into) },
        { sym: "I_E", name: l("Out of the emitter", "الخارج من الباعث"), unit: "A", s: amp(an, neg(p.pins[2].into)) },
      ]
    : fet
      ? [
          { sym: "V_{GS}", name: l("Gate above source", "البوابة فوق المنبع"), unit: "V", s: volt(an, p, 1, 2) },
          { sym: "V_{DS}", name: l("Drain above source", "المصرف فوق المنبع"), unit: "V", s: volt(an, p, 0, 2) },
          { sym: "I_D", name: l("Into the drain", "الداخل إلى المصرف"), unit: "A", s: lead },
          { sym: "I_G", name: l("Into the gate", "الداخل إلى البوابة"), unit: "A", s: amp(an, p.pins[1].into) },
        ]
      : p.pins.length === 3
        ? [
            { sym: "V_{AB}", name: l("A above B", "A فوق B"), unit: "V", s: volt(an, p, 0, 1) },
            { sym: "V_{BC}", name: l("B above C", "B فوق C"), unit: "V", s: volt(an, p, 1, 2) },
            { sym: "I_A", name: l("Into A", "الداخل إلى A"), unit: "A", s: lead },
            { sym: "I_C", name: l("Out of C", "الخارج من C"), unit: "A", s: amp(an, neg(p.pins[2].into)) },
          ]
        : [
            { sym: level === "full" ? "V_{AK}" : "V", name: level === "full" ? l("Anode above cathode", "الأنود فوق الكاثود") : N.V, unit: "V", s: volt(an, p, 0, 1) },
            { sym: "I", name: level === "full" ? l("From anode to cathode", "من الأنود إلى الكاثود") : N.I, unit: "A", s: lead },
          ];
  const S = sigs.map((q) => q.s);
  view.known = S.every(Boolean);
  view.ac = S.some((s) => s?.w && s.w.some((y) => Math.abs(y - s.w![0]) > 1e-6));
  // the instant shown: chosen, or where the part carries most
  const main = bjt ? S[3]! : fet ? S[2]! : p.pins.length === 3 ? S[2]! : S[1]!;
  let k = 0;
  if (view.ac && an.points) {
    if (x.phase != null) k = Math.floor((((x.phase % 1) + 1) % 1) * an.points) % an.points;
    else if (main.w) main.w.forEach((y, j) => Math.abs(y) > Math.abs(main.w![k]) && (k = j));
    view.phase = k / an.points;
  }
  view.rows = sigs.map((q) => ({ id: q.sym, sym: q.sym, name: q.name, unit: q.unit, value: q.s ? val(q.s, k) : null, basis: "calc" }));
  if (view.ac) view.waves = sigs.filter((q) => q.s?.w && (q.sym !== "I_E" && q.sym !== "V_{BC}")).map((q) => ({ sym: q.sym, unit: q.unit, w: q.s!.w! }));
  const mean = an.power(p);
  if (!["C", "CP", "L"].includes(p.kind) && mean !== null) view.rows.push({ id: "P", sym: "P", name: view.ac ? N.Pmean : N.P, unit: "W", value: mean, basis: "calc" });
  const heat = p.def ? heatOf(p.def) : null;
  const warm = heat && x.heat !== undefined ? celsius(heat, x.heat) : null;
  if (warm !== null) view.rows.push({ id: "T", sym: "T", name: l("Its estimated temperature (it does not act on the values here)", "حرارته المقدرة (لا تؤثر في القيم هنا)"), unit: "°C", value: Math.round(warm), basis: "derived" });
  if (!view.known) return view;
  const at = (n: number) => val(S[n]!, k);
  const shares = (f: (j: number) => Region) => {
    if (!view.ac) return;
    const n = new Map<string, { id: string; name: L10n; share: number }>();
    for (let j = 0; j < an.points; j++) {
      const r = f(j);
      const e = n.get(r.id) ?? { id: r.id, name: r.name, share: 0 };
      e.share += 1 / an.points;
      n.set(r.id, e);
    }
    view.shares = [...n.values()].sort((a, b) => b.share - a.share);
  };
  const derived = (idq: string, sym: string, name: L10n, value: number, unit: string, eq: string) => Number.isFinite(value) && view.rows.push({ id: idq, sym, name, value, unit, basis: "derived", eq });

  if (p.kind === "D" || p.kind === "Z" || p.kind === "LED") {
    const d = m as DiodeModel;
    const [v, i] = [at(0), at(1)];
    view.region = diodeRegion(d, v, i);
    shares((j) => diodeRegion(d, S[0]!.w![j], S[1]!.w![j]));
    const g = diodeEval(v, d);
    if (view.region.id === "forward" || view.region.id === "breakdown") {
      derived("rs", "R_{DC}", l("Voltage divided by current here", "الجهد على التيار هنا"), v / i, "Ω", "R_{DC} = V_{AK}/I");
      derived("rd", view.region.id === "breakdown" ? "r_z" : "r_d", l("Resistance for a small change", "المقاومة لتغير صغير"), 1 / g.g, "Ω", view.region.id === "breakdown" ? "r_z = V_T/|I|" : "r_d = n·V_T/I");
    }
    if (view.region.id === "breakdown")
      view.eqs.push({ id: "zener", name: l("Breakdown in this model", "الانهيار في هذا النموذج"), eq: "I = −I_{ZT}·e^{(−V_{AK} − V_Z)/V_T}", used: `−${show(d.ibv ?? 1e-3, "A")}·e^{(${fine(-v)} − ${fine(d.bv!)})/${VT.toFixed(4)}}`, gives: show(g.i, "A") });
    else
      view.eqs.push({ id: "shockley", name: l("Shockley's diode equation", "معادلة شوكلي للدايود"), eq: "I = I_S·(e^{V_{AK}/(n·V_T)} − 1)".replace("{V_{AK}/(n·V_T)}", "{V_AK/(n·V_T)}"), used: `${show(d.is, "A")}·(e^{${fine(v)}/(${unitless((d.n * VT) / vt)}·${vt.toFixed(5)})} − 1)`, gives: show(g.i, "A") });
    if (Math.abs(i) >= NO_CURRENT) view.eqs.push({ id: "power", name: view.ac ? N.Pnow : N.P, eq: "P = V_{AK}·I", used: `${show(v, "V")} × ${show(i, "A")}`, gives: show(v * i, "W") });
    view.curve = diodeCurve(d, S[0]!, S[1]!, k);
    view.shape = { ...view.shape, dep: width(v), flow: strength(i) };
  } else if (bjt) {
    const q = m as BjtModel,
      s = q.polarity;
    const [vbe, vce, vbc, ic, ib] = [0, 1, 2, 3, 4].map(at);
    view.region = bjtRegion(q, s * vbe, s * vbc);
    shares((j) => bjtRegion(q, s * S[0]!.w![j], s * S[2]!.w![j]));
    const [IC, IB, VBE, VCB] = [s * ic, s * ib, s * vbe, -s * vbc];
    const abs = s > 0 ? (y: string) => y : (y: string) => `|${y}|`;
    const rid = view.region.id;
    if (rid === "active" || rid === "sat") {
      derived("beta", "I_C/I_B", rid === "sat" ? l("Current ratio now, below β", "نسبة التيارين الآن، أقل من β") : l("Current gain at this point", "كسب التيار عند هذه النقطة"), IC / IB, "", "β_{DC} = I_C/I_B");
      view.eqs.push({ id: "junction", name: l("The base-emitter junction sets the current", "وصلة القاعدة-الباعث تحدد التيار"), eq: `${abs("I_C")} ${rid === "sat" ? "<" : "="} I_S·e^{V_BE/V_T}·(1 + V_CB/V_A)`.replace("(1 + V_CB/V_A)", "(1 + V_{CB}/V_A)"), used: `${show(q.is, "A")}·e^{${fine(VBE)}/${vt.toFixed(5)}}·(1 ${VCB < 0 ? "−" : "+"} ${Math.abs(VCB).toFixed(2)}/${unitless(q.vaf)})`, gives: `${rid === "sat" ? `${show(q.is * (Math.exp(VBE / (q.nf * VT)) - 1) * (1 + VCB / q.vaf), "A")} > ` : ""}${show(IC, "A")}` });
    }
    if (rid === "active") {
      derived("gm", "g_m", l("Transconductance: change of I_C per change of V_BE", "الموصلية التبادلية: تغير I_C لكل تغير في V_BE"), IC / (q.nf * VT), "S", "g_m = I_C/V_T");
      derived("rpi", "r_π", l("Input resistance of the base for a small signal", "مقاومة دخل القاعدة للإشارة الصغيرة"), (q.nf * VT) / IB, "Ω", "r_π = V_T/I_B");
      derived("ro", "r_o", l("Output resistance (Early effect)", "مقاومة الخرج (تأثير إيرلي)"), (q.vaf + VCB) / IC, "Ω", "r_o = (V_A + V_{CB})/I_C");
      view.eqs.push({ id: "gain", name: l("The collector follows the base", "الجامع يتبع القاعدة"), eq: `${abs("I_C")} = β·${abs("I_B")}·(1 + V_{CB}/V_A)`, used: `${unitless(q.bf)} × ${show(IB, "A")} × (1 ${VCB < 0 ? "−" : "+"} ${Math.abs(VCB).toFixed(2)}/${unitless(q.vaf)})`, gives: show(q.bf * IB * (1 + VCB / q.vaf), "A") });
    }
    if (rid === "sat") view.eqs.push({ id: "satgain", name: l("The test for saturation", "اختبار التشبع"), eq: "I_C/I_B < β", used: `${show(IC, "A")} / ${show(IB, "A")}`, gives: `${unitless(IC / IB)} < ${unitless(q.bf)}` });
    if (rid === "cutoff") view.eqs.push({ id: "junction", name: l("The base-emitter junction sets the current", "وصلة القاعدة-الباعث تحدد التيار"), eq: `${abs("I_C")} = I_S·(e^{V_BE/V_T} − 1)`, used: `${show(q.is, "A")}·(e^{${fine(VBE)}/${vt.toFixed(5)}} − 1)`, gives: show(q.is * (Math.exp(Math.min(VBE / (q.nf * VT), 80)) - 1), "A") });
    view.eqs.push({ id: "kcl", name: l("The three currents add up", "التيارات الثلاثة تتجمع"), eq: "I_E = I_C + I_B", used: `${show(ic, "A")} + ${ib < 0 ? `(${show(ib, "A")})` : show(ib, "A")}`, gives: show(ic + ib, "A") });
    view.eqs.push({ id: "power", name: view.ac ? N.Pnow : N.P, eq: "P = V_{CE}·I_C + V_{BE}·I_B", used: `${show(vce, "V")} × ${show(ic, "A")} + ${show(vbe, "V")} × ${show(ib, "A")}`, gives: show(vce * ic + vbe * ib, "W") });
    view.curve = bjtCurve(q, S[1]!, S[3]!, S[4]!, k);
    view.shape = { ...view.shape, dep: width(VBE), dep2: width(-VCB), flow: strength(IC), flow2: strength(IB) };
  } else if (fet) {
    const f = m as FetModel;
    const [vgs, vds, id0, ig] = [0, 1, 2, 3].map(at);
    view.region = fetRegion(f, vgs, vds);
    shares((j) => fetRegion(f, S[0]!.w![j], S[1]!.w![j]));
    const rid = view.region.id;
    const e = fetEval(f, vgs, vds);
    const vov = vgs - f.vto;
    const off = f.jfet ? "V_{GS(off)}" : "V_{th}";
    if (rid === "ohmic" || rid === "sat") {
      derived("vov", "V_{ov}", l("Overdrive: how far the gate is beyond the threshold", "جهد القيادة الزائد: كم تجاوزت البوابة العتبة"), vov, "V", `V_{ov} = V_{GS} − ${off}`);
      derived("gm", "g_m", l("Transconductance: change of I_D per change of V_GS", "الموصلية التبادلية: تغير I_D لكل تغير في V_GS"), e.gg, "S", rid === "sat" ? (f.jfet ? "g_m = 2·I_D/V_{ov}" : "g_m = 2·I_D/V_{ov}") : "g_m = 2·K·V_{DS}·(1 + λ·V_{DS})");
      derived("rds", "r_{ds}", rid === "ohmic" ? l("Resistance of the channel for a small change", "مقاومة القناة لتغير صغير") : l("Output resistance", "مقاومة الخرج"), 1 / e.gd, "Ω", "r_{ds} = ΔV_{DS}/ΔI_D");
    }
    const lam = `(1 + ${f.lambda}·${vds.toFixed(2)})`;
    if (rid === "sat")
      view.eqs.push(
        f.jfet
          ? { id: "square", name: l("The square law", "القانون التربيعي"), eq: "I_D = I_{DSS}·(1 − V_{GS}/V_{GS(off)})^2·(1 + λ·V_{DS})", used: `${show(f.beta * f.vto ** 2, "A")}·(1 − ${vgs < 0 ? "(" : ""}${fine(vgs)}${vgs < 0 ? ")" : ""}/(${fine(f.vto)}))^2·${lam}`, gives: show(e.id, "A") }
          : { id: "square", name: l("The square law", "القانون التربيعي"), eq: "I_D = K·(V_{GS} − V_{th})^2·(1 + λ·V_{DS})", used: `${show(f.beta * 1e3, "")} mA/V^2·(${vgs.toFixed(3)} − ${unitless(f.vto)})^2·${lam}`, gives: show(e.id, "A") },
      );
    if (rid === "ohmic") view.eqs.push({ id: "triode", name: l("The channel as a resistor", "القناة كمقاومة"), eq: `I_D = K·(2·V_{ov}·V_{DS} − V_{DS}^2)·(1 + λ·V_{DS})`, used: `${unitless(f.beta * 1e3)} mA/V^2·(2·${vov.toFixed(3)}·${vds.toFixed(3)} − ${vds.toFixed(3)}^2)·${lam}`, gives: show(e.id, "A") });
    view.eqs.push({ id: "border", name: l("Which region it is in", "في أي منطقة هو"), eq: rid === "cutoff" ? `V_{GS} ≤ ${off}` : rid === "ohmic" ? "V_{DS} < V_{ov}" : rid === "sat" ? "V_{DS} ≥ V_{ov}" : "V_{DS} < 0", used: rid === "cutoff" ? `${show(vgs, "V")} ≤ ${show(f.vto, "V")}` : rid === "swapped" ? show(vds, "V") : `${show(vds, "V")} ${rid === "ohmic" ? "<" : "≥"} ${show(vov, "V")}` });
    view.eqs.push({ id: "power", name: view.ac ? N.Pnow : N.P, eq: "P = V_{DS}·I_D", used: `${show(vds, "V")} × ${show(id0, "A")}`, gives: show(vds * id0, "W") });
    view.curve = fetCurve(f, S[0]!, S[1]!, S[2]!, k);
    if (f.jfet && Math.abs(ig) >= NO_CURRENT) view.warn = l("The gate junction conducts: the gate is too positive, and the square law alone no longer describes the part.", "وصلة البوابة موصلة: البوابة موجبة أكثر مما يجب، ولم يعد القانون التربيعي وحده يصف القطعة.");
    const full = f.jfet ? -f.vto : 3;
    view.shape = { ...view.shape, flow: strength(id0), flow2: strength(ig), open: vov > 0 ? Math.min(0.12 + 0.88 * (vov / full), 1) : 0, taper: vov > 0 ? Math.min(Math.max(1 - vds / vov, 0), 1) : 0 };
  } else passive(an, p, view, S as Sig[], k);
  return view;
}

function passive(an: Analysis, p: PartInfo, view: View, S: Sig[], k: number) {
  const els = an.built.circuit.elements;
  const of = <T extends Element["t"]>(id: string, t: T) => els.find((e): e is Extract<Element, { t: T }> => e.id === id && e.t === t);
  const v = val(S[0], k),
    i = val(S[1], k);
  const f = an.period ? 1 / an.period : 0;
  if (p.pins.length === 3) {
    const [ab, bc] = [of(`${p.id}.ab`, "R"), of(`${p.id}.bc`, "R")];
    const param = (sym: string, r: number, name: L10n) => view.params.push({ sym, name, value: r, unit: "Ω" });
    if (ab) param("R_{AB}", ab.r, l("Between A and the wiper", "بين A والمنزلق"));
    if (bc) param("R_{BC}", bc.r, l("Between the wiper and C", "بين المنزلق و C"));
    const [vab, vbc] = [v, i];
    if (ab) view.eqs.push({ id: "ohm", name: l("Ohm's law for each side", "قانون أوم لكل جهة"), eq: "V_{AB} = I_A·R_{AB}", used: `${show(vab / ab.r, "A")} × ${show(ab.r, "Ω")}`, gives: show(vab, "V") });
    if (bc) view.eqs.push({ id: "ohm2", name: l("Ohm's law for each side", "قانون أوم لكل جهة"), eq: "V_{BC} = I_C·R_{BC}", used: `${show(vbc / bc.r, "A")} × ${show(bc.r, "Ω")}`, gives: show(vbc, "V") });
    return;
  }
  const r = of(p.id, "R"),
    c = of(p.id, "C"),
    ind = of(p.id, "L");
  if (r) {
    view.params = [{ sym: "R", name: l("Resistance in the circuit", "المقاومة في الدائرة"), value: r.r, unit: "Ω" }];
    view.eqs.push({ id: "ohm", name: l("Ohm's law", "قانون أوم"), eq: "I = V/R", used: `${show(v, "V")} / ${show(r.r, "Ω")}`, gives: show(v / r.r, "A") });
    view.eqs.push({ id: "power", name: view.ac ? N.Pnow : N.P, eq: "P = V^2/R", used: `(${show(v, "V")})^2 / ${show(r.r, "Ω")}`, gives: show((v * v) / r.r, "W") });
    view.curve = ohmCurve(r.r, S[0], S[1], k);
  } else if (c) {
    if (p.kind === "CP" && v < -0.5) view.warn = l("The voltage is the wrong way round for an electrolytic capacitor. A real one would leak, heat up and may burst; the simulator does not represent this.", "الجهد معكوس بالنسبة إلى متسعة كيميائية. المتسعة الحقيقية ستسرب وتسخن وقد تنفجر؛ المحاكي لا يمثل ذلك.");
    view.params = [{ sym: "C", name: l("Capacitance in the circuit", "السعة في الدائرة"), value: c.c, unit: "F" }];
    view.rows.push({ id: "q", sym: "Q", name: l("Charge it holds", "الشحنة التي يخزنها"), value: c.c * v, unit: "C", basis: "derived", eq: "Q = C·V" });
    view.rows.push({ id: "e", sym: "W", name: l("Energy it holds", "الطاقة التي يخزنها"), value: 0.5 * c.c * v * v, unit: "J", basis: "derived", eq: "W = ½·C·V^2" });
    if (view.ac) {
      view.rows.push({ id: "x", sym: "X_C", name: l(`Reactance at ${unitless(f)} Hz`, `المفاعلة عند \u2066${unitless(f)} Hz\u2069`), value: 1 / (2 * Math.PI * f * c.c), unit: "Ω", basis: "derived", eq: "X_C = 1/(2π·f·C)" });
      const s = slope(S[0].w!, k, an.period);
      view.eqs.push({ id: "cap", name: l("Current needs a changing voltage", "التيار يحتاج جهدًا متغيرًا"), eq: "I = C·ΔV/Δt", used: `${show(c.c, "F")} × ${show(s, "V")}/s`, gives: show(c.c * s, "A") });
    } else view.eqs.push({ id: "cap", name: l("Current needs a changing voltage", "التيار يحتاج جهدًا متغيرًا"), eq: "I = C·ΔV/Δt", used: "ΔV/Δt = 0", gives: "0 A" });
  } else if (ind) {
    const rw = of(`${p.id}.rw`, "R");
    view.params = [{ sym: "L", name: l("Inductance in the circuit", "المحاثة في الدائرة"), value: ind.l, unit: "H" }];
    if (rw) view.params.push({ sym: "R_w", name: l("Resistance of the winding (assumed)", "مقاومة السلك (مفترضة)"), value: rw.r, unit: "Ω" });
    view.rows.push({ id: "e", sym: "W", name: l("Energy in its magnetic field", "الطاقة في مجاله المغناطيسي"), value: 0.5 * ind.l * i * i, unit: "J", basis: "derived", eq: "W = ½·L·I^2" });
    if (view.ac && S[1].w) {
      view.rows.push({ id: "x", sym: "X_L", name: l(`Reactance at ${unitless(f)} Hz`, `المفاعلة عند \u2066${unitless(f)} Hz\u2069`), value: 2 * Math.PI * f * ind.l, unit: "Ω", basis: "derived", eq: "X_L = 2π·f·L" });
      const s = slope(S[1].w, k, an.period);
      view.eqs.push({ id: "ind", name: l("Voltage needs a changing current", "الجهد يحتاج تيارًا متغيرًا"), eq: "V = L·ΔI/Δt + I·R_w", used: `${show(ind.l, "H")} × ${show(s, "A")}/s + ${show(i * (rw?.r ?? 0), "V")}`, gives: show(ind.l * s + i * (rw?.r ?? 0), "V") });
    } else if (rw) view.eqs.push({ id: "ind", name: l("With a steady current only the wire is left", "مع تيار ثابت لا يبقى إلا السلك"), eq: "V = I·R_w", used: `${show(i, "A")} × ${show(rw.r, "Ω")}`, gives: show(i * rw.r, "V") });
  }
}
/** rate of change at a sample of a periodic wave (per second) */
function slope(w: Float64Array, k: number, period: number): number {
  const n = w.length;
  return (w[(k + 1) % n] - w[(k - 1 + n) % n]) / ((2 * period) / n);
}

function paramsOf(p: PartInfo, m: DiodeModel | BjtModel | FetModel, temp?: number): Param[] {
  const t = temp ?? T_NOMINAL;
  const vt: Param = { sym: "V_T", name: l(`Thermal voltage kT/q at ${t} °C`, `الجهد الحراري kT/q عند \u2066${t} °C\u2069`), value: thermalVoltage(t), unit: "V" };
  // the solver keeps V_T fixed and carries the temperature in n: shown apart again
  const r = VT / vt.value;
  if ("bf" in m)
    return [
      { sym: "β", name: l("Current gain", "كسب التيار"), value: m.bf, unit: "" },
      { sym: "I_S", name: l("Saturation current", "تيار التشبع"), value: m.is, unit: "A" },
      { sym: "V_A", name: l("Early voltage", "جهد إيرلي"), value: m.vaf, unit: "V" },
      vt,
    ];
  if ("vto" in m)
    return m.jfet
      ? [
          { sym: "I_{DSS}", name: l("Drain current at V_GS = 0", "تيار المصرف عند V_GS = 0"), value: m.beta * m.vto ** 2, unit: "A" },
          { sym: "V_{GS(off)}", name: l("Gate voltage that closes the channel", "جهد البوابة الذي يغلق القناة"), value: m.vto, unit: "V" },
          { sym: "λ", name: l("Rise of the current with V_DS", "ارتفاع التيار مع V_DS"), value: m.lambda, unit: "1/V" },
        ]
      : [
          { sym: "V_{th}", name: l("Threshold voltage", "جهد العتبة"), value: m.vto, unit: "V" },
          { sym: "K", name: l("Conduction factor (mA/V²)", "معامل التوصيل (mA/V²)"), value: +(m.beta * 1e3).toPrecision(4), unit: "" },
          { sym: "λ", name: l("Rise of the current with V_DS", "ارتفاع التيار مع V_DS"), value: m.lambda, unit: "1/V" },
        ];
  return [
    { sym: "I_S", name: l("Saturation current", "تيار التشبع"), value: m.is, unit: "A" },
    { sym: "n", name: l("Ideality factor", "معامل المثالية"), value: m.n * r, unit: "" },
    vt,
    ...(m.bv ? [{ sym: "V_Z", name: l(`Breakdown voltage at ${show(m.ibv ?? 1e-3, "A")}`, `جهد الانهيار عند \u2066${show(m.ibv ?? 1e-3, "A")}\u2069`), value: m.bv, unit: "V" }] : []),
  ];
}
