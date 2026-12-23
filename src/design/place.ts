/** A plan put on the free breadboard: ordinary parts, cords, leads and knobs of the bench. */
import { valueText, LED_COLOR } from "@/lab/stock";
import type { CustomPart, LeadId, Wire } from "@/lab/types";
import { DEFAULT_LEADS, DEFAULT_SCOPE, defaultKnobs, type Snapshot } from "@/store/bench";
import { layOut, type Piece } from "./layout";
import type { Plan } from "./make";

const partOf = (p: Piece, pins: string[]): CustomPart => ({
  id: p.id,
  kind: p.kind,
  ...(p.value !== undefined ? { value: p.value, text: valueText(p.kind, p.value) } : {}),
  ...(p.model ? { model: p.model, ...(p.kind === "LED" ? { color: LED_COLOR[p.model] } : { text: p.model }) } : {}),
  label: p.id,
  pins,
  gpins: pins,
});
/** the bench that carries a plan, and a hole of each of its named points */
export interface Placed {
  snap: Snapshot;
  at: Record<string, string>;
}
/** null = the breadboard is too small for it */
export function placePlan(p: Plan): Placed | null {
  const l = layOut(p.pieces, p.nets, p.feeds, p.leads);
  if (!l) return null;
  const ac = p.kind === "half" || p.kind === "bridge";
  return {
    at: l.at,
    snap: {
      moduleId: "breadboard",
      wires: l.cords.map((w, i): Wire => ({ id: `d${i + 1}`, ...w, kind: "wire" })),
      leads: { ...DEFAULT_LEADS, ...l.leads } as Record<LeadId, string | null>,
      knobs: { ...defaultKnobs(), ...p.knobs },
      power: true,
      scope: p.scope
        ? { ...DEFAULT_SCOPE, tdiv: p.scope.tdiv, ch: [{ ...DEFAULT_SCOPE.ch[0], on: !!p.leads["osc.ch1"], vdiv: p.scope.v1, coupling: "DC" }, { ...DEFAULT_SCOPE.ch[1], vdiv: p.scope.v2, coupling: "DC", pos: ac ? -2 : 0 }], trig: { ...DEFAULT_SCOPE.trig, src: p.leads["osc.ch1"] ? 0 : 1 } }
        : DEFAULT_SCOPE,
      dmmMode: "dcv",
      dmm2Mode: "off",
      customParts: p.pieces.map((x) => partOf(x, l.pins[x.id])),
      damaged: [],
      fuses: [],
      labMode: "teach",
    },
  };
}
