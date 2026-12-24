/**
 * Where a live reading belongs. When the bench itself says which cell a reading is for (this circuit,
 * this instrument, this setting) and that cell is empty, the student can save it with one button.
 * Wherever the bench does not say it, nothing is offered: the student chooses the cell.
 */
import type { Snapshot } from "@/store/saved";
import type { Task } from "./checklist";
import { circuitsOf } from "./circuits";
import { EXPERIMENT_BY_ID } from "./experiments";
import { toCell, parseNum, type LiveReading } from "./results";
import { settingsOfCell } from "./rowFit";
import { partsOf } from "./study";
import { theoryRow, unitOf } from "./theory";

export interface Offer {
  table: string;
  r: number;
  c: number;
  q: LiveReading;
  /** what the cell will hold */
  text: string;
}
/** the bench, and what an instrument shows in base units (null = nothing) */
interface Now {
  b: Snapshot;
  v(from: string): number | null;
}
interface Rule {
  from: string;
  table: string;
  c: number;
  /** the row, where the table's own settings do not give it; null = none now */
  r?: (n: Now) => number | null;
  /** which instrument shows the settings of the cell, in the order of settingsOfCell */
  by?: (string | null)[];
}
interface Place {
  rules: Rule[];
  /** lines of the checklist that may differ from the step: a second reading of the same circuit */
  loose?: (t: Task, b: Snapshot) => boolean;
}
const col = (from: string, table: string, c: number, o: Pick<Rule, "r" | "by"> = {}): Rule => ({ from, table, c, ...o });
const at = (r: number) => () => r;
const near = (x: number | null, v: number, d: number) => x !== null && Math.abs(Math.abs(x) - v) <= d;
const curve = (t: string, by: string, ...from: string[]): Place => ({ rules: from.map((f, c) => col(f, t, c, { by: [by] })) });

/** the sockets of each diode of Table 1.1: anode, cathode */
const DIODES = [["m:a.d1a", "m:a.d1k"], ["m:a.d2a", "m:a.d2k"], ["m:a.d3a", "m:a.d3k"], ["m:e.A", "m:e.k4"]];
const diode = (red: "v" | "com") => ({ b }: Now) => (b.dmmMode === "diode" ? ((i) => (i < 0 ? null : i))(DIODES.findIndex(([a, k]) => b.leads[`dmm.${red}`] === a && b.leads[red === "v" ? "dmm.com" : "dmm.v"] === k)) : null);
const TEST: Place = { rules: [col("dmm", "t11", 0, { r: diode("v") }), col("dmm", "t11", 1, { r: diode("com") })], loose: (t) => t.kind === "lead" };

/** the transformer's own winding instead of the rectifier's output */
const atInput = (b: Snapshot) => b.leads["dmm.v"] === "tr:ac.a" && b.leads["dmm.com"] === "tr:ac.ct";
const rectifier = (row: (vr4: number) => number | null): Place => {
  const r = ({ b }: Now) => (atInput(b) ? 0 : row(b.knobs.vr4 ?? 0));
  return {
    rules: [col("dmm", "t31", 0, { r: (n) => (n.b.dmmMode === "dcv" ? r(n) : null) }), col("dmm", "t31", 1, { r: (n) => (n.b.dmmMode === "acv" ? r(n) : null) })],
    loose: (t, b) => (t.kind === "mode" && /^[ad]cv$/.test(b.dmmMode)) || (t.kind === "lead" && t.id.startsWith("lead/dmm.") && atInput(b)),
  };
};
/** a load resistor at one of its ends */
const ends = (min: number) => (vr4: number) => (vr4 <= 0.03 ? min : vr4 >= 0.97 ? min + 1 : null);

const clipper = (k: number): Place => {
  const dc = (c: number) => ({ b }: Now) => (c === 0 || b.scope.ch[1].coupling === "DC" ? k : null);
  return { rules: ["ch1.pp", "ch2.max", "ch2.min"].map((f, c) => col(f, "t2", c, { r: dc(c) })) };
};
const base = (t: string): Place => ({ rules: [["dmm", 0], ["m2", 1], ["dvm", 2], ["dmm2", 5]].map(([f, c]) => col(f as string, t, c as number, { by: ["dmm"] })) });
/** the operating point is recorded once V_CE stands at half the supply */
const point = (r: number): Place => {
  const set = (n: Now) => (near(n.v("dvm"), 6, 0.3) ? r : null);
  return { rules: [col("dmm2", "t51", 0, { r: set }), col("dmm", "t51", 1, { r: set }), col("dvm", "t51", 3, { r: set })] };
};
const amp = (r: number): Place => ({ rules: [col("ch1.pp", "t52", 0, { r: at(r) }), col("ch2.pp", "t52", 1, { r: at(r) })] });
/** saturated, or cut off because the base has lost its +5 V */
const sw = (n: Now) => (n.b.wires.some((w) => w.a === "tr:ps.p5" || w.b === "tr:ps.p5") ? 0 : 1);

/** by experiment / circuit / place of the step in the circuit */
const PLACES: Record<string, Place> = {
  "ex1/test/0": TEST,
  "ex1/test/1": TEST,
  "ex1/fwd/0": curve("t12", "dvm", "dvm", "dmm"),
  "ex1/fwd/1": curve("t12g", "dvm", "dvm", "dmm"),
  "ex1/rev/0": curve("t13", "dvm", "dvm", "dmm"),
  "ex1/zener/0": curve("t14f", "dvm", "dvm", "dmm"),
  "ex1/zener/1": curve("t14", "dmm2", "dmm2", "dmm", "dvm"),
  "ex1/led/0": curve("t15", "dvm", "dvm", "dmm"),
  "ex1/led/1": curve("t16", "dvm", "dvm", "dmm"),
  "ex2/s-a/1": clipper(0),
  ...Object.fromEntries(circuitsOf(EXPERIMENT_BY_ID.ex2).flatMap((c, k) => (k ? [[`ex2/${c.id}/0`, clipper(k)]] : []))),
  "ex3/hw/0": rectifier(() => 1),
  "ex3/hwc/0": rectifier(ends(2)),
  "ex3/fw/0": rectifier(() => 4),
  "ex3/fwc/0": rectifier(ends(5)),
  "ex3/br/0": rectifier(() => 7),
  "ex3/brc/0": rectifier(ends(8)),
  "ex4/npn/0": base("t41"),
  "ex4/pnp/0": base("t42pnp"),
  "ex4/out/0": { rules: Array.from({ length: 9 }, (_, c) => col("dmm2", "t42", c, { by: ["dvm", "dmm"] })) },
  "ex5/fixed/0": point(0),
  "ex5/fixed/1": amp(0),
  "ex5/emitter/0": amp(1),
  "ex5/emitter/1": amp(2),
  "ex5/divider/0": { rules: [...point(6).rules, ...amp(3).rules] },
  "ex5/divider/1": amp(4),
  "ex6/cb/0": { rules: [col("ch1.pp", "t61", 0, { r: at(0) }), col("ch2.pp", "t61", 2, { r: at(0) })] },
  "ex6/sw/0": { rules: [["dmm", 1], ["dmm2", 2], ["dvm", 3]].map(([f, c]) => col(f as string, "t62", c as number, { r: sw })), loose: (t) => t.kind === "wire" && t.id.includes("tr:ps.p5") },
  "ex6/cas/0": { rules: [0, 2].flatMap((r) => col("ch1.pp", "t63", 0, { r: at(r) })).concat([1, 2].map((r) => col("ch2.pp", "t63", 4, { r: at(r) }))) },
  "ex6/cas/1": { rules: [col("ch1.pp", "t63", 0, { r: at(3) }), col("ch2.pp", "t63", 4, { r: at(3) })] },
  "ex7/idss/0": { rules: [col("dmm2", "t72", 0, { r: (n) => (near(n.v("dmm"), 10, 0.5) ? 0 : null) })] },
  "ex7/idss/1": { rules: Array.from({ length: 10 }, (_, c) => col("dmm2", "t71", c, { by: ["dmm", null] })) },
  "ex7/out/0": { rules: Array.from({ length: 10 }, (_, c) => col("dmm2", "t71", c, { by: ["dmm", "dvm"] })) },
  "ex7/off/0": { rules: [col("dmm", "t72", 1, { r: (n) => (near(n.v("dmm2"), 0, 5e-6) ? 0 : null) })] },
  "ex7/transfer/0": { rules: Array.from({ length: 9 }, (_, c) => col("dmm2", "t73", c, { r: at(0), by: ["dmm"] })) },
  "rc/lp/0": { rules: ["ch1.f", "ch1.pp", "ch2.pp", "phase"].map((f, c) => col(f, "trc", c, { by: ["ch1.f"] })), loose: (t) => t.id === "knob/fg.range" },
};

/** does every setting of this cell stand on its instrument now? Closer than halfway: a value between two rows is offered in neither */
function stands(table: string, r: number, c: number, by: (string | null)[], list: LiveReading[]): boolean {
  const all = settingsOfCell(table, r, c);
  return (
    all.length > 0 &&
    all.every((s, k) => {
      const from = by[k];
      if (!from) return true;
      const q = list.find((x) => x.from === from),
        v = q && parseNum(toCell(q, s.unit));
      return v != null && Math.abs(Math.abs(v) - Math.abs(s.value)) <= s.half / 2 + 1e-9;
    })
  );
}

/** the readings that belong in exactly one empty cell of the open circuit; `raw`: what a cell holds now */
export function offers(exp: string, step: number, b: Snapshot, tasks: Task[], list: LiveReading[], raw: (table: string, r: number, c: number) => string): Offer[] {
  const e = EXPERIMENT_BY_ID[exp];
  const circuit = circuitsOf(e).find((c) => c.idx.includes(step));
  const place = circuit && PLACES[`${exp}/${circuit.id}/${circuit.idx.indexOf(step)}`];
  if (!place || !b.power || tasks.some((t) => !t.done && !place.loose?.(t, b))) return [];
  const now: Now = { b, v: (from) => list.find((q) => q.from === from)?.value ?? null };
  const parts = partsOf(e, circuit.id);
  const found = new Map<string, Offer[]>();
  for (const q of list)
    for (const rule of place.rules) {
      if (rule.from !== q.from) continue;
      const text = toCell(q, unitOf(rule.table, rule.c));
      // an overloaded display is a result in the diode test only
      if (text === null || (q.value === null && rule.table !== "t11")) continue;
      const own = rule.r?.(now);
      if (own === null) continue;
      for (const r of parts.find((p) => p.table === rule.table)?.rows ?? [])
        if ((own === undefined || own === r) && (!rule.by || stands(rule.table, r, rule.c, rule.by, list)) && !theoryRow(rule.table, r) && !raw(rule.table, r, rule.c).trim())
          found.set(q.from, [...(found.get(q.from) ?? []), { table: rule.table, r, c: rule.c, q, text }]);
    }
  return [...found.values()].flatMap((x) => (x.length === 1 ? x : []));
}
