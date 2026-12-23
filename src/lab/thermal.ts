/**
 * How parts heat up. One number per part, `h`: its temperature rise as a share of the rise it would
 * reach if it dissipated exactly its rated power for a long time. h follows the calculated power with
 * one thermal time constant, h' = (P / Prated − h) / τ, so it builds up, settles, and cools.
 *
 * This is an educational model, not a prediction. The ratings and thermal resistances marked with a
 * source are published; every time constant and the failure threshold are ASSUMED. A temperature in
 * °C is estimated only for parts with a published thermal figure.
 */
import type { DmmId, PartDef } from "./types";

export interface Heat {
  /** rated power (W) */
  rating: number;
  /** thermal time constant (s), ASSUMED */
  tau: number;
  /** temperature rise at the rated power (K), where it is published or follows from published figures */
  rise?: number;
  /** highest permitted temperature (°C) */
  max?: number;
  /** the published source; absent = the rating is ASSUMED */
  source?: string;
}

/** the part has failed when it is this far above its rated temperature rise. ASSUMED. */
export const FAIL = 2.5;
export const ELEVATED = 0.7;
export const ROOM = 25;

export type HeatLevel = "normal" | "elevated" | "excessive" | "failed";
export const levelOf = (h: number): HeatLevel => (h >= FAIL ? "failed" : h > 1 ? "excessive" : h >= ELEVATED ? "elevated" : "normal");

/** ratings and thermal data by part; null = the part does not heat in this model (C, L, printed parts) */
export function heatOf(p: PartDef): Heat | null {
  switch (p.kind) {
    case "R":
      // ¼ W at 70 °C and 155 °C at most (Yageo CFR-25, taken as the typical ¼ W part): 85 K at the rated power
      return p.watts && p.watts !== 0.25 ? { rating: p.watts, tau: 40 } : { rating: 0.25, tau: 20, rise: 85, max: 155, source: "Yageo CFR-25" };
    case "RV":
    case "POT":
      return { rating: p.watts ?? 0.25, tau: 40 };
    case "LED":
      return { rating: 0.075, tau: 15 }; // about 30 mA × 2.2 V
    case "Z":
      return { rating: 1, tau: 20 };
    case "D":
      if (p.model === "1N4001") return { rating: 1.5, tau: 30, rise: 75, max: 150, source: "Vishay 1N4001, 50 K/W" };
      if (p.model === "1N34A") return { rating: 0.08, tau: 10, rise: 50, max: 75, source: "1N34A, 80 mW, 75 °C" };
      return { rating: 0.43, tau: 8, rise: 150, max: 175, source: "Vishay 1N4148, 350 K/W" };
    case "NPN":
    case "PNP":
      if (!p.model || p.model === "2N3904" || p.model === "2N3906") return { rating: 0.625, tau: 40, rise: 125, max: 150, source: "onsemi 2N3904, 200 K/W" };
      return { rating: p.model === "C1815" ? 0.4 : 0.6, tau: 40 };
    case "NJF":
      return { rating: 0.1, tau: 40, rise: 100, max: 125, source: "Toshiba 2SK30A, 100 mW, 125 °C" };
    case "NMOS":
      return { rating: 0.4, tau: 40 };
    default:
      return null;
  }
}

/** estimated temperature (°C at 25 °C room temperature), or null when nothing published supports one */
export const celsius = (heat: Heat, h: number): number | null => (heat.rise ? ROOM + heat.rise * h : null);

/** h after `dt` seconds of thermal time at a constant load (P / Prated) */
export const stepHeat = (h: number, load: number, tau: number, dt: number): number => load + (h - load) * Math.exp(-dt / tau);

/** time (s) until a part at this load fails, or null when it never does */
export function timeToFail(h: number, load: number, tau: number): number | null {
  if (h >= FAIL) return 0;
  return load > FAIL ? tau * Math.log((load - h) / (load - FAIL)) : null;
}

/**
 * The multimeter's fast fuse: the same law with the square of the current. It carries its rated
 * current for ever and opens when the square reaches 2.56 (1.6 × 400 mA held); time constant 1 s.
 * Both figures are ASSUMED; the rating is the manual's. Its time is never accelerated.
 */
export const FUSE = { fail: 2.56, tau: 1 } as const;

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
