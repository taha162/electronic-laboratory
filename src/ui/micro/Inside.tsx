"use client";
/**
 * Pictures of the inside of a semiconductor part. QUALITATIVE: widths, heights and speeds follow the
 * state of the part (View.shape) but are not to scale; the frame around them says so.
 */
import { useId } from "react";
import type { Shape, View } from "@/lab/microscope";
import { useT } from "../i18n";
import { W } from "./words";

const E = "var(--s1)",
  H = "var(--s2)",
  N = "color-mix(in srgb, var(--s1) 16%, var(--card))",
  P = "color-mix(in srgb, var(--s2) 16%, var(--card))",
  LINE = "var(--draw)";
const LIGHT: Record<string, string> = { LED_RED: "#e5341f", LED_YEL: "#d99a00", LED_GRN: "#1fa34a" };

/** seconds for one step of the carriers: a stronger current moves faster, on a logarithmic scale */
const pace = (flow: number) => `${(3.2 - 2.4 * Math.min(Math.abs(flow), 1)).toFixed(2)}s`;

const Electron = ({ x, y, r = 3.4 }: { x: number; y: number; r?: number }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={E} />
    <path d={`M${x - 1.7} ${y}h3.4`} stroke="var(--card)" strokeWidth={1.1} />
  </g>
);
const Hole = ({ x, y, r = 3.4 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill="var(--card)" stroke={H} strokeWidth={1.6} />;

/** a field of carriers that moves by one step of its grid and starts again, so that it never jumps */
function Carriers({ of, box: [x0, y0, x1, y1], dir, flow, moving, gap = 24, clip, rise }: { of: "e" | "h"; box: [number, number, number, number]; dir: -1 | 0 | 1; flow: number; moving: boolean; gap?: number; clip?: string; rise?: boolean }) {
  const id = useId();
  const pts: [number, number][] = [];
  let row = 0;
  for (let y = y0 + 9; y <= y1 - 5 + (rise ? 34 : 0); y += 17, row++) for (let x = x0 - gap; x <= x1 + gap; x += gap) pts.push([x + (row % 2 ? gap / 2 : 3), y]);
  const C = of === "e" ? Electron : Hole;
  const run = moving && dir !== 0 && flow !== 0;
  return (
    <>
      {!clip && (
        <clipPath id={id}>
          <rect x={x0} y={y0} width={Math.max(x1 - x0, 0)} height={y1 - y0} />
        </clipPath>
      )}
      <g clipPath={`url(#${clip ?? id})`}>
        <g data-carriers={run ? "run" : "still"} style={run ? ({ "--step": `${dir * gap}px`, animationDuration: pace(flow) } as React.CSSProperties) : undefined} className={run ? (rise ? "carriers-up" : "carriers") : undefined}>
          {pts.map(([x, y]) => (
            <C key={`${x},${y}`} x={x} y={y} />
          ))}
        </g>
      </g>
    </>
  );
}
/** fixed charges left behind in a depletion region */
function Ions({ x0, x1, y0, y1, sign }: { x0: number; x1: number; y0: number; y1: number; sign: "+" | "−" }) {
  const out: React.ReactNode[] = [];
  const n = Math.max(Math.floor((x1 - x0) / 13), x1 - x0 > 6 ? 1 : 0);
  for (let i = 0; i < n; i++)
    for (let y = y0 + 12; y < y1; y += 17)
      out.push(
        <text key={`${i},${y}`} x={x0 + ((i + 0.5) * (x1 - x0)) / n} y={y + 3} textAnchor="middle" fontSize={11} fontWeight={700} fill={LINE} opacity={0.65}>
          {sign}
        </text>,
      );
  return <>{out}</>;
}
const Tag = ({ x, y, s, size = 14 }: { x: number; y: number; s: string; size?: number }) => (
  <text x={x} y={y} textAnchor="middle" fontSize={size} fontWeight={700} fill={LINE} stroke="var(--card)" strokeWidth={3} paintOrder="stroke">
    {s}
  </text>
);
/** conventional current beside a terminal */
function Current({ x, y, dir, show, up }: { x: number; y: number; dir: number; show: boolean; up?: boolean }) {
  if (!show) return null;
  const s = dir < 0 ? -1 : 1;
  return <path d="M-11 0H7M2 -4.5L8 0L2 4.5" transform={`translate(${x} ${y}) rotate(${up ? -90 : 0}) scale(${s} 1)`} fill="none" stroke="var(--i-flow)" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />;
}

function Junction({ v, moving, model }: { v: View; moving: boolean; model?: string }) {
  const { lang } = useT();
  const { dep, flow } = v.shape;
  const region = v.region?.id ?? "zero";
  const d = 7 + dep * 50;
  const [L, R, Y0, Y1, M] = [34, 326, 16, 112, 180];
  const on = region === "forward",
    burst = region === "breakdown";
  const dir = on ? 1 : burst ? -1 : 0;
  const h = 10 + 56 * Math.pow(dep, 0.75);
  const base = 192;
  const color = model ? LIGHT[model] : undefined;
  return (
    <svg viewBox="0 0 360 214" className="w-full" direction="ltr" aria-hidden data-picture="junction">
      <rect x={L} y={Y0} width={M - L} height={Y1 - Y0} fill={P} />
      <rect x={M} y={Y0} width={R - M} height={Y1 - Y0} fill={N} />
      <rect x={M - d} y={Y0} width={2 * d} height={Y1 - Y0} className="fill-card" />
      <rect x={M - d} y={Y0} width={2 * d} height={Y1 - Y0} fill="none" stroke={LINE} strokeDasharray="4 3" strokeWidth={1} />
      <Ions x0={M - d} x1={M} y0={Y0} y1={Y1} sign="−" />
      <Ions x0={M} x1={M + d} y0={Y0} y1={Y1} sign="+" />
      {/* forward: both kinds cross and overlap at the junction; breakdown: they are born there and part */}
      <Carriers of="h" box={[L, Y0, on ? M + d * 0.7 : burst ? M : M - d, Y1]} dir={dir as -1 | 0 | 1} flow={flow} moving={moving} />
      <Carriers of="e" box={[on ? M - d * 0.7 : burst ? M : M + d, Y0, R, Y1]} dir={-dir as -1 | 0 | 1} flow={flow} moving={moving} />
      <rect x={L} y={Y0} width={R - L} height={Y1 - Y0} fill="none" stroke={LINE} strokeWidth={1.6} />
      <path d={`M8 ${(Y0 + Y1) / 2}H${L}M${R} ${(Y0 + Y1) / 2}H352`} stroke={LINE} strokeWidth={2} />
      <Tag x={L + 16} y={Y0 + 17} s="p" />
      <Tag x={R - 16} y={Y0 + 17} s="n" />
      <Tag x={16} y={(Y0 + Y1) / 2 - 8} s="A" />
      <Tag x={344} y={(Y0 + Y1) / 2 - 8} s="K" />
      <Current x={19} y={(Y0 + Y1) / 2 + 15} dir={flow} show={flow !== 0} />
      <Current x={341} y={(Y0 + Y1) / 2 + 15} dir={flow} show={flow !== 0} />
      {on && color && (
        <g stroke={color} strokeWidth={2.2} fill="none" strokeLinecap="round" className={moving ? "photons" : undefined} data-photons>
          {[-16, 0, 16].slice(0, flow > 0.75 ? 3 : flow > 0.4 ? 2 : 1).map((x) => (
            <path key={x} d={`M${M + x} ${Y0 + 26}q4 -4 0 -8t0 -8t0 -8t0 -8M${M + x - 4} ${Y0 - 2}l4 -6l4 6`} />
          ))}
        </g>
      )}
      {/* the barrier an electron of the n side has to climb */}
      <path d={`M${L} ${base - h}H${M - d}C${M - d * 0.2} ${base - h} ${M + d * 0.2} ${base} ${M + d} ${base}H${R}`} fill="none" stroke={E} strokeWidth={2.4} />
      <path d={`M${L + 34} ${base}V${base - h}M${L + 30} ${base}h8M${L + 30} ${base - h}h8`} stroke={LINE} strokeWidth={1.2} fill="none" />
      <path d={`M${L + 34} ${base}H${M + d}`} stroke={LINE} strokeWidth={0.8} strokeDasharray="2 4" />
      <Electron x={R - 30} y={base - 7} />
      <Electron x={R - 48} y={base - 7} />
      <Electron x={R - 66} y={base - 7} />
      <text x={M} y={base + 17} textAnchor="middle" fontSize={11.5} fill="var(--draw-note)">
        {W.barrier[lang]}
      </text>
    </svg>
  );
}

function Bipolar({ v, moving }: { v: View; moving: boolean }) {
  const { dep, dep2, flow, flow2 } = v.shape;
  const pnp = v.kind === "PNP";
  const region = v.region?.id ?? "cutoff";
  const [L, R, Y0, Y1, B0, B1] = [30, 330, 18, 118, 128, 168];
  const outer = pnp ? P : N,
    inner = pnp ? N : P;
  const main = pnp ? "h" : "e",
    minor = pnp ? "e" : "h";
  const d1 = 3 + dep * 16,
    d2 = 3 + dep2 * 60;
  const through = region === "active" || region === "sat" || region === "inverse";
  const dir = region === "inverse" ? -1 : 1;
  const mid = (Y0 + Y1) / 2;
  // conventional current follows holes and runs against electrons
  const s = pnp ? 1 : -1;
  return (
    <svg viewBox="0 0 360 168" className="w-full" direction="ltr" aria-hidden data-picture="bipolar">
      <rect x={L} y={Y0} width={B0 - L} height={Y1 - Y0} fill={outer} />
      <rect x={B0} y={Y0} width={B1 - B0} height={Y1 - Y0} fill={inner} />
      <rect x={B1} y={Y0} width={R - B1} height={Y1 - Y0} fill={outer} />
      {[
        [B0 - d1, B0 + Math.min(d1, 8)],
        [B1 - Math.min(d2, 8), B1 + d2],
      ].map(([a, b]) => (
        <g key={a}>
          <rect x={a} y={Y0} width={b - a} height={Y1 - Y0} className="fill-card" />
          <rect x={a} y={Y0} width={b - a} height={Y1 - Y0} fill="none" stroke={LINE} strokeDasharray="4 3" strokeWidth={1} />
        </g>
      ))}
      {through ? (
        <Carriers of={main} box={[L, Y0, R, Y1]} dir={dir as 1 | -1} flow={flow} moving={moving} />
      ) : (
        <>
          <Carriers of={main} box={[L, Y0, B0 - d1, Y1]} dir={0} flow={0} moving={false} />
          <Carriers of={main} box={[B1 + d2, Y0, R, Y1]} dir={0} flow={0} moving={false} />
        </>
      )}
      {/* a flooded base in saturation, else the few carriers I_B brings */}
      <Carriers of={minor} box={[B0 + 4, region === "sat" ? Y0 : mid + 12, B1 - 2, Y1]} dir={through && flow2 !== 0 ? -1 : 0} flow={flow2} moving={moving} gap={region === "sat" ? 13 : 19} rise />
      <rect x={L} y={Y0} width={R - L} height={Y1 - Y0} fill="none" stroke={LINE} strokeWidth={1.6} />
      <path d={`M6 ${mid}H${L}M${R} ${mid}H354M${(B0 + B1) / 2} ${Y1}V158`} stroke={LINE} strokeWidth={2} />
      <Tag x={L + 15} y={Y0 + 16} s={pnp ? "p" : "n"} />
      <Tag x={(B0 + B1) / 2} y={Y0 + 16} s={pnp ? "n" : "p"} />
      <Tag x={R - 15} y={Y0 + 16} s={pnp ? "p" : "n"} />
      <Tag x={15} y={mid - 9} s="E" />
      <Tag x={345} y={mid - 9} s="C" />
      <Tag x={(B0 + B1) / 2 + 16} y={154} s="B" />
      <Current x={17} y={mid + 15} dir={s * dir} show={through && flow !== 0} />
      <Current x={343} y={mid + 15} dir={s * dir} show={through && flow !== 0} />
      <Current x={(B0 + B1) / 2 - 14} y={144} dir={pnp ? -1 : 1} show={through && flow2 !== 0} up />
    </svg>
  );
}

const poly = (p: [number, number][]) => p.map((q) => q.join()).join(" ");
/** how far the channel is open at both ends; it never quite vanishes at the drain while current flows */
const ends = ({ open, taper }: Shape, swapped: boolean): [number, number] => (swapped ? [open, open] : [open, open * taper]);

function Mosfet({ v, moving }: { v: View; moving: boolean }) {
  const { lang } = useT();
  const swapped = v.region?.id === "swapped";
  const [a, b] = ends(v.shape, swapped);
  const id = useId();
  const [X0, X1, Y] = [112, 248, 72];
  // pinched off: the channel ends a little before the drain
  const end = v.shape.open > 0 && b < 0.02 ? X1 - 14 : X1;
  const ch: [number, number][] = [[X0 - 2, Y], [end + (end === X1 ? 2 : 0), Y], [end + (end === X1 ? 2 : 0), Y + (b > 0.02 ? 4 + 20 * b : 1)], [X0 - 2, Y + 4 + 20 * a]];
  const on = v.shape.open > 0;
  const flows = v.shape.flow !== 0;
  return (
    <svg viewBox="0 0 360 186" className="w-full" direction="ltr" aria-hidden data-picture="mosfet">
      <defs>
        <clipPath id={id}>
          <polygon points={poly([[60, Y + 1], [end, Y + 1], [end, Y + 6 + 20 * b], [X0, Y + 6 + 20 * a], [X0, 104], [60, 104]])} />
        </clipPath>
      </defs>
      <rect x={24} y={Y} width={312} height={92} fill={P} stroke={LINE} strokeWidth={1.6} />
      <Carriers of="h" box={[30, 118, 330, 162]} dir={0} flow={0} moving={false} gap={30} />
      <rect x={44} y={Y} width={X0 - 44} height={34} fill={N} stroke={LINE} strokeWidth={1.2} />
      <rect x={X1} y={Y} width={316 - X1} height={34} fill={N} stroke={LINE} strokeWidth={1.2} />
      {on && <polygon points={poly(ch)} fill="color-mix(in srgb, var(--s1) 45%, var(--card))" stroke={E} strokeWidth={1.2} data-channel />}
      <Carriers of="e" box={[X1 + 4, Y + 2, 314, Y + 33]} dir={0} flow={0} moving={false} gap={20} />
      {on ? <Carriers of="e" box={[60, Y - 6, X1, 104]} dir={swapped ? -1 : 1} flow={v.shape.flow} moving={moving && flows} gap={18} clip={id} /> : <Carriers of="e" box={[46, Y + 2, X0 - 2, Y + 33]} dir={0} flow={0} moving={false} gap={20} />}
      <rect x={X0 - 6} y={Y - 10} width={X1 - X0 + 12} height={10} fill="url(#ox)" stroke={LINE} strokeWidth={1} className="fill-card" />
      <path d={Array.from({ length: 18 }, (_, i) => `M${X0 - 4 + i * 8} ${Y}l7 -10`).join("")} stroke="var(--draw-faint)" strokeWidth={1.2} />
      <rect x={X0 - 6} y={Y - 26} width={X1 - X0 + 12} height={16} fill="var(--draw-faint)" stroke={LINE} strokeWidth={1.2} />
      <path d={`M180 ${Y - 26}V18M78 ${Y}V18M282 ${Y}V18`} stroke={LINE} strokeWidth={2} />
      <Tag x={62} y={30} s="S" />
      <Tag x={196} y={30} s="G" />
      <Tag x={298} y={30} s="D" />
      <Tag x={56} y={Y + 28} s="n" size={12} />
      <Tag x={304} y={Y + 28} s="n" size={12} />
      <Tag x={40} y={156} s="p" />
      <Current x={266} y={36} dir={-v.shape.flow} show={flows} up />
      <Current x={94} y={36} dir={v.shape.flow} show={flows} up />
      <text x={180} y={181} textAnchor="middle" fontSize={11.5} fill="var(--draw-note)">
        ▨ {W.oxide[lang]}
      </text>
    </svg>
  );
}

function Jfet({ v, moving }: { v: View; moving: boolean }) {
  const swapped = v.region?.id === "swapped";
  const [a, b] = ends(v.shape, swapped);
  const id = useId();
  const [Y0, Y1, X0, X1] = [46, 126, 118, 242];
  const half = (Y1 - Y0) / 2,
    mid = (Y0 + Y1) / 2;
  const [oa, ob] = [a * (half - 5), b > 0.02 ? Math.max(b * (half - 5), 3) : v.shape.flow ? 2.5 : 0];
  const top: [number, number][] = [[X0 - 10, Y0], [X1 + 10, Y0], [X1 + 4, mid - ob], [X0 - 4, mid - oa]];
  const low = top.map(([x, y]): [number, number] => [x, 2 * mid - y]);
  const flows = v.shape.flow !== 0;
  return (
    <svg viewBox="0 0 360 172" className="w-full" direction="ltr" aria-hidden data-picture="jfet">
      <defs>
        <clipPath id={id}>
          <polygon points={poly([[30, Y0], [X0 - 10, Y0], [X0 - 4, mid - oa], [X1 + 4, mid - ob], [X1 + 10, Y0], [330, Y0], [330, Y1], [X1 + 10, Y1], [X1 + 4, mid + ob], [X0 - 4, mid + oa], [X0 - 10, Y1], [30, Y1]])} />
        </clipPath>
      </defs>
      <rect x={30} y={Y0} width={300} height={Y1 - Y0} fill={N} />
      <Carriers of="e" box={[30, Y0 - 1, 330, Y1]} dir={flows ? (swapped ? -1 : 1) : 0} flow={v.shape.flow} moving={moving} gap={20} clip={id} />
      {[top, low].map((p, i) => (
        <g key={i} data-depletion>
          <polygon points={poly(p)} className="fill-card" />
          <polygon points={poly(p)} fill="none" stroke={LINE} strokeWidth={1} strokeDasharray="4 3" />
        </g>
      ))}
      <rect x={30} y={Y0} width={300} height={Y1 - Y0} fill="none" stroke={LINE} strokeWidth={1.6} />
      <rect x={X0} y={Y0 - 14} width={X1 - X0} height={14} fill={P} stroke={LINE} strokeWidth={1.2} />
      <rect x={X0} y={Y1} width={X1 - X0} height={14} fill={P} stroke={LINE} strokeWidth={1.2} />
      <path d={`M180 ${Y0 - 14}V10M180 ${Y1 + 14}V160H262M6 ${mid}H30M330 ${mid}H354`} stroke={LINE} strokeWidth={2} fill="none" />
      <Tag x={196} y={20} s="G" />
      <Tag x={274} y={165} s="G" />
      <Tag x={15} y={mid - 9} s="S" />
      <Tag x={345} y={mid - 9} s="D" />
      <Tag x={X0 + 12} y={Y0 - 2} s="p" size={11} />
      <Tag x={X0 + 12} y={Y1 + 11} s="p" size={11} />
      <Tag x={44} y={Y0 + 16} s="n" />
      <Current x={17} y={mid + 15} dir={-v.shape.flow} show={flows} />
      <Current x={343} y={mid + 15} dir={-v.shape.flow} show={flows} />
    </svg>
  );
}

export function Inside({ v, moving, model }: { v: View; moving: boolean; model?: string }) {
  if (v.kind === "D" || v.kind === "Z" || v.kind === "LED") return <Junction v={v} moving={moving} model={v.kind === "LED" ? model ?? "LED_RED" : undefined} />;
  if (v.kind === "NPN" || v.kind === "PNP") return <Bipolar v={v} moving={moving} />;
  if (v.kind === "NMOS") return <Mosfet v={v} moving={moving} />;
  return <Jfet v={v} moving={moving} />;
}
/** the key of the picture for this state (words.ts, PICTURE) */
export function pictureKey(v: View): string {
  const r = v.region?.id ?? "zero";
  if (v.kind === "LED" && r === "forward") return "led.forward";
  if (v.kind === "D" || v.kind === "Z" || v.kind === "LED") return `pn.${r}`;
  if (r === "swapped") return "fet.swapped";
  return `${v.kind === "NJF" ? "jfet" : v.kind === "NMOS" ? "mos" : "bjt"}.${r}`;
}
export function Key({ v }: { v: View }) {
  const { lang } = useT();
  const item = (icon: React.ReactNode, s: string) => (
    <span className="flex items-center gap-1.5">
      <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden>
        {icon}
      </svg>
      {s}
    </span>
  );
  return (
    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[.71875rem]">
      {item(<Electron x={7} y={7} r={5} />, W.electron[lang])}
      {item(<Hole x={7} y={7} r={5} />, W.hole[lang])}
      {v.kind !== "NMOS" && item(<rect x={1} y={2} width={12} height={10} fill="none" stroke={LINE} strokeDasharray="3 2" />, W.depl[lang])}
      {v.kind === "LED" && v.region?.id === "forward" && item(<path d="M7 13q3 -3 0 -6t0 -6" stroke="var(--draw)" strokeWidth={1.8} fill="none" />, W.light[lang])}
    </p>
  );
}
