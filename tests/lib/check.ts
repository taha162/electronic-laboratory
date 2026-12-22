import assert from "node:assert/strict";

/** |got − want| ≤ rel·|want| (or abs, whichever is larger) */
export function near(got: number, want: number, rel: number, what: string, abs = 0) {
  const tol = Math.max(rel * Math.abs(want), abs);
  assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got.toPrecision(6)}, want ${want.toPrecision(6)} ± ${tol.toPrecision(3)}`);
}

/** amplitude and phase (rad) of the component at `freq` in uniformly sampled data */
export function fundamental(t: ArrayLike<number>, v: ArrayLike<number>, freq: number) {
  const span = Math.floor((t[t.length - 1] - t[0]) * freq) / freq;
  let c = 0,
    s = 0,
    n = 0;
  for (let i = 0; i < t.length && t[i] - t[0] < span - 1e-12; i++, n++) {
    c += v[i] * Math.cos(2 * Math.PI * freq * t[i]);
    s += v[i] * Math.sin(2 * Math.PI * freq * t[i]);
  }
  // v = A sin(wt + ph)
  return { amp: (2 / n) * Math.hypot(c, s), phase: Math.atan2(c, s) };
}
