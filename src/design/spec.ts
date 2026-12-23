/**
 * What is asked of a design: a structured form, and nothing else. The page fills it in, the reader
 * of free text fills it in (understand.ts), and a language model on a server could one day fill it in;
 * whoever does, the same check here decides what is missing, impossible or assumed.
 */
import type { L10n } from "@/lab/experiments";
import type { DesignKind, DesignRecord } from "./record";

/** a run of Latin text kept in its own order inside an Arabic sentence */
export const L = (s: string) => `\u2066${s}\u2069`;

export interface Field {
  id: string;
  name: L10n;
  /** what it decides, where the name does not say it */
  hint?: L10n;
  type: "num" | "choice";
  units?: [string, number][];
  min?: number;
  max?: number;
  choices?: [string, L10n][];
  /** assumed when it is not given; absent = the circuit cannot be designed without it */
  def?: number | string;
  /** the field may say "nothing" (stored as 0) */
  none?: L10n;
}
export interface Spec {
  kind: DesignKind;
  v: Record<string, number | string>;
  /** fields the user gave; the others stand on an assumption */
  given: string[];
}

const V: Field["units"] = [["V", 1]],
  MA: Field["units"] = [["mA", 1e-3]],
  R: Field["units"] = [["Ω", 1], ["kΩ", 1e3], ["MΩ", 1e6]],
  HZ: Field["units"] = [["Hz", 1], ["kHz", 1e3]],
  PC: Field["units"] = [["%", 0.01]];

const supply = (min = 3): Field => ({ id: "vs", name: { en: "Supply voltage", ar: "جهد التغذية" }, type: "num", units: V, min, max: 18, hint: { en: "The trainer gives +5 V, +12 V, or 3 to 18 V from V+.", ar: `يعطي الجهاز ${L("+5 V")} أو ${L("+12 V")}، أو من 3 إلى 18 فولت من المخرج ${L("V+")}.` } });
const vary = (def: number): Field => ({ id: "vary", name: { en: "The supply may be off by ±", ar: "قد يختلف جهد التغذية بمقدار ±" }, type: "num", units: PC, min: 0, max: 0.3, def });
const tol = (def: number, en = "Allowed error ±", ar = "الخطأ المسموح ±"): Field => ({ id: "tol", name: { en, ar }, type: "num", units: PC, min: 0.005, max: 0.5, def });
const load = (min = 100, def?: number): Field => ({ id: "rl", name: { en: "Load resistance", ar: "مقاومة الحمل" }, type: "num", units: R, min, max: 1e6, ...(def !== undefined ? { def } : {}), none: { en: "no load", ar: "بلا حمل" }, hint: { en: "What the output feeds. It changes the result.", ar: "ما يغذيه الخرج. قيمتها تغيّر النتيجة." } });
const led: Field = { id: "led", name: { en: "LED", ar: "الثنائي الضوئي" }, type: "choice", choices: [["LED_RED", { en: "red", ar: "أحمر" }], ["LED_GRN", { en: "green", ar: "أخضر" }], ["LED_YEL", { en: "yellow", ar: "أصفر" }]], def: "LED_RED" };
const ledI: Field = { id: "i", name: { en: "LED current", ar: "تيار الـLED" }, type: "num", units: MA, min: 1e-3, max: 25e-3, def: 10e-3 };
const npn: Field = { id: "q", name: { en: "Transistor", ar: "الترانزستور" }, type: "choice", choices: [["2N3904", { en: "2N3904", ar: L("2N3904") }], ["C1815", { en: "2SC1815", ar: L("2SC1815") }]], def: "2N3904" };
const winding: Field = { id: "ac", name: { en: "AC source", ar: "مصدر التيار المتناوب" }, type: "choice", choices: [["9", { en: "9 V RMS, one winding", ar: `ملف واحد ${L("9 V RMS")}` }], ["18", { en: "18 V RMS, both windings", ar: `الملفان معًا ${L("18 V RMS")}` }]], def: "9", hint: { en: "The trainer's transformer, 50 Hz.", ar: `محول الجهاز، ${L("50 Hz")}.` } };
const dcLoad = (max: number): Field => ({ id: "i", name: { en: "Load current", ar: "تيار الحمل" }, type: "num", units: MA, min: 0.5e-3, max });
const ripple: Field = { id: "rip", name: { en: "Largest ripple (peak to peak)", ar: "أكبر تموج مقبول (من القمة إلى القمة)" }, type: "num", units: V, min: 0.05, max: 5, def: 1 };
const cutoff = (min: number, max: number): Field => ({ id: "fc", name: { en: "Cut-off frequency", ar: "تردد القطع" }, type: "num", units: HZ, min, max, hint: { en: "Where the output has fallen to 70.7 % (−3 dB).", ar: `التردد الذي يهبط عنده الخرج إلى ${L("70.7 %")} (${L("−3 dB")}).` } });

/** asked of every design */
export const COMMON: Field[] = [
  { id: "parts", name: { en: "Resistors to choose from", ar: "المقاومات المتاحة" }, type: "choice", choices: [["e12", { en: "E12 series (61 values)", ar: `سلسلة ${L("E12")} (61 قيمة)` }], ["basic", { en: "short series (11 values)", ar: "المجموعة المختصرة (11 قيمة)" }]], def: "e12" },
  { id: "aim", name: { en: "Prefer", ar: "الأفضلية" }, type: "choice", choices: [["simple", { en: "fewest parts", ar: "أقل عدد من القطع" }], ["close", { en: "closest result", ar: "أقرب نتيجة" }]], def: "simple" },
];

export interface About {
  kind: DesignKind;
  name: L10n;
  /** what it is for, in a line */
  does: L10n;
  fields: Field[];
}
export const DESIGNS: About[] = [
  {
    kind: "divider",
    name: { en: "Voltage divider with a load", ar: "مقسم جهد مع حمل" },
    does: { en: "a lower voltage from a steady supply", ar: "جهد أقل من مصدر ثابت" },
    fields: [supply(), { id: "vo", name: { en: "Output voltage", ar: "جهد الخرج" }, type: "num", units: V, min: 0.1, max: 17 }, load(), tol(0.05), vary(0), { id: "imax", name: { en: "Most current from the supply", ar: "أكبر تيار من المصدر" }, type: "num", units: MA, min: 0.1e-3, max: 0.1, def: 10e-3 }],
  },
  {
    kind: "led",
    name: { en: "LED with its resistor", ar: "ثنائي ضوئي مع مقاومته" },
    does: { en: "the right current for an LED", ar: "التيار المناسب للـLED" },
    fields: [supply(), led, ledI, tol(0.2), vary(0)],
  },
  {
    kind: "lowpass",
    name: { en: "RC low-pass filter", ar: "مرشح RC للترددات المنخفضة" },
    does: { en: "keeps slow signals, holds back fast ones", ar: "يمرر الإشارات البطيئة ويضعف السريعة" },
    fields: [cutoff(100, 50e3), load(4.7e3, 0), tol(0.1)],
  },
  {
    kind: "highpass",
    name: { en: "RC high-pass filter", ar: "مرشح RC للترددات العالية" },
    does: { en: "keeps fast signals, blocks DC", ar: "يمرر الإشارات السريعة ويحجب المستمر" },
    fields: [cutoff(20, 10e3), load(1e3, 0), tol(0.1)],
  },
  {
    kind: "zener",
    name: { en: "Zener voltage regulator", ar: "منظم جهد بالزينر" },
    does: { en: "holds a voltage while supply and load change", ar: "يثبت الجهد مع تغير المصدر والحمل" },
    fields: [supply(6), { id: "vo", name: { en: "Output voltage", ar: "جهد الخرج" }, type: "num", units: V, min: 2, max: 15, hint: { en: "The drawer has Zeners for 5.1 V and 10 V.", ar: `في الدرج زينر ${L("5.1 V")} و ${L("10 V")}.` } }, { ...dcLoad(60e-3), name: { en: "Largest load current", ar: "أكبر تيار للحمل" } }, tol(0.05), vary(0.1), { id: "iz", name: { en: "Smallest Zener current", ar: "أقل تيار في الزينر" }, type: "num", units: MA, min: 1e-3, max: 20e-3, def: 5e-3, hint: { en: "Below it the voltage is no longer held.", ar: "تحته لا يبقى الجهد ثابتًا." } }],
  },
  {
    kind: "half",
    name: { en: "Half-wave rectifier with a capacitor", ar: "مقوّم نصف موجة مع متسعة" },
    does: { en: "DC from AC with one diode", ar: "تيار مستمر من متناوب بدايود واحد" },
    fields: [winding, dcLoad(60e-3), ripple, { id: "vo", name: { en: "Output voltage, at least", ar: "جهد الخرج، على الأقل" }, type: "num", units: V, min: 1, max: 30, def: 0, none: { en: "any", ar: "أي جهد" } }],
  },
  {
    kind: "bridge",
    name: { en: "Bridge rectifier with a capacitor", ar: "مقوّم جسري مع متسعة" },
    does: { en: "DC from both halves of the wave", ar: "تيار مستمر من نصفي الموجة" },
    fields: [winding, dcLoad(60e-3), ripple, { id: "vo", name: { en: "Output voltage, at least", ar: "جهد الخرج، على الأقل" }, type: "num", units: V, min: 1, max: 30, def: 0, none: { en: "any", ar: "أي جهد" } }],
  },
  {
    kind: "ce",
    name: { en: "Common-emitter amplifier", ar: "مضخم الباعث المشترك" },
    does: { en: "a small signal made larger", ar: "تكبير إشارة صغيرة" },
    fields: [supply(6), { id: "gain", name: { en: "Voltage gain", ar: "كسب الجهد" }, type: "num", units: [["×", 1]], min: 2, max: 300 }, load(1e3), tol(0.2, "Allowed error of the gain ±", "الخطأ المسموح في الكسب ±"), { id: "swing", name: { en: "Output signal (peak to peak)", ar: "إشارة الخرج (من القمة إلى القمة)" }, type: "num", units: V, min: 0.1, max: 12, def: 1 }, { id: "flow", name: { en: "Lowest signal frequency", ar: "أدنى تردد للإشارة" }, type: "num", units: HZ, min: 20, max: 1000, def: 100 }, { id: "ic", name: { en: "Collector current", ar: "تيار المجمع" }, type: "num", units: MA, min: 0.2e-3, max: 10e-3, def: 1e-3 }, npn],
  },
  {
    kind: "switch",
    name: { en: "Transistor switch for an LED", ar: "مفتاح ترانزستور يشغّل LED" },
    does: { en: "a small current switches a larger one", ar: "تيار صغير يتحكم بتيار أكبر" },
    fields: [supply(), led, ledI, tol(0.2), { id: "von", name: { en: "Control voltage for ON", ar: "جهد التحكم عند التشغيل" }, type: "num", units: V, min: 3, max: 18, def: 5 }, { id: "over", name: { en: "Collector current ÷ base current", ar: "تيار المجمع ÷ تيار القاعدة" }, type: "num", units: [["×", 1]], min: 5, max: 50, def: 10, hint: { en: "Well below the gain, so that the transistor saturates.", ar: "أقل بكثير من الكسب كي يتشبع الترانزستور." } }, npn],
  },
];
export const ABOUT = Object.fromEntries(DESIGNS.map((d) => [d.kind, d])) as Record<DesignKind, About>;
export const fieldsOf = (kind: DesignKind): Field[] => [...ABOUT[kind].fields, ...COMMON];

export type Fault = { field: string; why: "missing" | "number" | "low" | "high" | "choice" };
/** the form as it stands, checked: a full specification, or what keeps it from being one */
export function readSpec(kind: DesignKind, raw: Record<string, unknown>): { spec: Spec; faults: Fault[] } {
  const spec: Spec = { kind, v: {}, given: [] };
  const faults: Fault[] = [];
  for (const f of fieldsOf(kind)) {
    const x = raw[f.id];
    if (x === undefined || x === null || x === "") {
      if (f.def === undefined) faults.push({ field: f.id, why: "missing" });
      else spec.v[f.id] = f.def;
      continue;
    }
    if (f.type === "choice") {
      if (typeof x !== "string" || !f.choices!.some(([k]) => k === x)) faults.push({ field: f.id, why: "choice" });
      else spec.v[f.id] = x;
    } else if (typeof x !== "number" || !Number.isFinite(x)) faults.push({ field: f.id, why: "number" });
    else if (f.none && x === 0) spec.v[f.id] = 0;
    else if (x < f.min! * 0.9999) faults.push({ field: f.id, why: "low" });
    else if (x > f.max! * 1.0001) faults.push({ field: f.id, why: "high" });
    else spec.v[f.id] = x;
    if (f.id in spec.v) spec.given.push(f.id);
  }
  return { spec, faults };
}
/** the specification of a design that was kept with its circuit; null = it no longer makes sense */
export function specOf(d: Pick<DesignRecord, "kind" | "form" | "given">): Spec | null {
  const { spec, faults } = readSpec(d.kind, d.form);
  return faults.length ? null : { ...spec, given: d.given ?? spec.given };
}
/** the assumptions a specification stands on */
export const assumedFields = (s: Spec): Field[] => fieldsOf(s.kind).filter((f) => !s.given.includes(f.id));

/** a value of a field in words: "3.3 V", "10 kΩ", "no load" */
export function fieldText(f: Field, x: number | string): L10n {
  if (f.type === "choice") return f.choices!.find(([k]) => k === x)?.[1] ?? { en: String(x), ar: String(x) };
  if (f.none && x === 0) return f.none;
  const [u, k] = bestUnit(f, x as number);
  const s = `${+((x as number) / k).toPrecision(4)} ${u}`.replace(" ×", "");
  return { en: s, ar: L(s) };
}
export const bestUnit = (f: Field, x: number): [string, number] => [...f.units!].reverse().find(([, k]) => Math.abs(x) >= k * 0.9999) ?? f.units![0];
