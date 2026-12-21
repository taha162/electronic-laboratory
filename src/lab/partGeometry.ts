/** Moving a loose part around the free breadboard: rotation and reversal keep every leg in a real hole. */
import type { ModuleDef, PartKind } from "./types";

/** what each leg of a loose part is called, in the order its pins are stored */
export const LEG_NAMES: Partial<Record<PartKind, { en: string[]; ar: string[] }>> = {
  R: { en: ["end 1", "end 2"], ar: ["الطرف 1", "الطرف 2"] },
  C: { en: ["end 1", "end 2"], ar: ["الطرف 1", "الطرف 2"] },
  L: { en: ["end 1", "end 2"], ar: ["الطرف 1", "الطرف 2"] },
  CP: { en: ["+ leg", "− leg"], ar: ["الطرف +", "الطرف −"] },
  D: { en: ["anode", "cathode"], ar: ["الأنود", "الكاثود"] },
  Z: { en: ["anode", "cathode"], ar: ["الأنود", "الكاثود"] },
  LED: { en: ["anode (long leg)", "cathode"], ar: ["الأنود (الطرف الأطول)", "الكاثود"] },
  NPN: { en: ["collector", "base", "emitter"], ar: ["الجامع", "القاعدة", "الباعث"] },
  PNP: { en: ["collector", "base", "emitter"], ar: ["الجامع", "القاعدة", "الباعث"] },
  NJF: { en: ["drain", "gate", "source"], ar: ["المصرف", "البوابة", "المصدر"] },
  NMOS: { en: ["drain", "gate", "source"], ar: ["المصرف", "البوابة", "المصدر"] },
};
/** one- or two-letter tag drawn beside a leg */
export const LEG_TAGS: Partial<Record<PartKind, string[]>> = {
  CP: ["+", "−"],
  D: ["A", "K"],
  Z: ["A", "K"],
  LED: ["A", "K"],
  NPN: ["C", "B", "E"],
  PNP: ["C", "B", "E"],
  NJF: ["D", "G", "S"],
  NMOS: ["D", "G", "S"],
};

type Pt = { x: number; y: number };
const jackAt = (mod: ModuleDef, id: string) => mod.jacks.find((j) => `m:${j.id}` === id);

/** the visible hole nearest to a point, if one is close enough to count as "that hole" */
function snap(mod: ModuleDef, p: Pt, tol: number) {
  let best: { id: string; d: number } | null = null;
  for (const j of mod.jacks) {
    if (j.hidden) continue;
    const d = Math.hypot(j.x - p.x, j.y - p.y);
    if (d <= tol && (!best || d < best.d)) best = { id: `m:${j.id}`, d };
  }
  return best?.id ?? null;
}

/** grid pitch: the smallest distance between two holes of the part's neighbourhood */
function pitch(mod: ModuleDef, near: Pt) {
  let best = Infinity;
  for (const j of mod.jacks) {
    const d = Math.hypot(j.x - near.x, j.y - near.y);
    if (d > 0.01 && d < best) best = d;
  }
  return Number.isFinite(best) ? best : 2.54;
}

/**
 * Turn a part a quarter turn clockwise about its first leg (so the part stays where the student put it).
 * Returns the new holes, or null when a leg would land outside the board.
 */
export function rotatePins(mod: ModuleDef, gpins: string[]): string[] | null {
  const pts = gpins.map((g) => jackAt(mod, g));
  if (pts.some((p) => !p)) return null;
  const c = pts[0]!;
  const tol = pitch(mod, c) * 0.45;
  const out: string[] = [];
  for (const p of pts as Pt[]) {
    const dx = p.x - c.x,
      dy = p.y - c.y;
    const id = snap(mod, { x: c.x - dy, y: c.y + dx }, tol);
    if (!id) return null;
    out.push(id);
  }
  return new Set(out).size === out.length ? out : null;
}

/** the same holes, legs swapped end for end (turns a diode or a transistor round) */
export function reversePins(gpins: string[]): string[] {
  return [...gpins].reverse();
}

/** true when two legs of the part sit on the same printed strip (and so are joined by the board) */
export function legsShorted(mod: ModuleDef, gpins: string[]): boolean {
  const local = gpins.map((g) => g.replace(/^m:/, ""));
  return mod.traces.some((t) => {
    const ids = new Set(t.filter((x): x is string => typeof x === "string"));
    return local.filter((l) => ids.has(l)).length >= 2;
  });
}
