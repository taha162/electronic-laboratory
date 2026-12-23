/** What an assignment allows to be changed. The bench warns by it, and the server checks it again. */
import type { Snapshot } from "@/store/saved";
import { AIDS, type Aid, type Spec } from "./spec";
import type { Used } from "./record";

export type Breach =
  | { k: "board" | "sources" | "mode" }
  /** cords or parts of the prepared circuit that are gone */
  | { k: "cords"; n: number }
  | { k: "part" | "value" | "range"; name: string }
  | { k: "added"; n: number; max: number }
  | { k: "aid"; aid: Aid };

const SOURCES = /^(fg|adj)\./;
export function breaches(spec: Spec, s: Snapshot, used: Used[] = []): Breach[] {
  const out: Breach[] = [];
  const start = spec.start;
  const own = new Map((start?.customParts ?? []).map((p) => [p.id, p]));
  if (start && (spec.way === "start" || spec.way === "complete")) {
    if (s.moduleId !== start.moduleId) return [{ k: "board" }];
    const same = (a: string, b: string) => s.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a));
    const n = start.wires.filter((w) => !same(w.a, w.b)).length;
    if (n) out.push({ k: "cords", n });
    for (const p of start.customParts) {
      const q = s.customParts.find((x) => x.id === p.id);
      const name = p.label ?? p.text ?? p.id;
      if (!q || q.kind !== p.kind || q.gpins.join() !== p.gpins.join()) out.push({ k: "part", name });
      else if (spec.way === "complete" && (q.value !== p.value || q.model !== p.model)) out.push({ k: "value", name });
    }
  }
  if (spec.fixed && start) {
    const keys = new Set([...Object.keys(start.knobs), ...Object.keys(s.knobs)].filter((k) => SOURCES.test(k)));
    if ([...keys].some((k) => Math.abs((s.knobs[k] ?? 0) - (start.knobs[k] ?? 0)) > 1e-6)) out.push({ k: "sources" });
  }
  let added = 0;
  for (const p of s.customParts) {
    const was = own.get(p.id);
    if (!was) added++;
    const lim = p.kind === "R" ? spec.range.R : p.kind === "C" || p.kind === "CP" ? spec.range.C : null;
    // a part of the prepared circuit may keep the value it came with
    if (lim && p.value !== undefined && p.value !== was?.value && (p.value < lim[0] * 0.999 || p.value > lim[1] * 1.001)) out.push({ k: "range", name: p.label ?? p.text ?? p.id });
  }
  if (spec.added !== null && added > spec.added) out.push({ k: "added", n: added, max: spec.added });
  if (spec.mode !== "any" && (s.labMode ?? "teach") !== spec.mode) out.push({ k: "mode" });
  for (const a of AIDS) if (!spec.aids[a] && used.includes(a)) out.push({ k: "aid", aid: a });
  return out;
}
