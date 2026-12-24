"use client";
/** The characteristic of a part from the solver's own equations, with the point it works at now. */
import { useId, useState } from "react";
import type { Curve as C } from "@/lab/microscope";
import { show } from "@/lab/microscope";
import { Eq } from "../lab/Eq";
import { useT } from "../i18n";
import { W } from "./words";

const [WD, HT, L, R, T, B] = [360, 216, 50, 14, 18, 34];
const plain = (s: string) => s.replace(/[_{}^]/g, "");
/** `I_C` with a real subscript inside an SVG text */
const Sym = ({ s }: { s: string }) => (
  <>
    {s.split(/_(\{[^}]*\}|[\p{L}\p{N}]+)/u).map((x, i) =>
      i % 2 ? (
        <tspan key={i} fontSize="78%" dy="2.5">
          {plain(x)}
        </tspan>
      ) : (
        <tspan key={i} dy={i && x ? -2.5 : 0}>
          {x}
        </tspan>
      ),
    )}
  </>
);
function ticks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 4,
    p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.999)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

export function Curve({ c, alt }: { c: C; alt?: C | null }) {
  const { lang } = useT();
  const id = useId();
  const [at, setAt] = useState<[number, number] | null>(null);
  // a hypothetical curve may reach further than the real one
  const box = { x0: Math.min(c.x.min, alt?.x.min ?? 0), x1: Math.max(c.x.max, alt?.x.max ?? 0), y0: Math.min(c.y.min, alt?.y.min ?? 0), y1: Math.max(c.y.max, alt?.y.max ?? 0) };
  const X = (v: number) => L + ((v - box.x0) / (box.x1 - box.x0)) * (WD - L - R),
    Y = (v: number) => HT - B - ((v - box.y0) / (box.y1 - box.y0)) * (HT - T - B);
  const path = (p: [number, number][]) => p.map(([x, y], i) => `${i ? "L" : "M"}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join("");
  const main = c.lines.find((q) => q.main)!;
  // one prefix for the whole axis, so that its numbers can be compared at a glance
  const big = Math.max(Math.abs(box.y0), box.y1);
  const [k, unit] = big >= 1 ? [1, "A"] : big >= 1e-3 ? [1e-3, "mA"] : big >= 1e-6 ? [1e-6, "µA"] : [1e-9, "nA"];
  const num = (v: number) => `${+v.toPrecision(3)}`.replace("-", "−");
  const zeroX = Math.min(Math.max(X(0), L), WD - R);
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * WD,
      y = ((e.clientY - r.top) / r.height) * HT;
    let best = main.pts[0],
      d = Infinity;
    for (const p of main.pts) ((q) => q < d && ((d = q), (best = p)))(Math.hypot(X(p[0]) - x, Y(p[1]) - y));
    setAt(best);
  };
  const point = at ?? c.op;
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${WD} ${HT}`} className="w-full touch-pan-y" direction="ltr" role="img" aria-label={c.op ? `${plain(c.y.sym)} / ${plain(c.x.sym)}: ${show(c.op[0], c.x.unit)}, ${plain(show(c.op[1], c.y.unit))}` : `${plain(c.y.sym)} / ${plain(c.x.sym)}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} data-curve>
        <clipPath id={id}>
          <rect x={L} y={T - 6} width={WD - L - R + 4} height={HT - T - B + 10} />
        </clipPath>
        {ticks(box.y0, box.y1).map((v) => (
          <g key={v}>
            <path d={`M${L} ${Y(v)}H${WD - R}`} stroke="var(--grid)" strokeWidth={1} />
            <text x={L - 5} y={Y(v) + 3.5} textAnchor="end" fontSize={10.5} fill="var(--color-mute)">
              {num(v / k)}
            </text>
          </g>
        ))}
        {ticks(box.x0, box.x1).map((v) => (
          <text key={v} x={X(v)} y={HT - B + 14} textAnchor="middle" fontSize={10.5} fill="var(--color-mute)">
            {num(v)}
          </text>
        ))}
        <path d={`M${L} ${Y(0)}H${WD - R}M${zeroX} ${T}V${HT - B}`} stroke="var(--axis)" strokeWidth={1.2} />
        <text x={L} y={10} textAnchor="start" fontSize={11.5} fontWeight={600} fill="var(--color-ink)">
          <Sym s={`${c.y.sym} (${unit})`} />
        </text>
        <text x={WD - R} y={HT - 5} textAnchor="end" fontSize={11.5} fontWeight={600} fill="var(--color-ink)">
          <Sym s={`${c.x.sym} (${c.x.unit})`} />
        </text>
        <g clipPath={`url(#${id})`} fill="none" strokeLinejoin="round">
          {c.lines.filter((q) => !q.main).map((q) => (
            <path key={q.name} d={path(q.pts)} stroke="var(--color-mute)" strokeWidth={1.2} opacity={0.75} />
          ))}
          {alt && <path d={path(alt.lines.find((q) => q.main)!.pts)} stroke="var(--s2)" strokeWidth={2} strokeDasharray="6 4" />}
          <path d={path(main.pts)} stroke="var(--s1)" strokeWidth={2.2} />
          {c.locus && <path d={`${path(c.locus)}Z`} stroke="var(--color-ink)" strokeWidth={1.3} strokeDasharray="1.5 3.5" strokeLinecap="round" />}
        </g>
        {/* the names stand at the ends of their lines, clear of the main one */}
        {c.lines.length > 1 &&
          c.lines.map((q) => {
            const e = q.pts[q.pts.length - 1];
            return (
              <text key={q.name} x={WD - R - 2} y={Math.max(Y(e[1]) - 4, T + 4)} textAnchor="end" fontSize={10} fontWeight={q.main ? 700 : 400} fill="var(--color-ink)" stroke="var(--card)" strokeWidth={2.6} paintOrder="stroke">
                <Sym s={q.name} />
              </text>
            );
          })}
        {alt?.op && <path d={`M${X(alt.op[0])} ${Y(alt.op[1]) - 6}l6 6l-6 6l-6 -6z`} fill="var(--card)" stroke="var(--s2)" strokeWidth={2.2} data-op-if />}
        {at && <circle cx={X(at[0])} cy={Y(at[1])} r={4} fill="var(--card)" stroke="var(--color-ink)" strokeWidth={1.5} />}
        {c.op && <circle cx={X(c.op[0])} cy={Y(c.op[1])} r={5.5} fill="var(--s1)" stroke="var(--card)" strokeWidth={2} data-op />}
      </svg>
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[.71875rem] text-[var(--color-mute)]">
        {point && (
          <span className="text-[var(--color-ink)]">
            ● {at ? "" : W.opNow[lang]} <Eq s={`${c.x.sym} = ${show(point[0], c.x.unit)}, ${c.y.sym} = ${show(point[1], c.y.unit)}`} />
          </span>
        )}
        {alt && <span>◇ ┄ {W.if[lang]}</span>}
        {c.locus && <span>┈ {W.locus[lang]}</span>}
      </figcaption>
    </figure>
  );
}
