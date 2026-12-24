"use client";
/** The instructor's pages of one course. Fetched only when an instructor opens them. */
import { useEffect, useState } from "react";
import { EXPERIMENTS } from "@/lab/experiments";
import { Go, Loading } from "../cloud/parts";
import { useCloud } from "../cloud/store";
import { Icon } from "../icons";
import { clock, say } from "../task/say";
import { Builder } from "./Builder";
import { OverviewPage } from "./Overview";
import { card, Pick, Radios, Tag, useS } from "./parts";
import { Hand, Sent } from "./Review";
import { begin, copyOf, goto, loadBoard, openDraft, useStudio } from "./store";

function New({ course }: { course: string }) {
  const { lang, s } = useS();
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState<"bench" | "step" | "empty">("bench");
  const [exp, setExp] = useState(EXPERIMENTS[0].id);
  const [step, setStep] = useState("0");
  const e = EXPERIMENTS.find((x) => x.id === exp)!;
  if (!open)
    return (
      <button className="btn btn-primary mt-2 min-h-12 w-full justify-center !text-[.875rem]" data-new onClick={() => setOpen(true)}>
        <Icon name="plus" size={16} /> {s("new")}
      </button>
    );
  return (
    <div className={`${card} mt-2`} data-new-form>
      <Radios name="from" label={s("new")} value={by} set={setBy} of={[["bench", s("fromBench")], ["step", s("fromStep")], ["empty", s("fromEmpty")]]} />
      {by === "step" && (
        <>
          <Pick label={s("exp")} value={exp} set={(x: string) => (setExp(x), setStep("0"))} of={EXPERIMENTS.map((x) => [x.id, `${x.no}. ${x.title[lang]}`] as [string, string])} />
          <Pick label={s("step")} value={step} set={setStep} of={e.steps.map((x, i) => [String(i), `${i + 1}. ${x.title[lang]}`] as [string, string])} />
        </>
      )}
      <button className="btn btn-primary mt-3 min-h-11" data-begin onClick={() => begin(course, by === "step" ? { by, exp, step: +step } : { by })}>
        {s("begin")}
      </button>
    </div>
  );
}

function List({ course }: { course: string }) {
  const { lang, s } = useS();
  const w = say(lang);
  const board = useStudio((x) => x.board);
  const sum = useStudio((x) => x.sum);
  const draft = useStudio((x) => x.draft);
  const closed = useCloud((x) => !!x.courses?.find((c) => c.id === course)?.closed_at);
  if (!board || !sum) return <Loading />;
  return (
    <div data-studio={board.assignments.length}>
      {draft && draft.course === course && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warn/50 bg-warn-wash p-2.5 text-[.8125rem]">
          {s("unsaved")}
          <button className="btn min-h-11" onClick={() => goto({ at: "edit" })}>
            {s("backToIt")}
          </button>
        </div>
      )}
      {!closed && !draft && <New course={course} />}
      {!board.assignments.length && <p className="mt-3 text-[.8125rem] leading-relaxed">{s("empty")}</p>}
      <ul className="mt-3 flex flex-col gap-2">
        {board.assignments.map((a) => {
          const c = sum.assignments.find((x) => x.a.id === a.id);
          const n = board.sent.filter((x) => x.assignment === a.id).length;
          return (
            <li key={a.id} className={card} data-assignment-row={a.id} data-status={a.status}>
              <div dir="auto" className="break-words text-[.875rem] font-semibold leading-snug">
                {a.title || s("untitled")}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Tag tone={a.status === "published" ? "ok" : "mute"}>{s(`st_${a.status}`)}</Tag>
                {a.changed && <Tag tone="warn">{s("changed")}</Tag>}
              </div>
              {c && (
                <p className="mt-1.5 text-[.78125rem] leading-relaxed text-[var(--color-mute)]">
                  {a.due_at ? `${w("due")}: ${clock(lang, a.due_at)}` : w("noDue")} · {s("handedOf", { a: c.handed, b: sum.students })}
                  {c.judge > 0 && ` · ${s("toJudge", { n: c.judge })}`}
                  {c.ready > 0 && ` · ${s("toShow", { n: c.ready })}`}
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {c && (
                  <button className="btn btn-primary min-h-11" data-hands onClick={() => goto({ at: "sent", id: a.id })}>
                    {s("hands", { n })}
                  </button>
                )}
                <Go on={`edit:${a.id}`} onClick={() => void openDraft(a.id)}>
                  {s("edit")}
                </Go>
                {!closed && (
                  <Go on={`copy:${a.id}`} onClick={() => void copyOf(a.id, (t) => s("copied", { t }).replace(/[\u2068\u2069]/g, ""))}>
                    {s("copy")}
                  </Go>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Studio() {
  const course = useCloud((x) => x.course)!;
  const view = useCloud((x) => x.view);
  const page = useStudio((x) => x.page);
  const draft = useStudio((x) => x.draft);
  const have = useStudio((x) => x.course === course && !!x.board);
  useEffect(() => void loadBoard(course), [course, view]);
  // the draft of another course waits there
  if (view === "tasks" && page.at === "edit" && draft?.course === course) return <Builder key={draft.id} />;
  if (!have) return <Loading />;
  if (view === "overview") return <OverviewPage />;
  if (page.at === "sent") return <Sent key={page.id} id={page.id} />;
  if (page.at === "hand") return <Hand />;
  return <List course={course} />;
}
