"use client";
import { create } from "zustand";

/**
 * Whether the lab can be opened without a connection. `getting`: its files are being stored; `ready`: a
 * complete copy is on this device; `failed`: storing did not work (tried again at the next visit);
 * `none`: the browser cannot do it, or this is a development build.
 */
export type OfflineState = "none" | "getting" | "ready" | "failed";

interface Install extends Event {
  prompt(): Promise<{ outcome: string }>;
}

export const useOffline = create<{ state: OfflineState; online: boolean; installed: boolean; install: Install | null }>(() => ({ state: "none", online: true, installed: false, install: null }));

export function startOffline() {
  const set = useOffline.setState;
  const net = () => set({ online: navigator.onLine });
  net();
  set({ installed: matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true });
  window.addEventListener("online", net);
  window.addEventListener("offline", net);
  const offer = (e: Event) => (e.preventDefault(), set({ install: e as Install }));
  const done = () => set({ install: null, installed: true });
  window.addEventListener("beforeinstallprompt", offer);
  window.addEventListener("appinstalled", done);
  if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
    const sw = navigator.serviceWorker;
    set({ state: sw.controller ? "ready" : "getting" });
    // the bench comes first: the copy is made once the page has loaded
    const go = () =>
      sw.register("/sw.js", { updateViaCache: "none" }).then(
        (r) => {
          const w = r.installing;
          if (r.active) set({ state: "ready" });
          else w?.addEventListener("statechange", () => (w.state === "activated" ? set({ state: "ready" }) : w.state === "redundant" && !r.active && set({ state: "failed" })));
        },
        () => !sw.controller && set({ state: "failed" }),
      );
    if (document.readyState === "complete") setTimeout(go, 2500);
    else window.addEventListener("load", () => setTimeout(go, 2500), { once: true });
  }
  return () => {
    window.removeEventListener("online", net);
    window.removeEventListener("offline", net);
    window.removeEventListener("beforeinstallprompt", offer);
    window.removeEventListener("appinstalled", done);
  };
}

/** asks the browser not to clear this site's storage when space is short; it may refuse */
export function keepStorage() {
  void navigator.storage?.persist?.().catch(() => {});
}
