/**
 * Teaching mode and Real Lab mode: the one table of what differs between them (EFFECTS), and the
 * numbers behind it. docs/SIMULATOR.md and the mode sheet of the app show the same table.
 *
 * The circuit's physics is never switched off: meters load the circuit and sources have their
 * output resistance in both modes. Real Lab adds what makes one real bench differ from the
 * nominal one: part tolerances, meter errors, and the oscilloscope's limits.
 */
import type { PartDef, PartKind } from "./types";

export type LabMode = "teach" | "real";

/** where a figure comes from */
export type Basis = "spec" | "assumed" | "both" | "model";

type Text = { en: string; ar: string };
export interface Effect {
  id: string;
  name: Text;
  teach: Text;
  real: Text;
  basis: Basis;
}

const SAME: Text = { en: "as in Teaching", ar: "كما في وضع التعليم" };

/** THE table: every effect and its state in each mode */
export const EFFECTS: Effect[] = [
  { id: "loading", name: { en: "Meter loading", ar: "تحميل الفولتميتر للدائرة" }, teach: { en: "on: 10 MΩ multimeter, 1 MΩ scope (10 MΩ at 10X)", ar: "يعمل: الملتيميتر 10 MΩ والراسم 1 MΩ ‏(10 MΩ عند 10X)" }, real: SAME, basis: "spec" },
  { id: "burden", name: { en: "Ammeter burden voltage", ar: "هبوط الجهد على الأميتر" }, teach: { en: "on: 4.7 Ω in the mA range", ar: "يعمل: 4.7 Ω في مدى mA" }, real: SAME, basis: "assumed" },
  { id: "fuse", name: { en: "Multimeter fuse, 400 mA", ar: "فيوز الملتيميتر 400 mA" }, teach: { en: "on: it can blow", ar: "يعمل: يمكن أن يحترق" }, real: SAME, basis: "both" },
  { id: "source", name: { en: "Source output impedance and current limit", ar: "ممانعة خرج المصادر وحد التيار" }, teach: { en: "on: generator 50 Ω, supplies limit their current", ar: "يعمل: المولد 50 Ω والمصادر تحدّ تيارها" }, real: SAME, basis: "both" },
  { id: "meter", name: { en: "Meter accuracy", ar: "دقة أجهزة القياس" }, teach: { en: "exact value", ar: "القيمة المضبوطة" }, real: { en: "a fixed error inside each meter's limits", ar: "خطأ ثابت ضمن حدود دقة كل جهاز" }, basis: "both" },
  { id: "digits", name: { en: "Meter resolution", ar: "دقة العرض (عدد الأرقام)" }, teach: { en: "on: 4000 counts, automatic range", ar: "يعمل: 4000 عدّة ومدى تلقائي" }, real: SAME, basis: "spec" },
  { id: "ac", name: { en: "What the AC ranges measure", ar: "ما تقيسه مديات AC" }, teach: { en: "true RMS of the AC part", ar: "قيمة RMS الحقيقية للجزء المتناوب" }, real: { en: "rectified average × 1.11: right for a sine only", ar: "متوسط الموجة المقوّمة × 1.11: صحيح للموجة الجيبية فقط" }, basis: "assumed" },
  { id: "parts", name: { en: "Component tolerances", ar: "تفاوت قيم القطع" }, teach: { en: "off: printed values", ar: "متوقف: القيم المطبوعة" }, real: { en: "on: R ±5 %, C ±10 % (electrolytic ±20 %), transistors ±30 % gain…", ar: "يعمل: R ±5 % و C ±10 % (الكيميائية ±20 %) وكسب الترانزستور ±30 %…" }, basis: "assumed" },
  { id: "dials", name: { en: "Source and dial accuracy", ar: "دقة المصادر وتدريجاتها" }, teach: { en: "off: exactly as set", ar: "متوقف: كما ضُبطت تمامًا" }, real: { en: "on: supplies ±2 %, generator and mains ±3 %", ar: "يعمل: المصادر ±2 % والمولد والشبكة ±3 %" }, basis: "assumed" },
  { id: "noise", name: { en: "Oscilloscope noise", ar: "ضجيج الراسم" }, teach: { en: "off", ar: "متوقف" }, real: { en: "on: about 0.13 division peak to peak", ar: "يعمل: نحو 0.13 قسم من القمة إلى القمة" }, basis: "assumed" },
  { id: "adc", name: { en: "Oscilloscope resolution and range", ar: "دقة الراسم ومداه" }, teach: { en: "unlimited; a signal beyond the screen is reported", ar: "بلا حدود، مع تنبيه إذا خرجت الإشارة من الشاشة" }, real: { en: "8 bits over the screen's 8 divisions; beyond it the signal is cut off", ar: "8 بت على أقسام الشاشة الثمانية، وما يتجاوزها يُقطع" }, basis: "assumed" },
  { id: "gain", name: { en: "Oscilloscope voltage accuracy", ar: "دقة الجهد في الراسم" }, teach: { en: "exact", ar: "مضبوطة" }, real: { en: "a fixed error within ±2 %", ar: "خطأ ثابت ضمن ±2 %" }, basis: "spec" },
  { id: "band", name: { en: "Bandwidth and probe capacitance", ar: "عرض النطاق وسعة المجس" }, teach: { en: "off", ar: "متوقف" }, real: { en: "5 MHz and 100 pF at 1X, 100 MHz and 15 pF at 10X", ar: "5 MHz و 100 pF عند 1X، و 100 MHz و 15 pF عند 10X" }, basis: "both" },
  { id: "sampling", name: { en: "Sampling rate", ar: "معدل أخذ العينات" }, teach: { en: "not limiting: up to 8000 computed points per record", ar: "غير محدِّد: حتى 8000 نقطة محسوبة في التسجيل" }, real: { en: "the same: aliasing is not modelled", ar: "نفسه: التعرّج (aliasing) غير مُحاكى" }, basis: "model" },
  { id: "time", name: { en: "Thermal time", ar: "زمن التسخين" }, teach: { en: "5 times faster than real", ar: "أسرع 5 مرات من الحقيقي" }, real: { en: "real speed (×1)", ar: "السرعة الحقيقية (×1)" }, basis: "assumed" },
  { id: "hints", name: { en: "Explanations of the readings", ar: "شرح القراءات" }, teach: { en: "shown, with what an ideal meter would read", ar: "ظاهر، مع ما يقرؤه جهاز مثالي" }, real: { en: "hidden until asked for; the reading's uncertainty is shown", ar: "مخفي حتى تطلبه، وتظهر حدود الخطأ في القراءة" }, basis: "model" },
];

/** a fixed number in −0.8 … 0.8 for each name: the same part is off by the same amount every time */
export function scatter(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 1.6 - 0.8;
}

/** tolerances of the parts (fraction of the value). ASSUMED: the usual grades; the boards print none. */
export const TOLERANCE: Partial<Record<PartKind | "VR", number>> = { R: 0.05, RV: 0.1, POT: 0.1, VR: 0.1, C: 0.1, CP: 0.2, L: 0.1, Z: 0.05, NPN: 0.3, PNP: 0.3, NJF: 0.15, NMOS: 0.15 };
/** what a tolerance refers to, where it is not the printed value */
export const spreadOf = (kind: PartKind) => (kind === "NPN" || kind === "PNP" ? "gain" : kind === "NJF" || kind === "NMOS" ? "current" : "value");

/** how far one part of one board is from its printed value: 1 in Teaching mode */
export function deviation(mode: LabMode, board: string, id: string, p: Pick<PartDef, "kind">): number {
  return mode === "real" ? 1 + (TOLERANCE[p.kind] ?? 0) * scatter(`${board}/${id}`) : 1;
}

/** errors of the trainer's sources against their printed or dialled value. ASSUMED. */
export const SOURCE_ERROR: Record<string, number> = { ps: 0.02, adj: 0.02, "fg.amp": 0.03, "fg.freq": 0.03, ac: 0.03 };
export function sourceFactor(mode: LabMode, kind: keyof typeof SOURCE_ERROR, id: string): number {
  return mode === "real" ? 1 + SOURCE_ERROR[kind] * scatter(`KL-21001/${id}`) : 1;
}

/** the FNIRSI-1013D with its probe. Bandwidth, accuracy and input resistance: fnirsi.com/products/1013d;
 *  probe capacitance, noise and the 8 bits are ASSUMED (noise: owners report 6–9 mV pp at 50 mV/div). */
export const SCOPE_LIMITS = {
  accuracy: 0.02,
  probe: { 1: { r: 1e6, c: 100e-12, band: 5e6 }, 10: { r: 10e6, c: 15e-12, band: 100e6 } },
  /** rms noise, divisions */
  noise: 0.018,
  counts: 256,
  /** below this a signal is too small on the screen to count its frequency (divisions pp) */
  minFreq: 0.3,
} as const;

/** how far one extreme of a trace may be off through noise and the 8-bit steps, volts */
export const scopeNoise = (vdiv: number) => vdiv * (3.5 * SCOPE_LIMITS.noise + 8 / SCOPE_LIMITS.counts);

/** thermal time runs this many times faster than real time */
export const THERMAL_SPEED: Record<LabMode, number> = { teach: 5, real: 1 };
