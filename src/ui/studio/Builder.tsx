"use client";
/** Writing an assignment: what is asked, which circuit it begins with, what is allowed, how it is marked, and publishing it. */
import { useState } from "react";
import { AIDS, faultsOf, MAX_GROUP, MAX_TASKS, TASK_KINDS, total, WAYS, type TaskKind } from "@/assign/spec";
import { autoPoints } from "@/assign/grade";
import { EXPERIMENTS } from "@/lab/experiments";
import { useBench } from "@/store/bench";
import { Check, Go, Sure, Text } from "../cloud/parts";
import { useCloud } from "../cloud/store";
import { Marks } from "../cloud/Marks";
import { Icon } from "../icons";
import { say as words } from "../task/say";
import { Area, boardName, Num, Pick, Radios, Section, useS } from "./parts";
import { benchNow, closeDraft, deleteDraft, edit, fromField, inAWeek, keep, publish, putTerms, setClosed, setTerms, takeTheirs, toField, tryOut, useStudio, type Draft } from "./store";
import { newTask, TaskForm } from "./TaskForm";

function Kept({ d }: { d: Draft }) {
  const { s } = useS();
  const bad = !["new", "kept", "wait", "busy"].includes(d.save);
  return (
    <div role={bad ? "alert" : "status"} data-save={d.save} className={bad ? "my-2 rounded-lg bg-[var(--color-bad)]/10 p-2.5 text-[.8125rem] leading-relaxed text-bad-ink" : "my-1 text-[.75rem] text-[var(--color-mute)]"}>
      {s(`sv_${d.save}`)}
      {d.save === "conflict" && (
        <span className="mt-1.5 flex flex-wrap gap-2">
          <button className="btn min-h-11" onClick={() => void keep(true)}>
            {s("mine")}
          </button>
          <Go on="theirs" onClick={() => void takeTheirs()}>
            {s("theirs")}
          </Go>
        </span>
      )}
      {d.save === "away" && (
        <span className="mt-1.5 block">
          <button className="btn min-h-11" onClick={() => void keep()}>
            {s("retry")}
          </button>
        </span>
      )}
    </div>
  );
}

function Circuit({ d }: { d: Draft }) {
  const { lang, s } = useS();
  const x = d.spec;
  const borrowed = useBench((b) => !!b.stash);
  const pair = (k: "R" | "C", i: 0 | 1, v: number | null) => {
    const old = x.range[k];
    const other = old?.[1 - i] ?? null;
    // one limit alone leaves the other side open
    const n: [number, number] = i ? [other ?? 1e-12, v ?? 1e12] : [v ?? 1e-12, other ?? 1e12];
    edit({ spec: { range: { ...x.range, [k]: n[0] <= 1e-12 && n[1] >= 1e12 ? null : n } } });
  };
  const at = (k: "R" | "C", i: 0 | 1) => ((v) => (v === undefined || v <= 1e-12 || v >= 1e12 ? null : v))(x.range[k]?.[i]);
  return (
    <>
      <div data-start={x.start ? "set" : "none"} className="text-[.8125rem] leading-relaxed">
        <b>{s("start")}</b>
        <p>{x.start ? s("startIs", { b: boardName(x.start.moduleId, lang), c: x.start.wires.length, p: x.start.customParts.length }) : s("startNone")}</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <button className="btn min-h-11" data-take-bench disabled={borrowed} onClick={() => edit({ spec: { start: benchNow(), ...(x.way === "free" ? { way: "start" as const } : {}) } })}>
            {s("takeBench")}
          </button>
          {x.start && (
            <>
              <button className="btn min-h-11" disabled={borrowed} onClick={() => useBench.getState().applySnapshot(x.start!)}>
                {s("putBench")}
              </button>
              <button className="btn min-h-11" onClick={() => edit({ spec: { start: null, fixed: false, ...(x.way === "start" || x.way === "complete" ? { way: "free" as const } : {}) } })}>
                {s("dropStart")}
              </button>
            </>
          )}
        </div>
      </div>
      <Radios name="way" label={s("way")} value={x.way} set={(way) => edit({ spec: { way } })} of={WAYS.map((v) => [v, s(`way_${v}`)] as const)} />
      <Check label={s("fixed")} hint={x.start ? undefined : s("fixedNeeds")} on={x.fixed} disabled={!x.start} set={(fixed) => edit({ spec: { fixed } })} />
      {(["R", "C"] as const).map((k) => (
        <fieldset key={k} className="mt-3">
          <legend className="text-[.8125rem] font-medium">{s(k === "R" ? "rangeR" : "rangeC")}</legend>
          <div className="flex gap-2">
            <Num label={s("from")} value={at(k, 0)} k={k === "C" ? 1e-6 : 1} set={(v) => pair(k, 0, v)} />
            <Num label={s("to")} value={at(k, 1)} k={k === "C" ? 1e-6 : 1} set={(v) => pair(k, 1, v)} />
          </div>
        </fieldset>
      ))}
      <Num int label={s("added")} hint={s("anyN")} value={x.added} set={(added) => edit({ spec: { added } })} />
      <Pick label={s("linked")} value={x.experiment ?? ""} set={(e: string) => edit({ spec: { experiment: e || null } })} of={[["", s("noExp")], ...EXPERIMENTS.map((e) => [e.id, `${e.no}. ${e.title[lang]}`] as [string, string])]} />
    </>
  );
}

function Tasks({ d }: { d: Draft }) {
  const { s } = useS();
  const [kind, setKind] = useState<TaskKind>("reading");
  const tasks = d.spec.tasks;
  return (
    <>
      <p className="text-[.8125rem]" data-total={total(d.spec)}>
        {tasks.length ? s("totalIs", { n: total(d.spec) }) : s("noTasks")}
      </p>
      <ol className="mt-2 flex flex-col gap-2">
        {tasks.map((t, k) => (
          <TaskForm key={t.id} t={t} k={k} last={k === tasks.length - 1} />
        ))}
      </ol>
      {tasks.length < MAX_TASKS && (
        <div className="mt-2" data-add>
          <Pick label={s("addTask")} value={kind} set={setKind} of={TASK_KINDS.map((k) => [k, s(`k_${k}`)] as const)} />
          <button className="btn mt-2 min-h-11" data-add-task onClick={() => edit({ spec: { tasks: [...tasks, newTask(kind)] } })}>
            <Icon name="plus" size={16} /> {s("addTask")}
          </button>
        </div>
      )}
    </>
  );
}

function Publishing({ d }: { d: Draft }) {
  const { s } = useS();
  const row = useStudio((x) => x.board?.assignments.find((a) => a.id === d.id));
  const over = useCloud((x) => !!x.courses?.find((c) => c.id === d.course)?.closed_at);
  const faults = faultsOf(d.spec, d.key);
  const [ask, setAsk] = useState(false);
  const t = d.terms;
  const version = row?.version ?? 0;
  const same = version > 0 && !row!.changed && d.save === "kept";
  const nr = (id?: string) => d.spec.tasks.findIndex((x) => x.id === id) + 1;
  const terms = row && (row.due_at === null ? t.due !== null : t.due === null || Date.parse(row.due_at) !== Date.parse(t.due)) ? true : !!row && (row.attempts !== t.attempts || row.results !== t.results);
  return (
    <>
      <label className="mt-2 block text-[.8125rem] font-medium">
        {s("due")}
        <input type="datetime-local" dir="ltr" className="mt-1 min-h-11 w-full min-w-0 !text-[.90625rem]" data-due value={toField(t.due)} onChange={(e) => setTerms({ due: fromField(e.target.value) })} />
      </label>
      <p className="mt-0.5 text-[.75rem] text-[var(--color-mute)]">{s("dueNote")}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <button className="btn min-h-11" onClick={() => setTerms({ due: inAWeek() })}>
          {s("weekDue")}
        </button>
        <button className="btn min-h-11" disabled={!t.due} onClick={() => setTerms({ due: null })}>
          {s("noDue")}
        </button>
      </div>
      <Num int label={s("attempts")} hint={s("attemptsNote")} value={t.attempts} set={(v) => setTerms({ attempts: v === null || v < 1 ? null : Math.min(50, v) })} />
      <Radios name="results" label={s("results")} value={t.results} set={(results) => setTerms({ results })} of={[["released", s("res_released")], ["now", s("res_now")]]} />
      {faults.length > 0 && (
        <div className="mt-2 rounded-lg border border-warn/50 bg-warn-wash p-2.5 text-[.78125rem] leading-relaxed" data-faults={faults.map((f) => f.k).join(" ")}>
          <b>{s("notReady")}</b>
          <ul className="list-disc ps-5">
            {faults.map((f, i) => (
              <li key={i}>{s(`f_${f.k}`, { n: nr(f.task) })}</li>
            ))}
          </ul>
        </div>
      )}
      {over && <p className="mt-2 text-[.8125rem] text-warn-ink">{s("courseClosed")}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {same && row?.status === "published" ? (
          <p className="w-full text-[.8125rem] text-ok-ink" data-published={version}>
            {s("isPublished", { n: version })}
          </p>
        ) : (
          !ask && (
            <Go on="publish" primary disabled={faults.length > 0 || over} onClick={() => setAsk(true)}>
              {version && !same ? s("publishNew", { n: version + 1 }) : s("publish")}
            </Go>
          )
        )}
        {ask && (
          <div role="alertdialog" aria-label={s("publish")} className="w-full rounded-lg border border-[var(--color-edge)] bg-card p-3 text-[.8125rem] leading-relaxed">
            {s("publishSure")}
            <div className="mt-2 flex flex-wrap gap-2">
              <Go on="publish" primary data-yes-publish onClick={() => (setAsk(false), void publish())}>
                {s("yesPublish")}
              </Go>
              <button className="btn min-h-11" autoFocus onClick={() => setAsk(false)}>
                {words(useBench.getState().lang)("cancel")}
              </button>
            </div>
          </div>
        )}
        {version > 0 && (
          <>
            <Go on="terms" disabled={!terms} onClick={() => void putTerms()}>
              {s("keepTerms")}
            </Go>
            <Go on="closed" onClick={() => void setClosed(row!.status !== "closed")}>
              {s(row!.status === "closed" ? "reopen" : "close")}
            </Go>
          </>
        )}
        {version === 0 && <Sure open={<button className="btn min-h-11 text-bad-ink">{s("delDraft")}</button>} text={s("delSure")} yes={s("yesDel")} on="deldraft" go={() => void deleteDraft()} />}
      </div>
    </>
  );
}

export function Builder() {
  const { lang, s } = useS();
  const w = words(lang);
  const d = useStudio((x) => x.draft)!;
  const trial = useStudio((x) => x.trial);
  const x = d.spec;
  const set = (spec: Partial<typeof x>) => edit({ spec });
  return (
    <div data-builder={d.id}>
      <button className="btn btn-ghost min-h-11" onClick={() => void closeDraft()}>
        <Icon name="prev" size={16} className="rtl:-scale-x-100" /> {s("back")}
      </button>
      <Kept d={d} />
      <Section id="what" title={s("p_what")} open>
        <Text label={s("title")} maxLength={160} value={x.title} onChange={(title) => set({ title })} />
        <Area label={s("about")} value={x.about} set={(about) => set({ about })} max={6000} />
        <Goals d={d} />
        <Area label={s("steps")} value={x.steps} set={(steps) => set({ steps })} rows={4} max={10_000} />
      </Section>
      <Section id="circuit" title={s("p_circuit")}>
        <Circuit d={d} />
      </Section>
      <Section id="aids" title={s("p_aids")}>
        <fieldset>
          <legend className="text-[.8125rem] font-medium">{s("aidsAllowed")}</legend>
          {AIDS.map((a) => (
            <Check key={a} label={w(`a_${a}`)} on={x.aids[a]} set={(v) => set({ aids: { ...x.aids, [a]: v } })} />
          ))}
        </fieldset>
        <p className="mt-1 text-[.75rem] leading-snug text-[var(--color-mute)]">{s("aidsNote")}</p>
        <Radios name="mode" label={s("mode")} value={x.mode} set={(mode) => set({ mode })} of={[["any", s("mode_any")], ["teach", w("teach")], ["real", w("real")]]} />
        <Pick label={s("group")} hint={s("groupNote")} value={String(x.group)} set={(n) => set({ group: +n })} of={Array.from({ length: MAX_GROUP }, (_, k) => [String(k + 1), k ? s("group_n", { n: k + 1 }) : s("group_1")] as const)} />
      </Section>
      <Section id="tasks" title={s("p_tasks")}>
        <Tasks d={d} />
      </Section>
      <Section id="try" title={s("p_try")}>
        <p className="text-[.8125rem] leading-relaxed">{s("tryNote")}</p>
        <div className="mt-2">
          <Go on="try" disabled={!x.tasks.length} onClick={() => void tryOut()}>
            {s("try")}
          </Go>
        </div>
        {trial && (
          <div className="mt-3" data-trial={autoPoints(trial)}>
            <p className="mb-2 text-[.8125rem] font-medium">{s("tryIs", { a: autoPoints(trial), b: total(x) })}</p>
            <Marks spec={x} work={null} g={{ auto: trial }} />
          </div>
        )}
      </Section>
      <Section id="publish" title={s("p_publish")}>
        <Publishing d={d} />
      </Section>
    </div>
  );
}
/** the lines as typed stay on the screen; empty ones are left out of what is kept */
function Goals({ d }: { d: Draft }) {
  const { s } = useS();
  const [text, setText] = useState(d.spec.goals.join("\n"));
  const lines = (t: string) => t.split("\n").map((g) => g.trim().slice(0, 400)).filter(Boolean).slice(0, 12);
  const shown = lines(text).join("\n") === d.spec.goals.join("\n") ? text : d.spec.goals.join("\n");
  return <Area label={s("goals")} value={shown} set={(t) => (setText(t), edit({ spec: { goals: lines(t) } }))} max={5000} />;
}
