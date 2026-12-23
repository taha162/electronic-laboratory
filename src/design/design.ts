/**
 * The whole way from a specification to a checked circuit: calculate, place, simulate, and when the
 * result misses the wish because the formulas are simpler than the simulator, calculate once more
 * aiming off by the error that was found. Runs entirely in the browser.
 */
import { checkDesign, type Report, type Solve } from "./check";
import { makePlan, type NoPlan, type Plan } from "./make";
import { placePlan, type Placed } from "./place";
import { L, type Spec } from "./spec";

export interface Proposal extends Placed {
  ok: true;
  spec: Spec;
  plan: Plan;
  report: Report;
  /** how often the values were calculated again after a simulation */
  again: number;
}
export type Outcome = Proposal | NoPlan;
const TRIES = 4;

/** null = no longer wanted */
export async function designCircuit(spec: Spec, solve: Solve, wanted: () => boolean = () => true): Promise<Outcome | null> {
  let trim = 1,
    best: Proposal | null = null,
    miss = Infinity;
  for (let k = 0; k < TRIES; k++) {
    const plan = makePlan(spec, trim);
    if (!plan.ok) return best ?? plan;
    const put = placePlan(plan);
    if (!put) return best ?? { ok: false, why: [{ en: "This circuit needs more room than the breadboard has.", ar: "تحتاج هذه الدائرة إلى مساحة أكبر من لوحة التجارب." }], fix: [{ en: "Choose the E12 series, so that single resistors do.", ar: `اختر سلسلة ${L("E12")} لتكفي مقاومات مفردة.` }] };
    // the same parts again: aiming further off changes nothing
    if (best && JSON.stringify(best.plan.pieces) === JSON.stringify(plan.pieces)) return best;
    const report = await checkDesign(put.snap, spec, put.at, solve);
    if (!wanted()) return null;
    const g = report.goals[0];
    const mid = g?.got && (g.got[0] + g.got[1]) / 2;
    const off = report.ok ? 0 : g?.want && mid ? Math.abs(mid / g.want - 1) : Infinity;
    if (!best || off < miss) (best = { ok: true, spec, plan, ...put, report, again: k }), (miss = off);
    // only a missed first requirement can be aimed at; everything else is for the person to decide
    if (report.ok || !g?.want || !mid || g.ok) return best;
    trim *= g.want / mid;
  }
  return best;
}
