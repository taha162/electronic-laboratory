"use client";
import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useBench } from "@/store/bench";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { colName, rowName, type Row } from "@/lab/evaluate";
import { drawingOf } from "@/lab/liveSchematic";
import { buildReport, verdictText, type CircuitReport, type Report } from "@/lab/report";
import { show, SOURCE_MARK, sourceKind } from "@/lab/results";
import { predictionsOf, STUDY } from "@/lab/study";
import { plainEq, REASONS, unitOf, withUnit, type Reason } from "@/lab/theory";
import type { Setup } from "@/lab/work";
import { Icon } from "../icons";
import { Sheet, U } from "../LiveSchematic";
import { Schematic } from "../Schematic";
import { Chart } from "./Chart";
import { Eq, Law, Rich } from "./Eq";
import { refText, withU } from "./hooks";
import { diffText } from "./stages";
import { useW } from "./words";

const CHART = 336;
const when = (t: number, ar: boolean) => new Date(t).toLocaleDateString(ar ? "ar-IQ-u-nu-latn" : "en-GB", { day: "numeric", month: "numeric", year: "numeric" });

/** the circuit exactly as it was wired when it was measured */
function Wiring({ setup, title }: { setup: Setup; title: string }) {
  const { g, letters } = useMemo(() => drawingOf(setup.snap, false), [setup]);
  const { x0, y0, x1, y1 } = g.box;
  const [w, h] = [(x1 - x0 + 2) * U, (y1 - y0 + 2) * U];
  return (
    <svg viewBox={`${(x0 - 1) * U} ${(y0 - 1) * U} ${w} ${h}`} role="img" aria-label={title} direction="ltr" style={{ width: Math.min(w * 1.6, 680), maxWidth: "100%", maxHeight: 560 }} className="mx-auto block">
      <Sheet g={g} letters={letters} plain />
    </svg>
  );
}

function Results({ c, r }: { c: CircuitReport; r: Report }) {
  const { lang, ar } = useW();
  return (
    <div className="r-results">
      {c.parts.map((p) => (
        <div key={p.table.id} className="r-table" data-wide={p.table.cols.length > 2 || undefined}>
          <h5>{p.table.title[lang]}</h5>
          <div className="r-scroll" dir="ltr">
            <table>
              <thead>
                <tr>
                  <th />
                  {p.table.cols.map((_, i) => (
                    <th key={i}>
                      <bdi>{withUnit(p.table.id, i, colName(p.table, i, ar))}</bdi>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.rows.map((i) => (
                  <tr key={i}>
                    <th scope="row">
                      <bdi>{rowName(p.table, i, ar)}</bdi>
                    </th>
                    {p.table.cols.map((_, k) => {
                      const v = r.x.raw(p.table.id, i, k).trim();
                      const real = v && r.modes[p.table.id]?.[i]?.[k] === "r";
                      return (
                        <td key={k}>
                          <bdi>{v.replace(/^-/, "−")}</bdi>
                          {v && (SOURCE_MARK[sourceKind(r.x.source(p.table.id, i, k))] || real) ? (
                            <sup>
                              {SOURCE_MARK[sourceKind(r.x.source(p.table.id, i, k))]}
                              {real ? "R" : ""}
                            </sup>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

function Compared({ rows, derived }: { rows: Row[]; derived: CircuitReport["derived"] }) {
  const { lang, ar, w } = useW();
  const line = (key: string, name: React.ReactNode, value: string, unit: string, ref: Row["ref"] | null, verdict: Row["verdict"], eq?: string) => (
    <tr key={key}>
      <th scope="row">
        <bdi>{name}</bdi>
      </th>
      <td>
        <bdi dir="ltr">{withU(value, unit)}</bdi>
      </td>
      <td>
        {ref ? (
          <bdi dir="ltr">
            {refText(ref)}
            {ref.v !== undefined && Number.isFinite(ref.tol) ? ` ± ${show(ref.tol, 2)}` : ""}
          </bdi>
        ) : (
          "—"
        )}
      </td>
      <td>
        <bdi dir="ltr">{verdict ? diffText(verdict, unit) || "—" : "—"}</bdi>
      </td>
      <td>{verdict ? verdictText(verdict.kind)[lang] : "—"}</td>
      <td className="r-eq">
        <Law s={eq ?? ref?.eq ?? ""} />
      </td>
    </tr>
  );
  if (!rows.length && !derived.length) return null;
  return (
    <div className="r-table">
      <h5>{w("r_errors")}</h5>
      <div className="r-scroll">
        <table>
          <thead>
            <tr>
              <th>{w("r_value")}</th>
              <th>{w("measured")}</th>
              <th>{w("theoryIs")}</th>
              <th>{w("difference")}</th>
              <th>{w("r_verdict")}</th>
              <th>{w("equation")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((q) => line(`${q.table.id}${q.r},${q.c}`, `${colName(q.table, q.c, ar)} · ${rowName(q.table, q.r, ar)}`, q.raw.trim().replace(/^-/, "−"), /^\s*o/i.test(q.raw) ? "" : unitOf(q.table.id, q.c), q.ref, q.verdict))}
            {derived.map((d) => line(d.id, plainEq(d.title[lang]), show(d.value!), d.unit, d.ref, d.verdict, d.eq))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CircuitPart({ c, r, n }: { c: CircuitReport; r: Report; n: number }) {
  const { lang, w } = useW();
  const any = c.progress.have > 0 || c.progress.wave;
  const said = c.guesses.filter((g) => g.given);
  return (
    <section className={any || c.setups.length ? "r-circuit" : "r-none"} data-report-circuit={c.id}>
      <h3>
        {n}. {c.title[lang]} {!c.done && <span className="r-tag">{w("r_incomplete")}</span>}
      </h3>
      {!any && !c.setups.length ? (
        <p>{w("r_notDone")}</p>
      ) : (
        <>
          <figure>
            <Schematic fig={c.draw} className="mx-auto h-44 w-full" title={c.title[lang]} />
            <figcaption>
              {w("r_diagram")}
              {c.note ? ` · ${c.note[lang]}` : ""}
            </figcaption>
          </figure>
          {!c.setups.length && <p className="r-mute">{w("r_noWiring")}</p>}
          {c.setups.map((q) => (
            <div key={q.step} className="r-setup">
              <figure>
                <Wiring setup={q.setup} title={`${w("r_wiring")}: ${q.title[lang]}`} />
                <figcaption>
                  {w("r_wiring")}: {q.title[lang]}
                  {q.shown ? ` (${w(q.shown === "all" ? "r_shown" : "r_shownSome")})` : ""}
                </figcaption>
              </figure>
              <p className="r-settings">
                <b>{w("r_settings")}: </b>
                {q.settings.map((s, i) => (
                  <span key={i}>
                    {i ? " · " : ""}
                    <bdi>{s.name[lang]}</bdi>: <bdi>{s.value[lang]}</bdi>
                  </span>
                ))}
              </p>
            </div>
          ))}
          {said.length > 0 && (
            <div>
              <h5>{w("predictions")}</h5>
              <ul>
                {said.map((g) => {
                  const o = predictionsOf(r.exp, c.id).find((p) => p.id === g.id)!.options;
                  return (
                    <li key={g.id}>
                      <Rich s={g.q[lang]} /> — <bdi>{o ? o[Number(g.given)][lang] : withU(g.given, g.unit)}</bdi>
                      {g.late ? ` (${w("late")})` : ""}; {w("theoryIs")}: <bdi>{o ? g.answer[lang] : withU(g.answer[lang], g.unit)}</bdi>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <Results c={c} r={r} />
          {c.charts.length > 0 && (
            <div className="r-charts">
              {c.charts.map((q) => (
                <Chart key={q.id} c={q} width={CHART} />
              ))}
            </div>
          )}
          <Compared rows={c.rows} derived={c.derived} />
        </>
      )}
    </section>
  );
}

const CSS = `
#lab-report{position:fixed;inset:0;z-index:80;overflow:auto;background:var(--table-c);color:var(--color-ink);-webkit-user-select:text;user-select:text;overscroll-behavior:contain}
#lab-report .r-bar{position:sticky;top:0;z-index:2;display:flex;gap:.5rem;align-items:center;justify-content:space-between;padding:.5rem .75rem;padding-top:max(.5rem,env(safe-area-inset-top));background:var(--color-panel);border-bottom:1px solid var(--color-edge)}
#lab-report .r-page{max-width:800px;margin:1rem auto 2rem;padding:2.4rem clamp(1rem,5vw,3rem);background:#fff;color:#111820;font-size:.84375rem;line-height:1.7}
#lab-report header{text-align:center;border-bottom:2px solid #111820;padding-bottom:1rem;margin-bottom:1.2rem}
#lab-report h1{font-size:1.35rem;font-weight:700;margin:.7rem 0 .2rem;line-height:1.4}
#lab-report h2{font-size:1.08rem;font-weight:700;margin:1.6rem 0 .5rem;border-bottom:1px solid #b8bec7;padding-bottom:.2rem}
#lab-report h3{font-size:.98rem;font-weight:700;margin:1.4rem 0 .5rem}
#lab-report .r-none{margin:.35rem 0}
#lab-report .r-none h3,#lab-report .r-none p{display:inline;margin:0}
#lab-report .r-none p{color:#4b5563;font-size:.75rem;margin-inline-start:.4rem}
#lab-report h5{font-size:.82rem;font-weight:700;margin:.8rem 0 .3rem}
#lab-report ul{list-style:disc;padding-inline-start:1.3rem}
#lab-report ol{list-style:decimal;padding-inline-start:1.3rem}
#lab-report figure{margin:.4rem 0}
#lab-report figcaption{text-align:center;font-size:.71875rem;color:#4b5563}
#lab-report .chart figcaption{color:#111820;text-align:start;font-size:.75rem}
#lab-report .r-mute{color:#4b5563;font-size:.75rem}
#lab-report .r-settings{font-size:.71875rem;line-height:1.6}
#lab-report .r-tag{display:inline-block;border:1px solid #8a4a00;color:#8a4a00;border-radius:4px;padding:0 .4rem;font-size:.6875rem;font-weight:600;margin-inline-start:.4rem;vertical-align:middle}
#lab-report .r-scroll{overflow-x:auto}
#lab-report table{width:100%;border-collapse:collapse;font-size:.71875rem;line-height:1.45}
#lab-report th,#lab-report td{border:1px solid #8d95a1;padding:.18rem .4rem;text-align:center;font-variant-numeric:tabular-nums}
#lab-report thead th{background:#eef0f3;font-weight:600}
#lab-report tbody th{font-weight:500;text-align:start}
#lab-report td sup{color:#4b5563;margin-inline-start:.15rem}
#lab-report .r-results{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));column-gap:1.2rem;align-items:start}
#lab-report .r-results>[data-wide]{grid-column:1/-1}
#lab-report td>bdi[dir]{white-space:nowrap}
#lab-report .r-eq{text-align:start;font-size:.65625rem}
#lab-report .r-charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:1rem;margin:.8rem 0}
#lab-report .r-written{white-space:pre-wrap}
#lab-report .r-who{display:flex;flex-wrap:wrap;justify-content:center;gap:.1rem 1.4rem;margin-top:.6rem;font-size:.8125rem}
@media (max-width:560px){#lab-report .r-page{margin:0;padding:1.2rem 1rem 3rem}}
@page{size:A4;margin:13mm}
@media print{
html{font-size:100%!important}
html,body{height:auto!important;overflow:visible!important;background:#fff!important}
body>*:not(#lab-report){display:none!important}
#lab-report{position:static;overflow:visible;background:#fff}
#lab-report .r-bar{display:none}
#lab-report .r-page{max-width:none;margin:0;padding:0;font-size:10.5pt;line-height:1.55}
#lab-report table{font-size:8.5pt}
#lab-report .r-results{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));column-gap:1.2rem;align-items:start}
#lab-report .r-results>[data-wide]{grid-column:1/-1}
#lab-report td>bdi[dir]{white-space:nowrap}
#lab-report .r-eq{font-size:8pt}
#lab-report .r-scroll{overflow:visible}
#lab-report .r-charts,#lab-report .r-results{grid-template-columns:1fr 1fr}
#lab-report h2,#lab-report h3,#lab-report h5{break-after:avoid}
#lab-report figure,#lab-report tr,#lab-report .r-setup{break-inside:avoid}
#lab-report thead{display:table-header-group}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}`;

export function ReportView({ id, close, csv }: { id: string; close: () => void; csv: () => void }) {
  const { lang, ar, w } = useW();
  const s = useBench.getState();
  const exp = EXPERIMENT_BY_ID[id];
  const r = useMemo(() => buildReport(exp, { results: s.results[id], modes: s.resultModes[id], sources: s.resultSources[id], work: s.work[id] }), [id]);
  const student = s.student;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      back?.focus?.();
    };
  }, []);
  const study = STUDY[id];
  const none = <span className="r-tag !ms-0">{w("r_notWritten")}</span>;
  const times = r.circuits.flatMap((c) => c.setups.map((q) => q.setup.at)).filter((t) => t > 1e12);
  // the reasons behind the values that differ first, then the rest, each once
  const reasons = useMemo(() => {
    const n = new Map<Reason, number>();
    for (const c of r.circuits) for (const q of c.rows) if (q.verdict) for (const k of q.ref.why) n.set(k, (n.get(k) ?? 0) + (q.verdict.kind === "differs" ? 100 : 1));
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [r]);
  const all = r.circuits.flatMap((c) => c.rows).filter((q) => q.verdict);
  const count = (k: string) => all.filter((q) => q.verdict!.kind === k).length;
  const who = (["name", "group", "partners", "date"] as const).filter((k) => student[k].trim());
  const title = `${w("r_report")} ${exp.no}`;
  const print = () => {
    // the browser offers the page's title as the file name
    const old = document.title;
    document.title = `${ar ? "تقرير التجربة" : "Report, experiment"} ${exp.no}`;
    window.print();
    document.title = old;
  };
  return createPortal(
    <div id="lab-report" ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} dir={ar ? "rtl" : "ltr"} lang={lang} className="outline-none">
      <style>{CSS}</style>
      <div className="r-bar">
        <button className="btn" onClick={close} data-close-report>
          <Icon name="close" size={16} /> {ar ? "إغلاق" : "Close"}
        </button>
        <span className="flex gap-2">
          <button className="btn" onClick={csv} disabled={!r.started}>
            <Icon name="download" size={16} /> {w("csv")}
          </button>
          <button className="btn btn-primary" onClick={print}>
            {w("print")}
          </button>
        </span>
      </div>
      <article className="r-page lit">
        <header>
          <div>{w("r_university")}</div>
          <div>{w("r_college")}</div>
          <div>{w("r_lab")}</div>
          <h1>
            {ar ? "التجربة" : "Experiment"} {exp.no}: {exp.title[lang]}
          </h1>
          <div>{w("r_report")}</div>
          {who.length > 0 && (
            <div className="r-who" data-who>
              {who.map((k) => (
                <span key={k}>
                  <b>{w(k)}:</b> <bdi>{student[k]}</bdi>
                </span>
              ))}
            </div>
          )}
          <p className="r-mute" style={{ marginTop: ".5rem" }}>
            {w("r_virtual")}
            {times.length > 0 && (
              <>
                {" "}
                {ar ? "تواريخ القراءات:" : "Readings taken:"} <bdi>{[...new Set([when(Math.min(...times), ar), when(Math.max(...times), ar)])].join(" – ")}</bdi>
              </>
            )}
          </p>
        </header>

        <h2>{w("r_objective")}</h2>
        <p>{exp.objective[lang]}</p>
        <h2>{w("theory")}</h2>
        {study.theory.map((p) => (
          <p key={p.en}>
            <Rich s={p[lang]} />
          </p>
        ))}
        <ul style={{ marginTop: ".5rem" }}>
          {study.eqs.map((e) => (
            <li key={e.f}>
              <Eq s={e.f} /> — <Rich s={e.means[lang]} />
            </li>
          ))}
        </ul>

        <h2>{w("r_circuits")}</h2>
        <p className="r-mute">
          ✎ {w("byHand")} · ƒ {w("byCalc")} · T {w("byTheory")} · R {w("byReal")} · {w("plain")} · {w("r_empty")}
        </p>
        {r.taken.teach + r.taken.real > 0 && <p className="r-mute">{w("r_taken", { a: r.taken.teach, b: r.taken.real })}</p>}
        {r.circuits.map((c, i) => (
          <CircuitPart key={c.id} c={c} r={r} n={i + 1} />
        ))}
        {r.shared.length > 0 && (
          <>
            <h3>{w("r_shared")}</h3>
            <div className="r-charts">
              {r.shared.map((q) => (
                <Chart key={q.id} c={q} width={CHART} />
              ))}
            </div>
          </>
        )}

        <h2>{w("r_analysis")}</h2>
        {all.length ? (
          <>
            <p>
              {w("within")}: {count("within")} · {w("differs")}: {count("differs")} · {w("unresolved")}: {count("unresolved")}
            </p>
            <p className="r-mute">{w("r_analysisNote")}</p>
            <ul>
              {reasons.map((k) => (
                <li key={k}>
                  <Rich s={REASONS[k][lang]} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{w("nothingYet")}</p>
        )}

        <h2>{w("discussion")}</h2>
        {r.discussion ? <p className="r-written" dir="auto">{r.discussion}</p> : none}

        <h2>{w("r_questions")}</h2>
        {[true, false].map((sheet) => {
          const qs = r.questions.filter((q) => q.sheet === sheet);
          return (
            qs.length > 0 && (
              <div key={String(sheet)}>
                <h5>
                  {w(sheet ? "sheetQs" : "guidedQs")}
                  {!sheet && ` — ${w("guidedNote")}`}
                </h5>
                <ol>
                  {qs.map((q) => (
                    <li key={q.key} style={{ marginBottom: ".5rem" }}>
                      <b className="!font-medium">
                        <Rich s={q.q[lang]} />
                      </b>
                      {q.answer ? (
                        <p className="r-written" dir="auto">
                          {q.answer}
                        </p>
                      ) : (
                        <div>{none}</div>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )
          );
        })}

        <h2>{w("conclusion")}</h2>
        {r.conclusion ? <p className="r-written" dir="auto">{r.conclusion}</p> : none}

        <h2>{w("openWork")}</h2>
        {r.open.length ? (
          <ul data-report-open={r.open.length}>
            {r.open.map((o) => (
              <li key={o.text.en}>{o.text[lang]}</li>
            ))}
          </ul>
        ) : (
          <p>{w("allDone")}</p>
        )}
      </article>
    </div>,
    document.body,
  );
}
