"use client";
/** The whole bench, small, while the screen shows a part of it: where that part is, and a tap goes somewhere else. */
import { useEffect, useRef } from "react";
import { useBench } from "@/store/bench";
import type { ModuleDef } from "@/lab/types";
import { PLASTIC_COLORS } from "@/draw/colors";
import { useT } from "@/ui/i18n";
import { usePhone } from "@/ui/usePhone";
import { cordPath } from "./Cords2D";
import { jackWorld, type Layout } from "./geometry";
import { useView } from "./Viewport";

export function MiniMap({ L, mod }: { L: Layout; mod: ModuleDef }) {
  const { t } = useT();
  const { phone, narrow } = usePhone();
  const api = useView();
  const box = useRef<HTMLButtonElement>(null),
    frame = useRef<SVGRectElement>(null);
  const wires = useBench((s) => s.wires);
  // it would lie over sockets that a cord in hand is on its way to
  const off = useBench((s) => !!s.pending || !!s.heldLead || !!s.placing) || phone || narrow;
  useEffect(() => {
    if (off) return;
    api.watch((r) => {
      box.current?.toggleAttribute("data-here", !!r);
      const f = frame.current;
      if (!r || !f) return;
      const x = Math.max(2, r.x),
        y = Math.max(2, r.y);
      f.setAttribute("x", `${x}`);
      f.setAttribute("y", `${y}`);
      f.setAttribute("width", `${Math.max(1, Math.min(L.W - 2, r.x + r.w) - x)}`);
      f.setAttribute("height", `${Math.max(1, Math.min(L.H - 2, r.y + r.h) - y)}`);
    });
    return () => api.watch(null);
  }, [api, L, off]);
  if (off) return null;
  return (
    <button
      ref={box}
      className="minimap"
      data-minimap
      tabIndex={-1}
      aria-hidden
      title={t("s_seat")}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.querySelector("svg")!.getBoundingClientRect();
        api.center([((e.clientX - r.left) / r.width) * L.W, ((e.clientY - r.top) / r.height) * L.H]);
      }}
    >
      <svg viewBox={`0 0 ${L.W} ${L.H}`} fill="none">
        <image href={`/art/map-${mod.id}.webp`} width={L.W} height={L.H} preserveAspectRatio="none" />
        {wires.map((w) => {
          const a = jackWorld(w.a, mod, L),
            b = jackWorld(w.b, mod, L);
          return a && b && <path key={w.id} d={cordPath(a, b).d} stroke={PLASTIC_COLORS[w.color] ?? w.color} strokeWidth="5" strokeLinecap="round" />;
        })}
        <rect ref={frame} rx="16" stroke="#ff6b1e" strokeWidth="8" fill="#ff6b1e" fillOpacity=".08" />
      </svg>
    </button>
  );
}
