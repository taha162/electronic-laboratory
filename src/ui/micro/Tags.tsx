"use client";
/** The four kinds of statement in the microscope, told apart by their frame and by a word, never by colour alone. */
import type { L10n } from "@/lab/experiments";
import { useT } from "../i18n";

export type Kind = "calc" | "derived" | "illus" | "absent";
export const KIND: Record<Kind, { name: L10n; what: L10n }> = {
  calc: { name: { en: "Calculated", ar: "محسوبة" }, what: { en: "solved by the simulator for this circuit", ar: "حلّها المحاكي لهذه الدائرة" } },
  derived: { name: { en: "Derived", ar: "مشتقة" }, what: { en: "an equation applied to calculated values", ar: "معادلة طُبقت على قيم محسوبة" } },
  illus: { name: { en: "Illustration", ar: "رسم توضيحي" }, what: { en: "shows the idea; sizes and speeds are not to scale", ar: "يوضح الفكرة؛ الأحجام والسرعات ليست بمقياس" } },
  absent: { name: { en: "Not represented", ar: "غير ممثّل" }, what: { en: "the simulator does not calculate it", ar: "لا يحسبه المحاكي" } },
};
const FRAME: Record<Kind, string> = {
  calc: "border-s-[4px] border-solid border-[var(--color-accent)] rounded-e-lg bg-[var(--color-wash)]",
  derived: "border-s-[4px] border-double border-[var(--s2)] rounded-e-lg bg-[var(--color-wash)]",
  illus: "border-[1.5px] border-dashed border-[var(--color-mute)] rounded-lg bg-card",
  absent: "micro-hatch border border-dotted border-[var(--color-mute)] rounded-lg",
};

/** a block of one kind, headed by the kind's name */
export function Block({ kind, title, children, note }: { kind: Kind; title?: React.ReactNode; children: React.ReactNode; note?: boolean }) {
  const { lang } = useT();
  return (
    <section data-kind={kind} className={`mb-3 px-3 py-2 ${FRAME[kind]}`}>
      <h4 className="mb-1 flex flex-wrap items-baseline gap-x-2 text-[.78125rem] font-bold">
        {title && <span>{title}</span>}
        <span className="rounded border border-[var(--color-mute)] bg-card px-1.5 text-[.6875rem] font-semibold text-[var(--color-ink)]">{KIND[kind].name[lang]}</span>
        {note !== false && <span className="text-[.6875rem] font-normal text-[var(--color-mute)]">{KIND[kind].what[lang]}</span>}
      </h4>
      {children}
    </section>
  );
}
