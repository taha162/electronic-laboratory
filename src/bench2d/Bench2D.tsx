"use client";
import { useEffect, useMemo, useState } from "react";
import { useBench } from "@/store/bench";
import { getModule } from "@/lab/modules";
import { useUi } from "@/ui/uiState";
import { isPhoneScreen } from "@/ui/usePhone";
import { useLoad } from "@/ui/loadProgress";
import type { LeadId } from "@/lab/types";
import { jackWorld, makeLayout, viewRect, type P } from "./geometry";
import { preparePrints } from "./prints";
import { Viewport, useView } from "./Viewport";
import { Defs, Trainer2D } from "./Trainer2D";
import { Module2D } from "./Module2D";
import { Dmm2D, Scope2D, ScopeScreen } from "./Instruments2D";
import { Cords2D } from "./Cords2D";
import { Keys2D } from "./Keys2D";
import { MiniMap } from "./MiniMap";
import { Live2D } from "./Live2D";
import { part } from "@/ui/part";

const ShareLayer = part(() => import("@/ui/share/ShareLayer").then((m) => m.ShareLayer));

function usePortrait() {
  const [p, setP] = useState(() => typeof window !== "undefined" && window.innerHeight > window.innerWidth * 1.05);
  useEffect(() => {
    const f = () => setP(window.innerHeight > window.innerWidth * 1.05);
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  return p;
}

/**
 * The schematic takes part of the screen: the bench then shows the board where
 * little is left, else the whole trainer; closing it brings back the view there was.
 */
function DockedView({ L }: { L: ReturnType<typeof makeLayout> }) {
  const api = useView();
  useEffect(() => {
    let before: ReturnType<typeof api.get> | "whole" | null = null;
    return useUi.subscribe((s, p) => {
      if (s.schematic === p.schematic) return;
      if (s.schematic) before = api.whole() ? "whole" : api.get();
      // once the panel has taken its place
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (useUi.getState().schematic) api.frame(viewRect(isPhoneScreen() || window.innerWidth < 1280 ? "module" : "trainer", getModule(useBench.getState().moduleId), L));
          else if (before === "whole") api.frame(viewRect("seat", getModule(useBench.getState().moduleId), L));
          else if (before) api.goto(before);
        }),
      );
    });
  }, [api, L]);
  return null;
}

/** Pages, tools and strips that open, close or change their size beside the bench: it moves into the room they leave. */
function Surroundings() {
  const api = useView();
  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;
    let raf = 0;
    const later = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => api.surround());
    };
    const sizes = new ResizeObserver(later);
    const watch = () => {
      sizes.disconnect();
      main.querySelectorAll("aside[data-side], [data-strip], [data-dock]").forEach((e) => sizes.observe(e));
      later();
    };
    const seen = new MutationObserver(watch);
    seen.observe(main.querySelector(":scope > .contents") ?? main, { childList: true });
    // the bars say how high they stand in the root's style (--top-h, --dock-h, --bar-h)
    const bars = new MutationObserver(later);
    bars.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "dir"] });
    watch();
    return () => (cancelAnimationFrame(raf), sizes.disconnect(), seen.disconnect(), bars.disconnect());
  }, [api]);
  return null;
}

/** Dock view chips frame a part of the bench */
function ViewCommands({ L }: { L: ReturnType<typeof makeLayout> }) {
  const api = useView();
  // an address may have opened a step before the bench was there
  useEffect(() => {
    const f = useUi.getState().follow;
    const id = f && requestAnimationFrame(() => api.follow(f.at, f.focus, f.zoom));
    return () => void (id && cancelAnimationFrame(id));
  }, [api]);
  useEffect(
    () =>
      useUi.subscribe((s, p) => {
        // drawn first: another board may just have come in
        if (s.follow && s.follow !== p.follow) {
          const f = s.follow;
          requestAnimationFrame(() => api.follow(f.at, f.focus, f.zoom));
        }
        if (!s.viewCmd || s.viewCmd === p.viewCmd) return;
        const mod = getModule(useBench.getState().moduleId);
        if (!s.viewCmd.name.startsWith("@")) return api.frame(viewRect(s.viewCmd.name, mod, L));
        // "@id,id": the whole trainer, leaning towards these points of the bench
        const leads = useBench.getState().leads;
        const at = s.viewCmd.name.slice(1).split(",").flatMap((id): P[] => {
          const jack = id.includes(":") ? id : leads[id as LeadId];
          const q = jack ? jackWorld(jack, mod, L) : L.park[id as LeadId];
          return q ? [q] : [];
        });
        if (!at.length) return;
        const xs = at.map((q) => q[0]),
          ys = at.map((q) => q[1]);
        api.approach({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
      }),
    [api, L],
  );
  return null;
}

function KeyboardShortcuts() {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,textarea,select")) return;
      const s = useBench.getState();
      if (e.key === "Escape") s.cancel();
      if ((e.key === "Delete" || e.key === "Backspace") && s.selectedWire) s.removeWire(s.selectedWire);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        s.redo();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  return null;
}

/** The lab bench as a flat, zoomable drawing: KL-21001 with its board, the scope, two multimeters. */
export default function Bench2D() {
  const portrait = usePortrait();
  const L = useMemo(() => makeLayout(portrait), [portrait]);
  const moduleId = useBench((s) => s.moduleId);
  const shared = useBench((s) => s.stash?.by === "shared");
  const mod = getModule(moduleId);
  const [prints, setPrints] = useState(false);
  useEffect(() => {
    useLoad.getState().reach("prints", 32, "");
    preparePrints(useBench.getState().moduleId).then(() => setPrints(true));
  }, []);
  useEffect(() => {
    if (!prints) return;
    // two frames after the drawing is on screen the lab is ready
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        useLoad.getState().reach("frames", 100);
        useUi.getState().setReady(true);
      }),
    );
  }, [prints]);
  const home = useMemo(() => viewRect("seat", mod, L), [mod, L]);
  if (!prints) return null;
  return (
    <Viewport world={{ W: L.W, H: L.H }} home={home} core={L.trainer} overlay={<><Keys2D /><MiniMap L={L} mod={mod} /></>}>
      <svg width={L.W} height={L.H} viewBox={`0 0 ${L.W} ${L.H}`} className="absolute left-0 top-0" style={{ overflow: "visible" }}>
        <Defs />
        <Trainer2D L={L} />
        <Module2D key={mod.id} L={L} mod={mod} />
        <Scope2D L={L} />
        <Dmm2D L={L} which="dmm" label="1" />
        <Dmm2D L={L} which="dmm2" label="2" />
        <Cords2D L={L} mod={mod} />
      </svg>
      <Live2D L={L} mod={mod} />
      {shared && <ShareLayer L={L} mod={mod} />}
      <ScopeScreen L={L} />
      <ViewCommands L={L} />
      <DockedView L={L} />
      <Surroundings />
      <KeyboardShortcuts />
    </Viewport>
  );
}
