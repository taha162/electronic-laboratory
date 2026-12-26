"use client";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { useBench } from "@/store/bench";
import { boardJoins } from "@/lab/experimentActions";
import { sfx } from "@/audio/audio";
import { useUi } from "@/ui/uiState";
import { useLive } from "@/lab/live";
import { useT } from "@/ui/i18n";
import { benchPick } from "./Live2D";
import type { LeadId } from "@/lab/types";
import type { P, Rect } from "./geometry";

/** live pointer position on the bench (world mm) for the cord / lead being carried */
export const usePointer = create<{ p: P | null; set(p: P | null): void }>((set) => ({ p: null, set: (p) => set({ p }) }));

/** px per mm that the bench stands at, or is going to: the guide's marks keep their size on the screen by it */
export const useScale = create<{ s: number }>(() => ({ s: 1 }));
/** the socket a dragged cord end / lead would drop into (it snaps there) */
export const useSnap = create<{ id: string | null; set(id: string | null): void }>((set) => ({ id: null, set: (id) => set({ id }) }));

/** set while two fingers are on the bench, so a knob one of them landed on lets go */
export const gesture = { pinching: false };

export interface ViewApi {
  frame(r: Rect, animate?: boolean): void;
  /** the whole trainer clear of the guide's card, leaning towards r */
  approach(r: Rect): void;
  toWorld(clientX: number, clientY: number): P;
  /** current scale (screen px per mm) */
  scale(): number;
  /** the view as it is, and back to it */
  get(): V;
  goto(v: V): void;
  /** the whole bench is in view */
  whole(): boolean;
  /** what stands beside the bench opened, closed or changed its size */
  surround(): void;
  /** bring elements of the bench into view; `zoom`: close enough that the one needed now is easy to hit */
  follow(at: string[], focus: number, zoom: boolean): void;
  /** where a point of the bench is on the screen */
  toScreen(p: P): P;
  /** move the bench only if this point is under a bar or off the screen */
  reveal(p: P): void;
  zoom(f: number, p?: P): void;
  /** the part of the bench that is seen from close by, at every move; null: more or less all of it */
  watch(f: ((r: Rect | null) => void) | null): void;
  center(p: P): void;
}
const ViewCtx = createContext<ViewApi | null>(null);
export const useView = () => useContext(ViewCtx)!;

/** a marked place is framed clear of the card at its side, and stays so until another view is chosen: else the next tap would settle it back under the card */
let besideCard = false;
/** where the bench is not covered: bars, readouts, and whatever stands open beside it */
function insets(card = true) {
  const i = bars();
  if (typeof window === "undefined") return i;
  const w = window.innerWidth,
    h = window.innerHeight,
    phone = Math.min(w, h) < 520;
  // the card of the guide or the tour over a phone's bench
  const g = card && (besideCard || phone) && document.querySelector("[data-coach]")?.getBoundingClientRect();
  if (g && g.height && w >= 520) {
    if ((g.left + g.right) / 2 < w / 2) i.left = Math.max(i.left, g.right + 8);
    else i.right = Math.max(i.right, w - g.left + 8);
  } else if (g && g.height) {
    if (g.top > h / 3) i.bottom = Math.max(i.bottom, h - g.top + 6);
    else i.top = Math.max(i.top, g.bottom + 6);
  }
  // the experiment while wiring on a phone: a strip under the bench, or beside it when the phone lies
  // both slide in: where they will stand is read from the layout, not from the screen
  const sheet = document.querySelector<HTMLElement>("[data-strip]");
  const strip = sheet && { left: sheet.offsetLeft, right: sheet.offsetLeft + sheet.offsetWidth, top: sheet.offsetTop };
  if (strip && w > h) {
    if ((strip.left + strip.right) / 2 < w / 2) i.left = Math.max(i.left, strip.right + 6);
    else i.right = Math.max(i.right, w - strip.left + 6);
  } else if (strip) i.bottom = Math.max(i.bottom, h - strip.top + 6);
  // a page that leaves the board above it in view on an upright phone
  const low = document.querySelector<HTMLElement>("aside[data-low]");
  if (low) i.bottom = Math.max(i.bottom, h - low.offsetTop + 6);
  if (!useUi.getState().schematic) return i;
  // the schematic is docked over one side (or the lower part) of the bench
  // (it eases in as well, so its place too is read from the layout)
  const dock = document.querySelector<HTMLElement>("[data-analysis-dock]");
  if (!dock || !dock.offsetWidth) return i;
  const d = { left: dock.offsetLeft, right: dock.offsetLeft + dock.offsetWidth, top: dock.offsetTop, width: dock.offsetWidth };
  if (besideCard && g) return i; // the card stands beyond the schematic
  if (d.width > w * 0.8) return { ...i, bottom: Math.max(i.bottom, h - d.top + 6) };
  return (d.left + d.right) / 2 < w / 2 ? { ...i, left: Math.max(i.left, d.right + 8) } : { ...i, right: Math.max(i.right, w - d.left + 8) };
}
function bars() {
  if (typeof window === "undefined") return { top: 70, bottom: 84, left: 12, right: 12 };
  const w = window.innerWidth,
    h = window.innerHeight;
  const phone = Math.min(w, h) < 520;
  const root = document.documentElement;
  // the bars grow with the size of the text
  const k = parseFloat(getComputedStyle(root).fontSize) / 16 || 1;
  const px = (k: string) => parseFloat(root.style.getPropertyValue(k)) || 0;
  // on a phone and an upright tablet the tools stand under the bar at the top
  const top = px("--top-h") + px("--bar-h") + 8;
  const dock = document.querySelector("[data-dock]")?.getBoundingClientRect();
  // the places or the strip at a phone's foot
  const foot = document.querySelector<HTMLElement>("[data-dock-room]")?.offsetHeight;
  if (phone) return { top, bottom: (foot ?? 8 * k) + 6, left: 6, right: 6 };
  // the tools of a wide screen: a column at the end side (the left one in Arabic)
  const column = !!dock && dock.height > dock.width;
  const end = column ? dock.width + 32 : 14,
    bottom = 16;
  // an open page stands at the other side. It is still easing in when it is measured, so its place is read from the layout, not from the screen
  const side = document.querySelector<HTMLElement>("aside[data-side]");
  const start = side ? (root.dir === "rtl" ? w - side.offsetLeft : side.offsetLeft + side.offsetWidth) + 12 : 14;
  return root.dir === "rtl" ? { top, bottom, left: end, right: start } : { top, bottom, left: start, right: end };
}

interface V {
  s: number;
  x: number;
  y: number;
}
interface Ptr {
  x: number;
  y: number;
  /** went down on a knob: one finger there turns the knob, it doesn't move the bench */
  owned: boolean;
}
type Mode = "idle" | "pan" | "pinch" | "tapzoom" | "owned" | "drag";
type Grab = { kind: "wire" | "lead"; id: string; from: string | null };
interface PtrEvent {
  pointerId: number;
  clientX: number;
  clientY: number;
  isPrimary: boolean;
  pointerType: string;
  button: number;
  target: EventTarget | null;
}

/** how much closer than the whole bench a wide screen comes to the place that is meant */
const CLOSER = 1.3;
/** and how far it goes towards it, of the way that would bring it to the middle */
const LEAN = 0.22;
/** the height (px) of the line that names the picked socket, over the lower edge of the bench */
const HINT = 54;
/** how far (px) from the place that is meant a fingertip may come down, and how much nearer another socket must be to take the tap */
const REACH = 24;
const CLEARLY = 13;
type Meant = { kind: "jack" | "lead" | "knob" | "dial"; id: string };
/** sockets nearly as close to a finger as the nearest one (px): the tap may have meant any of them */
const DOUBT = 7.5;
const SLOP = 7;
const DOUBLE_MS = 320;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** past a limit the bench follows the finger less and less (and springs back on release) */
const rubber = (v: number, lo: number, hi: number) => {
  const k = (d: number) => d / (1 + d / 160);
  return v < lo ? lo - k(lo - v) : v > hi ? hi + k(v - hi) : v;
};
const onHit = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("[data-hit]");

/**
 * Pan / zoom state of the bench. Imperative on purpose: a gesture only writes one CSS
 * transform per frame and never re-renders React.
 */
class ViewCtl {
  box: HTMLDivElement | null = null;
  inner: HTMLDivElement | null = null;
  world = { W: 1, H: 1 };
  home: Rect = { x: 0, y: 0, w: 1, h: 1 };
  /** what is on screen, and the same before the rubber band (gestures work on that) */
  v: V = { s: 1, x: 0, y: 0 };
  raw: V = { s: 1, x: 0, y: 0 };
  raf = 0;
  sharpS = 0;
  sharpT: ReturnType<typeof setTimeout> | undefined;
  wheelT: ReturnType<typeof setTimeout> | undefined;
  lastSize = { w: 0, h: 0 };
  ptrs = new Map<number, Ptr>();
  mode: Mode = "idle";
  base = { x: 0, y: 0, d: 1, v: { s: 1, x: 0, y: 0 } as V };
  moved = false;
  swallow = false;
  lastTap = { t: 0, x: 0, y: 0 };
  track: { t: number; x: number; y: number }[] = [];
  /** a socket / lead the finger went down on: dragging from it lays a cord */
  grab: Grab | null = null;
  jacks: { id: string; p: P }[] | null = null;
  edge = { vx: 0, vy: 0, cx: 0, cy: 0 };
  edgeRaf = 0;

  toWorld(cx: number, cy: number, { s, x, y } = this.v): P {
    const { left, top } = this.origin();
    return [(cx - left - x) / s, (cy - top - y) / s];
  }
  /** every socket on the bench, in bench mm (read from the drawing itself) */
  loadJacks() {
    const out: { id: string; p: P }[] = [];
    this.box?.querySelectorAll("[data-jack]").forEach((el) => {
      const r = el.getBoundingClientRect();
      out.push({ id: el.getAttribute("data-jack")!, p: this.toWorld(r.left + r.width / 2, r.top + r.height / 2) });
    });
    this.jacks = out;
    return out;
  }
  nearest(p: P, R: number, except?: string | null): string | null {
    let best: string | null = null,
      bd = R;
    for (const j of this.jacks ?? this.loadJacks()) {
      if (j.id === except) continue;
      const d = Math.hypot(j.p[0] - p[0], j.p[1] - p[1]);
      if (d < bd) {
        bd = d;
        best = j.id;
      }
    }
    return best;
  }
  /** how close (mm) a tap or a dropped cord must come to a socket to land in it */
  snapR(onCord = false) {
    return onCord ? clamp(8 / this.v.s, 2.2, 4) : clamp(20 / this.v.s, 3.5, 11);
  }

  /** the box's place on screen, read once per resize / gesture instead of on every move */
  geo: { w: number; h: number; left: number; top: number } | null = null;
  measure() {
    const b = this.box?.getBoundingClientRect();
    this.geo = b && b.width ? { w: b.width, h: b.height, left: b.left, top: b.top } : null;
    return this.geo;
  }
  size() {
    const g = this.geo ?? this.measure();
    return { w: g?.w || 1000, h: g?.h || 700 };
  }
  origin() {
    const g = this.geo ?? this.measure();
    return { left: g?.left ?? 0, top: g?.top ?? 0 };
  }
  /** the part of the screen not covered by the bars */
  area(card = true) {
    const { w, h } = this.size();
    const i = insets(card);
    return { x: i.left, y: i.top, w: Math.max(60, w - i.left - i.right), h: Math.max(60, h - i.top - i.bottom) };
  }
  limits() {
    const { w, h } = this.size();
    const fit = Math.min(w / this.world.W, h / this.world.H);
    const a = this.area();
    return { min: Math.min(fit * 0.5, a.w / this.world.W, a.h / this.world.H), max: Math.max(12, fit * 18) };
  }
  /**
   * Where the bench may sit at scale s. A bench smaller than the clear area stays wholly in
   * it; a bigger one may show its edge, at most half the screen in when zoomed well in, so
   * every part of it can be brought to the middle. Continuous in s, so a pinch never jumps.
   */
  bounds(s: number) {
    const a = this.area();
    const axis = (len: number, a0: number, al: number): [number, number] => {
      if (len <= al) return [a0, a0 + al - len];
      const inn = Math.min(al / 2, (len - al) / 2);
      return [a0 + al - len - inn, a0 + inn];
    };
    const [x0, x1] = axis(this.world.W * s, a.x, a.w),
      [y0, y1] = axis(this.world.H * s, a.y, a.h);
    return { x0, x1, y0, y1 };
  }
  rubbered(V: V): V {
    const b = this.bounds(V.s);
    return { s: V.s, x: rubber(V.x, b.x0, b.x1), y: rubber(V.y, b.y0, b.y1) };
  }
  inside(V: V): V {
    const b = this.bounds(V.s);
    return { s: V.s, x: clamp(V.x, b.x0, b.x1), y: clamp(V.y, b.y0, b.y1) };
  }

  set(V: V, raw: V = V) {
    this.v = V;
    this.raw = raw;
    this.apply();
  }
  /** told of every move of the bench: the small map draws its frame by it */
  seen: ((r: Rect | null) => void) | null = null;
  apply() {
    const el = this.inner;
    if (!el) return;
    const { s, x, y } = this.v;
    // seen from close by, the edges of the screen step back
    const a = this.room;
    const near = !!a && s * Math.min(this.home.w, this.world.W) > a.w * 1.3 && s * Math.min(this.home.h, this.world.H) > a.h * 1.3;
    this.box?.toggleAttribute("data-near", near);
    if (this.seen) {
      this.seen(near ? { x: (a.x - x) / s, y: (a.y - y) / s, w: a.w / s, h: a.h / s } : null);
    }
    el.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    // the layer stays a GPU texture, so moving it costs nothing; once a zoom has settled it
    // is drawn again at the new scale so the print is sharp
    clearTimeout(this.sharpT);
    if (Math.abs(s - this.sharpS) > this.sharpS * 0.01) this.sharpT = setTimeout(() => this.sharpen(), 160);
  }
  sharpen() {
    const el = this.inner;
    if (!el || this.ptrs.size > 1) return;
    this.sharpS = this.v.s;
    if (!this.raf) useScale.setState({ s: this.v.s });
    el.style.willChange = "auto";
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (this.inner) this.inner.style.willChange = "transform";
      }),
    );
  }

  target(r: Rect): V {
    const a = this.area();
    const { min, max } = this.limits();
    const s = clamp(Math.min(a.w / r.w, a.h / r.h), min, max);
    // centred on r, nudged in only as far as needed to keep the bench's edge within bounds
    return this.inside({ s, x: a.x + (a.w - r.w * s) / 2 - r.x * s, y: a.y + (a.h - r.h * s) / 2 - r.y * s });
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  /** where the view is going, or is */
  aim: V | null = null;
  goal() {
    return (this.raf && this.aim) || this.v;
  }
  /** the clear part of the screen the present view was made for */
  room: Rect | null = null;
  /** the trainer alone, shown instead of the whole bench above a half sheet */
  core: Rect | null = null;
  instead: V | null = null;
  whole(a: Rect = this.room ?? this.area(false)) {
    const { s, x, y } = this.goal(),
      r = this.home,
      q = this.instead;
    if (q && Math.abs(q.s / s - 1) < 0.01 && Math.abs(q.x - x) < 3 && Math.abs(q.y - y) < 3) return true;
    return x + r.x * s > a.x - 6 && y + r.y * s > a.y - 6 && x + (r.x + r.w) * s < a.x + a.w + 6 && y + (r.y + r.h) * s < a.y + a.h + 6;
  }
  /**
   * The clear part of the screen changed. A bench that was in view as a whole stays so; of a closer view
   * the middle stays in the middle, at the same scale, so that closing the page brings it back.
   */
  surround() {
    // the guide's card comes and goes over a phone's bench without moving it
    const a = this.area(false),
      o = this.room;
    this.room = a;
    if (!o || [a.x - o.x, a.y - o.y, a.w - o.w, a.h - o.h].every((d) => Math.abs(d) < 1)) return;
    if (this.led && !this.led.card && this.isLed()) return this.approach(this.led.f);
    if (this.whole(o)) {
      const half = this.core && document.querySelector("aside[data-low]");
      const to = this.target(half ? this.core! : this.home);
      this.instead = half ? to : null;
      return this.animateTo(to);
    }
    const { s, x, y } = this.goal();
    this.animateTo(this.inside({ s, x: x + a.x + a.w / 2 - o.x - o.w / 2, y: y + a.y + a.h / 2 - o.y - o.h / 2 }));
  }
  /** the view the guide has chosen, and the place it leans towards: made again when the room for it changes */
  led: { to: V; f: Rect; card: boolean } | null = null;
  isLed() {
    const { s, x, y } = this.goal(),
      q = this.led?.to;
    return !!q && Math.abs(q.s / s - 1) < 0.01 && Math.abs(q.x - x) < 3 && Math.abs(q.y - y) < 3;
  }
  /**
   * What is meant now, without diving in: the whole trainer stays in view (and the place itself where it lies
   * outside of it), a little closer than the whole bench, and leans towards the place.
   */
  approach(f: Rect, card = false) {
    const a = this.area(card);
    if (!card) this.room = a;
    const c = this.core ?? this.home,
      m = 10;
    const x0 = Math.min(c.x, f.x - m),
      y0 = Math.min(c.y, f.y - m),
      w = Math.max(c.x + c.w, f.x + f.w + m) - x0,
      h = Math.max(c.y + c.h, f.y + f.h + m) - y0;
    const { min, max } = this.limits();
    // a wide screen has room for more than a slight step
    const most = this.phone() ? max : this.target(this.home).s * CLOSER;
    const at = (tall: number): V => {
      const s = clamp(Math.min(Math.min(a.w / w, tall / h) * 0.93, most), min, max);
      // from the middle a part of the way towards the place, and never so far that an edge of the trainer leaves the screen
      const lean = (p: number, from: number, len: number, a0: number, al: number) => {
        const free = Math.max(0, al - len * s) / 2;
        return a0 + al / 2 - (from + len / 2) * s + clamp((from + len / 2 - p) * s * LEAN, -free, free);
      };
      // an upright phone has height to spare: the trainer stands under the bar, and what is free shows the instruments under it
      const y = a.h > a.w && this.phone() ? a.y + clamp((tall - h * s) / 2, 0, 10) - y0 * s : lean(f.y + f.h / 2, y0, h, a.y, tall);
      return { s, x: lean(f.x + f.w / 2, x0, w, a.x, a.w), y };
    };
    let to = at(a.h);
    // with an end in hand the line that names it stands over the lower edge: never over what is meant
    const hand = useBench.getState();
    if ((hand.pending || hand.heldLead) && to.y + (f.y + f.h) * to.s > a.y + a.h - HINT) to = at(Math.max(60, a.h - HINT));
    const { s, x, y } = this.goal();
    // a student who has zoomed in on their own stays that close, as long as all that is meant has room there
    const [w0, h0] = [a.w - 40, a.h - 20 - HINT];
    if (!this.isLed() && s > to.s * 1.12 && f.w * s <= w0 && f.h * s <= h0) {
      const [l, t] = [x + f.x * s, y + f.y * s];
      const seen = l >= a.x + 20 && l + f.w * s <= a.x + 20 + w0 && t >= a.y + 20 && t + f.h * s <= a.y + 20 + h0;
      if (!seen) this.animateTo(this.inside({ s, x: a.x + a.w / 2 - (f.x + f.w / 2) * s, y: a.y + 20 + h0 / 2 - (f.y + f.h / 2) * s }));
      return;
    }
    this.led = { to, f, card };
    this.animateTo(to, 460);
  }
  phone() {
    const { w, h } = this.size();
    return Math.min(w, h) < 520;
  }
  /** `zoom`: the student is being led; without it the bench only moves when the place is out of view */
  follow(at: string[], focus: number, zoom: boolean) {
    const rects = at.map((q): Rect | null => {
      const r = this.inner?.querySelector(q)?.getBoundingClientRect();
      if (!r?.width) return null;
      const [x, y] = this.toWorld(r.left, r.top);
      return { x, y, w: r.width / this.v.s, h: r.height / this.v.s };
    });
    const f = rects[focus] ?? rects.find(Boolean);
    if (!f) return;
    if (zoom) this.approach(f);
    else {
      const a = this.area(false),
        { s, x, y } = this.goal();
      this.room = a;
      const [px, py] = [x + (f.x + f.w / 2) * s, y + (f.y + f.h / 2) * s];
      if (px < a.x || px > a.x + a.w || py < a.y || py > a.y + a.h) this.animateTo(this.inside({ s, x: a.x + a.w / 2 - (f.x + f.w / 2) * s, y: a.y + a.h / 2 - (f.y + f.h / 2) * s }));
    }
    // the small map steps aside for what is meant
    const all = rects.filter((r): r is Rect => !!r);
    const m = this.box?.querySelector("[data-minimap]")?.getBoundingClientRect(),
      { s, x, y } = this.goal();
    this.box?.toggleAttribute("data-covered", !!m && all.some((r) => x + (r.x + r.w) * s > m.left - 24 && x + r.x * s < m.right + 24 && y + (r.y + r.h) * s > m.top - 24 && y + r.y * s < m.bottom + 24));
  }
  /**
   * The place that the guide points at, when a finger comes down on it or just beside it. The whole trainer is in
   * view meanwhile, so its sockets are smaller than a fingertip; a tap clearly on another socket stays that socket's.
   */
  meant(cx: number, cy: number, v = this.v): Meant | null {
    const { mark, inspect } = useUi.getState();
    if (!mark || inspect) return null;
    const s = useBench.getState();
    const jack = (id: string): Meant => (id.includes(":") ? { kind: "jack", id } : { kind: "lead", id });
    const hand = s.heldLead ?? s.pending;
    const name = (q: string) => /^\[data-(jack|knob|dial)="([^"]+)"\]$/.exec(q);
    const want: Meant[] = mark.pair
      ? mark.pair.filter((id) => id !== hand && (!hand || id.includes(":"))).map(jack)
      : s.placing
        ? mark.sels.slice(s.placing.pins.length, s.placing.pins.length + 1).flatMap((q) => ((m) => (m?.[1] === "jack" ? [jack(m[2])] : []))(name(q)))
        : hand
          ? []
          : mark.sels.flatMap((q) => ((m) => (m && m[1] !== "jack" ? [{ kind: m[1] as "knob" | "dial", id: m[2] }] : []))(name(q)));
    const p = this.toWorld(cx, cy, v);
    let best: Meant | null = null,
      bd = REACH;
    for (const w of want) {
      const r = this.inner?.querySelector(`[data-${w.kind}="${w.id}"]`)?.getBoundingClientRect();
      if (!r?.width) continue;
      const q = this.toWorld((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]) * v.s;
      if (d < bd) (bd = d), (best = w);
    }
    if (!best || best.kind === "knob" || best.kind === "dial") return best;
    const other = Math.min(...this.loadJacks().map((j) => (j.id === best.id ? Infinity : Math.hypot(j.p[0] - p[0], j.p[1] - p[1]) * v.s)));
    return bd - other < CLEARLY ? best : null;
  }
  animateTo(to: V, ms = 320) {
    this.stop();
    this.aim = to;
    useScale.setState({ s: to.s });
    const from = { ...this.v };
    const t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      this.set({ s: from.s + (to.s - from.s) * e, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
      this.raf = k < 1 ? requestAnimationFrame(step) : 0;
    };
    this.raf = requestAnimationFrame(step);
  }
  /** spring back into the bounds after a gesture; a view that the guide has chosen stays */
  settle() {
    if (this.isLed()) return void (this.raw = { ...this.v });
    const to = this.inside(this.v);
    if (Math.abs(to.x - this.v.x) > 0.5 || Math.abs(to.y - this.v.y) > 0.5) this.animateTo(to, 280);
    else this.raw = { ...this.v };
  }
  zoomAt(cx: number, cy: number, f: number, animate: boolean) {
    const { left, top } = this.origin();
    const px = cx - left,
      py = cy - top;
    const { min, max } = this.limits();
    const V = this.v;
    const s = clamp(V.s * f, min, max);
    const to = { s, x: px - ((px - V.x) / V.s) * s, y: py - ((py - V.y) / V.s) * s };
    if (animate) this.animateTo(this.inside(to), 260);
    else this.set(this.inside(to));
  }

  /* ---- fingers / mouse ---- */
  /** where the finger really went down, and the view it saw: the browser moves a tap's click to what it takes for the target */
  touch: { x: number; y: number; v: V } | null = null;
  /** the glide that a finger has stopped */
  cut: V | null = null;
  down(e: PtrEvent) {
    this.touch = e.pointerType === "touch" ? { x: e.clientX, y: e.clientY, v: { ...this.v } } : null;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    this.cut = this.isLed() && this.raf ? this.led!.to : null;
    this.stop();
    // a new touch sequence: forget any finger whose lift we never heard of
    if (e.isPrimary) {
      this.ptrs.clear();
      gesture.pinching = false;
    }
    if (e.isPrimary) this.measure();
    const owned = !!(e.target as Element | null)?.closest?.("[data-knob]");
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, owned });
    if (this.ptrs.size === 1) {
      this.moved = false;
      this.track = [];
      const L = this.lastTap;
      const again = performance.now() - L.t < DOUBLE_MS && Math.hypot(e.clientX - L.x, e.clientY - L.y) < 40;
      this.mode = owned ? "owned" : again && !onHit(e.target) ? "tapzoom" : "pan";
      this.base = { x: e.clientX, y: e.clientY, d: 1, v: { ...this.raw } };
      this.jacks = null;
      this.grab = null;
      if (this.mode === "pan") {
        const t = e.target as Element | null;
        const s = useBench.getState();
        const lead = t?.closest?.("[data-lead]")?.getAttribute("data-lead");
        // while inspecting, nothing is unplugged or wired by accident
        if (!s.placing && !s.heldLead && (!useUi.getState().inspect || s.pending)) {
          const m = this.touch && !s.pending ? this.meant(e.clientX, e.clientY) : null;
          if (m?.kind === "jack") this.grab = { kind: "wire", id: m.id, from: null };
          else if (m?.kind === "lead") this.grab = { kind: "lead", id: m.id, from: s.leads[m.id as LeadId] ?? null };
          else if (lead) this.grab = { kind: "lead", id: lead, from: s.leads[lead as keyof typeof s.leads] ?? null };
          else {
            let jack = t?.closest?.("[data-jack]")?.getAttribute("data-jack") ?? null;
            if (!jack && t?.closest?.("[data-wire]") && !t.closest("[data-del]")) jack = this.nearest(this.toWorld(e.clientX, e.clientY), this.snapR(true));
            if (jack) this.grab = { kind: "wire", id: jack, from: null };
          }
        }
        if (this.grab) this.mode = "drag";
      }
    } else if (this.ptrs.size === 2) this.startPinch();
  }
  startPinch() {
    if (this.mode === "drag") this.endDrag(false);
    const [a, b] = [...this.ptrs.values()];
    for (const [id, p] of this.ptrs) {
      p.owned = false;
      // the bench takes both fingers: their lift must reach it even if what they first
      // touched is redrawn meanwhile (a meter's display), or a ghost finger stays behind
      try {
        this.box?.setPointerCapture(id);
      } catch {
        /* the pointer may already be gone */
      }
    }
    gesture.pinching = true;
    this.mode = "pinch";
    this.moved = true;
    this.lastTap.t = 0;
    this.base = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, v: { ...this.raw } };
  }
  /** scale about a fixed screen point (base.x, base.y) and put that bench point at (sx, sy) */
  zoomGesture(s: number, sx: number, sy: number) {
    const B = this.base;
    const { left, top } = this.origin();
    const wx = (B.x - left - B.v.x) / B.v.s,
      wy = (B.y - top - B.v.y) / B.v.s;
    const raw = { s, x: sx - left - wx * s, y: sy - top - wy * s };
    this.set(this.rubbered(raw), raw);
  }
  move(e: PtrEvent) {
    const P = this.ptrs.get(e.pointerId);
    if (!P) return;
    P.x = e.clientX;
    P.y = e.clientY;
    const B = this.base;
    const { min, max } = this.limits();
    if (this.mode === "pinch") {
      const [a, b] = [...this.ptrs.values()];
      if (!b) return;
      this.zoomGesture(clamp((B.v.s * Math.hypot(a.x - b.x, a.y - b.y)) / B.d, min, max), (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    if (this.ptrs.size !== 1 || this.mode === "idle") return;
    const dx = e.clientX - B.x,
      dy = e.clientY - B.y;
    if (!this.moved) {
      if (Math.hypot(dx, dy) <= SLOP) return;
      this.moved = true;
      if (this.mode === "drag") this.startDrag();
      if (this.mode !== "owned")
        try {
          this.box?.setPointerCapture(e.pointerId);
        } catch {
          /* the pointer may already be gone */
        }
    }
    if (this.mode === "owned") return; // a knob is being turned
    if (this.mode === "drag") return this.dragTo(e.clientX, e.clientY);
    if (this.mode === "tapzoom") {
      // double-tap and drag: down zooms in, up zooms out (one-handed zoom)
      this.zoomGesture(clamp(B.v.s * Math.exp(dy * 0.009), min, max), B.x, B.y);
      return;
    }
    const raw = { s: B.v.s, x: B.v.x + dx, y: B.v.y + dy };
    this.set(this.rubbered(raw), raw);
    this.track.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    if (this.track.length > 10) this.track.shift();
  }
  up(e: PtrEvent, cancelled: boolean) {
    if (!this.ptrs.has(e.pointerId)) return;
    this.ptrs.delete(e.pointerId);
    const n = this.ptrs.size;
    if (n >= 2) return this.startPinch();
    if (n === 1) {
      // a pinch lost a finger: the other one carries on moving the bench from where it is
      if (this.mode === "pinch") {
        const p = [...this.ptrs.values()][0];
        this.mode = "pan";
        this.track = [];
        this.base = { x: p.x, y: p.y, d: 1, v: { ...this.raw } };
      }
      return;
    }
    const mode = this.mode;
    this.mode = "idle";
    gesture.pinching = false;
    if (mode === "drag" && this.moved) {
      this.swallow = true;
      setTimeout(() => (this.swallow = false), 0);
      this.lastTap.t = 0;
      return this.endDrag(!cancelled);
    }
    this.grab = null;
    if (this.moved) {
      // the click that follows a drag must not plug or toggle anything
      this.swallow = true;
      setTimeout(() => (this.swallow = false), 0);
      this.lastTap.t = 0;
      if (mode === "pan" && !cancelled) this.fling();
      else if (mode !== "owned") this.settle();
      return;
    }
    if (mode === "tapzoom") {
      this.lastTap.t = 0;
      return this.doubleTap(e.clientX, e.clientY);
    }
    this.lastTap = mode === "pan" && !onHit(e.target) ? { t: performance.now(), x: e.clientX, y: e.clientY } : { t: 0, x: 0, y: 0 };
    // a tap does not keep the guide's view from getting where it was going
    if (this.cut) this.animateTo(this.cut);
    else this.settle();
  }
  /* ---- laying a cord by dragging from a socket (or moving a probe / pen) ---- */
  startDrag() {
    const G = this.grab;
    if (!G) return;
    const s = useBench.getState();
    if (G.kind === "wire") useBench.setState({ pending: G.id, selectedWire: null });
    else {
      s.pickLead(G.id as Parameters<typeof s.pickLead>[0]);
      sfx("unplug");
    }
    this.loadJacks();
  }
  dragTo(cx: number, cy: number) {
    const G = this.grab;
    if (!G) return;
    const p = this.toWorld(cx, cy);
    usePointer.getState().set(p);
    const m = this.touch && this.meant(cx, cy);
    const snap = m && m.kind === "jack" ? m.id : this.nearest(p, this.snapR(), G.kind === "wire" ? G.id : null);
    if (snap !== useSnap.getState().id) useSnap.getState().set(snap);
    // near the edge of the screen the bench scrolls under the cord
    const a = this.area(),
      { left, top } = this.origin();
    const x = cx - left,
      y = cy - top,
      E = 48;
    const k = (d: number) => Math.min(1, Math.max(0, d / E)) * 10;
    this.edge = { vx: k(a.x + E - x) - k(x - (a.x + a.w - E)), vy: k(a.y + E - y) - k(y - (a.y + a.h - E)), cx, cy };
    if ((this.edge.vx || this.edge.vy) && !this.edgeRaf) {
      const step = () => {
        const { vx, vy } = this.edge;
        if (this.mode !== "drag" || (!vx && !vy)) return (this.edgeRaf = 0);
        this.set(this.inside({ s: this.v.s, x: this.v.x + vx, y: this.v.y + vy }));
        const q = this.toWorld(this.edge.cx, this.edge.cy);
        usePointer.getState().set(q);
        useSnap.getState().set(this.nearest(q, this.snapR(), G.kind === "wire" ? G.id : null));
        this.edgeRaf = requestAnimationFrame(step);
      };
      this.edgeRaf = requestAnimationFrame(step);
    }
  }
  /** drop the cord / lead: into the socket it snapped to, else leave it (cord) or put it back (lead) */
  endDrag(drop: boolean) {
    const G = this.grab;
    this.grab = null;
    cancelAnimationFrame(this.edgeRaf);
    this.edgeRaf = 0;
    this.edge = { vx: 0, vy: 0, cx: 0, cy: 0 };
    const snap = useSnap.getState().id;
    useSnap.getState().set(null);
    if (!G || !this.moved) return;
    const s = useBench.getState();
    if (G.kind === "wire") {
      if (drop && snap && s.pending === G.id) {
        s.clickJack(snap);
        sfx("plug");
      } else if (!drop) useBench.setState({ pending: null });
      // dropped on nothing: the cord stays in hand, a tap on a socket finishes it
    } else {
      const l = G.id as Parameters<typeof s.attachLead>[0];
      if (drop && snap) {
        s.attachLead(l, snap);
        sfx("plug");
      } else s.attachLead(l, G.from);
    }
  }
  /** in the Inside View a tap on a part shows its values; with Inspect on it also reads sockets and cords instead of wiring them */
  tapInspect(e: { target: EventTarget | null; clientX: number; clientY: number }) {
    const t = e.target as Element | null;
    const s = useBench.getState();
    const u = useUi.getState();
    if (!u.inspect && (u.insight || u.flow || u.schematic)) return this.tapPart(e);
    if (!u.inspect || s.pending || s.heldLead || s.placing || t?.closest?.("[data-del],[data-knob],[data-wheel]")) return false;
    // the instruments' own buttons keep working
    const own = t?.closest?.("[data-hit]");
    if (own && !own.matches("[data-jack],[data-wire],[data-lead],[data-part]")) return false;
    const p = this.toWorld(e.clientX, e.clientY);
    const cord = t?.closest?.("[data-wire]")?.getAttribute("data-wire");
    const at = benchPick.at?.(p, clamp(22 / this.v.s, 4, 14)) ?? null;
    // on a cord away from its plugs: the cord itself
    if (cord && !(at?.kind === "net" && this.nearest(p, this.snapR(true)))) useLive.getState().select({ kind: "wire", id: cord });
    else if (at) useLive.getState().select(at);
    else useLive.getState().select(null);
    sfx("tick");
    return true;
  }
  /** a part of the board, or one of the student's own (which is also picked up for its tools); sockets and cords stay for wiring */
  tapPart(e: { target: EventTarget | null; clientX: number; clientY: number }) {
    const t = e.target as Element | null;
    const s = useBench.getState();
    if (s.pending || s.heldLead || s.placing || t?.closest?.("[data-del],[data-knob],[data-wheel],[data-jack],[data-wire],[data-lead]")) return false;
    const own = t?.closest?.("[data-hit]");
    if (own && !own.matches("[data-part]")) return false;
    const p = this.toWorld(e.clientX, e.clientY);
    if (!own && this.nearest(p, this.snapR(true))) return false;
    const at = benchPick.at?.(p, clamp(22 / this.v.s, 4, 14));
    if (at?.kind !== "part") return false;
    useLive.getState().select(at);
    if (own) return false;
    sfx("tick");
    return true;
  }
  /** a finger between several sockets: the student says which one was meant */
  tapChoose(e: { target: EventTarget | null; detail: number }) {
    if (!this.touch || !e.detail) return false;
    const t = e.target as Element | null;
    if (!t?.closest || t.closest("[data-del]")) return false;
    const s = useBench.getState();
    const carrying = !!(s.pending || s.heldLead || s.placing);
    /** a key, a knob or a screen of its own, which no cord is meant for */
    const own = !!t.closest("[data-hit]") && !t.closest("[data-jack],[data-lead],[data-wire]");
    const m = this.meant(this.touch.x, this.touch.y, this.touch.v);
    if (m && !own && m.kind === "jack") return s.clickJack(m.id), sfx("plug"), true;
    if (m && !own && m.kind === "lead") return s.pickLead(m.id as LeadId), sfx("unplug"), true;
    // on the dial itself: it turns to the function under the finger, and shows its keys
    if (m && !carrying && m.kind === "dial" && t.closest(`[data-dial="${m.id}"]`)) return false;
    if (m && !carrying && (m.kind === "knob" || m.kind === "dial")) return useUi.getState().setCtrl(m.kind === "dial" ? `dial:${m.id}` : m.id), true;
    if (!t.closest("[data-jack]") && t.closest("[data-hit]") && !(carrying && t.closest("[data-lead],[data-wire]"))) return false;
    const p = this.toWorld(this.touch.x, this.touch.y, this.touch.v);
    const list = this.loadJacks()
      .map((j) => ({ id: j.id, d: Math.hypot(j.p[0] - p[0], j.p[1] - p[1]) * this.v.s }))
      .sort((a, b) => a.d - b.d);
    if (!list.length || list[0].d > this.snapR() * this.v.s) return false;
    const { x, y } = this.touch,
      t0 = performance.now();
    // sockets that the board itself joins are one and the same point
    const ids: string[] = [];
    for (const { id, d } of list) if (d - list[0].d < DOUBT && id !== s.pending && !s.placing?.pins.includes(id) && !ids.some((x) => boardJoins(x, id))) ids.push(id);
    if (!ids.length) return false;
    if (ids.length > 1) useUi.setState({ choose: { x, y, ids: ids.slice(0, 8), again: () => performance.now() - t0 < 2 * DOUBLE_MS && this.doubleTap(x, y) } });
    else {
      s.clickJack(ids[0]);
      sfx("plug");
    }
    return true;
  }
  /** the last tap of a finger, and whether a cord was in hand before it */
  tapped: { t: number; x: number; y: number; free: boolean } | null = null;
  /**
   * The same place twice in a row is a double tap, also where the first tap took a cord from a socket:
   * the browser may give a tap beside a socket to the socket itself.
   */
  tapTwice(e: { detail: number }) {
    const last = this.tapped;
    this.tapped = null;
    if (!this.touch || !e.detail) return false;
    const s = useBench.getState();
    const { x, y } = this.touch,
      t = performance.now();
    if (last?.free && s.pending && t - last.t < DOUBLE_MS && Math.hypot(x - last.x, y - last.y) < 12) return s.cancel(), this.doubleTap(x, y), true;
    this.tapped = { t, x, y, free: !(s.pending || s.heldLead || s.placing) };
    return false;
  }
  /** a tap near a socket (or on a plug / cord end already in it) lands in that socket */
  tapSnap(e: { target: EventTarget | null; clientX: number; clientY: number }) {
    const t = e.target as Element | null;
    if (!t?.closest || t.closest("[data-del]") || t.closest("[data-jack]")) return false;
    const s = useBench.getState();
    const carrying = !!(s.pending || s.heldLead || s.placing);
    const onCord = !!t.closest("[data-wire]");
    const bare = !t.closest("[data-hit]");
    if (!(onCord || bare || (carrying && t.closest("[data-lead]")))) return false;
    this.loadJacks();
    const id = this.nearest(this.toWorld(e.clientX, e.clientY), this.snapR(onCord && !carrying));
    if (!id) return false;
    s.clickJack(id);
    sfx("plug");
    return true;
  }
  /** while a cord / lead is in hand (tap mode, mouse): its end snaps to the socket under the cursor */
  hover(cx: number, cy: number) {
    const s = useBench.getState();
    if (this.mode === "drag" || !(s.pending || s.heldLead)) {
      if (this.mode !== "drag" && useSnap.getState().id) useSnap.getState().set(null);
      return;
    }
    const snap = this.nearest(this.toWorld(cx, cy), this.snapR(), s.pending);
    if (snap !== useSnap.getState().id) useSnap.getState().set(snap);
  }

  /** double tap: closer in two steps, then back to the whole bench */
  doubleTap(cx: number, cy: number) {
    const home = this.target(this.home);
    if (this.v.s > home.s * 3) this.animateTo(home);
    else this.zoomAt(cx, cy, 2.2, true);
  }
  /** a flick keeps the bench gliding, slowing down like a sheet of paper on the table */
  fling() {
    const now = performance.now();
    const pts = this.track.filter((p) => now - p.t < 100);
    const b0 = this.bounds(this.v.s);
    const outside = this.v.x < b0.x0 - 0.5 || this.v.x > b0.x1 + 0.5 || this.v.y < b0.y0 - 0.5 || this.v.y > b0.y1 + 0.5;
    if (pts.length < 2 || outside) return this.settle();
    const a = pts[0],
      z = pts[pts.length - 1];
    const dt = Math.max(16, z.t - a.t);
    let vx = (z.x - a.x) / dt,
      vy = (z.y - a.y) / dt;
    const sp = Math.hypot(vx, vy);
    if (sp < 0.3) return this.settle();
    if (sp > 4) {
      vx *= 4 / sp;
      vy *= 4 / sp;
    }
    let last = now;
    const step = (t: number) => {
      const d = Math.min(40, Math.max(1, t - last));
      last = t;
      const k = Math.pow(0.9965, d);
      vx *= k;
      vy *= k;
      const b = this.bounds(this.v.s);
      let x = this.v.x + vx * d,
        y = this.v.y + vy * d;
      if (x < b.x0 || x > b.x1) {
        x = clamp(x, b.x0, b.x1);
        vx = 0;
      }
      if (y < b.y0 || y > b.y1) {
        y = clamp(y, b.y0, b.y1);
        vy = 0;
      }
      this.set({ s: this.v.s, x, y });
      if (Math.hypot(vx, vy) > 0.03) this.raf = requestAnimationFrame(step);
      else {
        this.raf = 0;
        this.settle();
      }
    };
    this.raf = requestAnimationFrame(step);
  }
  /** wheel zooms about the cursor; a trackpad's two-finger scroll moves, its pinch zooms */
  wheel(e: WheelEvent) {
    if ((e.target as Element | null)?.closest?.("[data-wheel]")) return;
    e.preventDefault();
    this.stop();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * unit,
      dy = e.deltaY * unit;
    const wd = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
    const trackpad = !e.ctrlKey && (e.deltaX !== 0 || (wd ? Math.abs(wd + 3 * e.deltaY) < 2 : e.deltaMode === 0));
    if (trackpad) this.set(this.inside({ s: this.v.s, x: this.v.x - dx, y: this.v.y - dy }));
    else this.zoomAt(e.clientX, e.clientY, clamp(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)), 0.7, 1.4), false);
    clearTimeout(this.wheelT);
    this.wheelT = setTimeout(() => this.settle(), 250);
  }
  /** the window changed size: a bench in view as a whole stays so, else what was in the middle of the screen stays there */
  resize() {
    this.jacks = null;
    this.measure();
    const { w, h } = this.size();
    const o = this.lastSize;
    this.lastSize = { w, h };
    if (!o.w || (o.w === w && o.h === h)) return;
    // a phone turned on its side: what the guide has chosen is chosen again for the new screen
    if (this.led && !this.led.card && this.isLed()) {
      this.stop();
      this.v = this.led.to;
      return this.approach(this.led.f);
    }
    const whole = this.whole();
    this.room = this.area(false);
    if (whole) {
      this.stop();
      this.instead = null;
      return this.set(this.target(this.home));
    }
    const V = this.v;
    const wx = (o.w / 2 - V.x) / V.s,
      wy = (o.h / 2 - V.y) / V.s;
    this.stop();
    this.set(this.inside({ s: V.s, x: w / 2 - wx * V.s, y: h / 2 - wy * V.s }));
  }
}

/**
 * The bench as a flat drawing you move around: drag to pan (flick to glide), pinch or wheel
 * to zoom, double-tap to zoom in there (or back out), double-tap and drag for one-handed zoom.
 * Taps go straight through to the sockets, knobs and instruments; a tap that turned into a
 * drag is swallowed.
 */
export function Viewport({ world, home, core, children, overlay }: { world: { W: number; H: number }; home: Rect; core: Rect; children: ReactNode; overlay?: ReactNode }) {
  const { t } = useT();
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [ctl] = useState(() => new ViewCtl());
  ctl.world = world;
  ctl.home = home;
  ctl.core = core;
  const [api] = useState<ViewApi>(() => ({
    frame: (r, animate = true) => {
      besideCard = false;
      const to = ctl.target(r);
      // made for the room there is now: else the next change beside the bench would move it for the same page again
      ctl.room = ctl.area(false);
      if (animate) ctl.animateTo(to);
      else {
        ctl.stop();
        ctl.set(to);
      }
    },
    approach: (r) => {
      besideCard = true;
      ctl.approach(r, true);
    },
    toWorld: (cx, cy) => ctl.toWorld(cx, cy),
    scale: () => ctl.v.s,
    get: () => ({ ...ctl.v }),
    goto: (v) => {
      ctl.room = ctl.area(false);
      ctl.animateTo(ctl.inside(v));
    },
    whole: () => ctl.whole(),
    surround: () => ctl.surround(),
    follow: (at, focus, zoom) => {
      besideCard = false;
      ctl.follow(at, focus, zoom);
    },
    toScreen: ([x, y]) => {
      const { left, top } = ctl.origin();
      return [left + ctl.v.x + x * ctl.v.s, top + ctl.v.y + y * ctl.v.s];
    },
    reveal: ([x, y]) => {
      const a = ctl.area(),
        { s } = ctl.v;
      const m = Math.min(56, a.w / 5, a.h / 5);
      const px = ctl.v.x + x * s,
        py = ctl.v.y + y * s;
      const dx = px < a.x + m ? a.x + m - px : px > a.x + a.w - m ? a.x + a.w - m - px : 0,
        dy = py < a.y + m ? a.y + m - py : py > a.y + a.h - m ? a.y + a.h - m - py : 0;
      if (dx || dy) ctl.animateTo(ctl.inside({ s, x: ctl.v.x + dx, y: ctl.v.y + dy }), 160);
    },
    watch: (f) => {
      ctl.seen = f;
      ctl.apply();
    },
    center: (p) => {
      const a = ctl.area(false),
        { s } = ctl.goal();
      ctl.animateTo(ctl.inside({ s, x: a.x + a.w / 2 - p[0] * s, y: a.y + a.h / 2 - p[1] * s }));
    },
    zoom: (f, p) => {
      const a = ctl.area();
      const at = p ? [ctl.v.x + p[0] * ctl.v.s, ctl.v.y + p[1] * ctl.v.s] : [a.x + a.w / 2, a.y + a.h / 2];
      const { left, top } = ctl.origin();
      ctl.zoomAt(at[0] + left, at[1] + top, f, true);
    },
  }));

  // start on the home view (again when the layout turns between portrait and landscape)
  useLayoutEffect(() => {
    ctl.box = box.current;
    ctl.inner = inner.current;
    ctl.measure();
    ctl.lastSize = ctl.size();
    ctl.stop();
    ctl.room = ctl.area(false);
    ctl.set(ctl.target(ctl.home));
    ctl.sharpS = ctl.v.s;
  }, [ctl, home.x, home.y, home.w, home.h, world.W, world.H]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => ctl.wheel(e);
    el.addEventListener("wheel", onWheel, { passive: false });
    const ro = new ResizeObserver(() => ctl.resize());
    const forget = () => {
      ctl.ptrs.clear();
      ctl.mode = "idle";
      gesture.pinching = false;
    };
    window.addEventListener("blur", forget);
    // sockets move when the board is swapped: read them again next time
    const unsub = useBench.subscribe((st, pr) => {
      if (st.moduleId !== pr.moduleId) ctl.jacks = null;
    });
    ro.observe(el);
    // the page itself never zooms (Safari's pinch / double-tap zoom on the bars): the bench does
    const stop = (e: Event) => e.preventDefault();
    const evs = ["gesturestart", "gesturechange", "gestureend"];
    for (const n of evs) document.addEventListener(n, stop, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      ro.disconnect();
      window.removeEventListener("blur", forget);
      unsub();
      for (const n of evs) document.removeEventListener(n, stop);
      ctl.stop();
    };
  }, [ctl]);

  return (
    <ViewCtx.Provider value={api}>
      <div
        ref={box}
        data-bench
        tabIndex={0}
        role="application"
        aria-label={t("benchKeys")}
        aria-describedby="bench-how"
        className="absolute inset-0 overflow-hidden"
        style={{ touchAction: "none", background: "radial-gradient(ellipse at 40% 35%, var(--table-a) 0%, var(--table-b) 70%, var(--table-c) 100%)" }}
        onPointerDown={(e) => ctl.down(e)}
        onPointerMove={(e) => {
          usePointer.getState().set(ctl.toWorld(e.clientX, e.clientY));
          if (e.pointerType === "mouse" && !e.buttons) ctl.hover(e.clientX, e.clientY);
          ctl.move(e);
        }}
        onPointerUp={(e) => ctl.up(e, false)}
        onPointerCancel={(e) => ctl.up(e, true)}
        onPointerLeave={() => usePointer.getState().set(null)}
        onClickCapture={(e) => {
          if (ctl.swallow || ctl.tapTwice(e) || ctl.tapInspect(e) || ctl.tapChoose(e) || ctl.tapSnap(e)) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        onClick={(e) => {
          // a tap on the bare bench drops whatever is being carried
          if (onHit(e.target)) return;
          const s = useBench.getState();
          if (s.pending || s.heldLead || s.selectedWire) s.cancel();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div ref={inner} className="lit absolute left-0 top-0 origin-top-left" style={{ width: world.W, height: world.H, willChange: "transform" }}>
          {children}
        </div>
        {/* in the dark the white bench is dimmed a little, all of it alike, so nothing on it changes its colour against the rest */}
        <div aria-hidden className="bench-dim pointer-events-none absolute inset-0" />
        <div aria-hidden className="bench-lens pointer-events-none absolute inset-0" />
        <p id="bench-how" className="sr-only">
          {t("benchHow")}
        </p>
        {overlay}
      </div>
    </ViewCtx.Provider>
  );
}
