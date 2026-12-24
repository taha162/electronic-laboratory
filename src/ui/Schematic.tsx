"use client";
import type { El, Fig, Pt } from "@/lab/schematicTypes";

/** grid unit in SVG user units */
const U = 10;
const INK = "currentColor";
const SW = 1.6;

const P = (p: Pt) => [p[0] * U, p[1] * U] as const;

/** the transistor pin positions, in grid units (shared with the circuit data) */
export function transistorPins(at: Pt, flip?: boolean, vflip?: boolean) {
  const sx = flip ? -1 : 1;
  const sy = vflip ? -1 : 1;
  return {
    b: [at[0] - 1.5 * sx, at[1]] as Pt,
    c: [at[0] + sx, at[1] - 2 * sy] as Pt,
    e: [at[0] + sx, at[1] + 2 * sy] as Pt,
  };
}

/** body half-length (units) of a two-terminal symbol */
function half(t: string) {
  return t === "M" || t === "AC" || t === "SQ" ? 1.1 : t === "BAT" || t === "C" || t === "CP" ? 0.35 : t === "D" || t === "Z" || t === "LED" ? 0.7 : 1.2;
}

export function Body({ t, m }: { t: string; m?: string }) {
  // local frame: axis along +x, centred at 0, in px
  switch (t) {
    case "R": {
      const pts: string[] = ["-12,0"];
      for (let i = 0; i < 6; i++) pts.push(`${-12 + 4 * i + 2},${i % 2 ? 5 : -5}`);
      pts.push("12,0");
      return <polyline points={pts.join(" ")} fill="none" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />;
    }
    case "RV":
      return (
        <g>
          <Body t="R" />
          <line x1={-9} y1={8} x2={9} y2={-8} stroke={INK} strokeWidth={1.2} />
          <path d="M9,-8 l-5.5,1 l3,3.5 z" fill={INK} />
        </g>
      );
    case "L":
      return <path d="M-12,0 a3,3 0 0 1 6,0 a3,3 0 0 1 6,0 a3,3 0 0 1 6,0 a3,3 0 0 1 6,0" fill="none" stroke={INK} strokeWidth={SW} />;
    case "C":
      return (
        <g stroke={INK} strokeWidth={SW}>
          <line x1={-3.5} y1={-8} x2={-3.5} y2={8} />
          <line x1={3.5} y1={-8} x2={3.5} y2={8} />
        </g>
      );
    case "CP":
      return (
        <g stroke={INK} strokeWidth={SW} fill="none">
          <line x1={-3.5} y1={-8} x2={-3.5} y2={8} />
          <path d="M5.5,-8 Q2,0 5.5,8" />
        </g>
      );
    case "D":
    case "Z":
    case "LED":
      return (
        <g stroke={INK} strokeWidth={SW}>
          <path d="M-7,-6.5 L-7,6.5 L6,0 Z" fill={INK} />
          {t === "Z" ? <path d="M3.5,-8.5 L6,-6.5 L6,6.5 L8.5,8.5" fill="none" /> : <line x1={6} y1={-7} x2={6} y2={7} />}
          {t === "LED" && (
            <g strokeWidth={1.1}>
              <line x1={-1} y1={-8} x2={4} y2={-14} />
              <line x1={3} y1={-7} x2={8} y2={-13} />
              <path d="M4,-14 l-3.6,0.8 l2,2.6 z M8,-13 l-3.6,0.8 l2,2.6 z" fill={INK} />
            </g>
          )}
        </g>
      );
    case "BAT":
      return (
        <g stroke={INK} strokeWidth={SW}>
          <line x1={-3.5} y1={-10} x2={-3.5} y2={10} />
          <line x1={3.5} y1={-5} x2={3.5} y2={5} strokeWidth={3} />
        </g>
      );
    case "M":
      return (
        <g>
          <circle r={11} fill="var(--paper)" stroke={INK} strokeWidth={SW} />
          <text y={3.6} fontSize={m && m.length > 2 ? 7.5 : 9.5} fontWeight={600} textAnchor="middle" fill={INK}>
            {m ?? "A"}
          </text>
        </g>
      );
    case "AC":
    case "SQ":
      return (
        <g>
          <circle r={11} fill="var(--paper)" stroke={INK} strokeWidth={SW} />
          {t === "AC" ? (
            <path d="M-7,0 C-4.5,-9 -2.5,-9 0,0 S4.5,9 7,0" fill="none" stroke={INK} strokeWidth={1.3} />
          ) : (
            <path d="M-7,4 L-7,-4 L0,-4 L0,4 L7,4 L7,-4" fill="none" stroke={INK} strokeWidth={1.3} />
          )}
        </g>
      );
  }
  return null;
}

function Two({ el }: { el: Extract<El, { a: Pt; b: Pt }> }) {
  const [ax, ay] = P(el.a);
  const [bx, by] = P(el.b);
  const dx = bx - ax,
    dy = by - ay;
  const L = Math.hypot(dx, dy);
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  const h = half(el.t) * U;
  const mx = (ax + bx) / 2,
    my = (ay + by) / 2;
  // round-symbols (meters, sources) keep their text upright
  const upright = el.t === "M" || el.t === "AC" || el.t === "SQ";
  const horiz = Math.abs(dx) >= Math.abs(dy);
  const side = el.side ?? 1;
  const off = el.t === "M" || el.t === "AC" || el.t === "SQ" ? 15 : el.t === "BAT" ? 13 : 11;
  let lab: React.ReactNode = null;
  if (el.l || el.v) {
    if (horiz)
      lab = (
        <g fontSize={10} fill={INK} textAnchor="middle">
          {el.l && (
            <text x={mx} y={my - off * side - (side > 0 ? 0 : -8)}>
              {el.l}
            </text>
          )}
          {el.v && (
            <text x={mx} y={my + off * side + (side > 0 ? 8 : 0)}>
              {el.v}
            </text>
          )}
        </g>
      );
    else
      lab = (
        <g fontSize={10} fill={INK} textAnchor={side > 0 ? "start" : "end"}>
          {el.l && (
            <text x={mx + off * side} y={my - (el.v ? 2 : -3.5)}>
              {el.l}
            </text>
          )}
          {el.v && (
            <text x={mx + off * side} y={my + (el.l ? 10 : 3.5)}>
              {el.v}
            </text>
          )}
        </g>
      );
  }
  return (
    <g>
      <g transform={`translate(${ax},${ay}) rotate(${ang})`}>
        <line x1={0} y1={0} x2={L / 2 - h} y2={0} stroke={INK} strokeWidth={SW} />
        <line x1={L / 2 + h} y1={0} x2={L} y2={0} stroke={INK} strokeWidth={SW} />
        <g transform={`translate(${L / 2},0)${upright ? ` rotate(${-ang})` : ""}`}>
          <Body t={el.t} m={"m" in el ? el.m : undefined} />
        </g>
      </g>
      {lab}
      {(el.t === "CP" || el.t === "BAT") && (
        // "+" stays upright, by the plate at the a end, on the side away from the labels
        <text
          x={horiz ? mx - (dx / L) * (el.t === "BAT" ? 10 : 8) : mx - side * 8}
          y={horiz ? my - 8 : my - (dy / L) * 9 + 3}
          fontSize={9}
          fill={INK}
          textAnchor="middle"
        >
          +
        </text>
      )}
    </g>
  );
}

function Pot({ el }: { el: Extract<El, { t: "POT" }> }) {
  const [ax, ay] = P(el.a);
  const [bx, by] = P(el.b);
  const [wx, wy] = P(el.w);
  const mx = (ax + bx) / 2,
    my = (ay + by) / 2;
  // the wiper meets the body at its middle, square to the body
  const vert = Math.abs(by - ay) > Math.abs(bx - ax);
  const tip: [number, number] = vert ? [mx + Math.sign(wx - mx) * 5.5, my] : [mx, my + Math.sign(wy - my) * 5.5];
  const ang = Math.atan2(tip[1] - wy, tip[0] - wx);
  const ah = 5.5;
  const p1 = [tip[0] - ah * Math.cos(ang - 0.45), tip[1] - ah * Math.sin(ang - 0.45)];
  const p2 = [tip[0] - ah * Math.cos(ang + 0.45), tip[1] - ah * Math.sin(ang + 0.45)];
  const mid: [number, number] = vert ? [wx, my] : [mx, wy];
  return (
    <g>
      <Two el={{ ...el, t: "R" }} />
      <polyline points={`${wx},${wy} ${mid[0]},${mid[1]} ${tip[0]},${tip[1]}`} fill="none" stroke={INK} strokeWidth={SW} />
      <path d={`M${tip[0]},${tip[1]} L${p1[0]},${p1[1]} L${p2[0]},${p2[1]} Z`} fill={INK} />
    </g>
  );
}

function Transistor({ el }: { el: Extract<El, { t: "NPN" | "PNP" | "NJF" }> }) {
  const [x, y] = P(el.at);
  const sx = el.flip ? -1 : 1;
  const sy = el.vflip ? -1 : 1;
  const jfet = el.t === "NJF";
  // local drawing (px), base to the left, collector up, emitter down
  const arrow =
    el.t === "NPN" ? (
      <path d="M8.5,10.9 L2.8,10.1 L6.2,5.7 Z" fill={INK} />
    ) : el.t === "PNP" ? (
      <path d="M2,6 L4.3,11.2 L7.7,6.8 Z" fill={INK} />
    ) : (
      <path d="M-1.2,0 L-7,-3.2 L-7,3.2 Z" fill={INK} />
    );
  return (
    <g>
      <g transform={`translate(${x},${y}) scale(${sx},${sy})`} stroke={INK} strokeWidth={SW} fill="none">
        {jfet ? (
          <>
            <line x1={0} y1={-12} x2={0} y2={12} strokeWidth={2.4} />
            <line x1={-15} y1={0} x2={0} y2={0} />
            <polyline points="0,-8 10,-8 10,-20" />
            <polyline points="0,8 10,8 10,20" />
          </>
        ) : (
          <>
            <circle cx={4} cy={0} r={13.5} strokeWidth={1.1} />
            <line x1={0} y1={-9} x2={0} y2={9} strokeWidth={2.6} />
            <line x1={-15} y1={0} x2={0} y2={0} />
            <polyline points="0,-4.5 10,-12 10,-20" />
            <polyline points="0,4.5 10,12 10,20" />
          </>
        )}
        <g stroke="none">{arrow}</g>
      </g>
      {(el.l || el.v) && (
        <g fontSize={10} fill={INK} textAnchor={el.flip ? "end" : "start"}>
          <text x={x + (el.flip ? -17 : 17)} y={y - 1}>
            {el.l}
          </text>
          {el.v && (
            <text x={x + (el.flip ? -17 : 17)} y={y + 10} fontSize={8.5}>
              {el.v}
            </text>
          )}
        </g>
      )}
    </g>
  );
}

function Item({ el }: { el: El }) {
  switch (el.t) {
    case "w":
      return <polyline points={el.p.map((p) => P(p).join(",")).join(" ")} fill="none" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />;
    case "POT":
      return <Pot el={el} />;
    case "NPN":
    case "PNP":
    case "NJF":
      return <Transistor el={el} />;
    case "gnd": {
      const [x, y] = P(el.at);
      return (
        <g stroke={INK} strokeWidth={SW}>
          <line x1={x} y1={y} x2={x} y2={y + 5} />
          <line x1={x - 7} y1={y + 5} x2={x + 7} y2={y + 5} />
          <line x1={x - 4.5} y1={y + 8} x2={x + 4.5} y2={y + 8} />
          <line x1={x - 2} y1={y + 11} x2={x + 2} y2={y + 11} />
        </g>
      );
    }
    case "dot": {
      const [x, y] = P(el.at);
      return <circle cx={x} cy={y} r={2.6} fill={INK} />;
    }
    case "term": {
      const [x, y] = P(el.at);
      const d = el.dir ?? "r";
      const tx = d === "l" ? x - 6 : d === "r" ? x + 6 : x;
      const ty = d === "u" ? y - 7 : d === "d" ? y + 14 : y + 3.5;
      return (
        <g>
          <circle cx={x} cy={y} r={3} fill="var(--paper)" stroke={INK} strokeWidth={1.4} />
          {el.s && (
            <text x={tx} y={ty} fontSize={10} fontWeight={600} fill={INK} textAnchor={d === "l" ? "end" : d === "r" ? "start" : "middle"}>
              {el.s}
            </text>
          )}
        </g>
      );
    }
    case "txt": {
      const [x, y] = P(el.at);
      return (
        <text x={x} y={y} fontSize={el.size ?? 10} fill={INK} textAnchor={el.anchor ?? "middle"}>
          {el.s}
        </text>
      );
    }
    default:
      return <Two el={el} />;
  }
}

/** how wide a text of the drawing is, in grid units: Arial's own widths, rounded up a little */
const textW = (s: string, size = 10) => [...s].reduce((w, c) => w + (/[iIjl.,:;·'| ]/.test(c) ? 0.3 : /[-−()/rtf]/.test(c) ? 0.4 : /[mMW%]/.test(c) ? 0.95 : /[A-ZΩ+=→≈]/.test(c) ? 0.74 : 0.58), 0) * (size / U);

/** bounding box of a figure in px, with room for labels */
export function bounds(f: Fig) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const add = (p: Pt, r = 0) => {
    x0 = Math.min(x0, p[0] - r);
    y0 = Math.min(y0, p[1] - r);
    x1 = Math.max(x1, p[0] + r);
    y1 = Math.max(y1, p[1] + r);
  };
  for (const e of f.els) {
    if (e.t === "w") e.p.forEach((p) => add(p));
    else if ("a" in e) {
      add(e.a);
      add(e.b);
      if (e.t === "POT") add(e.w);
      const m: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
      add(m, 1.4);
      if (e.l || e.v) {
        const horiz = Math.abs(e.b[0] - e.a[0]) >= Math.abs(e.b[1] - e.a[1]);
        const w = Math.max(textW(e.l ?? ""), textW(e.v ?? ""));
        if (horiz) (add(m, 2.4), add([m[0] - w / 2, m[1]]), add([m[0] + w / 2, m[1]]));
        // beside a vertical part the label begins where it is drawn: past the round of a meter, or past the part
        else add([m[0] + (e.side ?? 1) * ((e.t === "M" || e.t === "AC" || e.t === "SQ" ? 1.5 : e.t === "BAT" ? 1.3 : 1.1) + w), m[1]]);
      }
    } else if (e.t === "NPN" || e.t === "PNP" || e.t === "NJF") {
      const pins = transistorPins(e.at, e.flip, e.vflip);
      add(pins.b);
      add(pins.c);
      add(pins.e);
      if (e.l || e.v) add([e.at[0] + (e.flip ? -1 : 1) * (1.7 + Math.max(textW(e.l ?? ""), textW(e.v ?? "", 8.5))), e.at[1] + 1]);
    } else if (e.t === "gnd") add([e.at[0], e.at[1] + 1.2], 0.8);
    else if (e.t === "term") {
      add(e.at, 0.5);
      if (e.s) {
        const w = e.s.length * 0.62 + 0.8;
        const d = e.dir ?? "r";
        if (d === "r") add([e.at[0] + w, e.at[1]]);
        else if (d === "l") add([e.at[0] - w, e.at[1]]);
        else {
          add([e.at[0], e.at[1] + (d === "u" ? -1.4 : 1.8)]);
          add([e.at[0] - w / 2, e.at[1]]);
          add([e.at[0] + w / 2, e.at[1]]);
        }
      }
    } else if (e.t === "txt") {
      const w = textW(e.s, e.size),
        x = e.anchor === "start" ? e.at[0] : e.anchor === "end" ? e.at[0] - w : e.at[0] - w / 2;
      add([x, e.at[1] - (e.size ?? 10) / U]);
      add([x + w, e.at[1] + 0.3]);
    } else add(e.at, 0.5);
  }
  const pad = 0.8;
  return { x: (x0 - pad) * U, y: (y0 - pad) * U, w: (x1 - x0 + 2 * pad) * U, h: (y1 - y0 + 2 * pad) * U };
}

export function Schematic({ fig, className, title }: { fig: Fig; className?: string; title?: string }) {
  const b = bounds(fig);
  return (
    <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} className={className} role="img" aria-label={title} direction="ltr" color="var(--draw)" fontFamily="Arial, Helvetica, sans-serif">
      {fig.els.map((el, i) => (
        <Item key={i} el={el} />
      ))}
    </svg>
  );
}
