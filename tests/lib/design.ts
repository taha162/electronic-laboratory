/** Designs in the tests: made, placed and checked exactly as the app does, with the engine called directly. */
import { runSimulation } from "../../src/sim/solver";
import { requestFor } from "../../src/lab/netlist";
import type { Solve } from "../../src/design/check";
import { designCircuit } from "../../src/design/design";
import { readSpec } from "../../src/design/spec";
import type { DesignKind } from "../../src/design/record";

export const solve: Solve = async (_k, build) => {
  const b = build();
  const r = runSimulation(requestFor(b, b.snap.scope.tdiv, 1));
  return r.ok ? { r, b } : null;
};
export async function design(kind: DesignKind, form: Record<string, unknown>) {
  const { spec, faults } = readSpec(kind, form);
  if (faults.length) throw new Error(`not a full specification: ${faults.map((f) => `${f.field} ${f.why}`).join(", ")}`);
  return (await designCircuit(spec, solve))!;
}
