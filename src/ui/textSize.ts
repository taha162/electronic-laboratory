"use client";
/**
 * The size of the text in panels and bars. The lab is built in rem, so one size on the root enlarges text, buttons and
 * spaces together; the bench has its own zoom. It belongs to the device, not to the work.
 */
import { create } from "zustand";
import { TEXT_KEY } from "./themeScript";

export const SIZES = [100, 115, 130, 150] as const;
export type TextSize = (typeof SIZES)[number];

const read = (): TextSize => {
  try {
    return SIZES.find((x) => String(x) === localStorage.getItem(TEXT_KEY)) ?? 100;
  } catch {
    return 100;
  }
};
/** the root's own size is made of it and of the kind of screen (globals.css) */
const show = (size: TextSize) => (size === 100 ? document.documentElement.style.removeProperty("--text") : document.documentElement.style.setProperty("--text", String(size / 100)));

export const useTextSize = create<{ size: TextSize; choose(s: TextSize): void }>((set) => ({
  size: 100,
  choose: (size) => {
    try {
      if (size === 100) localStorage.removeItem(TEXT_KEY);
      else localStorage.setItem(TEXT_KEY, String(size));
    } catch {
      /* no storage: the choice lasts until the page is closed */
    }
    show(size);
    set({ size });
  },
}));
/** how much larger than usual the text of the panels is; what is measured in px follows it */
export const useTextScale = () => useTextSize((s) => s.size / 100);

/** after the first render: take over from the script in the page's head; another tab may change the choice */
export function followTextSize() {
  const sync = () => (show(read()), useTextSize.setState({ size: read() }));
  sync();
  const other = (e: StorageEvent) => e.key === TEXT_KEY && sync();
  window.addEventListener("storage", other);
  return () => window.removeEventListener("storage", other);
}
