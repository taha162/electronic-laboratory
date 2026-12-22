/** Colours of the X-ray and current views. Every colour is also given in numbers, words or line style. */
import { NO_CURRENT, type Net, type Quantity } from "./analysis";

export const GROUND_COLOR = "#1f7a4d";
export const FLOAT_COLOR = "#8d96a3";
export const CURRENT_COLOR = "#c2410c";

type RGB = [number, number, number];
const NEUTRAL: RGB = [140, 148, 160];
const POS: [RGB, RGB] = [[224, 138, 112], [190, 24, 12]];
const NEG: [RGB, RGB] = [[124, 160, 232], [18, 56, 190]];
const MAG: [RGB, RGB] = [[182, 156, 226], [84, 26, 160]];
const mix = (a: RGB, b: RGB, k: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(",")})`;

/** the end of the scale: a round number at or above the largest potential */
export function niceMax(v: number): number {
  for (const s of [1, 2, 5, 10, 15, 20, 30, 50]) if (v <= s * 1.02) return s;
  return Math.ceil(v / 10) * 10;
}

/** signed values run blue - grey - red; RMS has no sign and gets a scale of its own */
export function voltColor(v: number, max: number, signed: boolean): string {
  const k = Math.min(Math.abs(v) / max, 1);
  if (k < 0.004) return mix(NEUTRAL, NEUTRAL, 0);
  const [lo, hi] = !signed ? MAG : v > 0 ? POS : NEG;
  return mix(lo, hi, Math.sqrt(k));
}

export function netColor(n: Net, v: number | null, max: number, q: Quantity, varying: boolean): string {
  if (n.state === "ground") return GROUND_COLOR;
  if (v === null) return FLOAT_COLOR;
  return voltColor(v, max, !(varying && q === "rms"));
}

/**
 * How a current looks: more of it runs faster and stronger, on a logarithmic scale from 1 µA to 1 A.
 * It is a picture, not a measurement; the number beside it is.
 */
export function flowLook(i: number): { on: boolean; k: number; seconds: number } {
  const a = Math.abs(i);
  if (a < NO_CURRENT) return { on: false, k: 0, seconds: 0 };
  const k = Math.min(Math.max((Math.log10(a) + 6) / 6, 0), 1);
  return { on: true, k, seconds: +(2.4 - 1.8 * k).toFixed(2) };
}
