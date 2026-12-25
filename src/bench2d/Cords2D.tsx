"use client";
import { memo, useMemo } from "react";
import { useBench } from "@/store/bench";
import type { LeadId, ModuleDef, Wire, WireColor } from "@/lab/types";
import { TRAINER_JACKS } from "@/lab/trainer";
import { PLASTIC_COLORS } from "@/draw/colors";
import { useUi } from "@/ui/uiState";
import { sfx } from "@/audio/audio";
import { jackWorld, leadOrigin, type Layout, type P } from "./geometry";
import { usePointer, useScale, useSnap } from "./Viewport";

const LEADS: LeadId[] = ["osc.ch1", "osc.ch2", "dmm.com", "dmm.v", "dmm2.com", "dmm2.v", "osc.ch1g", "osc.ch2g"];

/** a hanging cord between two points: both ends rise from their sockets, the middle sags */
export function cordPath(a: P, b: P, lift = 10) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const sag = Math.min(70, 8 + d * 0.3);
  return { d: `M${a[0]} ${a[1]}C${a[0]} ${a[1] - lift + sag} ${b[0]} ${b[1] - lift + sag} ${b[0]} ${b[1]}`, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.75 * (sag - lift)] as P };
}

/** banana plug seen from above: coloured body around the socket, a lighter top */
function Plug({ p, col, small }: { p: P; col: string; small: boolean }) {
  const r = small ? 2.7 : 3.9;
  return (
    <g pointerEvents="none">
      <circle cx={p[0] + 0.5} cy={p[1] + 0.9} r={r} fill="rgba(0,0,0,0.35)" />
      <circle cx={p[0]} cy={p[1]} r={r} fill={col} stroke="rgba(0,0,0,0.55)" strokeWidth={0.4} />
      <circle cx={p[0] - r * 0.25} cy={p[1] - r * 0.3} r={r * 0.45} fill="#fff" opacity={0.22} />
      <circle cx={p[0]} cy={p[1]} r={r * 0.35} fill="rgba(0,0,0,0.35)" />
    </g>
  );
}

/** the dashes along a cord that the app laid; the student's own cords have none */
const dashOf = (c: WireColor) => (c === "white" || c === "yellow" || c === "greenyellow" ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.85)");

const WireView = memo(function WireView({ w, a, b, selected }: { w: Wire; a: P; b: P; selected: boolean }) {
  const col = PLASTIC_COLORS[w.color] ?? w.color;
  const select = (e: React.MouseEvent) => {
    e.stopPropagation();
    useBench.getState().selectWire(selected ? null : w.id);
  };
  if (w.kind === "clip") {
    // short-circuit clip bridging two neighbouring sockets
    const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return (
      <g data-hit data-wire={w.id} className="cursor-pointer" onClick={select} transform={`rotate(${ang} ${a[0]} ${a[1]})`}>
        <rect x={a[0] - 3.4 + 0.5} y={a[1] - 2.6 + 1} width={L + 6.8} height={5.2} rx={2.2} fill="rgba(0,0,0,0.35)" />
        <rect x={a[0] - 3.4} y={a[1] - 2.6} width={L + 6.8} height={5.2} rx={2.2} fill={col} stroke={selected ? "#ff6b1e" : "rgba(0,0,0,0.55)"} strokeWidth={selected ? 1 : 0.4} />
        <rect x={a[0] - 2.6} y={a[1] - 2} width={L + 5.2} height={1.6} rx={0.8} fill="#fff" opacity={0.25} />
        {w.by && <path data-by-app d={`M${a[0] + 1.8} ${a[1] + 1.1}h${Math.max(L - 3.6, 0.5)}`} stroke={dashOf(w.color)} strokeWidth={0.8} strokeDasharray="1.4 1.4" />}
        <circle cx={a[0]} cy={a[1]} r={1.2} fill="rgba(0,0,0,0.45)" />
        <circle cx={a[0] + L} cy={a[1]} r={1.2} fill="rgba(0,0,0,0.45)" />
        {selected && <WireTools p={[a[0] + L / 2, a[1] - 7]} w={w} rot={-ang} />}
      </g>
    );
  }
  const small = a && b && (w.a.startsWith("m:") || w.b.startsWith("m:"));
  const { d, mid } = cordPath(a, b);
  const pa = w.a.startsWith("m:") ? 2.7 : 3.9,
    pb = w.b.startsWith("m:") ? 2.7 : 3.9;
  void small;
  return (
    <g>
      <path d={d} stroke="rgba(0,0,0,0.25)" strokeWidth={3.6} fill="none" transform="translate(1 2)" pointerEvents="none" />
      <path d={d} stroke={selected ? "#ff6b1e" : "rgba(0,0,0,0.6)"} strokeWidth={selected ? 4.6 : 3.4} fill="none" strokeLinecap="round" pointerEvents="none" />
      <path d={d} stroke={col} strokeWidth={2.6} fill="none" strokeLinecap="round" pointerEvents="none" />
      {w.by ? (
        <path data-by-app d={d} stroke={dashOf(w.color)} strokeWidth={1} strokeDasharray="3 5" fill="none" pointerEvents="none" />
      ) : (
        <path d={d} stroke="#fff" strokeOpacity={0.28} strokeWidth={0.7} fill="none" transform="translate(-0.5 -0.6)" pointerEvents="none" />
      )}
      <path d={d} data-hit data-wire={w.id} className="cursor-pointer" stroke="transparent" strokeWidth={8} fill="none" onClick={select} />
      <Plug p={a} col={col} small={pa < 3} />
      <Plug p={b} col={col} small={pb < 3} />
      {selected && <WireTools p={mid} w={w} />}
    </g>
  );
});

const WIRE_COLORS: WireColor[] = ["red", "black", "yellow", "blue", "green", "white", "greenyellow"];

/** tools on a selected wire: a row of colours to repaint it and the delete button */
function WireTools({ p, w, rot = 0 }: { p: P; w: Wire; rot?: number }) {
  const gap = 6.2;
  const x0 = p[0] - ((WIRE_COLORS.length - 1) * gap) / 2;
  const y = p[1] - 10.5;
  return (
    <g transform={rot ? `rotate(${rot} ${p[0]} ${p[1]})` : undefined}>
      <rect x={x0 - 4.4} y={y - 4.4} width={(WIRE_COLORS.length - 1) * gap + 8.8} height={8.8} rx={4.4} fill="rgba(18,20,24,0.88)" stroke="rgba(255,255,255,0.18)" strokeWidth={0.4} pointerEvents="none" />
      {WIRE_COLORS.map((c, i) => (
        <g
          key={c}
          data-wcolor={c}
          data-hit
          data-del
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            useBench.getState().recolorWire(w.id, c);
            sfx("tick");
          }}
        >
          <circle cx={x0 + i * gap} cy={y} r={3.1} fill="transparent" />
          <circle cx={x0 + i * gap} cy={y} r={2.3} fill={PLASTIC_COLORS[c]} stroke={w.color === c ? "#ff6b1e" : "rgba(255,255,255,0.55)"} strokeWidth={w.color === c ? 0.9 : 0.35} />
        </g>
      ))}
      <g
        data-hit
        data-del
        className="cursor-pointer"
        onClick={(e) => {
          e.stopPropagation();
          useBench.getState().removeWire(w.id);
          sfx("unplug");
        }}
      >
        <circle cx={p[0]} cy={p[1]} r={4.8} fill="#c62828" stroke="#fff" strokeWidth={0.7} />
        <path d={`M${p[0] - 2} ${p[1] - 2}l4 4M${p[0] + 2} ${p[1] - 2}l-4 4`} stroke="#fff" strokeWidth={1} strokeLinecap="round" />
      </g>
    </g>
  );
}

/* ---------------------------------------------------------------- */
/* instrument leads                                                   */
/* ---------------------------------------------------------------- */
const LEAD_STYLE: Record<LeadId, { cable: string; ring: string; kind: "probe" | "clip" | "pen" }> = {
  "osc.ch1": { cable: "#2b2d31", ring: "#f7e521", kind: "probe" },
  "osc.ch2": { cable: "#2b2d31", ring: "#22c3f0", kind: "probe" },
  "osc.ch1g": { cable: "#161616", ring: "#161616", kind: "clip" },
  "osc.ch2g": { cable: "#161616", ring: "#161616", kind: "clip" },
  "dmm.v": { cable: "#c8161a", ring: "#c8161a", kind: "pen" },
  "dmm.com": { cable: "#151515", ring: "#151515", kind: "pen" },
  "dmm2.v": { cable: "#c8161a", ring: "#c8161a", kind: "pen" },
  "dmm2.com": { cable: "#151515", ring: "#151515", kind: "pen" },
};

/** the end of a lead: scope probe with hook, ground alligator clip, or multimeter pen */
function Tip({ p, dir, l, held, onTap }: { p: P; dir: P; l: LeadId; held: boolean; onTap: (e: React.MouseEvent) => void }) {
  const st = LEAD_STYLE[l];
  const ang = (Math.atan2(dir[1], dir[0]) * 180) / Math.PI; // body points back along the cable
  return (
    // the carried tip follows the pointer: it must not catch the click meant for the socket under it
    <g data-hit data-lead={l} className="cursor-pointer" onClick={onTap} pointerEvents={held ? "none" : undefined} transform={`rotate(${ang} ${p[0]} ${p[1]})`}>
      <rect x={p[0] - 2} y={p[1] - 7} width={26} height={14} fill="transparent" />
      {st.kind === "probe" && (
        <g>
          <rect x={p[0] + 4} y={p[1] - 2.4 + 0.8} width={17} height={4.8} rx={2.2} fill="rgba(0,0,0,0.3)" />
          <path d={`M${p[0]} ${p[1]}q2 -2.2 4.4 -0.6`} stroke="#c9ccd1" strokeWidth={0.9} fill="none" />
          <rect x={p[0] + 3} y={p[1] - 1} width={2.4} height={2} fill="#c9ccd1" />
          <rect x={p[0] + 5} y={p[1] - 2.3} width={16} height={4.6} rx={2.1} fill="#3a3d42" />
          <rect x={p[0] + 7} y={p[1] - 2.3} width={2.2} height={4.6} fill={st.ring} />
          <rect x={p[0] + 6} y={p[1] - 1.9} width={14} height={1.2} rx={0.6} fill="#fff" opacity={0.15} />
        </g>
      )}
      {st.kind === "clip" && (
        <g>
          <path d={`M${p[0]} ${p[1] - 1.6}l9 -1.2v5.6l-9 -1.2z`} fill="#202020" stroke="#000" strokeWidth={0.3} />
          <path d={`M${p[0] + 0.5} ${p[1] - 1.2}l7.5 -0.6M${p[0] + 0.5} ${p[1] + 1.2}l7.5 0.6`} stroke="#8a8d92" strokeWidth={0.5} />
          <rect x={p[0] + 9} y={p[1] - 1.4} width={4} height={2.8} rx={0.8} fill="#202020" />
        </g>
      )}
      {st.kind === "pen" && (
        <g>
          <rect x={p[0] + 3} y={p[1] - 2.2 + 0.8} width={20} height={4.4} rx={1.8} fill="rgba(0,0,0,0.3)" />
          <path d={`M${p[0]} ${p[1]}L${p[0] + 4} ${p[1] - 0.7}V${p[1] + 0.7}Z`} fill="#c9ccd1" />
          <rect x={p[0] + 4} y={p[1] - 2.1} width={18} height={4.2} rx={1.8} fill={st.ring} stroke="rgba(0,0,0,0.5)" strokeWidth={0.3} />
          <rect x={p[0] + 8} y={p[1] - 2.8} width={1.6} height={5.6} rx={0.6} fill={st.ring} stroke="rgba(0,0,0,0.5)" strokeWidth={0.3} />
          <rect x={p[0] + 5} y={p[1] - 1.7} width={16} height={1.1} rx={0.5} fill="#fff" opacity={0.18} />
        </g>
      )}
      {held && <circle cx={p[0]} cy={p[1]} r={4.5} fill="none" stroke="#ff6b1e" strokeWidth={0.9} />}
    </g>
  );
}

/** where a lead's tip is: in its socket, in hand, or parked; an unclipped ground lead dangles from its probe */
function leadTip(l: LeadId, leads: Record<LeadId, string | null>, mod: ModuleDef, L: Layout, held: LeadId | null, ptr: P | null): P {
  if (held === l && ptr) return ptr;
  const j = leads[l];
  const w = j ? jackWorld(j, mod, L) : null;
  if (w) return w;
  if (l === "osc.ch1g" || l === "osc.ch2g") {
    const pr = l === "osc.ch1g" ? "osc.ch1" : "osc.ch2";
    if (leads[pr] || held === pr) {
      const h = leadTip(pr, leads, mod, L, held, ptr);
      return [h[0] + 9, h[1] + 4];
    }
  }
  return L.park[l];
}
/** the cable of a lead, from its instrument to its tip */
function leadPath(l: LeadId, tip: (l: LeadId) => P, L: Layout): { d: string; back: P; w: number } {
  const kind = LEAD_STYLE[l].kind;
  const T = tip(l);
  let O: P, od: P;
  if (kind === "clip") {
    O = tip(l === "osc.ch1g" ? "osc.ch1" : "osc.ch2");
    O = [O[0], O[1] - 10];
    od = [0, -1];
  } else {
    O = leadOrigin(l, L);
    od = l.startsWith("osc") ? [0, -1] : [0, 1];
  }
  const len = Math.min(60, 12 + Math.hypot(T[0] - O[0], T[1] - O[1]) * 0.35);
  const sag = Math.min(40, Math.hypot(T[0] - O[0], T[1] - O[1]) * 0.18);
  const c1: P = [O[0] + od[0] * len, O[1] + od[1] * len + sag];
  // the probe / pen stands up out of the socket, its cable leaving from the top
  const back: P = [0, -1];
  const bodyLen = kind === "pen" ? 22 : kind === "probe" ? 21 : 13;
  const E: P = [T[0] + back[0] * bodyLen, T[1] + back[1] * bodyLen];
  const c2: P = [E[0], E[1] - len * 0.5 + sag];
  return { d: `M${O[0]} ${O[1]}C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${E[0]} ${E[1]}`, back, w: kind === "clip" ? 1.2 : 2.2 };
}
/** the cables of the leads that are plugged in, for the current view and the highlights */
export function pluggedLeads(leads: Record<LeadId, string | null>, mod: ModuleDef, L: Layout, held: LeadId | null) {
  return LEADS.filter((l) => leads[l] && l !== held).map((l) => ({ l, d: leadPath(l, (x) => leadTip(x, leads, mod, L, null, null), L).d }));
}

function Leads({ L, mod }: { L: Layout; mod: ModuleDef }) {
  const leads = useBench((s) => s.leads);
  const held = useBench((s) => s.heldLead);
  const hand = useHandEnd(!!held, mod, L);
  const ptr = hand.p;
  const tip = (l: LeadId) => leadTip(l, leads, mod, L, held, ptr);
  const out: React.ReactNode[] = [];
  for (const l of LEADS) {
    const st = LEAD_STYLE[l];
    const T = tip(l);
    const { d, back, w } = leadPath(l, tip, L);
    out.push(
      <g key={l}>
        <path d={d} stroke="rgba(0,0,0,0.22)" strokeWidth={w + 1} fill="none" transform="translate(1 2)" pointerEvents="none" />
        <path d={d} stroke={st.cable} strokeWidth={w} fill="none" strokeLinecap="round" pointerEvents="none" />
        <Tip
          p={T}
          dir={back}
          l={l}
          held={held === l}
          onTap={(e) => {
            e.stopPropagation();
            const s = useBench.getState();
            if (s.heldLead === l) {
              // tapping the carried lead again puts it back
              s.attachLead(l, null);
              return;
            }
            s.pickLead(l);
            sfx("unplug");
          }}
        />
      </g>,
    );
  }
  return <g>{out}</g>;
}

/* ---------------------------------------------------------------- */
/* guide, carried cord                                                 */
/* ---------------------------------------------------------------- */
/** the free side of a place: the letter beside it covers no other socket and not the way to the other end */
function beside(p: P, other: P | null, all: P[], far: number): P {
  let best: P = [p[0] + far, p[1]],
    most = -1;
  for (let k = 0; k < 8; k++) {
    const q: P = [p[0] + far * Math.cos((k * Math.PI) / 4), p[1] + far * Math.sin((k * Math.PI) / 4)];
    let d = 40;
    for (const j of all) if (j !== p && (j[0] !== p[0] || j[1] !== p[1])) d = Math.min(d, Math.hypot(j[0] - q[0], j[1] - q[1]));
    if (other) {
      // the cord to the other end leaves on its side
      const l = Math.hypot(other[0] - p[0], other[1] - p[1]) || 1;
      d = Math.min(d, 12 - 9 * (((q[0] - p[0]) * (other[0] - p[0]) + (q[1] - p[1]) * (other[1] - p[1])) / (far * l)));
    }
    if (d > most + 0.01) (most = d), (best = q);
  }
  return best;
}
/**
 * A place that is meant now: its ring, and the letter by which the page beside the bench names it. `k`: how many times
 * larger than drawn, so that both can be read while the whole trainer is in view.
 */
function Marked({ p, other, all, end, letter, k }: { p: P; other: P | null; all: P[]; end: "a" | "b"; letter: string; k: number }) {
  // two sockets side by side: each ring keeps to its own
  const apart = other ? Math.hypot(other[0] - p[0], other[1] - p[1]) : Infinity;
  const r = Math.min(5.2 * k, Math.max(5.2, apart * 0.5)),
    R = 4.9 * k;
  const q = useMemo(() => beside(p, other, all, r + R + 0.4), [p[0], p[1], other?.[0], other?.[1], all, r, R]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <g data-end={end} className="mark" style={{ "--k": k } as React.CSSProperties}>
      <circle className="mark-call" cx={p[0]} cy={p[1]} r={r} />
      <circle className="mark-ring" cx={p[0]} cy={p[1]} r={r} />
      <circle className="mark-letter" cx={q[0]} cy={q[1]} r={R} />
      <text x={q[0]} y={q[1]} dy=".33em" textAnchor="middle" fontSize={5.8 * k}>
        {letter}
      </text>
    </g>
  );
}
/** four corners around what is meant */
function Corners({ pts, k }: { pts: P[]; k: number }) {
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const [mx, my] = [6 + 11 * k, 4 + 11 * k];
  const [x0, x1, y0, y1] = [Math.min(...xs) - mx, Math.max(...xs) + mx, Math.min(...ys) - my, Math.max(...ys) + my];
  const c = 6,
    l = 7;
  return <path className="mark-corners" d={`M${x0} ${y0 + c + l}v${-l}a${c} ${c} 0 0 1 ${c} ${-c}h${l}M${x1 - c - l} ${y0}h${l}a${c} ${c} 0 0 1 ${c} ${c}v${l}M${x1} ${y1 - c - l}v${l}a${c} ${c} 0 0 1 ${-c} ${c}h${-l}M${x0 + c + l} ${y1}h${-l}a${c} ${c} 0 0 1 ${-c} ${-c}v${-l}`} />;
}

function Guide({ L, mod }: { L: Layout; mod: ModuleDef }) {
  const mark = useUi((s) => s.mark);
  const leads = useBench((s) => s.leads);
  const ar = useBench((s) => s.lang === "ar");
  const all = useMemo(() => [...TRAINER_JACKS.map((j) => `tr:${j.id}`), ...mod.jacks.map((j) => `m:${j.id}`)].map((id) => jackWorld(id, mod, L)!), [mod, L]);
  const s = useScale((x) => (mark?.pair ? x.s : 1));
  if (!mark?.pair) return null;
  // a letter is at least 17 px across, whatever the bench stands at
  const k = Math.round(Math.min(Math.max(1, 8.5 / (4.9 * s)), 4.5) * 10) / 10;
  const pos = (id: string): P | null => {
    if (id.includes(":")) return jackWorld(id, mod, L);
    const l = id as LeadId;
    const j = leads[l];
    return (j && jackWorld(j, mod, L)) || L.park[l] || null;
  };
  const [a, b] = mark.pair;
  const pa = pos(a),
    pb = pos(b);
  // two places close together are one frame, far apart each has its own
  const near = !!pa && !!pb && Math.abs(pa[0] - pb[0]) < 90 && Math.abs(pa[1] - pb[1]) < 70;
  return (
    <g key={mark.pair.join()} pointerEvents="none" data-guide-pair={mark.pair.join()}>
      {pa && pb && (mark.ghost || near) && <path data-ghost={mark.ghost || undefined} className="mark-way" d={near ? `M${pa}L${pb}` : cordPath(pa, pb).d} />}
      {near ? <Corners pts={[pa, pb]} k={k} /> : [pa, pb].map((p, i) => p && <Corners key={i} pts={[p]} k={k} />)}
      {pa && <Marked p={pa} other={pb} all={all} end="a" letter={ar ? "أ" : "A"} k={k} />}
      {pb && <Marked p={pb} other={pa} all={all} end="b" letter={ar ? "ب" : "B"} k={k} />}
    </g>
  );
}

/** where the end in hand is: in the socket it snaps to, else under the finger / cursor */
function useHandEnd(on: boolean, mod: ModuleDef, L: Layout): { p: P | null; snapped: boolean } {
  const ptr = usePointer((s) => (on ? s.p : null));
  const snap = useSnap((s) => (on ? s.id : null));
  const sp = snap ? jackWorld(snap, mod, L) : null;
  return sp ? { p: sp, snapped: true } : { p: ptr, snapped: false };
}

/** a ring on the socket the cord / lead will drop into */
function SnapRing({ p }: { p: P }) {
  return (
    <g pointerEvents="none">
      <circle cx={p[0]} cy={p[1]} r={6.5} fill="rgba(255,107,30,0.2)" stroke="#ff6b1e" strokeWidth={1.1} />
    </g>
  );
}

/** the cord being laid hangs from the first socket to the finger / cursor, and snaps into sockets */
function Carried({ L, mod }: { L: Layout; mod: ModuleDef }) {
  const pending = useBench((s) => s.pending);
  const held = useBench((s) => s.heldLead);
  const color = useBench((s) => s.wireColor);
  const end = useHandEnd(!!(pending || held), mod, L);
  if (held) return end.snapped && end.p ? <SnapRing p={end.p} /> : null;
  if (!pending || !end.p) return null;
  const a = jackWorld(pending, mod, L);
  if (!a) return null;
  const col = PLASTIC_COLORS[color] ?? color;
  const { d } = cordPath(a, end.p, 4);
  return (
    <g pointerEvents="none" opacity={end.snapped ? 1 : 0.85}>
      <path d={d} stroke="rgba(0,0,0,0.55)" strokeWidth={3.2} fill="none" strokeLinecap="round" />
      <path d={d} stroke={col} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      {end.snapped && <SnapRing p={end.p} />}
      <Plug p={end.p} col={col} small={!!(end.snapped ? useSnap.getState().id?.startsWith("m:") : pending.startsWith("m:"))} />
    </g>
  );
}

/** where each cord's two plugs are; stackable plugs: each further one on a socket sits on the one below it */
export function cordEnds(wires: Wire[], mod: ModuleDef, L: Layout): { w: Wire; a: P; b: P }[] {
  // clips lie flat on the board: under the cords
  const sorted = [...wires].sort((a, b) => (a.kind === "clip" ? 0 : 1) - (b.kind === "clip" ? 0 : 1));
  const depth = new Map<string, number>();
  const at = (id: string): P | null => {
    const p = jackWorld(id, mod, L);
    if (!p) return null;
    const k = depth.get(id) ?? 0;
    depth.set(id, k + 1);
    const step = id.startsWith("m:") ? 1.9 : 2.6;
    return [p[0] + k * step * 0.45, p[1] - k * step];
  };
  return sorted.flatMap((w) => {
    const a = w.kind === "clip" ? jackWorld(w.a, mod, L) : at(w.a),
      b = w.kind === "clip" ? jackWorld(w.b, mod, L) : at(w.b);
    return a && b ? [{ w, a, b }] : [];
  });
}

/** all cords, clips and instrument leads, and the guide */
export function Cords2D({ L, mod }: { L: Layout; mod: ModuleDef }) {
  const wires = useBench((s) => s.wires);
  const sel = useBench((s) => s.selectedWire);
  return (
    <g>
      {cordEnds(wires, mod, L).map(({ w, a, b }) => (
        <WireView key={w.id} w={w} a={a} b={b} selected={sel === w.id} />
      ))}
      <Leads L={L} mod={mod} />
      <Carried L={L} mod={mod} />
      <Guide L={L} mod={mod} />
    </g>
  );
}
