/** What the marker and the rules found, in words. */
import type { Breach } from "@/assign/limits";
import type { Why } from "@/assign/grade";
import type { Measure, Task } from "@/assign/spec";
import { jackLabel } from "@/lab/experimentActions";
import { getModule } from "@/lab/modules";
import { show } from "@/lab/results";
import { reading, si } from "@/lab/units";
import type { Snapshot } from "@/store/saved";
import { T, type TWord } from "./words";

export type Lang = "en" | "ar";
/** kept in its own direction inside a sentence */
export const iso = (x: string | number) => `\u2068${x}\u2069`;
const ltr = (x: string | number) => `\u2066${x}\u2069`;
export const say = (lang: Lang) => (k: TWord, v: Record<string, string | number> = {}) => T[k][lang].replace(/\{(\w+)\}/g, (m, x) => (x in v ? iso(v[x]) : m));
export const joined = (lang: Lang, x: string[]) => x.join(lang === "ar" ? "، " : ", ");

/** times come from the server and are shown as the clock in Baghdad shows them, wherever the device is */
export const clock = (lang: Lang, d: string | number) => new Date(d).toLocaleString(lang === "ar" ? "ar-IQ-u-nu-latn" : "en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Baghdad" });

const V = (v: number, unit: "V" | "A") => ltr(reading(v, unit));
const range = (w: ReturnType<typeof say>, min: number | null, max: number | null, f: (x: number) => string) =>
  min !== null && max !== null ? (min === max ? f(min) : w("between", { a: f(min), b: f(max) })) : min !== null ? w("atLeast", { a: f(min) }) : max !== null ? w("atMost", { a: f(max) }) : "—";
const plain = (x: number) => ltr(show(x));

export function whyText(lang: Lang, why: Why, t?: Task): string {
  const w = say(lang);
  const unit = t && "m" in t ? t.m.unit : "V";
  switch (why.k) {
    case "in":
    case "low":
    case "high":
      return w("w_in", { g: V(why.got, unit), r: range(w, why.min, why.max, (x) => V(x, unit)) });
    case "match":
    case "differs":
      return w("w_match", { s: V(why.said, unit), g: V(why.got, unit), t: ltr(`${+(why.tol * 100).toFixed(1)} %`) });
    case "wired":
      return w("w_wired", { a: why.miss, b: why.extra, c: why.parts, d: why.more });
    case "count":
      return w("w_count", { n: why.n, r: range(w, why.min, why.max, plain) });
    case "unsafe":
      return w("w_unsafe", { x: joined(lang, [...why.limit, ...why.hot.map((h) => `${h.name} (${ltr(`${reading(h.w, "W")} / ${reading(h.max, "W")}`)})`), ...(why.burnt ? [w("w_burnt", { n: why.burnt })] : [])]) });
    default:
      return w(`w_${why.k}`);
  }
}

export function breachText(lang: Lang, b: Breach): string {
  const w = say(lang);
  switch (b.k) {
    case "cords":
      return w("b_cords", { n: b.n });
    case "part":
    case "value":
    case "range":
      return w(`b_${b.k}`, { n: b.name });
    case "added":
      return w("b_added", { n: b.n, m: b.max });
    case "aid":
      return w("b_aid", { n: w(`a_${b.aid}`) });
    default:
      return w(`b_${b.k}`);
  }
}

/** a part of the board or of the prepared circuit by the name that is printed on it */
export function partLabel(id: string, s: Pick<Snapshot, "moduleId" | "customParts"> | null): string {
  const own = id.slice(2);
  const p = id.startsWith("u.") ? s?.customParts.find((x) => x.id === own) : s && getModule(s.moduleId).parts.find((x) => x.id === own);
  return p?.label ?? p?.text ?? own;
}
export function measureText(lang: Lang, m: Measure, s: Pick<Snapshot, "moduleId" | "customParts"> | null): string {
  const w = say(lang);
  const at = m.where;
  const name = (j: string) => jackLabel(j, s?.moduleId ?? "breadboard");
  return [
    `${w(m.unit === "A" ? "amps" : "volts")} ${w(`q_${m.q}`)}`,
    at.by === "points" ? w("m_points", { a: name(at.a), b: name(at.b) }) : at.by === "inst" ? w("m_inst", { a: w(`i_${at.inst}`) }) : w("m_part", { a: partLabel(at.id, s) }),
    m.when?.f ? w("m_f", { f: ltr(si(m.when.f, "Hz")) }) : "",
    m.when?.vp ? w("m_vp", { v: ltr(si(m.when.vp, "V")) }) : "",
  ]
    .filter(Boolean)
    .join(lang === "ar" ? "، " : ", ");
}
/** the unit a value is written in */
export const typed = (m: Pick<Measure, "unit" | "q">) => (m.unit === "A" ? "mA" : m.q === "pp" ? "V p-p" : m.q === "ac" ? "V RMS" : "V");
