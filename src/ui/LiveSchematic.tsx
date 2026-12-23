"use client";
import { memo } from "react";
import type { Analysis, Combo, Net, PartInfo, Path, Quantity, Target } from "@/lab/analysis";
import { textW, wiperPath, type DLine, type DPart, type DPort, type Drawing } from "@/lab/liveSchematic";
import { CURRENT_COLOR, FLOAT_COLOR, flowLook, netColor } from "@/lab/scale";
import type { Pt } from "@/lab/schematicLayout";
import { reading } from "@/lab/units";
import { Body } from "./Schematic";

/** grid unit in SVG user units */
export const U = 10;
// colours follow the theme (globals.css)
const INK = "var(--draw)";
const FAINT = "var(--draw-faint)";
const PAPER = "var(--paper)";
const SW = 1.5;
/** names stay readable where a line passes behind them */
const HALO = { stroke: PAPER, strokeWidth: 2.6, strokeLinejoin: "round", paintOrder: "stroke" } as const;
const d = (pts: Pt[]) => `M${pts.map((p) => `${p[0] * U} ${p[1] * U}`).join("L")}`;
export const centreOf = (p: DPart): Pt => p.at ?? [p.a![0] + (p.b![0] - p.a![0]) * p.pos, p.a![1] + (p.b![1] - p.a![1]) * p.pos];
/** half the length of the drawn body along its axis (units) */
function half(p: DPart) {
  const L = p.a && p.b ? Math.hypot(p.a[0] - p.b[0], p.a[1] - p.b[1]) : 4;
  const h = /^(M|FG|SPK)$/.test(p.sym) ? 1.1 : p.sym === "C" || p.sym === "CP" ? 0.35 : p.sym === "D" || p.sym === "Z" || p.sym === "LED" ? 0.65 : 1.2;
  return Math.min(h, L / 2 - 0.15);
}
/** the two wires of a part outside its body, each from its socket inwards */
export function partLeads(p: DPart): Pt[][] {
  if (p.leads && p.at) return p.leads.map((l) => [...l].reverse());
  if (!p.a || !p.b) return [];
  const c = centreOf(p),
    h = half(p),
    L = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) || 1;
  const u: Pt = [(p.b[0] - p.a[0]) / L, (p.b[1] - p.a[1]) / L];
  const A: Pt[] = [p.a, [c[0] - u[0] * h, c[1] - u[1] * h]],
    B: Pt[] = [p.b, [c[0] + u[0] * h, c[1] + u[1] * h]];
  return p.w ? [A, wiperPath(p.w, p.a, p.b, c), B] : [A, B];
}

export function Arrow({ at, dir, size = 5, fill }: { at: Pt; dir: Pt; size?: number; fill: string }) {
  const a = (Math.atan2(dir[1], dir[0]) * 180) / Math.PI;
  return <path d={`M${size} 0L${-size * 0.75} ${size * 0.7}L${-size * 0.75} ${-size * 0.7}Z`} transform={`translate(${at[0] * U} ${at[1] * U}) rotate(${a})`} fill={fill} />;
}

/* ---------------------------------------------------------------- */
/* symbols                                                            */
/* ---------------------------------------------------------------- */
function TransistorBody({ p }: { p: DPart }) {
  const face = p.face ?? "w",
    rot = face === "w" ? 0 : face === "e" ? 180 : face === "n" ? 90 : -90;
  const k = p.flip ? -1 : 1;
  const fet = p.sym === "NJF" || p.sym === "NMOS";
  return (
    <g transform={`translate(${p.at![0] * U} ${p.at![1] * U}) rotate(${rot}) scale(1 ${k})`} stroke="currentColor" strokeWidth={SW} fill="none">
      {p.sym === "NMOS" ? (
        <>
          <path d="M-20 0H-4M-4 -8V8" />
          <path d="M0 -10.5V-5.5M0 -2.5V2.5M0 5.5V10.5" strokeWidth={2.4} />
          <path d="M0 -8H10V-20M0 8H10V20M0 0H10V8" />
          <path d="M1 0l6 -3v6z" fill="currentColor" stroke="none" />
        </>
      ) : fet ? (
        <>
          <path d="M0 -11V11" strokeWidth={2.4} />
          <path d="M-20 0H0M0 -8H10V-20M0 8H10V20" />
          <path d="M-1.5 0l-6.5 -3.2v6.4z" fill="currentColor" stroke="none" />
        </>
      ) : (
        <>
          <circle cx={3} r={13} strokeWidth={1} />
          <path d="M0 -9V9" strokeWidth={2.6} />
          <path d="M-20 0H0M0 -4.5L10 -12V-20M0 4.5L10 12V20" />
          <path d={p.sym === "NPN" ? "M8.7 11L3 10.2L6.3 5.8Z" : "M1.6 5.7L4 11L7.4 6.5Z"} fill="currentColor" stroke="none" />
        </>
      )}
    </g>
  );
}

function Symbol({ p, letter }: { p: DPart; letter?: string }) {
  if (p.at && p.leads)
    return (
      <g>
        <TransistorBody p={p} />
        {p.leads.map((l, i) => l.length > 1 && <path key={i} d={d(l)} stroke="currentColor" strokeWidth={SW} fill="none" strokeLinejoin="round" />)}
      </g>
    );
  if (p.sym === "XFMR") {
    // the transformer's secondary with its three taps
    const [x, y] = p.at!;
    const k = p.flip ? -1 : 1;
    const loops = Array.from({ length: 8 }, () => `a5 5 0 0 ${k > 0 ? 1 : 0} 0 10`).join("");
    return (
      <g fill="none" stroke="currentColor" strokeWidth={SW}>
        <path d={`M${x * U} ${(y - 4) * U}${loops}`} />
        <path d={`M${x * U - 9 * k} ${(y - 4) * U}v80M${x * U - 12 * k} ${(y - 4) * U}v80`} strokeWidth={1.2} />
        {p.taps!.map((t) => (
          <path key={t.jack} d={`M${x * U} ${t.at[1] * U}H${t.at[0] * U}`} />
        ))}
        {p.taps!.map((t) => (
          <text key={t.jack + "t"} x={(x + 1.35 * k) * U} y={t.at[1] * U + (t.at[1] < y ? -3 : 8.5)} fontSize={6.5} fill="currentColor" stroke="none" textAnchor="middle">
            {t.jack === "tr:ac.ct" ? "0V" : "9V"}
          </text>
        ))}
      </g>
    );
  }
  const c = p.sym === "FGR" ? p.at! : centreOf(p);
  const [a, b] = [p.a!, p.b!];
  const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (p.sym === "FG" || p.sym === "FGR") {
    return (
      <g>
        <path d={p.sym === "FG" ? `M${a[0] * U} ${a[1] * U}V${(c[1] - 1.1) * U}` : `M${a[0] * U} ${a[1] * U}H${(c[0] + 1.1) * U}`} stroke="currentColor" strokeWidth={SW} />
        <path d={`M${c[0] * U} ${(c[1] + 1.1) * U}V${b[1] * U}m-7 0h14m-11.5 3h9m-6.5 3h4`} stroke="currentColor" strokeWidth={SW} fill="none" />
        <g transform={`translate(${c[0] * U} ${c[1] * U})`}>
          <Body t={letter === "SQ" ? "SQ" : letter === "TRI" ? "M" : "AC"} m={letter === "TRI" ? "⋀" : undefined} />
        </g>
      </g>
    );
  }
  const h = half(p);
  const wires = partLeads(p).filter((_, i) => !(p.w && i === 1));
  const upright = p.sym === "M" || p.sym === "SPK";
  const sw = p.sym === "SW";
  const ext = p.sym === "EXT";
  return (
    <g>
      {wires.map((w, i) => (
        <path key={i} d={d(w)} stroke="currentColor" strokeWidth={SW} fill="none" strokeDasharray={ext ? "2 2.5" : undefined} />
      ))}
      <g transform={`translate(${c[0] * U} ${c[1] * U}) rotate(${upright ? 0 : ang})${h < 1.2 && L < 3 && !upright ? ` scale(${h / 1.2})` : ""}`}>
        {sw ? (
          // push button, normally open
          <path d="M-12 0H-7M12 0H7M-7 -5H7M0 -5V-10" stroke="currentColor" strokeWidth={SW} fill="none" />
        ) : ext ? (
          <rect x={-12} y={-5} width={24} height={10} rx={2} fill={PAPER} stroke="currentColor" strokeWidth={1.1} strokeDasharray="2 2.5" />
        ) : p.sym === "SPK" ? (
          <path d="M-5 -5h5v10h-5zM0 -5l7 -6v22l-7 -6" fill={PAPER} stroke="currentColor" strokeWidth={SW} />
        ) : (
          <Body t={p.sym === "POT" || p.sym === "RHEO" ? "R" : p.sym} m={letter} />
        )}
      </g>
      {p.w && !ext && <WiperHead pts={wiperPath(p.w, a, b, c)} />}
      {p.w && ext && <path d={d(wiperPath(p.w, a, b, c))} stroke="currentColor" strokeWidth={1.1} strokeDasharray="2 2.5" fill="none" />}
      {p.sym === "RHEO" && <Rheostat p={p} c={c} />}
      {p.sym === "RV" && null}
    </g>
  );
}
function WiperHead({ pts }: { pts: Pt[] }) {
  const [q, t] = pts.slice(-2);
  return (
    <g>
      <path d={d(pts)} stroke="currentColor" strokeWidth={SW} fill="none" />
      <Arrow at={t} dir={[t[0] - q[0], t[1] - q[1]]} size={4.2} fill="currentColor" />
    </g>
  );
}
/** two terminals of a pot in use: the wiper is tied to one socket, the far end of the track is free */
function Rheostat({ p, c }: { p: DPart; c: Pt }) {
  const f = p.free!;
  const vert = p.a![0] === p.b![0];
  const q: Pt = vert ? [-p.side * 1.5, 0] : [0, p.side * 1.5];
  const tip: Pt = [c[0] + q[0] * 0.35, c[1] + q[1] * 0.35];
  return (
    <g>
      <circle cx={f[0] * U} cy={f[1] * U} r={1.8} fill={PAPER} stroke="currentColor" strokeWidth={1} />
      <Arrow at={tip} dir={[-q[0], -q[1]]} size={4.2} fill="currentColor" />
    </g>
  );
}

/** name and value beside a symbol */
function Names({ p, line2, color2 }: { p: DPart; line2?: string; color2?: string }) {
  const c = p.sym === "XFMR" ? ([p.at![0] - (p.flip ? -1.4 : 1.4), p.at![1]] as Pt) : p.sym === "FGR" ? p.at! : centreOf(p);
  const vert = p.at ? true : p.a![0] === p.b![0] || p.a![1] !== p.b![1];
  const v = line2 ?? p.value;
  const off = p.at && p.leads ? (p.face === "n" || p.face === "s" ? 1.8 : 2) : p.sym === "M" || p.sym === "FG" || p.sym === "SPK" ? 1.5 : p.sym === "LED" && p.side > 0 ? 1.75 : 0.95;
  if (p.sym === "FGR")
    return (
      <g fontSize={8.5} fill="currentColor" textAnchor="middle">
        <text x={c[0] * U} y={(c[1] - 1.5) * U}>
          {p.label}
        </text>
      </g>
    );
  // the arms of a bridge: outside it
  const slant = !p.at && p.a![0] !== p.b![0] && p.a![1] !== p.b![1];
  const rise = slant ? ((p.b![0] - p.a![0]) * (p.b![1] - p.a![1]) < 0 ? p.side : -p.side) * 7 : 0;
  if (vert)
    return (
      <g fontSize={8.5} fill="currentColor" textAnchor={p.side > 0 ? "start" : "end"} transform={slant ? `translate(${-3 * p.side} ${rise})` : undefined}>
        <text x={(c[0] + off * p.side) * U} y={c[1] * U + (v ? -1.5 : 3)} fontWeight={600}>
          {p.label}
        </text>
        {v && (
          <text x={(c[0] + off * p.side) * U} y={c[1] * U + 8} fontSize={7.5} fill={color2 ?? "currentColor"} fontWeight={color2 ? 700 : 400}>
            {v}
          </text>
        )}
      </g>
    );
  // lying parts: name and value on one line, so that stacked ones do not run into each other
  const big = p.sym === "M" || p.sym === "FG" || p.sym === "SPK";
  return (
    <text x={c[0] * U} y={(c[1] + (p.side > 0 ? -0.9 : 1.6) + (big ? -0.4 * p.side : 0)) * U} fontSize={8.5} fill="currentColor" textAnchor="middle" fontWeight={600}>
      {p.label}
      {v && (
        <tspan dx={p.label ? 3 : 0} fontSize={7.5} fill={color2 ?? "currentColor"} fontWeight={color2 ? 700 : 400}>
          {v}
        </tspan>
      )}
    </text>
  );
}

function Port({ p }: { p: DPort }) {
  const x = p.at[0] * U,
    y = p.at[1] * U;
  if (p.kind === "gnd") {
    const r = p.dir === "s" ? 0 : p.dir === "n" ? 180 : p.dir === "e" ? -90 : 90;
    return <path d="M0 0V8M-7 8H7M-4.5 11.5H4.5M-2 15H2" transform={`translate(${x} ${y}) rotate(${r})`} stroke="currentColor" strokeWidth={SW} fill="none" />;
  }
  const [dx, dy] = p.dir === "n" ? [0, -1] : p.dir === "s" ? [0, 1] : p.dir === "e" ? [1, 0] : [-1, 0];
  const w = textW(p.text) * U + (p.kind === "probe" ? 6 : 0);
  const col = p.kind === "probe" ? (p.text.startsWith("CH1") ? "var(--draw-ch1)" : "var(--draw-ch2)") : "currentColor";
  const tx = x + dx * (10 + (dx ? w / 2 - 2 : 0)),
    ty = y + dy * 13;
  return (
    <g color={col}>
      {p.kind === "probe" ? (
        <g>
          <path d={`M${x} ${y}l${dx * 7} ${dy * 7}`} stroke="currentColor" strokeWidth={SW} />
          <rect x={tx - w / 2} y={ty - 6} width={w} height={12} rx={3} fill={p.text.startsWith("CH1") ? "var(--draw-ch1-bg)" : "var(--draw-ch2-bg)"} stroke="currentColor" strokeWidth={1} />
        </g>
      ) : p.kind === "supply" ? (
        // a supply of the trainer: a bar the cord ends on
        <path d={dx ? `M${x} ${y}h${dx * 6}m0 -6v12` : `M${x} ${y}v${dy * 6}m-7 0h14`} stroke="currentColor" strokeWidth={dy || dx ? 2 : SW} fill="none" />
      ) : (
        // the board's own supply rail, joined inside it
        <path d={`M${x} ${y}l${dx * 7} ${dy * 7}`} stroke="currentColor" strokeWidth={1.2} strokeDasharray="2 1.6" />
      )}
      <text x={tx} y={ty + 3} fontSize={8.5} fontWeight={p.kind === "rail" ? 400 : 700} fontStyle={p.kind === "rail" ? "italic" : undefined} fill="currentColor" textAnchor="middle">
        {p.text}
      </text>
    </g>
  );
}

/* ---------------------------------------------------------------- */
/* the drawing itself: changes only when the wiring does               */
/* ---------------------------------------------------------------- */
const lineColor = (l: DLine) => (l.faint ? FAINT : l.kind === "cord" || l.kind === "clip" ? `var(--cord-${l.color ?? "black"})` : l.kind === "lead" ? "var(--draw-lead)" : INK);

export const Sheet = memo(function Sheet({ g, letters, plain }: { g: Drawing; letters: Record<string, string>; plain: boolean }) {
  return (
    <g>
      {g.blocks.map((b, i) => (
        <text key={i} x={b.at[0] * U} y={b.at[1] * U} fontSize={8.5} fill="var(--draw-note)" fontStyle="italic">
          {b.label}
        </text>
      ))}
      {g.lines.map((l, i) => (
        <path key={i} d={d(l.pts)} stroke={lineColor(l)} strokeWidth={l.kind === "cord" || l.kind === "clip" ? 2.2 : SW} fill="none" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={l.crossing ? "4 3" : undefined} />
      ))}
      {g.parts.map((p, i) => (
        <g key={i} color={p.faint ? FAINT : INK}>
          <Symbol p={p} letter={p.id ? letters[p.id] : undefined} />
          {plain && (
            <g {...HALO}>
              <Names p={p} />
            </g>
          )}
        </g>
      ))}
      {g.ports.map((p, i) => (
        <g key={i} color={p.faint ? FAINT : INK}>
          <Port p={p} />
        </g>
      ))}
      {g.dots.map((q, i) => (
        <circle key={i} cx={q.at[0] * U} cy={q.at[1] * U} r={2.4} fill={q.faint ? FAINT : INK} />
      ))}
      {g.sockets.map((s, i) => (
        <g key={i}>
          <circle cx={s.at[0] * U} cy={s.at[1] * U} r={2.9} fill={s.used ? INK : PAPER} stroke={s.faint ? FAINT : INK} strokeWidth={1.2} />
          {s.label && (
            <text
              {...HALO}
              x={s.at[0] * U + (s.lp === "e" ? 6 : s.lp === "w" ? -6 : 0)}
              y={s.at[1] * U + (s.lp === "n" ? -6 : s.lp === "s" ? 11.5 : 2.6)}
              fontSize={7.5}
              fill={s.faint ? "var(--color-mute)" : "var(--draw-note)"}
              textAnchor={s.lp === "e" ? "start" : s.lp === "w" ? "end" : "middle"}
            >
              {s.label}
            </text>
          )}
        </g>
      ))}
    </g>
  );
});

/* ---------------------------------------------------------------- */
/* selection and path: a band under the lines                          */
/* ---------------------------------------------------------------- */
const SEL = "#ffb000",
  PATH = "#34d399";
function PartHalo({ p, color }: { p: DPart; color: string }) {
  const c = p.sym === "XFMR" || p.sym === "FGR" ? p.at! : centreOf(p);
  if (p.sym === "XFMR") return <rect x={(c[0] - 1.6) * U} y={(c[1] - 4.6) * U} width={3.6 * U} height={9.2 * U} rx={8} fill={color} opacity={0.32} />;
  return <circle cx={c[0] * U} cy={c[1] * U} r={18} fill={color} opacity={0.32} />;
}

export function Marks({ g, sel, sel2, path, netOf }: { g: Drawing; sel: Target | null; sel2: Target | null; path: Path | null; netOf: (jack: string) => number }) {
  const out: React.ReactNode[] = [];
  const band = (l: DLine, k: string, color: string, w = 9) => out.push(<path key={k} d={d(l.pts)} stroke={color} strokeWidth={w} opacity={0.42} fill="none" strokeLinecap="round" strokeLinejoin="round" />);
  if (path) {
    const cords = new Set(path.cords),
      parts = new Set(path.parts);
    g.lines.forEach((l, i) => l.id && cords.has(l.id) && band(l, `p${i}`, PATH));
    g.parts.forEach((p, i) => {
      if (!p.id || !parts.has(p.id)) return;
      out.push(<PartHalo key={`pp${i}`} p={p} color={PATH} />);
      partLeads(p).forEach((l, k) => out.push(<path key={`pl${i}.${k}`} d={d(l)} stroke={PATH} strokeWidth={9} opacity={0.42} strokeLinecap="round" fill="none" />));
    });
  }
  [sel, sel2].forEach((s, k) => {
    if (!s) return;
    if (s.kind === "part") {
      // one supply can stand at several places in the drawing
      g.parts.forEach((p, i) => (p.id === s.id || (s.id === "src.ac2" && p.id === "src.ac1")) && out.push(<PartHalo key={`s${k}${i}`} p={p} color={SEL} />));
      g.ports.forEach((p, i) => p.part === s.id && out.push(<circle key={`q${k}${i}`} cx={p.at[0] * U} cy={p.at[1] * U} r={13} fill={SEL} opacity={0.35} />));
    } else if (s.kind === "wire") g.lines.forEach((l, i) => l.id === s.id && band(l, `w${k}${i}`, SEL, 10));
    else {
      const n = netOf(s.jack);
      g.lines.forEach((l, i) => netOf(l.jack) === n && band(l, `n${k}${i}`, SEL));
      g.sockets.forEach((q, i) => netOf(q.jack) === n && out.push(<circle key={`j${k}${i}`} cx={q.at[0] * U} cy={q.at[1] * U} r={7} fill={SEL} opacity={0.5} />));
    }
  });
  return <g>{out}</g>;
}

/* ---------------------------------------------------------------- */
/* live values                                                        */
/* ---------------------------------------------------------------- */
/**
 * A stretch of conductor with the current through it: dashes that run with the current, or (when only
 * the size is known, as for RMS) a plain band. `i` is positive along the path.
 */
export function FlowPath({ d, i, signed, still, w = 1 }: { d: string; i: number; signed: boolean; still?: boolean; w?: number }) {
  const look = flowLook(i);
  if (!look.on) return null;
  const op = 0.35 + 0.65 * look.k;
  if (!signed) return <path d={d} stroke={CURRENT_COLOR} strokeWidth={(1.4 + 2.6 * look.k) * w} opacity={op} fill="none" strokeLinecap="round" />;
  return (
    <path
      d={d}
      stroke={CURRENT_COLOR}
      strokeWidth={(1.6 + 1.6 * look.k) * w}
      opacity={op}
      fill="none"
      strokeLinecap="round"
      strokeDasharray={`${3.2 * w} ${6.8 * w}`}
      // moved by the shared clock (lib/live.ts): user units per second, and the length of one dash and gap
      data-flow={still ? undefined : `${((i > 0 ? -10 : 10) * w) / look.seconds} ${10 * w}`}
    />
  );
}
/** `over`: on top of a voltage colour, which must stay readable on both sides of it */
function Flow({ pts, over, ...rest }: { pts: Pt[]; i: number; signed: boolean; still?: boolean; over?: boolean }) {
  if (!flowLook(rest.i).on) return null;
  return (
    <>
      {over && <path d={d(pts)} stroke={PAPER} strokeWidth={rest.signed ? 2.6 : 3.2} fill="none" strokeLinecap="round" />}
      <FlowPath d={d(pts)} {...rest} w={over ? 0.6 : 1} />
    </>
  );
}
/** the arrow that says which way, at the middle of the longest stretch (it does not depend on movement) */
function Heading({ pts, i }: { pts: Pt[]; i: number }) {
  const look = flowLook(i);
  let best = 0,
    k = 1;
  for (let j = 1; j < pts.length; j++) {
    const L = Math.abs(pts[j][0] - pts[j - 1][0]) + Math.abs(pts[j][1] - pts[j - 1][1]);
    if (L > best) (best = L), (k = j);
  }
  if (!look.on || best < 1.5) return null;
  const [a, b] = [pts[k - 1], pts[k]];
  const s = i < 0 ? -1 : 1;
  return <Arrow at={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]} dir={[(b[0] - a[0]) * s, (b[1] - a[1]) * s]} size={4 + 1.6 * look.k} fill={CURRENT_COLOR} />;
}

export interface Shown {
  xray: boolean;
  flow: boolean;
  q: Quantity;
  phase: number;
  max: number;
  still: boolean;
}
export interface Words {
  float: string;
  open: string;
  short: string;
  burnt: string;
}

export function Live({ g, an, show, words }: { g: Drawing; an: Analysis | null; show: Shown; words: Words }) {
  const varying = !!an?.period;
  const signed = !(varying && show.q === "rms");
  const netCache = new Map<string, { net: Net; v: number | null; color: string } | null>();
  const of = (jack: string) => {
    let e = netCache.get(jack);
    if (e === undefined) {
      const net = an?.netOf(jack) ?? null;
      const v = net ? an!.pickV(net, show.q, show.phase) : null;
      netCache.set(jack, (e = net ? { net, v, color: netColor(net, v, show.max, show.q, varying) } : null));
    }
    return e;
  };
  const cur = (c: Combo) => an!.pickI(c, show.q, show.phase);
  return (
    <g>
      {show.xray && an && (
        <g>
          {g.lines.map((l, i) => {
            const e = of(l.jack);
            return e && !l.faint ? <path key={i} d={d(l.pts)} stroke={e.color} strokeWidth={show.flow ? 5.5 : 3} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={e.net.state === "floating" ? "3 3" : undefined} /> : null;
          })}
          {g.parts.map((p, i) => {
            const info = p.id ? an.parts.get(p.id) : null;
            if (!info || p.faint || p.sym === "XFMR" || p.sym === "FG" || p.sym === "FGR") return null;
            const jacks = p.sym === "RHEO" ? [] : info.pins.map((q) => q.jack);
            return partLeads(p).map((l, k) => {
              const e = jacks[k] ? of(jacks[k]) : null;
              return e ? <path key={`${i}.${k}`} d={d(l)} stroke={e.color} strokeWidth={show.flow ? 5 : 2.4} fill="none" strokeLinecap="round" /> : null;
            });
          })}
          {g.sockets.map((s, i) => {
            const e = of(s.jack);
            return e && !s.faint ? <circle key={i} cx={s.at[0] * U} cy={s.at[1] * U} r={3.2} fill={e.net.state === "floating" ? PAPER : e.color} stroke={e.color} strokeWidth={1.4} /> : null;
          })}
        </g>
      )}
      {show.flow && an && (
        <g>
          {g.lines.map((l, i) => {
            const c = l.id ? an.cords.get(l.id) : null;
            if (!c || l.faint) return null;
            const x = cur(c.i);
            return (
              <g key={i}>
                <Flow pts={l.pts} i={x} signed={signed} still={show.still} over={show.xray} />
                {signed && l.kind !== "print" && <Heading pts={l.pts} i={x} />}
              </g>
            );
          })}
          {g.parts.map((p, i) => {
            const info = p.id ? an.parts.get(p.id) : null;
            if (!info || p.faint || p.sym === "XFMR" || p.sym === "FG" || p.sym === "FGR" || p.sym === "RHEO") return null;
            return partLeads(p).map((l, k) => <Flow key={`${i}.${k}`} pts={l} i={cur(info.pins[k].into)} signed={signed} still={show.still} over={show.xray} />);
          })}
        </g>
      )}
      {/* names, with the live value instead of the rating while currents are shown */}
      {g.parts.map((p, i) => {
        const info = p.id ? an?.parts.get(p.id) : null;
        const s = info ? partLine(p, info, an!, show, words) : null;
        return (
          <g key={i} color={p.faint ? "var(--color-mute)" : INK} {...HALO}>
            <Names p={p} line2={s?.text} color2={s?.color} />
          </g>
        );
      })}
      {show.xray &&
        an &&
        g.tags.map((t, i) => {
          if (t.faint) return null;
          const e = of(t.jack);
          if (!e || e.net.state === "ground") return null;
          const text = e.v === null ? words.float : reading(e.v, "V");
          return (
            <g key={i}>
              <rect x={t.at[0] * U} y={t.at[1] * U - 6} width={50} height={12} rx={3} fill={PAPER} stroke={e.color} strokeWidth={1.5} strokeDasharray={e.v === null ? "2 1.6" : undefined} />
              <text x={t.at[0] * U + 25} y={t.at[1] * U + 2.9} fontSize={8} fontWeight={700} textAnchor="middle" fill={e.v === null ? "var(--draw-note)" : INK}>
                {text}
              </text>
            </g>
          );
        })}
    </g>
  );
}

/** the second line beside a part: its current and direction, or why there is none */
function partLine(p: DPart, info: PartInfo, an: Analysis, show: Shown, words: Words): { text: string; color: string } | null {
  if (p.faint) return null;
  if (info.state === "burnt" || info.state === "short") return { text: words[info.state], color: "var(--bad-ink)" };
  if (!show.flow) return info.state === "open" && info.onBoard ? { text: `${p.value} · ${words.open}`, color: "var(--draw-note)" } : null;
  if (info.state === "open") return { text: words.open, color: "var(--draw-note)" };
  if (p.sym === "XFMR") return null; // each half has its own current: on its leads and in the inspector
  const source = info.kind === "FG";
  const signed = !(an.period && show.q === "rms");
  const x = (source && signed ? -1 : 1) * an.pickI(info.pins[0].into, show.q, show.phase);
  if (Math.abs(x) < 1e-7) return { text: "0 A", color: "var(--draw-note)" };
  let arrow = "";
  if (signed && p.a && p.b && p.sym !== "FG" && p.sym !== "FGR") {
    const s = Math.sign(x);
    const v: Pt = [(p.b[0] - p.a[0]) * s, (p.b[1] - p.a[1]) * s];
    arrow = Math.abs(v[0]) > Math.abs(v[1]) ? (v[0] > 0 ? "→ " : "← ") : v[1] > 0 ? "↓ " : "↑ ";
  }
  // a transistor is known by its collector (drain) current
  if (p.leads && p.at) arrow = p.sym === "NPN" || p.sym === "PNP" ? "Ic " : "Id ";
  return { text: `${arrow}${reading(arrow && !p.leads ? Math.abs(x) : x, "A")}`, color: CURRENT_COLOR };
}

export { FLOAT_COLOR };

/* ---------------------------------------------------------------- */
/* what is under a finger                                              */
/* ---------------------------------------------------------------- */
const toSegment = (p: Pt, a: Pt, b: Pt) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const L = dx * dx + dy * dy;
  const t = L ? Math.min(Math.max(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L, 0), 1) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
/** the nearest thing within reach (units), sockets and symbols before lines */
export function hit(g: Drawing, p: Pt, reach: number): Target | null {
  let best = reach,
    out: Target | null = null;
  const offer = (dist: number, t: Target) => {
    if (dist < best) (best = dist), (out = t);
  };
  for (const s of g.sockets) offer(Math.max(0, Math.hypot(p[0] - s.at[0], p[1] - s.at[1]) - 0.3), { kind: "net", jack: s.jack });
  for (const q of g.parts) {
    if (!q.id) continue;
    if (q.sym === "XFMR") offer(Math.max(0, Math.abs(p[0] - q.at![0]) - 1.2, Math.abs(p[1] - q.at![1]) - 4), { kind: "part", id: p[1] < q.at![1] === (q.taps![0].jack === "tr:ac.a") ? "src.ac1" : "src.ac2" });
    else {
      const c = q.sym === "FGR" ? q.at! : centreOf(q);
      offer(Math.max(0, Math.hypot(p[0] - c[0], p[1] - c[1]) - 1), { kind: "part", id: q.id });
    }
  }
  for (const q of g.ports) {
    const [dx, dy] = q.dir === "n" ? [0, -1] : q.dir === "s" ? [0, 1] : q.dir === "e" ? [1, 0] : [-1, 0];
    offer(Math.max(0, Math.hypot(p[0] - q.at[0] - dx * 1.4, p[1] - q.at[1] - dy * 1.4) - 0.8), q.part ? { kind: "part", id: q.part } : { kind: "net", jack: q.jack });
  }
  for (const l of g.lines) for (let i = 1; i < l.pts.length; i++) offer(toSegment(p, l.pts[i - 1], l.pts[i]) + 0.5, l.id && l.kind !== "print" ? { kind: "wire", id: l.id } : { kind: "net", jack: l.jack });
  return out;
}
