/**
 * What the glass cards (src/app/glass.css) cannot do in a style sheet alone: the light that follows a finger or a
 * pointer; where the browser can, the edge that bends what lies behind it; and doing without where it is too slow.
 */
const SLABS = ".exp-card,.column,.fan-card,.hunt-card,.go-on,.sky-card,.card,.land-card,.ready-card,.circuit";

function followLight() {
  let on: HTMLElement | null = null,
    due = 0,
    x = 0,
    y = 0;
  const off = () => {
    cancelAnimationFrame(due);
    due = 0;
    on?.removeAttribute("data-shine");
    on = null;
  };
  /** once a frame at most, and only while something is lit */
  const put = () => {
    due = 0;
    if (!on) return;
    const r = on.getBoundingClientRect();
    on.style.setProperty("--mx", `${Math.round(((x - r.left) / r.width) * 100)}%`);
    on.style.setProperty("--my", `${Math.round(((y - r.top) / r.height) * 100)}%`);
    on.setAttribute("data-shine", "");
  };
  const at = (e: PointerEvent) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>(SLABS) : null;
    if (el !== on) off();
    if (!el) return;
    (on = el), (x = e.clientX), (y = e.clientY);
    due ||= requestAnimationFrame(put);
  };
  const move = (e: PointerEvent) => e.pointerType === "mouse" && at(e);
  const up = (e: PointerEvent) => e.pointerType !== "mouse" && off();
  const o = { passive: true } as const;
  document.addEventListener("pointerdown", at, o);
  document.addEventListener("pointermove", move, o);
  document.addEventListener("pointerup", up, o);
  document.addEventListener("pointercancel", up, o);
  document.documentElement.addEventListener("pointerleave", off, o);
  return () => {
    off();
    document.removeEventListener("pointerdown", at);
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", up);
    document.removeEventListener("pointercancel", up);
    document.documentElement.removeEventListener("pointerleave", off);
  };
}

/** how far the edge reaches in, and how far it bends, as parts of the card */
const EDGE = 0.13,
  BEND = 0.2;

/** a picture of the slope of the edge: red bends sideways, green up and down, the middle does nothing */
function slope() {
  const n = 8,
    hex = (v: number) => Math.round(v * 255).toString(16).padStart(2, "0"),
    ramp = (c: (v: string) => string) =>
      Array.from({ length: 2 * n + 2 }, (_, k) => {
        const from = k <= n ? k / n : (2 * n + 1 - k) / n;
        const s = 0.5 * (1 - from) ** 2.2;
        return `<stop offset="${(k <= n ? from * EDGE : 1 - from * EDGE).toFixed(4)}" stop-color="${c(hex(0.502 + (k <= n ? s : -s)))}"/>`;
      }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><linearGradient id="x">${ramp((v) => `#${v}0000`)}</linearGradient><linearGradient id="y" x2="0" y2="1">${ramp((v) => `#00${v}00`)}</linearGradient><path fill="url(#x)" d="M0 0h256v256H0z"/><path fill="url(#y)" d="M0 0h256v256H0z" style="mix-blend-mode:screen"/></svg>`;
}

/**
 * Only Chromium draws an SVG filter on what lies behind an element. Safari takes the declaration and draws nothing
 * (bugs.webkit.org 245510), so the browser is asked for by name; and a phone keeps its strength for the bench.
 */
function bend() {
  const brands = (navigator as { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
  if (!brands?.some((b) => b.brand === "Chromium") || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)").matches) return;
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  box.innerHTML = `<svg width="0" height="0"><filter id="slab" x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB"><feImage x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="slope" href="data:image/svg+xml,${encodeURIComponent(slope())}"/><feDisplacementMap in="SourceGraphic" in2="slope" scale="${BEND}" xChannelSelector="R" yChannelSelector="G"/></filter></svg>`;
  document.body.append(box);
  document.documentElement.dataset.lens = "";
  return () => (box.remove(), delete document.documentElement.dataset.lens);
}

/** a picture later than this, ms: slower than 25 a second */
const SLOW = 40,
  LOOK = 24;
const PLAIN_KEY = "mosul-elab-plain";

/**
 * A device without a graphics card draws glass by its processor, and a page then sticks to the finger. So a page that
 * opens or is scrolled is watched for a moment: if half of its pictures come late, twice, the cards of this visit are
 * plain, with nothing blurred or bent.
 */
function watchPace() {
  const root = document.documentElement;
  const plain = () => (root.dataset.plain = "");
  try {
    if (sessionStorage.getItem(PLAIN_KEY)) return void plain();
  } catch {}
  let on = 0,
    bad = 0;
  const look = (e: Event) => {
    if (on || !(e.type === "hashchange" || (e.target instanceof Element && e.target.matches(".page, .intro")))) return;
    const gaps: number[] = [];
    let last = 0;
    const next = (t: number) => {
      if (last) gaps.push(t - last);
      last = t;
      if (gaps.length < LOOK) return void (on = requestAnimationFrame(next));
      on = 0;
      // a page out of sight is not drawn at all: that is no measure
      if (document.hidden || !document.querySelector(".page, .intro")) return;
      bad = gaps.sort((a, b) => a - b)[LOOK >> 1] > SLOW ? bad + 1 : 0;
      if (bad < 2) return;
      stop();
      plain();
      try {
        sessionStorage.setItem(PLAIN_KEY, "1");
      } catch {}
    };
    on = requestAnimationFrame(next);
  };
  const stop = () => {
    cancelAnimationFrame(on);
    document.removeEventListener("scroll", look, true);
    window.removeEventListener("hashchange", look);
  };
  document.addEventListener("scroll", look, { capture: true, passive: true });
  window.addEventListener("hashchange", look);
  return stop;
}

export function startGlass() {
  const ends = [followLight(), bend(), watchPace()];
  return () => ends.forEach((f) => f?.());
}
