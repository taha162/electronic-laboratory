import type { P } from "./geometry";

export const DIR: Record<string, P> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** where an arrow key goes from here: the nearest of the points that lie more ahead than aside, those straight ahead first */
export function ahead<T extends { p: P }>(from: P, dir: P, all: T[]): T | null {
  let best: T | null = null,
    d = Infinity;
  for (const s of all) {
    const dx = s.p[0] - from[0],
      dy = s.p[1] - from[1];
    const along = dx * dir[0] + dy * dir[1],
      aside = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
    if (along < 1.2 || aside > along * 2.4) continue;
    const c = along + 1.8 * aside;
    if (c < d) (d = c), (best = s);
  }
  return best;
}
