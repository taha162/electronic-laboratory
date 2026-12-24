"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useBench } from "@/store/bench";
import { aidOff } from "@/assign/rules";
import { type ExperimentDef } from "@/lab/experiments";
import { difference } from "@/lab/experimentActions";
import { chartsOf, hasData, measuredOnly, theoryBeside } from "@/lab/charts";
import { grouped, GROUPS, type circuitsOf } from "@/lab/circuits";
import { circuitProgress, colName, compareCircuit, derivedOf, done, guesses, openItems, questionsOf, rowName, started, type Derived, type Row } from "@/lab/evaluate";
import { closePrediction, goStage, predict, seen } from "@/lab/record";
import { show } from "@/lab/results";
import { pid, predictionsOf, STUDY } from "@/lab/study";
import { ctxOf, plainEq, REASONS, unitOf } from "@/lab/theory";
import type { Stage, Work } from "@/lab/work";
import { Icon } from "../icons";
import { Schematic } from "../Schematic";
import { useT } from "../i18n";
import { Chart } from "./Chart";
import { Eq, Law, Rich, Used } from "./Eq";
import { refText, useCtx, useWork, withU } from "./hooks";
import { useW, type WKey } from "./words";

export type Circuit = ReturnType<typeof circuitsOf>[number];
const st = () => useBench.getState();
/** the assignment on the bench keeps the theoretical values back */
export const useNoTheory = () => useBench((s) => aidOff(s, "theory"));
const seesTheory = (e: React.SyntheticEvent<HTMLDetailsElement>) => e.currentTarget.open && st().using("theory");
const NO_CTX = ctxOf(undefined);

/** "1 step", "2 steps" … with the Arabic dual and plural forms */
function stepCount(n: number, ar: boolean) {
  if (!ar) return n === 1 ? "1 step" : `${n} steps`;
  if (n === 1) return "خطوة واحدة";
  if (n === 2) return "خطوتان";
  return n <= 10 ? `${n} خطوات` : `${n} خطوة`;
}
export const Fold = ({ title, children, open, onToggle }: { title: string; children: React.ReactNode; open?: boolean; onToggle?: React.ReactEventHandler<HTMLDetailsElement> }) => (
  <details className="fold border-b border-[var(--color-edge)] text-[.8125rem]" open={open} onToggle={onToggle}>
    <summary>{title}</summary>
    <div className="pb-3 leading-relaxed">{children}</div>
  </details>
);
const Points = ({ list }: { list: string[] }) => (
  <ul className="list-disc space-y-1 ps-5">
    {list.map((x) => (
      <li key={x}>
        <Rich s={x} />
      </li>
    ))}
  </ul>
);

/* ---------- goal ---------- */
function Goal({ exp, circuits, open }: { exp: ExperimentDef; circuits: Circuit[]; open: (c: Circuit) => void }) {
  const { lang, ar, w } = useW();
  const { t } = useT();
  const x = useCtx(exp.id);
  const s = STUDY[exp.id];
  const noTheory = useNoTheory();
  return (
    <div>
      <p className="mb-1 text-[.8125rem] leading-relaxed text-[var(--color-mute)]"><Rich s={s.purpose[lang]} /></p>
      {noTheory && <p className="border-b border-[var(--color-edge)] py-2.5 text-[.78125rem]" data-no-theory>{w("noTheory")}</p>}
      {!noTheory && <Fold title={w("theory")} onToggle={seesTheory}>
        {s.theory.map((p) => (
          <p key={p.en} className="mb-2">
            <Rich s={p[lang]} />
          </p>
        ))}
        <dl className="mt-1 space-y-2">
          {s.eqs.map((e) => (
            <div key={e.f} className="rounded-lg bg-[var(--color-wash)] px-2.5 py-2">
              <dt>
                <Eq s={e.f} />
              </dt>
              <dd className="mt-0.5 text-[.71875rem] text-[var(--color-mute)]"><Rich s={e.means[lang]} /></dd>
            </div>
          ))}
        </dl>
      </Fold>}
      <Fold title={w("observe")}>
        <Points list={s.observe.map((o) => o[lang])} />
      </Fold>
      <Fold title={w("safety")}>
        <Points list={s.safety.map((o) => o[lang])} />
      </Fold>
      <h3 className="sec">
        {t("circuits")} ({circuits.length})
      </h3>
      <p className="mb-2 text-[.71875rem] text-[var(--color-mute)]">{t("circuitsHint")}</p>
      {grouped(circuits).map((g) => (
        <section key={g.group ?? ""} data-group={g.group ?? undefined}>
          {g.group && <h4 className="mt-3 mb-1.5 text-[.78125rem] font-semibold">{GROUPS[g.group][lang]}</h4>}
          <div className="grid grid-cols-2 gap-2">
            {g.list.map((c) => {
              const p = circuitProgress(exp, c.id, x);
              const ok = done(p);
              return (
                <button
                  key={c.id}
                  data-card={c.id}
                  data-steps={c.idx.join(" ")}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[var(--color-edge)] bg-card text-start transition-colors hover:border-[var(--color-accent)]/50 focus-visible:outline-2 focus-visible:outline-accent-ink"
                  onClick={() => open(c)}
                >
                  <span className="flex h-28 w-full items-center justify-center border-b border-[var(--color-edge)] bg-card p-1.5">
                    <Schematic fig={c.draw} className="h-full w-full" title={c.title[lang]} />
                  </span>
                  <span className="flex flex-1 flex-col p-2">
                    <span className="text-[.78125rem] font-medium leading-snug">{c.title[lang]}</span>
                    {c.note && <span className="mt-0.5 text-[.6875rem] leading-snug text-[var(--color-mute)]">{c.note[lang]}</span>}
                    <span className="mt-auto flex flex-wrap items-center gap-x-1.5 pt-1.5 text-[.6875rem] font-medium text-accent-ink">
                      {stepCount(c.idx.length, ar)}
                      <span className={`flex items-center gap-0.5 ${ok ? "text-ok-ink" : "text-[var(--color-mute)]"}`} data-progress={ok ? "done" : p.have || p.wave ? "part" : "none"}>
                        {ok && <Icon name="check" size={13} />}
                        {p.waveOnly ? w(p.wave ? "waveYes" : "waveNo") : p.have ? <bdi>{`${p.have}/${p.need} ${w("valuesOf")}`}</bdi> : w("notStarted")}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/* ---------- predict ---------- */
function Predict({ exp, circuit }: { exp: ExperimentDef; circuit: Circuit }) {
  const { lang, w } = useW();
  const work = useWork(exp.id);
  const list = predictionsOf(exp, circuit.id);
  const closed = work.closed[circuit.id];
  const any = list.some((p) => work.predictions[pid(circuit.id, p.id)]);
  const late = !closed && seen(exp.id, circuit.id);
  const finish = () => (closePrediction(exp.id, circuit.id), goStage(exp.id, "do"));
  return (
    <div>
      <div className="mb-3 rounded-xl border border-[var(--color-edge)] bg-card p-2">
        <Schematic fig={circuit.draw} className="mx-auto max-h-52 w-full" title={circuit.title[lang]} />
      </div>
      {!list.length && <p className="text-[.8125rem]">{w("noPredict")}</p>}
      {list.length > 0 && !closed && <p className="mb-2 text-[.75rem] leading-relaxed text-[var(--color-mute)]">{w(late ? "predictLate" : "predictIntro")}</p>}
      {closed && (
        <p className="mb-2 rounded-lg bg-[var(--color-ok)]/10 p-2 text-[.75rem] text-ok-ink" data-closed={closed}>
          {w(closed)}
        </p>
      )}
      <ol className="space-y-3">
        {list.map((p) => {
          const key = pid(circuit.id, p.id);
          const v = work.predictions[key]?.v ?? "";
          return (
            <li key={p.id}>
              {p.options ? (
                <fieldset>
                  <legend className="mb-1 text-[.8125rem] font-medium"><Rich s={p.q[lang]} /></legend>
                  <div className="grid gap-1">
                    {p.options.map((o, i) => (
                      <label key={o.en} className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-[.8125rem] ${v === String(i) ? "border-[var(--color-accent)] bg-[var(--color-accent)]/5" : "border-[var(--color-edge)]"}`}>
                        <input type="radio" name={key} checked={v === String(i)} disabled={!!closed} onChange={() => predict(exp.id, circuit.id, p.id, String(i))} />
                        <bdi><Rich s={o[lang]} /></bdi>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : (
                <label className="block text-[.8125rem]">
                  <span className="mb-1 block font-medium"><Rich s={p.q[lang]} /></span>
                  <input type="text" dir="ltr" autoComplete="off" className="w-36" data-predict={p.id} value={v} disabled={!!closed} onChange={(e) => predict(exp.id, circuit.id, p.id, e.target.value)} />
                </label>
              )}
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        {closed || !list.length ? (
          <button className="btn btn-primary" onClick={() => goStage(exp.id, "do")}>
            {w("toBuild")}
          </button>
        ) : (
          <>
            <button className="btn btn-primary" disabled={!any} onClick={finish}>
              {w("keep")}
            </button>
            <button className="btn" data-skip onClick={finish}>
              {w("skip")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- prepare ---------- */
/** what the experiment is for, then the open circuit's question; answered, it stands below the rest */
export function Prepare({ exp, circuits, circuit, open }: { exp: ExperimentDef; circuits: Circuit[]; circuit: Circuit | null; open: (c: Circuit) => void }) {
  const { lang, w } = useW();
  const { t } = useT();
  const work = useWork(exp.id);
  const asks = !!circuit && predictionsOf(exp, circuit.id).length > 0;
  const now = asks && !work.closed[circuit.id];
  const predict = circuit && <Predict key={circuit.id} exp={exp} circuit={circuit} />;
  return (
    <>
      <p className="mb-2 text-[.8125rem] leading-relaxed" data-objective>
        <b>{t("objective")}: </b>
        {exp.objective[lang]}
      </p>
      {now && (
        <section data-predict-now className="mb-5 border-y border-[var(--color-edge)] py-4">
          <h2 className="mb-2 text-sm font-semibold">
            {w("s_predict")}: {circuit.title[lang]}
          </h2>
          {predict}
        </section>
      )}
      <Goal exp={exp} circuits={circuits} open={open} />
      {asks && !now && (
        <div className="mt-3">
          <Fold title={`${w("predictions")}: ${circuit.title[lang]}`}>{predict}</Fold>
        </div>
      )}
    </>
  );
}

/* ---------- analyze ---------- */
const LOOK = {
  within: { icon: "check", cls: "text-ok-ink bg-[var(--color-ok)]/10" },
  differs: { icon: "inspect", cls: "text-warn-ink bg-warn/15" },
  unresolved: { icon: "minus", cls: "text-[var(--color-mute)] bg-[var(--color-wash)]" },
} as const;
export const Verdict = ({ kind }: { kind: keyof typeof LOOK }) => {
  const { w } = useW();
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[.6875rem] font-medium ${LOOK[kind].cls}`} data-verdict={kind}>
      <Icon name={LOOK[kind].icon} size={12} /> {w(kind)}
    </span>
  );
};
export const diffText = (v: { diff: number | null; pct: number | null }, unit: string) =>
  v.diff === null ? "" : `${v.diff > 0 ? "+" : ""}${withU(show(v.diff, 2), unit)}${v.pct !== null && Math.abs(v.pct) < 1000 ? ` (${v.pct > 0 ? "+" : ""}${show(v.pct, 2)} %)` : ""}`;

function Facts({ row }: { row: Pick<Row, "ref" | "err"> & { unit: string } }) {
  const { lang, w } = useW();
  const { ref } = row;
  const line = (k: WKey, v: React.ReactNode) => (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-[var(--color-mute)]">{w(k)}:</dt>
      <dd className="min-w-0">{v}</dd>
    </div>
  );
  return (
    <dl className="space-y-1 rounded-lg bg-[var(--color-wash)] p-2.5 text-[.71875rem] leading-relaxed">
      {line("equation", <Law s={ref.eq} />)}
      {ref.used && line("usedValues", <Used s={ref.used} />)}
      {ref.ideal !== undefined && line("ideal", <bdi dir="ltr">{withU(show(ref.ideal), ref.unit)}</bdi>)}
      {ref.v !== undefined && Number.isFinite(ref.tol) && line("tolerance", <bdi dir="ltr">±{withU(show(ref.tol, 2), ref.unit)}</bdi>)}
      {row.err > 0 && line("instErr", Number.isFinite(row.err) ? <bdi dir="ltr">±{withU(show(row.err, 2), row.unit)}</bdi> : w("noLimit"))}
      {line("basis", w(`b_${ref.basis}` as WKey))}
      {ref.why.length > 0 && (
        <div>
          <dt className="text-[var(--color-mute)]">{w("why")}:</dt>
          <dd>
            <Points list={ref.why.map((k) => REASONS[k][lang])} />
          </dd>
        </div>
      )}
    </dl>
  );
}
function Line({ name, value, unit, ref_, verdict, err }: { name: string; value: string; unit: string; ref_: Row["ref"]; verdict: Row["verdict"]; err: number }) {
  const { w } = useW();
  return (
    <details className="border-b border-[var(--color-edge)]" data-compare>
      <summary className="cursor-pointer py-2">
        <span className="flex items-start justify-between gap-2 text-[.78125rem] font-medium">
          <bdi className="min-w-0">{name}</bdi>
          {verdict && <Verdict kind={verdict.kind} />}
        </span>
        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[.71875rem]">
          <span>
            <span className="text-[var(--color-mute)]">{w("measured")}</span> <bdi dir="ltr" className="font-mono">{withU(value, unit)}</bdi>
          </span>
          <span>
            <span className="text-[var(--color-mute)]">{w("theoryIs")}</span> <bdi dir="ltr" className="font-mono">{refText(ref_)}</bdi>
          </span>
          {verdict?.diff != null && (
            <span>
              <span className="text-[var(--color-mute)]">{w("difference")}</span> <bdi dir="ltr" className="font-mono">{diffText(verdict, unit)}</bdi>
            </span>
          )}
        </span>
        {verdict?.kind === "unresolved" && ref_.why[0] === "range" && (
          <span className="mt-1 block text-[.71875rem] text-warn-ink" data-use-range>
            {w("useFine")}
          </span>
        )}
      </summary>
      <div className="pb-2.5">
        <Facts row={{ ref: ref_, err, unit }} />
      </div>
    </details>
  );
}
function Calculation({ d, theory }: { d: Derived; theory: boolean }) {
  const { lang, w } = useW();
  if (d.value === null)
    return (
      <div className="border-b border-[var(--color-edge)] py-2 text-[.75rem] text-[var(--color-mute)]">
        {plainEq(d.title[lang])}: {w("needsMore")}
      </div>
    );
  const value = show(d.value);
  if (theory && d.ref) return <Line name={plainEq(d.title[lang])} value={value} unit={d.unit} ref_={d.ref} verdict={d.verdict} err={d.err} />;
  return (
    <div className="border-b border-[var(--color-edge)] py-2 text-[.75rem]">
      <div className="font-medium">{plainEq(d.title[lang])}</div>
      <div className="mt-0.5 flex flex-wrap gap-x-3">
        <bdi dir="ltr" className="font-mono">
          {withU(value, d.unit)}
        </bdi>
        <Law s={d.eq} className="text-[var(--color-mute)]" />
        {d.used && <Used s={d.used} className="text-[var(--color-mute)]" />}
      </div>
    </div>
  );
}
const FEW = 6;
export function Analyze({ exp, circuit, next }: { exp: ExperimentDef; circuit: Circuit; next?: () => void }) {
  const { lang, ar, w } = useW();
  const work = useWork(exp.id);
  const x = useDeferredValue(useCtx(exp.id));
  const [all, setAll] = useState(false);
  const p = circuitProgress(exp, circuit.id, x);
  const has = p.have > 0 || p.wave;
  const can = predictionsOf(exp, circuit.id).length > 0;
  const noTheory = useNoTheory();
  const theory = !noTheory && (!!work.closed[circuit.id] || !can);
  useEffect(() => {
    if (theory) st().using("theory");
  }, [theory]);
  const rows = useMemo(() => compareCircuit(exp, circuit.id, x), [exp, circuit.id, x]);
  const derived = useMemo(() => (has ? derivedOf(exp, x, circuit.id) : []), [exp, circuit.id, x, has]);
  const charts = useMemo(() => chartsOf(exp, x, circuit.id).filter(hasData).map((c) => (theory ? theoryBeside(c) : measuredOnly(c))), [exp, circuit.id, x, theory]);
  const said = guesses(exp, circuit.id, work, NO_CTX);
  const good = rows.filter((r) => r.verdict?.kind === "within").length;
  // what needs thought first
  const order = useMemo(() => [...rows].sort((a, b) => Number(b.verdict?.kind === "differs") - Number(a.verdict?.kind === "differs")), [rows]);
  const list = all ? rows : order.slice(0, FEW);
  return (
    <div>
      {noTheory && (
        <p className="rounded-xl bg-[var(--color-wash)] p-3 text-[.78125rem] leading-relaxed" data-no-theory>
          {w("noTheory")}
        </p>
      )}
      {!theory && !noTheory && (
        <div className="rounded-xl bg-[var(--color-wash)] p-3 text-[.78125rem] leading-relaxed" data-hidden-theory>
          {w("hidden")}
          <div className="mt-2 flex flex-wrap gap-2">
            {!has && (
              <button className="btn btn-primary" onClick={() => goStage(exp.id, "prepare")}>
                {w("toPredict")}
              </button>
            )}
            <button className="btn !bg-raised" onClick={() => closePrediction(exp.id, circuit.id)}>
              {w("showTheory")}
            </button>
          </div>
        </div>
      )}
      {theory && said.some((g) => g.given) && (
        <>
          <h3 className="sec">{w("predictions")}</h3>
          <ul className="text-[.78125rem]">
            {said.map((g) => {
              const opts = predictionsOf(exp, circuit.id).find((q) => q.id === g.id)!.options;
              return (
                <li key={g.id} className="border-b border-[var(--color-edge)] py-2" data-guess={g.right === null ? "" : g.right ? "right" : "wrong"}>
                  <div className="font-medium">
                    <Rich s={g.q[lang]} /> {g.late && <span className="text-[.6875rem] font-normal text-[var(--color-mute)]">({w("late")})</span>}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-[.71875rem]">
                    <span>
                      <span className="text-[var(--color-mute)]">{w("given")}</span> <bdi>{!g.given ? w("notGiven") : opts ? opts[Number(g.given)][lang] : withU(g.given, g.unit)}</bdi>
                    </span>
                    <span>
                      <span className="text-[var(--color-mute)]">{w("theoryIs")}</span> <bdi>{opts ? g.answer[lang] : withU(g.answer[lang], g.unit)}</bdi>
                    </span>
                    {g.right !== null && <span className={g.right ? "text-ok-ink" : "text-warn-ink"}>{w(g.right ? "matches" : "misses")}</span>}
                  </div>
                  {g.because && <div className="mt-0.5 text-[.71875rem] text-[var(--color-mute)]"><bdi><Rich s={g.because[lang]} /></bdi></div>}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {!has && <p className="mt-3 text-[.78125rem] text-[var(--color-mute)]">{w("nothingYet")}</p>}
      {theory && rows.length > 0 && (
        <>
          <h3 className="sec">{w("comparison")}</h3>
          <p className="mb-1 text-[.71875rem] text-[var(--color-mute)]" data-summary>
            {w("summary", { a: good, b: rows.length })}
          </p>
          {list.map((r) => (
            <Line key={`${r.table.id}${r.r},${r.c}`} name={`${colName(r.table, r.c, ar)} · ${rowName(r.table, r.r, ar)}`} value={r.raw.trim().replace("-", "−")} unit={/^\s*o/i.test(r.raw) ? "" : unitOf(r.table.id, r.c)} ref_={r.ref} verdict={r.verdict} err={r.err} />
          ))}
          {rows.length > FEW && (
            <button className="btn mt-2" onClick={() => setAll(!all)}>
              {w(all ? "showFew" : "showAll")} ({rows.length})
            </button>
          )}
        </>
      )}
      {derived.length > 0 && (
        <>
          <h3 className="sec">{w("calculations")}</h3>
          {derived.map((d) => (
            <Calculation key={d.id} d={d} theory={theory} />
          ))}
        </>
      )}
      {has && (
        <>
          <h3 className="sec">{w("charts")}</h3>
          {!charts.length && <p className="text-[.78125rem] text-[var(--color-mute)]">{w("noCharts")}</p>}
          <div className="space-y-5">
            {charts.map((c) => (
              <Chart key={c.id} c={c} />
            ))}
          </div>
        </>
      )}
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        <button className="btn" onClick={() => goStage(exp.id, "do")}>
          {w("s_do")}
        </button>
        {next && (
          <button className="btn" onClick={next}>
            {w("nextCircuit")}
          </button>
        )}
      </div>
      <Explain exp={exp} />
    </div>
  );
}

/* ---------- explain ---------- */
function Writing({ label, hint, value, set, id }: { label: React.ReactNode; hint: string; value: string; set: (v: string) => void; id: string }) {
  return (
    <label className="block text-[.8125rem]">
      <span className="mb-1 block font-medium leading-relaxed">{label}</span>
      <textarea data-write={id} dir="auto" placeholder={hint} value={value} onChange={(e) => set(e.target.value)} />
    </label>
  );
}
function Explain({ exp }: { exp: ExperimentDef }) {
  const { lang, w } = useW();
  const work = useWork(exp.id);
  const qs = questionsOf(exp);
  const set = (p: (k: Work) => Partial<Work>) => st().setWork(exp.id, p);
  const group = (sheet: boolean) =>
    qs.some((q) => q.sheet === sheet) && (
      <>
        <h3 className="sec">{w(sheet ? "sheetQs" : "guidedQs")}</h3>
        {!sheet && <p className="mb-2 text-[.71875rem] text-[var(--color-mute)]">{w("guidedNote")}</p>}
        <ol className="space-y-3">
          {qs
            .filter((q) => q.sheet === sheet)
            .map((q, i) => (
              <li key={q.key}>
                <Writing id={q.key} label={<Rich s={`${i + 1}. ${q.q[lang]}`} />} hint={w("answer")} value={work.answers[q.key] ?? ""} set={(v) => set((k) => ({ answers: { ...k.answers, [q.key]: v } }))} />
              </li>
            ))}
        </ol>
      </>
    );
  return (
    <section data-explain className="mt-6 border-t border-[var(--color-edge)] pt-3">
      <h2 className="text-sm font-semibold">{w("s_explain")}</h2>
      <p className="mt-1 text-[.75rem] text-[var(--color-mute)]">{w("explainIntro")}</p>
      {group(true)}
      {group(false)}
      <div className="mt-5 space-y-3">
        <Writing id="discussion" label={w("discussion")} hint={w("discussionHint")} value={work.discussion} set={(discussion) => set(() => ({ discussion }))} />
        <Writing id="conclusion" label={w("conclusion")} hint={w("conclusionHint")} value={work.conclusion} set={(conclusion) => set(() => ({ conclusion }))} />
      </div>
      <div className="mt-4 flex justify-end">
        <button className="btn btn-primary" onClick={() => goStage(exp.id, "report")}>
          {w("s_report")}
        </button>
      </div>
    </section>
  );
}

/* ---------- report ---------- */
export function Finish({ exp, open, go, csv }: { exp: ExperimentDef; open: () => void; go: (stage: Stage, circuit?: string) => void; csv: () => void }) {
  const { lang, w } = useW();
  const x = useCtx(exp.id);
  const work = useWork(exp.id);
  const student = useBench((s) => s.student);
  const [ask, setAsk] = useState(false);
  const left = useMemo(() => openItems(exp, x), [exp, x]);
  const any = started(exp, x);
  const field = (k: "name" | "group" | "partners" | "date") => (
    <label className="block text-[.78125rem]">
      <span className="mb-0.5 block">{w(k)}</span>
      <input type="text" dir="auto" className="w-full" data-student={k} value={student[k]} autoComplete="off" onChange={(e) => st().setStudent({ [k]: e.target.value })} />
    </label>
  );
  return (
    <div>
      {work.finishedAt && (
        <p className={`mb-3 flex items-center gap-1.5 rounded-lg p-2.5 text-[.8125rem] font-medium ${left.length ? "bg-warn/15 text-warn-ink" : "bg-[var(--color-ok)]/10 text-ok-ink"}`} data-finished={left.length ? "open" : "full"}>
          <Icon name={left.length ? "inspect" : "check"} size={16} />
          {w(left.length ? "finishedOpen" : "finished")} · <bdi>{new Date(work.finishedAt).toLocaleDateString(lang === "ar" ? "ar-IQ-u-nu-latn" : "en-GB")}</bdi>
        </p>
      )}
      <h3 className="sec !mt-0">{w("openWork")}</h3>
      {left.length ? (
        <ul className="text-[.78125rem]" data-open-items={left.length}>
          {left.map((o) => (
            <li key={o.text.en}>
              <button className="flex min-h-[44px] w-full items-center justify-between gap-2 border-b border-[var(--color-edge)] py-1.5 text-start hover:bg-[var(--color-wash)] focus-visible:outline-2 focus-visible:outline-accent-ink" onClick={() => go(o.stage, o.circuit)}>
                <span>{o.text[lang]}</span>
                <Icon name={lang === "ar" ? "prev" : "next"} size={15} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[.8125rem] text-ok-ink">{w("allDone")}</p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={open} data-open-report>
          {w("openReport")}
        </button>
        <button className="btn" onClick={csv} disabled={!any}>
          <Icon name="download" size={16} /> {w("dataCsv")}
        </button>
        {work.finishedAt ? (
          <button className="btn" onClick={() => st().setWork(exp.id, () => ({ finishedAt: null }))}>
            {w("reopen")}
          </button>
        ) : (
          <button className="btn" disabled={!any} data-finish onClick={() => st().setWork(exp.id, () => ({ finishedAt: Date.now() }))}>
            <Icon name="check" size={16} /> {w(left.length ? "finishOpen" : "finish")}
          </button>
        )}
      </div>
      {!any && <p className="mt-1.5 text-[.71875rem] text-[var(--color-mute)]">{w("finishNone")}</p>}
      <h3 className="sec">{w("student")}</h3>
      <p className="mb-2 text-[.71875rem] text-[var(--color-mute)]">{w("studentNote")}</p>
      <div className="grid grid-cols-2 gap-2">
        {field("name")}
        {field("group")}
        {field("partners")}
        {field("date")}
      </div>
      <div className="mt-6 border-t border-[var(--color-edge)] pt-3">
        {!ask ? (
          <button className="btn" onClick={() => setAsk(true)} disabled={!any && !work.finishedAt && left.length === openItems(exp, NO_CTX).length}>
            {w("restart")}
          </button>
        ) : (
          <div role="alertdialog" aria-label={w("restart")} className="text-[.78125rem] leading-relaxed">
            {w("restartAsk")}
            <div className="mt-2 flex gap-2">
              <button
                className="btn !bg-danger !text-white"
                onClick={() => {
                  st().clearWork(exp.id, `${exp.title[lang]} · ${w("copyBefore")}`);
                  setAsk(false);
                }}
              >
                {w("yesClear")}
              </button>
              <button className="btn" onClick={() => setAsk(false)}>
                {w("cancel")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
