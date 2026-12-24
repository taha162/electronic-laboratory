"use client";
/** The course at a glance: only what was really handed in and marked, with the rule beside every list that judges. */
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { Loading } from "../cloud/parts";
import { joined } from "../task/say";
import { Bar, card, percent, useS } from "./parts";
import { goto, useStudio } from "./store";
import type { SWord } from "./words";
import { useCloud } from "../cloud/store";

export function OverviewPage() {
  const { s, lang } = useS();
  const o = useStudio((x) => x.sum);
  if (!o) return <Loading />;
  if (!o.students || !o.published)
    return (
      <p className="mt-3 text-[.84375rem] leading-relaxed" data-overview="empty">
        {s(o.published ? "o_noStudents" : "o_none")}
      </p>
    );
  const figures: [number, SWord, Record<string, number>?][] = [[o.students, "o_students"], [o.published, "o_published"], [o.handed, "o_handed", { n: o.expected }], [o.late, "o_late"], [o.judge, "o_judge"], [o.ready, "o_ready"]];
  const title = (t: string) => t || s("untitled");
  const to = (id: string) => (goto({ at: "sent", id }), useCloud.setState({ view: "tasks" }));
  return (
    <div data-overview="full">
      <dl className="mt-3 grid grid-cols-3 gap-2">
        {figures.map(([n, k, v]) => (
          <div key={k} className={`${card} !p-2.5`} data-figure={k} data-n={n}>
            <dd className="text-[1.375rem] font-semibold leading-tight">{n}</dd>
            <dt className="text-[.75rem] leading-snug text-[var(--color-mute)]">{s(k, v)}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[.75rem] leading-snug text-[var(--color-mute)]">{s("o_counts")}</p>

      <h3 className="sec">{s("o_by")}</h3>
      <ul className="flex flex-col gap-2">
        {o.assignments.map((a) => (
          <li key={a.a.id} className={card} data-sum={a.a.id}>
            <button className="btn btn-ghost min-h-11 w-full justify-between !px-0 text-start" onClick={() => to(a.a.id)}>
              <bdi className="min-w-0 break-words text-[.84375rem] font-semibold">{title(a.a.title)}</bdi>
              <span className="shrink-0 text-[.75rem] font-normal">{s("handedOf", { a: a.handed, b: o.students })}</span>
            </button>
            <Bar x={a.handed / o.students} />
            <p className="mt-1.5 text-[.78125rem] leading-snug text-[var(--color-mute)]">
              {joined(lang, [a.mean === null ? s("o_noMean") : s("o_mean", { p: percent(a.mean), n: a.finished }), ...(a.late ? [s("lateN", { n: a.late })] : []), ...(a.judge ? [s("toJudge", { n: a.judge })] : []), ...(a.ready ? [s("toShow", { n: a.ready })] : [])])}
            </p>
            <details className="fold text-[.8125rem]">
              <summary>{s("o_tasks")}</summary>
              <ol className="flex flex-col gap-2 pb-2">
                {a.tasks.map((t, i) => (
                  <li key={t.t.id} data-criterion={t.t.id} data-mean={t.mean ?? ""}>
                    <div className="flex items-baseline justify-between gap-2 text-[.78125rem] leading-snug">
                      <span className="min-w-0">
                        {i + 1}. <bdi className="break-words">{t.t.text}</bdi>
                      </span>
                      <span className="shrink-0 text-[var(--color-mute)]">{t.mean === null ? s("o_taskNone") : s("o_taskN", { p: percent(t.mean), n: t.n })}</span>
                    </div>
                    {t.mean !== null && <Bar x={t.mean} />}
                  </li>
                ))}
              </ol>
              {a.a.version > 1 && <p className="pb-2 text-[.75rem] text-[var(--color-mute)]">{s("o_newest")}</p>}
            </details>
          </li>
        ))}
      </ul>

      <h3 className="sec">{s("o_struggle")}</h3>
      <p className="mb-1.5 text-[.75rem] leading-snug text-[var(--color-mute)]">{s("o_struggleRule")}</p>
      {!o.struggles.length && <p className="text-[.8125rem]">{s("o_struggleNone")}</p>}
      <ul className="flex flex-col gap-2">
        {o.struggles.map((x) => (
          <li key={x.experiment} className={`${card} text-[.8125rem]`} data-struggle={x.experiment}>
            <b>{EXPERIMENT_BY_ID[x.experiment]?.title[lang] ?? x.experiment}</b>
            <span className="block text-[.78125rem]">{s("o_struggleN", { a: x.low, b: x.n, p: percent(x.mean) })}</span>
          </li>
        ))}
      </ul>

      <h3 className="sec">{s("o_support")}</h3>
      <p className="mb-1.5 text-[.75rem] leading-snug text-[var(--color-mute)]">{s("o_supportRule")}</p>
      {!o.support.length && <p className="text-[.8125rem]">{s("o_supportNone")}</p>}
      <ul className="flex flex-col gap-2">
        {o.support.map((x) => (
          <li key={x.p.id} className={`${card} text-[.8125rem]`} data-support={x.p.id}>
            <b>
              <bdi>{x.p.name || s("noName")}</bdi>
            </b>
            {x.missed.length > 0 && <span className="block text-[.78125rem]">{s("o_missed", { x: joined(lang, x.missed) })}</span>}
            {x.low.length > 0 && <span className="block text-[.78125rem]">{s("o_low", { x: joined(lang, x.low.map((l) => `${l.title} (${percent(l.share)})`)) })}</span>}
          </li>
        ))}
      </ul>

      <h3 className="sec">{s("o_progress")}</h3>
      <ul className="divide-y divide-[var(--color-edge)] rounded-xl bg-card px-3">
        {o.people.map((x) => (
          <li key={x.p.id} className="py-2" data-person={x.p.id}>
            <div className="flex items-baseline justify-between gap-2 text-[.8125rem]">
              <span className="min-w-0 break-words font-medium">
                <bdi>{x.p.name || s("noName")}</bdi> {x.p.grp && <span className="text-[.75rem] font-normal text-[var(--color-mute)]">· <bdi>{x.p.grp}</bdi></span>}
              </span>
              <span className="shrink-0 text-[.78125rem]">{s("o_person", { a: x.handed, b: o.published })}</span>
            </div>
            <Bar x={x.handed / o.published} />
            <span className="text-[.75rem] text-[var(--color-mute)]">{joined(lang, [x.mean === null ? s("o_noMean") : s("o_mean", { p: percent(x.mean), n: x.finished }), ...(x.late ? [s("lateN", { n: x.late })] : [])])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
