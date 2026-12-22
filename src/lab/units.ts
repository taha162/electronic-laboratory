/** Component values the way they are written on a schematic: 4.7kΩ, 100µF, 10mH, or the type number. */
import type { PartDef } from "./types";

const STEPS: [number, string][] = [
  [1e6, "M"],
  [1e3, "k"],
  [1, ""],
  [1e-3, "m"],
  [1e-6, "µ"],
  [1e-9, "n"],
  [1e-12, "p"],
];

/** a round engineering value without trailing zeros */
export function si(x: number, unit: string): string {
  const a = Math.abs(x);
  if (!a) return `0${unit}`;
  const [k, p] = STEPS.find(([s]) => a >= s * 0.9995) ?? STEPS[STEPS.length - 1];
  return `${+(x / k).toPrecision(3)}${p}${unit}`;
}

/** a measured value: three significant digits, always with its unit, and a real minus sign */
export function reading(x: number | null | undefined, unit: "V" | "A" | "W"): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  const a = Math.abs(x);
  // below these the solver's own rounding is all that is left
  if (a < (unit === "V" ? 5e-4 : 5e-10)) return `0 ${unit}`;
  const [k, p] = STEPS.find(([s]) => a >= s * 0.9995) ?? STEPS[STEPS.length - 1];
  const v = a / k;
  return `${x < 0 ? "−" : ""}${v.toFixed(v < 9.995 ? 2 : v < 99.95 ? 1 : 0)} ${p}${unit}`;
}

export function siValue(p: PartDef): string {
  const v = p.value;
  switch (p.kind) {
    case "R":
    case "POT":
      return si(v ?? 1000, "Ω");
    case "RV":
      return `${si(p.min ?? 0, "Ω")}–${si((p.min ?? 0) + (v ?? 1e4), "Ω")}`;
    case "C":
    case "CP":
      return si(v ?? 1e-6, "F");
    case "L":
      return si(v ?? 10e-3, "H");
    case "D":
      return p.model ?? "1N4148";
    case "Z":
      return p.model ?? "1N4740";
    case "NPN":
      return p.model ?? "2N3904";
    case "PNP":
      return p.model ?? "2N3906";
    case "NJF":
      return p.model ?? "2SK30";
    default:
      return "";
  }
}
