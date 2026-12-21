/** A circuit drawing for the experiment cards, in grid units (1 unit = 10 px at scale 1). */
export type Pt = [number, number];

/** two-terminal parts: drawn on the line a → b (diodes point from a to b, the + of CP and BAT is at a) */
export type TwoKind = "R" | "C" | "CP" | "L" | "D" | "Z" | "LED" | "M" | "BAT" | "AC" | "SQ" | "RV";

export type El =
  | { t: "w"; p: Pt[] }
  | { t: TwoKind; a: Pt; b: Pt; l?: string; v?: string; side?: 1 | -1; m?: string }
  /** potentiometer a–b with its wiper at w (the arrow points from w to the body) */
  | { t: "POT"; a: Pt; b: Pt; w: Pt; l?: string; v?: string; side?: 1 | -1 }
  /**
   * transistors: base at (x − 1.5, y), collector / drain at (x + 1, y − 2), emitter / source at (x + 1, y + 2);
   * flip mirrors left–right, vflip swaps the top and bottom leads (a PNP with its emitter on top)
   */
  | { t: "NPN" | "PNP" | "NJF"; at: Pt; l?: string; v?: string; flip?: boolean; vflip?: boolean }
  | { t: "gnd" | "dot"; at: Pt }
  /** an open terminal, with an optional label on the side given */
  | { t: "term"; at: Pt; s?: string; dir?: "l" | "r" | "u" | "d" }
  | { t: "txt"; at: Pt; s: string; size?: number; anchor?: "start" | "middle" | "end" };

export interface Fig {
  els: El[];
}
