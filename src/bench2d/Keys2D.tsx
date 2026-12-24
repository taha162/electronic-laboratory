"use client";
/**
 * The bench from the keyboard: one stop for Tab, then the arrows go from one thing to the
 * nearest one in that direction, Enter does what a click there does. What the ring stands on
 * is also spoken. While a cord, a lead or a leg is in hand only sockets are visited.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { sfx } from "@/audio/audio";
import { useBench } from "@/store/bench";
import { jackLabel, leadName } from "@/lab/experimentActions";
import { useLive } from "@/lab/live";
import { TRAINER_KNOBS } from "@/lab/trainer";
import type { LeadId } from "@/lab/types";
import { openInstruments, useUi } from "@/ui/uiState";
import { useT } from "@/ui/i18n";
import { ahead, DIR } from "./arrow";
import type { P } from "./geometry";
import { useSnap, useView } from "./Viewport";

interface Spot {
  el: Element;
  key: string;
  p: P;
}
const KIND = ["jack", "lead", "knob", "dial", "part"] as const;
const keyOf = (el: Element) => {
  for (const k of KIND) {
    const v = el.getAttribute(`data-${k}`);
    if (v) return `${k} ${v}`;
  }
  return el.hasAttribute("data-scope-screen") ? "screen" : `key ${el.getAttribute("data-of") ?? ""} ${el.getAttribute("data-name") ?? ""}`;
};

export function Keys2D() {
  const api = useView();
  const { t, lang } = useT();
  const mark = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ key: string; p: P } | null>(null);
  const [on, setOn] = useState(false);
  const [said, setSaid] = useState("");
  const wires = useBench((s) => s.wires);
  const leads = useBench((s) => s.leads);
  const moduleId = useBench((s) => s.moduleId);
  const inHand = useBench((s) => !!(s.pending || s.heldLead || s.placing));

  const spots = useCallback((): Spot[] => {
    const s = useBench.getState();
    const q = s.pending || s.heldLead || s.placing ? "[data-jack]" : "[data-hit]:not([data-wire],[data-del])";
    return [...(mark.current?.closest("[data-bench]")?.querySelectorAll(q) ?? [])].map((el) => {
      const r = el.getBoundingClientRect();
      return { el, key: keyOf(el), p: api.toWorld((r.left + r.right) / 2, (r.top + r.bottom) / 2) };
    });
  }, [api]);

  const nameOf = (key: string): string => {
    const [kind, ...rest] = key.split(" ");
    const id = rest.join(" ");
    const s = useBench.getState();
    if (kind === "jack") {
      const n = wires.filter((w) => w.a === id || w.b === id).length;
      return jackLabel(id, moduleId) + (n ? ` · ${n} ${t("kCords")}` : "");
    }
    if (kind === "lead") {
      const to = leads[id as LeadId];
      return `${t("lead")} ${leadName(id)}${to ? ` → ${jackLabel(to, moduleId)}` : ""}`;
    }
    if (kind === "knob") return TRAINER_KNOBS.find((k) => k.id === id)?.label || (id === "adj.v" ? "ADJUST POWER" : id.toUpperCase());
    if (kind === "dial") return `${t("dmm")} ${id === "dmm2" ? 2 : 1}`;
    if (kind === "part") return `${t("kPart")} ${s.customParts.find((p) => p.id === id)?.label ?? id}`;
    if (kind === "screen") return t("scopeScreen");
    const [of, ...label] = rest;
    return `${of ? `${t("dmm")} ${of === "dmm2" ? 2 : 1} ` : ""}${label.join(" ")}`;
  };
  const doOf = (key: string) => {
    if (inHand) return t("kPlug");
    const id = key.slice(5);
    if (key.startsWith("jack ")) return t("kTake") + (wires.some((w) => w.a === id || w.b === id) ? ` · ${t("kPull")}` : "");
    return t(key.startsWith("lead ") ? "kLead" : "kPress");
  };

  useEffect(() => {
    const box = mark.current?.closest<HTMLElement>("[data-bench]");
    if (!box) return;
    const go = (s: Spot) => {
      setAt({ key: s.key, p: s.p });
      api.reveal(s.p);
      // the cord in hand hangs to the socket the ring is on
      const b = useBench.getState();
      useSnap.getState().set((b.pending || b.heldLead) && s.key.startsWith("jack ") ? s.key.slice(5) : null);
    };
    /** the nearest thing to a point, or to the middle of the screen */
    const near = (p?: P) => {
      const r = box.getBoundingClientRect();
      const q = p ?? api.toWorld((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      let best: Spot | null = null,
        d = Infinity;
      for (const s of spots()) {
        const e = Math.hypot(s.p[0] - q[0], s.p[1] - q[1]) + (p || s.key.startsWith("jack ") ? 0 : 1e4);
        if (e < d) (d = e), (best = s);
      }
      return best;
    };
    const focus = () => {
      if (!box.matches(":focus-visible")) return;
      setOn(true);
      setAt((x) => {
        const s = near(x?.p);
        return s ? { key: s.key, p: s.p } : null;
      });
    };
    const blur = () => (setOn(false), useSnap.getState().set(null));
    // a finger or the mouse takes over: the ring goes
    const down = () => setOn(false);
    const key = (e: KeyboardEvent) => {
      if (e.target !== box || e.ctrlKey || e.metaKey || e.altKey) return;
      const S = useBench.getState();
      const all = () => spots();
      const here = () => (at && all().find((s) => s.key === at.key)) || near(at?.p);
      const dir = DIR[e.key];
      if (dir) {
        e.preventDefault();
        setOn(true);
        const from = here();
        if (!from) return;
        setSaid("");
        // after the mouse the first arrow only shows where the ring is
        if (!on) return go(from);
        const best = ahead(from.p, dir, all());
        if (best) go(best);
        else sfx("tick");
        return;
      }
      if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") {
        e.preventDefault();
        return api.zoom(e.key === "+" || e.key === "=" ? 1.5 : 1 / 1.5, at?.p);
      }
      if (e.key === "0") return useUi.getState().view("seat");
      if (e.key === "Escape") return useSnap.getState().set(null);
      if (!on || !at) return;
      const id = at.key.slice(at.key.indexOf(" ") + 1);
      if ((e.key === "Delete" || e.key === "Backspace") && at.key.startsWith("jack ") && !S.selectedWire) {
        const w = [...S.wires].reverse().find((x) => x.a === id || x.b === id);
        if (!w) return;
        S.removeWire(w.id);
        sfx("unplug");
        return setSaid(t("kPulled"));
      }
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      if (e.repeat) return;
      const s = here();
      if (!s) return;
      if (s.key !== at.key) return go(s);
      if (at.key.startsWith("jack ")) {
        if (useUi.getState().inspect && !S.pending && !S.heldLead && !S.placing) return useLive.getState().select({ kind: "net", jack: id });
        const before = !!(S.pending || S.heldLead);
        S.clickJack(id);
        sfx("plug");
        const now = useBench.getState();
        setSaid(before && !now.pending && !now.heldLead ? t("kIn") : now.pending ? `${t("kInHand")}: ${t("wire")}` : "");
        if (!now.pending) useSnap.getState().set(null);
      } else if (at.key.startsWith("lead ")) {
        const back = S.leads[id as LeadId];
        S.pickLead(id as LeadId);
        sfx("unplug");
        setSaid(`${t("kInHand")}: ${leadName(id)}`);
        // the ring goes on from the socket the lead was in
        const j = all().find((x) => x.key === `jack ${back}`) ?? near(s.p);
        if (j) go(j);
      } else if (at.key.startsWith("knob ")) useUi.getState().setCtrl(id);
      else if (at.key.startsWith("dial ")) openInstruments("meters");
      else if (at.key === "screen") S.setPanel("scope");
      else s.el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    };
    box.addEventListener("focus", focus);
    box.addEventListener("blur", blur);
    box.addEventListener("pointerdown", down);
    box.addEventListener("keydown", key);
    return () => {
      box.removeEventListener("focus", focus);
      box.removeEventListener("blur", blur);
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("keydown", key);
    };
  }, [api, at, on, spots, t]);

  // the ring keeps its place on the bench while that moves under it
  useEffect(() => {
    if (!on || !at) return;
    let raf = 0;
    const tick = () => {
      const [x, y] = api.toScreen(at.p);
      if (mark.current) mark.current.style.transform = `translate(${x}px, ${y}px)`;
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [on, at, api]);

  const name = at ? nameOf(at.key) : "";
  return (
    <>
      <div ref={mark} data-key-ring={on && at ? at.key : undefined} className="pointer-events-none fixed left-0 top-0 z-[5]" style={{ visibility: on && at ? "visible" : "hidden" }}>
        <span className="absolute -left-4 -top-4 h-8 w-8 rounded-full border-[3px] border-[#ffb000] shadow-[0_0_0_2px_#1a1200]" />
        {on && at && (
          <span dir={lang === "ar" ? "rtl" : "ltr"} className="glass absolute -left-24 top-6 w-48 rounded-lg px-2 py-1 text-center text-[.71875rem] leading-snug" aria-hidden>
            <b className="block">{name}</b>
            <span className="text-[var(--color-mute)]">{doOf(at.key)}</span>
          </span>
        )}
      </div>
      <p role="status" className="sr-only" data-key-said>
        {on && at ? `${said ? `${said}. ` : ""}${name}` : ""}
      </p>
    </>
  );
}
