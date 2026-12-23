/** What a key of the shared bench is called, for the history, the conflicts and the comments. */
import { jackLabel, leadName } from "@/lab/experimentActions";
import { MODULE_BY_ID } from "@/lab/modules";
import { valueText } from "@/lab/stock";
import { adjVoltage, fgAmplitudeVpp, TRAINER_KNOBS } from "@/lab/trainer";
import type { Pair } from "@/share/core";
import { fmtEng } from "@/sim/measure";
import { t, type TKey } from "../i18n";
import { KINDS } from "../kinds";
import { W, type Word } from "./words";

type Lang = "ar" | "en";
const ltr = (x: string) => `\u2066${x}\u2069`;
const fill = (k: Word, lang: Lang, v: Record<string, string | number> = {}) => W[k][lang].replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));

export function partName(v: unknown, lang: Lang): string {
  const p = v as { kind?: string; value?: number; model?: string } | null;
  if (!p?.kind) return W.k_partGone[lang];
  const what = p.value !== undefined ? valueText(p.kind as "R", p.value) + (p.kind === "R" ? "Ω" : p.kind === "C" || p.kind === "CP" ? "F" : "") : p.model;
  return `${KINDS[p.kind]?.[lang] ?? p.kind}${what ? ` ${ltr(what)}` : ""}`;
}
function knobText(k: string, v: number): string {
  const def = TRAINER_KNOBS.find((x) => x.id === k);
  if (def?.detents) return def.marks?.[Math.round(v)] ?? String(v);
  if (k === "fg.amp") return `${fgAmplitudeVpp(v).toFixed(2)} Vpp`;
  if (k === "adj.v") return `±${adjVoltage(v).toFixed(1)} V`;
  return `${Math.round(v * 100)} %`;
}
/** one key with its value; null = it was taken away. `was` = what stood there, if that is known */
export function describe(k: string, v: unknown, board: string, lang: Lang, was?: unknown): string {
  const [head, name = ""] = k.split(/\/(.*)/s);
  const gone = (x: string) => (v === null ? fill("gone", lang, { x }) : x);
  switch (head) {
    case "wire": {
      const [a, b] = name.split("--");
      return gone(fill("k_wire", lang, { a: ltr(jackLabel(a, board)), b: ltr(jackLabel(b, board)) }));
    }
    case "part":
      return gone(partName(v ?? was, lang));
    case "lead":
      return v === null ? fill("k_leadOff", lang, { a: ltr(leadName(name)) }) : fill("k_lead", lang, { a: ltr(leadName(name)), b: ltr(jackLabel(v as string, board)) });
    case "module":
      return fill("k_module", lang, { a: ltr(MODULE_BY_ID[v as string]?.code ?? String(v)) });
    case "power":
      return `${W.k_power[lang]}: ${W[v ? "k_on" : "k_off"][lang]}`;
    case "mode":
      return `${W.k_mode[lang]}: ${t(lang, v === "real" ? "mode_real" : "mode_teach")}`;
    case "dmm":
    case "dmm2":
      return `${fill("k_dmm", lang, { n: head === "dmm" ? 1 : 2 })}: ${t(lang, `fn_${v as "dcv"}` as TKey)}`;
    case "knob":
      return `${fill("k_knob", lang, { a: ltr(TRAINER_KNOBS.find((x) => x.id === name)?.label || (name === "adj.v" ? "ADJUST POWER" : name.split(".").pop()!.toUpperCase())) })}: ${ltr(knobText(name, v as number))}`;
    case "scope":
      return `${W.k_scope[lang]} (${ltr(`${name}${typeof v === "number" && name.endsWith("div") ? ` ${fmtEng(v, name === "tdiv" ? "s" : "V")}` : ""}`)})`;
    case "damaged":
      return fill(v === null ? "k_fixed" : "k_burnt", lang, { a: ltr(name.replace(/^[mu]\./, "")) });
    case "fuse":
      return fill("k_fuse", lang, { n: name === "dmm" ? 1 : 2 });
    default:
      return k;
  }
}
/** what a comment is about: a key of the bench, a part printed on the board, or a socket */
export function aboutName(a: string, board: string, lang: Lang, at: (k: string) => unknown): string {
  if (a.startsWith("part/")) return partName(at(a), lang);
  if (a.startsWith("wire/")) return describe(a, {}, board, lang);
  if (a.startsWith("lead/")) return fill("k_leadName", lang, { a: ltr(leadName(a.slice(5))) });
  if (/^(tr|m):/.test(a)) return fill("k_point", lang, { a: ltr(jackLabel(a, board)) });
  if (a === "dmm" || a === "dmm2") return fill("k_dmm", lang, { n: a === "dmm" ? 1 : 2 });
  return ltr(a.replace(/^m\./, ""));
}
/** a change in a few words: what matters first, and how much more there is */
export function sum(set: Pair[], board: string, lang: Lang, was: (k: string) => unknown = () => undefined): string {
  const mod = (set.find(([k]) => k === "module")?.[1] as string) ?? board;
  const rank = (k: string) => ["module", "part", "wire", "lead", "power", "dmm", "dmm2", "mode", "knob", "fuse", "damaged", "scope"].indexOf(k.split("/")[0]);
  const list = [...set].sort((a, b) => rank(a[0]) - rank(b[0]) || +(a[1] === null) - +(b[1] === null));
  // a change of board takes everything of the old one along: that goes without saying
  const shown = list[0]?.[0] === "module" ? list.filter(([, v]) => v !== null) : list;
  const seen = new Set<string>();
  const words = shown.map(([k, v]) => (k.startsWith("scope/") ? (seen.has("scope") ? "" : (seen.add("scope"), describe(k, v, mod, lang))) : describe(k, v, mod, lang, was(k)))).filter(Boolean);
  const n = words.length - 2;
  return words.slice(0, 2).join(lang === "ar" ? "، " : ", ") + (n > 0 ? ` ${fill("more", lang, { n })}` : "");
}
