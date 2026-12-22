"use client";
import { useEffect, type RefObject } from "react";
import { useBench } from "@/store/bench";
import { useSim } from "@/lab/simController";
import { drawScopeTo, useScopeUi } from "./scopeState";

/** Keep a canvas showing the scope's screen: redrawn when the signal or a setting changes, and only then. */
export function useScopeCanvas(ref: RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    let raf = 0;
    const t0 = performance.now();
    const draw = () => {
      raf = 0;
      drawScopeTo(ctx, (performance.now() - t0) / 1000);
    };
    const soon = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    draw();
    const offs = [
      useSim.subscribe((s, p) => {
        if (s.version !== p.version || s.busy !== p.busy) soon();
      }),
      useBench.subscribe((s, p) => {
        if (s.scope !== p.scope) soon();
      }),
      useScopeUi.subscribe(soon),
    ];
    return () => {
      cancelAnimationFrame(raf);
      offs.forEach((f) => f());
    };
  }, [ref]);
}
