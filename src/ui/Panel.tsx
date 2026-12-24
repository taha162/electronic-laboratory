"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Icon } from "./icons";
import { useT } from "./i18n";
import { useTextSize } from "./textSize";
import { usePhone } from "./usePhone";

/** how wide it is; with larger text it grows only as far as the bench keeps room beside it */
const SLIM = "min(22.5rem, max(360px, 46vw))",
  WIDE = "min(30rem, max(480px, 58vw))";
/**
 * The sheet every page beside the bench stands in; `low`: on an upright phone it leaves the bench above it in view.
 * `slim`: while wiring it takes less of the bench's width. What it takes is told to the bench and the readouts (`--side-w`).
 */
export function Panel({ children, onClose, title, scrollKey, bar, lead, actions, low, slim }: { children: React.ReactNode; onClose: () => void; title: string; scrollKey?: string; bar?: React.ReactNode; lead?: React.ReactNode; actions?: React.ReactNode; low?: boolean; slim?: boolean }) {
  const body = useRef<HTMLDivElement>(null);
  const { t } = useT();
  const { phone } = usePhone();
  const large = useTextSize((s) => s.size > 100);
  useLayoutEffect(() => {
    if (phone) return;
    const root = document.documentElement.style;
    root.setProperty("--side-w", slim ? `calc(${SLIM} + 0.75rem)` : `min(calc(${WIDE} + 0.75rem), 100vw)`);
    return () => void root.removeProperty("--side-w");
  }, [phone, slim]);
  // a new page of the panel (another experiment or circuit) opens at its top
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [scrollKey]);
  return (
    <aside
      data-low={low || undefined}
      data-side
      className={`glass sheet-in pointer-events-auto absolute end-3 ${low ? "top-[40%]" : "top-[calc(var(--top-h,4.4rem)+var(--top-x,0px))]"} bottom-[calc(7.9rem+var(--dock-x,0px))] sm:bottom-[calc(var(--dock-h,4.4rem)+0.8rem)] z-20 [@media(max-height:519px)]:top-2 [@media(max-height:519px)]:bottom-2 [@media(max-height:519px)]:z-30 flex flex-col rounded-[1.25rem]`}
      style={{ width: slim && !phone ? SLIM : `min(${WIDE}, calc(100vw - 1.5rem))` }}
    >
      <header className={`flex items-center justify-between gap-1 border-b border-[var(--color-edge)] ${low ? "py-0.5" : "py-2.5"} pe-2.5 ps-4 [@media(max-height:519px)]:py-0.5`}>
        {/* with larger text a phone has no room for the way back and the title side by side */}
        <div className={`flex min-w-0 flex-1 ${phone && large ? "flex-col items-start gap-1" : "items-center gap-2"}`}>
          {lead}
          <h2 className="silk line-clamp-2 min-w-0 flex-1 text-balance !text-[clamp(0.84rem,3.7vw,0.95rem)] leading-snug">{title}</h2>
        </div>
        {actions}
        <button className="btn btn-ghost icon-btn !rounded-full" onClick={onClose} aria-label={t("close")}>
          <Icon name="close" />
        </button>
      </header>
      {bar}
      <div ref={body} className="scroll-thin flex-1 overflow-y-auto px-4 py-3">
        {children}
      </div>
    </aside>
  );
}
