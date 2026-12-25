"use client";
/** The cells that are filled now, as gauges: what the instruments show beside what theory expects. */
import type { CSSProperties } from "react";
import { useDeferredValue, useEffect, useMemo } from "react";
import { aidOff } from "@/assign/rules";
import { useBench } from "@/store/bench";
import { colName, guesses, rowName, tableOf } from "@/lab/evaluate";
import type { ExperimentDef } from "@/lab/experiments";
import type { Offer } from "@/lab/offers";
import { parseNum } from "@/lab/results";
import { partsOf, predictionsOf, required } from "@/lab/study";
import { ctxOf, expected, isWord, unitOf, type Ref } from "@/lab/theory";
import { iso } from "../iso";
import { refText, useCtx, useWork } from "./hooks";
import type { Circuit } from "./stages";
import { useW } from "./words";

const NO_CTX = ctxOf(undefined);
const HUES = ["#3f79f0", "#ff6b1e", "#2aa58a", "#8a63e6"];

export interface Reading {
  key: string;
  name: string;
  /** the row it stands in */
  row: string;
  /** what is written down, or what would be if it were saved now */
  text: string | null;
  saved: boolean;
  offered: boolean;
  unit: string;
  ref: Ref | null;
  hue: string;
}
/** theory may stand beside a reading: once the prediction is closed, and never where an assignment keeps it back */
export function useTheoryBeside(exp: ExperimentDef, circuit: string) {
  const work = useWork(exp.id);
  const kept = useBench((s) => !!s.task || aidOff(s, "theory"));
  return !kept && (!!work.closed[circuit] || !predictionsOf(exp, circuit).length);
}
/** the row that is being filled: the one a reading is offered for, else the first with something open, else the last */
export function useReadings(exp: ExperimentDef, circuit: Circuit, offers: Offer[]): Reading[] {
  const { ar } = useW();
  const x = useDeferredValue(useCtx(exp.id));
  const theory = useTheoryBeside(exp, circuit.id);
  return useMemo(() => {
    const parts = partsOf(exp, circuit.id);
    const cols = (id: string, r: number) => tableOf(exp, id).cols.map((_, c) => c).filter((c) => !isWord(id, c) && required(id, r, c, circuit.id));
    const has = (id: string, r: number, c: number) => !!x.raw(id, r, c)?.trim();
    const rows = parts.flatMap((p) => p.rows.map((r) => ({ id: p.table, r })));
    const cells = (at: (typeof rows)[number]) => cols(at.id, at.r).map((c) => ({ ...at, c }));
    let list = rows.flatMap(cells);
    // a circuit with few readings shows them all; of a long table only the row that is being filled
    const few = list.length <= 4;
    if (!few) {
      const o = offers[0];
      list = cells(o ? { id: o.table, r: o.r } : (rows.find((at) => cells(at).some((q) => !has(q.id, q.r, q.c))) ?? rows.at(-1)!)).slice(0, 4);
    }
    return list.map(({ id, r, c }, k) => {
      const t = tableOf(exp, id);
      const saved = has(id, r, c);
      const offer = offers.find((o) => o.table === id && o.r === r && o.c === c);
      const text = saved ? x.raw(id, r, c)!.trim() : (offer?.text ?? null);
      const col = colName(t, c, ar).replace(/ \(.*\)$/, "");
      return { key: `${id}/${r},${c}`, name: few && rows.length > 1 ? `${rowName(t, r, ar)} · ${col}` : col, row: rowName(t, r, ar), text: text?.replace("-", "−") ?? null, saved, offered: !!offer, unit: unitOf(id, c), ref: theory && saved ? expected(id, r, c, x, t.rows, t.cols) : null, hue: HUES[k] };
    });
  }, [exp, circuit, x, offers, theory, ar]);
}

/** the end of a scale that a value fits on: 1, 2, 5, 10 … */
function scaleFor(v: number) {
  const e = 10 ** Math.floor(Math.log10(v || 1));
  return [1, 2, 5, 10].map((k) => k * e).find((x) => x >= v) ?? 10 * e;
}
/** a quarter of a dial from nothing to the end of its scale: the needle is the reading, the bright band is theory with its tolerance */
function Dial({ q }: { q: Reading }) {
  const v = q.text ? parseNum(q.text.replace("−", "-")) : null,
    ref = q.ref?.v;
  const end = scaleFor(Math.max(Math.abs(v ?? 0), Math.abs(ref ?? 0)) * 1.1);
  const deg = (x: number) => Math.min(86, Math.max(4, (Math.abs(x) / end) * 90));
  const turn = v === null ? 4 : deg(v);
  const half = ref !== undefined ? Math.min(30, Math.max(7, ((q.ref!.tol || 0) / end) * 90)) : 0;
  const p = (a: number, r: number) => `${(8 + r * Math.cos((a * Math.PI) / 180)).toFixed(1)} ${(112 - r * Math.sin((a * Math.PI) / 180)).toFixed(1)}`;
  const arc = (a: number, b: number, r: number) => `M${p(a, r)}A${r} ${r} 0 0 0 ${p(b, r)}`;
  const at = ref === undefined ? 0 : deg(ref),
    band = [Math.max(4, at - half), Math.min(86, at + half)];
  return (
    <svg viewBox="0 0 120 120" className="dial" aria-hidden style={{ "--hue": q.hue } as CSSProperties}>
      <path d={arc(4, 86, 96)} fill="none" stroke="var(--wash2)" strokeWidth="13" strokeLinecap="round" />
      <path className="dial-fill" d={arc(4, 86, 96)} pathLength={82} strokeDasharray={`${turn - 4} 200`} fill="none" stroke="var(--hue)" strokeOpacity={ref === undefined ? 1 : 0.35} strokeWidth="13" strokeLinecap={v === null ? "butt" : "round"} />
      {ref !== undefined && (
        <>
          <path d={`M8 112L${p(band[0], 86)}A86 86 0 0 0 ${p(band[1], 86)}Z`} fill="var(--hue)" opacity=".16" />
          <path d={arc(band[0], band[1], 96)} fill="none" stroke="var(--hue)" strokeWidth="19" strokeLinecap="round" />
        </>
      )}
      <g className="needle" style={{ transform: `rotate(${-turn}deg)` }}>
        <path d="M8 112H86" stroke="var(--color-ink)" strokeWidth="2.6" strokeLinecap="round" />
      </g>
      <circle cx="8" cy="112" r="6.5" fill="var(--color-ink)" />
    </svg>
  );
}

export function Gauges({ list }: { list: Reading[] }) {
  const { w, ar } = useW();
  const beside = list.some((q) => q.ref);
  useEffect(() => {
    if (beside) useBench.getState().using("theory");
  }, [beside]);
  if (!list.length) return null;
  return (
    <div className="gauges" data-gauges>
      {list.map((q, i) => (
        <div key={q.key} className="gauge rise" data-now={q.offered || undefined} data-gauge={q.key} style={{ "--i": i } as CSSProperties}>
          <span className="min-w-0 flex-1">
            <span className="block text-[.9375rem] leading-snug">{ar ? iso(q.name) : q.name}</span>
            <span dir="ltr" className="gauge-value" data-empty={!q.text || undefined}>
              {q.text ?? "–"} {q.text && <small>{q.unit}</small>}
            </span>
            <span className="block text-[.78125rem] text-[var(--color-mute)]">
              {q.ref ? (
                <>
                  {w("theoryShort")} <bdi dir="ltr">{refText(q.ref)}</bdi>
                </>
              ) : (
                w(q.saved ? "saved" : q.offered ? "offer" : "notRead")
              )}
            </span>
          </span>
          <Dial q={q} />
        </div>
      ))}
    </div>
  );
}

/** what the student expected, beside what is read now */
export function Predicted({ exp, circuit }: { exp: ExperimentDef; circuit: Circuit }) {
  const { w } = useW();
  const work = useWork(exp.id);
  const said = guesses(exp, circuit.id, work, NO_CTX).flatMap((g) => (g.unit && g.given ? [`${g.given} ${g.unit}`] : []));
  if (!said.length) return null;
  return (
    <p className="text-center text-[.8125rem] text-[var(--color-mute)]" data-predicted>
      {w("youSaid")}{" "}
      {said.map((v) => (
        <bdi key={v} dir="ltr" className="mx-1">
          {v}
        </bdi>
      ))}
    </p>
  );
}
