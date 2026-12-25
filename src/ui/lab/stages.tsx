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
import { parseNum, show } from "@/lab/results";
import { pid, predictionsOf, STUDY } from "@/lab/study";
import { ctxOf, plainEq, REASONS, unitOf } from "@/lab/theory";
import type { Stage, Work } from "@/lab/work";
import { Icon } from "../icons";
import { Duo, On } from "../kit";
import { Seal } from "../Seal";
import { Schematic } from "../Schematic";
import { Taken } from "./Taken";
import { useT } from "../i18n";
import { useUi } from "../uiState";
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
export const Fold = ({ title, n, id, children, open, onToggle }: { title: React.ReactNode; /** how many things are in it */ n?: number; id?: string; children: React.ReactNode; open?: boolean; onToggle?: React.ReactEventHandler<HTMLDetailsElement> }) => (
  <details className="fold border-b border-[var(--color-edge)] text-[.8125rem] last:border-0" data-fold={id} open={open} onToggle={onToggle}>
    <summary>
      <span className="flex-1">
        {title} {n !== undefined && <span className="font-normal text-[var(--color-mute)]">{n}</span>}
      </span>
    </summary>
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
/** what stands behind the experiment, a line for each: opened by whoever wants it */
function About({ exp, children }: { exp: ExperimentDef; children?: React.ReactNode }) {
  const { lang, w } = useW();
  const { t } = useT();
  const s = STUDY[exp.id];
  const noTheory = useNoTheory();
  return (
    <div className="tile px-4 py-1">
      {children}
      <Fold title={t("objective")} id="goal">
        <p className="mb-2" data-objective>
          {exp.objective[lang]}
        </p>
        <p>
          <Rich s={s.purpose[lang]} />
        </p>
      </Fold>
      {noTheory && <p className="border-b border-[var(--color-edge)] py-2.5 text-[.78125rem]" data-no-theory>{w("noTheory")}</p>}
      {!noTheory && <Fold title={w("theory")} id="theory" onToggle={seesTheory}>
        {s.theory.map((p) => (
          <p key={p.en} className="mb-2">
            <Rich s={p[lang]} />
          </p>
        ))}
        <dl className="mt-1 space-y-2">
          {s.eqs.map((e) => (
            <div key={e.f} className="rounded-2xl bg-[var(--color-wash)] px-3.5 py-2.5">
              <dt>
                <Eq s={e.f} />
              </dt>
              <dd className="mt-0.5 text-[.78125rem] text-[var(--color-mute)]"><Rich s={e.means[lang]} /></dd>
            </div>
          ))}
        </dl>
      </Fold>}
      <Fold title={w("observe")} id="observe">
        <Points list={s.observe.map((o) => o[lang])} />
      </Fold>
      <Fold title={w("safety")} id="safety">
        <Points list={s.safety.map((o) => o[lang])} />
      </Fold>
    </div>
  );
}
/** the circuits of the experiment as cards */
function Circuits({ exp, circuits, open }: { exp: ExperimentDef; circuits: Circuit[]; open: (c: Circuit) => void }) {
  const { lang, ar, w } = useW();
  const x = useCtx(exp.id);
  return (
    <div>
      {grouped(circuits).map((g) => (
        <section key={g.group ?? ""} data-group={g.group ?? undefined}>
          {g.group && <h4 className="mb-2 mt-4 px-1 text-[.875rem] font-semibold">{GROUPS[g.group][lang]}</h4>}
          <div className="grid grid-cols-2 gap-2.5">
            {g.list.map((c, i) => {
              const p = circuitProgress(exp, c.id, x);
              const ok = done(p);
              return (
                <button
                  key={c.id}
                  data-card={c.id}
                  data-steps={c.idx.join(" ")}
                  className="circuit rise"
                  style={{ "--i": Math.min(i, 7) } as React.CSSProperties}
                  onClick={() => open(c)}
                >
                  <span className="flex h-28 w-full items-center justify-center bg-card p-2">
                    <Schematic fig={c.draw} className="h-full w-full" title={c.title[lang]} />
                  </span>
                  <span className="flex flex-1 flex-col p-3">
                    <span className="text-[.875rem] font-semibold leading-snug">{c.title[lang]}</span>
                    {c.note && <span className="mt-0.5 text-[.75rem] leading-snug text-[var(--color-mute)]">{c.note[lang]}</span>}
                    <span className="mt-auto flex flex-wrap items-center gap-x-1.5 pt-1.5 text-[.75rem] font-medium text-accent-ink">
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
  const late = !closed && list.length > 0 && seen(exp.id, circuit.id);
  const finish = () => (closePrediction(exp.id, circuit.id), goStage(exp.id, "do"));
  return (
    <div>
      <div className="mb-4 rounded-[1.4rem] bg-card p-2">
        <Schematic fig={circuit.draw} className="mx-auto max-h-52 w-full" title={circuit.title[lang]} />
      </div>
      {!list.length && <p className="text-[.8125rem]">{w("noPredict")}</p>}
      {late && <p className="mb-3 text-[.8125rem] text-[var(--color-mute)]">{w("predictLate")}</p>}
      {closed && (
        <p className="mb-3 rounded-2xl bg-[var(--color-ok)]/10 px-3.5 py-2.5 text-[.8125rem] text-ok-ink" data-closed={closed}>
          {w(closed)}
        </p>
      )}
      <ol className="space-y-5">
        {list.map((p) => {
          const key = pid(circuit.id, p.id);
          const v = work.predictions[key]?.v ?? "";
          return (
            <li key={p.id}>
              {p.options ? (
                <fieldset>
                  <legend className="mb-2 text-[.9375rem] font-semibold leading-relaxed"><Rich s={p.q[lang]} /></legend>
                  <div className="grid gap-2">
                    {p.options.map((o, i) => (
                      <label key={o.en} className="choice" data-on={v === String(i)}>
                        <input type="radio" name={key} checked={v === String(i)} disabled={!!closed} onChange={() => predict(exp.id, circuit.id, p.id, String(i))} />
                        <bdi><Rich s={o[lang]} /></bdi>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : (
                <label className="block text-[.9375rem]">
                  <span className="mb-2 block font-semibold leading-relaxed"><Rich s={p.q[lang]} /></span>
                  <input type="text" dir="ltr" autoComplete="off" className="!min-h-[3.2rem] w-44 !rounded-full text-center !text-[1.2rem] font-semibold" data-predict={p.id} value={v} disabled={!!closed} onChange={(e) => predict(exp.id, circuit.id, p.id, e.target.value)} />
                </label>
              )}
            </li>
          );
        })}
      </ol>
      <div className="mt-5 flex flex-wrap gap-2">
        {closed || !list.length ? (
          <button className="cta w-full" onClick={() => goStage(exp.id, "do")}>
            {w("toBuild")}
          </button>
        ) : (
          <>
            <button className="cta w-full" disabled={!any} onClick={finish}>
              {w("keep")}
            </button>
            <button className="btn btn-ghost mx-auto" data-skip onClick={finish}>
              {w("skip")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- prepare ---------- */
/** the open circuit's question, or the circuits to choose from; everything else is a line that opens */
export function Prepare({ exp, circuits, circuit, open }: { exp: ExperimentDef; circuits: Circuit[]; circuit: Circuit | null; open: (c: Circuit) => void }) {
  const { w } = useW();
  const { t } = useT();
  const work = useWork(exp.id);
  const [list, setList] = useState(false);
  const asks = !!circuit && predictionsOf(exp, circuit.id).length > 0;
  const now = asks && !work.closed[circuit.id];
  const predict = circuit && <Predict key={circuit.id} exp={exp} circuit={circuit} />;
  if (!circuit)
    return (
      <>
        <Circuits exp={exp} circuits={circuits} open={open} />
        <div className="mt-5">
          <About exp={exp} />
        </div>
      </>
    );
  return (
    <>
      {now && (
        <section data-predict-now className="tile rise mb-4 p-5">
          {predict}
        </section>
      )}
      {!now && (
        <button className="cta mb-4 w-full" data-to-build onClick={() => goStage(exp.id, "do")}>
          {w("toBuild")} <On />
        </button>
      )}
      <About exp={exp}>
        {asks && !now && (
          <Fold title={w("predictions")} id="predictions">
            {predict}
          </Fold>
        )}
        <Fold title={t("circuits")} n={circuits.length} id="circuits" open={list} onToggle={(e) => setList(e.currentTarget.open)}>
          {list && <Circuits exp={exp} circuits={circuits} open={open} />}
        </Fold>
      </About>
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
    <dl className="space-y-1 rounded-2xl bg-[var(--color-wash)] p-3 text-[.78125rem] leading-relaxed">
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
    <details className="border-b border-[var(--color-edge)] last:border-0" data-compare>
      <summary className="cursor-pointer py-2">
        <span className="flex items-start justify-between gap-2 text-[.84375rem] font-medium">
          <bdi className="min-w-0">{name}</bdi>
          {verdict && <Verdict kind={verdict.kind} />}
        </span>
        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[.78125rem]">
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
const HUES = ["#3f79f0", "#ff6b1e", "#2aa58a"];
/** half a dial: the reading as a needle, theory as the bright band with its tolerance */
function Half({ row, name, i }: { row: Row; name: string; i: number }) {
  const { w } = useW();
  const v = parseNum(row.raw);
  const ref = row.ref.v;
  if (v === null || ref === undefined) return null;
  const end = 1.6 * Math.max(Math.abs(ref), Math.abs(v)) || 1;
  const deg = (q: number) => Math.min(172, Math.max(8, (Math.abs(q) / end) * 180));
  const span = Math.min(38, Math.max(9, ((Number.isFinite(row.ref.tol) ? row.ref.tol : 0) / end) * 180));
  const p = (a: number, r: number) => `${(100 - r * Math.cos((a * Math.PI) / 180)).toFixed(1)} ${(96 - r * Math.sin((a * Math.PI) / 180)).toFixed(1)}`;
  const arc = (a: number, b: number) => `M${p(a, 82)}A82 82 0 0 1 ${p(b, 82)}`;
  const at = deg(ref);
  return (
    <div className="half rise" data-half-dial style={{ "--i": i, "--hue": HUES[i] } as React.CSSProperties}>
      <svg viewBox="0 0 200 108" aria-hidden>
        <path d={arc(4, 176)} fill="none" stroke="rgb(22 23 29 / .1)" strokeWidth="14" strokeLinecap="round" />
        <path d={arc(Math.max(4, at - span), Math.min(176, at + span))} fill="none" stroke="var(--hue)" strokeWidth="18" strokeLinecap="round" />
        <g className="half-needle" style={{ "--turn": `${deg(v)}deg` } as React.CSSProperties}>
          <path d="M100 96H34" stroke="#16171d" strokeWidth="4" strokeLinecap="round" />
        </g>
        <circle cx="100" cy="96" r="8" fill="#16171d" />
      </svg>
      <bdi className="half-name">{name}</bdi>
      <b dir="ltr">{withU(row.raw.trim().replace("-", "−"), unitOf(row.table.id, row.c))}</b>
      <span>
        {w("theoryShort")} <bdi dir="ltr">{refText(row.ref)}</bdi>
      </span>
    </div>
  );
}
const FEW = 4;
export function Analyze({ exp, circuit, next, go, csv }: { exp: ExperimentDef; circuit: Circuit; next?: () => void; go: (stage: Stage, circuit?: string) => void; csv: () => void }) {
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
  const off = rows.some((r) => r.verdict?.kind === "differs");
  // what needs thought first
  const order = useMemo(() => [...rows].sort((a, b) => Number(b.verdict?.kind === "differs") - Number(a.verdict?.kind === "differs")), [rows]);
  const list = all ? rows : order.slice(0, FEW);
  const dials = theory ? rows.filter((r) => r.ref.v !== undefined && parseNum(r.raw) !== null).slice(0, 3) : [];
  const full = done(p);
  return (
    <div className="flex flex-col gap-3">
      <Duo as="h2" className="px-1 text-[1.7rem] leading-tight" data-result={!has ? "none" : !theory || !rows.length ? "have" : off ? "some" : good === rows.length ? "match" : "have"}>
        {w(!has ? "a_none" : !theory || !rows.length ? "a_have" : off ? "a_some" : good === rows.length ? "a_match" : "a_have")}
      </Duo>
      {noTheory && (
        <p className="tile p-4 text-[.84375rem] leading-relaxed" data-no-theory>
          {w("noTheory")}
        </p>
      )}
      {!theory && !noTheory && (
        <div className="tile p-4 text-[.84375rem] leading-relaxed" data-hidden-theory>
          {w("hidden")}
          <div className="mt-3 flex flex-wrap gap-2">
            {!has && (
              <button className="btn btn-primary" onClick={() => goStage(exp.id, "prepare")}>
                {w("toPredict")}
              </button>
            )}
            <button className="btn" onClick={() => closePrediction(exp.id, circuit.id)}>
              {w("showTheory")}
            </button>
          </div>
        </div>
      )}
      {dials.length > 0 && (
        <div className="halves" data-n={dials.length}>
          {dials.map((r, i) => (
            <Half key={`${r.table.id}${r.r},${r.c}`} row={r} i={i} name={`${colName(r.table, r.c, ar).replace(/ \(.*\)$/, "")} · ${rowName(r.table, r.r, ar)}`} />
          ))}
        </div>
      )}
      {full ? (
        <button className="cta w-full" data-seal-circuit onClick={() => useUi.setState({ done: { exp: exp.id, circuit: circuit.id } })}>
          {w("finishCircuit")} <On />
        </button>
      ) : null}
      <div className="flex flex-wrap justify-between gap-2">
        <button className="btn min-h-11" onClick={() => goStage(exp.id, "do")}>
          {w("s_do")}
        </button>
        {next && (
          <button className="btn min-h-11" data-next-circuit onClick={next}>
            {w("nextCircuit")}
          </button>
        )}
      </div>
      {has && (
        <section className="tile p-4" data-charts>
          <h3 className="sec !mt-0">{w("charts")}</h3>
          {!charts.length && <p className="text-[.8125rem] text-[var(--color-mute)]">{w("noCharts")}</p>}
          <div className="space-y-5">
            {charts.map((c) => (
              <Chart key={c.id} c={c} />
            ))}
          </div>
        </section>
      )}
      {theory && said.some((g) => g.given) && (
        <section className="tile p-4">
          <h3 className="sec !mt-0">{w("predictions")}</h3>
          <ul className="text-[.84375rem]">
            {said.map((g) => {
              const opts = predictionsOf(exp, circuit.id).find((q) => q.id === g.id)!.options;
              return (
                <li key={g.id} className="border-b border-[var(--color-edge)] py-2.5 last:border-0" data-guess={g.right === null ? "" : g.right ? "right" : "wrong"}>
                  <div className="font-medium">
                    <Rich s={g.q[lang]} /> {g.late && <span className="text-[.75rem] font-normal text-[var(--color-mute)]">({w("late")})</span>}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-[.78125rem]">
                    <span>
                      <span className="text-[var(--color-mute)]">{w("given")}</span> <bdi>{!g.given ? w("notGiven") : opts ? opts[Number(g.given)][lang] : withU(g.given, g.unit)}</bdi>
                    </span>
                    <span>
                      <span className="text-[var(--color-mute)]">{w("theoryIs")}</span> <bdi>{opts ? g.answer[lang] : withU(g.answer[lang], g.unit)}</bdi>
                    </span>
                    {g.right !== null && <span className={g.right ? "text-ok-ink" : "text-warn-ink"}>{w(g.right ? "matches" : "misses")}</span>}
                  </div>
                  {g.because && <div className="mt-0.5 text-[.78125rem] text-[var(--color-mute)]"><bdi><Rich s={g.because[lang]} /></bdi></div>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {theory && rows.length > 0 && (
        <section className="tile p-4">
          <h3 className="sec !mt-0">{w("comparison")}</h3>
          <p className="mb-1 text-[.8125rem] text-[var(--color-mute)]" data-summary>
            {w("summary", { a: good, b: rows.length })}
          </p>
          {list.map((r) => (
            <Line key={`${r.table.id}${r.r},${r.c}`} name={`${colName(r.table, r.c, ar)} · ${rowName(r.table, r.r, ar)}`} value={r.raw.trim().replace("-", "−")} unit={/^\s*o/i.test(r.raw) ? "" : unitOf(r.table.id, r.c)} ref_={r.ref} verdict={r.verdict} err={r.err} />
          ))}
          {rows.length > FEW && (
            <button className="btn mt-3" onClick={() => setAll(!all)}>
              {w(all ? "showFew" : "showAll")} ({rows.length})
            </button>
          )}
        </section>
      )}
      {derived.length > 0 && (
        <div className="tile px-4">
          <Fold title={w("calculations")} n={derived.length} id="calculations">
            {derived.map((d) => (
              <Calculation key={d.id} d={d} theory={theory} />
            ))}
          </Fold>
        </div>
      )}
      <Taken circuit={circuit} work={work} />
      <Explain exp={exp} />
      <Finish exp={exp} go={go} csv={csv} />
    </div>
  );
}

/* ---------- explain ---------- */
function Writing({ label, hint, value, set, id }: { label: React.ReactNode; hint: string; value: string; set: (v: string) => void; id: string }) {
  return (
    <label className="block text-[.875rem]">
      <span className="mb-1.5 block font-medium leading-relaxed">{label}</span>
      <textarea data-write={id} dir="auto" placeholder={hint} value={value} onChange={(e) => set(e.target.value)} />
    </label>
  );
}
function Explain({ exp }: { exp: ExperimentDef }) {
  const { lang, w } = useW();
  const work = useWork(exp.id);
  const qs = questionsOf(exp);
  const set = (p: (k: Work) => Partial<Work>) => st().setWork(exp.id, p);
  // the sheet's own questions stand open; what the app asks beside them is folded away
  const group = (sheet: boolean) => {
    const own = qs.filter((q) => q.sheet === sheet);
    return own.length ? (
      <Fold key={String(sheet)} title={w(sheet ? "sheetQs" : "guidedQs")} n={own.length} id={sheet ? "sheet" : "guided"} open={sheet || !qs.some((q) => q.sheet) || undefined}>
        <ol className="space-y-3">
          {own.map((q, i) => (
            <li key={q.key}>
              <Writing id={q.key} label={<Rich s={`${i + 1}. ${q.q[lang]}`} />} hint={w("answer")} value={work.answers[q.key] ?? ""} set={(v) => set((k) => ({ answers: { ...k.answers, [q.key]: v } }))} />
            </li>
          ))}
        </ol>
      </Fold>
    ) : null;
  };
  return (
    <section data-explain className="tile px-4">
      {group(true)}
      {group(false)}
    </section>
  );
}

/* ---------- finish ---------- */
export function Finish({ exp, go, csv }: { exp: ExperimentDef; go: (stage: Stage, circuit?: string) => void; csv: () => void }) {
  const { lang, w } = useW();
  const x = useCtx(exp.id);
  const work = useWork(exp.id);
  const [ask, setAsk] = useState(false);
  const left = useMemo(() => openItems(exp, x), [exp, x]);
  const any = started(exp, x);
  return (
    <section className="tile p-4">
      {work.finishedAt && (
        <p className={`mb-4 flex items-center gap-1.5 rounded-2xl p-3 text-[.8125rem] font-medium ${left.length ? "bg-warn/15 text-warn-ink" : "bg-[var(--color-ok)]/10 text-ok-ink"}`} data-finished={left.length ? "open" : "full"}>
          <Icon name={left.length ? "inspect" : "check"} size={16} />
          {w(left.length ? "finishedOpen" : "finished")} · <bdi>{new Date(work.finishedAt).toLocaleDateString(lang === "ar" ? "ar-IQ-u-nu-latn" : "en-GB")}</bdi>
          <button className="ms-auto" aria-label={w("d_exp", { n: exp.no })} onClick={() => useUi.setState({ done: { exp: exp.id, circuit: null } })}>
            <Seal at={work.finishedAt} ar={lang === "ar"} size={64} />
          </button>
        </p>
      )}
      {left.length ? (
        <Fold title={w("openWork")} n={left.length} id="open">
        <ul className="text-[.84375rem]" data-open-items={left.length}>
          {left.map((o) => (
            <li key={o.text.en}>
              <button className="flex min-h-[44px] w-full items-center justify-between gap-2 border-b border-[var(--color-edge)] py-1.5 text-start hover:bg-[var(--color-wash)] focus-visible:outline-2 focus-visible:outline-accent-ink" onClick={() => go(o.stage, o.circuit)}>
                <span>{o.text[lang]}</span>
                <Icon name={lang === "ar" ? "prev" : "next"} size={15} />
              </button>
            </li>
          ))}
        </ul>
        </Fold>
      ) : (
        <p className="text-[.8125rem] text-ok-ink">{w("allDone")}</p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn" data-csv onClick={csv} disabled={!any}>
          <Icon name="download" size={16} /> {w("dataCsv")}
        </button>
        {work.finishedAt ? (
          <button className="btn" onClick={() => st().setWork(exp.id, () => ({ finishedAt: null }))}>
            {w("reopen")}
          </button>
        ) : (
          <button className="btn" disabled={!any} title={any ? undefined : w("finishNone")} data-finish onClick={() => (st().setWork(exp.id, () => ({ finishedAt: Date.now() })), useUi.setState({ done: { exp: exp.id, circuit: null } }))}>
            <Icon name="check" size={16} /> {w(left.length ? "finishOpen" : "finish")}
          </button>
        )}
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
    </section>
  );
}
