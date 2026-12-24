"use client";
import dynamic from "next/dynamic";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { aidOff, boardFixed } from "@/assign/rules";
import { FREE, useBench } from "@/store/bench";
import { checkStep } from "@/lab/experimentActions";
import { effectiveStep, EXPERIMENTS, EXPERIMENT_BY_ID } from "@/lab/experiments";
import { getModule, MODULES } from "@/lab/modules";
import { circuitsOf, grouped, GROUPS } from "@/lab/circuits";
import { circuitProgress, done, openItems } from "@/lab/evaluate";
import { buildReport, resultsCsv } from "@/lab/report";
import { firstStage, goStage } from "@/lab/record";
import { ctxOf, type Ctx } from "@/lab/theory";
import { STAGES, type Stage } from "@/lab/work";
import { openDesign } from "./design/open";
import { saveFile } from "./download";
import { changeBoard } from "./board";
import { Icon } from "./icons";
import { HuntBusy } from "./HuntBusy";
import { Panel } from "./Panel";
import { useT } from "./i18n";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";
import { useCtx, useWork } from "./lab/hooks";
import { startTour, useTour } from "./tourStore";
import { Do } from "./lab/Do";
import { Analyze, Finish, Prepare, type Circuit } from "./lab/stages";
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
  const list = useUi((s) => s.expList);
  const { t } = useT();
  if (useBench((s) => s.stash?.by === "hunt")) return <HuntBusy title={t("experiments")} />;
  return id && EXPERIMENT_BY_ID[id] && !list ? <Workspace key={id} id={id} /> : <Experiments />;
}

const CARD = "flex items-start gap-3 rounded-xl border border-[var(--color-edge)] p-3 text-start transition-colors hover:border-[var(--color-accent)]/40 focus-visible:outline-2 focus-visible:outline-accent-ink";
/** an experiment with the bench that belongs to it; a new one starts on its own board */
function openExperiment(id: string) {
  const e = EXPERIMENT_BY_ID[id];
  if (st().experimentId !== id) {
    st().setExperiment(id);
    // a borrowed table and an assignment's have one bench for everything
    if (st().owner !== id && st().moduleId !== e.module) st().setModule(e.module);
  }
  // taken up for the first time, it opens at its first circuit
  if (!st().work[id]?.circuit) openCircuit(id, circuitsOf(e)[0]);
  useUi.setState({ expList: false });
}
function Experiments() {
  const { t, lang } = useT();
  const { w } = useW();
  const results = useBench((s) => s.results);
  const work = useBench((s) => s.work);
  const last = useBench((s) => s.experimentId ?? (EXPERIMENT_BY_ID[s.owner] ? s.owner : null));
  const lentOut = useBench((s) => !!s.stash || !!s.task);
  const board = useBench((s) => (s.owner === FREE ? s.moduleId : s.benches[FREE]?.snap.moduleId ?? s.moduleId));
  const noDesign = useBench((s) => aidOff(s, "design") || boardFixed(s));
  const tour = useTour((s) => s.offer);
  const free = (id?: string) => {
    st().openFree();
    if (id) changeBoard(id);
    st().setPanel("none");
  };
  const stopped = last && EXPERIMENT_BY_ID[last];
  const where = stopped && circuitsOf(stopped).find((c) => c.id === work[last]?.circuit);
  return (
    <Panel title={t("experiments")} onClose={() => st().setPanel("none")}>
      <div className="flex flex-col gap-2">
        {stopped && (
          <button className={`${CARD} border-accent/50 bg-accent/10`} data-continue={last} onClick={() => openExperiment(last)}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-inv text-on-inv">
              <Icon name={lang === "ar" ? "prev" : "next"} size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{w("cont")}</span>
              <span className="mt-0.5 block text-[12px]">
                {stopped.no} · {stopped.title[lang]}
                {where && `: ${where.title[lang]}`}
              </span>
            </span>
          </button>
        )}
        {tour && (
          <div className={`${CARD} items-center bg-[var(--color-wash)]`} data-coach="offer">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{w("tour")}</span>
              <span className="mt-0.5 block text-[11.5px] text-[var(--color-mute)]">{w("tourSub")}</span>
            </span>
            <button className="btn" data-tour-start onClick={startTour}>
              {w("tourGo")}
            </button>
          </div>
        )}
        {EXPERIMENTS.map((e) => {
          const x = ctxOf(results[e.id], undefined, work[e.id]);
          const cs = circuitsOf(e),
            ps = cs.map((c) => circuitProgress(e, c.id, x));
          const n = ps.filter(done).length,
            any = ps.some((p) => p.have > 0 || p.wave);
          return (
            <button key={e.id} className={`${CARD} bg-card hover:bg-[var(--color-wash)]`} data-experiment={e.id} onClick={() => openExperiment(e.id)}>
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
        <h3 className="sec">{w("beyond")}</h3>
        {(
          [
            ["target", t("hunt"), t("huntSub"), false, { "data-open-hunt": "" }, () => st().setPanel("hunt")],
            ["design", t("design"), w("designSub"), noDesign, { "data-design": "" }, openDesign],
          ] as const
        ).map(([icon, title, sub, off, mark, run]) => (
          <button key={icon} className={`${CARD} bg-[var(--color-wash)]`} {...mark} aria-disabled={off || undefined} style={off ? { opacity: 0.45 } : undefined} onClick={run}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-inv text-on-inv">
              <Icon name={icon} size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{title}</span>
              <span className="mt-0.5 block text-[11px] text-[var(--color-mute)]">{sub}</span>
            </span>
          </button>
        ))}
        {!lentOut && (
          <div className={`${CARD} flex-wrap bg-[var(--color-wash)]`}>
            <button className="flex min-w-0 flex-1 basis-56 items-start gap-3 text-start focus-visible:outline-2 focus-visible:outline-accent-ink" data-free onClick={() => free()}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-inv text-on-inv">
                <Icon name="plug" size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{w("free")}</span>
                <span className="mt-0.5 block text-[11px] text-[var(--color-mute)]">{w("freeSub")}</span>
              </span>
            </button>
            <select className="w-full" data-free-board aria-label={`${w("free")}: ${w("board")}`} value={board} onChange={(e) => free(e.target.value)}>
              {MODULES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name[lang]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </Panel>
  );
}

// for the tests: which steps belong together
if (typeof window !== "undefined") Object.assign(((window as unknown as { __lab?: object }).__lab ??= {}), { circuitsOf });

/** a circuit is taken up at its first unfinished stage */
function openCircuit(id: string, c: Circuit, to: Stage = firstStage(id, c.id)) {
  st().setWork(id, () => ({ circuit: c.id, stage: to }));
  if (!c.idx.includes(st().step) && c.idx.length) st().setStep(c.idx[0]);
}
/** both hold the theoretical values beside the student's */
const theoryToo = () => st().may({ k: "theory" }) && (st().using("theory"), true);
const dataCsv = (id: string) => theoryToo() && saveFile(new Blob([resultsCsv(reportOf(id), st().lang === "ar")], { type: "text/csv;charset=utf-8" }), `experiment-${EXPERIMENT_BY_ID[id].no}-data.csv`);

/** the page of one stage */
const Page = memo(function Page({ id, stage, circuit, picked, cur, report }: { id: string; stage: Stage; circuit: Circuit; picked: boolean; cur: number; report: () => void }) {
  const exp = EXPERIMENT_BY_ID[id];
  const circuits = useMemo(() => circuitsOf(exp), [exp]);
  const next = circuits[circuits.findIndex((c) => c.id === circuit.id) + 1];
  const go = (to: Stage, c?: string) => {
    const found = c && circuits.find((q) => q.id === c);
    if (found) openCircuit(id, found, to);
    else goStage(id, to);
  };
  const follow = next && (() => openCircuit(id, next));
  switch (stage) {
    case "prepare":
      return <Prepare exp={exp} circuits={circuits} circuit={picked ? circuit : null} open={(c) => openCircuit(id, c)} />;
    case "do":
      return <Do key={circuit.id} exp={exp} circuit={circuit} cur={cur} next={follow} />;
    case "analyze":
      return <Analyze key={circuit.id} exp={exp} circuit={circuit} next={follow} />;
    default:
      return <Finish exp={exp} open={report} go={go} csv={() => dataCsv(id)} />;
  }
});

/** where the student is, in one line, with the way back and on; in the tables' stage it goes step by step */
function Where({ id, circuits, at, cur, stage, x }: { id: string; circuits: Circuit[]; at: number; cur: number; stage: Stage; x: Ctx }) {
  const { lang, w, ar } = useW();
  const exp = EXPERIMENT_BY_ID[id];
  const circuit = circuits[at],
    pos = circuit.idx.indexOf(cur),
    steps = stage === "do";
  const back = steps && pos > 0 ? () => st().setStep(circuit.idx[pos - 1]) : at > 0 ? () => (openCircuit(id, circuits[at - 1], steps ? "do" : undefined), steps && st().setStep(circuits[at - 1].idx.at(-1)!)) : undefined;
  const on = steps && pos < circuit.idx.length - 1 ? () => st().setStep(circuit.idx[pos + 1]) : at < circuits.length - 1 ? () => openCircuit(id, circuits[at + 1]) : undefined;
  const option = (c: Circuit) => (
    <option key={c.id} value={c.id}>
      {`${c.title[lang]}${done(circuitProgress(exp, c.id, x)) ? " ✓" : ""}`}
    </option>
  );
  return (
    <div className="mb-3">
      <select className="w-full !text-[13px] font-medium" aria-label={w("circuit")} value={circuit.id} data-circuit onChange={(e) => openCircuit(id, circuits.find((c) => c.id === e.target.value)!)}>
        {grouped(circuits).map((g) =>
          g.group ? (
            <optgroup key={g.group} label={GROUPS[g.group][lang]}>
              {g.list.map(option)}
            </optgroup>
          ) : (
            g.list.map(option)
          ),
        )}
      </select>
      <div className="mt-1 flex items-center gap-1.5">
        <button className="btn icon-btn" data-back aria-label={w(steps && pos > 0 ? "prevStep" : "prevCircuit")} disabled={!back} onClick={back}>
          <Icon name={ar ? "next" : "prev"} size={16} />
        </button>
        <span className="min-w-0 flex-1 text-center text-[12.5px] font-medium" data-where>
          {w("circuitOf", { n: at + 1, m: circuits.length })}
          {steps && ` · ${w("stepOf", { n: pos + 1, m: circuit.idx.length })}`}
        </span>
        <button className="btn icon-btn" data-on-next aria-label={w(steps && pos < circuit.idx.length - 1 ? "nextStep" : "nextCircuit")} disabled={!on} onClick={on}>
          <Icon name={ar ? "prev" : "next"} size={16} />
        </button>
      </div>
    </div>
  );
}

function Workspace({ id }: { id: string }) {
  const { lang } = useT();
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
  const picked = circuits.some((c) => c.id === work.circuit);
  const own = stage === "do" || stage === "analyze" || (stage === "prepare" && picked);
  const cur = circuit.idx.includes(step) ? step : circuit.idx[0];

  // keep the bench's step inside the open circuit (the wiring guide follows it)
  useEffect(() => {
    if (own && circuit.idx.length && !circuit.idx.includes(step)) st().setStep(circuit.idx[0]);
  }, [own, circuit, step]);

  const showReport = useCallback(() => void (theoryToo() && setReport(true)), []);
  // the pressed stage is marked at once; its page follows, however much there is to calculate
  const page = useDeferredValue(stage);
  // on a phone the bench must stay in view: while something is to be wired the page is one strip, then the lower half
  useEffect(() => {
    const e = stage === "do" ? effectiveStep(exp, cur) : null;
    useUi.setState({ sheet: !e ? "full" : checkStep(e.module ?? exp.module, e).ok ? "half" : "strip" });
  }, [stage, exp, cur]);
  /** a stage is ticked when nothing of it is left */
  const left = useMemo(() => openItems(exp, x), [exp, x]);
  const complete: Partial<Record<Stage, boolean>> = {
    do: !left.some((o) => o.stage === "do"),
    analyze: !left.some((o) => o.stage === "analyze"),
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
  if (phone && sheet === "strip" && stage === "do" && !report) return guide ? null : <Strip id={id} step={cur} />;
  /** one size up or down; on its side a phone has room for the strip or the whole page only */
  const sizes = stage === "do" ? (["strip", "half", "full"] as const) : (["half", "full"] as const);
  const size = (to: (typeof sizes)[number], icon: "up" | "down") => (
    <button key={to} className="btn btn-ghost icon-btn !rounded-full" data-size={to} aria-label={w(icon === "up" ? "expand" : "shrink")} onClick={() => useUi.setState({ sheet: to })}>
      <Icon name={icon} />
    </button>
  );
  const nth = sizes.indexOf(sheet as "half");
  return (
    <>
      <Panel
        title={`${exp.no} · ${exp.title[lang]}`}
        onClose={() => st().setPanel("none")}
        scrollKey={`${id}/${page}/${own ? circuit.id : ""}/${stage === "do" ? cur : ""}`}
        bar={bar}
        low={upright && low}
        slim={stage === "do"}
        lead={
          <button className="btn -ms-2 shrink-0 !gap-1 !px-2 !text-[12px]" data-all onClick={() => useUi.setState({ expList: true })}>
            <Icon name={ar ? "next" : "prev"} size={15} /> {w("back")}
          </button>
        }
        actions={
          upright ? (
            <>
              {sizes[nth - 1] && size(sizes[nth - 1], "down")}
              {sizes[nth + 1] && size(sizes[nth + 1], "up")}
            </>
          ) : (
            phone && stage === "do" && size("strip", "down")
          )
        }
      >
        {own && <Where id={id} circuits={circuits} at={at} cur={cur} stage={stage} x={x} />}
        <div data-page={page}>
          <Page id={id} stage={page} circuit={circuit} picked={picked} cur={cur} report={showReport} />
        </div>
      </Panel>
      {report && <ReportView id={id} close={() => setReport(false)} csv={() => dataCsv(id)} />}
    </>
  );
}
