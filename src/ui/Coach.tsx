"use client";
/** What the guide and the tour share: rings on what they point at, and the card that speaks. */
import { useEffect, useRef, useState } from "react";
import { useBench } from "@/store/bench";
import { reducedMotion } from "@/lab/live";
import { Icon } from "./icons";
import { useT } from "./i18n";
import { Face } from "./kit";
import { useRootMark } from "./rootMark";
import { usePhone } from "./usePhone";
import { useUi } from "./uiState";

/** rings around elements of the page or the bench; they follow a pan or a zoom, and never take a click */
export function Spotlight() {
  const sels = useUi((s) => s.mark?.sels.join("|") ?? "");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sels || !box.current) return;
    const list = sels.split("|");
    const rings = [...box.current.children] as HTMLElement[];
    let raf = 0,
      n = 0;
    /** a target under a panel or a card gets no ring: it would seem to belong to what lies above it */
    const under = list.map(() => false);
    const covered = (e: Element, r: DOMRect) => {
      const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.closest("aside, .glass, [data-coach], [data-analysis-dock]");
      return !!top && !top.contains(e);
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const look = n++ % 12 === 0;
      list.forEach((q, k) => {
        const ring = rings[k];
        // of several matches the one that is on the screen
        const hit = [...document.querySelectorAll(q)].map((e) => [e, e.getBoundingClientRect()] as const).find(([, b]) => b.width > 0 && b.height > 0);
        if (hit && look) under[k] = covered(...hit);
        const r = hit?.[1];
        if (!r || under[k]) return void (ring.style.opacity = "0");
        const pad = 5,
          w = Math.max(r.width, 18) + 2 * pad,
          h = Math.max(r.height, 18) + 2 * pad;
        ring.style.opacity = "1";
        ring.style.transform = `translate(${(r.left + r.right - w) / 2}px, ${(r.top + r.bottom - h) / 2}px)`;
        ring.style.width = `${w}px`;
        ring.style.height = `${h}px`;
      });
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [sels]);
  if (!sels) return null;
  return (
    <div ref={box} aria-hidden className="pointer-events-none fixed inset-0 z-[45] overflow-hidden" dir="ltr">
      {sels.split("|").map((q) => (
        <div key={q} data-ring={q} className={`absolute left-0 top-0 rounded-2xl border-[3px] border-[#ff6b1e] shadow-[0_0_0_2px_rgba(255,255,255,0.75),0_0_18px_rgba(255,107,30,0.55)] ${reducedMotion() ? "" : "coach-pulse"}`} style={{ opacity: 0 }} />
      ))}
    </div>
  );
}

/** the card over the bench: on a phone above the bottom bar, elsewhere at the start side */
export function CoachCard({ title, sub, name, onClose, closeLabel, stay, children }: { title: string; sub?: string | null; name: string; onClose: () => void; closeLabel: string; /** on a phone it stays over the bottom bar while a panel is open */ stay?: boolean; children: React.ReactNode }) {
  const { dir, t } = useT();
  const { phone, landscape } = usePhone();
  const drawing = useUi((s) => s.schematic);
  const parts = useUi((s) => s.partsOpen);
  // the tray of parts is a sheet too, on the board that has one
  const panel = useBench((s) => s.panel !== "none" || (s.moduleId === "breadboard" && parts));
  // an experiment that is being wired leaves the bench free: the card takes the place of its strip
  const stripped = useUi((s) => s.sheet === "strip");
  const strip = useBench((s) => s.panel === "experiment") && stripped;
  /** its time base stands at the right in both languages */
  const scope = useBench((s) => s.panel === "scope");
  const ref = useRef<HTMLElement>(null);
  const upright = phone && !landscape;
  // the large control of a knob takes the lower part of a phone's screen, or its right side when it lies
  const lift = useUi((s) => s.ctrl !== null) && phone;
  const over = !!stay && panel && phone;
  const [small, setSmall] = useState(false);
  useRootMark("otherCard", "");
  // over a phone's schematic only the headline of the guide stays; the tour goes on with its Next in sight
  useEffect(() => setSmall(upright && drawing && !stay), [upright, drawing, stay]);
  // what else stands above the bottom bar of a phone moves up by the height of this card
  useEffect(() => {
    const root = document.documentElement.style;
    if (!upright || over || lift || !ref.current) return void root.removeProperty("--coach-h");
    const el = ref.current;
    const ro = new ResizeObserver(() => root.setProperty("--coach-h", `${el.offsetHeight + 6}px`));
    ro.observe(el);
    return () => (ro.disconnect(), void root.removeProperty("--coach-h"));
  }, [upright, drawing, over, lift]);
  const place = over
    ? upright
      ? "inset-x-2 bottom-[calc(0.4rem+env(safe-area-inset-bottom))] !z-40 max-h-[40dvh]"
      : `${scope ? "left-2" : "start-2"} bottom-2 !z-40 w-[min(20rem,40vw)] max-h-[60dvh]`
    : upright
    ? drawing || lift
      ? `inset-x-2 ${lift ? "top-[calc(var(--top-h)+var(--read-h,0px))]" : "top-[calc(var(--top-h)+0.2rem)]"} max-h-[38dvh]`
      : "inset-x-2 bottom-[calc(var(--dock-h)+0.4rem)] max-h-[46dvh]"
    : phone
      ? `${drawing ? "start-[calc(52vw+0.9rem)]" : lift && dir === "rtl" ? "end-2" : "start-2"} bottom-[calc(var(--dock-h)+0.4rem)] w-[min(23rem,46vw)] max-h-[calc(100dvh-8.5rem)]`
      : `${drawing ? "end-[calc(var(--tools-w,0px)+max(21rem,min(42rem,44vw))+0.75rem)]" : "end-[calc(var(--tools-w,0px)+0.75rem)]"} bottom-[calc(var(--dock-h)+0.4rem)] w-[23rem] max-h-[60dvh]`;
  return (
    <section ref={ref} data-coach={name} aria-label={title} dir={dir} className={`glass sheet-in pointer-events-auto absolute z-[26] flex flex-col rounded-[1.8rem] ${place} ${stay && !phone ? "!z-40" : ""} ${phone && panel && !stay && !strip ? "hidden" : ""}`}>
      <header className="flex shrink-0 items-center gap-2.5 pe-1.5 ps-3 pt-2">
        <Face size={38} />
        <span className="min-w-0 flex-1 py-1">
          <span className="block text-[.84375rem] font-semibold leading-tight">{title}</span>
          {sub && <span className="block text-[.6875rem] leading-tight text-[var(--color-mute)]">{sub}</span>}
        </span>
        {upright && (
          <button className="btn btn-ghost icon-btn !rounded-full" aria-expanded={!small} aria-label={t(small ? "expand" : "shrink")} onClick={() => setSmall(!small)}>
            <Icon name={small ? "up" : "down"} size={16} />
          </button>
        )}
        <button className="btn btn-ghost icon-btn !rounded-full" aria-label={closeLabel} onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>
      {!small && <div className="scroll-thin min-h-0 overflow-y-auto px-3.5 pb-3">{children}</div>}
    </section>
  );
}
