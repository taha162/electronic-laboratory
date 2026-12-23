/**
 * What theory says about each cell of the result tables.
 *
 * A reference is computed from the lab sheet's formula with the part values printed on the boards
 * and, where the formula needs them, with the student's own readings (never the other way round:
 * nothing here writes a result). Device constants are the typical ones the lab's own device models
 * use (src/sim/models.ts), so a careful measurement agrees with them; ranges come from data-sheet
 * limits, and the ones marked ASSUMED in docs/SIMULATOR.md are our choice.
 */
import type { L10n } from "./experiments";
import type { Work } from "./work";
import { num, parseNum, sourceErr, sourceKind, UNITS, type CellSource } from "./results";
import { DIODES, FETS } from "@/sim/models";

/* ---------- units of the columns ---------- */
const col = (...u: string[]) => u;
/** the unit of every column; one entry means the whole table */
export const TABLE_UNITS: Record<string, string[]> = {
  t11: col("V", "V", "", ""),
  t12: col("V", "mA"),
  t12g: col("V", "mA"),
  t13: col("V", "µA"),
  t14f: col("V", "mA"),
  t14: col("V", "mA", "V"),
  t15: col("V", "mA", ""),
  t16: col("V", "µA", ""),
  t2: col("V p-p", "V", "V", ""),
  t31: col("V", "V RMS"),
  t40: col("V", "V", "V", "", ""),
  t41: col("µA", "mA", "V", "V", "V", "mA", "V", ""),
  t42pnp: col("µA", "mA", "V", "V", "V", "mA", "V", ""),
  t42: col("mA"),
  t51: col("mA", "µA", "", "V", "V"),
  t52: col("V p-p", "V p-p", "", "°"),
  t61: col("V p-p", "V p-p", "V p-p", "", "", "Ω"),
  t62: col("V", "µA", "mA", "V"),
  t63: col("V p-p"),
  t71: col("mA"),
  t72: col("mA", "V", "V"),
  t73: col("mA"),
  trc: col("Hz", "V p-p", "V p-p", "°"),
};
export const unitOf = (table: string, c: number) => {
  const u = TABLE_UNITS[table];
  return !u ? "" : u.length === 1 ? u[0] : u[c] ?? "";
};
/** columns that hold words, not numbers */
const WORDS: Record<string, number[]> = { t11: [2, 3], t15: [2], t16: [2], t2: [3], t40: [3, 4] };
export const isWord = (table: string, c: number) => !!WORDS[table]?.includes(c);
/** a column header with its unit, when the sheet's own header has none */
export const withUnit = (table: string, c: number, head: string) => {
  const u = unitOf(table, c);
  if (!u || head.includes(" = ") || /\((V|mA|µA|μA|Hz)\)/.test(head)) return head;
  return u.endsWith("p-p") && head.includes("p-p") ? `${head} (${u.slice(0, -4)})` : `${head} (${u})`;
};

/* ---------- reading the student's cells ---------- */
export interface Ctx {
  /** the text of a cell */
  raw(table: string, r: number, c: number): string;
  /** its number in the column's unit, or null */
  get(table: string, r: number, c: number): number | null;
  source(table: string, r: number, c: number): CellSource;
  work?: Work;
}
export function ctxOf(results: Record<string, string[][]> | undefined, sources?: Record<string, CellSource[][]>, work?: Work): Ctx {
  const raw = (t: string, r: number, c: number) => results?.[t]?.[r]?.[c] ?? "";
  return { raw, get: (t, r, c) => parseNum(raw(t, r, c)), source: (t, r, c) => sources?.[t]?.[r]?.[c] ?? "", work };
}
/** half of the last digit a value was written with: what rounding alone can hide */
const half = (s: string) => {
  const d = /[.,٫](\d+|[٠-٩]+)/.exec(s);
  return 0.5 * 10 ** -(d ? d[1].length : 0);
};
/** how much `f` can move when each of the student's cells it reads moves by its own uncertainty */
export function spread(x: Ctx, f: (x: Ctx) => number | null | undefined): number {
  const seen = new Map<string, [string, number, number]>();
  const v0 = f({ ...x, get: (t, r, c) => (seen.set(`${t} ${r} ${c}`, [t, r, c]), x.get(t, r, c)) });
  if (v0 === null || v0 === undefined) return 0;
  let sum = 0;
  for (const [t, r, c] of seen.values()) {
    const e = uncertainty(t, r, c, x);
    if (!e) continue;
    if (e === Infinity) return Infinity;
    const at = (d: number) => f({ ...x, get: (a, b, k) => ((v) => (v !== null && a === t && b === r && k === c ? v + d : v))(x.get(a, b, k)) });
    // a divisor that may as well be zero leaves the quotient without any limit
    const v = x.get(t, r, c)!;
    if (v !== 0 && e >= Math.abs(v) && Math.abs(at(-v * (1 - 1e-9)) ?? 0) > 1e6 * Math.abs(v0)) return Infinity;
    const moved = [-e, e].map(at);
    sum += Math.max(...moved.map((m) => (m === null || m === undefined || !Number.isFinite(m) ? 0 : Math.abs(m - v0))));
  }
  return sum;
}
/** the uncertainty of a written value: its last digit, its instrument, or what it was calculated from */
export function uncertainty(t: string, r: number, c: number, x: Ctx): number {
  const s = x.raw(t, r, c);
  if (!s.trim() || x.get(t, r, c) === null) return 0;
  const src = x.source(t, r, c);
  const own = Math.max(half(s) * 1.0001, sourceErr(src));
  return sourceKind(src) === "c" ? own + spread(x, (y) => calcOf(t, r, c, y)?.v) : own;
}

/* ---------- references ---------- */
export type Reason =
  | "device" | "resolution" | "meterLoad" | "drop" | "parts" | "zener" | "gain" | "setting" | "ripple" | "acMeter" | "re" | "coupling" | "channel" | "probe" | "early" | "typicalFet" | "brief" | "zeroRef" | "saturation" | "range";
export const REASONS: Record<Reason, L10n> = {
  device: { en: "The current of a junction changes by about 10 times for every 0.1 V, and its constants differ from one diode to another and with temperature.", ar: "يتغير تيار الوصلة نحو 10 أضعاف لكل 0.1V، وثوابتها تختلف من دايود لآخر ومع درجة الحرارة." },
  resolution: { en: "The voltage is read with two or three digits; the last digit alone moves the calculated current noticeably.", ar: "تُقرأ الفولتية برقمين أو ثلاثة، والرقم الأخير وحده يغيّر التيار المحسوب بشكل ملحوظ." },
  meterLoad: { en: "The ammeter also carries the current of the 10 MΩ voltmeter (0.1 µA per volt), more than the diode's own reverse current.", ar: "يمر في مقياس التيار أيضاً تيار مقياس الفولتية 10MΩ (0.1µA لكل فولت)، وهو أكبر من التيار العكسي للدايود نفسه." },
  drop: { en: "An ideal diode has no drop. A real one keeps about 0.5 – 0.7 V, less at small currents.", ar: "الدايود المثالي بلا هبوط جهد، أما الحقيقي فيُبقي نحو 0.5 – 0.7V، وأقل من ذلك عند التيارات الصغيرة." },
  parts: { en: "Board resistors are within ±5 % of the printed value, and the ammeters add a few ohms.", ar: "مقاومات اللوحة ضمن ±5% من القيمة المكتوبة، ومقاييس التيار تضيف بضعة أومات." },
  zener: { en: "A 1N4740A is a 10 V ± 5 % Zener, and its voltage rises slightly with current; near the knee the current grows gradually, not suddenly.", ar: "الزينر 1N4740A جهده 10V ± 5% ويرتفع قليلاً مع التيار، وقرب الركبة يزداد التيار تدريجياً لا فجأة." },
  gain: { en: "β is not a fixed number: transistors of one type differ by several times, and β changes with IC, VCE and temperature.", ar: "β ليست رقماً ثابتاً: تختلف بين ترانزستورات النوع نفسه عدة أضعاف، وتتغير مع IC وVCE والحرارة." },
  setting: { en: "The theoretical value assumes the operating point is set exactly; yours is where you left the knob.", ar: "القيمة النظرية تفترض ضبط نقطة العمل تماماً، وقيمتك هي حيث تركت المقبض." },
  ripple: { en: "The formula treats the capacitor's discharge as a straight line over the whole period, so it gives a little too much ripple.", ar: "المعادلة تعتبر تفريغ المتسعة خطاً مستقيماً طوال الدورة، فتعطي تموجاً أكبر قليلاً من الحقيقي." },
  acMeter: { en: "The multimeter measures the average and is scaled for a sine; other shapes read a few percent off.", ar: "الملتيميتر يقيس المتوسط ومعايَر للموجة الجيبية، فالأشكال الأخرى تُقرأ بفارق بضعة بالمئة." },
  re: { en: "The emitter's own resistance r_e = 26 mV / I_E is an approximation and changes with temperature and with the signal itself.", ar: "مقاومة الباعث الداخلية r_e = 26mV / I_E تقريبية وتتغير مع الحرارة ومع الإشارة نفسها." },
  coupling: { en: "At 1 kHz the 22 µF bypass still has about 7 Ω, beside an r_e of 10 – 25 Ω.", ar: "عند 1kHz تبقى لمتسعة التمرير 22µF نحو 7Ω بجانب r_e من 10 – 25Ω." },
  channel: { en: "In saturation the drain current still rises slowly with V_DS (channel-length modulation); the simple formula leaves it out.", ar: "في منطقة التشبع يستمر تيار المصرف بالازدياد ببطء مع V_DS (تأثير طول القناة)، والمعادلة البسيطة تهمله." },
  probe: { en: "The probe and its 1 MΩ input are part of the circuit and take a little of the signal.", ar: "المجس ومدخله 1MΩ جزء من الدائرة ويأخذان قليلاً من الإشارة." },
  early: { en: "I_C rises slightly with V_CE (Early effect), so β grows along the flat part of the curve.", ar: "يزداد I_C قليلاً مع V_CE (تأثير إيرلي)، فتكبر β على طول الجزء المستوي من المنحني." },
  typicalFet: { en: "JFETs of one type differ widely: the 2SK30A may have I_DSS from 0.3 to 6.5 mA.", ar: "ترانزستورات JFET من النوع نفسه تختلف كثيراً: قد يكون I_DSS للنوع 2SK30A من 0.3 إلى 6.5mA." },
  brief: { en: "The capacitor is topped up only in a brief pulse each cycle, so the diode's drop there is small and depends on the resistor.", ar: "تُشحن المتسعة بنبضة قصيرة كل دورة، فيكون هبوط الدايود عندها صغيراً ويعتمد على المقاومة." },
  zeroRef: { en: "Theory gives zero here, so a percentage has no meaning: compare the difference itself with what the meter can resolve.", ar: "النظرية تعطي صفراً هنا، فلا معنى للنسبة المئوية: قارن الفرق نفسه بما يستطيع الجهاز تمييزه." },
  range: { en: "The voltage in this row was read with one decimal, and that alone moves the expected current by half its value or more. Slide the RANGE switch of the DC VOLTAGE meter to x.xx and read this row again.", ar: "قُرئت الفولتية في هذا الصف بخانة عشرية واحدة، وهذا وحده يغيّر التيار المتوقع بنصف قيمته أو أكثر. حرّك مفتاح RANGE في مقياس الفولتية الرقمي إلى x.xx وأعد قراءة هذا الصف." },
  saturation: { en: "Below about 0.3 V the transistor is saturated: I_C falls steeply and β·I_B no longer holds.", ar: "تحت نحو 0.3V يكون الترانزستور مشبعاً: يهبط I_C بشدة ولا تصح β·I_B." },
};

export interface Ref {
  /** expected value in the column's unit; ranges have no single value */
  v?: number;
  range?: [number, number];
  /** an open circuit (OL) is what theory expects; "or": it is as good as the range */
  ol?: true | "or";
  /** allowed difference in the column's unit, from the parts and the instruments */
  tol: number;
  unit: string;
  /** the same with ideal parts, when that differs */
  ideal?: number;
  /** x_y is a subscript, x^{y} an exponent */
  eq: string;
  /** the values put into the formula */
  used: string;
  /** what the values are: printed on the board, typical of the type, the sheet's target, or the student's own readings */
  basis: "board" | "typical" | "target" | "yours";
  why: Reason[];
  /** compare sizes only (PNP voltages, phase) */
  abs?: boolean;
  /** the part of `tol` that comes from the digits of the student's own readings */
  blur?: number;
}

export const VT = 0.025852;
/** "V_F = 0.58 V" */
export const u = (name: string, v: number, unit = "") => `${name} = ${num(v).replace("-", "−")}${unit ? (unit === "°" ? "°" : ` ${unit}`) : ""}`;
export const list = (...x: (string | false | null | undefined)[]) => x.filter(Boolean).join(", ");

export const shockley = (d: { is: number; n: number }, v: number) => d.is * (Math.exp(v / (d.n * VT)) - 1);
/** forward current of a diode at the voltage in the row (mA), with the voltmeter's own current */
function forward(model: string, v: number): Ref {
  const d = DIODES[model];
  const f = (x: number) => shockley(d, x) * 1e3;
  return {
    v: f(v),
    // 5 % for the device, and what the µA range can show; the voltage's own uncertainty is added in expected()
    tol: 0.05 * f(v) + 2e-4,
    unit: "mA",
    eq: "I_F = I_S·(e^{V_F/(n·V_T)} − 1)",
    used: list(u("V_F", v, "V"), `I_S = ${d.is >= 1e-9 ? `${+(d.is * 1e9).toPrecision(3)} nA` : `${d.is.toExponential(0).replace("e-", "×10^{−")}} A`}`, u("n", d.n), "V_T = 25.9 mV"),
    basis: "typical",
    why: ["device", "resolution"],
  };
}
/** reverse current (µA): the diode's leakage and the 10 MΩ voltmeter across it */
function reverse(model: string, v: number): Ref {
  const d = DIODES[model];
  const is = d.is * 1e6;
  return { v: is + v / 10, tol: 0.05 * (is + v / 10) + 0.01, unit: "µA", ideal: is, eq: "I_R = I_S + V_R/R_{meter}", used: list(u("V_R", v, "V"), `I_S = ${is < 1e-3 ? "0" : num(is)} µA`, "R_{meter} = 10 MΩ"), basis: "typical", why: ["meterLoad", "device"] };
}

/* ---------- experiment 2 ---------- */
const VD = 0.6,
  E = 3;
interface Shape {
  max: (vp: number) => number;
  min: (vp: number) => number;
  eqMax: string;
  eqMin: string;
  used: string;
  ideal?: { max: (vp: number) => number; min: (vp: number) => number };
  why: Reason[];
  tol?: number;
  vpp?: number;
}
const clip = (max: Shape["max"], min: Shape["min"], eqMax: string, eqMin: string, used: string, ideal: Shape["ideal"], extra: Partial<Shape> = {}): Shape => ({ max, min, eqMax, eqMin, used, ideal, why: ["drop"], ...extra });
const dUsed = "V_D = 0.6 V";
/** the extra circuits charge a 47 µF through 1K while the 10K drains it: the average current is zero in the steady state */
function peakLevel(vp: number) {
  let lo = 0,
    hi = vp;
  for (let i = 0; i < 40; i++) {
    const v = (lo + hi) / 2;
    const th = Math.asin(Math.min(1, (v + VD) / vp));
    // mean of (Vp·sin − V − VD)/1K over the conducting part, against V/10K
    const inA = v + VD < vp ? (2 * vp * Math.cos(th) - (Math.PI - 2 * th) * (v + VD)) / (2 * Math.PI) : 0;
    if (inA > v / 10) lo = v;
    else hi = v;
  }
  return lo;
}
/** first level of the C–R stage after each edge of a square wave, in its steady state */
const crPeak = (vp: number) => (2 * vp) / (1 + Math.exp(-0.5e-3 / (1e4 * 1e-7)));
export const SHAPES: Shape[] = [
  clip((v) => v - VD, () => 0, "V_{max} = V_p − V_D", "V_{min} = 0", dUsed, { max: (v) => v, min: () => 0 }),
  clip(() => 0, (v) => -(v - VD), "V_{max} = 0", "V_{min} = −(V_p − V_D)", dUsed, { max: () => 0, min: (v) => -v }),
  clip(() => VD, (v) => -v, "V_{max} = V_D", "V_{min} = −V_p", dUsed, { max: () => 0, min: (v) => -v }),
  clip((v) => v, () => -VD, "V_{max} = V_p", "V_{min} = −V_D", dUsed, { max: (v) => v, min: () => 0 }),
  clip(() => E + VD, (v) => -v, "V_{max} = E + V_D", "V_{min} = −V_p", `E = 3 V, ${dUsed}`, { max: () => E, min: (v) => -v }),
  clip((v) => v, () => -E - VD, "V_{max} = V_p", "V_{min} = −(E + V_D)", `E = 3 V, ${dUsed}`, { max: (v) => v, min: () => -E }),
  clip(() => -E + VD, (v) => -v, "V_{max} = −E + V_D", "V_{min} = −V_p", `E = 3 V, ${dUsed}`, { max: () => -E, min: (v) => -v }),
  clip((v) => v, () => E - VD, "V_{max} = V_p", "V_{min} = E − V_D", `E = 3 V, ${dUsed}`, { max: (v) => v, min: () => E }),
  clip(() => 5.1 + VD, () => -5.1 - VD, "V_{max} = V_Z + V_D", "V_{min} = −(V_Z + V_D)", `V_Z = 5.1 V, ${dUsed}`, { max: () => 5.1, min: () => -5.1 }, { vpp: 16 }),
  clip((v) => 2 * v - VD, () => -VD, "V_{max} = 2V_p − V_D", "V_{min} = −V_D", dUsed, { max: (v) => 2 * v, min: () => 0 }, { why: ["brief", "drop"] }),
  clip(() => VD, (v) => -2 * v + VD, "V_{max} = V_D", "V_{min} = −2V_p + V_D", dUsed, { max: () => 0, min: (v) => -2 * v }, { why: ["brief", "drop"] }),
  clip(() => E + VD, (v) => E + VD - 2 * v, "V_{max} = E + V_D", "V_{min} = E + V_D − 2V_p", `E = +3 V, ${dUsed}`, { max: () => E, min: (v) => E - 2 * v }, { why: ["brief", "drop"] }),
  clip(() => -E + VD, (v) => -E + VD - 2 * v, "V_{max} = E + V_D", "V_{min} = E + V_D − 2V_p", `E = −3 V, ${dUsed}`, { max: () => -E, min: (v) => -E - 2 * v }, { why: ["brief", "drop"] }),
  clip((v) => E - VD + 2 * v, () => E - VD, "V_{max} = E − V_D + 2V_p", "V_{min} = E − V_D", `E = +3 V, ${dUsed}`, { max: (v) => E + 2 * v, min: () => E }, { why: ["brief", "drop"] }),
  clip((v) => -E - VD + 2 * v, () => -E - VD, "V_{max} = E − V_D + 2V_p", "V_{min} = E − V_D", `E = −3 V, ${dUsed}`, { max: (v) => -E + 2 * v, min: () => -E }, { why: ["brief", "drop"] }),
  clip(peakLevel, peakLevel, "charge in = charge out: ∫(v_i − V_o − V_D)/R_1 dt = T·V_o/R_2", "ripple ≈ V_o·T/(R_2·C) ≈ 0", `R_1 = 1K, R_2 = 10K, C = 47 µF, ${dUsed}`, { max: (v) => v, min: (v) => v }, { tol: 0.35 }),
  clip((v) => (v * 3.39) / 1000, (v) => (-v * 3.39) / 1000, "V_{max} = V_p·X_C/R_1", "V_{min} = −V_p·X_C/R_1", "X_C = 1/(2πfC) = 3.4 Ω, R_1 = 1K", undefined, { tol: 0.02, why: ["probe"] }),
  clip((v) => crPeak(v) - VD, () => 0, "V_{max} = 2V_p/(1 + e^{−T/2RC}) − V_D", "V_{min} = 0", `RC = 1 ms, T/2 = 0.5 ms, ${dUsed}`, { max: crPeak, min: () => 0 }),
  clip(() => 0, (v) => -(crPeak(v) - VD), "V_{max} = 0", "V_{min} = −(2V_p/(1 + e^{−T/2RC}) − V_D)", `RC = 1 ms, T/2 = 0.5 ms, ${dUsed}`, { max: () => 0, min: (v) => -crPeak(v) }),
];

/* ---------- experiment 3 ---------- */
export const VM = 9 * Math.SQRT2;
interface Rect {
  kind: "hw" | "fw" | "br";
  C: number;
  R: number;
}
export const RECT: (Rect | null)[] = [
  null,
  { kind: "hw", C: 0, R: 1000 },
  { kind: "hw", C: 220e-6, R: 200 },
  { kind: "hw", C: 220e-6, R: 1.0002e6 },
  { kind: "fw", C: 0, R: 1000 },
  { kind: "fw", C: 220e-6, R: 200 },
  { kind: "fw", C: 220e-6, R: 1.0002e6 },
  { kind: "br", C: 0, R: 1000 },
  { kind: "br", C: 100e-6, R: 200 },
  { kind: "br", C: 100e-6, R: 1.0002e6 },
];
function rect(row: number, c: number): Ref | null {
  const x = RECT[row];
  if (!x) return row === 0 && c === 1 ? { v: 9, tol: 0.3, unit: "V RMS", eq: "V_{AC} = 9 V", used: "AC SOURCE 9 V", basis: "board", why: ["parts"] } : row === 0 ? { v: 0, tol: 0.05, unit: "V", eq: "V_{DC} = 0", used: "sine about 0 V", basis: "board", why: ["zeroRef"] } : null;
  const vm = x.kind === "br" ? 2 * VM : VM,
    drops = x.kind === "br" ? 2 : 1;
  const vd = x.R > 1e5 ? 0.35 : 0.7; // almost no current: the diode drops less
  const vp = vm - drops * vd;
  const V = u("V_m", vm, "V"),
    d = `V_D = ${vd} V`;
  if (!x.C) {
    const k = x.kind === "hw" ? 1 : 2;
    const f = (p: number) => (c === 0 ? (k * p) / Math.PI : p * Math.sqrt((k === 1 ? 0.25 : 0.5) - (k / Math.PI) ** 2));
    const drop = drops === 2 ? "2V_D" : "V_D";
    return {
      v: f(vp),
      ideal: f(vm),
      tol: 0.07 * f(vp),
      unit: c ? "V RMS" : "V",
      eq: c === 0 ? `V_{DC} = ${k === 1 ? "0.318" : "0.636"}·(V_m − ${drop})` : `V_{AC} = ${k === 1 ? "0.386" : "0.308"}·(V_m − ${drop})`,
      used: list(V, d),
      basis: "board",
      why: c ? ["drop", "acMeter"] : ["drop"],
    };
  }
  const f = x.kind === "hw" ? 50 : 100;
  const dc = vp / (1 + 1 / (2 * f * x.R * x.C));
  const pp = dc / (f * x.R * x.C);
  const used = list(V, d, `R_L = ${x.R < 1e3 ? "200 Ω" : "1 MΩ"}`, `C = ${Math.round(x.C * 1e6)} µF`, `f = ${f} Hz`);
  const low = x.R < 1e5;
  return c === 0
    ? { v: dc, ideal: vm, tol: low ? 0.07 * dc : 0.4 * drops, unit: "V", eq: "V_{DC} = (V_m − V_D)/(1 + 1/(2fR_LC))".replace("V_D", drops === 2 ? "2V_D" : "V_D"), used, basis: "board", why: low ? ["ripple", "drop"] : ["drop"] }
    : { v: pp / (2 * Math.sqrt(3)), ideal: 0, tol: low ? (0.3 * pp) / (2 * Math.sqrt(3)) : 0.02, unit: "V RMS", eq: "V_{AC} = V_{DC}/(2√3·f·R_L·C)", used, basis: "board", why: ["ripple", "acMeter"] };
}

/* ---------- experiment 4 ---------- */
/** hFE ranges: 2SC1815 grades Y and GR, 2N2904 and 2N3904 as listed in docs/SIMULATOR.md */
export const HFE = { C1815: [120, 400], PNP: [40, 160], "2N3904": [70, 300] } as const;
const NPN_NOM = [0, 10, 20, 30, 40, null],
  PNP_NOM = [0, 10, 15, 20, 30, 40, 50];
function bjt(t: "t41" | "t42pnp", r: number, c: number, x: Ctx): Ref | null {
  const pnp = t === "t42pnp";
  const g = (k: number) => {
    const v = x.get(t, r, k);
    return v === null ? null : Math.abs(v);
  };
  const vcc = g(4) ?? 12,
    ib = g(0) ?? (pnp ? PNP_NOM : NPN_NOM)[r],
    ic = g(1),
    vbe = g(6) ?? 0.7;
  const sat = !pnp && r === 5,
    off = r === 0;
  const R = 1; // kΩ in the collector
  const [b0, b1] = pnp ? HFE.PNP : HFE.C1815;
  const abs = pnp || undefined;
  const Rn = pnp ? "R_2" : "R_3";
  switch (c) {
    case 1:
      if (off) return { v: 0, tol: 0.02, unit: "mA", eq: "I_C = β·I_B = 0", used: "I_B = 0", basis: "board", why: ["zeroRef"], abs };
      if (sat) return { v: (vcc - 0.1) / R, tol: 0.05 * vcc, unit: "mA", eq: `I_C = (V_{CC} − V_{CE(sat)})/${Rn}`, used: list(u("V_{CC}", vcc, "V"), "V_{CE(sat)} ≈ 0.1 V", `${Rn} = 1K`), basis: "board", why: ["parts"] };
      return ib === null ? null : { range: [(b0 * ib) / 1e3, Math.min((b1 * ib) / 1e3, (vcc - 0.1) / R)], tol: 0, unit: "mA", eq: "I_C = β·I_B", used: list(u("I_B", ib, "µA"), `β = ${b0} … ${b1}`), basis: "typical", why: ["gain", "early"], abs };
    case 2:
      if (off && ic === null) return { v: vcc, tol: 0.3, unit: "V", eq: "V_{CE} = V_{CC}", used: u("V_{CC}", vcc, "V"), basis: "board", why: ["parts"], abs };
      if (sat) return { range: [0, 0.3], tol: 0, unit: "V", eq: "V_{CE} = V_{CE(sat)}", used: "0.05 … 0.3 V", basis: "typical", why: ["saturation"] };
      return ic === null ? null : { v: vcc - ic * R, tol: 0.03 * ic * R + 0.15, unit: "V", eq: `V_{CE} = V_{CC} − I_C·${Rn}`, used: list(u("V_{CC}", vcc, "V"), u("I_C", ic, "mA"), `${Rn} = 1K`), basis: "yours", why: ["parts"], abs };
    case 3:
      if (sat || ib === null || off) return null;
      return pnp
        ? { v: vcc - vbe - ib * 0.047, tol: 0.05 * ib * 0.047 + 0.12, unit: "V", eq: "V_{BB} = V_{CC} − V_{EB} − I_B·R_1", used: list(u("V_{CC}", vcc, "V"), u("I_B", ib, "µA"), u("V_{EB}", vbe, "V"), "R_1 = 47K"), basis: "yours", why: ["parts"], abs }
        : { v: vbe + ib * 0.047, tol: 0.05 * ib * 0.047 + 0.12, unit: "V", eq: "V_{BB} = I_B·R_1 + V_{BE}", used: list(u("I_B", ib, "µA"), "R_1 = 47K", u("V_{BE}", vbe, "V")), basis: "yours", why: ["parts"] };
    case 4:
      return { v: 12, tol: 0.3, unit: "V", eq: "V_{CC} = 12 V", used: "KL-21001 +12 V", basis: "board", why: ["parts"], abs };
    case 5:
      return ic === null || ib === null ? null : { v: ic + ib / 1e3, tol: 0.02 * ic + 0.02, unit: "mA", eq: "I_E = I_C + I_B", used: list(u("I_C", ic, "mA"), u("I_B", ib, "µA")), basis: "yours", why: ["parts"], abs };
    case 6:
      return off ? null : { range: [0.58, 0.82], tol: 0, unit: "V", eq: "V_{BE} ≈ 0.7 V", used: "silicon junction", basis: "typical", why: ["device"], abs };
    case 7:
      return off || sat ? null : { range: [b0, b1], tol: 0, unit: "", eq: "β = I_C/I_B", used: pnp ? "2N2904" : "2SC1815 (Y, GR)", basis: "typical", why: ["gain", "early"] };
  }
  return null;
}

/* ---------- experiment 5 ---------- */
export const BIAS = [
  { rc: 3.3, re: 0, name: "R_5", vc: false },
  { rc: 2.2, re: 0, name: "R_6", vc: true },
  { rc: 2.2, re: 1, name: "R_6", vc: true },
  { rc: 4.7, re: 1, name: "R_4", vc: false },
];
/** the operating point the sheet asks for: V_CE (circuits A and C) or V_C (circuit B) at ½V_CC */
export function target(k: number) {
  const b = BIAS[k];
  return { ic: 6 / (b.vc ? b.rc : b.rc + b.re), ...b };
}
function bias(r: number, c: number, x: Ctx): Ref | null {
  const k = r >> 1,
    theory = r % 2 === 1;
  const b = target(k);
  const [b0, b1] = HFE["2N3904"];
  const own = theory ? null : x.get("t51", r, 0);
  const res = list(`R_C = ${b.rc}K`, b.re > 0 && `R_E = ${b.re}K`);
  const sum = b.re ? "(R_C + R_E)" : "R_C";
  switch (c) {
    case 0:
      return { v: b.ic, tol: 0.2 * b.ic, unit: "mA", eq: b.vc ? "I_C = (V_{CC} − ½V_{CC})/R_C" : `I_C = (V_{CC} − ½V_{CC})/${sum}`, used: list("V_{CC} = 12 V", res), basis: "target", why: ["setting", "parts"] };
    case 1: {
      const ic = own ?? b.ic;
      return theory
        ? { v: (ic / 150) * 1e3, tol: (ic / 150) * 1e3, unit: "µA", eq: "I_B = I_C/β", used: list(u("I_C", ic, "mA"), "β ≈ 150"), basis: "typical", why: ["gain"] }
        : { range: [(ic / b1) * 1e3, (ic / b0) * 1e3], tol: 0, unit: "µA", eq: "I_B = I_C/β", used: list(u("I_C", ic, "mA"), `β = ${b0} … ${b1}`), basis: own === null ? "typical" : "yours", why: ["gain"] };
    }
    case 2:
      return theory ? { v: 150, tol: 150, unit: "", eq: "β = I_C/I_B", used: "2N3904", basis: "typical", why: ["gain"] } : { range: [b0, b1], tol: 0, unit: "", eq: "β = I_C/I_B", used: "2N3904", basis: "typical", why: ["gain", "early"] };
    case 3: {
      const ic = own ?? b.ic;
      const v = 12 - ic * (b.rc + b.re);
      return { v, tol: own === null ? 1.5 : 0.04 * ic * (b.rc + b.re) + 0.1, unit: "V", eq: `V_{CE} = V_{CC} − I_C·${sum}`, used: list("V_{CC} = 12 V", u("I_C", ic, "mA"), res), basis: own === null ? "target" : "yours", why: own === null ? ["setting"] : ["parts"] };
    }
    case 4:
      return theory ? { v: 0.7, tol: 0.12, unit: "V", eq: "V_{BE} ≈ 0.7 V", used: "silicon junction", basis: "typical", why: ["device"] } : { range: [0.58, 0.78], tol: 0, unit: "V", eq: "V_{BE} ≈ 0.7 V", used: "silicon junction", basis: "typical", why: ["device"] };
  }
  return null;
}
/** circuit of each AC row, and whether the emitter resistor is bypassed */
const AC_ROWS = [
  { k: 0, byp: false },
  { k: 1, byp: false },
  { k: 2, byp: false },
  { k: 3, byp: true },
  { k: 3, byp: false },
];
/** size of the AC gain of an amplifier row, with the student's I_C when it is in the DC table */
export function gain(row: number, x: Ctx) {
  const { k, byp } = AC_ROWS[row];
  const own = x.get("t51", 2 * k, 0);
  const b = target(k),
    ic = own && own > 0 ? own : b.ic,
    re = 26 / ic,
    RE = byp ? 0 : b.re * 1e3;
  const z = byp ? Math.hypot(re, 7.2) : re + RE;
  const eq = byp ? "A_v = −R_C/√(r_e² + X_{C2}²)" : RE ? "A_v = −R_C/(r_e + R_E)" : "A_v = −R_C/r_e";
  return { v: (b.rc * 1e3) / z, eq, used: list(`R_C = ${b.rc}K`, u("I_C", ic, "mA"), `r_e = 26 mV/I_C = ${num(re)} Ω`, RE > 0 && `R_E = ${b.re}K`, byp && "X_{C2} = 7.2 Ω"), basis: (own ? "yours" : "target") as Ref["basis"], swamped: RE > 0 };
}
function acRow(r: number, c: number, x: Ctx): Ref | null {
  const a = gain(r, x);
  const vi = x.get("t52", r, 0);
  const why: Reason[] = a.swamped ? ["parts", "re"] : AC_ROWS[r].byp ? ["re", "coupling", "early"] : ["re", "early", "setting"];
  const rel = a.swamped ? 0.08 : 0.2;
  if (c === 1) return vi === null ? null : { v: a.v * vi, tol: rel * a.v * Math.abs(vi), unit: "V p-p", eq: "V_o = |A_v|·V_i", used: list(u("|A_v|", a.v), u("V_i", vi, "V")), basis: "yours", why };
  if (c === 2) return { v: -a.v, tol: rel * a.v, unit: "", eq: a.eq, used: a.used, basis: a.basis, why, abs: true };
  if (c === 3) return { v: 180, tol: 15, unit: "°", eq: "φ = 180°", used: "common emitter inverts", basis: "board", why: ["probe"], abs: true };
  return null;
}

/* ---------- experiment 7 ---------- */
export function jfet(x: Ctx) {
  const m = FETS["2SK30"];
  const own = x.get("t72", 0, 0),
    off = x.get("t72", 0, 1);
  const id = own && own > 0 ? own : m.beta * m.vto ** 2 * 1e3;
  const vp = off ? Math.abs(off) : Math.abs(m.vto);
  const basis: Ref["basis"] = own && off ? "yours" : "typical";
  return { id, vp, basis, used: list(u("I_{DSS}", id, "mA"), u("V_{GS(off)}", -vp, "V")) };
}
/** drain current in mA of the square-law JFET, without channel-length modulation */
export function drain(id: number, vp: number, vgs: number, vds: number) {
  const o = vp + vgs; // V_GS − V_GS(off)
  if (o <= 0) return 0;
  return vds < o ? (id * (2 * o * vds - vds * vds)) / (vp * vp) : id * (o / vp) ** 2;
}

/* ---------- common to all: the reference of a cell ---------- */
function refOf(table: string, r: number, c: number, x: Ctx, rows: string[], cols: string[]): Ref | null {
  // the setting written in the first column, or the one the sheet asks for in this row
  const set = () => {
    const own = x.get(table, r, 0);
    return own ?? parseNum(rows[r]);
  };
  switch (table) {
    case "t11": {
      // the sheet does not say which lead order comes first: the reading that is a number is the forward one
      const swapped = /ol/i.test(x.raw(table, r, 0)) && x.get(table, r, 1) !== null;
      if (c > 1) return null;
      if ((c === 1) !== swapped) return { ol: true, tol: 0, unit: "V", eq: "I_R ≈ 0 → OL", used: "reverse bias", basis: "typical", why: [] };
      const range = ([[0.5, 0.7], [0.15, 0.35], [0.5, 0.75], [1.6, 2.2]] as [number, number][])[r];
      return { range, tol: 0, unit: "V", eq: "V_F at ≈ 1 mA", used: ["silicon", "germanium", "silicon (Zener)", "red LED"][r], basis: "typical", why: ["device"] };
    }
    case "t12":
    case "t12g":
    case "t14f":
    case "t15": {
      const s = set();
      return c === 1 && s !== null ? forward({ t12: "1N4001", t12g: "1N34A", t14f: "1N4740", t15: "LED_RED" }[table], s) : null;
    }
    case "t13":
    case "t16": {
      const s = set();
      return c === 1 && s !== null ? reverse(table === "t13" ? "1N4001" : "LED_RED", Math.abs(s)) : null;
    }
    case "t14": {
      const s = set();
      if (s === null || c === 0) return null;
      // R1 = 1K feeds the Zener and VR2 (10K to ground) in parallel
      const v = Math.abs(s),
        open = (v * 10) / 11,
        on = open > 10;
      const base = { basis: "board" as const, why: ["zener"] as Reason[] };
      const used = list(u("V_r", v, "V"), "R_1 = 1K", "VR_2 = 10K", "V_Z = 10 V ± 5 %");
      return c === 2
        ? { ...base, v: on ? 10 : open, tol: 0.5, unit: "V", eq: on ? "V_z = V_Z" : "V_z = V_r·VR_2/(R_1 + VR_2)", used }
        : { ...base, v: on ? v - 10 - 1 : 0, tol: v < 9 ? 0.003 : 0.55, unit: "mA", eq: on ? "I_r = (V_r − V_Z)/R_1 − V_Z/VR_2" : "I_r ≈ 0 (V_z < V_Z)", used, why: v < 9 ? ["zeroRef"] : ["zener"] };
    }
    case "t2": {
      const sh = SHAPES[r];
      if (!sh || c < 1 || c > 2) return null;
      const vpp = Math.abs(x.get(table, r, 0) ?? sh.vpp ?? 10);
      const vp = vpp / 2,
        f = c === 1 ? "max" : "min";
      return { v: sh[f](vp), ideal: sh.ideal?.[f](vp), tol: sh.tol ?? 0.3, unit: "V", eq: c === 1 ? sh.eqMax : sh.eqMin, used: list(u("V_p", vp, "V"), sh.used), basis: "board", why: sh.why };
    }
    case "t31":
      return rect(r, c);
    case "t40": {
      if (c > 2) return null;
      // which transistor sits in which row is the student's choice: a junction reads ≈ 0.7 V one way and OL the other
      return c === 2
        ? { ol: true, tol: 0, unit: "V", eq: "C–E: OL", used: "two junctions back to back", basis: "typical", why: [] }
        : { range: [0.55, 0.8], ol: "or", tol: 0, unit: "V", eq: c === 0 ? "B–E ≈ 0.7 V" : "B–C ≈ 0.7 V", used: "NPN: red on B · PNP: black on B", basis: "typical", why: ["device"] };
    }
    case "t41":
    case "t42pnp":
      return bjt(table, r, c, x);
    case "t42": {
      const ib = r * 10,
        vce = parseNum(cols[c])!;
      if (!ib) return { v: 0, tol: 0.05, unit: "mA", eq: "I_C = β·I_B = 0", used: "I_B = 0", basis: "board", why: ["zeroRef"] };
      const [b0, b1] = HFE.C1815;
      const active = vce >= 0.3;
      return { range: [active ? (b0 * ib) / 1e3 : 0, (b1 * ib) / 1e3], tol: 0, unit: "mA", eq: active ? "I_C = β·I_B" : "I_C < β·I_B", used: list(u("I_B", ib, "µA"), `β = ${b0} … ${b1}`), basis: "typical", why: active ? ["gain", "early"] : ["saturation", "gain"] };
    }
    case "t51":
      return bias(r, c, x);
    case "t52":
      return acRow(r, c, x);
    case "t61": {
      const re = 26 / 1.82; // I_E at V_C = ½V_CC
      const ve = x.get(table, 0, 1),
        vin = x.get(table, 0, 0);
      const used = `I_E ≈ 1.82 mA (V_C = ½V_{CC}), r_e = 26 mV/I_E = ${num(re)} Ω, R_C = 3.3K`;
      if (c === 1) return vin === null ? null : { v: (vin * 0.0332 * re) / (100 + re), tol: 0.3 * vin * 0.0042, unit: "V p-p", eq: "V_e = V_{in}·(R_9∥(R_{10} + r_e))/(R_8 + …)·r_e/(R_{10} + r_e)", used: list(u("V_{in}", vin, "V"), "R_8 = 2.2K, R_9 = 220 Ω, R_{10} = 100 Ω", `r_e = ${num(re)} Ω`), basis: "yours", why: ["re", "setting"] };
      if (c === 2) return ve === null ? null : { v: (3300 / re) * ve, tol: 0.2 * (3300 / re) * Math.abs(ve), unit: "V p-p", eq: "V_{out} = V_e·R_C/r_e", used: list(u("V_e", ve * 1e3, "mV"), used), basis: "yours", why: ["re", "setting"] };
      if (c === 3) return { v: 0.993, tol: 0.015, unit: "", eq: "A_i = I_C/I_E = β/(β + 1)", used: "β ≈ 150", basis: "typical", why: ["gain"] };
      if (c === 4) return { v: 3300 / re, tol: 0.2 * (3300 / re), unit: "", eq: "A_v = V_{out}/V_e = R_C/r_e", used, basis: "target", why: ["re", "setting"] };
      if (c === 5) return { v: re, tol: 0.15 * re, unit: "Ω", eq: "Z_i = 26 mV/I_E", used: "I_E ≈ 1.82 mA (V_C = ½V_{CC})", basis: "target", why: ["re", "setting"] };
      return null;
    }
    case "t62": {
      if (r === 0)
        return [
          { range: [0.6, 0.85] as [number, number], tol: 0, unit: "V", eq: "V_{BE} ≈ 0.7 V", used: "silicon junction", basis: "typical" as const, why: ["device"] as Reason[] },
          { v: 195, tol: 10, unit: "µA", eq: "I_B = (5 V − V_{BE})/R_{15}", used: "V_{BE} = 0.7 V, R_{15} = 22K", basis: "board" as const, why: ["parts", "device"] as Reason[] },
          { v: 5.4, tol: 0.27, unit: "mA", eq: "I_C = (V_{CC} − V_{CE(sat)})/R_{17}", used: "V_{CC} = 12 V, V_{CE(sat)} ≈ 0.1 V, R_{17} = 2.2K", basis: "board" as const, why: ["parts"] as Reason[] },
          { range: [0, 0.3] as [number, number], tol: 0, unit: "V", eq: "V_{CE} = V_{CE(sat)}", used: "β·I_B ≫ I_C", basis: "typical" as const, why: ["saturation"] as Reason[] },
        ][c];
      return c === 3
        ? { v: 12, tol: 0.3, unit: "V", eq: "V_{CE} = V_{CC}", used: "I_C = 0", basis: "board", why: ["parts"] }
        : { v: 0, tol: [0.05, 0.2, 0.01][c], unit: unitOf(table, c), eq: ["V_{BE} = 0", "I_B = 0", "I_C = β·I_B = 0"][c], used: "+5 V removed", basis: "board", why: ["zeroRef"] };
    }
    case "t63": {
      const vin = x.get(table, r, 0);
      return c === 1 && vin !== null ? { v: vin, tol: 0.05 * Math.abs(vin), unit: "V p-p", eq: "V_{b1} = V_{in}", used: "C_1 = 22 µF (7 Ω at 1 kHz)", basis: "yours", why: ["probe"] } : null;
    }
    case "t71": {
      const j = jfet(x);
      const vgs = r === 7 ? -4 : -0.5 * r,
        vds = parseNum(cols[c])!;
      const o = j.vp + vgs,
        ohmic = vds < o;
      const v = drain(j.id, j.vp, vgs, vds);
      // near pinch-off a small error of V_GS(off) decides everything: ±0.1 V of it is allowed
      const d = Math.abs(drain(j.id, j.vp + 0.1, vgs, vds) - drain(j.id, j.vp - 0.1, vgs, vds)) / 2;
      return { v, tol: 0.15 * v + d + 0.02, unit: "mA", eq: o <= 0 ? "I_D = 0 (V_{GS} ≤ V_{GS(off)})" : ohmic ? "I_D = I_{DSS}·[2(1 − V_{GS}/V_{GS(off)})·V_{DS}/|V_P| − (V_{DS}/V_P)²]" : "I_D = I_{DSS}·(1 − V_{GS}/V_{GS(off)})²", used: list(j.used, u("V_{GS}", vgs, "V"), u("V_{DS}", vds, "V")), basis: j.basis, why: o <= 0 ? ["zeroRef"] : ["channel", "typicalFet"] };
    }
    case "t72": {
      const off = x.get(table, 0, 1);
      if (c === 0) return { range: [0.3, 6.5], tol: 0, unit: "mA", eq: "I_{DSS} = I_D at V_{GS} = 0", used: "2SK30A: 0.3 … 6.5 mA", basis: "typical", why: ["typicalFet"] };
      if (c === 1) return { range: [-5, -0.4], tol: 0, unit: "V", eq: "V_{GS(off)}: I_D = 0", used: "2SK30A: −0.4 … −5 V", basis: "typical", why: ["typicalFet"] };
      return off === null ? null : { v: Math.abs(off), tol: 0.05, unit: "V", eq: "V_P = −V_{GS(off)}", used: u("V_{GS(off)}", off, "V"), basis: "yours", why: [], abs: true };
    }
    case "t73": {
      const j = jfet(x),
        vgs = parseNum(cols[c])!;
      const v = drain(j.id, j.vp, vgs, 99);
      const d = Math.abs(drain(j.id, j.vp + 0.1, vgs, 99) - drain(j.id, j.vp - 0.1, vgs, 99)) / 2;
      return { v, tol: r === 1 ? 0.02 * v + 0.01 : 0.12 * v + d + 0.02, unit: "mA", eq: "I_D = I_{DSS}·(1 − V_{GS}/V_{GS(off)})²", used: list(j.used, u("V_{GS}", vgs, "V")), basis: j.basis, why: v ? ["channel", "typicalFet"] : ["zeroRef"] };
    }
    case "trc": {
      const s = set(),
        vin = x.get(table, r, 1);
      if (s === null || c < 2) return null;
      const q = s / FC;
      const used = list(u("f", s, "Hz"), "R = 10K", "C = 0.01 µF", "f_c = 1/(2πRC) = 1592 Hz");
      if (c === 2) return vin === null ? null : { v: vin / Math.hypot(1, q), tol: (0.06 * Math.abs(vin)) / Math.hypot(1, q), unit: "V p-p", eq: "V_{out} = V_{in}/√(1 + (f/f_c)²)", used: list(u("V_{in}", vin, "V"), used), basis: "yours", why: ["probe", "parts"] };
      return { v: (-Math.atan(q) * 180) / Math.PI, tol: 6, unit: "°", eq: "φ = −arctan(f/f_c)", used, basis: "board", why: ["probe", "resolution"], abs: true };
    }
  }
  return null;
}
/** from half the value on, an error proves nothing either way */
const WIDE = 0.5;
/** the reference of a cell, its tolerance widened by the uncertainty of the readings it was computed from */
export function expected(table: string, r: number, c: number, x: Ctx, rows: string[], cols: string[]): Ref | null {
  const ref = refOf(table, r, c, x, rows, cols);
  if (!ref) return null;
  if (ref.v !== undefined) {
    const blur = spread(x, (y) => refOf(table, r, c, y, rows, cols)?.v);
    // a voltage that the finer range of the panel meter would have settled
    const coarse = blur >= WIDE * Math.abs(ref.v) && unitOf(table, 0) === "V" && Math.abs(x.get(table, r, 0) ?? 99) < 9.995 && half(x.raw(table, r, 0)) > 0.04;
    return { ...ref, tol: ref.tol + blur, blur, ...(coarse ? { why: ["range", ...ref.why.filter((k) => k !== "resolution")] as Reason[] } : {}) };
  }
  if (!ref.range) return ref;
  const e = [0, 1].map((k) => spread(x, (y) => refOf(table, r, c, y, rows, cols)?.range?.[k]));
  return { ...ref, range: [ref.range[0] - e[0], ref.range[1] + e[1]] };
}
export const FC = 1 / (2 * Math.PI * 1e4 * 1e-8);

/** rows the sheet itself calls theoretical: they are calculated, not measured */
export const theoryRow = (table: string, r: number) => (table === "t51" && r % 2 === 1) || (table === "t73" && r === 1);

/* ---------- cells calculated from other cells ---------- */
export interface Calc {
  v: number;
  text: string;
  eq: string;
  used: string;
}
export function calcOf(table: string, r: number, c: number, x: Ctx, meters?: { ie?: number; ic?: number }): Calc | null {
  const g = (k: number) => x.get(table, r, k);
  const make = (v: number, eq: string, used: string, sig = 3): Calc | null => (Number.isFinite(v) ? { v, text: num(v, sig), eq, used } : null);
  if ((table === "t41" || table === "t42pnp") && c === 7) {
    const [ib, ic] = [g(0), g(1)];
    return ib && ic !== null ? make((ic * 1e3) / ib, "β = I_C/I_B", list(u("I_C", ic, "mA"), u("I_B", ib, "µA"))) : null;
  }
  if (table === "t51" && c === 2 && !theoryRow(table, r)) {
    const [ic, ib] = [g(0), g(1)];
    return ib && ic !== null ? make((ic * 1e3) / ib, "β = I_C/I_B", list(u("I_C", ic, "mA"), u("I_B", ib, "µA"))) : null;
  }
  if (table === "t52" && c === 2) {
    const [vi, vo] = [g(0), g(1)];
    return vi && vo !== null ? make(Math.abs(vo / vi), "|A_v| = V_o/V_i", list(u("V_o", vo, "V"), u("V_i", vi, "V"))) : null;
  }
  if (table === "t61") {
    if (c === 4) {
      const [ve, vo] = [g(1), g(2)];
      return ve && vo !== null ? make(vo / ve, "A_v = V_{out}/V_e", list(u("V_{out}", vo, "V"), u("V_e", ve * 1e3, "mV"))) : null;
    }
    // I_E and I_C have no column in the sheet's table: they are the two ammeters on the bench
    if (c === 3 && meters?.ie && meters.ic) return make(meters.ic / meters.ie, "A_i = I_C/I_E", list(u("I_C", meters.ic, "mA"), u("I_E", meters.ie, "mA")));
    if (c === 5 && meters?.ie) return make(26 / Math.abs(meters.ie), "Z_i = 26 mV/I_E", u("I_E", meters.ie, "mA"));
  }
  if (table === "t72" && c === 2) {
    const off = g(1);
    return off !== null ? make(Math.abs(off), "V_P = −V_{GS(off)}", u("V_{GS(off)}", off, "V")) : null;
  }
  return null;
}

/* ---------- comparing ---------- */
export interface Verdict {
  /** unresolved: the difference is small, but so is the value beside the error of the instrument or of the readings it is judged by */
  kind: "within" | "differs" | "unresolved";
  /** measured − expected, in the column's unit; null for ranges and OL */
  diff: number | null;
  /** percent of the expected value; null where it would mislead */
  pct: number | null;
}
/** compare a cell with its reference; null when there is nothing to compare. `err`: the uncertainty of the measured value */
export function judge(raw: string, ref: Ref, err = half(raw) * 1.0001): Verdict | null {
  const m = parseNum(raw);
  if (m === null) {
    if (!/^\s*o\.?l/i.test(raw)) return null;
    return { kind: ref.ol ? "within" : "differs", diff: null, pct: null };
  }
  if (ref.ol === true) return { kind: "differs", diff: null, pct: null };
  const a = ref.abs ? Math.abs(m) : m;
  if (ref.range) return { kind: a >= ref.range[0] - err - 1e-12 && a <= ref.range[1] + err + 1e-12 ? "within" : "differs", diff: null, pct: null };
  const want = ref.abs ? Math.abs(ref.v!) : ref.v!;
  const diff = a - want;
  const near = Math.abs(diff) <= ref.tol + err;
  // an instrument that may be off by half the value or more proves nothing either way
  const vague = (want !== 0 && (ref.blur ?? 0) >= WIDE * Math.abs(want) && near) || (want !== 0 && err >= WIDE * Math.abs(want) && Math.abs(diff) <= ref.tol + 2 * err && Math.abs(want) > (UNITS[ref.unit]?.dim === "A" ? 1e-4 : 5e-4));
  // a percentage of (nearly) nothing says nothing
  const meaningful = Math.abs(want) > 0 && Math.abs(want) >= 2 * err && Math.abs(want) > (UNITS[ref.unit]?.dim === "V" ? 5e-4 : 1e-5) && ref.unit !== "°";
  return { kind: vague ? "unresolved" : near ? "within" : "differs", diff, pct: meaningful ? (100 * diff) / Math.abs(want) : null };
}

/** a cell compared with theory, with every uncertainty counted */
export function compareCell(table: string, r: number, c: number, x: Ctx, rows: string[], cols: string[]): { ref: Ref; verdict: Verdict | null; err: number } | null {
  const ref = expected(table, r, c, x, rows, cols);
  if (!ref) return null;
  const err = uncertainty(table, r, c, x);
  return { ref, err, verdict: judge(x.raw(table, r, c), ref, err || undefined) };
}

/** an equation as plain text (CSV, accessible names) */
export const plainEq = (s: string) => s.replace(/[_^]\{([^}]*)\}/g, (m, a) => (m[0] === "^" ? `^(${a})` : a)).replace(/_/g, "");

/** the few words that stand in equations and in the values put into them, in Arabic */
const SAID: [string, string][] = [
  ["ln(I_F) interpolated", "باستيفاء ln(I_F)"],
  ["between the two rows around", "بين الصفين حول"],
  ["between the two points around 0.707, on logarithmic scales", "بين النقطتين حول 0.707، بمقياس لوغاريتمي"],
  ["charge in = charge out:", "الشحنة الداخلة = الخارجة:"],
  ["NPN: red on B · PNP: black on B", "NPN: الأحمر على B · PNP: الأسود على B"],
  ["two junctions back to back", "وصلتان متعاكستان"],
  ["common emitter inverts", "الباعث المشترك يعكس الطور"],
  ["sine half-waves", "أنصاف موجة جيبية"],
  ["sine about 0 V", "موجة جيبية حول 0 V"],
  ["silicon junction", "وصلة سيليكون"],
  ["silicon (Zener)", "سيليكون (زينر)"],
  ["reverse bias", "انحياز عكسي"],
  ["+5 V removed", "فُصل ‎+5 V"],
  ["germanium", "جرمانيوم"],
  ["red LED", "LED أحمر"],
  ["silicon", "سيليكون"],
  ["ripple", "التموج"],
  ["(coil)", "(الملف)"],
  ["mean(", "متوسط("],
  [" and ", " و "],
];
export const said = (s: string, ar: boolean) => (ar ? SAID.reduce((x, [a, b]) => x.replace(a, b), s) : s);
