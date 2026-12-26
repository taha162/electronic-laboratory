"use client";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "./icons";
import { useT } from "./i18n";
import { Duo } from "./kit";
import { useRootMark } from "./rootMark";
import { useTextSize } from "./textSize";
import { usePhone } from "./usePhone";

/** how wide it is; with larger text it grows only as far as the bench keeps room beside it */
const SLIM = "min(23rem, max(364px, 46vw))",
  WIDE = "min(30rem, max(480px, 58vw))";

/** the handle of a sheet: a pull up or down acts once it is let go. The same is always on a button too */
export function Grip({ up, down, className = "" }: { up?: () => void; down?: () => void; className?: string }) {
  const from = useRef<number | null>(null);
  return (
    <span
      aria-hidden
      className={`grip ${className}`}
      onPointerDown={(e) => ((from.current = e.clientY), e.currentTarget.setPointerCapture(e.pointerId))}
      onPointerUp={(e) => {
        const d = from.current === null ? 0 : e.clientY - from.current;
        from.current = null;
        if (d < -24) up?.();
        else if (d > 24) down?.();
        else (up ?? down)?.();
      }}
      onPointerCancel={() => (from.current = null)}
    >
      <i className="handle" />
    </span>
  );
}

/**
 * On a phone what stands over the bench is placed above the sheet, however high that is.
 * The height belongs to the root, and every change of it costs a look at the whole page: so it stays while
 * a sheet covers everything (nothing is seen above it then), and goes with the last sheet.
 */
let sheets = 0;
export function useSheetHeight(ref: React.RefObject<HTMLElement | null>, on: boolean, covers = false) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!(on || covers) || !el) return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => {
      const h = `${el.offsetHeight}px`;
      if (root.getPropertyValue("--strip-h") !== h) root.setProperty("--strip-h", h);
    });
    if (on) ro.observe(el);
    sheets++;
    return () => {
      ro.disconnect();
      sheets--;
      // the next sheet may come in the same moment; a phone turned on its side has its strip beside the bench, not under it
      queueMicrotask(() => sheets || root.removeProperty("--strip-h"));
    };
  }, [on, covers, ref]);
}

export interface PanelProps {
  children: ReactNode;
  onClose: () => void;
  title: string;
  /** one line under the title */
  sub?: ReactNode;
  scrollKey?: string;
  bar?: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  /** on an upright phone it leaves the bench above it in view */
  low?: boolean;
  /** while wiring it takes less of the bench's width */
  slim?: boolean;
  /** beside the bench without a sheet of its own: its cards lie on the ground, and the bench fades out under them */
  open?: boolean;
  /** what its handle does on a phone; without it a pull down closes */
  grip?: { up?: () => void; down?: () => void };
}
/**
 * The sheet every page beside the bench stands in: at the reading side of a wide screen, from below on a phone.
 * What it takes is told to the bench and the readouts (`--side-w`, `--strip-h`).
 */
export function Panel({ children, onClose, title, sub, scrollKey, bar, lead, actions, low, slim, open, grip }: PanelProps) {
  const body = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLElement>(null);
  const { t } = useT();
  const { phone, landscape } = usePhone();
  const large = useTextSize((s) => s.size > 100);
  useLayoutEffect(() => {
    if (phone) return;
    const root = document.documentElement.style;
    root.setProperty("--side-w", slim ? `calc(${SLIM} + 1.25rem)` : `min(calc(${WIDE} + 1.25rem), 100vw)`);
    return () => void root.removeProperty("--side-w");
  }, [phone, slim]);
  // which side is taken, for the tools and the readouts
  useRootMark("beside", phone ? (landscape ? "end" : low ? null : "over") : "start", phone && !landscape);
  useSheetHeight(box, phone && !!low, phone && !landscape && !low);
  // a new page of the panel (another experiment or circuit) opens at its top
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [scrollKey]);
  const upright = phone && !landscape;
  return (
    <>
      {/* over a sheet of the whole height the bar has a ground of its own, not a strip of the bench */}
      {upright && !low && <i aria-hidden className="bar-ground" />}
      <aside
        ref={box}
        data-low={low || undefined}
        data-tall={(upright && !low) || undefined}
        data-sheet-on={upright || (phone && low) || undefined}
        data-side={phone && landscape ? "end" : ""}
        className={`pointer-events-auto absolute z-20 flex flex-col ${upright ? `sheet dip sheet-up inset-x-0 bottom-0 ${low ? "h-1/2" : "top-[calc(var(--top-h)+0.35rem)]"}` : phone ? "glass sheet sheet-in end-2 bottom-2 top-[calc(var(--top-h)+0.2rem)] rounded-[1.6rem]" : `sheet-side bottom-3 start-5 top-[calc(var(--top-h)+0.25rem)] ${open ? "side-open" : "glass sheet rounded-[2.2rem]"}`}`}
        style={upright ? undefined : { width: slim && !phone ? SLIM : phone ? `min(${WIDE}, 56vw)` : `min(${WIDE}, calc(100vw - 1.5rem))` }}
      >
        {upright && <Grip up={grip?.up} down={grip ? grip.down : onClose} />}
        <header className={`flex items-start justify-between gap-1.5 pe-3 ps-5 ${upright ? "pb-1 pt-5" : phone ? "py-1" : open ? "pb-1 pt-0.5" : "pb-2 pt-4"}`}>
          {/* with larger text a phone has no room for the way back and the title side by side */}
          <div className={`flex min-w-0 flex-1 ${lead || (phone && large) ? "flex-col items-start gap-0.5" : "min-h-11 items-center gap-2"}`}>
            {lead}
            <div className="min-w-0 max-w-full">
              <Duo as="h2" className={`line-clamp-2 min-w-0 ${phone ? "text-[1.25rem]" : open ? "text-[1.9rem]" : "text-[1.45rem]"}`}>
                {title}
              </Duo>
              {sub && <p className="mt-0.5 text-[.78125rem] text-[var(--color-mute)]">{sub}</p>}
            </div>
          </div>
          {actions}
          <button className="btn btn-ghost icon-btn" onClick={onClose} aria-label={t("close")}>
            <Icon name="close" size={20} />
          </button>
        </header>
        {bar}
        <div ref={body} className="panel-body scroll-thin flex-1 overflow-y-auto px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-1">
          {children}
        </div>
      </aside>
    </>
  );
}
