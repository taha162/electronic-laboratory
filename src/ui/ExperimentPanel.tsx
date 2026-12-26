"use client";
import { startTransition, memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useBench } from "@/store/bench";
import { checkStep } from "@/lab/experimentActions";
import { effectiveStep, EXPERIMENT_BY_ID } from "@/lab/experiments";
import { circuitsOf, grouped, GROUPS } from "@/lab/circuits";
import { circuitProgress, done, openItems } from "@/lab/evaluate";
import { buildReport, resultsCsv } from "@/lab/report";
import { goStage } from "@/lab/record";
import { type Ctx } from "@/lab/theory";
import { STAGES, type Stage } from "@/lab/work";
import { saveFile } from "./download";
import { Icon } from "./icons";
import { Done } from "./Done";
import { Experiments } from "./Experiments";
import { HuntBusy } from "./HuntBusy";
import { openCircuit } from "./openExperiment";
import { Back, On } from "./kit";
import { Panel } from "./Panel";
import { useT } from "./i18n";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";
import { useCtx, useWork } from "./lab/hooks";
import { Do } from "./lab/Do";
import { Analyze, Finish, Prepare, type Circuit } from "./lab/stages";
import { Strip } from "./lab/Strip";
import { useFollow } from "./lab/useChecklist";
import { useW, type WKey } from "./lab/words";

const st = () => useBench.getState();

/** everything recorded for an experiment as it stands now */
function recordOf(id: string) {
  const s = st();
  return buildReport(EXPERIMENT_BY_ID[id], { results: s.results[id], modes: s.resultModes[id], sources: s.resultSources[id], work: s.work[id] });
}

export function ExperimentPanel() {
  const id = useBench((s) => s.experimentId);
  const list = useUi((s) => s.expList);
  const { t } = useT();
  const done = useUi((s) => !!s.done);
  if (useBench((s) => s.stash?.by === "hunt")) return <HuntBusy title={t("experiments")} />;
  if (!id || !EXPERIMENT_BY_ID[id] || list) return <Experiments />;
  return (
    <>
      <Workspace key={id} id={id} />
      {done && <Done />}
    </>
  );
}

// for the tests: which steps belong together
if (typeof window !== "undefined") Object.assign(((window as unknown as { __lab?: object }).__lab ??= {}), { circuitsOf });

/** the file holds the theoretical values beside the student's */
const theoryToo = () => st().may({ k: "theory" }) && (st().using("theory"), true);
const dataCsv = (id: string) => theoryToo() && saveFile(new Blob([resultsCsv(recordOf(id), st().lang === "ar")], { type: "text/csv;charset=utf-8" }), `experiment-${EXPERIMENT_BY_ID[id].no}-data.csv`);

/** the page of one stage */
interface PageProps {
  id: string;
  stage: Stage;
  circuit: Circuit;
  picked: boolean;
  cur: number;
  half: "wire" | "measure";
  /** another stage was pressed: this page stands as it is until that one takes its place */
  leaving: boolean;
}
const samePage = (a: PageProps, b: PageProps) => b.leaving || (a.id === b.id && a.stage === b.stage && a.circuit === b.circuit && a.picked === b.picked && a.cur === b.cur && a.half === b.half);
const Page = memo(function Page({ id, stage, circuit, picked, cur, half }: PageProps) {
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
      return <Do key={circuit.id} exp={exp} circuit={circuit} cur={cur} half={half} next={follow} />;
    default:
      return <Analyze key={circuit.id} exp={exp} circuit={circuit} next={follow} go={go} csv={() => dataCsv(id)} />;
  }
}, samePage);

/** which circuit is open: a pill that opens the list of them, and the way to its neighbours; at the bench it goes step by step */
function Where({ id, circuits, at, cur, stage, x }: { id: string; circuits: Circuit[]; at: number; cur: number; stage: Stage; x: Ctx }) {
  const { lang, w } = useW();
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
    <div className="flex items-center gap-1.5">
      <span className="where">
        <span className="min-w-0 truncate" data-where>
          {w("expNo", { n: exp.no })}
          {lang === "ar" ? "، " : ", "}
          {w("circuitOf", { n: at + 1, m: circuits.length })}
          {steps && circuit.idx.length > 1 && ` · ${w("stepOf", { n: pos + 1, m: circuit.idx.length })}`}
        </span>
        <Icon name="down" size={16} className="shrink-0" />
        <select aria-label={w("circuit")} value={circuit.id} data-circuit onChange={(e) => openCircuit(id, circuits.find((c) => c.id === e.target.value)!)}>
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
      </span>
      <button className="btn btn-ghost icon-btn shrink-0" data-back aria-label={w(steps && pos > 0 ? "prevStep" : "prevCircuit")} disabled={!back} onClick={back}>
        <Back size={18} />
      </button>
      <button className="btn btn-ghost icon-btn shrink-0" data-on-next aria-label={w(steps && pos < circuit.idx.length - 1 ? "nextStep" : "nextCircuit")} disabled={!on} onClick={on}>
        <On size={18} />
      </button>
    </div>
  );
}

/** the stages as the student sees them: at the bench one first connects, then measures */
const TABS = ["prepare", "do", "measure", "analyze"] as const;

/** a value that reaches the page only once the frame before it is on the screen: a pressed tab answers at once */
function useAfterPaint<T>(v: T): T {
  const [seen, set] = useState(v);
  useEffect(() => {
    let h: ReturnType<typeof setTimeout> | undefined;
    const f = requestAnimationFrame(() => (h = setTimeout(() => startTransition(() => set(v)))));
    return () => (cancelAnimationFrame(f), clearTimeout(h));
  }, [v]);
  return seen;
}

function Workspace({ id }: { id: string }) {
  const { lang } = useT();
  const { w } = useW();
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
  const stage = work.stage;
  const at = Math.max(0, circuits.findIndex((c) => c.id === work.circuit));
  const circuit = circuits[at];
  const picked = circuits.some((c) => c.id === work.circuit);
  const own = stage !== "prepare" || picked;
  const cur = circuit.idx.includes(step) ? step : circuit.idx[0];

  // keep the bench's step inside the open circuit (the wiring guide follows it)
  useEffect(() => {
    if (own && circuit.idx.length && !circuit.idx.includes(step)) st().setStep(circuit.idx[0]);
  }, [own, circuit, step]);

  // the pressed stage is marked at once; its page follows, however much there is to calculate
  const page = useAfterPaint(stage);
  // on a phone the bench must stay in view: at the bench the page is one strip, a connection or a reading at a time
  // unless the student asked for one of the two halves: then that one opens, with its tables
  const asked = useRef<"wire" | "measure" | null>(null);
  const was = useRef(false);
  useEffect(() => {
    const e = stage === "do" ? effectiveStep(exp, cur) : null;
    const wired = !!e && checkStep(e.module ?? exp.module, e).ok;
    const half = e ? asked.current : null;
    asked.current = null;
    was.current = wired;
    const page = half === "measure" || (half === "wire" && wired);
    useUi.setState({ sheet: !e ? "full" : page ? (window.innerWidth > window.innerHeight ? "full" : "half") : "strip", half });
    useFollow.setState({ left: wired ? 0 : null });
  }, [stage, exp, cur]);
  const wired = useFollow((s) => s.left === 0);
  // what the student chose holds until the last connection is in, or one is taken away
  useEffect(() => {
    if (was.current === wired) return;
    was.current = wired;
    useUi.setState({ half: null });
  }, [wired]);
  const half = useUi((s) => s.half) ?? (wired ? "measure" : "wire");
  // the half on the page: it does not change under a student who is leaving it
  const shown = useRef(half);
  if (page === stage) shown.current = half;
  /** a stage is ticked when nothing of it is left */
  const left = useMemo(() => openItems(exp, x), [exp, x]);
  const measured = !left.some((o) => o.stage === "do");
  const complete: Partial<Record<(typeof TABS)[number], boolean>> = {
    do: measured || (stage === "do" && wired),
    measure: measured,
    analyze: !left.some((o) => o.stage === "analyze"),
  };
  const open = (s: (typeof TABS)[number]) => {
    if (stage !== "do" && (s === "do" || s === "measure")) asked.current = s === "do" ? "wire" : "measure";
    goStage(id, s === "measure" ? "do" : s);
    if (s !== "do" && s !== "measure") return;
    useUi.setState({ half: s === "do" ? "wire" : "measure" });
    // on a phone connecting belongs to the strip, the tables to the page
    if (phone && stage === "do") useUi.setState({ sheet: s === "do" && !wired ? "strip" : landscape ? "full" : "half" });
  };
  const now = stage === "do" ? (half === "wire" ? "do" : "measure") : stage;
  const tabs = (
    <nav aria-label={w("stages")} className={`pills ${phone ? "mx-4 mb-2 bg-[var(--color-wash)] !p-1" : "glass pointer-events-auto"}`} data-stages>
      {TABS.map((s) => (
        <button key={s} data-stage={s} aria-current={s === now ? "step" : undefined} aria-label={complete[s] ? `${w(`s_${s}` as WKey)}, ${w("stageDone")}` : undefined} className={phone ? "flex-1 !px-1 !text-[min(.9375rem,4vw)]" : ""} onClick={() => open(s)}>
          {w(`s_${s}` as WKey)}
          {complete[s] && <Icon name="check" size={14} className="shrink-0 opacity-80" />}
        </button>
      ))}
    </nav>
  );
  const upright = phone && !landscape;
  // with the guide's card open its remark takes the place of the strip
  if (phone && sheet === "strip" && stage === "do") return guide ? null : <Strip id={id} step={cur} />;
  /** one size up or down; on its side a phone has room for the strip or the whole page only */
  const sizes = stage === "do" ? (["strip", "half", "full"] as const) : (["half", "full"] as const);
  const set = (to: (typeof sizes)[number]) => useUi.setState({ sheet: to });
  const size = (to: (typeof sizes)[number], icon: "up" | "down") => (
    <button key={to} className="btn btn-ghost icon-btn" data-size={to} aria-label={w(icon === "up" ? "expand" : "shrink")} onClick={() => set(to)}>
      <Icon name={icon} size={20} />
    </button>
  );
  const nth = sizes.indexOf(sheet as "half"),
    down = sizes[nth - 1],
    up = sizes[nth + 1];
  return (
    <>
      {!phone && <div className="stages-top">{tabs}</div>}
      <Panel
        title={own ? circuit.title[lang] : exp.title[lang]}
        onClose={() => st().setPanel("none")}
        scrollKey={`${id}/${page}/${own ? circuit.id : ""}/${page === "do" ? `${cur}/${shown.current}` : ""}`}
        bar={
          <>
            <div className="px-5 pb-2">{own ? <Where id={id} circuits={circuits} at={at} cur={cur} stage={stage} x={x} /> : <p className="text-[.875rem] text-[var(--color-mute)]">{w("expNo", { n: exp.no })}</p>}</div>
            {phone && tabs}
          </>
        }
        open
        low={upright && low}
        slim={stage === "do"}
        grip={{ up: up && (() => set(up)), down: down && (() => set(down)) }}
        actions={
          <>
            {!phone && (
              <button className="btn btn-ghost icon-btn" data-all aria-label={w("d_list")} title={w("d_list")} onClick={() => useUi.setState({ expList: true })}>
                <Icon name="list" size={20} />
              </button>
            )}
            {upright && down && size(down, "down")}
            {upright && up && size(up, "up")}
            {!upright && phone && stage === "do" && size("strip", "down")}
          </>
        }
      >
        <div data-page={page} className="page-in" key={page}>
          <Page id={id} stage={page} circuit={circuit} picked={picked} cur={cur} half={half} leaving={page !== stage} />
        </div>
      </Panel>
    </>
  );
}
