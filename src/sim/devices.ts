/**
 * The equations of the semiconductor parts, in one place: the solver uses them to find the currents,
 * and the Physics Microscope to explain them and to draw their curves. Pure functions of the voltages
 * across a part and of its model.
 */
import type { BjtModel, DiodeModel, FetModel } from "./types";

/** thermal voltage at the solver's fixed 27 °C (V) */
export const VT = 0.025852;
/** leakage beside every junction, for the solver's sake (S) */
export const GMIN = 1e-12;

/** limited exponential to avoid overflow */
export function sexp(x: number): number {
  if (x > 80) return Math.exp(80) * (1 + (x - 80));
  return Math.exp(x);
}

export interface DiodeEval {
  i: number;
  g: number;
}

export function diodeEval(v: number, m: DiodeModel): DiodeEval {
  const nvt = m.n * VT;
  const e = sexp(v / nvt);
  let i = m.is * (e - 1) + GMIN * v;
  let g = (m.is * e) / nvt + GMIN;
  if (m.bv && m.bv > 0) {
    const ibv = m.ibv ?? 1e-3;
    const nbv = VT; // sharp knee
    const eb = sexp(-(v + m.bv) / nbv);
    i -= ibv * eb;
    g += (ibv * eb) / nbv;
  }
  return { i, g };
}

export interface FetEval {
  /** current into the drain (polarity frame) */
  id: number;
  /** dId/dVd, dId/dVg, dId/dVs (polarity frame) */
  gd: number;
  gg: number;
  gs: number;
}

/** square law in the forward frame (vds >= 0): current and gm, gds */
export function fetSq(m: FetModel, vgs: number, vds: number) {
  const vov = vgs - m.vto;
  if (vov <= 0) return { i: 0, gm: 0, gds: 0 };
  const cl = 1 + m.lambda * vds;
  if (vds < vov) {
    const q = vds * (2 * vov - vds);
    return { i: m.beta * q * cl, gm: 2 * m.beta * vds * cl, gds: m.beta * (2 * vov - 2 * vds) * cl + m.beta * q * m.lambda };
  }
  return { i: m.beta * vov * vov * cl, gm: 2 * m.beta * vov * cl, gds: m.beta * vov * vov * m.lambda };
}

/** channel current with drain and source swapping roles when vds < 0 */
export function fetEval(m: FetModel, vgs: number, vds: number): FetEval {
  if (vds >= 0) {
    const r = fetSq(m, vgs, vds);
    return { id: r.i + GMIN * vds, gd: r.gds + GMIN, gg: r.gm, gs: -(r.gm + r.gds) - GMIN };
  }
  // reversed: the drain terminal acts as source
  const r = fetSq(m, vgs - vds, -vds);
  return { id: -r.i + GMIN * vds, gd: r.gm + r.gds + GMIN, gg: -r.gm, gs: -r.gds - GMIN };
}

/** Ebers-Moll with the Early effect; voltages and currents in the forward frame (those of an NPN) */
export function bjtEval(m: BjtModel, vbe: number, vbc: number) {
  const If = m.is * (sexp(vbe / (m.nf * VT)) - 1),
    Ir = m.is * (sexp(vbc / (m.nr * VT)) - 1);
  return { ic: (If - Ir) * Math.max(1 - vbc / m.vaf, 0.05) - Ir / m.br, ib: If / m.bf + Ir / m.br, If, Ir };
}
