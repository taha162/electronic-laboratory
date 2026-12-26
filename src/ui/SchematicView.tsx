"use client";
/** The live schematic as a sheet that is moved and zoomed on its own, beside the bench. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useBench, snapshotOf } from "@/store/bench";
import type { Analysis, Path } from "@/lab/analysis";
import { drawingOf, type Drawing } from "@/lab/liveSchematic";
import { buildCircuit } from "@/lab/netlist";
import { reducedMotion, scaleMax, useAfterPaint, useLive, wiringKey } from "@/lab/live";
import { useUi } from "./uiState";
import { Icon } from "./icons";
import { useT } from "./i18n";
import { hit, Live, Marks, Sheet, U } from "./LiveSchematic";

const drawingKey = () => {
  const s = useBench.getState();
  return `${wiringKey(s)}|${s.wires.map((w) => w.color).join()}|${Math.round(s.knobs["fg.func"] ?? 0)}`;
};
/** the last few drawings: undo, redo and "whole board" come back to them */
const kept = new Map<string, ReturnType<typeof draw>>();
function draw(all: boolean) {
  const s = snapshotOf(useBench.getState());
  const { g, letters } = drawingOf(s, all);
  return { g, nodeOf: buildCircuit(s).nodeOf, letters };
}
/** the drawing of the present wiring; drawn again only when something is connected differently */
export function useDrawing(all: boolean): { g: Drawing; nodeOf: (j: string) => number; letters: Record<string, string> } {
  const key = useAfterPaint(drawingKey);
  return useMemo(() => {
    // the bench may have moved on since the key was taken; the next key then follows at once
    void key;
    const k = `${all}|${drawingKey()}`;
    const old = kept.get(k);
    if (old) return old;
    const d = draw(all);
    kept.set(k, d);
    if (kept.size > 8) kept.delete(kept.keys().next().value!);
    return d;
  }, [key, all]);
}

interface V {
  s: number;
  x: number;
  y: number;
}

export function SchematicView({ an, path, all }: { an: Analysis | null; path: Path | null; all: boolean }) {
  const { t } = useT();
  const { g, nodeOf, letters } = useDrawing(all);
  const box = useRef<HTMLDivElement>(null);
  const [v, setV] = useState<V>({ s: 1, x: 0, y: 0 });
  const view = useRef(v);
  view.current = v;
  /** the student has moved the sheet: a new cord no longer refits it */
  const own = useRef(false);
  /** its size, kept by the observer: measuring at every new drawing would force a layout */
  const size = useRef({ width: 0, height: 0 });
  const fit = () => {
    const r = size.current;
    if (!r.width) return;
    const w = (g.box.x1 - g.box.x0) * U,
      h = (g.box.y1 - g.box.y0) * U;
    // clear of the buttons in the lower corners
    const H = r.height - 50;
    // in a narrow view they stand in a column at its end
    const side = r.width < 272 ? 50 : 0;
    const W = r.width - side;
    const s = Math.min((W - 8) / w, H / h, 2.2);
    const left = side && getComputedStyle(box.current!).direction === "rtl" ? side : 0;
    setV({ s, x: left + (W - w * s) / 2 - g.box.x0 * U * s, y: 4 + (H - h * s) / 2 - g.box.y0 * U * s });
  };
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const mod = useBench((s) => s.moduleId);
  useLayoutEffect(() => {
    own.current = false;
  }, [mod, all]);
  useLayoutEffect(() => {
    if (!own.current) fitRef.current();
  }, [g]);
  // the card of a part takes room beside the drawing: fitted with it, not a frame later under its own keys
  const card = useLive((s) => !!s.sel);
  const measure = () => {
    size.current = { width: box.current!.clientWidth, height: box.current!.clientHeight };
    if (!own.current) fitRef.current();
  };
  useLayoutEffect(measure, [card]);
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.deltaX === 0) zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
      else {
        own.current = true;
        setV((q) => ({ ...q, x: q.x - e.deltaX, y: q.y - e.deltaY }));
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", wheel);
    };
  }, []);
  const zoom = (f: number, px?: number, py?: number) => {
    const r = box.current!.getBoundingClientRect();
    const cx = px ?? r.width / 2,
      cy = py ?? r.height / 2;
    own.current = true;
    setV((q) => {
      const s = Math.min(Math.max(q.s * f, 0.25), 5);
      return { s, x: cx - ((cx - q.x) / q.s) * s, y: cy - ((cy - q.y) / q.s) * s };
    });
  };

  /* fingers: one moves the sheet, two zoom it, a tap reads what is there */
  const ptr = useRef(new Map<number, { x: number; y: number }>());
  const ges = useRef({ x: 0, y: 0, d: 0, moved: false, v });
  const start = () => {
    const p = [...ptr.current.values()];
    ges.current = { ...ges.current, x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0, v: view.current };
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (e.isPrimary) ptr.current.clear();
    ptr.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    box.current!.setPointerCapture(e.pointerId);
    if (ptr.current.size === 1) ges.current.moved = false;
    start();
  };
  const move = (e: React.PointerEvent) => {
    const q = ptr.current.get(e.pointerId);
    if (!q) return;
    q.x = e.clientX;
    q.y = e.clientY;
    const p = [...ptr.current.values()];
    const G = ges.current;
    const x = p.reduce((s, a) => s + a.x, 0) / p.length,
      y = p.reduce((s, a) => s + a.y, 0) / p.length;
    if (!G.moved && p.length === 1 && Math.hypot(x - G.x, y - G.y) < 7) return;
    G.moved = true;
    own.current = true;
    const r = box.current!.getBoundingClientRect();
    const s = p.length > 1 && G.d ? Math.min(Math.max((G.v.s * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / G.d, 0.25), 5) : G.v.s;
    const wx = (G.x - r.left - G.v.x) / G.v.s,
      wy = (G.y - r.top - G.v.y) / G.v.s;
    setV({ s, x: x - r.left - wx * s, y: y - r.top - wy * s });
  };
  const up = (e: React.PointerEvent, tap: boolean) => {
    if (!ptr.current.delete(e.pointerId)) return;
    if (ptr.current.size) return start();
    if (!tap || ges.current.moved) return;
    const r = box.current!.getBoundingClientRect();
    const { s, x, y } = view.current;
    // a fingertip reaches about 22 px around
    useLive.getState().select(hit(g, [(e.clientX - r.left - x) / s / U, (e.clientY - r.top - y) / s / U], Math.min(22 / s / U, 3.2)));
  };

  const xray = useUi((s) => s.insight),
    flow = useUi((s) => s.flow);
  const q = useLive((s) => s.quantity);
  const phase = useLive((s) => (s.quantity === "inst" && (xray || flow) ? s.phase : 0));
  const sel = useLive((s) => s.sel),
    sel2 = useLive((s) => s.sel2);
  const words = { float: t("floating"), open: t("w_open"), short: t("w_short"), burnt: t("w_burnt") };
  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={box}
        data-schematic
        role="img"
        aria-label={t("schematicTip")}
        className="absolute inset-0 cursor-grab overflow-hidden bg-[var(--paper)] active:cursor-grabbing"
        style={{ touchAction: "none", backgroundImage: "radial-gradient(var(--paper-dot) 1px, transparent 1px)", backgroundSize: "20px 20px" }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => up(e, true)}
        onPointerCancel={(e) => up(e, false)}
      >
        <svg width="100%" height="100%" direction="ltr" className="block" fontFamily="Arial, Helvetica, sans-serif">
          <g transform={`translate(${v.x} ${v.y}) scale(${v.s})`}>
            <Marks g={g} sel={sel} sel2={sel2} path={path} netOf={nodeOf} />
            <Sheet g={g} letters={letters} plain={false} />
            <Live g={g} an={an} show={{ xray, flow, q, phase, max: scaleMax(an), still: reducedMotion() }} words={words} />
          </g>
        </svg>
      </div>
      <div className="absolute bottom-1.5 end-1.5 flex flex-col-reverse gap-1 @[17rem]:flex-row">
        {(
          [
            ["minus", "zoomOut", () => zoom(1 / 1.35)],
            ["fit", "fit", () => ((own.current = false), fit())],
            ["plus", "zoomIn", () => zoom(1.35)],
          ] as const
        ).map(([icon, label, run]) => (
          <button key={icon} className="btn icon-btn border [@media(pointer:coarse)]:min-w-[44px] border-[var(--color-edge)] !bg-raised/90" aria-label={t(label)} title={t(label)} onClick={run}>
            <Icon name={icon} size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}
