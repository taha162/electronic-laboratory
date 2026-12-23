/** The nine circuits as a textbook draws them: in small for the list, and with the names and values of a design. */
import type { DesignKind } from "@/design/record";
import { roleParts } from "@/design/check";
import type { Plan } from "@/design/make";
import { pickText } from "@/design/pick";
import type { CustomPart } from "@/lab/types";
import { si } from "@/lab/units";
import type { El, Fig, Pt } from "@/lab/schematicTypes";

const w = (...p: Pt[]): El => ({ t: "w", p });
const two = (t: "R" | "C" | "CP" | "D" | "Z" | "LED" | "AC", a: Pt, b: Pt): El => ({ t, a, b });
const end = (x: number, y: number): El => ({ t: "term", at: [x, y] });
const gnd = (x: number, y: number): El => ({ t: "gnd", at: [x, y] });
const load = (t: "R" | "C", x: number): El[] => [two(t, [x, 0], [x, 4]), gnd(x, 4)];

export const FIGURES: Record<DesignKind, Fig> = {
  divider: { els: [end(0, 0), w([0, 0], [3, 0]), two("R", [3, 0], [3, 4]), two("R", [3, 4], [3, 8]), gnd(3, 8), w([3, 4], [8, 4]), two("R", [8, 4], [8, 8]), gnd(8, 8)] },
  led: { els: [end(0, 0), two("R", [0, 0], [5, 0]), w([5, 0], [7, 0]), two("LED", [7, 0], [7, 4]), gnd(7, 4)] },
  lowpass: { els: [end(0, 0), two("R", [0, 0], [5, 0]), w([5, 0], [9, 0]), end(9, 0), ...load("C", 6.5)] },
  highpass: { els: [end(0, 0), two("C", [0, 0], [5, 0]), w([5, 0], [9, 0]), end(9, 0), ...load("R", 6.5)] },
  zener: { els: [end(0, 0), two("R", [0, 0], [5, 0]), w([5, 0], [9, 0]), two("Z", [5.5, 4], [5.5, 0]), gnd(5.5, 4), ...load("R", 9)] },
  half: { els: [two("AC", [0, 0], [0, 4]), gnd(0, 4), two("D", [0, 0], [5, 0]), w([5, 0], [9, 0]), two("CP", [5.5, 0], [5.5, 4]), gnd(5.5, 4), ...load("R", 9)] },
  bridge: { els: [end(0, 3), end(6, 3), two("D", [0, 3], [3, 0]), two("D", [6, 3], [3, 0]), two("D", [3, 6], [0, 3]), two("D", [3, 6], [6, 3]), w([3, 0], [9, 0], [9, 1]), two("CP", [9, 1], [9, 5]), w([9, 5], [9, 6], [3, 6])] },
  ce: { els: [{ t: "NPN", at: [4, 4] }, w([5, -2.5], [5, -2]), two("R", [5, -2], [5, 2]), end(5, -2.5), two("R", [5, 6], [5, 9.5]), gnd(5, 9.5), two("C", [-1.5, 4], [2.5, 4]), end(-1.5, 4), two("C", [5, 2], [9, 2]), end(9, 2)] },
  switch: { els: [{ t: "NPN", at: [4, 4] }, end(5, -5.5), two("R", [5, -5.5], [5, -2]), two("LED", [5, -2], [5, 2]), gnd(5, 6), two("R", [-2, 4], [2.5, 4]), end(-2, 4)] },
};

/** a role of the design as it is written on the drawing */
export type Named = Record<string, { t: "R" | "C" | "CP" | "D" | "Z" | "LED" | "NPN"; v: string }>;
/** the parts of a circuit under the names of the plan's roles; two parts in one role read "150Ω + 22Ω" */
export function namedParts(plan: Plan, parts: CustomPart[]): Named {
  return Object.fromEntries(
    plan.roles.flatMap((r) => {
      const ps = roleParts(parts, r.id);
      if (!ps.length) return [];
      const [a, b] = plan.pieces.filter((x) => ps.some((p) => p.id === x.id));
      const how = !b ? "one" : a.nets.join() === b.nets.join() ? "parallel" : "series";
      const values = ps.map((p) => p.value ?? 0);
      return [[r.id, { t: ps[0].kind as Named[string]["t"], v: ps[0].kind === "LED" ? "" : (ps[0].model ?? pickText({ parts: values, how, value: 0 }, (x) => si(x, r.kind === "R" ? "Ω" : "F"))) }]];
    }),
  );
}
/**
 * The drawing of one design. A role the design does without is left out, or bridged where the
 * current must pass; tests/design.test.ts compares its joints with the nets of the plan.
 */
export function figureOf(kind: DesignKind, parts: Named, supply: string): Fig {
  const els: El[] = [];
  const add = (...e: El[]) => void els.push(...e);
  const p = (id: string, a: Pt, b: Pt, side: 1 | -1 = 1): boolean => {
    const x = parts[id];
    if (!x || x.t === "NPN") return false;
    add({ t: x.t, a, b, l: id, v: x.v, side });
    return true;
  };
  const node = (x: number, y: number): El => ({ t: "dot", at: [x, y] });
  const label = (x: number, y: number, s: string, dir: "l" | "r" | "u" | "d"): El => ({ t: "term", at: [x, y], s, dir });
  /** a part from a line at height `y` down to ground */
  const down = (id: string, x: number, y: number) => {
    if (p(id, [x, y], [x, y + 6])) add(gnd(x, y + 6), node(x, y));
  };
  switch (kind) {
    case "divider": {
      add(label(0, 0, supply, "u"), w([0, 0], [3, 0]));
      p("R1", [3, 0], [3, 6]);
      down("R2", 3, 6);
      down("RL", 12, 6);
      const x = parts.RL ? 21 : 12;
      add(w([3, 6], [x, 6]), label(x, 6, "Vo", "r"));
      break;
    }
    case "led":
      add(label(0, 0, supply, "u"));
      p("R1", [0, 0], [8, 0]);
      add(w([8, 0], [10, 0]));
      p("D1", [10, 0], [10, 6], -1);
      add(gnd(10, 6));
      break;
    case "lowpass":
    case "highpass": {
      const [first, second] = kind === "lowpass" ? ["R1", "C1"] : ["C1", "R1"];
      add(label(0, 0, "Vi", "u"));
      p(first, [0, 0], [8, 0]);
      down(second, 10, 0);
      down("RL", 19, 0);
      const x = parts.RL ? 28 : 19;
      add(w([8, 0], [x, 0]), label(x, 0, "Vo", "r"));
      break;
    }
    case "zener":
      add(label(0, 0, supply, "u"));
      p("R1", [0, 0], [8, 0]);
      p("D1", [10, 6], [10, 0]);
      add(gnd(10, 6), node(10, 0));
      down("RL", 19, 0);
      add(w([8, 0], [28, 0]), label(28, 0, "Vo", "r"));
      break;
    case "half":
      add({ t: "AC", a: [0, 0], b: [0, 6], l: supply, side: -1 }, gnd(0, 6));
      p("D1", [0, 0], [8, 0]);
      down("C1", 10, 0);
      down("RL", 20, 0);
      add(w([8, 0], [29, 0]), label(29, 0, "Vo", "r"));
      break;
    case "bridge": {
      const [a, b, top, low]: Pt[] = [[0, 6], [12, 6], [6, 0], [6, 12]];
      const d = (id: string, x: Pt, y: Pt, at: Pt) => parts[id] && add({ t: "D", a: x, b: y }, { t: "txt", at, s: id });
      d("D1", a, top, [1.4, 2.2]);
      d("D2", b, top, [10.6, 2.2]);
      d("D3", low, a, [1.4, 10.6]);
      d("D4", low, b, [10.6, 10.6]);
      add(label(...a, "~", "l"), label(...b, "~", "r"), { t: "txt", at: [6, 6.3], s: supply }, { t: "txt", at: [6, 15.6], s: `D1–D4 ${parts.D1?.v ?? ""}`, size: 9 }, gnd(...low), w(top, [6, -2], [34, -2]), label(34, -2, "Vo", "r"));
      down("C1", 16, -2);
      down("RL", 26, -2);
      break;
    }
    case "ce": {
      add(w([7, 0], [14, 0]), label(10.5, 0, supply, "u"), label(-2, 11, "Vi", "u"), w([7, 11], [11.5, 11]), { t: "NPN", at: [13, 11], l: "Q1", v: parts.Q1?.v }, node(7, 11));
      p("C1", [7, 11], [-2, 11]);
      p("R1", [7, 0], [7, 11], -1);
      p("R2", [7, 11], [7, 18], -1);
      add(gnd(7, 18));
      p("RC", [14, 0], [14, 7]);
      add(w([14, 7], [14, 9]), node(14, 7));
      p("C2", [14, 7], [23, 7]);
      down("RL", 24, 7);
      add(w([23, 7], [33, 7]), label(33, 7, "Vo", "r"));
      if (!p("RE1", [14, 13], [14, 18])) add(w([14, 13], [14, 18]));
      if (p("RE2", [14, 18], [14, 24])) {
        add(gnd(14, 24));
        if (parts.CE) add(w([14, 18], [23, 18]), node(14, 18));
        p("CE", [23, 18], [23, 24]);
        if (parts.CE) add(gnd(23, 24));
      } else add(gnd(14, 18));
      break;
    }
    case "switch":
      add(label(12, -9, supply, "u"));
      p("RC", [12, -9], [12, -3]);
      p("D1", [12, -3], [12, 3], -1);
      add(w([12, 3], [12, 6]), { t: "NPN", at: [11, 8], l: "Q1", v: parts.Q1?.v }, gnd(12, 10), w([8, 8], [9.5, 8]), label(0, 8, "Vin", "u"));
      p("RB", [0, 8], [8, 8]);
  }
  return { els };
}
