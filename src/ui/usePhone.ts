"use client";
import { useEffect, useState } from "react";
import { useTextSize } from "./textSize";

/** a phone in either orientation: its short side is small */
export function isPhoneScreen() {
  if (typeof window === "undefined") return false;
  return Math.min(window.innerWidth, window.innerHeight) < 520;
}

/** a wide screen worked with a mouse: small targets may stand close together */
export function useRoomy() {
  const [s, setS] = useState(true);
  useEffect(() => {
    const q = matchMedia("(min-width: 1024px) and (pointer: fine)");
    const f = () => setS(q.matches);
    f();
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  return s;
}

/**
 * The row of a phone's bar is measured in keys of 44 px: the way back, six tools and the menu. Where they do not all fit
 * (a very narrow phone, or a small one on its side with the drawing over half of it) undo stands in the menu.
 */
export const roomForSix = (drawing: boolean) => (window.innerWidth > window.innerHeight ? !drawing || window.innerWidth >= 690 : window.innerWidth >= 360);

/** `narrow`: a phone or an upright tablet, where the words of the two bars stand under their icons; with larger text a laptop too */
const screenNow = () => ({ phone: isPhoneScreen(), landscape: typeof window !== "undefined" && window.innerWidth > window.innerHeight, narrow: typeof window !== "undefined" && window.innerWidth < 1024 * (useTextSize.getState().size / 100) });
export function usePhone() {
  const [s, setS] = useState(screenNow);
  const text = useTextSize((x) => x.size);
  useEffect(() => {
    const f = () => setS(screenNow());
    f();
    window.addEventListener("resize", f);
    window.addEventListener("orientationchange", f);
    return () => {
      window.removeEventListener("resize", f);
      window.removeEventListener("orientationchange", f);
    };
  }, [text]);
  return s;
}
