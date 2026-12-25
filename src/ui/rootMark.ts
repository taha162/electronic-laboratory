import { useLayoutEffect } from "react";

const marks: Record<string, { v: string }[]> = {};
function write(k: string) {
  const v = marks[k]?.at(-1)?.v;
  if (v === undefined) delete document.documentElement.dataset[k];
  else if (document.documentElement.dataset[k] !== v) document.documentElement.dataset[k] = v;
}
/**
 * Says on the root what stands on the screen, for the styles of what stands elsewhere. A selector with `:has()` would
 * do the same by itself, but makes the browser weigh the whole page anew with every cord: 27 ms instead of 1.
 * When several say the same, the last to come counts, and the others again when it goes.
 * `later`: only once the present frame is on the screen, for what a page that slides in will cover anyway.
 */
export function useRootMark(k: string, v: string | null, later = false) {
  useLayoutEffect(() => {
    if (v === null) return;
    const mine = { v };
    let h: ReturnType<typeof setTimeout> | undefined;
    const f = later ? requestAnimationFrame(() => (h = setTimeout(() => write(k)))) : 0;
    (marks[k] ??= []).push(mine);
    if (!later) write(k);
    return () => {
      cancelAnimationFrame(f);
      clearTimeout(h);
      marks[k] = marks[k].filter((x) => x !== mine);
      // what takes its place in the same breath writes first
      queueMicrotask(() => write(k));
    };
  }, [k, v, later]);
}
