/**
 * Diodes and transistors at another temperature than the solver's 27 °C. OFF by default: only a
 * hypothetical run of the Physics Microscope asks for it, so no reading of the bench depends on it.
 *
 * The solver keeps its fixed thermal voltage. A junction at temperature T is described to it by an
 * equivalent model instead, which gives exactly the same currents:
 *   exp(V / (n·kT/q)) = exp(V / (n'·VT)) with n' = n·T/T0
 *   Is(T) = Is·(T/T0)^(XTI/n)·exp((T/T0 − 1)·EG/(n·kT/q))      (SPICE)
 *   β(T) = β·(T/T0)^XTB,  V_Z(T) = V_Z·(1 + tc·(T − T0))
 * One temperature holds for every junction of the circuit. The steepness of a Zener's breakdown and
 * the Early voltage stay as they are.
 */
import { VT } from "./devices";
import type { BjtModel, Circuit, DiodeModel } from "./types";

/** the solver's temperature (°C) */
export const T_NOMINAL = 27;
/** the range in which the equations are offered (°C) */
export const T_RANGE = [0, 100] as const;

const ratio = (celsius: number) => (celsius + 273.15) / (T_NOMINAL + 273.15);
/** thermal voltage kT/q (V) */
export const thermalVoltage = (celsius: number) => VT * ratio(celsius);

const satur = (is: number, n: number, h: { eg: number; xti: number }, r: number) => is * Math.pow(r, h.xti / n) * Math.exp(((r - 1) * h.eg) / (n * VT * r));

export function diodeAt(m: DiodeModel, celsius: number): DiodeModel {
  const r = ratio(celsius);
  if (!m.heat || r === 1) return m;
  return { ...m, n: m.n * r, is: satur(m.is, m.n, m.heat, r), ...(m.bv && m.heat.tbv ? { bv: m.bv * (1 + m.heat.tbv * (celsius - T_NOMINAL)) } : {}) };
}

export function bjtAt(m: BjtModel, celsius: number): BjtModel {
  const r = ratio(celsius);
  if (!m.heat || r === 1) return m;
  const gain = Math.pow(r, m.heat.xtb);
  return { ...m, is: satur(m.is, 1, m.heat, r), nf: m.nf * r, nr: m.nr * r, bf: m.bf * gain, br: m.br * gain };
}

/** the circuit with its junctions at this temperature; `fixed` names the parts that stay at 27 °C */
export function circuitAt(c: Circuit, celsius: number): { circuit: Circuit; fixed: string[] } {
  const fixed: string[] = [];
  const elements = c.elements.map((e) => {
    if (e.t === "D") return e.m.heat ? { ...e, m: diodeAt(e.m, celsius) } : (fixed.push(e.id), e);
    if (e.t === "Q") return e.m.heat ? { ...e, m: bjtAt(e.m, celsius) } : (fixed.push(e.id), e);
    if (e.t === "F" || e.t === "OA") fixed.push(e.id);
    return e;
  });
  return { circuit: { ...c, elements }, fixed };
}
