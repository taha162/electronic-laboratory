"use client";
import dynamic from "next/dynamic";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useBench } from "@/store/bench";
import { EXPERIMENTS, EXPERIMENT_BY_ID } from "@/lab/experiments";
import { getModule } from "@/lab/modules";
import { circuitsOf } from "@/lab/circuits";
import { circuitProgress, done, openItems } from "@/lab/evaluate";
import { buildReport, resultsCsv } from "@/lab/report";
import { goStage } from "@/lab/record";
import { ctxOf } from "@/lab/theory";
import { STAGES, type Stage } from "@/lab/work";
import { saveFile } from "./download";
import { Icon } from "./icons";
import { HuntBusy } from "./HuntBusy";
import { Panel } from "./Panel";
import { useT } from "./i18n";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";
import { useCtx, useWork } from "./lab/hooks";
import { Analyze, Build, Explain, Finish, Goal, Measure, Predict, type Circuit } from "./lab/stages";
import { Strip } from "./lab/Strip";
import { useW, type WKey } from "./lab/words";

const ReportView = dynamic(() => import("./lab/ReportView").then((m) => m.ReportView), { ssr: false });
const st = () => useBench.getState();

/** the report of an experiment as it stands now */
export function reportOf(id: string) {
  const s = st();
  return buildReport(EXPERIMENT_BY_ID[id], { results: s.results[id], modes: s.resultModes[id], sources: s.resultSources[id], work: s.work[id] });
}

export function ExperimentPanel() {
  const id = useBench((s) => s.experimentId);
  const { t } = useT();
  if (useBench((s) => s.stash?.by === "hunt")) return <HuntBusy title={t("experiments")} />;
  return id && EXPERIMENT_BY_ID[id] ? <Workspace key={id} id={id} /> : <Experiments />;
}

function Experiments() {
  const { t, lang } = useT();
  const { w } = useW();
  const results = useBench((s) => s.results);
  const work = useBench((s) => s.work);
  return (
    <Panel title={t("experiments")} onClose={() => st().setPanel("none")}>
      <div className="flex flex-col gap-2">
        {EXPERIMENTS.map((e) => {
          const x = ctxOf(results[e.id], undefined, work[e.id]);
          const cs = circuitsOf(e),
            ps = cs.map((c) => circuitProgress(e, c.id, x));
          const n = ps.filter(done).length,
            any = ps.some((p) => p.have > 0 || p.wave);
          return (
            <button
              key={e.id}
              className="group flex items-start gap-3 rounded-xl border border-[var(--color-edge)] bg-card p-3 text-start transition-colors hover:border-[var(--color-accent)]/40 hover:bg-[var(--color-wash)] focus-visible:outline-2 focus-visible:outline-accent-ink"
              onClick={() => {
                st().setExperiment(e.id);
                if (st().moduleId !== e.module) st().setModule(e.module);
              }}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-inv font-mono text-sm font-semibold text-on-inv">{e.no}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{e.title[lang]}</span>
                <span className="mt-0.5 block text-[11px] text-[var(--color-mute)]">
                  {getModule(e.module).code} · {e.objective[lang]}
                </span>
                {(any || work[e.id]?.finishedAt) && (
                  <span className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-accent-ink" data-exp-progress={e.id}>
                    <span aria-hidden className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--color-wash)]">
                      <span className="block h-full bg-[var(--color-accent)]" style={{ width: `${(100 * n) / cs.length}%` }} />
                    </span>
                    {work[e.id]?.finishedAt ? w(openItems(e, x).length ? "finishedOpen" : "finished") : <bdi>{`${n}/${cs.length} ${t("circuits")}`}</bdi>}
                  </span>
                )}
              </span>
            </button>
          );
        })}
        <button className="mt-1 flex items-start gap-3 rounded-xl border border-[var(--color-edge)] bg-[var(--color-wash)] p-3 text-start transition-colors hover:border-[var(--color-accent)]/40 focus-visible:outline-2 focus-visible:outline-accent-ink" data-open-hunt onClick={() => st().setPanel("hunt")}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-inv text-on-inv">
            <Icon name="target" size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{t("hunt")}</span>
            <span className="mt-0.5 block text-[11px] text-[var(--color-mute)]">{t("huntSub")}</span>
          </span>
        </button>
      </div>
    </Panel>
  );
}

// for the tests: which steps belong together
if (typeof window !== "undefined") Object.assign(((window as unknown as { __lab?: object }).__lab ??= {}), { circuitsOf });

function openCircuit(id: string, c: Circuit, to?: Stage) {
  st().setWork(id, () => ({ circuit: c.id, ...(to ? { stage: to } : {}) }));
  if (!c.idx.includes(st().step) && c.idx.length) st().setStep(c.idx[0]);
}
/** both hold the theoretical values beside the student's */
const theoryToo = () => st().may({ k: "theory" }) && (st().using("theory"), true);
const dataCsv = (id: string) => theoryToo() && saveFile(new Blob([resultsCsv(reportOf(id), st().lang === "ar")], { type: "text/csv;charset=utf-8" }), `experiment-${EXPERIMENT_BY_ID[id].no}-data.csv`);

/** the page of one stage */
const Page = memo(function Page({ id, stage, circuit, cur, report }: { id: string; stage: Stage; circuit: Circuit; cur: number; report: () => void }) {
  const exp = EXPERIMENT_BY_ID[id];
  const circuits = useMemo(() => circuitsOf(exp), [exp]);
  const next = circuits[circuits.findIndex((c) => c.id === circuit.id) + 1];
  const go = (to: Stage, c?: string) => {
    const found = c && circuits.find((q) => q.id === c);
    if (found) openCircuit(id, found, to);
    else goStage(id, to);
  };
  switch (stage) {
    case "goal":
      return <Goal exp={exp} circuits={circuits} open={(c) => openCircuit(id, c, "build")} />;
    case "predict":
      return <Predict key={circuit.id} exp={exp} circuit={circuit} />;
    case "build":
      return <Build key={circuit.id} exp={exp} circuit={circuit} cur={cur} next={next && (() => openCircuit(id, next))} />;
    case "measure":
      return <Measure key={circuit.id} exp={exp} circuit={circuit} cur={cur} />;
    case "analyze":
      return <Analyze key={circuit.id} exp={exp} circuit={circuit} />;
    case "explain":
      return <Explain exp={exp} />;
    default:
      return <Finish exp={exp} open={report} go={go} csv={() => dataCsv(id)} />;
  }
});

function Workspace({ id }: { id: string }) {
  const { t, lang } = useT();
  const { w, ar } = useW();
  const { phone, landscape } = usePhone();
  const exp = EXPERIMENT_BY_ID[id];
  const circuits = useMemo(() => circuitsOf(exp), [exp]);
  const step = useBench((s) => s.step);
  const work = useWork(id);
  // the ticks may follow a moment after the value that is being typed
  const x = useDeferredValue(useCtx(id));
  const sheet = useUi((s) => s.sheet);
  const low = sheet === "half";
  const guide = useUi((s) => s.guide);
  const [report, setReport] = useState(false);
  const stage = work.stage;
  const at = Math.max(0, circuits.findIndex((c) => c.id === work.circuit));
  const circuit = circuits[at];
  const own = stage !== "goal" && stage !== "explain" && stage !== "report";
  const cur = circuit.idx.includes(step) ? step : circuit.idx[0];

  // keep the bench's step inside the open circuit (the wiring guide follows it)
  useEffect(() => {
    if (own && circuit.idx.length && !circuit.idx.includes(step)) st().setStep(circuit.idx[0]);
  }, [own, circuit, step]);

  const choose = (c: Circuit, to?: Stage) => openCircuit(id, c, to);
  const showReport = useCallback(() => void (theoryToo() && setReport(true)), []);
  // the pressed stage is marked at once; its page follows, however much there is to calculate
  const page = useDeferredValue(stage);
  // on a phone the bench must stay in view: while wiring the page is one strip, while measuring the lower half
  useEffect(() => useUi.setState({ sheet: stage === "build" ? "strip" : stage === "measure" ? "half" : "full" }), [stage]);
  /** a stage is ticked when nothing of it is left */
  const left = useMemo(() => openItems(exp, x), [exp, x]);
  const complete: Partial<Record<Stage, boolean>> = {
    measure: !left.some((o) => o.stage === "measure"),
    explain: !left.some((o) => o.stage === "explain"),
    report: !!work.finishedAt && !left.length,
  };
  const bar = (
    <nav aria-label={w("stages")} className="flex shrink-0 border-b border-[var(--color-edge)] px-1">
      {STAGES.map((s) => (
        <button key={s} className="stage" data-stage={s} aria-current={s === stage ? "step" : undefined} aria-label={complete[s] ? `${w(`s_${s}` as WKey)}, ${w("stageDone")}` : undefined} onClick={() => goStage(id, s)}>
          {complete[s] && <Icon name="check" size={12} className="absolute top-0.5" style={{ color: "var(--color-ok)" }} />}
          {w(`s_${s}` as WKey)}
        </button>
      ))}
    </nav>
  );
  const upright = phone && !landscape;
  // with the guide's card open its remark takes the place of the strip
  if (phone && sheet === "strip" && stage === "build" && !report) return guide ? null : <Strip id={id} step={cur} toTable={() => goStage(id, "measure")} />;
  /** one size up or down; on its side a phone has room for the strip or the whole page only */
  const sizes = stage === "build" ? (["strip", "half", "full"] as const) : (["half", "full"] as const);
  const size = (to: (typeof sizes)[number], icon: "up" | "down") => (
    <button key={to} className="btn btn-ghost icon-btn !rounded-full" data-size={to} aria-label={w(icon === "up" ? "expand" : "shrink")} onClick={() => useUi.setState({ sheet: to })}>
      <Icon name={icon} />
    </button>
  );
  const nth = sizes.indexOf(sheet as "half");
  return (
    <>
      <Panel
        title={`${ar ? "التجربة" : "Experiment"} ${exp.no} · ${exp.title[lang]}`}
        onClose={() => st().setPanel("none")}
        scrollKey={`${id}/${page}/${own ? circuit.id : ""}`}
        bar={bar}
        low={upright && low}
        slim={stage === "build" || stage === "measure"}
        actions={
          upright ? (
            <>
              {sizes[nth - 1] && size(sizes[nth - 1], "down")}
              {sizes[nth + 1] && size(sizes[nth + 1], "up")}
            </>
          ) : (
            phone && stage === "build" && size("strip", "down")
          )
        }
      >
        {stage === "goal" && (
          <button className="btn mb-3 !text-[12px]" onClick={() => st().setExperiment(null)}>
            <Icon name={ar ? "next" : "prev"} size={16} /> {w("back")}
          </button>
        )}
        {own && (
          <div className="mb-3 flex items-center gap-1.5">
            <button className="btn icon-btn" aria-label={w("prevCircuit")} disabled={at === 0} onClick={() => choose(circuits[at - 1])}>
              <Icon name={ar ? "next" : "prev"} size={16} />
            </button>
            <select className="min-w-0 flex-1 !text-[13px] font-medium" aria-label={w("circuit")} value={circuit.id} data-circuit onChange={(e) => choose(circuits.find((c) => c.id === e.target.value)!)}>
              {circuits.map((c, i) => (
                <option key={c.id} value={c.id}>
                  {`${i + 1}/${circuits.length} · ${c.title[lang]}${done(circuitProgress(exp, c.id, x)) ? " ✓" : ""}`}
                </option>
              ))}
            </select>
            <button className="btn icon-btn" aria-label={w("nextCircuit")} disabled={at === circuits.length - 1} onClick={() => choose(circuits[at + 1])}>
              <Icon name={ar ? "prev" : "next"} size={16} />
            </button>
          </div>
        )}
        <div data-page={page}>
          <Page id={id} stage={page} circuit={circuit} cur={cur} report={showReport} />
        </div>
      </Panel>
      {report && <ReportView id={id} close={() => setReport(false)} csv={() => dataCsv(id)} />}
    </>
  );
}
