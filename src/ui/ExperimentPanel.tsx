"use client";
import { Icon } from "./icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { useBench } from "@/store/bench";
import { readDvm, useSim } from "@/lab/simController";
import { getFrame } from "@/scope/scopeState";
import { EXPERIMENTS, EXPERIMENT_BY_ID, effectiveStep, type TableDef } from "@/lab/experiments";
import { applyStep, checkStep, type CheckResult } from "@/lab/experimentActions";
import { getModule } from "@/lab/modules";
import { circuitsOf } from "@/lab/circuits";
import { Schematic } from "./Schematic";
import { useT } from "./i18n";
import { useUi } from "./uiState";

function Panel({ children, onClose, title, scrollKey }: { children: React.ReactNode; onClose: () => void; title: string; scrollKey?: string }) {
  const body = useRef<HTMLDivElement>(null);
  const { t } = useT();
  // a new page of the panel (another experiment or circuit) opens at its top
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [scrollKey]);
  return (
    <aside className="glass sheet-in pointer-events-auto absolute end-3 top-[var(--top-h,4.4rem)] bottom-[7.9rem] sm:bottom-[calc(var(--dock-h,4.4rem)+0.8rem)] z-20 [@media(max-height:519px)]:top-2 [@media(max-height:519px)]:bottom-2 [@media(max-height:519px)]:z-30 flex w-[min(30rem,calc(100vw-1.5rem))] flex-col rounded-[1.25rem]">
      <header className="flex items-center justify-between gap-2 border-b border-[var(--color-edge)] py-2.5 pe-2.5 ps-4 [@media(max-height:519px)]:py-0.5">
        <h2 className="silk truncate">{title}</h2>
        <button className="btn btn-ghost icon-btn !rounded-full" onClick={onClose} aria-label={t("close")}>
          <Icon name="close" />
        </button>
      </header>
      <div ref={body} className="scroll-thin flex-1 overflow-y-auto px-4 py-3">
        {children}
      </div>
    </aside>
  );
}
export { Panel };

/** live readings that can be dropped into a table cell */
function useReadingChips() {
  const r = useSim((s) => s.readings);
  useSim((s) => s.version);
  useBench((s) => s.scope);
  const ch = getFrame().meas; // what the scope itself measures, with its coupling
  const on = useBench.getState().scope.ch;
  const dmmMode = useBench((s) => s.dmmMode);
  const dmm2Mode = useBench((s) => s.dmm2Mode ?? "dca");
  const knobs = useBench((s) => s.knobs);
  const power = useBench((s) => s.power);
  const failed = useSim((s) => s.error !== null);
  const f = (x: number, d = 3) => (Number.isFinite(x) ? (+x.toFixed(d)).toString() : "");
  const chips: { k: string; v: string }[] = [];
  if (failed) return chips; // nothing on the instruments is a reading
  if (dmmMode !== "off" && r.dmm.value !== null) chips.push({ k: `DMM 1 ${r.dmm.unit}`, v: r.dmm.text });
  if (dmm2Mode !== "off" && r.dmm2.value !== null) chips.push({ k: `DMM 2 ${r.dmm2.unit}`, v: r.dmm2.text });
  const d = readDvm(r, knobs, power);
  if (d.text) chips.push({ k: `DC meter ${d.unit}`, v: d.text });
  // a needle against its stop is not a reading
  if (r.meters.m2 >= 0 && r.meters.m2 <= 100) chips.push({ k: "mA meter", v: f(r.meters.m2, 1) });
  ch.forEach((m, i) => {
    if (!m || !on[i].on) return;
    chips.push({ k: `CH${i + 1} Vpp`, v: f(m.vpp) });
    chips.push({ k: `CH${i + 1} max`, v: f(m.max) });
    chips.push({ k: `CH${i + 1} min`, v: f(m.min) });
    chips.push({ k: `CH${i + 1} avg`, v: f(m.mean) });
    if (m.freq > 0) chips.push({ k: `CH${i + 1} f`, v: f(m.freq, 1) });
  });
  return chips;
}

function MiniChart({ table, data, ar }: { table: TableDef; data: string[][]; ar: boolean }) {
  // Either x=column 0 / y=column 1, or (numeric column headers) one series per row
  const num = (s: string | undefined) => (s === undefined || s.trim() === "" ? NaN : parseFloat(s));
  const headNumeric = table.cols.every((c) => !isNaN(parseFloat(c)));
  const series: { name: string; pts: [number, number][] }[] = [];
  if (headNumeric) {
    table.rows.forEach((r, ri) => {
      const pts = table.cols.map((c, ci) => [parseFloat(c), num(data[ri]?.[ci])] as [number, number]).filter((p) => !isNaN(p[1]));
      if (pts.length) series.push({ name: (ar && table.rowsAr?.[ri]) || r, pts });
    });
  } else {
    const pts = table.rows
      .map((r, ri) => {
        const x = !isNaN(num(data[ri]?.[0])) ? num(data[ri]?.[0]) : parseFloat(r);
        return [x, num(data[ri]?.[1])] as [number, number];
      })
      .filter((p) => !isNaN(p[0]) && !isNaN(p[1]));
    if (pts.length) series.push({ name: (ar && table.colsAr?.[1]) || table.cols[1], pts });
  }
  if (!series.length) return <div className="py-3 text-xs text-[var(--color-mute)]">—</div>;
  const all = series.flatMap((s) => s.pts);
  const [x0, x1] = [Math.min(0, ...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  const [y0, y1] = [Math.min(0, ...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  const W = 420,
    H = 200,
    pad = 30;
  const sx = (x: number) => pad + ((x - x0) / (x1 - x0 || 1)) * (W - pad - 10);
  const sy = (y: number) => H - pad - ((y - y0) / (y1 - y0 || 1)) * (H - pad - 10);
  const palette = ["#f7e521", "#3fb4d8", "#d3a94e", "#58e08e", "#ff6a5c", "#c08bff", "#eef0ea", "#e0884a"];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full rounded-xl bg-[var(--color-lcd)]" direction="ltr">
      <line x1={pad} y1={sy(0)} x2={W - 10} y2={sy(0)} stroke="#667" />
      <line x1={sx(0)} y1={10} x2={sx(0)} y2={H - pad} stroke="#667" />
      <text x={W - 12} y={H - 8} fontSize="10" fill="#9aa4b2" textAnchor="end">
        {x1.toPrecision(3)}
      </text>
      <text x={pad + 2} y={16} fontSize="10" fill="#9aa4b2">
        {y1.toPrecision(3)}
      </text>
      {series.map((s, i) => (
        <g key={i}>
          <polyline
            fill="none"
            stroke={palette[i % palette.length]}
            strokeWidth="1.8"
            points={[...s.pts].sort((a, b) => a[0] - b[0]).map((p) => `${sx(p[0])},${sy(p[1])}`).join(" ")}
          />
          {s.pts.map((p, k) => (
            <circle key={k} cx={sx(p[0])} cy={sy(p[1])} r="2.5" fill={palette[i % palette.length]} />
          ))}
          <text x={W - 14} y={22 + i * 12} fontSize="9" fill={palette[i % palette.length]} textAnchor="end">
            {s.name}
          </text>
        </g>
      ))}
    </svg>
  );
}

const EMPTY_TABLE: string[][] = [];

function ResultsTable({ expId, table }: { expId: string; table: TableDef }) {
  const { lang, t } = useT();
  const data = useBench((s) => s.results[expId]?.[table.id] ?? EMPTY_TABLE);
  // each value keeps the mode it was recorded in, whatever the mode is now
  const modes = useBench((s) => s.resultModes[expId]?.[table.id] ?? EMPTY_TABLE);
  const anyReal = data.some((r, ri) => r?.some((v, ci) => v && modes[ri]?.[ci] === "r"));
  const [focus, setFocus] = useState<[number, number] | null>(null);
  const [showPlot, setShowPlot] = useState(false);
  const chips = useReadingChips();
  const setCell = useBench.getState().setCell;
  return (
    <div className="mb-4">
      <div className="mb-1 flex items-center justify-between">
        <div className="text-xs font-semibold">{table.title[lang]}</div>
        <button className="btn !py-1 !text-[11px]" data-on={showPlot} onClick={() => setShowPlot(!showPlot)}>
          <Icon name="chart" size={16} /> {t("plot")}
        </button>
      </div>
      <div className="scroll-thin overflow-x-auto" dir="ltr">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              <th className="border border-[var(--color-edge)] bg-[var(--color-wash)] px-1 py-1" />
              {table.cols.map((c, ci) => (
                <th key={ci} className="border border-[var(--color-edge)] bg-[var(--color-wash)] px-1 py-1 font-medium">
                  {(lang === "ar" && table.colsAr?.[ci]) || c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, ri) => (
              <tr key={ri}>
                <td className="border border-[var(--color-edge)] bg-[var(--color-wash)] px-1.5 py-1 whitespace-nowrap">{(lang === "ar" && table.rowsAr?.[ri]) || r}</td>
                {table.cols.map((c, ci) => (
                  <td key={ci} className="relative border border-[var(--color-edge)] p-0" title={data[ri]?.[ci] && modes[ri]?.[ci] ? t(modes[ri][ci] === "r" ? "takenIn" : "takenInT") : undefined}>
                    {data[ri]?.[ci] && modes[ri]?.[ci] === "r" && (
                      <span aria-hidden className="pointer-events-none absolute end-0.5 top-0 text-[8.5px] font-bold leading-none text-[#a85a00]" data-taken="real">
                        R
                      </span>
                    )}
                    <input
                      aria-label={`${data[ri]?.[ci] && modes[ri]?.[ci] === "r" ? `${t("takenIn")} · ` : ""}${(lang === "ar" && table.rowsAr?.[ri]) || r} · ${(lang === "ar" && table.colsAr?.[ci]) || c}`}
                      className="w-full min-w-[3.4rem] !rounded-none !border-0 !bg-transparent text-center font-mono focus:!bg-[rgba(28,95,212,0.1)]"
                      value={data[ri]?.[ci] ?? ""}
                      onFocus={() => setFocus([ri, ci])}
                      onChange={(e) => setCell(expId, table.id, ri, ci, e.target.value)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {anyReal && (
        <p className="mt-1 text-[11px] text-[var(--color-mute)]">
          <b className="text-[#a85a00]">R</b> = {t("takenIn")}
        </p>
      )}
      {focus && (
        <div className="mt-1.5 flex flex-wrap gap-1" title={t("capture")}>
          {chips.map((c) => (
            <button
              key={c.k}
              className="chip hover:bg-[#e3e6e1]"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setCell(expId, table.id, focus[0], focus[1], c.v);
                const nextCol = focus[1] + 1 < table.cols.length ? [focus[0], focus[1] + 1] : [focus[0] + 1, 0];
                setFocus(nextCol as [number, number]);
              }}
            >
              <span className="text-[var(--color-mute)]">{c.k}</span> {c.v}
            </button>
          ))}
        </div>
      )}
      {showPlot && <MiniChart table={table} data={data} ar={lang === "ar"} />}
    </div>
  );
}

/** "1 step", "2 steps" … with the Arabic dual and plural forms */
function stepCount(n: number, lang: "en" | "ar") {
  if (lang === "en") return n === 1 ? "1 step" : `${n} steps`;
  if (n === 1) return "خطوة واحدة";
  if (n === 2) return "خطوتان";
  return n <= 10 ? `${n} خطوات` : `${n} خطوة`;
}

function GuideToggle() {
  const { t } = useT();
  const guide = useUi((s) => s.guide);
  return (
    <button className="btn" data-on={guide} title={t("guideTip")} onClick={() => useUi.getState().setGuide(!guide)}>
      <Icon name="target" size={16} /> {t("guide")}
    </button>
  );
}

export function ExperimentPanel() {
  const { t, lang } = useT();
  const expId = useBench((s) => s.experimentId);
  const stepIdx = useBench((s) => s.step);
  const moduleId = useBench((s) => s.moduleId);
  const circuitId = useUi((s) => s.circuit);
  const setCircuit = useUi.getState().setCircuit;
  const st = useBench.getState();
  const [check, setCheck] = useState<CheckResult | null>(null);
  const exp = expId ? EXPERIMENT_BY_ID[expId] : null;
  const circuits = useMemo(() => (exp ? circuitsOf(exp) : []), [exp]);
  const circuit = circuits.find((c) => c.id === circuitId) ?? null;
  // the steps on show: those of the open circuit, or all of them for an experiment without cards
  const list = useMemo(() => (circuit ? circuit.idx : exp ? exp.steps.map((_, i) => i) : []), [circuit, exp]);
  const cur = list.includes(stepIdx) ? stepIdx : list[0] ?? 0;
  const pos = list.indexOf(cur);
  const step = exp?.steps[Math.min(cur, exp.steps.length - 1)];
  const eff = exp ? effectiveStep(exp, cur) : null;
  const stepModule = eff?.module ?? exp?.module ?? "";
  const showCards = !!exp && circuits.length > 0 && !circuit;
  const shownTables = !exp ? [] : circuit ? exp.tables.filter((tb) => circuit.tables?.includes(tb.id)) : exp.tables;
  const title = useMemo(() => (exp ? `${lang === "ar" ? "التجربة" : "Experiment"} ${exp.no} — ${exp.title[lang]}` : t("experiments")), [exp, lang, t]);

  // keep the bench's step inside the open circuit (the wiring guide follows it)
  useEffect(() => {
    if (circuit && list.length && !list.includes(stepIdx)) st.setStep(list[0]);
  }, [circuit, list, stepIdx]);

  const go = (i: number) => (st.setStep(i), setCheck(null));
  const openCircuit = (c: (typeof circuits)[number]) => {
    setCircuit(c.id);
    if (!c.idx.includes(stepIdx) && c.idx.length) st.setStep(c.idx[0]);
    setCheck(null);
  };
  const nextCircuit = circuit ? circuits[circuits.findIndex((c) => c.id === circuit.id) + 1] : undefined;

  const moduleBanner = (mod: string, key: "needModule" | "needModuleStep") =>
    moduleId !== mod && (
      <div className="mb-3 flex items-center justify-between rounded-lg border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 p-2 text-xs">
        <span>
          {t(key)} {getModule(mod).code}
        </span>
        <button className="btn !py-1" onClick={() => st.setModule(mod)}>
          {t("insertModule")}
        </button>
      </div>
    );

  const questions = exp?.questions && (
    <>
      <h3 className="mt-2 mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-mute)]">{t("questions")}</h3>
      <ol className="list-decimal ps-5 text-xs leading-relaxed">
        {exp.questions.map((q, i) => (
          <li key={i}>{q[lang]}</li>
        ))}
      </ol>
    </>
  );

  return (
    <Panel title={title} onClose={() => st.setPanel("none")} scrollKey={`${expId ?? ""}/${circuitId ?? ""}`}>
      {!exp && (
        <div className="flex flex-col gap-2">
          {EXPERIMENTS.map((e) => (
            <button
              key={e.id}
              className="group flex items-start gap-3 rounded-xl border border-[var(--color-edge)] bg-white p-3 text-start transition-colors hover:border-[var(--color-accent)]/40 hover:bg-[var(--color-wash)]"
              onClick={() => {
                st.setExperiment(e.id);
                setCircuit(null);
                if (useBench.getState().moduleId !== e.module) st.setModule(e.module);
                setCheck(null);
              }}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--color-ink)] font-mono text-sm font-semibold text-white">{e.no}</span>
              <span>
                <span className="block text-sm font-medium">{e.title[lang]}</span>
                <span className="mt-0.5 block text-[11px] text-[var(--color-mute)]">{getModule(e.module).code} · {e.objective[lang]}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {/* the experiment's circuits as cards */}
      {exp && showCards && (
        <div>
          <button className="btn mb-3 !py-1 !text-[11px]" onClick={() => (st.setExperiment(null), setCircuit(null))}>
            <Icon name={lang === "ar" ? "next" : "prev"} size={16} /> {t("experiments")}
          </button>
          <p className="mb-3 text-xs leading-relaxed text-[var(--color-mute)]">
            <b className="text-[var(--color-ink)]">{t("objective")}: </b>
            {exp.objective[lang]}
          </p>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-mute)]">
            {t("circuits")} ({circuits.length})
          </h3>
          <p className="mb-2 text-[11px] text-[var(--color-mute)]">{t("circuitsHint")}</p>
          <div className="grid grid-cols-2 gap-2">
            {circuits.map((c) => (
              <button
                key={c.id}
                data-card={c.id}
                data-steps={c.idx.join(" ")}
                className="group flex flex-col overflow-hidden rounded-xl border border-[var(--color-edge)] bg-white text-start transition-colors hover:border-[var(--color-accent)]/50"
                onClick={() => openCircuit(c)}
              >
                <span className="flex h-28 w-full items-center justify-center border-b border-[var(--color-edge)] bg-white p-1.5">
                  <Schematic fig={c.draw} className="h-full w-full" title={c.title[lang]} />
                </span>
                <span className="flex flex-1 flex-col p-2">
                  <span className="text-[12.5px] font-medium leading-snug">{c.title[lang]}</span>
                  {c.note && <span className="mt-0.5 text-[10.5px] leading-snug text-[var(--color-mute)]">{c.note[lang]}</span>}
                  <span className="mt-auto pt-1.5 text-[10.5px] font-medium text-[var(--color-accent)]">
                    {stepCount(c.idx.length, lang)}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <div className="mt-3">{questions}</div>
        </div>
      )}

      {/* one circuit and its steps (or, for an experiment without cards, all the steps) */}
      {exp && !showCards && step && (
        <div>
          {circuit ? (
            <>
              <button className="btn mb-3 !py-1 !text-[11px]" onClick={() => (setCircuit(null), setCheck(null))}>
                <Icon name={lang === "ar" ? "next" : "prev"} size={16} /> {t("backToCircuits")}
              </button>
              <div className="mb-1 text-sm font-semibold">{circuit.title[lang]}</div>
              {circuit.note && <div className="mb-2 text-[11px] text-[var(--color-mute)]">{circuit.note[lang]}</div>}
              <div className="mb-3 rounded-xl border border-[var(--color-edge)] bg-white p-2">
                <Schematic fig={circuit.draw} className="mx-auto max-h-64 w-full" title={circuit.title[lang]} />
              </div>
              {moduleBanner(stepModule, stepModule === exp.module ? "needModule" : "needModuleStep")}
            </>
          ) : (
            <>
              <button className="btn mb-3 !py-1 !text-[11px]" onClick={() => st.setExperiment(null)}>
                <Icon name={lang === "ar" ? "next" : "prev"} size={16} /> {t("experiments")}
              </button>
              <p className="mb-3 text-xs leading-relaxed text-[var(--color-mute)]">
                <b className="text-[var(--color-ink)]">{t("objective")}: </b>
                {exp.objective[lang]}
              </p>
              {moduleBanner(stepModule, stepModule === exp.module ? "needModule" : "needModuleStep")}
            </>
          )}
          {/* steps */}
          {list.length > 1 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {list.map((i, k) => (
                <button key={i} className="btn !px-2 !py-1 !text-[11px]" data-on={i === cur} onClick={() => go(i)}>
                  {k + 1}
                </button>
              ))}
            </div>
          )}
          <div className="rounded-xl border border-[var(--color-edge)] bg-white p-3 shadow-[0_1px_2px_rgba(20,30,40,0.05)]">
            <div className="mb-1.5 text-sm font-semibold">
              {t("step")} {pos + 1}: {step.title[lang]}
            </div>
            <p className="text-[13px] leading-relaxed">{step.text[lang]}</p>
            {step.expect && (
              <p className="mt-2 text-xs text-[var(--color-ok)]">
                <b>{t("expect")}:</b> {step.expect[lang]}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(step.wires || step.leads || step.knobs || step.parts) && (
                <button className="btn" onClick={() => (applyStep(stepModule, eff!), setCheck(null))}>
                  <Icon name="plug" size={16} /> {t("autowire")}
                </button>
              )}
              {(step.wires || step.leads || step.parts) && (
                <button className="btn" onClick={() => setCheck(checkStep(stepModule, eff!))}>
                  <Icon name="check" size={16} /> {t("check")}
                </button>
              )}
              {(step.wires || step.leads || step.parts) && <GuideToggle />}
            </div>
            {check && (
              <div className={`mt-2 rounded-lg p-2 text-xs ${check.ok ? "bg-[var(--color-ok)]/10 text-[var(--color-ok)]" : "bg-[var(--color-bad)]/10 text-[var(--color-bad)]"}`}>
                {check.ok ? (
                  t("allGood")
                ) : (
                  <>
                    <b>{t("missing")}:</b>
                    <ul className="mt-1 list-disc ps-4" dir="ltr">
                      {check.missing.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
            <div className="mt-3 flex justify-between">
              <button className="btn" disabled={pos <= 0} onClick={() => go(list[pos - 1])}>
                {t("prev")}
              </button>
              {pos < list.length - 1 ? (
                <button className="btn" onClick={() => go(list[pos + 1])}>
                  {t("next")}
                </button>
              ) : nextCircuit ? (
                <button className="btn" onClick={() => openCircuit(nextCircuit)}>
                  {t("nextCircuit")}
                </button>
              ) : (
                <button className="btn" disabled>
                  {t("next")}
                </button>
              )}
            </div>
          </div>
          {shownTables.length > 0 && <h3 className="mt-4 mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-mute)]">{t("results")}</h3>}
          {shownTables.map((tb) => (
            <ResultsTable key={tb.id} expId={exp.id} table={tb} />
          ))}
          {!circuit && questions}
        </div>
      )}
    </Panel>
  );
}
