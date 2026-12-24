"use client";
/** The assignment on the bench: what is asked for, what is allowed, the readings and answers, and handing in. Works without a connection. */
import { useEffect, useId, useState } from "react";
import { submissionOf } from "@/assign/handed";
import { aidOff, boardFixed } from "@/assign/rules";
import { breaches } from "@/assign/limits";
import { sameWork, type TaskRecord } from "@/assign/record";
import { AIDS, total, type Task } from "@/assign/spec";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { useAfterPaint } from "@/lab/live";
import { instrumentReadings } from "@/lab/readings";
import { parseNum, toCell } from "@/lab/results";
import { si } from "@/lab/units";
import { currentSave, snapshotOf, useBench } from "@/store/bench";
import { openDesign } from "../design/open";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { Panel } from "../Panel";
import { part } from "../part";
import { useUi } from "../uiState";
import { flush, forget, handIn, useOutbox } from "./outbox";
import { breachText, clock, joined, measureText, say, typed } from "./say";

const Group = part<{ t: TaskRecord }>(() => import("../share/Group").then((m) => m.Group));
const st = () => useBench.getState();
const card = "rounded-xl border border-[var(--color-edge)] bg-card p-3";
const useSay = () => {
  const { lang } = useT();
  return { lang, w: say(lang) };
};
/** to the pages of the account; the bench stays as it is */
async function toCourse(course: string | null) {
  await import("../cloud/store").then((m) => m.useCloud.setState({ tab: "courses", course, said: null })).catch(() => {});
  st().setPanel("account");
}

/** paragraphs as they were typed */
const Prose = ({ s }: { s: string }) => (
  <div dir="auto" className="whitespace-pre-wrap break-words text-[.84375rem] leading-relaxed">
    {s}
  </div>
);
const Fold = ({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) => (
  <details className="fold border-b border-[var(--color-edge)] text-[.8125rem]" open={open}>
    <summary>{title}</summary>
    <div className="pb-3 leading-relaxed">{children}</div>
  </details>
);

function Rules({ t }: { t: TaskRecord }) {
  const { lang, w } = useSay();
  const x = t.spec;
  const off = AIDS.filter((a) => !x.aids[a]).map((a) => w(`a_${a}`));
  const used = AIDS.filter((a) => t.used.includes(a)).map((a) => w(`a_${a}`));
  const ohm = (v: number) => si(v, "Ω"),
    farad = (v: number) => si(v, "F");
  return (
    <>
      <ul className="list-disc space-y-1 ps-5" data-rules>
        <li>{w(`way_${x.way}`)}</li>
        {x.fixed && <li>{w("r_fixed")}</li>}
        {x.range.R && <li>{w("r_R", { a: ohm(x.range.R[0]), b: ohm(x.range.R[1]) })}</li>}
        {x.range.C && <li>{w("r_C", { a: farad(x.range.C[0]), b: farad(x.range.C[1]) })}</li>}
        {x.added !== null && <li>{w("r_added", { n: x.added })}</li>}
        {x.group > 1 && <li>{w("r_group", { n: x.group })}</li>}
        {x.mode !== "any" && <li>{w("r_mode", { m: w(x.mode) })}</li>}
        {off.length > 0 && <li>{w("r_aids", { a: joined(lang, off) })}</li>}
      </ul>
      <p className="mt-2 text-[.75rem] text-[var(--color-mute)]" data-used={t.used.join(" ")}>
        {w("noted")} {used.length ? w("usedNow", { a: joined(lang, used) }) : w("usedNone")}
      </p>
    </>
  );
}

function Reading({ t, task }: { t: TaskRecord; task: Extract<Task, { kind: "reading" }> }) {
  const { w } = useSay();
  const id = useId();
  const { ready, list } = useAfterPaint(instrumentReadings);
  const [open, setOpen] = useState(false);
  const x = t.readings[task.id];
  const now = useBench((s) => !!x && sameWork(x.snap, s));
  const unit = typed(task.m);
  // the highest and lowest point of a wave are no mean values
  const fits = list.filter((q) => task.m.unit === "A" || task.m.q !== "mean" || !/ (max|min|أعلى|أدنى)$/.test(q.name)).flatMap((q) => ((text) => (text && text !== "OL" ? [{ q, text }] : []))(toCell(q, unit)));
  const put = (text: string) => {
    const s = st();
    s.setTask((k) => {
      const { [task.id]: _, ...rest } = k.readings;
      return { readings: text.trim() ? { ...rest, [task.id]: { text: text.slice(0, 40), snap: snapshotOf(s) } } : rest };
    });
    if (text.trim()) s.using(s.labMode === "real" ? "real" : "teach");
  };
  const bad = !!x?.text.trim() && parseNum(x.text) === null;
  return (
    <div className="mt-2">
      <label htmlFor={id} className="mb-1 block text-[.78125rem] font-medium">
        {w("reading")}
      </label>
      <div className="flex items-center gap-2">
        <input id={id} type="text" inputMode="decimal" dir="ltr" autoComplete="off" className="min-h-11 w-28 !text-[.9375rem]" value={x?.text ?? ""} onChange={(e) => put(e.target.value)} aria-invalid={bad} aria-describedby={bad || (x && !now) ? `${id}-n` : undefined} />
        <bdi className="text-[.8125rem]">{unit}</bdi>
        <button className="btn min-h-11" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="gauge" size={16} /> {w("fromInst")}
        </button>
      </div>
      {open && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5" data-instruments>
          {!ready && <span className="text-[.75rem] text-[var(--color-mute)]">{w("settling")}</span>}
          {ready && !fits.length && <span className="text-[.75rem] text-[var(--color-mute)]">{w("noInst")}</span>}
          {fits.map(({ q, text }) => (
            <button key={q.name} className="chip min-h-11 hover:bg-wash2 disabled:opacity-50" disabled={!ready} onClick={() => (put(text), setOpen(false))}>
              <bdi className="text-[var(--color-mute)]">{q.name}</bdi> <bdi dir="ltr">{text}</bdi>
            </button>
          ))}
        </div>
      )}
      <p id={`${id}-n`} role="status" className="mt-1 text-[.78125rem] font-medium text-warn-ink">
        {bad ? w("notNumber") : x && !now ? w("stale") : ""}
      </p>
    </div>
  );
}

function OneTask({ t, task, k }: { t: TaskRecord; task: Task; k: number }) {
  const { lang, w } = useSay();
  const id = useId();
  const board = t.spec.start;
  return (
    <li className={card} data-task-id={task.id}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 text-[.84375rem] font-medium leading-snug">
          {k}. <span dir="auto" className="whitespace-pre-wrap break-words">{task.text}</span>
        </div>
        <span className="shrink-0 rounded-md bg-[var(--color-wash)] px-2 py-0.5 text-[.75rem]">{w("points", { n: task.points })}</span>
      </div>
      <p className="mt-1 text-[.75rem] leading-snug text-[var(--color-mute)]">
        {w(`k_${task.kind}`)}
        {(task.kind === "reading" || task.kind === "value") && <> · {measureText(lang, task.m, board)}</>}
      </p>
      {task.kind === "reading" && <Reading t={t} task={task} />}
      {task.kind === "answer" && (
        <div className="mt-2">
          <label htmlFor={id} className="mb-1 block text-[.78125rem] font-medium">
            {w("answer")}
          </label>
          <textarea id={id} dir="auto" rows={4} maxLength={10_000} className="w-full !text-[.875rem]" value={t.answers[task.id] ?? ""} onChange={(e) => st().setTask((x) => ({ answers: { ...x.answers, [task.id]: e.target.value } }))} />
        </div>
      )}
    </li>
  );
}

/** what is still open, worked out from the bench as it stands */
function useOpen(t: TaskRecord) {
  const bench = useBench();
  const { lang, w } = useSay();
  const missing = t.spec.tasks.flatMap((x, i) => {
    const said = (k: "m_reading" | "m_answer" | "m_stale") => [`${w(k)}: ${i + 1}`];
    if (x.kind === "answer") return t.answers[x.id]?.trim() ? [] : said("m_answer");
    if (x.kind !== "reading") return [];
    const r = t.readings[x.id];
    return !r ? said("m_reading") : sameWork(r.snap, bench) ? [] : said("m_stale");
  });
  if (!bench.power) missing.push(w("m_power"));
  return { missing, wrong: breaches(t.spec, snapshotOf(bench), t.used).map((b) => breachText(lang, b)) };
}

function HandIn({ t }: { t: TaskRecord }) {
  const { lang, w } = useSay();
  const { missing, wrong } = useOpen(t);
  const item = useOutbox((s) => s.items.find((i) => i.assignment === t.id));
  const { sending, hold } = useOutbox();
  const done = useOutbox((s) => s.done[t.id]);
  const [ask, setAsk] = useState(false);
  const shared = useBench((s) => s.stash?.by === "shared");
  const [room, setRoom] = useState(true);
  const late = t.due !== null && Date.now() > Date.parse(t.due);
  const go = () => {
    const s = st();
    s.using(s.labMode === "real" ? "real" : "teach");
    const rec = st().task!;
    setRoom(handIn({ user: rec.user, assignment: rec.id, course: rec.course, n: rec.n, title: rec.spec.title, data: submissionOf({ ...currentSave(st()), id: "handed", name: rec.spec.title, date: Date.now() }, rec) }));
    setAsk(false);
  };
  return (
    <section data-handin={item ? (item.why ? "refused" : "waiting") : done ? "done" : "open"}>
      <h3 className="sec">{w("before")}</h3>
      {!missing.length && !wrong.length && (
        <p className="flex items-start gap-1.5 text-[.8125rem] leading-relaxed text-ok-ink">
          <Icon name="check" size={16} className="mt-0.5 shrink-0" /> {w("allThere")}
        </p>
      )}
      {missing.length > 0 && (
        <ul className="list-disc space-y-0.5 ps-5 text-[.8125rem]" data-missing={missing.length}>
          {missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {wrong.length > 0 && (
        <div className="mt-2 rounded-lg border border-warn/50 bg-warn-wash p-2.5 text-[.78125rem] leading-relaxed" data-breaches={wrong.length}>
          <b>{w("breach")}:</b>
          <ul className="list-disc ps-5">
            {wrong.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <p className="mt-1">{w("breachNote")}</p>
        </div>
      )}
      <div role="status" className="text-[.8125rem] leading-relaxed">
        {item && !item.why && (
          <div className="mt-3 rounded-lg border border-warn/50 bg-warn-wash p-3">
            {sending ? w("sending") : w(hold === "out" ? "waitingOut" : hold === "other" ? "waitingOther" : "waiting")}
            {!room && <p className="mt-1 font-medium text-bad-ink">{w("noRoom")}</p>}
            {!sending && (
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn min-h-11" onClick={() => void flush()}>
                  {w("sendNow")}
                </button>
              </div>
            )}
          </div>
        )}
        {item?.why && (
          <div className="mt-3 rounded-lg bg-[var(--color-bad)]/10 p-3 text-bad-ink">
            {w(({ closed: "why_closed", version: "why_version", big: "why_big", attempts: "why_attempts", denied: "why_denied" } as const)[item.why] ?? "why_other")}
            <div className="mt-2">
              <button className="btn min-h-11" onClick={() => forget(item.id)}>
                {w("forget")}
              </button>
            </div>
          </div>
        )}
        {!item && done && (
          <div className="mt-3 rounded-lg bg-[var(--color-ok)]/10 p-3 text-ok-ink" data-receipt={done.id}>
            <b>{w("sent", { n: done.attempt, t: clock(lang, done.sent_at) })}</b> {done.late && w("sentLate")} {done.left !== null && w("left", { n: Math.max(0, done.left) })}
          </div>
        )}
      </div>
      {!item && !ask && (
        <button className="btn btn-primary mt-3 min-h-12 w-full justify-center !text-[.875rem]" data-hand-in onClick={() => setAsk(true)}>
          {w("handIn")}
        </button>
      )}
      {ask && !item && (
        <div role="alertdialog" aria-label={w("handIn")} className={`${card} mt-3 text-[.8125rem] leading-relaxed`}>
          <p>{w(shared ? "handInShared" : "handInSure")}</p>
          {(missing.length > 0 || late) && (
            <p className="mt-1.5 font-medium text-warn-ink">
              {missing.length > 0 && w("incomplete")} {late && w("passed")}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn btn-primary min-h-11" data-hand-in-now onClick={go}>
              {w("handInNow")}
            </button>
            <button className="btn min-h-11" autoFocus onClick={() => setAsk(false)}>
              {w("cancel")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function TaskPanel() {
  const { lang, w } = useSay();
  const { t: tt } = useT();
  const t = useBench((s) => s.task);
  const shared = useBench((s) => s.stash?.by === "shared");
  const noDesign = useBench((s) => aidOff(s, "design") || boardFixed(s));
  const [put, setPut] = useState(false);
  useEffect(() => void flush(), []);
  const close = () => st().setPanel("none");
  if (!t)
    return (
      <Panel title={tt("task")} onClose={close}>
        <p className="text-[.875rem] font-medium">{w("none")}</p>
        <p className="mt-1 text-[.8125rem] leading-relaxed">{w("noneText")}</p>
        <button className="btn btn-primary mt-3 min-h-11" onClick={() => void toCourse(null)}>
          {w("toCourses")}
        </button>
      </Panel>
    );
  const x = t.spec;
  const late = t.due !== null && Date.now() > Date.parse(t.due);
  const experiment = x.experiment ? EXPERIMENT_BY_ID[x.experiment] : null;
  return (
    <Panel title={tt("task")} onClose={close} scrollKey={t.id}>
      <div data-assignment={t.id}>
        <h3 dir="auto" className="break-words text-[1rem] font-semibold leading-snug">
          {x.title}
        </h3>
        <p className={`mt-1 text-[.78125rem] ${late ? "font-medium text-warn-ink" : "text-[var(--color-mute)]"}`}>
          {t.due ? `${w("due")}: ${clock(lang, t.due)} (${w("baghdad")})` : w("noDue")} · {w("points", { n: total(x) })}
          {late && <span className="block">{w("passed")}</span>}
        </p>
        <div className="mt-2">
          {x.about && (
            <Fold title={w("about")} open>
              <Prose s={x.about} />
            </Fold>
          )}
          {x.goals.length > 0 && (
            <Fold title={w("goals")}>
              <ul className="list-disc space-y-1 ps-5">
                {x.goals.map((g) => (
                  <li key={g} dir="auto">
                    {g}
                  </li>
                ))}
              </ul>
            </Fold>
          )}
          {x.steps && (
            <Fold title={w("steps")} open>
              <Prose s={x.steps} />
            </Fold>
          )}
          <Fold title={w("rules")}>
            <Rules t={t} />
          </Fold>
        </div>
        {(experiment || x.start) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {experiment && (
              <button className="btn min-h-11" onClick={() => (st().experimentId !== experiment.id && st().setExperiment(experiment.id), st().setPanel("experiment"))}>
                <Icon name="flask" size={16} /> {w("openExp")}
              </button>
            )}
            {x.start && (
              <button className="btn min-h-11" onClick={() => st().applySnapshot({ ...x.start!, labMode: x.mode === "any" ? st().labMode : x.mode, damaged: [], fuses: [] })}>
                <Icon name="undo" size={16} /> {w("again")}
              </button>
            )}
          </div>
        )}
        {x.group > 1 && <Group t={t} />}
        <h3 className="sec">{w("tasks")}</h3>
        <ol className="flex flex-col gap-2">
          {x.tasks.map((q, i) => (
            <OneTask key={q.id} t={t} task={q} k={i + 1} />
          ))}
        </ol>
        <HandIn t={t} />
        <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--color-edge)] pt-3">
          <button className="btn min-h-11" data-to-experiments onClick={() => (useUi.setState({ expList: true }), st().setPanel("experiment"))}>
            <Icon name="flask" size={16} /> {tt("experiments")}
          </button>
          <button className="btn min-h-11" data-design aria-disabled={noDesign || undefined} style={noDesign ? { opacity: 0.45 } : undefined} onClick={openDesign}>
            <Icon name="design" size={16} /> {tt("design")}
          </button>
          <button className="btn min-h-11" onClick={() => void toCourse(t.course)}>
            {w("results")}
          </button>
          {!shared && (
            <button className="btn min-h-11" onClick={() => setPut(true)}>
              {w("close")}
            </button>
          )}
        </div>
        {put && (
          <div role="alertdialog" aria-label={w("close")} className={`${card} mt-2 text-[.8125rem] leading-relaxed`}>
            {w("closeSure", { n: x.title })}
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn btn-primary min-h-11" onClick={() => (st().closeTask(x.title), setPut(false))}>
                {w("yesClose")}
              </button>
              <button className="btn min-h-11" autoFocus onClick={() => setPut(false)}>
                {w("cancel")}
              </button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
