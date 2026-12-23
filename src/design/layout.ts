/**
 * From a list of parts and the nets they join to real holes of the free breadboard: every net gets a
 * strip of its own (more than one when five holes are not enough), supply and ground get the rails.
 * One leg or cord per hole, and no part lies across a leg of another.
 */
import type { LeadId, PartKind, WireColor } from "@/lab/types";

export interface Piece {
  /** what it is called on the drawing, and its id on the bench: "R1", "R1b" for the second of a pair */
  id: string;
  kind: PartKind;
  value?: number;
  model?: string;
  /** the net of each leg, in the order the bench stores the legs */
  nets: string[];
}
export interface Net {
  name: string;
  /** stands next to the net before it: two neighbouring legs of one transistor */
  close?: boolean;
}
export interface Feed {
  net: string;
  /** a socket of the trainer: "ps.p5" */
  jack: string;
  color: WireColor;
}
export interface Layout {
  pins: Record<string, string[]>;
  cords: { a: string; b: string; color: WireColor }[];
  leads: Partial<Record<LeadId, string>>;
  /** one hole of every net */
  at: Record<string, string>;
}
const COLS = 30;
const RAIL: Record<string, string> = { vcc: "tp", gnd: "tn" };
export const hole = (x: string) => `m:bb.${x}`;

/** columns between two nets, and between two strips of one net: roomy, or as tight as the board demands */
const PITCH: [number, number][] = [
  [4, 2],
  [3, 2],
  [3, 1],
  [2, 1],
];
/** null = the breadboard is too small */
export function layOut(pieces: Piece[], nets: Net[], feeds: Feed[], leads: Partial<Record<LeadId, string>>): Layout | null {
  const need = (n: string) => pieces.reduce((s, p) => s + p.nets.filter((x) => x === n).length, 0) + feeds.filter((f) => f.net === n).length + Object.values(leads).filter((x) => x === n).length;
  const strips = (n: string, roomy: boolean) => {
    // two holes of every neighbouring pair of strips go to the cord that joins them
    let k = 1;
    while (5 * k - 2 * (k - 1) < need(n)) k++;
    // parts that stand between this net and a rail get a column each, so that no two lie in one line
    return roomy ? Math.max(k, pieces.filter((p) => p.nets.length === 2 && p.nets.includes(n) && p.nets.some((x) => x in RAIL)).length) : k;
  };
  for (const [pitch, inner] of PITCH) {
    const cols = new Map<string, number[]>();
    let c = 1;
    nets.forEach((n, i) => {
      if (i) c += n.close ? 2 : pitch;
      cols.set(n.name, Array.from({ length: strips(n.name, inner > 1) }, (_, j) => c + j * inner));
      c = cols.get(n.name)!.at(-1)!;
    });
    if (c > COLS) continue;
    const shift = Math.floor((COLS - c) / 2);
    return put(pieces, new Map([...cols].map(([n, cs]) => [n, cs.map((x) => x + shift)])), feeds, leads, c + shift);
  }
  return null;
}
function put(pieces: Piece[], strips: Map<string, number[]>, feeds: Feed[], leads: Partial<Record<LeadId, string>>, end: number): Layout {
  const used = new Set<string>();
  /** rows that a lying part crosses, by column */
  const crossed = new Set<string>();
  const cords: Layout["cords"] = [];
  const free = (row: string, col: number) => !used.has(row + col) && !crossed.has(row + col);
  const take = (net: string, rows: string, near?: number): { row: string; col: number } => {
    const cols = [...strips.get(net)!].sort((a, b) => (near === undefined ? 0 : Math.abs(a - near) - Math.abs(b - near)));
    for (const strict of [true, false])
      for (const row of rows)
        for (const col of cols)
          if (strict ? free(row, col) : !used.has(row + col)) {
            used.add(row + col);
            return { row, col };
          }
    throw new Error(`no hole left on ${net}`);
  };
  for (const [, cols] of strips)
    for (let i = 1; i < cols.length; i++) {
      // the middle strips of a net have a cord on either side: they take turns in two rows
      const row = i % 2 ? "e" : "d";
      used.add(row + cols[i - 1]).add(row + cols[i]);
      for (let x = cols[i - 1] + 1; x < cols[i]; x++) crossed.add(row + x);
      cords.push({ a: hole(row + cols[i - 1]), b: hole(row + cols[i]), color: "blue" });
    }
  const rail = (net: string, col: number): string => {
    const r = RAIL[net];
    for (let d = 0; d < COLS; d++) for (const x of [col + d, col - d]) if (x >= 1 && x <= COLS && !used.has(r + x)) return used.add(r + x), r + x;
    throw new Error(`no hole left on the ${net} rail`);
  };

  const pins: Record<string, string[]> = {};
  const isRail = (n: string) => n in RAIL;
  const middle = (n: string) => strips.get(n)![0];
  // transistors first: their three legs keep one row
  const order = [...pieces].sort((a, b) => b.nets.length - a.nets.length);
  for (const p of order) {
    if (p.nets.length > 2) {
      const at = p.nets.map((n) => (isRail(n) ? null : middle(n)));
      const mid = at.filter((x): x is number => x !== null).reduce((s, x, _, a) => s + x / a.length, 0);
      pins[p.id] = p.nets.map((n) => {
        if (isRail(n)) return rail(n, Math.round(mid));
        const h = take(n, "cdba", mid);
        return h.row + h.col;
      });
      continue;
    }
    const [x, y] = p.nets;
    if (isRail(x) && isRail(y)) throw new Error("a part between the rails has no strip to stand on");
    if (isRail(x) || isRail(y)) {
      const n = isRail(x) ? y : x;
      const h = take(n, "abcde");
      const r = rail(isRail(x) ? x : y, h.col);
      pins[p.id] = isRail(x) ? [r, h.row + h.col] : [h.row + h.col, r];
      continue;
    }
    // lying between two strips: a row that is free at both ends and in between
    let done = false;
    const A = strips.get(x)!,
      B = strips.get(y)!;
    const right = B[0] > A[0];
    const ca = right ? [...A].reverse() : A,
      cb = right ? B : [...B].reverse();
    for (const row of "edcb") {
      for (const a of ca) {
        for (const b of cb) {
          const span = Array.from({ length: Math.abs(a - b) + 1 }, (_, i) => row + (Math.min(a, b) + i));
          if (span.some((s) => used.has(s) || crossed.has(s))) continue;
          used.add(row + a).add(row + b);
          span.slice(1, -1).forEach((s) => crossed.add(s));
          pins[p.id] = [row + a, row + b];
          done = true;
          break;
        }
        if (done) break;
      }
      if (done) break;
    }
    if (!done) {
      const a = take(x, "edcba", B[0]),
        b = take(y, "edcba", A[0]);
      pins[p.id] = [a.row + a.col, b.row + b.col];
    }
  }
  const at: Record<string, string> = { gnd: hole("tn"), vcc: hole("tp") };
  for (const [n, cols] of strips) at[n] = hole(`a${cols[0]}`);
  for (const f of feeds) {
    const b = isRail(f.net) ? RAIL[f.net] : ((h) => h.row + h.col)(take(f.net, "edcba"));
    cords.push({ a: `tr:${f.jack}`, b: hole(b), color: f.color });
  }
  const outLeads: Layout["leads"] = {};
  for (const [l, n] of Object.entries(leads) as [LeadId, string][]) outLeads[l] = hole(isRail(n) ? rail(n, Math.min(end + 3, COLS)) : ((h) => h.row + h.col)(take(n, "edcba", COLS)));
  return { pins: Object.fromEntries(Object.entries(pins).map(([k, v]) => [k, v.map(hole)])), cords, leads: outLeads, at };
}
