"use client";
/** The marks of a hand-in, task by task, each with what was found and what was asked. */
import type { ReactNode } from "react";
import type { Submission } from "@/assign/handed";
import { pointsOf, type GradeRow } from "@/assign/points";
import type { Spec, Task } from "@/assign/spec";
import { Icon } from "../icons";
import { breachText, measureText, say, typed, whyText } from "../task/say";
import { useW } from "./parts";

export const card = "rounded-xl border border-[var(--color-edge)] bg-card p-3";

export function Breaches({ g }: { g: GradeRow }) {
  const { w, lang } = useW();
  if (!g.auto?.breaches.length) return null;
  return (
    <div className="mt-3 rounded-lg border border-warn/50 bg-warn-wash p-2.5 text-[.78125rem] leading-relaxed" data-broke={g.auto.breaches.length}>
      <b>{w("broke")}:</b>
      <ul className="list-disc ps-5">
        {g.auto.breaches.map((b, i) => (
          <li key={i}>{breachText(lang, b)}</li>
        ))}
      </ul>
      <p className="mt-1">{w(g.accepted ? "brokeOk" : "brokeZero")}</p>
    </div>
  );
}

/** what the student wrote for a task */
function Given({ t, work }: { t: Task; work: Submission | null }) {
  const { w } = useW();
  if (t.kind !== "answer" && t.kind !== "reading") return null;
  const text = t.kind === "answer" ? work?.answers[t.id] : work?.readings[t.id]?.text;
  return (
    <div className="mt-2 rounded-lg bg-[var(--color-wash)] px-2.5 py-2 text-[.8125rem] leading-relaxed" data-given>
      <span className="text-[.75rem] text-[var(--color-mute)]">{w(t.kind === "answer" ? "yourAnswer" : "yourReading")}: </span>
      {text?.trim() ? (
        t.kind === "answer" ? (
          <span dir="auto" className="block whitespace-pre-wrap break-words">
            {text}
          </span>
        ) : (
          <bdi dir="ltr">
            {text} {typed(t.m)}
          </bdi>
        )
      ) : (
        <span className="text-[var(--color-mute)]">{w("nothingGiven")}</span>
      )}
    </div>
  );
}

export function Marks({ spec, work, g, comments, shown = true, extra }: { spec: Spec; work: Submission | null; g: GradeRow; comments?: Record<string, string>; /** the points may be seen */ shown?: boolean; extra?: (t: Task) => ReactNode }) {
  const { lang, w } = useW();
  const tw = say(lang);
  return (
    <ol className="flex flex-col gap-2">
      {spec.tasks.map((t, i) => {
        const p = shown ? pointsOf(t, g) : undefined;
        const m = g.auto?.marks.find((x) => x.id === t.id);
        const own = g.manual?.[t.id];
        // colour never says it alone: the sign and the number are there too
        const tone = p === undefined || p === null ? "text-[var(--color-mute)]" : p >= t.points ? "text-ok-ink" : p > 0 ? "text-warn-ink" : "text-bad-ink";
        return (
          <li key={t.id} className={card} data-mark={t.id} data-points={p ?? ""}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 text-[.84375rem] font-medium leading-snug">
                {i + 1}. <span dir="auto" className="whitespace-pre-wrap break-words">{t.text}</span>
              </div>
              <span className={`flex shrink-0 items-center gap-1 text-[.8125rem] font-semibold ${tone}`}>
                {p !== undefined && p !== null && p >= t.points && <Icon name="check" size={15} />}
                {p === undefined || p === null ? tw("points", { n: t.points }) : tw("of", { a: p, b: t.points })}
              </span>
            </div>
            {(t.kind === "reading" || t.kind === "value") && <p className="mt-1 text-[.75rem] text-[var(--color-mute)]">{measureText(lang, t.m, spec.start ?? work?.save.snapshot ?? null)}</p>}
            <Given t={t} work={work} />
            {shown && (
              <p className="mt-2 text-[.78125rem] leading-relaxed" data-why={m?.why.k}>
                {m && m.why.k !== "person" && whyText(lang, m.why, t)}{" "}
                <span className="text-[var(--color-mute)]">({p === null ? tw("toJudge") : own === undefined ? tw("byRules") : m?.points === undefined || m.points === null ? tw("byHand") : tw("byBoth", { n: m.points })})</span>
              </p>
            )}
            {comments?.[t.id] && (
              <p className="mt-2 border-s-2 border-[var(--color-accent)] ps-2.5 text-[.8125rem] leading-relaxed" data-comment>
                <b className="text-[.75rem]">{w("comment")}: </b>
                <span dir="auto" className="whitespace-pre-wrap break-words">{comments[t.id]}</span>
              </p>
            )}
            {extra?.(t)}
          </li>
        );
      })}
    </ol>
  );
}
