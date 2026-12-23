"use client";
/**
 * Runs the thermal model (thermal.ts) beside the simulation: every part's heat follows the power of
 * the last solution, a part that gets too hot is damaged, and an overloaded multimeter blows its
 * fuse. The clock runs only while something is still warming up or cooling down.
 */
import { create } from "zustand";
import { useBench } from "@/store/bench";
import type { DmmId } from "./types";
import { THERMAL_SPEED } from "./realism";
import { FAIL, FUSE, stepHeat } from "./thermal";
import { DMM_FUSE, DMM_SHUNT } from "./dmm";

/** what one part dissipates now, against what it may */
export interface Load {
  id: string;
  label: string;
  power: number;
  rating: number;
  tau: number;
}
export interface Loads {
  parts: Record<string, Load>;
  /** rms current through each multimeter's mA socket (A) */
  fuse: Record<DmmId, number>;
}
export const NO_LOADS: Loads = { parts: {}, fuse: { dmm: 0, dmm2: 0 } };

/** heat of the parts that are not cold, rounded to whole per cent (1 = the rated rise) */
export const useHeat = create<{ h: Record<string, number>; label: Record<string, string> }>(() => ({ h: {}, label: {} }));

const heat = new Map<string, number>();
const names = new Map<string, string>();
const taus = new Map<string, number>();
const fuseHeat: Record<DmmId, number> = { dmm: 0, dmm2: 0 };
const COLD = 0.005;

/**
 * Move every part `seconds` of real time ahead. `known` = false while there is no valid solution:
 * the powers are unknown then, so nothing changes. Returns whether anything is still changing.
 */
export function advanceHeat(loads: Loads, seconds: number, known = true): boolean {
  if (!known) return false;
  const st = useBench.getState();
  const dt = seconds * THERMAL_SPEED[st.labMode ?? "teach"];
  const damaged = new Set(st.damaged ?? []);
  let moving = false;
  for (const l of Object.values(loads.parts)) {
    names.set(l.id, l.label);
    taus.set(l.id, l.tau);
    if (!heat.has(l.id) && l.power / l.rating > COLD) heat.set(l.id, 0);
  }
  const failed: string[] = [];
  for (const [id, h0] of heat) {
    const l = loads.parts[id];
    const load = l && !damaged.has(id) ? l.power / l.rating : 0;
    const h = stepHeat(h0, load, taus.get(id) ?? 20, dt);
    if (h >= FAIL && !damaged.has(id)) failed.push(id);
    if (Math.abs(h - load) > COLD) moving = true;
    if (load <= COLD && h < COLD) heat.delete(id);
    else heat.set(id, h);
  }
  const blown: DmmId[] = [];
  for (const w of ["dmm", "dmm2"] as const) {
    const load = (st.fuses ?? []).includes(w) ? 0 : (loads.fuse[w] / DMM_FUSE) ** 2;
    fuseHeat[w] = stepHeat(fuseHeat[w], load, FUSE.tau, seconds);
    if (load && fuseHeat[w] >= FUSE.fail) blown.push(w);
    if (load > 1 && load > FUSE.fail) moving = true;
  }
  publish();
  for (const id of failed) {
    st.damage(id);
    const n = names.get(id) ?? id;
    st.notify(st.lang === "ar" ? `💥 احترق \u2066${n}\u2069: تجاوز قدرته المقررة بكثير، وأصبح دائرة مفتوحة` : `💥 ${n} burnt out: far beyond its power rating. It is now an open circuit`);
  }
  for (const w of blown) {
    st.blowFuse(w);
    fuseHeat[w] = 0;
    const k = w === "dmm" ? 1 : 2;
    const mA = Math.round(loads.fuse[w] * 1000);
    st.notify(st.lang === "ar" ? `احترق فيوز الملتيميتر ${k}: مرّ فيه نحو \u2066${mA} mA\u2069 وهو مقرر لـ \u2066400 mA\u2069` : `The fuse of multimeter ${k} has blown: about ${mA} mA through a 400 mA fuse`);
  }
  return moving;
}

function publish() {
  const h: Record<string, number> = {},
    label: Record<string, string> = {};
  let same = true;
  const old = useHeat.getState().h;
  for (const [id, x] of heat) {
    const y = Math.round(x * 100) / 100;
    if (!y) continue;
    h[id] = y;
    label[id] = names.get(id) ?? id;
    if (old[id] !== y) same = false;
  }
  if (!same || Object.keys(old).length !== Object.keys(h).length) useHeat.setState({ h, label });
}

/** a new part is cold; another board brings its own parts */
export function coolParts(ids?: Iterable<string>) {
  if (!ids) heat.clear();
  else for (const id of ids) heat.delete(id);
  publish();
}

/** Mount once: keeps the clock going while it is needed. `read` gives the present loads. */
export function runHeat(read: () => { loads: Loads; known: boolean }): { wake: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let at = 0;
  const tick = () => {
    timer = null;
    const now = performance.now();
    // time does not pass while the page is hidden, nor in one jump after a stall
    const dt = document.hidden ? 0 : Math.min((now - at) / 1000, 1);
    at = now;
    const { loads, known } = read();
    if (advanceHeat(loads, dt, known)) timer = setTimeout(tick, 200);
  };
  const wake = () => {
    if (timer) return;
    at = performance.now();
    timer = setTimeout(tick, 200);
  };
  const unsub = useBench.subscribe((s, p) => {
    if (s.moduleId !== p.moduleId) coolParts();
    else {
      if (s.damaged !== p.damaged) {
        const now = new Set(s.damaged ?? []);
        coolParts((p.damaged ?? []).filter((id) => !now.has(id)));
      }
      if (s.customParts !== p.customParts) {
        const have = new Set(s.customParts.map((q) => `u.${q.id}`));
        coolParts([...heat.keys()].filter((id) => id.startsWith("u.") && !have.has(id)));
      }
    }
    wake();
  });
  wake();
  return {
    wake,
    stop: () => {
      unsub();
      if (timer) clearTimeout(timer);
    },
  };
}

/** voltage across the shunt at the fuse's rating, for the explanations */
export const FUSE_VOLTS = DMM_FUSE * DMM_SHUNT;
