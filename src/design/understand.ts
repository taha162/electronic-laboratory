/**
 * A sentence read into the form: "red LED from 9 V at 15 mA", "مقسم جهد من 12 إلى 5 فولت لحمل 10 كيلو".
 * It looks for the words and numbers it knows, on this device, and says which it used and which not.
 * It designs nothing: its answer is a filled-in form, checked by readSpec like any other. A language
 * model on a server could one day stand in its place, with the same answer and the same check.
 */
import type { DesignKind } from "./record";
import { ABOUT, fieldsOf } from "./spec";

export interface Reading {
  kind: DesignKind | null;
  form: Record<string, number | string>;
  /** numbers in the sentence that could not be given a place */
  left: string[];
}

const KINDS: [DesignKind, RegExp][] = [
  ["switch", /switch|مفتاح/],
  ["ce", /amplif|common.?emitter|مضخم|مكبر|تكبير|تضخيم|باعث مشترك|الباعث المشترك/],
  ["zener", /zener|regulat|stabili|زينر|منظم|تثبيت/],
  ["bridge", /bridge|full.?wave|جسر|قنطر|موجة كاملة/],
  ["half", /half.?wave|rectif|نصف موجة|نصف الموجة|مقوم|تقويم/],
  ["lowpass", /low.?pass|منخفض|تمرير واطئ/],
  ["highpass", /high.?pass|عالي|العالية/],
  ["led", /\bleds?\b|ليد|لد\b|ضوئي/],
  ["divider", /divider|مقسم|مجزئ/],
];
type Dim = "V" | "A" | "Ω" | "Hz" | "%" | "×";
const UNITS: [RegExp, Dim, number][] = [
  [/^(?:mv|ملي ?فولت)/, "V", 1e-3],
  [/^(?:v(?!\w)|volts?|فولت)/, "V", 1],
  [/^(?:ma(?!\w)|milli ?amps?|ملي ?[أا]مبير|مل[يى] ?[أا]مبير)/, "A", 1e-3],
  [/^(?:[µμu]a(?!\w)|مايكرو ?[أا]مبير|ميكرو ?[أا]مبير)/, "A", 1e-6],
  [/^(?:a(?!\w)|amps?|[أا]مبير)/, "A", 1],
  [/^(?:khz|كيلو ?هرتز)/, "Hz", 1e3],
  [/^(?:hz|هرتز|ه[يـ]رتز)/, "Hz", 1],
  [/^(?:mω|mohm|megohm|ميغا ?[أا]وم)/, "Ω", 1e6],
  [/^(?:kω|kohm|k ohm|kilo-?ohms?|كيلو ?[أا]وم|k(?!\w)|كيلو(?! ?[هأا]))/, "Ω", 1e3],
  [/^(?:ω|ohms?|[أا]وم)/, "Ω", 1],
  [/^(?:%|percent|بالمئة|بالمائة)/, "%", 0.01],
  [/^(?:times|x(?!\w)|×|مرة|مرات|ضعف|أضعاف)/, "×", 1],
];
/** words that say what a number is, by the field they name; looked for before the number, then right after it */
const NEAR: [RegExp, Partial<Record<Dim, string>>][] = [
  [/control|driv|تحكم/, { V: "von" }],
  [/ripple|تموج/, { V: "rip" }],
  [/swing|signal|إشارة|اشارة/, { V: "swing" }],
  [/collector|مجمع/, { A: "ic" }],
  [/at most|max|most|لا يزيد|أقصى|اقصى|الأكثر/, { A: "imax" }],
  [/output|out\b|\bto\b|خرج|إلى|الى|\bget\b/, { V: "vo" }],
  [/supply|from|input|source|battery|تغذية|مصدر|من|بطارية|\bon\b/, { V: "vs", "%": "vary" }],
  [/lowest|down to|أدنى|ادنى/, { Hz: "flow" }],
  [/load|حمل/, { Ω: "rl", A: "i" }],
  [/gain|كسب|ربح|تكبير|تضخيم/, { "×": "gain" }],
  [/tolerance|error|within|خطأ|تفاوت|سماح|دقة|±/, { "%": "tol" }],
];
/** what a number of this dimension most likely is, when no word says so */
const USUAL: Record<Dim, string[]> = { V: ["vs", "vo", "von"], A: ["i", "ic", "imax"], Ω: ["rl"], Hz: ["fc", "flow"], "%": ["tol", "vary"], "×": ["gain"] };

export function readText(text: string): Reading {
  const s = text
    .slice(0, 600)
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".")
    .replace(/(\d),(\d{3})(?!\d)/g, "$1$2")
    .replace(/(\d)[,،](\d)/g, "$1.$2")
    .replace(/[ً-ْـ\u2066-\u2069]/g, "")
    .replace(/Ω/g, "ω");
  const kind = KINDS.find(([, re]) => re.test(s))?.[0] ?? null;
  const form: Reading["form"] = {};
  const left: string[] = [];
  const has = new Set(kind ? ABOUT[kind].fields.map((f) => f.id) : ["vs", "vo", "i", "rl", "fc", "gain", "tol"]);
  const put = (id: string | undefined, v: number | string) => !!id && has.has(id) && !(id in form) && ((form[id] = v), true);

  const found: { v: number; dim: Dim | null; said: string | undefined; raw: string }[] = [];
  let last = 0;
  // names of parts hold digits that are no wishes
  const plain = s.replace(/2n\d{4}|2?sc1815|1n\d{4}a?|e12/g, (m) => "·".repeat(m.length));
  for (const m of plain.matchAll(/\d+(?:\.\d+)?|\.\d+/g)) {
    const after = plain.slice(m.index + m[0].length).trimStart();
    const u = UNITS.find(([re]) => re.test(after));
    const unit = u ? after.match(u[0])![0] : "";
    const before = plain.slice(Math.max(last, m.index - 40), m.index);
    last = m.index + m[0].length;
    let v = Number(m[0]) * (u?.[2] ?? 1);
    let dim: Dim | null = u?.[1] ?? null;
    // the word nearest before the number names it; failing that, one right behind its unit
    const words = (t: string, d: Dim | null, near: boolean) =>
      NEAR.flatMap(([re, ids]) => {
        const at = near ? t.search(re) : ((k) => (k.length ? k.at(-1)!.index : -1))([...t.matchAll(new RegExp(re.source, "g"))]);
        return at < 0 ? [] : (d ? [ids[d]] : Object.values(ids)).filter((id) => id && has.has(id)).map((id) => ({ at, id: id!, d: (Object.entries(ids).find(([, y]) => y === id)![0] as Dim) }));
      }).sort((a, b) => (near ? a.at - b.at : b.at - a.at))[0];
    const tail = after.slice(unit.length).split(/[\d,.،؛;]| and | و/)[0].slice(0, 18);
    // "12 V ± 10 %": the spread belongs to the number before it
    const spread = dim === "%" && /±|\+\/-/.test(before) && found.at(-1)?.said === "vs" && has.has("vary") ? { id: "vary", d: "%" as Dim } : undefined;
    const w = spread ?? words(before, dim, false) ?? words(tail, dim, true);
    if (!dim && w) {
      dim = w.d;
      if (dim === "%") v *= 0.01;
    }
    found.push({ v, dim, said: w?.id, raw: `${m[0]}${unit ? ` ${unit}` : ""}` });
  }
  // "from 12 V to 5 V" may be said without the words: the supply is then the larger one
  const loose = found.filter((f) => f.dim === "V" && !f.said);
  if (loose.length === 2 && has.has("vs") && has.has("vo") && loose[0].v < loose[1].v) loose.reverse().forEach((f, i) => (f.said = i ? "vo" : "vs"));
  if ((kind === "half" || kind === "bridge") && !("ac" in form)) {
    const w = found.find((f) => f.dim === "V" && f.said !== "rip" && (f.v === 9 || f.v === 18));
    if (w) (form.ac = String(w.v)), found.splice(found.indexOf(w), 1);
  }
  for (const f of found.filter((x) => x.said)) if (!put(f.said, f.v)) f.said = undefined;
  for (const f of found.filter((x) => !x.said)) if (!f.dim || !USUAL[f.dim].some((id) => put(id, f.v))) left.push(f.raw);

  if (has.has("rl") && !("rl" in form) && /no load|without (?:a )?load|unloaded|بلا حمل|بدون حمل|دون حمل/.test(s)) form.rl = 0;
  if (kind && fieldsOf(kind).some((f) => f.id === "led")) {
    const c = /green|أخضر|اخضر|خضراء/.test(s) ? "LED_GRN" : /yellow|أصفر|اصفر|صفراء/.test(s) ? "LED_YEL" : /\bred\b|أحمر|احمر|حمراء/.test(s) ? "LED_RED" : null;
    if (c) form.led = c;
  }
  if (kind && fieldsOf(kind).some((f) => f.id === "q")) {
    if (/2?sc1815/.test(s)) form.q = "C1815";
    else if (/2n3904/.test(s)) form.q = "2N3904";
  }
  return { kind, form, left };
}
