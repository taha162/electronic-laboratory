"use client";
/** What was handed in for one assignment, and one hand-in with its marking. */
import { useEffect, useMemo, useState } from "react";
import { finalOf } from "@/assign/points";
import { byPerson, total, type Task } from "@/assign/spec";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { colName, questionsOf, rowName } from "@/lab/evaluate";
import { parseNum } from "@/lab/results";
import { Check, Go, Text, useW } from "../cloud/parts";
import { Breaches, Marks } from "../cloud/Marks";
import { useCloud } from "../cloud/store";
import { seeOnBench } from "../cloud/tasks";
import { Icon } from "../icons";
import { clock, joined, say } from "../task/say";
import { Area, card, Tag, useS } from "./parts";
import { goto, markAgain, markAll, openHand, setMarks, showAll, showMarks, useStudio, type Handed } from "./store";

type Which = "all" | "judge" | "ready" | "missing";
export function Sent({ id }: { id: string }) {
  const { s } = useS();
  const { lang } = useW();
  const w = say(lang);
  const board = useStudio((x) => x.board)!;
  const sum = useStudio((x) => x.sum)!;
  const [which, setWhich] = useState<Which>("all");
  const of = sum.assignments.find((a) => a.a.id === id);
  if (!of) return null;
  const sent = board.sent.filter((x) => x.assignment === id).sort((a, b) => a.sent_at.localeCompare(b.sent_at));
  const judge = sent.filter((x) => x.final === null),
    ready = sent.filter((x) => x.final !== null && !x.released_at);
  const unmarked = sent.filter((x) => !x.marked).map((x) => x.id);
  const list = which === "judge" ? judge : which === "ready" ? ready : sent;
  const person = (u: string) => board.people.find((p) => p.id === u);
  const name = (u: string) => ((p) => (p ? p.name || s("noName") : s("left")))(person(u));
  return (
    <div data-sent-of={id}>
      <button className="btn btn-ghost min-h-11" onClick={() => goto({ at: "list" })}>
        <Icon name="prev" size={16} className="rtl:-scale-x-100" /> {s("back")}
      </button>
      <h3 dir="auto" className="mt-1 break-words text-[.9375rem] font-semibold">
        {of.a.title}
      </h3>
      <p className="text-[.78125rem] text-[var(--color-mute)]">{of.a.due_at ? `${w("due")}: ${clock(lang, of.a.due_at)} (${w("baghdad")})` : w("noDue")}</p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={s("list")}>
        {([["all", s("allSent", { n: sent.length })], ["judge", s("f_judge", { n: judge.length })], ["ready", s("f_ready", { n: ready.length })], ["missing", s("f_missing", { n: of.missing.length })]] as [Which, string][]).map(([k, t]) => (
          <button key={k} className="btn min-h-11" data-which={k} data-on={which === k} aria-pressed={which === k} onClick={() => setWhich(k)}>
            {t}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {ready.length > 0 && (
          <Go on="releaseall" onClick={() => void showAll(id)}>
            {s("showAll")}
          </Go>
        )}
        {unmarked.length > 0 && (
          <Go on="markall" onClick={() => void markAll(useStudio.getState().course!, unmarked)}>
            {s("markRest", { n: unmarked.length })}
          </Go>
        )}
      </div>
      <ul className="mt-2 divide-y divide-[var(--color-edge)] rounded-xl bg-card px-3">
        {which === "missing"
          ? of.missing.map((p) => (
              <li key={p.id} className="min-h-11 py-2.5 text-[.84375rem]">
                <bdi>{p.name || s("noName")}</bdi> {p.grp && <span className="text-[.75rem] text-[var(--color-mute)]">· <bdi>{p.grp}</bdi></span>}
              </li>
            ))
          : list.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 py-2" data-hand={x.id} data-late={x.late || undefined}>
                <div className="min-w-0">
                  <div className="break-words text-[.84375rem] font-medium">
                    <bdi>{name(x.user)}</bdi> {person(x.user)?.grp && <span className="text-[.75rem] font-normal text-[var(--color-mute)]">· <bdi>{person(x.user)!.grp}</bdi></span>}
                  </div>
                  <div className="text-[.75rem] leading-snug text-[var(--color-mute)]">
                    {s("attempt", { n: x.attempt })} · {clock(lang, x.sent_at)} {x.late && <b className="text-warn-ink">({s("late")})</b>} {x.session && <> · {s("inGroup")}</>}
                    <span className="block">{x.final === null ? s("s_judge") : s(x.released_at ? "s_shown" : "s_ready", { m: w("of", { a: x.final, b: x.points }) })}</span>
                  </div>
                </div>
                <Go on={`hand:${x.id}`} aria-label={`${s("open")}: ${name(x.user)}, ${s("attempt", { n: x.attempt })}`} onClick={() => void openHand(x.id)}>
                  {s("open")}
                </Go>
              </li>
            ))}
        {(which === "missing" ? of.missing : list).length === 0 && <li className="py-3 text-[.8125rem] text-[var(--color-mute)]">{s("nobody")}</li>}
      </ul>
    </div>
  );
}

/** the tables and words of the manual's experiment, as they were handed in */
function Tables({ h }: { h: Handed }) {
  const { s, lang } = useS();
  const save = h.work?.save;
  const exp = save?.experimentId ? EXPERIMENT_BY_ID[save.experimentId] : null;
  if (!save || !exp) return null;
  const ar = lang === "ar";
  const tables = exp.tables.flatMap((t) => {
    const rows = t.rows.flatMap((_, r) => (save.results[t.id]?.[r]?.some((v) => v?.trim()) ? [r] : []));
    return rows.length ? [{ t, rows }] : [];
  });
  const words = [...questionsOf(exp).map((q) => save.work?.answers[q.key]), save.work?.discussion, save.work?.conclusion].filter((x): x is string => !!x?.trim());
  if (!tables.length && !words.length) return null;
  return (
    <details className="fold border-b border-[var(--color-edge)]" data-tables={tables.length}>
      <summary>{s("tables")}</summary>
      <p className="text-[.75rem] text-[var(--color-mute)]">{s("tablesNote")}</p>
      {tables.map(({ t, rows }) => (
        <div key={t.id} className="scroll-thin mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label={t.title[lang]}>
          <table className="w-full text-[.75rem]">
            <caption className="pb-1 text-start font-medium">{t.title[lang]}</caption>
            <thead>
              <tr>
                <th />
                {t.cols.map((_, c) => (
                  <th key={c} scope="col" className="px-1.5 py-1 text-start font-medium">
                    {colName(t, c, ar)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r} className="border-t border-[var(--color-edge)]">
                  <th scope="row" className="px-1.5 py-1 text-start font-medium">
                    {rowName(t, r, ar)}
                  </th>
                  {t.cols.map((_, c) => (
                    <td key={c} className="px-1.5 py-1">
                      <bdi>{save.results[t.id]?.[r]?.[c] || "–"}</bdi>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {words.length > 0 && (
        <div className="mt-2 pb-3 text-[.8125rem] leading-relaxed">
          <b>{s("written")}</b>
          {words.map((x, i) => (
            <p key={i} dir="auto" className="mt-1 whitespace-pre-wrap break-words">
              {x}
            </p>
          ))}
        </div>
      )}
    </details>
  );
}

export function Hand() {
  const h = useStudio((x) => x.hand);
  return h ? <One key={`${h.id}.${h.revision}`} h={h} /> : null;
}
function One({ h }: { h: Handed }) {
  const { s, lang } = useS();
  const w = say(lang);
  const board = useStudio((x) => x.board)!;
  const p = board.people.find((x) => x.id === h.user);
  const [points, setPoints] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(h.manual).map(([k, v]) => [k, String(v)])));
  const [comments, setComments] = useState(h.comments);
  const [feedback, setFeedback] = useState(h.feedback);
  const [accepted, setAccepted] = useState(h.accepted);
  const [reason, setReason] = useState("");
  const max = total(h.spec);
  const bad = (t: Task) => ((x) => !!x?.trim() && ((n) => n === null || n < 0 || n > t.points)(parseNum(x)))(points[t.id]);
  const manual = useMemo(() => Object.fromEntries(h.spec.tasks.flatMap((t) => ((n) => (n === null || n < 0 || n > t.points ? [] : [[t.id, +n.toFixed(2)]]))(parseNum(points[t.id] ?? "")))), [points, h.spec]);
  const key = (m: Record<string, number>, c: Record<string, string>) => JSON.stringify([Object.entries(m).sort(), Object.entries(c).filter(([, v]) => v.trim()).sort()]);
  const dirty = key(manual, comments) !== key(h.manual, h.comments) || feedback !== h.feedback || accepted !== h.accepted;
  const now = finalOf(h.spec.tasks, { auto: h.auto, manual, accepted });
  const next = board.sent.find((x) => x.assignment === h.assignment && x.final === null && x.id !== h.id);
  const nr = (id: string | null) => h.spec.tasks.findIndex((t) => t.id === id) + 1;
  const used = h.work?.used.filter((u) => u !== "teach" && u !== "real") ?? [];
  useEffect(() => {
    if (!dirty) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", f);
    return () => removeEventListener("beforeunload", f);
  }, [dirty]);
  return (
    <div data-reviewed={h.id} data-revision={h.revision}>
      <button className="btn btn-ghost min-h-11" onClick={() => goto({ at: "sent", id: h.assignment })}>
        <Icon name="prev" size={16} className="rtl:-scale-x-100" /> {s("backSent")}
      </button>
      <h3 className="mt-1 break-words text-[1rem] font-semibold">
        <bdi>{p ? p.name || s("noName") : s("left")}</bdi>
      </h3>
      <p className="text-[.78125rem] leading-relaxed text-[var(--color-mute)]">
        <bdi>{h.spec.title}</bdi> · {s("ofVersion", { n: h.n })} · {s("attempt", { n: h.attempt })}
        <span className="block">
          {s("sentAt", { t: clock(lang, h.sent_at) })} {h.late && <b className="text-warn-ink">({s("late")})</b>}
        </span>
        {h.device_at && Math.abs(Date.parse(h.sent_at) - Date.parse(h.device_at)) > 120_000 && <span className="block">{s("pressedAt", { t: clock(lang, h.device_at) })}</span>}
        {h.work && (
          <span className="block">
            {used.length ? s("usedAids", { a: joined(lang, used.map((u) => w(`a_${u as "design"}`))) }) : s("usedNone")} {s("modeWas", { m: w(h.work.save.snapshot.labMode === "real" ? "real" : "teach") })}
          </span>
        )}
      </p>
      {h.people && (
        <div className="mt-2 rounded-lg bg-[var(--color-wash)] p-2.5 text-[.78125rem] leading-relaxed" data-partners={h.people.length}>
          {s("groupWas")}
          <ul className="list-disc ps-5">
            {h.people.map((q) => (
              <li key={q.id}>{s("groupRow", { n: board.people.find((x) => x.id === q.id)?.name || s("left"), r: s(`g_${q.role ?? "gone"}`), c: q.changes })}</li>
            ))}
          </ul>
        </div>
      )}
      {h.work ? (
        <button className="btn mt-2 min-h-11" data-see onClick={() => seeOnBench(h.work!)}>
          <Icon name="inspect" size={16} /> {s("putBench")}
        </button>
      ) : (
        <p className="mt-2 text-[.8125rem] text-bad-ink">{s("damaged")}</p>
      )}
      <p className="my-3 text-[1.125rem] font-semibold" role="status" data-now={now ?? ""}>
        {now === null ? <span className="text-[.8125rem] font-normal">{s("stillOpen")}</span> : s("nowIs", { a: now, b: max })}
      </p>
      {!h.auto && <p className="mb-2 rounded-lg bg-warn-wash p-2.5 text-[.78125rem]">{s("notMarked")}</p>}
      <Breaches g={{ auto: h.auto, manual, accepted }} />
      {!!h.auto?.breaches.length && <Check label={s("accept")} on={accepted} set={setAccepted} />}
      <div className="mt-3">
        <Marks
          spec={h.spec}
          work={h.work}
          g={{ auto: h.auto, manual, accepted }}
          extra={(t) => (
            <div className="mt-2 border-t border-[var(--color-edge)] pt-1">
              {h.key.notes[t.id] && (
                <p className="mt-1 rounded-lg bg-[var(--color-wash)] p-2 text-[.78125rem] leading-relaxed">
                  <b>{s("noteKey")}: </b>
                  <span dir="auto" className="whitespace-pre-wrap break-words">{h.key.notes[t.id]}</span>
                </p>
              )}
              <div className="max-w-44">
                <Text label={s("yourPoints")} ltr inputMode="decimal" autoComplete="off" placeholder={byPerson(t) ? "" : s("rulesSay")} value={points[t.id] ?? ""} onChange={(v) => setPoints({ ...points, [t.id]: v })} fault={bad(t) && s("badPoints", { n: t.points })} />
              </div>
              <Area label={s("yourNote")} rows={2} max={4000} value={comments[t.id] ?? ""} set={(v) => setComments({ ...comments, [t.id]: v })} />
            </div>
          )}
        />
      </div>
      <Area label={s("feedback")} rows={3} max={8000} value={feedback} set={setFeedback} />
      {h.released_at && dirty && <Text label={s("reason")} maxLength={500} value={reason} onChange={setReason} />}
      <p role="status" className="mt-2 text-[.78125rem] font-medium text-warn-ink">
        {dirty && s("unsavedMarks")}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Go on="marks" primary disabled={!dirty || h.spec.tasks.some(bad)} onClick={() => void setMarks({ manual, comments, feedback, accepted }, reason)}>
          {s("save")}
        </Go>
        <Go on="release" disabled={dirty || (!h.released_at && h.final === null)} onClick={() => void showMarks(!h.released_at)}>
          {s(h.released_at ? "hide" : "show")}
        </Go>
        {next && (
          <Go on={`hand:${next.id}`} disabled={dirty} data-next onClick={() => void openHand(next.id)}>
            {s("nextOne")}
          </Go>
        )}
      </div>
      <div className="mt-4">
        <Tables h={h} />
        <details className="fold border-b border-[var(--color-edge)]" data-grade-log={h.log.length}>
          <summary>{s("log")}</summary>
          <ul className="flex flex-col gap-1.5 pb-3 text-[.78125rem] leading-relaxed">
            {h.log.map((x, i) => (
              <li key={i} className={`${card} !py-1.5`}>
                {s(`g_${x.what as "auto"}`, { n: nr(x.task) })}
                {(x.what === "points" || (x.what === "auto" && (x.old ?? x.new) !== null)) && `: ${x.old ?? (x.what === "points" ? s("rulesSay") : "–")} ${lang === "ar" ? "←" : "→"} ${x.new ?? (x.what === "points" ? s("rulesSay") : "–")}`}
                {x.what === "accepted" && `: ${s(x.new === "true" ? "yes" : "no")}`}
                <span className="block text-[var(--color-mute)]">
                  {x.what === "auto" && !x.actor ? s("rules") : <Actor id={x.actor} />} · {clock(lang, x.at)}
                  {x.reason && (
                    <>
                      {" · "}
                      <bdi>{x.reason}</bdi>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <Go on="again" disabled={dirty} onClick={() => void markAgain()}>
            {s("again")}
          </Go>
        </details>
      </div>
    </div>
  );
}
const Actor = ({ id }: { id: string | null }) => {
  const { s } = useS();
  const name = useCloud((x) => (x.me?.id === id ? x.me!.name : x.people?.find((p) => p.user_id === id)?.name));
  return <bdi>{name || s("gone")}</bdi>;
};
