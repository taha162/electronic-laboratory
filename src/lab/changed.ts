/** A bench with a few values changed, as a circuit to be solved; the bench itself stays as it is. */
import { circuitAt } from "@/sim/temperature";
import type { Element } from "@/sim/types";
import type { Snapshot } from "@/store/saved";
import { buildCircuit, type BuiltCircuit } from "./netlist";

/** what is changed, by key: "temp", "v:<source>", "knob:<id>" or "<field>:<element>" */
export type Changes = Record<string, number>;

/** the bench with the changed knobs, and the circuit built from it with the other changes put in */
export function buildWhatIf(s: Snapshot, changes: Changes): BuiltCircuit {
  const knobs = { ...s.knobs };
  for (const [k, v] of Object.entries(changes)) if (k.startsWith("knob:")) knobs[k.slice(5)] = v;
  const b = buildCircuit({ ...s, knobs });
  let elements = b.circuit.elements;
  const set = (id: string, f: (e: Element) => Element) => (elements = elements.map((e) => (e.id === id ? f(e) : e)));
  for (const [key, v] of Object.entries(changes)) {
    const at = key.indexOf(":");
    const [field, id] = [key.slice(0, at), key.slice(at + 1)];
    if (field === "v") set(id, (e) => (e.t !== "V" ? e : { ...e, w: e.w.kind === "dc" ? { ...e.w, v } : { ...e.w, amp: v } }));
    else if (field === "r") set(id, (e) => (e.t === "R" ? { ...e, r: v } : e));
    else if (field === "c") set(id, (e) => (e.t === "C" ? { ...e, c: v } : e));
    else if (field === "l") set(id, (e) => (e.t === "L" ? { ...e, l: v } : e));
    else if (field === "bv") set(id, (e) => (e.t === "D" ? { ...e, m: { ...e.m, bv: v } } : e));
    else if (field === "bf") set(id, (e) => (e.t === "Q" ? { ...e, m: { ...e.m, bf: v } } : e));
    else if (field === "vto") set(id, (e) => (e.t === "F" ? { ...e, m: { ...e.m, vto: v } } : e));
  }
  let circuit = { ...b.circuit, elements };
  if (changes.temp !== undefined) ({ circuit } = circuitAt(circuit, changes.temp));
  return { ...b, circuit, key: `${b.key}|${JSON.stringify(Object.entries(changes).sort())}` };
}

