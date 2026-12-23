/**
 * What lies in the drawer of loose parts. The drawer on the screen and the design engine read the
 * same lists, so a design never asks for a part the student cannot take out.
 */
import type { PartKind } from "./types";

/** the lab's short series of resistors */
export const R_BASIC = [100, 220, 470, 1e3, 2.2e3, 4.7e3, 10e3, 22e3, 47e3, 100e3, 1e6];
const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
/** the standard E12 series from 10 Ω to 1 MΩ */
export const R_E12 = [...[1, 10, 100, 1e3, 10e3].flatMap((k) => E12.map((x) => +(x * k).toPrecision(2))), 1e6];
/** film and ceramic capacitors, either way round */
export const C_FILM = [1e-9, 10e-9, 100e-9, 1e-6];
/** electrolytic capacitors: the + leg goes to the higher voltage */
export const C_POLAR = [10e-6, 22e-6, 47e-6, 100e-6, 220e-6, 470e-6, 1000e-6];
export const L_VALUES = [1e-3, 10e-3, 100e-3];

export const MODELS_OF: Partial<Record<PartKind, string[]>> = {
  D: ["1N4001", "1N4148", "1N34A"],
  Z: ["1N4733", "1N4740"],
  LED: ["LED_RED", "LED_GRN", "LED_YEL"],
  NPN: ["2N3904", "C1815"],
  PNP: ["2N3906"],
  NJF: ["2SK30"],
  NMOS: ["NMOS"],
};
export const LED_COLOR: Record<string, string> = { LED_RED: "#ff2a1a", LED_GRN: "#22ff44", LED_YEL: "#ffd21a" };

/** the values a part of this kind can have; null = it goes by its type number */
export function valuesOf(kind: PartKind): number[] | null {
  return kind === "R" ? R_E12 : kind === "C" ? C_FILM : kind === "CP" ? C_POLAR : kind === "L" ? L_VALUES : null;
}
/** the text on a loose part: 4.7K, 100n, 47µ, 10mH */
export function valueText(kind: PartKind, v: number): string {
  const n = (x: number) => `${+x.toPrecision(3)}`;
  if (kind === "R") return v >= 1e6 ? `${n(v / 1e6)}M` : v >= 1e3 ? `${n(v / 1e3)}K` : n(v);
  if (kind === "L") return `${n(v * 1e3)}mH`;
  return v >= 1e-6 * 0.999 ? `${n(v * 1e6)}µ` : `${n(v * 1e9)}n`;
}
export const inStock = (kind: PartKind, value: number | undefined, model: string | undefined): boolean => {
  const vs = valuesOf(kind);
  if (vs) return value !== undefined && vs.some((v) => Math.abs(v - value) <= 1e-6 * v);
  return model === undefined || !!MODELS_OF[kind]?.includes(model);
};
