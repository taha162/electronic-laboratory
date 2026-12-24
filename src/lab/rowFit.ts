/** Does a reading belong in the row it is about to be saved in? The rows of most tables stand for a setting: 0.3 V, I_B = 20 µA, 1 kHz. */
import { EXPERIMENTS } from "./experiments";
import { parseNum, toCell, type LiveReading } from "./results";

interface Setting {
  value: number;
  unit: string;
  /** half the way to the next row's setting */
  half: number;
  /** the column the setting itself is written in, where the table has one */
  col?: number;
}
const TABLES = Object.fromEntries(EXPERIMENTS.flatMap((e) => e.tables.map((t) => [t.id, t])));
const inRows: Record<string, string> = { t12: "V", t12g: "V", t13: "V", t14f: "V", t14: "V", t15: "V", t16: "V", t41: "µA", t42pnp: "µA", trc: "Hz" };

const number = (s: string) => parseNum(s.replace(/^.*=\s*/, ""));
function setting(all: (number | null)[], k: number, unit: string, col?: number): Setting | null {
  const value = all[k];
  if (value === null || value === undefined) return null;
  const gaps = all.filter((x, i): x is number => i !== k && x !== null).map((x) => Math.abs(x - value));
  return { value, unit, half: Math.min(...gaps) / 2, col };
}
/** what the row (and in some tables the column) of a cell was made for */
export function settingsOfCell(table: string, r: number, c: number): Setting[] {
  const t = TABLES[table];
  if (!t) return [];
  const list =
    table in inRows
      ? [setting(t.rows.map(number), r, inRows[table], 0)]
      : table === "t42"
        ? [setting(t.cols.map(number), c, "V"), setting(t.rows.map(number), r, "µA")]
        : table === "t71"
          ? [setting(t.cols.map(number), c, "V"), setting(t.rows.map(number), r, "V")]
          : table === "t73" && r === 0
            ? [setting(t.cols.map(number), c, "V")]
            : [];
  return list.filter((x): x is Setting => !!x);
}

const shownAs = (q: LiveReading, unit: string) => {
  const text = toCell(q, unit),
    v = parseNum(text);
  return text === null || v === null ? null : { text, v };
};
const fits = (x: { text: string; v: number }, s: Setting) => {
  // sizes only: the sheet writes the voltages of a PNP and of a gate either way round
  const digit = 0.5 * 10 ** -(x.text.split(".")[1]?.length ?? 0);
  return Math.abs(Math.abs(x.v) - Math.abs(s.value)) <= s.half + digit + 1e-9;
};

export interface Misfit {
  /** what the instrument shows now */
  shown: string;
  /** what the row is for */
  wants: string;
  unit: string;
}
/**
 * A reading about to go into a cell whose row stands for another setting than the bench has now; null when it
 * belongs there, or when no instrument says. `list`: everything the instruments show at this moment.
 */
export function misfit(table: string, r: number, c: number, reading: LiveReading, list: LiveReading[]): Misfit | null {
  const all = settingsOfCell(table, r, c);
  for (const s of all) {
    const own = s.col === c;
    const seen = (own ? [reading] : list.filter((q) => q.name !== reading.name))
      .map((q) => ({ q, x: shownAs(q, s.unit) }))
      .filter((y): y is { q: LiveReading; x: { text: string; v: number } } => !!y.x);
    if (seen.some((y) => fits(y.x, s))) continue;
    // an instrument that shows the other setting of the cell says nothing about this one
    const free = seen.filter((y) => !all.some((o) => o !== s && o.unit === s.unit && fits(y.x, o)));
    if (!free.length) continue;
    const near = free.reduce((a, b) => (Math.abs(Math.abs(b.x.v) - Math.abs(s.value)) < Math.abs(Math.abs(a.x.v) - Math.abs(s.value)) ? b : a));
    return { shown: near.x.text.replace("-", "−"), wants: String(s.value).replace("-", "−"), unit: s.unit };
  }
  return null;
}
