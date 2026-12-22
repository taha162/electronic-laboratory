/** Shared helpers of the test suites: put the bench in a step's reference state and simulate it. */
import { EXPERIMENTS, effectiveStep, type StepDef } from "../../src/lab/experiments";
import { buildCircuit, planTiming, type BuiltCircuit } from "../../src/lab/netlist";
import { runSimulation } from "../../src/sim/solver";
import { measure } from "../../src/sim/measure";
import { DEFAULT_LEADS, DEFAULT_SCOPE, defaultKnobs, type Snapshot } from "../../src/store/bench";
import type { CustomPart, LeadId } from "../../src/lab/types";
import { Analysis } from "../../src/lab/analysis";
import type { SimResult } from "../../src/sim/types";

export function emptyBench(moduleId = "kl23001"): Snapshot {
  return {
    moduleId, wires: [], leads: { ...DEFAULT_LEADS }, knobs: defaultKnobs(), power: true,
    scope: DEFAULT_SCOPE, dmmMode: "dcv", dmm2Mode: "dca", customParts: [], damaged: [],
  };
}

/** a snapshot with the step's own wiring, leads, knobs, parts and meter functions applied */
export function withStep(snap: Snapshot, st: StepDef): Snapshot {
  const s = { ...snap };
  if (st.parts) s.customParts = st.parts.map((p, k) => ({ id: `S${k + 1}`, ...p, gpins: p.pins })) as CustomPart[];
  if (st.wires) s.wires = st.wires.map((w, k) => ({ id: `w${k}`, a: w[0], b: w[1], color: w[2] ?? "red", kind: w[3] ?? "wire" }));
  if (st.leads) s.leads = { ...s.leads, ...(st.leads as Record<LeadId, string | null>) };
  if (st.knobs) s.knobs = { ...s.knobs, ...st.knobs };
  if (st.dmmMode) s.dmmMode = st.dmmMode;
  if (st.dmm2Mode) s.dmm2Mode = st.dmm2Mode;
  return s;
}

/** what the app's "Show me" puts on a cleared bench for step `i` */
export function stepBench(exId: string, i: number) {
  const exp = EXPERIMENTS.find((e) => e.id === exId)!;
  const eff = effectiveStep(exp, i);
  return { snap: withStep(emptyBench(eff.module ?? exp.module), eff), tdiv: eff.scope?.tdiv ?? DEFAULT_SCOPE.tdiv, step: eff };
}

export function allSteps(): { ex: string; i: number; title: string }[] {
  return EXPERIMENTS.flatMap((e) => e.steps.map((s, i) => ({ ex: e.id, i, title: s.title.en })));
}

export function simulate(snap: Snapshot, tdiv = DEFAULT_SCOPE.tdiv, stretchSettle = 1, detail = false): { r: SimResult; b: BuiltCircuit } {
  const b = buildCircuit(snap);
  const tm = planTiming(b, tdiv);
  if (stretchSettle !== 1) {
    const extra = tm.tCapture * (stretchSettle - 1);
    tm.tCapture += extra;
    tm.tStop += extra;
  }
  return { b, r: runSimulation({ seq: 1, circuit: b.circuit, probes: b.probes, ...tm, maxPoints: 8000, ...(detail ? { detail } : {}) }) };
}

/** the shared reading of a simulated bench (X-ray, current flow, schematic, inspector) */
export function analyse(snap: Snapshot, tdiv = DEFAULT_SCOPE.tdiv) {
  const { r, b } = simulate(snap, tdiv, 1, true);
  return { r, b, an: new Analysis(b, r) };
}

export const stats = (r: SimResult, id: string) => (r.data[id] ? measure(r.t, r.data[id]) : null);
