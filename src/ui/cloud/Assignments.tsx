"use client";
/** A student's assignments in one course, and the results of what was handed in. */
import { useEffect } from "react";
import { useBench } from "@/store/bench";
import { Icon } from "../icons";
import { useOutbox } from "../task/outbox";
import { clock, say } from "../task/say";
import { Breaches, card, Marks } from "./Marks";
import { Go, Loading, useW } from "./parts";
import { useCloud } from "./store";
import { closeResult, goFrom, goOn, loadMine, openGroup, openOnBench, openResult, seeOnBench, takeNewer, type MyTask } from "./tasks";

const Tag = ({ tone, children }: { tone: "ok" | "warn" | "mute"; children: React.ReactNode }) => (
  <span className={`rounded-md border px-1.5 py-0.5 text-[.71875rem] font-medium ${tone === "ok" ? "border-current text-ok-ink" : tone === "warn" ? "border-current text-warn-ink" : "border-[var(--color-edge)] text-[var(--color-mute)]"}`}>{children}</span>
);

function One({ a, course, now }: { a: MyTask; course: string; now: number }) {
  const { w, lang } = useW();
  const tw = say(lang);
  const task = useBench((s) => s.task);
  const kept = useBench((s) => s.saves.find((x) => x.task?.id === a.id && x.task.user === useCloud.getState().me?.id)?.id);
  const waiting = useOutbox((s) => s.items.some((i) => i.assignment === a.id && !i.why));
  const here = task?.id === a.id;
  const over = a.due_at !== null && now > Date.parse(a.due_at);
  const left = a.attempts === null ? null : a.attempts - a.sent.length;
  const done = a.sent.length > 0;
  const allLate = done && a.sent.every((s) => s.late);
  const can = a.status === "published" && left !== 0;
  const before = w("beforeTask", { n: a.title });
  return (
    <li className={card} data-task={a.id} data-status={done ? (allLate ? "late" : "sent") : a.status === "closed" ? "closed" : over ? "missed" : "todo"}>
      <div dir="auto" className="break-words text-[.875rem] font-semibold leading-snug">
        {a.title}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {done ? <Tag tone={allLate ? "warn" : "ok"}>{w(allLate ? "st_late" : "st_sent")}</Tag> : a.status === "published" && <Tag tone={over ? "warn" : "mute"}>{w(over ? "st_missed" : "st_todo")}</Tag>}
        {a.status === "closed" && <Tag tone="mute">{w("st_closed")}</Tag>}
        {here && <Tag tone="mute">{w("st_on")}</Tag>}
      </div>
      <p className="mt-1.5 text-[.78125rem] leading-relaxed text-[var(--color-mute)]">
        {a.due_at ? `${tw("due")}: ${clock(lang, a.due_at)} (${tw("baghdad")})` : tw("noDue")} · {tw("points", { n: a.points })} · {a.group > 1 && <>{w("groupOf", { n: a.group })} · </>}{a.attempts === null ? w("attemptsFree") : w("attemptsOf", { a: a.sent.length, b: a.attempts })}
      </p>
      {waiting && <p className="mt-1.5 text-[.78125rem] font-medium text-warn-ink">{w("waitingHere")}</p>}
      {here && task.n < a.version && (
        <div className="mt-2 rounded-lg border border-warn/50 bg-warn-wash p-2.5 text-[.78125rem]" data-newer>
          {w("newer")}
          <div className="mt-1.5">
            <Go on={`newer:${a.id}`} onClick={() => void takeNewer(a)}>
              {w("takeNewer")}
            </Go>
          </div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {here ? (
          <button className="btn btn-primary min-h-11" data-back onClick={() => useBench.getState().setPanel("task")}>
            {w("backTask")}
          </button>
        ) : (
          <>
            {a.bench && can && (
              <Go on={`group:${a.id}`} primary data-group-open onClick={() => void openGroup(a)}>
                {w("groupBench")}
              </Go>
            )}
            {kept && can && (
              <button className="btn btn-primary min-h-11" data-go-on onClick={() => goOn(kept, before)}>
                {w("goOn")}
              </button>
            )}
            {can && (
              <Go on={`task:${a.id}`} primary={!kept && !a.bench} onClick={() => void openOnBench(a, course, before)}>
                {w("openTask")}
              </Go>
            )}
          </>
        )}
      </div>
      {done && (
        <ul className="mt-2 border-t border-[var(--color-edge)] pt-1">
          {a.sent.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2" data-sent={s.id}>
              <span className="min-w-0 text-[.78125rem] leading-snug">
                {w("attempt", { n: s.attempt })} · {clock(lang, s.sent_at)} {s.late && <b className="text-warn-ink">({w("late")})</b>}
                <span className="block text-[var(--color-mute)]">{s.final !== undefined && s.final !== null ? w("markNow", { a: s.final, b: s.points }) : w("markWait")}</span>
              </span>
              <button className="btn min-h-11 shrink-0" aria-label={`${w("look")}: ${w("attempt", { n: s.attempt })}`} onClick={() => void openResult(s.id)}>
                {w("look")}
              </button>
            </li>
          ))}
          {a.sent.length > 1 && <li className="pt-1 text-[.75rem] text-[var(--color-mute)]">{w("best")}</li>}
        </ul>
      )}
    </li>
  );
}

export function MyAssignments({ course }: { course: string }) {
  const { w } = useW();
  const mine = useCloud((s) => s.mine);
  const done = useOutbox((s) => s.done);
  useEffect(() => void loadMine(course), [course, done]);
  if (mine?.course !== course) return <Loading />;
  return (
    <section data-assignments={mine.assignments.length}>
      <h3 className="sec">{w("assignments")}</h3>
      {!mine.assignments.length && <p className="text-[.8125rem] leading-relaxed">{w("noAssignments")}</p>}
      <ul className="flex flex-col gap-2">
        {mine.assignments.map((a) => (
          <One key={a.id} a={a} course={course} now={Date.parse(mine.now)} />
        ))}
      </ul>
    </section>
  );
}

/** one hand-in: exactly what arrived, and what was made of it */
export function MyResult() {
  const { w, lang } = useW();
  const r = useCloud((s) => s.result)!;
  const a = useCloud((s) => s.mine?.assignments.find((x) => x.id === r.assignment));
  const shown = r.auto !== undefined || r.released_at !== null;
  const total = r.spec.tasks.reduce((n, t) => n + t.points, 0);
  return (
    <div data-result={r.id}>
      <button className="btn btn-ghost min-h-11" onClick={closeResult}>
        <Icon name="prev" size={16} className="rtl:-scale-x-100" /> {w("backCourse")}
      </button>
      <h3 dir="auto" className="mt-1 break-words text-[1rem] font-semibold">
        {r.spec.title}
      </h3>
      <p className="text-[.78125rem] text-[var(--color-mute)]">
        {w("attempt", { n: r.attempt })} · {w("handedAt", { t: clock(lang, r.sent_at) })} {r.late && <b className="text-warn-ink">({w("late")})</b>}
      </p>
      <div role="status" className="my-3">
        {r.released_at && r.final !== null && r.final !== undefined ? (
          <p className="text-[1.375rem] font-semibold" data-final={r.final}>
            {w("markNow", { a: r.final, b: total })}
          </p>
        ) : (
          <p className="rounded-lg bg-[var(--color-wash)] p-2.5 text-[.8125rem] leading-relaxed">{w(!r.marked ? "notMarked" : shown ? "soFar" : "notReleased")}</p>
        )}
      </div>
      {r.feedback && (
        <div className={`${card} mb-3`} data-feedback>
          <b className="text-[.78125rem]">{w("feedback")}</b>
          <p dir="auto" className="mt-1 whitespace-pre-wrap break-words text-[.84375rem] leading-relaxed">
            {r.feedback}
          </p>
        </div>
      )}
      {r.group !== null && r.group > 1 && (
        <p className="mb-3 text-[.78125rem] leading-relaxed" data-group-was={r.group}>
          {w("groupWas", { n: r.group })}
        </p>
      )}
      <Marks spec={r.spec} work={r.work} g={r} comments={r.comments} shown={shown && r.marked} />
      <Breaches g={r} />
      {r.auto && <p className="mt-2 text-[.75rem] text-[var(--color-mute)]">{w("solverIs", { v: r.auto.solver })}</p>}
      {r.work && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn min-h-11" data-see onClick={() => seeOnBench(r.work!)}>
            {w("seeBench")}
          </button>
          {a && a.status === "published" && a.attempts !== a.sent.length && (
            <Go on={`from:${r.id}`} onClick={() => void goFrom(r, a, w("beforeTask", { n: a.title }))}>
              {w("goFrom")}
            </Go>
          )}
        </div>
      )}
    </div>
  );
}
