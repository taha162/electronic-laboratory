import type { BjtModel, DiodeModel, FetModel, OpAmpModel } from "./types";

/* Device model library (parameters tuned to datasheet-typical behaviour). */

/**
 * How the junctions change with temperature: band gap (eV) and the exponents of the SPICE model.
 * EG 1.11 and XTI 3 are the SPICE defaults for silicon, 0.67 eV is germanium's gap, XTB 1.5 is the usual
 * figure of 2N3904 models. The Zeners' coefficients are ASSUMED: about 0 near 5 V, positive at 10 V.
 * LEDs and FETs have none: their change with temperature is not modelled.
 */
const SI = { eg: 1.11, xti: 3 };
const BJT_HEAT = { ...SI, xtb: 1.5 };

export const DIODES: Record<string, DiodeModel & { label: string }> = {
  "1N4001": { label: "1N4001 Si rectifier", is: 1e-8, n: 1.98, heat: SI }, // ~0.59 V @ 1 mA, ~0.71 V @ 10 mA
  "1N4148": { label: "1N4148 Si signal", is: 2.52e-9, n: 1.75, heat: SI }, // ~0.65 V @ 1 mA
  "1N34A": { label: "1N34A Ge", is: 2e-7, n: 1.3, heat: { eg: 0.67, xti: 3 } }, // ~0.25 V @ 1 mA
  "1N4740": { label: "1N4740A Zener 10 V", is: 2e-9, n: 1.9, bv: 10, ibv: 1e-3, heat: { ...SI, tbv: 7e-4 } }, // forward ~0.64 V @ 1 mA, ~0.76 V @ 11 mA
  "1N4733": { label: "1N4733A Zener 5.1 V", is: 5e-9, n: 1.75, bv: 5.1, ibv: 1e-3, heat: { ...SI, tbv: 2e-4 } },
  LED_RED: { label: "Red LED", is: 1e-19, n: 1.9 }, // ~1.85 V @ 10 mA
  LED_YEL: { label: "Yellow LED", is: 5e-20, n: 2.0 },
  LED_GRN: { label: "Green LED", is: 1e-21, n: 2.1 }, // ~2.1 V
};

export const BJTS: Record<string, BjtModel & { label: string }> = {
  "2N3904": { label: "2N3904 NPN", polarity: 1, is: 6.7e-15, bf: 150, br: 4, nf: 1, nr: 1, vaf: 74, heat: BJT_HEAT },
  "C1815": { label: "2SC1815 NPN", polarity: 1, is: 1e-14, bf: 200, br: 3, nf: 1, nr: 1, vaf: 100, heat: BJT_HEAT },
  "2N2904": { label: "2N2904 PNP", polarity: -1, is: 1e-14, bf: 120, br: 3, nf: 1, nr: 1, vaf: 60, heat: BJT_HEAT },
  "2N3906": { label: "2N3906 PNP", polarity: -1, is: 1.4e-15, bf: 180, br: 4, nf: 1, nr: 1, vaf: 18.7, heat: BJT_HEAT },
};

const jfet = (idss: number, voff: number, lambda: number, polarity: 1 | -1 = 1): FetModel => ({ polarity, beta: idss / (voff * voff), vto: voff, lambda, jfet: true });

export const FETS: Record<string, FetModel & { label: string }> = {
  // 2SK30A (Y/GR grade): IDSS ≈ 4 mA, VGS(off) ≈ −3.5 V
  "2SK30": { label: "2SK30A N-JFET", ...jfet(4e-3, -3.5, 0.015) },
  // small enhancement N-MOSFET of the KL-23004 (threshold ≈ 2 V)
  NMOS: { label: "N-MOSFET (enhancement)", polarity: 1, beta: 1.1e-3, vto: 2, lambda: 0.01, jfet: false },
};

/** gate junction of a JFET (gate to channel) */
export const JFET_GATE: DiodeModel = { is: 1e-14, n: 1 };

export const OPAMPS: Record<string, OpAmpModel & { label: string }> = {
  UA741: { label: "uA741", gain: 2e5, rout: 75, headroom: 1.5, gbw: 1e6, sr: 0.5e6 },
};

/** two-stage macromodel element values derived from datasheet figures */
export function opampMacro(m: OpAmpModel) {
  const cc = 30e-12; // compensation capacitor (model value)
  const gm = 2 * Math.PI * m.gbw * cc; // first-stage transconductance
  const imax = m.sr * cc; // tail current -> slew rate
  const rint = m.gain / gm; // sets the open-loop DC gain
  return { cc, gm, imax, rint };
}

/** whether a part of this kind may carry this model name (none = the kind's usual one) */
export function modelFits(kind: string, model: unknown): boolean {
  if (model === undefined) return true;
  const list: Record<string, unknown> | null = { D: DIODES, Z: DIODES, LED: DIODES, NPN: BJTS, PNP: BJTS, NJF: FETS, NMOS: FETS, OA: OPAMPS }[kind] ?? null;
  if (!list) return typeof model === "string";
  if (typeof model !== "string" || !Object.hasOwn(list, model)) return false;
  if (list === BJTS) return BJTS[model].polarity === (kind === "NPN" ? 1 : -1);
  return list !== FETS || FETS[model].jfet === (kind === "NJF");
}
