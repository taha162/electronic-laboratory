"use client";
/**
 * What the analysis shows on the physical bench, on a layer of its own above it: voltages on the
 * sockets (X-ray), currents along cords, printed lines and parts, and the selection and path shared
 * with the schematic. It reads the solution (lib/live.ts) and never touches the wiring.
 */
import { useEffect, useMemo } from "react";
import { useBench } from "@/store/bench";
import type { Analysis, Net, Path, Target } from "@/lab/analysis";
import { useHeat } from "@/lab/heat";
import { reducedMotion, scaleMax, useAnalysis, useLive, usePath, wiringKey } from "@/lab/live";
import { CURRENT_COLOR, FLOAT_COLOR, netColor } from "@/lab/scale";
import { TRAINER_JACKS } from "@/lab/trainer";
import type { ModuleDef } from "@/lab/types";
import { reading } from "@/lab/units";
import { Arrow, FlowPath } from "@/ui/LiveSchematic";
import { useUi } from "@/ui/uiState";
import { levelOf } from "@/lab/thermal";
import { useT } from "@/ui/i18n";
import { cordEnds, cordPath, pluggedLeads } from "./Cords2D";
import { jackWorld, moduleFrame, type Layout, type P } from "./geometry";
import { partCentre } from "./Module2D";

const SEL = "#ffb000",
  PATH = "#10b981",
  HEAT = { normal: "#2f9e63", elevated: "#e08a00", excessive: "#d2380f", failed: "#a92a1e" };

/** where a component, supply or meter is on the bench, and how large its highlight is */
function partSpot(id: string, an: Analysis, mod: ModuleDef, L: Layout): { p: P; r: number } | null {
  if (id === "dmm" || id === "dmm2") {
    const d = L.dmm[id];
    return { p: [d.x + d.w / 2, d.y + d.h * 0.42], r: 46 };
  }
  const info = an.parts.get(id);
  if (!info) return null;
  if (info.onBoard && info.def) {
    const f = moduleFrame(mod, L);
    const c = partCentre(mod, id.startsWith("u.") ? { ...info.def, pins: info.pins.map((q) => q.jack.slice(2)) } : info.def);
    return c && { p: [f.x + c[0] * f.k, f.y + c[1] * f.k], r: 9 };
  }
  const at = info.pins.map((q) => jackWorld(q.jack, mod, L)).filter((p): p is P => !!p);
  // the two halves of the transformer and the supplies stand at their own socket, not at the ground
  if (/^src\.(ps|adj|fg)/.test(id) && at[0]) return { p: at[0], r: 10 };
  if (!at.length) return null;
  const p: P = [at.reduce((s, q) => s + q[0], 0) / at.length, at.reduce((s, q) => s + q[1], 0) / at.length];
  return { p, r: Math.max(12, ...at.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) + 8)) };
}

/** the printed lines of the board, by their name in the analysis */
function printedLines(mod: ModuleDef, L: Layout): { id: string; jack: string; pts: P[] }[] {
  if (mod.breadboard) return [];
  const f = moduleFrame(mod, L);
  const W = ([x, y]: P): P => [f.x + x * f.k, f.y + y * f.k];
  const J = new Map(mod.jacks.map((j) => [j.id, [j.x, j.y] as P]));
  const out: { id: string; jack: string; pts: P[] }[] = [];
  mod.traces.forEach((tr, t) => {
    let prev: string | null = null,
      mid: P[] = [],
      k = 0;
    for (const p of tr) {
      if (typeof p !== "string") {
        mid.push(p as P);
        continue;
      }
      if (prev && prev !== p) out.push({ id: `trace:${t}:${k++}`, jack: `m:${p}`, pts: [J.get(prev)!, ...mid, J.get(p)!].map(W) });
      prev = p;
      mid = [];
    }
  });
  return out;
}
const poly = (pts: P[]) => `M${pts.map((p) => p.join(" ")).join("L")}`;

/** the nearest socket, component or cord a tap on the bench means; set while the overlay is mounted */
export const benchPick: { at: ((p: P, reach: number) => Target | null) | null } = { at: null };

/** one tag per net, beside one of its sockets and clear of the other tags and wired sockets */
function placeTags(nets: { net: Net; at: P[] }[], wired: P[]): Map<number, P> {
  const w = 18,
    h = 6;
  const taken: [number, number, number, number][] = wired.map(([x, y]) => [x - 3, y - 3, x + 3, y + 3]);
  const out = new Map<number, P>();
  for (const { net, at } of nets) {
    let best: P | null = null;
    find: for (const far of [0, 5, 10, 16])
      for (const [x, y] of at)
        for (const [dx, dy] of [
          [0, -9 - far],
          [0, 9 + far],
          [13 + far, 0],
          [-13 - far, 0],
        ]) {
          const b: [number, number, number, number] = [x + dx - w / 2, y + dy - h / 2, x + dx + w / 2, y + dy + h / 2];
          if (taken.some((t) => t[0] < b[2] && t[2] > b[0] && t[1] < b[3] && t[3] > b[1])) continue;
          taken.push(b);
          best = [x + dx, y + dy];
          break find;
        }
    if (best) out.set(net.id, best);
  }
  return out;
}

function Tag({ p, text, color, dashed }: { p: P; text: string; color: string; dashed?: boolean }) {
  const w = Math.max(text.length * 2.25 + 3, 12);
  return (
    <g>
      <rect x={p[0] - w / 2} y={p[1] - 3} width={w} height={6} rx={1.8} fill="#fff" stroke={color} strokeWidth={0.8} strokeDasharray={dashed ? "1.4 1" : undefined} />
      <text x={p[0]} y={p[1] + 1.35} fontSize={3.8} fontWeight={700} fill={dashed ? "#59626f" : "#141b24"} textAnchor="middle">
        {text}
      </text>
    </g>
  );
}

export function Live2D({ L, mod }: { L: Layout; mod: ModuleDef }) {
  const { t } = useT();
  const xray = useUi((s) => s.insight),
    flow = useUi((s) => s.flow),
    inspect = useUi((s) => s.inspect),
    open = useUi((s) => s.schematic);
  const sel = useLive((s) => s.sel),
    sel2 = useLive((s) => s.sel2),
    q = useLive((s) => s.quantity);
  const veil = useUi((s) => s.veil);
  const heat = useUi((s) => s.heat && !s.veil);
  const hot = useHeat((s) => (heat ? s.h : null));
  const on = !veil && (xray || flow || inspect || open || !!sel);
  const inst = q === "inst" && (xray || flow);
  const phase = useLive((s) => (inst ? s.phase : 0));
  const wires = useBench((s) => s.wires),
    leads = useBench((s) => s.leads),
    held = useBench((s) => s.heldLead),
    key = useBench(wiringKey);
  const reading0 = useAnalysis();
  const an = on ? reading0 : null;
  const path = usePath(an);

  const ends = useMemo(() => (on ? cordEnds(wires, mod, L) : []), [on, wires, mod, L]);
  const lines = useMemo(() => (on ? printedLines(mod, L) : []), [on, mod, L]);
  const cables = useMemo(() => (on ? pluggedLeads(leads, mod, L, held) : []), [on, leads, mod, L, held]);
  // sockets with something in them, and every socket of the board
  const { wired, sockets } = useMemo(() => {
    const w = new Set<string>();
    for (const x of wires) w.add(x.a), w.add(x.b);
    for (const j of Object.values(leads)) if (j) w.add(j);
    const ids = new Set([...w, ...(mod.breadboard ? [] : mod.jacks.filter((j) => !j.hidden).map((j) => `m:${j.id}`))]);
    return { wired: w, sockets: [...ids].flatMap((id) => ((p) => (p ? [{ id, p }] : []))(jackWorld(id, mod, L))) };
  }, [wires, leads, mod, L]);
  const tags = useMemo(() => {
    if (!an || !xray) return null;
    const byNet = new Map<number, { net: Net; at: P[] }>();
    for (const s of sockets) {
      if (!wired.has(s.id)) continue;
      const net = an.netOf(s.id);
      if (!net) continue;
      const e = byNet.get(net.id) ?? { net, at: [] };
      // the board first: that is where the student looks
      if (s.id.startsWith("m:")) e.at.unshift(s.p);
      else e.at.push(s.p);
      byNet.set(net.id, e);
    }
    return placeTags([...byNet.values()], sockets.filter((s) => wired.has(s.id)).map((s) => s.p));
    // positions depend on the wiring only, not on every new solution
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !!an, xray, sockets, wired]);

  useEffect(() => {
    const parts = (): { id: string; p: P }[] => {
      if (!an) return [];
      return [...an.parts.keys()].flatMap((id) => (id === "osc.leak" || /^ch\d/.test(id) ? [] : ((s) => (s ? [{ id, p: s.p }] : []))(partSpot(id, an, mod, L))));
    };
    let cached: { id: string; p: P }[] | null = null;
    benchPick.at = (p, reach) => {
      let best = reach,
        out: Target | null = null;
      const offer = (d: number, x: Target) => d < best && ((best = d), (out = x));
      for (const s of sockets) offer(Math.hypot(s.p[0] - p[0], s.p[1] - p[1]), { kind: "net", jack: s.id });
      for (const j of TRAINER_JACKS) offer(Math.hypot(L.panel[0] + j.x - p[0], L.panel[1] + j.y - p[1]), { kind: "net", jack: `tr:${j.id}` });
      for (const j of mod.breadboard ? mod.jacks : []) {
        const w = jackWorld(`m:${j.id}`, mod, L)!;
        offer(Math.hypot(w[0] - p[0], w[1] - p[1]) + 1, { kind: "net", jack: `m:${j.id}` });
      }
      for (const s of (cached ??= parts())) offer(Math.hypot(s.p[0] - p[0], s.p[1] - p[1]) - (s.id.startsWith("dmm") ? 40 : 0), { kind: "part", id: s.id });
      return out;
    };
    return () => {
      benchPick.at = null;
    };
  }, [an, sockets, mod, L]);

  if (!on) return null;
  const varying = !!an?.period;
  const signed = !(varying && q === "rms");
  const still = reducedMotion();
  const max = scaleMax(an);
  const v = (net: Net) => an!.pickV(net, q, phase);

  const glow: React.ReactNode[] = [];
  const band = (k: string, d: string, c: string) => glow.push(<path key={k} d={d} stroke={c} strokeWidth={7} opacity={0.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />);
  const cordD = (e: (typeof ends)[number]) => (e.w.kind === "clip" ? `M${e.a.join(" ")}L${e.b.join(" ")}` : cordPath(e.a, e.b).d);
  const mark = (id: string, c: string, k: string) => {
    if (!an) return;
    for (const pid of id === "ch1" || id === "ch2" ? [] : [id]) {
      const s = partSpot(pid, an, mod, L);
      if (s) glow.push(<circle key={k} cx={s.p[0]} cy={s.p[1]} r={s.r} fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.4} />);
    }
  };
  const showPath = (p: Path) => {
    const set = new Set(p.cords);
    for (const e of ends) if (set.has(e.w.id)) band(`p${e.w.id}`, cordD(e), PATH);
    for (const c of cables) if (set.has(`lead:${c.l}`)) band(`p${c.l}`, c.d, PATH);
    for (const l of lines) if (set.has(l.id)) band(`p${l.id}`, poly(l.pts), PATH);
    for (const id of p.parts) mark(id, PATH, `pp${id}`);
  };
  if (path) showPath(path);
  [sel, sel2].forEach((s, i) => {
    if (!s) return;
    if (s.kind === "part") return mark(s.id, SEL, `s${i}`);
    if (s.kind === "wire") {
      const lead = s.id.startsWith("lead:") ? cables.find((c) => `lead:${c.l}` === s.id) : null;
      const line = lines.find((l) => l.id === s.id);
      if (lead) band(`s${i}`, lead.d, SEL);
      if (line) band(`s${i}`, poly(line.pts), SEL);
      // a selected cord is already outlined on the bench itself
      return;
    }
    const net = an?.netOf(s.jack);
    if (!net) return;
    for (const e of ends) if (an!.netOf(e.w.a)?.id === net.id) band(`n${i}${e.w.id}`, cordD(e), SEL);
    for (const l of lines) if (an!.netOf(l.jack)?.id === net.id) band(`n${i}${l.id}`, poly(l.pts), SEL);
    const here = new Set([s.jack, ...sockets.filter((x) => an!.netOf(x.id)?.id === net.id).map((x) => x.id)]);
    for (const id of here) {
      const p = jackWorld(id, mod, L);
      if (p) glow.push(<circle key={`j${i}${id}`} cx={p[0]} cy={p[1]} r={6.5} fill={SEL} fillOpacity={0.25} stroke={SEL} strokeWidth={1.3} />);
    }
  });

  const warm: React.ReactNode[] = [];
  if (hot && an)
    for (const [id, h] of Object.entries(hot)) {
      const s = h >= 0.02 ? partSpot(id, an, mod, L) : null;
      if (!s) continue;
      const c = HEAT[levelOf(h)];
      warm.push(
        <g key={id} data-hot={id}>
          <circle cx={s.p[0]} cy={s.p[1]} r={s.r} fill={c} fillOpacity={0.14 + 0.3 * Math.min(h, 1)} stroke={c} strokeWidth={1.4} />
          <Tag p={[s.p[0], s.p[1] + s.r + 4]} text={`${Math.round(h * 100)} %`} color={c} />
        </g>,
      );
    }

  const cur: React.ReactNode[] = [];
  if (flow && an) {
    const along = (k: string, id: string, d: string, mid: P | null, dir: P, a: string) => {
      const c = an.cords.get(id);
      if (!c) return;
      // as stored a -> b; the drawing may start at the other end
      const i = an.pickI(c.i, q, phase) * (c.a === a ? 1 : -1);
      cur.push(<FlowPath key={k} d={d} i={i} signed={signed} still={still} w={0.62} />);
      if (signed && mid && Math.abs(i) >= 1e-7) {
        const s = i < 0 ? -1 : 1;
        cur.push(
          <g key={`${k}h`} transform={`translate(${mid[0]} ${mid[1]}) scale(0.1)`}>
            <circle r={31} fill="#fff" stroke={CURRENT_COLOR} strokeWidth={5} />
            <Arrow at={[0, 0]} dir={[dir[0] * s, dir[1] * s]} size={20} fill={CURRENT_COLOR} />
          </g>,
        );
      }
    };
    for (const e of ends) {
      const dir: P = [e.b[0] - e.a[0], e.b[1] - e.a[1]];
      along(e.w.id, e.w.id, cordD(e), e.w.kind === "clip" ? [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2] : cordPath(e.a, e.b).mid, dir, e.w.a);
    }
    for (const c of cables) along(c.l, `lead:${c.l}`, c.d, null, [0, 0], c.l);
    for (const l of lines) along(l.id, l.id, poly(l.pts), null, [0, 0], an.cords.get(l.id)?.a ?? "");
    // the points the student has plugged into, except ground, which every block has
    const used = new Set([...wired].map((j) => an.netOf(j)).flatMap((n) => (n && n.state !== "ground" ? [n.id] : [])));
    for (const p of an.parts.values()) {
      if (!p.onBoard) continue;
      const s = partSpot(p.id, an, mod, L);
      if (!s) continue;
      const at = p.pins.map((x) => jackWorld(x.jack, mod, L));
      if (p.state === "open") {
        if (p.pins.some((x) => wired.has(x.jack))) cur.push(<Tag key={`o${p.id}`} p={s.p} text={t("w_open")} color={FLOAT_COLOR} dashed />);
        continue;
      }
      if (p.state !== "active" && p.state !== "idle") continue;
      // a part fed only by the board's own printed supply lines is not the student's circuit
      const idle = Math.abs(an.pickI(p.pins[0].into, q, phase)) < 1e-7;
      if (!(idle ? p.pins.every((x) => x.net === 0 || used.has(x.net)) : p.pins.some((x) => used.has(x.net)))) continue;
      p.pins.forEach((x, k) => {
        const a = at[k];
        if (a) cur.push(<FlowPath key={`${p.id}.${k}`} d={`M${a.join(" ")}L${s.p.join(" ")}`} i={an.pickI(x.into, q, phase)} signed={signed} still={still} w={0.62} />);
      });
      const i = an.pickI(p.pins[0].into, q, phase);
      const [a, b] = [at[0], at[at.length - 1]];
      let arrow = "";
      if (signed && a && b && p.pins.length === 2 && Math.abs(i) >= 1e-7) {
        const d: P = [(b[0] - a[0]) * Math.sign(i), (b[1] - a[1]) * Math.sign(i)];
        arrow = Math.abs(d[0]) > Math.abs(d[1]) ? (d[0] > 0 ? "→ " : "← ") : d[1] > 0 ? "↓ " : "↑ ";
      } else if (p.pins.length === 3) arrow = p.kind === "NPN" || p.kind === "PNP" ? "Ic " : p.kind === "NJF" || p.kind === "NMOS" ? "Id " : "";
      const flat = !!a && !!b && Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]);
      cur.push(<Tag key={`t${p.id}`} p={flat ? [s.p[0], s.p[1] + 7] : s.p} text={Math.abs(i) < 1e-7 ? "0 A" : `${arrow}${reading(p.pins.length === 2 && arrow ? Math.abs(i) : i, "A")}`} color={Math.abs(i) < 1e-7 ? "#667080" : CURRENT_COLOR} />);
    }
  }

  return (
    <svg data-live2d width={L.W} height={L.H} viewBox={`0 0 ${L.W} ${L.H}`} className="pointer-events-none absolute left-0 top-0" style={{ overflow: "visible", willChange: flow ? "transform" : undefined }} aria-hidden direction="ltr">
      {glow}
      {warm}
      {cur}
      {xray && an && (
        <g>
          {sockets.map(({ id, p }) => {
            const net = an.netOf(id);
            if (!net) return null;
            const floating = net.state === "floating";
            if (floating && !wired.has(id)) return null;
            const c = netColor(net, v(net), max, q, varying);
            return <circle key={id} cx={p[0]} cy={p[1]} r={id.startsWith("m:") ? 3.9 : 6.4} fill="none" stroke={c} strokeWidth={1.5} strokeDasharray={floating ? "1.8 1.4" : undefined} />;
          })}
          {tags &&
            [...tags].map(([id, p]) => {
              const net = an.nets.get(id);
              if (!net) return null;
              const x = v(net);
              return <Tag key={id} p={p} text={net.state === "ground" ? "⏚ 0 V" : x === null ? t("floating") : reading(x, "V")} color={netColor(net, x, max, q, varying)} dashed={x === null} />;
            })}
        </g>
      )}
    </svg>
  );
}
