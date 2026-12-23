import { runSimulation } from "../../src/sim/solver";
import { Analysis } from "../../src/lab/analysis";
import { requestFor, type BuiltCircuit } from "../../src/lab/netlist";

/** the analysis of a circuit that was built by hand, asked for exactly as the app does */
export function solveBench(b: BuiltCircuit): Analysis {
  const r = runSimulation(requestFor(b, b.snap.scope.tdiv, 1));
  if (!r.ok) throw new Error(r.message);
  return new Analysis(b, r);
}
