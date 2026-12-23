/** The bench of an experiment step as "Show me" would leave it on an empty table: the prepared circuit of an assignment made from it. */
import { effectiveStep, EXPERIMENT_BY_ID } from "@/lab/experiments";
import type { CustomPart, LeadId, Wire } from "@/lab/types";
import { DEFAULT_LEADS, DEFAULT_SCOPE, defaultKnobs, readSnapshot, type ScopeSettings, type Snapshot } from "@/store/saved";

export function stepBench(exp: string, i: number): Snapshot {
  const e = EXPERIMENT_BY_ID[exp];
  const st = effectiveStep(e, i);
  const d = DEFAULT_SCOPE,
    ch = st.scope?.ch;
  const snap: Snapshot = {
    moduleId: st.module ?? e.module,
    wires: (st.wires ?? []).map(([a, b, color, kind], k): Wire => ({ id: `P${k}`, a, b, color: color ?? "red", kind: kind ?? "wire" })),
    leads: { ...DEFAULT_LEADS, ...(st.leads as Record<LeadId, string | null>) },
    knobs: { ...defaultKnobs(), ...st.knobs },
    power: true,
    scope: { ...d, tdiv: st.scope?.tdiv ?? d.tdiv, ch: [{ ...d.ch[0], ...ch?.[0] }, { ...d.ch[1], ...ch?.[1] }] as ScopeSettings["ch"] },
    dmmMode: st.dmmMode ?? "dcv",
    dmm2Mode: st.dmm2Mode ?? "dca",
    customParts: (e.steps[i].parts ?? st.parts ?? []).map((p, k): CustomPart => ({ id: `S${k + 1}`, kind: p.kind, value: p.value, model: p.model, text: p.text, label: p.text, pins: p.pins, gpins: p.pins })),
    damaged: [],
    fuses: [],
  };
  return readSnapshot(snap) ?? snap;
}
