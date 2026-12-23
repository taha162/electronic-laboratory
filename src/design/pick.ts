/** Finding a wanted value among the parts of the drawer: one part, or two or more joined to one. */
export type Join = "one" | "series" | "parallel";
export interface Pick {
  parts: number[];
  how: Join;
  value: number;
}
export const one = (v: number): Pick => ({ parts: [v], how: "one", value: v });
const joined = (parts: number[], how: Join): Pick => ({ parts, how, value: how === "parallel" ? 1 / parts.reduce((s, x) => s + 1 / x, 0) : parts.reduce((s, x) => s + x, 0) });

/** every single resistor and every pair, sorted by value; of equal values the simplest comes first */
const pairs = new Map<number[], Pick[]>();
export function choicesOf(stock: number[], two: boolean): Pick[] {
  const singles = stock.map(one);
  if (!two) return singles;
  let all = pairs.get(stock);
  if (!all) {
    all = [...singles];
    for (let i = 0; i < stock.length; i++)
      for (let j = i; j < stock.length; j++) {
        // a pair whose second part hardly matters is no better than one part
        const [a, b] = [stock[i], stock[j]];
        if (b / a <= 40) all.push(joined([b, a], "series"), joined([a, b], "parallel"));
      }
    all.sort((x, y) => x.value - y.value || x.parts.length - y.parts.length);
    pairs.set(stock, all);
  }
  return all;
}
/** share of the whole power that the busiest part of a group takes */
export const hottest = (p: Pick): number => (p.how === "one" ? 1 : p.how === "series" ? Math.max(...p.parts) / p.value : p.value / Math.min(...p.parts));

export interface Wish {
  /** power the group takes in (W) and what one part may take */
  power?: (r: number) => number;
  each?: number;
  /** more than two equal parts may share the power */
  many?: number;
  /** how far off (as a fraction) is still good enough for fewer parts */
  good?: number;
  /** only values on this side of the target */
  side?: "below" | "above";
}
/**
 * The part or group nearest to `target`. Fewer parts win while they are within `good`; otherwise the
 * nearest value wins. null = nothing in the drawer can stand the power or lies on the asked side.
 */
export function pickR(target: number, stock: number[], two: boolean, w: Wish = {}): Pick | null {
  const each = w.each ?? 0.25;
  const fits = (p: Pick) => (!w.side || (w.side === "below" ? p.value <= target * 1.0001 : p.value >= target * 0.9999)) && (!w.power || w.power(p.value) * hottest(p) <= each);
  const pool = choicesOf(stock, two).filter(fits);
  for (let n = 3; n <= (w.many ?? 2); n++) for (const v of stock) for (const how of ["series", "parallel"] as const) ((p) => fits(p) && pool.push(p))(joined(Array<number>(n).fill(v), how));
  const off = (p: Pick) => Math.abs(Math.log(p.value / target));
  let best: Pick | null = null;
  for (const p of pool) {
    if (!best) {
      best = p;
      continue;
    }
    const good = Math.log(1 + (w.good ?? 0));
    const [a, b] = [Math.max(off(p), good), Math.max(off(best), good)];
    // equally good within the margin: fewer parts first, then the nearer value
    if (a < b - 1e-9 || (Math.abs(a - b) <= 1e-9 && (p.parts.length < best.parts.length || (p.parts.length === best.parts.length && off(p) < off(best) - 1e-9)))) best = p;
  }
  return best;
}
/** the smallest capacitor, or up to `max` equal ones side by side, with at least this value */
export function pickC(least: number, stock: number[], max = 1): Pick | null {
  for (let n = 1; n <= max; n++) {
    const v = stock.find((x) => x * n >= least * 0.9999);
    if (v) return n === 1 ? one(v) : { parts: Array<number>(n).fill(v), how: "parallel", value: v * n };
  }
  return null;
}
/** "3.3kΩ", "10kΩ + 1kΩ", "10kΩ ∥ 22kΩ" */
export const pickText = (p: Pick, si: (v: number) => string) => p.parts.map(si).join(p.how === "parallel" ? " ∥ " : " + ");
