/** What can be seen in three dimensions. Kept apart from the drawings, so that a page may name the parts without fetching them. */
import type { L10n } from "@/lab/experiments";

export type PartId = "diode" | "zener" | "led" | "bridge" | "bjt" | "jfet" | "resistor" | "pot" | "electro" | "film" | "coil";
const l = (en: string, ar: string): L10n => ({ en, ar });

/** in the order they are leafed through; the picture stands in until the drawing is there, and where there can be none */
export const PARTS3D: { id: PartId; name: L10n; pic?: string; way?: boolean }[] = [
  { id: "diode", name: l("Diode", "الدايود"), pic: "diode", way: true },
  { id: "led", name: l("LED", "الثنائي الضوئي"), pic: "part-led", way: true },
  { id: "zener", name: l("Zener diode", "دايود زينر"), pic: "part-zener" },
  { id: "bridge", name: l("Bridge rectifier", "قنطرة التقويم"), pic: "part-ex3" },
  { id: "bjt", name: l("Transistor", "الترانزستور"), pic: "part-ex4" },
  { id: "jfet", name: l("JFET", "ترانزستور JFET"), pic: "part-ex7" },
  { id: "resistor", name: l("Resistor", "المقاومة"), pic: "part-res" },
  { id: "pot", name: l("Potentiometer", "المقاومة المتغيرة") },
  { id: "electro", name: l("Electrolytic capacitor", "المتسعة الكيميائية") },
  { id: "film", name: l("Film capacitor", "المتسعة الغشائية"), pic: "part-film" },
  { id: "coil", name: l("Inductor", "الملف") },
];
/** the kinds of the solver, by their form */
export const FORM: Record<string, PartId> = { D: "diode", Z: "zener", LED: "led", NPN: "bjt", PNP: "bjt", NJF: "jfet", NMOS: "jfet", R: "resistor", RV: "pot", POT: "pot", VR: "pot", C: "film", CP: "electro", L: "coil" };

/** the first two figures and the power of ten a resistor's bands stand for; the fourth band is gold, 5 % */
export function bands(ohms: number): [number, number, number] | null {
  if (!(ohms >= 0.1) || !Number.isFinite(ohms)) return null;
  let p = Math.floor(Math.log10(ohms)) - 1,
    two = Math.round(ohms / 10 ** p);
  if (two === 100) (two = 10), p++;
  return p > 9 ? null : [Math.floor(two / 10), two % 10, p];
}
