"use client";
import { create } from "zustand";
import { THEME_KEY } from "./themeScript";

/** the look of the interface; kept apart from the bench, so that changing it touches no work */
export type ThemeChoice = "auto" | "light" | "dark";
/** the browser's own bars take the colour of the table */
const BAR = { light: "#efeeec", dark: "#1b1a1c" };

const wanted = (c: ThemeChoice): "light" | "dark" => (c !== "auto" ? c : typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

function read(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

export const useTheme = create<{ choice: ThemeChoice; now: "light" | "dark"; choose(c: ThemeChoice): void }>((set) => ({
  choice: "auto",
  now: "light",
  choose: (choice) => {
    try {
      if (choice === "auto") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, choice);
    } catch {
      /* no storage: the choice lasts until the page is closed */
    }
    set({ choice, now: show(choice) });
  },
}));

function show(c: ThemeChoice) {
  const now = wanted(c);
  document.documentElement.dataset.theme = now;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[now]);
  return now;
}

/** after the first render: take over from the script in the page's head and follow the device */
export function followTheme() {
  const sync = () => useTheme.setState({ choice: read(), now: show(read()) });
  sync();
  const q = matchMedia("(prefers-color-scheme: dark)");
  // another tab may change the choice
  const other = (e: StorageEvent) => e.key === THEME_KEY && sync();
  q.addEventListener("change", sync);
  window.addEventListener("storage", other);
  return () => {
    q.removeEventListener("change", sync);
    window.removeEventListener("storage", other);
  };
}
