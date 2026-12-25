"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { useRootMark } from "./rootMark";

/** a page that takes the whole screen under the bar; the bench rests behind it */
export function Page({ id, label, children, className = "", scrollKey }: { id: string; label: string; children: ReactNode; className?: string; scrollKey?: string }) {
  const box = useRef<HTMLElement>(null);
  useRootMark("full", /sky-page/.test(className) ? "sky" : "page");
  useEffect(() => {
    box.current?.scrollTo({ top: 0 });
  }, [scrollKey]);
  return (
    <aside ref={box} data-page-full={id} aria-label={label} className={`page ground scroll-thin ${className}`}>
      {children}
    </aside>
  );
}
