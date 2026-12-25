"use client";
/** One line of the list as the thing to do now: what it is, its two ends as they are marked on the bench, and the key that does it. */
import { aidOff, boardFixed } from "@/assign/rules";
import type { Task } from "@/lab/checklist";
import { applyLine } from "@/lab/experimentActions";
import type { StepDef } from "@/lab/experiments";
import { useBench } from "@/store/bench";
import { changeBoard } from "../board";
import { Icon } from "../icons";
import { iso } from "../iso";
import { Slide } from "../kit";
import { useW, type WKey } from "./words";

const st = () => useBench.getState();

/** the letters stand on the bench beside the same two places */
export const LETTERS = { ar: ["أ", "ب"], en: ["A", "B"] } as const;
export function Pair({ t, className = "" }: { t: Task; className?: string }) {
  const { lang, ar } = useW();
  if (!t.names) return null;
  return (
    <span className={`pair ${className}`}>
      {t.names.map((n, i) => (
        <span key={i}>
          <i aria-hidden data-end={i ? "b" : "a"}>
            {LETTERS[lang][i]}
          </i>
          <span className="min-w-0">{ar ? iso(n) : n}</span>
        </span>
      ))}
    </span>
  );
}
/** a line in two parts: what kind of thing it is, and which */
export function lineTitle(t: Task, w: ReturnType<typeof useW>["w"]) {
  return w(`l_${t.kind}` as WKey);
}

const HOW: Partial<Record<Task["kind"], WKey>> = { wire: "layWire", lead: "layWire", part: "layPart", board: "layPart", mode: "laySet", knob: "laySet" };
/** the app does this one line; what it laid is marked as the app's, as "Show me" marks it */
export function LayIt({ t, step, module, small }: { t: Task; step: StepDef; module: string; small?: boolean }) {
  const { w } = useW();
  const off = useBench((s) => aidOff(s, "show") || (boardFixed(s) && s.moduleId !== module));
  const how = t.id.startsWith("wrong/") ? "layFix" : HOW[t.kind];
  // sockets of a board that is not in yet cannot be wired
  const here = useBench((s) => s.moduleId === module);
  if (off || t.done || !how || (!here && t.kind !== "board" && t.kind !== "mode" && t.kind !== "knob")) return null;
  return (
    <Slide
      key={t.id}
      small={small}
      data-lay={t.id}
      go={() => {
        if (t.kind === "board") return changeBoard(module);
        if (!st().may({ k: "show" })) return;
        st().using("show");
        applyLine(step, t);
      }}
    >
      {w(how)}
    </Slide>
  );
}

/** what a line of the list is about, at its beginning: the colour of its cord, or a sign */
export function LineDot({ t }: { t: Task }) {
  if (t.color) return <i aria-hidden className="cord-dot" style={{ "--cord": `var(--cord-${t.color})` } as React.CSSProperties} />;
  return (
    <span aria-hidden className="grid w-5 place-items-center text-[var(--color-mute)]">
      <Icon name={{ board: "board", part: "part", mode: "gauge", knob: "gauge", fix: "inspect", wire: "cord", lead: "cord" }[t.kind]} size={17} />
    </span>
  );
}
