"use client";
/** The stage at the bench: the step as a list of single things to do, its help, and the tables its readings go into. */
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { aidOff, boardFixed } from "@/assign/rules";
import { chartsOf, measuredOnly } from "@/lab/charts";
import { colName, rowName, tableOf } from "@/lab/evaluate";
import { applyStep, difference, ownWork, type Shown } from "@/lab/experimentActions";
import { effectiveStep, EXPERIMENT_BY_ID, type ExperimentDef, type StepDef } from "@/lab/experiments";
import { useAfterPaint } from "@/lab/live";
import { getModule } from "@/lab/modules";
import { offers, type Offer } from "@/lab/offers";
import { instrumentReadings } from "@/lab/readings";
import { dropWave, goStage, recordWave, seen, takeReading } from "@/lab/record";
import { partsOf, predictionsOf } from "@/lab/study";
import { unitOf } from "@/lab/theory";
import { snapshotOf, useBench } from "@/store/bench";
import { changeBoard } from "../board";
import { useT } from "../i18n";
import { Icon } from "../icons";
import { iso } from "../iso";
import { Mascot, On, Slide } from "../kit";
import { Schematic } from "../Schematic";
import { openFlow, useUi } from "../uiState";
import { usePhone } from "../usePhone";
import { Chart } from "./Chart";
import { useCtx, useWork, withU } from "./hooks";
import { ResultsTable } from "./ResultsTable";
import { Gauges, Predicted, useReadings } from "./Gauges";
import { LayIt, LineDot, lineTitle, Pair } from "./Line";
import { useNoTheory, type Circuit } from "./stages";
import { useChecklist, useFollow, useFollowBench, type List } from "./useChecklist";
import { useW } from "./words";

const st = () => useBench.getState();

/* ---------- the list ---------- */
function Checklist({ list }: { list: List }) {
  const { w, ar } = useW();
  const { phone } = usePhone();
  const { tasks, at, left, go } = list;
  const led = useFollow((s) => s.on);
  // the list folds up when everything is in place, and opens again when something is taken away
  const [open, setOpen] = useState(left > 0);
  useEffect(() => setOpen(left > 0), [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // the list moves on with the hand, if it is in view
  const box = useRef<HTMLOListElement>(null);
  const was = useRef(at);
  useEffect(() => {
    const before = box.current?.children[was.current]?.getBoundingClientRect();
    was.current = at;
    const page = box.current?.closest(".overflow-y-auto")?.getBoundingClientRect();
    if (at >= 0 && before && page && before.bottom > page.top && before.top < page.bottom) box.current!.children[Math.min(at + 1, tasks.length - 1)].scrollIntoView({ block: "nearest" });
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (i: number) => {
    go(i);
    // the sockets are what is needed now: on a phone the page makes room for the bench
    if (phone) useUi.setState({ sheet: "strip" });
  };
  return (
    <details className="tile fold lines" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-checklist data-left={left}>
      <summary className={left ? "" : "!text-ok-ink"}>
        <span className="flex-1">
          {!left && <Icon name="check" size={16} className="me-1 inline align-[-3px]" />}
          {left ? w("toDo") : w("allPlaced")} <span className="font-normal text-[var(--color-mute)]" data-count>· {w("doneOf", { n: tasks.length - left, m: tasks.length })}</span>
        </span>
      </summary>
      <ol ref={box}>
        {tasks.map((t, i) => (
          <li key={t.id}>
            <button className="line" data-task={t.id} data-done={t.done || undefined} data-now={i === at || undefined} aria-current={led && i === at ? "step" : undefined} onClick={() => pick(i)}>
              <LineDot t={t} />
              <span className="min-w-0 flex-1">
                {ar ? iso(t.text) : t.text}
                {t.done && <span className="sr-only"> ({w("done")})</span>}
              </span>
              {t.done ? <Icon name="check" size={18} className="pop-in shrink-0" /> : i === at && <em>{w("now")}</em>}
            </button>
          </li>
        ))}
      </ol>
    </details>
  );
}
/** the line that is next, large */
function Current({ list, step, module }: { list: List; step: StepDef; module: string }) {
  const { w, ar } = useW();
  const { tasks, at } = list;
  const t = tasks[at];
  if (!t) return null;
  return (
    <section className="tile p-5" data-current={t.id} data-done={t.done || undefined}>
      <p className="text-[.84375rem] text-[var(--color-mute)]">{w("lineOf", { n: at + 1, m: tasks.length })}</p>
      <div key={t.id} className="line-in">
        <h3 className="mb-3 mt-0.5 text-[1.3rem] font-bold leading-snug">{lineTitle(t, w)}</h3>
        {t.names ? <Pair t={t} className="mb-4" /> : <p className="mb-4 text-[.9375rem] leading-relaxed">{ar ? iso(t.text) : t.text}</p>}
      </div>
      <LayIt t={t} step={step} module={module} />
    </section>
  );
}
/** the robot with the full text of the step: two lines of it, or all */
function Tip({ text }: { text: string }) {
  const { w } = useW();
  const [open, setOpen] = useState(false);
  return (
    <button className="tip" aria-expanded={open} data-tip onClick={() => setOpen(!open)}>
      <Mascot pose="point" size={84} className="shrink-0 rtl:-scale-x-100" />
      <span className="tip-says">
        <span className={open ? "" : "line-clamp-2"} data-step-text>
          {text}
        </span>
        <b>{w(open ? "less" : "more")}</b>
      </span>
    </button>
  );
}

/* ---------- help ---------- */
function Help({ exp, circuit, cur }: { exp: ExperimentDef; circuit: Circuit; cur: number }) {
  const { lang, w } = useW();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [expect, setExpect] = useState(false);
  /** the student's own cords and parts that wiring the step would take away: it asks first */
  const [own, setOwn] = useState<{ wires: number; parts: number } | null>(null);
  /** what it changed, and the bench it left: the note goes with the next change of the wiring */
  const [did, setDid] = useState<(Shown & { wired: unknown }) | null>(null);
  const wired = useBench((s) => s.wires);
  const guide = useUi((s) => s.guide);
  const step = exp.steps[cur],
    eff = useMemo(() => effectiveStep(exp, cur), [exp, cur]),
    mod = eff.module ?? exp.module;
  const wires = !!(step.wires || step.leads || step.parts);
  const noShow = useBench((s) => aidOff(s, "show") || (boardFixed(s) && s.moduleId !== mod)),
    noTheory = useNoTheory();
  useEffect(() => (setOpen(false), setExpect(false), setOwn(null), setDid(null)), [cur, circuit.id]);
  const show = (keep: boolean) => {
    if (!st().may({ k: "show" })) return;
    st().using("show");
    const before = snapshotOf(st());
    applyStep(mod, eff, keep);
    // it was complete already (a cord too many came out): the readings come up all the same
    if (useFollow.getState().left === 0) useUi.setState({ half: "measure" });
    setOwn(null);
    setOpen(false);
    setDid({ ...difference(before, st()), wired: st().wires });
  };
  return (
    <>
      <button className="btn" data-help aria-expanded={open} data-on={open} onClick={() => (setOpen(!open), setOwn(null))}>
        <Icon name="help" size={16} /> {w("help")}
      </button>
      {open && (
        <ul className="tile mt-2 p-2 text-[.875rem]" data-help-list>
          <li>
            <button className="task" data-hint onClick={() => (guide ? useUi.setState({ guide: false, mark: null }) : (setOpen(false), useUi.getState().setGuide(true)))}>
              <Icon name="target" size={17} className="shrink-0" /> <span>{w("hint")}</span>
            </button>
          </li>
          {step.expect && !noTheory && (
            <li>
              <button className="task" data-expect aria-expanded={expect} onClick={() => (setExpect(!expect), st().using("theory"))}>
                <Icon name="sine" size={17} className="shrink-0" /> <span>{w("expectShow")}</span>
              </button>
              {expect && <p className="px-2.5 pb-2 text-[.78125rem] leading-relaxed text-ok-ink">{step.expect[lang]}</p>}
            </li>
          )}
          <li>
            <button className="task" data-why onClick={() => (useUi.setState({ instTab: "meters" }), st().setPanel("dmm"))}>
              <Icon name="gauge" size={17} className="shrink-0" /> <span>{w("whyReading")}</span>
            </button>
          </li>
          {(wires || step.knobs) && !noShow && (
            <li>
              <button
                className="task"
                data-autowire
                onClick={() => {
                  const o = ownWork(mod, eff);
                  if (o.wires + o.parts) setOwn(o);
                  else show(false);
                }}
              >
                <Icon name="plug" size={17} className="shrink-0" />
                <span>
                  {w("autowire")}
                  <span className="block text-[.71875rem] text-[var(--color-mute)]">{w("autowireNote")}</span>
                </span>
              </button>
            </li>
          )}
        </ul>
      )}
      {own && (
        <div role="alertdialog" aria-label={w("autowire")} data-own className="mt-2 rounded-lg border border-warn/50 bg-warn-wash p-2.5 text-[.78125rem] leading-relaxed">
          <p>
            {w("ownAsk")} <b>({[own.wires && `${w("cords")} ${own.wires}`, own.parts && `${w("looseParts")} ${own.parts}`].filter(Boolean).join(" · ")})</b> {w("ownAsk2")}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button className="btn btn-primary" data-keep onClick={() => show(true)}>
              {w("onlyMissing")}
            </button>
            <button className="btn" data-replace onClick={() => show(false)}>
              {w("replaceMine")}
            </button>
            <button className="btn btn-ghost" onClick={() => setOwn(null)}>
              {w("leaveIt")}
            </button>
          </div>
        </div>
      )}
      {did && did.wired === wired && (
        <div role="status" data-shown className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--color-wash)] p-2 text-[.75rem] leading-relaxed">
          <span className="min-w-0 flex-1">
            {w("shownDid")} {[`${w("laid")} ${did.added}`, did.removed > 0 && `${w("tookAway")} ${did.removed}`, did.parts > 0 && `${w("looseParts")} ${did.parts}`, did.leads > 0 && `${w("leadsPut")} ${did.leads}`].filter(Boolean).join(lang === "ar" ? "، " : ", ")}. {did.added > 0 && w("dashes")}
          </span>
          <button className="btn" onClick={() => (st().undo(), setDid(null))}>
            <Icon name="undo" size={15} /> {t("undo")}
          </button>
        </div>
      )}
      {wired.some((x) => x.by === "app") && <p className="mt-1.5 text-[.6875rem] text-[var(--color-mute)]">{w("byApp")}</p>}
    </>
  );
}

/* ---------- saving a reading ---------- */
/** what stands on the instruments and belongs in exactly one empty cell */
export function useOffers(id: string, step: number, tasks: List["tasks"]): { list: Offer[]; ready: boolean } {
  const { ready, list } = useAfterPaint(instrumentReadings);
  const x = useCtx(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const found = useMemo(() => offers(id, step, st(), tasks, list, x.raw), [id, step, tasks, list, x]);
  return { list: found, ready };
}
export function SaveOffer({ id, offer, big, className = "" }: { id: string; offer: { list: Offer[]; ready: boolean }; /** the value itself large, and a slide under it: a phone's sheet */ big?: boolean; className?: string }) {
  const { lang, ar, w } = useW();
  const exp = EXPERIMENT_BY_ID[id];
  if (!offer.list.length) return null;
  const places = [...new Set(offer.list.map((o) => `${o.table}/${o.r}`))].map((k) => {
    const some = offer.list.filter((o) => `${o.table}/${o.r}` === k).sort((a, b) => a.c - b.c),
      t = tableOf(exp, some[0].table);
    return { k, where: `${t.title[lang].split(/ [—(]/)[0]} · ${rowName(t, some[0].r, ar)}`, values: some.map((o) => ({ name: colName(t, o.c, ar).replace(/ \(.*\)$/, ""), v: withU(o.text.replace("-", "−"), unitOf(o.table, o.c)) })) };
  });
  const save = () => {
    offer.list.forEach((o) => takeReading(id, o.table, o.r, o.c, o.q));
    st().notify(`${w("savedIn")} ${places.map((p) => p.where).join(ar ? "، " : ", ")}`);
  };
  return (
    <div role="group" aria-label={w("offer")} data-offer={offer.list.map((o) => `${o.table}/${o.r},${o.c}`).join(" ")} className={className}>
      <div className={big ? "mb-3" : "mb-2.5 text-[.84375rem] leading-snug"}>
        {places.map((p) => (
          <div key={p.k}>
            {big && <span className="block text-[.78125rem] text-[var(--color-mute)]">{ar ? iso(p.where) : p.where}</span>}
            {p.values.map((q) => (
              <span key={q.name} className={big ? "flex items-baseline justify-between gap-3" : "me-3 inline-block"}>
                <bdi className={big ? "text-[1.1rem] font-semibold" : "text-[var(--color-mute)]"}>{q.name}</bdi>{" "}
                <bdi dir="ltr" className={big ? (p.values.length > 1 ? "text-[1.35rem] font-semibold" : "text-[2.2rem] font-semibold leading-tight") : "font-semibold"}>
                  {q.v}
                </bdi>
              </span>
            ))}
            {!big && <span className="block text-[.75rem] text-[var(--color-mute)]">{ar ? iso(p.where) : p.where}</span>}
          </div>
        ))}
      </div>
      {big ? (
        <Slide data-save disabled={!offer.ready} go={save}>
          {w("saveReading")}
        </Slide>
      ) : (
        <button className="cta w-full" data-save disabled={!offer.ready} onClick={save}>
          {w("saveReading")}
        </button>
      )}
    </div>
  );
}

/* ---------- tables and waveforms ---------- */
const Records = memo(function Records({ exp, circuit, cur }: { exp: ExperimentDef; circuit: Circuit; cur: number }) {
  const { w } = useW();
  const work = useWork(exp.id);
  const [all, setAll] = useState(false);
  const parts = partsOf(exp, circuit.id);
  const x = useDeferredValue(useCtx(exp.id));
  const waves = circuit.idx.filter((i) => work.waves[String(i)]);
  const charts = useMemo(() => (waves.length ? chartsOf(exp, x, circuit.id).filter((c) => c.id.startsWith("wave")).map(measuredOnly) : []), [exp, x, circuit.id, waves.length]);
  return (
    <section data-records className="tile p-4">
      <h3 className="sec !mt-0">{w("readings")}</h3>
      {parts.length > 0 && <p className="mb-2 text-[.71875rem] text-[var(--color-mute)]">{w("measureHint")}</p>}
      {parts.map((p) => {
        const t = tableOf(exp, p.table);
        const more = t.rows.length > p.rows.length;
        return (
          <ResultsTable
            key={p.table}
            exp={exp.id}
            table={t}
            circuit={circuit.id}
            rows={all ? t.rows.map((_, i) => i) : p.rows}
            wide={
              more && (
                <button className="btn !text-[.6875rem]" aria-pressed={all} data-on={all} onClick={() => setAll(!all)}>
                  {w(all ? "itsRows" : "allRows")}
                </button>
              )
            }
          />
        );
      })}
      {!parts.length && <p className="mb-2 text-[.78125rem] text-[var(--color-mute)]">{w("noTables")}</p>}
      <h3 className="sec">{w("waveforms")}</h3>
      <button className="btn" data-record onClick={() => st().notify(w(recordWave(exp.id) ? "waveSaved" : "noWave"))}>
        <Icon name="sine" size={16} /> {w(work.waves[String(cur)] ? "recordAgain" : "recordWave")}
      </button>
      {charts.map((c) => (
        <div key={c.id} className="mt-3">
          <Chart c={c} />
          <button className="btn !text-[.6875rem]" onClick={() => dropWave(exp.id, Number(c.id.slice(4)))}>
            <Icon name="trash" size={15} /> {w("remove")}
          </button>
        </div>
      ))}
    </section>
  );
});

/* ---------- the page ---------- */
export function Do({ exp, circuit, cur, half, next }: { exp: ExperimentDef; circuit: Circuit; cur: number; /** connecting, or reading the instruments */ half: "wire" | "measure"; next?: () => void }) {
  const { lang, w } = useW();
  const { t } = useT();
  const { phone } = usePhone();
  const moduleId = useBench((s) => s.moduleId);
  const work = useWork(exp.id);
  const list = useChecklist(exp.id, cur);
  useFollowBench(list, half === "wire" && !phone);
  const offer = useOffers(exp.id, cur, list.tasks);
  const readings = useReadings(exp, circuit, offer.list);
  const eff = useMemo(() => effectiveStep(exp, cur), [exp, cur]);
  const step = exp.steps[cur],
    mod = step.module ?? exp.module,
    pos = circuit.idx.indexOf(cur);
  const fresh = !work.closed[circuit.id] && predictionsOf(exp, circuit.id).length > 0 && !seen(exp.id, circuit.id);
  const goOn = useCallback(() => (pos < circuit.idx.length - 1 ? st().setStep(circuit.idx[pos + 1]) : next?.()), [circuit, pos, next]);
  const to = (h: "wire" | "measure") => useUi.setState({ half: h });
  return (
    <div className="flex flex-col gap-3" data-half={half}>
      <h3 className="px-1 text-[.9375rem] font-semibold leading-snug" data-step-title>
        {step.title[lang]}
      </h3>
      {fresh && (
        <button className="btn self-start" onClick={() => goStage(exp.id, "prepare")}>
          {w("toPredict")}
        </button>
      )}
      {moduleId !== mod && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--color-accent)]/12 p-3 text-[.8125rem]">
          <span>
            {t(mod === exp.module ? "needModule" : "needModuleStep")} {getModule(mod).code}
          </span>
          <button className="btn" data-insert onClick={() => changeBoard(mod)}>
            {t("insertModule")}
          </button>
        </div>
      )}
      {half === "wire" ? (
        <>
          {list.left > 0 ? (
            <Current list={list} step={eff} module={mod} />
          ) : (
            <button className="cta w-full" data-to-measure onClick={() => to("measure")}>
              {w("toMeasure")} <On />
            </button>
          )}
          <Checklist list={list} />
          <figure className="tile m-0 !bg-card p-3">
            <Schematic fig={circuit.draw} className="mx-auto max-h-44 w-full" title={circuit.title[lang]} />
          </figure>
        </>
      ) : (
        <>
          {list.left > 0 && (
            <button className="btn self-start" data-to-wire onClick={() => to("wire")}>
              <Icon name="cord" size={17} /> {w("leftLines", { n: list.left })}
            </button>
          )}
          <Gauges list={readings} />
          <SaveOffer id={exp.id} offer={offer} className="offer" />
          <Predicted exp={exp} circuit={circuit} />
          <button className="tile rise flex min-h-14 items-center gap-3 px-4 py-2.5 text-start font-medium" data-open-flow onClick={openFlow}>
            <span aria-hidden className="chip-icon">
              <Icon name="flow" size={20} />
            </span>
            <span className="flex-1">{t("flowPage")}</span>
            <On size={18} />
          </button>
          <Records exp={exp} circuit={circuit} cur={cur} />
        </>
      )}
      {/* the same one in both halves: what it says after wiring a step stays when the readings come up */}
      <Tip key={cur} text={step.text[lang]} />
      <Help exp={exp} circuit={circuit} cur={cur} />
      <div className="mt-1 flex flex-wrap justify-between gap-2">
        {pos < circuit.idx.length - 1 || next ? (
          <button className="btn min-h-11" data-go-on onClick={goOn}>
            {w(pos < circuit.idx.length - 1 ? "nextStep" : "nextCircuit")}
          </button>
        ) : (
          <span />
        )}
        <button className="btn btn-primary min-h-11" data-to-analyze onClick={() => goStage(exp.id, "analyze")}>
          {w("s_analyze")} <On size={17} />
        </button>
      </div>
    </div>
  );
}
