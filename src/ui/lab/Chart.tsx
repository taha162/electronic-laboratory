"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { chartCsv, runs, type Axis, type ChartModel, type Series } from "@/lab/charts";
import type { L10n } from "@/lab/experiments";
import { show } from "@/lab/results";
import { plainEq } from "@/lab/theory";
import { saveFile } from "../download";
import { Icon } from "../icons";
import { useTextScale } from "../textSize";
import { useW } from "./words";

// every colour has a step for each theme (globals.css), checked against its own surface
const SLOTS = ["var(--s1)", "var(--s2)"];
/** one hue for an ordered family, the first member with the most contrast */
const RAMP = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => `var(--r${k})`);
const INK = "var(--color-ink)",
  MUTE = "var(--color-mute)",
  GRID = "var(--grid)",
  AXIS = "var(--axis)",
  PAPER = "var(--card)";
const FONT = 11;

interface Scale {
  to(v: number): number;
  ticks: number[];
  min: number;
  max: number;
}
function linear(lo: number, hi: number, a: number, b: number, n: number): Scale {
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / n,
    p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.999)!;
  const min = Math.floor(lo / step + 1e-9) * step,
    max = Math.ceil(hi / step - 1e-9) * step;
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => +(min + i * step).toPrecision(10));
  return { min, max, ticks, to: (v) => a + ((v - min) / (max - min)) * (b - a) };
}
function logarithmic(lo: number, hi: number, a: number, b: number): Scale {
  const l0 = Math.log10(lo),
    l1 = Math.log10(hi);
  const wide = l1 - l0 > 1.6;
  const min = wide ? 10 ** Math.floor(l0 + 1e-9) : lo * 0.9,
    max = wide ? 10 ** Math.ceil(l1 - 1e-9) : hi * 1.1;
  const [m0, m1] = [Math.log10(min), Math.log10(max)];
  const ticks: number[] = [];
  for (let d = Math.floor(m0); d <= Math.ceil(m1); d++) for (const k of m1 - m0 > 2.6 ? [1] : [1, 2, 5]) ((v) => v >= min * 0.999 && v <= max * 1.001 && ticks.push(v))(k * 10 ** d);
  return { min, max, ticks, to: (v) => a + ((Math.log10(v) - m0) / (m1 - m0)) * (b - a) };
}
const tick = (v: number) => (v === 0 ? "0" : Math.abs(v) >= 1e4 ? `${+(v / 1e3).toPrecision(3)}k`.replace("-", "−") : `${+v.toPrecision(4)}`.replace("-", "−"));
/** the width the chart has on the page, so that text keeps its size on every screen */
function useWidth(scale: number, fixed?: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fixed ?? 340);
  useEffect(() => {
    if (fixed || !ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width / scale))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [fixed, scale]);
  return [ref, fixed ?? w] as const;
}

interface Dot {
  px: number;
  py: number;
  s: Series;
  text: string;
}

export function Chart({ c, width }: { c: ChartModel; width?: number }) {
  const { lang, ar, w } = useW();
  const still = width !== undefined;
  // with larger text the whole chart is drawn larger, and with less of it side by side
  const larger = useTextScale(),
    scale = still ? 1 : larger;
  const [ref, W] = useWidth(scale, width);
  const [log, setLog] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const clip = useId();
  const t = (s: L10n) => plainEq(s[lang]);
  const axis = (a: Axis) => `${t(a.label)}${a.unit ? ` (${a.unit})` : ""}`;
  const colour = (s: Series) => (c.family ? RAMP[s.slot % RAMP.length] : SLOTS[s.slot % SLOTS.length]);

  const g = useMemo(() => {
    const dots = c.form === "dots";
    const row = 36;
    const m = { l: dots ? 14 : 46, r: c.family ? 78 : 14, t: dots ? 6 : 24, b: 40 };
    const H = dots ? m.t + m.b + (c.cats?.length ?? 0) * row : Math.round(Math.min(330, Math.max(220, W * 0.66)));
    const all = c.series.flatMap((s) => s.pts);
    const value = (p: { x: number; y: number }) => p.y;
    const useLog = (dots ? c.y.log === "is" : c.y.log === "is") || log;
    const ys = [...all.map(value), ...(c.levels ?? []).map((q) => q.y)];
    const seen = c.series.filter((s) => s.kind === "measured").flatMap((s) => s.pts.map(value)).filter((v) => v > 0);
    const span = (v: number[], isLog: boolean, floor?: number): [number, number] => {
      const q = isLog ? v.filter((k) => k > 0 && (floor === undefined || k >= floor)) : v;
      return q.length ? [Math.min(...q), Math.max(...q)] : isLog ? [0.1, 1] : [0, 1];
    };
    const [y0, y1] = span(ys, useLog, seen.length ? Math.min(...seen) * 0.7 : undefined);
    const xs = all.map((p) => p.x);
    if (dots) {
      const X = useLog ? logarithmic(y0, y1, m.l, W - m.r) : linear(Math.min(0, y0), Math.max(0, y1), m.l, W - m.r, Math.max(4, Math.round(W / 85)));
      return { dots, m, H, X, Y: null, useLog, row };
    }
    let [x0, x1] = span(xs, c.x.log === "is");
    // a single point still gets an axis from zero
    if (x0 === x1 && c.x.log !== "is") [x0, x1] = [Math.min(0, x0), Math.max(0, x1 * 1.25)];
    // zero belongs on the axis unless the data stand far from it
    if (c.x.log !== "is") {
      if (x0 > 0 && x0 < 0.6 * x1) x0 = 0;
      if (x1 < 0) x1 = 0;
    }
    const X = c.x.log === "is" ? logarithmic(x0, x1, m.l, W - m.r) : linear(x0, x1, m.l, W - m.r, Math.max(4, Math.round(W / 80)));
    const Y = useLog ? logarithmic(y0, y1, H - m.b, m.t) : linear(Math.min(0, y0), Math.max(0, y1), H - m.b, m.t, 5);
    return { dots, m, H, X, Y, useLog, row };
  }, [c, W, log]);
  const { m, H, X, Y } = g;
  const xOf = (s: Series, p: { x: number; y: number }) => (g.dots ? X.to(p.y) : X.to(p.x));
  const yOf = (p: { x: number; y: number }) => (g.dots ? m.t + p.x * g.row + 25 : Y!.to(p.y));
  const shown = (p: { x: number; y: number }) => !g.useLog || p.y > 0;

  const points: Dot[] = useMemo(
    () =>
      c.series
        .filter((s) => s.kind === "measured" || g.dots)
        .flatMap((s) =>
          s.pts.filter(shown).map((p) => ({
            px: xOf(s, p),
            py: yOf(p),
            s,
            text: g.dots ? `${t(c.cats![p.x])}: ${show(p.y, 4)}${c.y.unit ? ` ${c.y.unit}` : ""}` : `${plainEq(c.x.label[lang])} = ${show(p.x, 4)}${c.x.unit ? ` ${c.x.unit}` : ""} ${ar ? "،" : ","} ${plainEq(c.y.label[lang])} = ${show(p.y, 4)}${c.y.unit ? ` ${c.y.unit}` : ""}`,
          })),
        ),
    [g, lang],
  );
  useEffect(() => setSel(null), [c.id, log]);
  const cur = sel !== null ? points[sel] : null;
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const [px, py] = [((e.clientX - b.left) / b.width) * W, ((e.clientY - b.top) / b.height) * H];
    let best = -1,
      d = 44;
    points.forEach((p, i) => ((q) => q < d && ((d = q), (best = i)))(Math.hypot(p.px - px, p.py - py)));
    if (best >= 0) setSel(best);
  };
  const keys = (e: React.KeyboardEvent) => {
    const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!k || !points.length) return;
    e.preventDefault();
    setSel((s) => (s === null ? 0 : (s + k + points.length) % points.length));
  };
  const path = (s: Series, pts: { x: number; y: number }[]) => pts.filter(shown).map((p, i) => `${i ? "L" : "M"}${xOf(s, p).toFixed(1)} ${yOf(p).toFixed(1)}`).join("");
  const dense = (s: Series) => s.pts.length > 60;
  const dropped = g.useLog ? c.series.filter((s) => s.kind === "measured").reduce((n, s) => n + s.pts.filter((p) => p.y <= 0).length, 0) : 0;

  // names at the ends of a family's curves, kept apart
  const ends = useMemo(() => {
    if (!c.family || !Y) return [];
    const by = new Map<number, { y: number; name: string; s: Series; x: number }>();
    for (const s of c.series) {
      const p = s.pts.filter(shown).at(-1);
      if (p && (s.kind === "theory" || !by.has(s.slot))) by.set(s.slot, { y: Y.to(p.y), x: X.to(p.x), s, name: t(c.series.find((q) => q.slot === s.slot && q.kind === "measured")!.name).replace(/^.*= /, "") });
    }
    const list = [...by.values()].sort((a, b) => a.y - b.y);
    for (let i = 1; i < list.length; i++) list[i].y = Math.max(list[i].y, list[i - 1].y + 12);
    const over = list.length ? list[list.length - 1].y - (H - m.b + 6) : 0;
    if (over > 0) for (let i = list.length - 1, lim = H - m.b + 6; i >= 0; i--, lim -= 12) list[i].y = Math.min(list[i].y, lim);
    return list;
  }, [g, lang]);

  const theory = c.series.some((s) => s.kind === "theory" && s.pts.length);
  const legend: { name: string; kind: Series["kind"]; color: string; dense: boolean }[] = c.family
    ? [{ name: t({ en: "measured", ar: "مقاس" }), kind: "measured", color: RAMP[1], dense: false }, ...(theory ? [{ name: t({ en: "theory", ar: "نظري" }), kind: "theory" as const, color: RAMP[1], dense: false }] : [])]
    : c.series.filter((s) => s.pts.length).map((s) => ({ name: t(s.name), kind: s.kind, color: colour(s), dense: dense(s) }));

  return (
    <figure className="chart m-0" ref={ref} data-chart={c.id}>
      <figcaption className="mb-1 flex min-h-[1.6rem] items-center gap-2 text-[.875rem] font-semibold">
        <span className="min-w-0 flex-1">{t(c.title)}</span>
        {!still && c.y.log === "may" && (
          <button className="btn !text-[length:max(.78125rem,11px)]" aria-pressed={log} data-on={log} onClick={() => setLog(!log)}>
            {w("logScale")}
          </button>
        )}
      </figcaption>
      {(legend.length > 1 || c.family) && (
        <ul className="mb-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[.78125rem] text-[var(--color-mute)]">
          {legend.map((q, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <svg width="18" height="10" aria-hidden>
                {q.dense || (q.kind === "theory" && !g.dots) ? <path d="M0 5H18" stroke={q.color} strokeWidth="2" strokeDasharray={q.kind === "theory" ? "4 3" : undefined} /> : null}
                {g.dots && q.kind === "theory" ? <circle cx="9" cy="5" r="3.8" fill="none" stroke={q.color} strokeWidth="2" /> : null}
                {!q.dense && q.kind === "measured" ? <circle cx="9" cy="5" r="4" fill={q.color} /> : null}
              </svg>
              <bdi>{q.name}</bdi>
            </li>
          ))}
        </ul>
      )}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W * scale}
        height={H * scale}
        className="block max-w-full rounded-lg bg-card focus-visible:outline-2 focus-visible:outline-accent-ink"
        style={{ touchAction: "pan-y", height: "auto" }}
        role="img"
        aria-label={`${t(c.title)}. ${points.length} ${w("measured")}. ${still ? "" : w("chartKeys")}`}
        tabIndex={still ? undefined : 0}
        direction="ltr"
        onPointerDown={still ? undefined : pick}
        onPointerMove={still ? undefined : (e) => e.pointerType === "mouse" && pick(e)}
        onKeyDown={still ? undefined : keys}
      >
        <defs>
          <clipPath id={clip}>
            <rect x={m.l - 6} y={m.t - 6} width={W - m.l - m.r + 12} height={H - m.t - m.b + 12} />
          </clipPath>
        </defs>
        {X.ticks.map((v) => (
          <g key={v}>
            <path d={`M${X.to(v)} ${m.t}V${H - m.b}`} stroke={v === 0 && !g.useLog ? AXIS : GRID} />
            <text x={X.to(v)} y={H - m.b + 15} fontSize={FONT} fill={MUTE} textAnchor="middle">
              {tick(v)}
            </text>
          </g>
        ))}
        {Y?.ticks.map((v) => (
          <g key={v}>
            <path d={`M${m.l} ${Y.to(v)}H${W - m.r}`} stroke={v === 0 ? AXIS : GRID} />
            <text x={m.l - 6} y={Y.to(v) + 3.8} fontSize={FONT} fill={MUTE} textAnchor="end">
              {tick(v)}
            </text>
          </g>
        ))}
        {Y && (
          <text x={4} y={13} fontSize={FONT} fill={INK} style={{ unicodeBidi: "plaintext" }}>
            {axis(c.y)}
          </text>
        )}
        <text x={W - m.r} y={H - 7} fontSize={FONT} fill={INK} textAnchor="end" style={{ unicodeBidi: "plaintext" }}>
          {axis(g.dots ? c.y : c.x)}
        </text>
        {g.dots &&
          c.cats!.map((n, i) => {
            const y = m.t + i * g.row;
            const v = c.series.flatMap((s) => s.pts.filter((p) => p.x === i && shown(p)).map((p) => ({ slot: c.series.length > 2 ? s.slot : 0, x: X.to(p.y) })));
            return (
              <g key={i}>
                <text x={ar ? W - m.r : m.l} y={y + 13} fontSize={FONT} fill={INK} textAnchor={ar ? "end" : "start"} style={{ unicodeBidi: "plaintext" }}>
                  {t(n)}
                </text>
                <path d={`M${m.l} ${y + 25}H${W - m.r}`} stroke={GRID} />
                {[0, 1].map((k) => ((q) => q.length > 1 && <path key={k} d={`M${Math.min(...q)} ${y + 25}H${Math.max(...q)}`} stroke={AXIS} strokeWidth={2} />)(v.filter((z) => z.slot === k).map((z) => z.x)))}
              </g>
            );
          })}
        <g clipPath={g.dots ? undefined : `url(#${clip})`}>
          {c.levels?.map((q) => (
            <g key={q.name.en}>
              <path d={`M${m.l} ${Y!.to(q.y)}H${W - m.r}`} stroke={MUTE} strokeWidth={1.5} strokeDasharray="5 4" />
              <text x={W - m.r - 4} y={Y!.to(q.y) - 4} fontSize={10} fill={MUTE} textAnchor="end" stroke={PAPER} strokeWidth={3} paintOrder="stroke" style={{ unicodeBidi: "plaintext" }}>
                {t(q.name)}
              </text>
            </g>
          ))}
          {!g.dots && c.series.filter((s) => s.kind === "theory").map((s) => (s.pts.length === 1 ? <circle key={s.id} cx={xOf(s, s.pts[0])} cy={yOf(s.pts[0])} r={5} fill={PAPER} stroke={colour(s)} strokeWidth={2} /> : <path key={s.id} d={path(s, s.pts)} fill="none" stroke={colour(s)} strokeWidth={1.8} strokeDasharray="5 4" strokeLinejoin="round" opacity={c.family ? 0.75 : 1} />))}
          {!g.dots && c.series.filter((s) => s.kind === "measured" && s.join).flatMap((s) => runs(s).map((r, i) => r.length > 1 && <path key={`${s.id}${i}`} d={path(s, r)} fill="none" stroke={colour(s)} strokeWidth={dense(s) ? 2 : 1.4} strokeLinejoin="round" />))}
          {!g.dots && c.series.filter((s) => s.kind === "measured" && !s.join && dense(s)).map((s) => <path key={s.id} d={path(s, s.pts)} fill="none" stroke={colour(s)} strokeWidth={2} strokeLinejoin="round" />)}
        </g>
        {[...c.series].sort((a, b) => Number(a.kind === "measured") - Number(b.kind === "measured")).filter((s) => (s.kind === "measured" ? !dense(s) : g.dots)).flatMap((s) =>
          s.pts.filter(shown).map((p, i) =>
            s.kind === "theory" ? (
              <circle key={`${s.id}${i}`} cx={xOf(s, p)} cy={yOf(p)} r={6.6} fill="none" stroke={colour(s)} strokeWidth={2} />
            ) : (
              <circle key={`${s.id}${i}`} cx={xOf(s, p)} cy={yOf(p)} r={c.family ? 3.4 : 4.2} fill={colour(s)} stroke={PAPER} strokeWidth={c.family ? 1 : 1.5} data-point={s.id} />
            ),
          ),
        )}
        {ends.map((q) => (
          <g key={q.s.id}>
            <path d={`M${q.x + 3} ${Y!.to(q.s.pts.filter(shown).at(-1)!.y)}L${W - m.r + 8} ${q.y}`} stroke={colour(q.s)} strokeWidth={1} opacity={0.5} />
            <text x={W - m.r + 11} y={q.y + 3.6} fontSize={10.5} fill={INK}>
              {q.name}
            </text>
          </g>
        ))}
        {c.family && (
          <text x={W - m.r + 11} y={13} fontSize={10.5} fill={MUTE}>
            {plainEq(c.series[0].name.en).split(" =")[0]}
          </text>
        )}
        {cur && <circle cx={cur.px} cy={cur.py} r={7.5} fill="none" stroke={INK} strokeWidth={1.6} />}
      </svg>
      {!still && (
        <p className="mt-1 min-h-[1.1rem] text-[.8125rem]" aria-live="polite" data-readout>
          {cur ? (
            <>
              <bdi className="text-[var(--color-mute)]">{t(cur.s.name)}</bdi> · <bdi>{cur.text}</bdi>
            </>
          ) : (
            points.length > 0 && <span className="text-[var(--color-mute)]">{w("tapPoint")}</span>
          )}
        </p>
      )}
      {(c.note || c.missing > 0 || dropped > 0) && (
        <div className="mt-0.5 text-[.78125rem] leading-snug text-[var(--color-mute)]">
          {c.note && <p>{c.note[lang]}</p>}
          {c.missing > 0 && <p>{w("missingPts", { n: c.missing })}</p>}
          {dropped > 0 && <p>{w("notLog", { n: dropped })}</p>}
        </div>
      )}
      {!still && (
        <div className="mt-1 flex flex-wrap items-start gap-2">
          <details className="min-w-0 flex-1 text-[.78125rem]">
            <summary className="flex min-h-[44px] cursor-pointer items-center font-medium text-accent-ink">{w("asTable")}</summary>
            <div className="scroll-thin max-h-56 overflow-auto">
              <table className="w-full border-collapse font-mono" dir="ltr">
                <thead>
                  <tr>
                    {[w("series"), c.cats ? "" : axis(c.x), axis(c.y)].map((h, i) => (
                      <th key={i} className="border border-[var(--color-edge)] bg-[var(--color-wash)] px-1.5 py-1 font-medium">
                        <bdi>{h}</bdi>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {c.series
                    .filter((s) => s.kind === "measured" || g.dots)
                    .flatMap((s) => s.pts.filter((_, i) => !dense(s) || i % 10 === 0).map((p, i) => ({ s, p, i })))
                    .map(({ s, p, i }) => (
                      <tr key={`${s.id}${i}`}>
                        <td className="border border-[var(--color-edge)] px-1.5 py-0.5">
                          <bdi>{t(s.name)}</bdi>
                        </td>
                        <td className="border border-[var(--color-edge)] px-1.5 py-0.5 text-center">{c.cats ? <bdi>{t(c.cats[p.x])}</bdi> : show(p.x, 4)}</td>
                        <td className="border border-[var(--color-edge)] px-1.5 py-0.5 text-center">{show(p.y, 4)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
          <button className="btn !text-[length:max(.78125rem,11px)]" onClick={() => saveFile(new Blob([chartCsv(c, ar)], { type: "text/csv;charset=utf-8" }), `chart-${c.id}.csv`)}>
            <Icon name="download" size={15} /> {w("csv")}
          </button>
        </div>
      )}
    </figure>
  );
}
