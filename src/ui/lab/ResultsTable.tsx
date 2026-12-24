"use client";
import { useEffect, useRef, useState } from "react";
import { useBench } from "@/store/bench";
import type { TableDef } from "@/lab/experiments";
import { colName, rowName } from "@/lab/evaluate";
import { useAfterPaint } from "@/lab/live";
import { instrumentReadings } from "@/lab/readings";
import { takeReading } from "@/lab/record";
import { num, SOURCE_MARK, sourceKind, toCell, type LiveReading } from "@/lab/results";
import { misfit, type Misfit } from "@/lab/rowFit";
import { required } from "@/lab/study";
import { aidOff } from "@/assign/rules";
import { calcOf, ctxOf, expected, isWord, theoryRow, unitOf, withUnit } from "@/lab/theory";
import { useW } from "./words";

const EMPTY: string[][] = [];
type Cell = [number, number];

/** what can go into the chosen cell: instrument readings in its unit, a calculation, or the theoretical value */
function CellTools({ exp, table, at, filled }: { exp: string; table: TableDef; at: Cell; filled: () => void }) {
  const { w } = useW();
  const { ready, list } = useAfterPaint(instrumentReadings);
  const [r, c] = at;
  /** a reading of another setting than this row's: it is asked about first */
  const [odd, setOdd] = useState<(Misfit & { q: LiveReading }) | null>(null);
  useEffect(() => setOdd(null), [table.id, r, c]);
  const unit = unitOf(table.id, c);
  const b = useBench.getState();
  const x = ctxOf(b.results[exp], b.resultSources[exp], b.work[exp]);
  const own = theoryRow(table.id, r);
  const fits = own ? [] : list.map((q) => ({ q, text: toCell(q, unit) })).filter((q) => q.text !== null);
  const base = (n: number) => list.find((q) => q.name.endsWith(String(n)) && q.dim === "A")?.value;
  const calc = own ? null : calcOf(table.id, r, c, x, { ie: (base(1) ?? 0) * 1e3 || undefined, ic: (base(2) ?? 0) * 1e3 || undefined });
  const ref = own && !aidOff(b, "theory") ? expected(table.id, r, c, x, table.rows, table.cols) : null;
  const keep = (e: React.MouseEvent) => e.preventDefault();
  if (isWord(table.id, c)) return null;
  const save = (q: LiveReading) => {
    setOdd(null);
    if (takeReading(exp, table.id, r, c, q)) filled();
  };
  const offer = (q: LiveReading) => {
    const m = misfit(table.id, r, c, q, list);
    if (m) setOdd({ ...m, q });
    else save(q);
  };
  if (odd)
    return (
      <div role="alertdialog" aria-label={w("oddRow")} data-odd className="my-1 rounded-lg border border-warn/50 bg-warn-wash p-2 text-[.75rem] leading-relaxed" dir="auto">
        <p>{w("oddRow", { shown: `\u2066${odd.shown} ${odd.unit}\u2069`, wants: `\u2066${odd.wants} ${odd.unit}\u2069` })}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <button className="btn btn-primary" onMouseDown={keep} onClick={() => setOdd(null)}>
            {w("dontSave")}
          </button>
          <button className="btn" data-anyway onMouseDown={keep} onClick={() => save(odd.q)}>
            {w("saveAnyway")}
          </button>
        </div>
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-1 py-1" data-tools>
      {!ready && <span className="px-1 text-[.6875rem] text-[var(--color-mute)]">{list.length ? w("settling") : w("simFailed")}</span>}
      {fits.map(({ q, text }) => (
        <button
          key={q.name}
          className="chip hover:bg-wash2 disabled:opacity-50"
          disabled={!ready}
          onMouseDown={keep}
          onClick={() => offer(q)}
        >
          <bdi className="text-[var(--color-mute)]">{q.name}</bdi> <bdi dir="ltr">{text}</bdi>
        </button>
      ))}
      {calc && (
        <button className="chip hover:bg-wash2" onMouseDown={keep} onClick={() => (useBench.getState().setCell(exp, table.id, r, c, calc.text, "c"), filled())}>
          <span className="text-[var(--color-mute)]">ƒ {w("calc")}</span> <bdi dir="ltr">{calc.text}</bdi>
        </button>
      )}
      {ref?.v !== undefined && (
        <button className="chip hover:bg-wash2" onMouseDown={keep} onClick={() => (useBench.getState().setCell(exp, table.id, r, c, num(ref.v!), "th"), useBench.getState().using("theory"), filled())}>
          <span className="text-[var(--color-mute)]">T {w("fromTheory")}</span> <bdi dir="ltr">{num(ref.v)}</bdi>
        </button>
      )}
      {ready && !fits.length && !calc && ref?.v === undefined && <span className="px-1 text-[.6875rem] text-[var(--color-mute)]">{w("noFit")}</span>}
    </div>
  );
}

export function ResultsTable({ exp, table, rows, circuit, wide }: { exp: string; table: TableDef; rows: number[]; circuit: string; wide?: React.ReactNode }) {
  const { lang, ar, w } = useW();
  const data = useBench((s) => s.results[exp]?.[table.id] ?? EMPTY);
  // each value keeps the mode it was recorded in, whatever the mode is now
  const modes = useBench((s) => s.resultModes[exp]?.[table.id] ?? EMPTY);
  const sources = useBench((s) => s.resultSources[exp]?.[table.id] ?? EMPTY);
  const [at, setAt] = useState<Cell | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const setCell = useBench.getState().setCell;
  const head = (c: number) => withUnit(table.id, c, colName(table, c, ar));
  const markOf = (r: number, c: number) => (data[r]?.[c] ? SOURCE_MARK[sourceKind(sources[r]?.[c] as "h")] : "");
  const marks = new Set(rows.flatMap((r) => table.cols.map((_, c) => markOf(r, c))));
  const anyReal = rows.some((r) => data[r]?.some((v, c) => v && modes[r]?.[c] === "r"));
  /** on to the next cell the procedure asks for */
  const advance = () => {
    if (!at) return;
    const order = rows.flatMap((r) => table.cols.map((_, c): Cell => [r, c])).filter(([r, c]) => !isWord(table.id, c) && required(table.id, r, c, circuit));
    const k = order.findIndex(([r, c]) => r === at[0] && c === at[1]);
    const next = order[k + 1];
    if (k < 0 || !next) return;
    setAt(next);
    // the keyboard is already open: it follows; otherwise only the mark moves
    if (box.current?.contains(document.activeElement)) box.current.querySelector<HTMLInputElement>(`[data-cell="${next.join()}"]`)?.focus({ preventScroll: true });
  };
  return (
    <div className="mb-4" ref={box} data-table={table.id}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="text-xs font-semibold">{table.title[lang]}</div>
        {wide}
      </div>
      <div className="scroll-thin overflow-x-auto" dir="ltr">
        <table className="w-full border-collapse text-[.6875rem]">
          <thead>
            <tr>
              <th className="sticky left-0 z-[1] border border-[var(--color-edge)] bg-[var(--color-wash)] px-1 py-1" />
              {table.cols.map((_, c) => (
                <th key={c} className="border border-[var(--color-edge)] bg-[var(--color-wash)] px-1 py-1 font-medium">
                  <bdi>{head(c)}</bdi>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const here = at?.[0] === r;
              return [
                <tr key={r}>
                  <th scope="row" className="sticky left-0 z-[1] border border-[var(--color-edge)] bg-[var(--color-wash)] px-1.5 py-1 text-start font-normal whitespace-nowrap">
                    <bdi>{rowName(table, r, ar)}</bdi>
                  </th>
                  {table.cols.map((_, c) => {
                    const real = !!data[r]?.[c] && modes[r]?.[c] === "r";
                    const mark = markOf(r, c);
                    const need = required(table.id, r, c, circuit);
                    return (
                      <td key={c} className={`relative border border-[var(--color-edge)] p-0 ${here && at?.[1] === c ? "outline-2 -outline-offset-2 outline-accent-ink" : ""} ${need ? "" : "bg-[var(--color-wash)]"}`}>
                        {mark && (
                          <span aria-hidden className="pointer-events-none absolute left-0.5 top-0.5 text-[.625rem] font-semibold leading-none text-[var(--color-mute)]" data-source={sourceKind(sources[r]?.[c] as "h")}>
                            {mark}
                          </span>
                        )}
                        {real && (
                          <span aria-hidden className="pointer-events-none absolute right-0.5 top-0.5 text-[.625rem] font-bold leading-none text-warn-ink" data-taken="real">
                            R
                          </span>
                        )}
                        <input
                          data-cell={`${r},${c}`}
                          aria-label={[rowName(table, r, ar), head(c), !need && w("optional"), mark && w(mark === "✎" ? "byHand" : mark === "ƒ" ? "byCalc" : "byTheory"), real && w("byReal")].filter(Boolean).join(" · ")}
                          className="w-full min-w-[3.4rem] !rounded-none !border-0 !bg-transparent text-center font-mono focus:!bg-[var(--color-accent)]/12"
                          value={data[r]?.[c] ?? ""}
                          autoComplete="off"
                          onFocus={() => setAt([r, c])}
                          onChange={(e) => setCell(exp, table.id, r, c, e.target.value)}
                        />
                      </td>
                    );
                  })}
                </tr>,
                here && (
                  <tr key={`${r}t`}>
                    <td colSpan={table.cols.length + 1} className="border border-[var(--color-edge)] bg-[var(--color-wash)] px-1">
                      <div className="sticky left-0 w-[min(27rem,calc(100vw-4.4rem))]">
                        <CellTools exp={exp} table={table} at={at} filled={advance} />
                      </div>
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      {(anyReal || [...marks].some(Boolean)) && (
        <p className="mt-1 flex flex-wrap gap-x-3 text-[.6875rem] text-[var(--color-mute)]" data-legend>
          {marks.has("✎") && <span>✎ {w("byHand")}</span>}
          {marks.has("ƒ") && <span>ƒ {w("byCalc")}</span>}
          {marks.has("T") && <span>T {w("byTheory")}</span>}
          {anyReal && (
            <span>
              <b className="text-warn-ink">R</b> {w("byReal")}
            </span>
          )}
          <span>{w("plain")}</span>
        </p>
      )}
    </div>
  );
}
