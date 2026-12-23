/** What an assignment does not allow on the bench, said when it is tried. In the first page, so small. */
import type { L10n } from "@/lab/experiments";
import type { CustomPart, PartKind } from "@/lab/types";
import type { TaskRecord } from "./record";
import type { Aid } from "./spec";

/** a borrowed bench (a challenge, the tour, a hand-in being looked at) is not the assignment's */
interface Bench {
  task: TaskRecord | null;
  stash: unknown;
}
const specOf = (s: Bench) => (s.stash ? null : s.task?.spec ?? null);
export const aidOff = (s: Bench, aid: Aid) => specOf(s)?.aids[aid] === false;
/** the prepared board stays in */
export const boardFixed = (s: Bench) => ((x) => !!x && (x.way === "start" || x.way === "complete"))(specOf(s));

const NO = {
  aid: { en: "The assignment on the bench does not allow this.", ar: "الواجب المفتوح لا يسمح بهذا." },
  board: { en: "This assignment is done on the board it came with.", ar: "يُنجز هذا الواجب على اللوحة التي جاء بها." },
  mode: { en: "The assignment sets the mode of the lab.", ar: "الواجب هو الذي يحدد نمط المختبر." },
  source: { en: "In this assignment the generator and the adjustable supply stay as they were set.", ar: "في هذا الواجب يبقى المولد والمصدر المتغير على ضبطهما." },
  value: { en: "This value is outside what the assignment allows.", ar: "هذه القيمة خارج ما يسمح به الواجب." },
} satisfies Record<string, L10n>;
export type Tried = { k: Aid } | { k: "board" } | { k: "mode" } | { k: "knob"; id: string } | { k: "value"; kind: PartKind; value?: number; was?: CustomPart };
/** why this may not be done; null = go on */
export function refusal(s: Bench, t: Tried): L10n | null {
  const x = specOf(s);
  if (!x) return null;
  switch (t.k) {
    case "board":
      return boardFixed(s) ? NO.board : null;
    case "mode":
      return x.mode !== "any" ? NO.mode : null;
    case "knob":
      return x.fixed && /^(fg|adj)\./.test(t.id) ? NO.source : null;
    case "value": {
      const own = x.start?.customParts.find((p) => p.id === t.was?.id);
      if (x.way === "complete" && own) return NO.value;
      const lim = t.kind === "R" ? x.range.R : t.kind === "C" || t.kind === "CP" ? x.range.C : null;
      return lim && t.value !== undefined && t.value !== own?.value && (t.value < lim[0] * 0.999 || t.value > lim[1] * 1.001) ? NO.value : null;
    }
    default:
      return aidOff(s, t.k) ? NO.aid : null;
  }
}
