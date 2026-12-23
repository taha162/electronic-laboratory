/**
 * What the picture on the oscilloscope means, and which setting hides something. Facts of the
 * acquired record and the settings only; a cause inside the circuit is worded as a likely one.
 */
import { measure } from "@/sim/measure";
import type { SimResult } from "@/sim/types";
import { DIV_X, type ScopeFrame } from "@/scope/renderScope";
import { SEQ_TDIV, vdivSteps, type ScopeSettings } from "@/store/saved";
import type { Act } from "./guide";
import { reading } from "./units";

export interface ScopeRemark {
  id: string;
  tone: "warn" | "info";
  /** without the setting's name, for a first hint */
  hint: { en: string; ar: string };
  en: string;
  ar: string;
  act?: Act;
}
const L = (s: string) => `\u2066${s}\u2069`;

/** V/div at which a trace between `lo` and `hi` (V, about the zero line) fills most of the screen */
export function fitting(lo: number, hi: number, probe: 1 | 10) {
  const steps = vdivSteps(probe);
  return steps.find((v) => Math.max(Math.abs(lo), Math.abs(hi)) <= v * 3.6) ?? steps[steps.length - 1];
}

/** the share of the time the wave stays within 2 % of its top and of its bottom */
export function flats(t: Float64Array, v: Float64Array): { top: number; bottom: number } {
  const m = measure(t, v);
  if (!(m.vpp > 0)) return { top: 0, bottom: 0 };
  let top = 0,
    bottom = 0;
  for (let i = 1; i < t.length; i++) {
    const dt = t[i] - t[i - 1];
    if (v[i] > m.max - 0.02 * m.vpp) top += dt;
    if (v[i] < m.min + 0.02 * m.vpp) bottom += dt;
  }
  const T = t[t.length - 1] - t[0];
  return { top: top / T, bottom: bottom / T };
}

export function adviseScope(f: ScopeFrame, s: ScopeSettings, res: SimResult, want?: [Partial<ScopeSettings["ch"][0]>, Partial<ScopeSettings["ch"][1]>]): ScopeRemark[] {
  const out: ScopeRemark[] = [];
  let period = 0;
  ([0, 1] as const).forEach((i) => {
    const c = s.ch[i],
      raw = res.data[`ch${i + 1}`];
    if (!c.on || !f.connected[i] || !raw) return;
    const n = L(`CH${i + 1}`),
      m = measure(res.t, raw),
      small = c.vdiv * 0.25;
    if (m.vpp > 1e-3 && m.period > 0) period = Math.max(period, m.period);
    const wanted = want?.[i].coupling;
    if (c.coupling === "GND") {
      out.push({ id: `gnd${i}`, tone: "warn", hint: { en: `The line of ${n} is not the voltage of the circuit.`, ar: `خط ${n} ليس فولتية الدائرة.` }, en: `The coupling of ${n} is on GND: its input is disconnected, and the line only shows where zero is.`, ar: `اقتران ${n} على ${L("GND")}: دخله مفصول، والخط يبيّن موضع الصفر فقط.`, act: { do: "scope", ch: i, set: { coupling: "DC" } } });
      return;
    }
    if (c.coupling === "AC" && Math.abs(m.mean) > Math.max(small, 0.1 * m.vpp))
      out.push({
        id: `ac${i}`,
        tone: wanted === "AC" ? "info" : "warn",
        hint: { en: `The trace of ${n} is not at its true height on the screen.`, ar: `موجة ${n} ليست على ارتفاعها الحقيقي في الشاشة.` },
        en: `${n} is AC-coupled: the average of ${reading(m.mean, "V")} is taken away and the wave is centred on zero. Use DC coupling to see the true level.`,
        ar: `${n} على اقتران ${L("AC")}: المتوسط ${L(reading(m.mean, "V"))} محذوف والموجة متمركزة حول الصفر. استعمل اقتران ${L("DC")} لرؤية المستوى الحقيقي.`,
        ...(wanted === "AC" ? {} : { act: { do: "scope", ch: i, set: { coupling: "DC" } } as Act }),
      });
    const shift = c.coupling === "AC" ? m.mean : 0,
      [lo, hi] = [m.min - shift, m.max - shift],
      fit = fitting(lo, hi, c.probe);
    if (f.clip[i])
      out.push({ id: `clip${i}`, tone: "warn", hint: { en: `Part of the trace of ${n} is off the screen.`, ar: `جزء من موجة ${n} خارج الشاشة.` }, en: `The flat edge of ${n} is the edge of the screen, not of the circuit. A larger V/div (about ${fit}) shows the whole wave.`, ar: `الحافة المسطحة في ${n} هي حد الشاشة لا حد الدائرة. قيمة ${L("V/div")} أكبر (نحو ${L(String(fit))}) تُظهر الموجة كلها.`, act: { do: "scope", ch: i, set: { vdiv: fit, pos: 0 } } });
    else if (m.vpp > 1e-3 && m.vpp < small)
      // a small ripple on a high level cannot be shown larger without losing the level
      out.push({ id: `small${i}`, tone: fit < c.vdiv ? "warn" : "info", hint: { en: `The trace of ${n} looks flat, but it is not.`, ar: `تبدو موجة ${n} خطًا مستقيمًا لكنها ليست كذلك.` }, en: `${n} varies by ${reading(m.vpp, "V")} peak to peak, less than a quarter of a division at ${c.vdiv} V/div.`, ar: `تتغير ${n} بمقدار ${L(`${reading(m.vpp, "V")} p-p`)}، أي أقل من ربع مربع عند ${L(`${c.vdiv} V/div`)}.`, ...(fit < c.vdiv ? { act: { do: "scope", ch: i, set: { vdiv: fit, pos: 0 } } as Act } : {}) });
    else if (m.vpp >= small) {
      const q = flats(res.t, raw);
      // a square wave rests on both levels by nature
      if (q.top + q.bottom < 0.9 && Math.max(q.top, q.bottom) > 0.14) {
        const top = q.top > 0.14,
          bottom = q.bottom > 0.14;
        const [en, ar] = top && bottom ? ["top and bottom", "الأعلى والأسفل"] : top ? ["top", "الأعلى"] : ["bottom", "الأسفل"];
        out.push({ id: `flat${i}`, tone: "info", hint: { en: `The wave on ${n} has a flat part.`, ar: `في موجة ${n} جزء مسطح.` }, en: `${n} is flat at the ${en}: there the voltage stops following the input. In a diode circuit a diode starts or stops conducting; in an amplifier the transistor is likely cut off or saturated.`, ar: `${n} مسطحة في ${ar}: هناك تتوقف الفولتية عن تتبع الدخل. في دائرة الدايود يبدأ الدايود التوصيل أو يتوقف؛ وفي المكبر يكون الترانزستور غالبًا في القطع أو التشبع.` });
      }
    }
  });
  if (period) {
    const shown = (s.tdiv * DIV_X) / period;
    const best = SEQ_TDIV.find((v) => (v * DIV_X) / period >= 2) ?? 5e-2;
    if (shown > 40 || shown < 0.7)
      out.push({ id: "tdiv", tone: "warn", hint: { en: "The time scale does not suit this frequency.", ar: "مقياس الزمن لا يناسب هذا التردد." }, en: shown > 40 ? `About ${Math.round(shown)} periods are squeezed into the screen. A smaller time/div shows the shape.` : "Less than one period is on the screen. A larger time/div shows the whole wave.", ar: shown > 40 ? `نحو ${L(String(Math.round(shown)))} دورة مضغوطة في الشاشة. زمن أصغر لكل مربع يُظهر الشكل.` : "أقل من دورة واحدة على الشاشة. زمن أكبر لكل مربع يُظهر الموجة كاملة.", act: { do: "tdiv", v: best } });
  }
  if (f.waiting)
    out.push({ id: "trig", tone: "warn", hint: { en: "The screen is not being renewed.", ar: "الشاشة لا تتجدد." }, en: "The scope waits for the trigger level, and the signal never crosses it. Bring the level inside the wave, or use Auto.", ar: "الراسم ينتظر مستوى القدح والإشارة لا تعبره. اجعل المستوى داخل الموجة أو استعمل Auto." });
  return out;
}
