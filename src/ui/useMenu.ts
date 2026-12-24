"use client";
import { useEffect, useRef, useState } from "react";

/**
 * A small menu that hangs on its button: a press anywhere else closes it, and so does Esc, which then lets go of
 * nothing on the bench. `box` goes around the button and the menu.
 */
export function useMenu<T extends string>() {
  const [open, setOpen] = useState<T | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(null);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      box.current?.querySelector<HTMLElement>(`[data-menu="${open}"]`)?.focus();
      setOpen(null);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    return () => (document.removeEventListener("pointerdown", away, true), document.removeEventListener("keydown", key, true));
  }, [open]);
  /** what the button of the menu `id` needs */
  const button = (id: T) => ({ "data-menu": id, "data-on": open === id, "aria-expanded": open === id, onClick: () => setOpen(open === id ? null : id) });
  return { open, setOpen, box, button };
}
