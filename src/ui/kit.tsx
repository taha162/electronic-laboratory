"use client";
/** The pieces every page of the lab is put together from: the slide, two-tone headings, the mascot, the parts, the gauges. */
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import { useBench } from "@/store/bench";
import { Icon } from "./icons";

/* ---------- headings ---------- */
/** the first word thin, what follows it bold */
export function Duo({ children, className = "", as: As = "span", first = 1, ...rest }: { children: string; className?: string; as?: "span" | "h1" | "h2" | "h3" | "div"; /** how many words are the thin ones */ first?: number } & Record<string, unknown>) {
  const words = children.split(" ");
  const cut = words.length > first ? first : 0;
  return (
    <As className={`duo ${className}`} {...rest}>
      {cut > 0 && <i>{words.slice(0, cut).join(" ")} </i>}
      {words.slice(cut).join(" ")}
    </As>
  );
}

/* ---------- the slide ---------- */
/**
 * A key on a track: drawn to the other end it acts, and so does a plain press of it, Enter or Space:
 * it is one button. `go` is called at once; the key's way to the end is only for the eye.
 */
export function Slide({ go, children, small, progress, className = "", ...rest }: { go: () => void; children: ReactNode; small?: boolean; /** 0 … 1: the key follows this instead of the finger */ progress?: number } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) {
  const box = useRef<HTMLButtonElement>(null);
  const key = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ x: number; way: number; sign: 1 | -1; at: number } | null>(null);
  const dragged = useRef(false);
  const back = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(back.current), []);
  const way = () => {
    const b = box.current!,
      k = key.current!;
    const pad = parseFloat(getComputedStyle(b).paddingInlineStart) || 0;
    return Math.max(0, b.clientWidth - k.offsetWidth - 2 * pad);
  };
  const put = (px: number) => key.current?.style.setProperty("--x", `${px}px`);
  const act = () => {
    const sign = getComputedStyle(box.current!).direction === "rtl" ? -1 : 1;
    put(sign * way());
    back.current = setTimeout(() => put(0), 520);
    go();
  };
  useEffect(() => {
    if (progress === undefined || !box.current) return;
    put((getComputedStyle(box.current).direction === "rtl" ? -1 : 1) * way() * progress);
  }, [progress]);
  return (
    <button
      ref={box}
      type="button"
      className={`slide ${className}`}
      data-small={small || undefined}
      {...rest}
      onPointerDown={(e) => {
        dragged.current = false;
        if (rest.disabled || rest["aria-disabled"] || (e.pointerType === "mouse" && e.button !== 0)) return;
        drag.current = { x: e.clientX, way: way(), sign: getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1, at: 0 };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const by = Math.min(d.way, Math.max(0, (e.clientX - d.x) * d.sign));
        if (by > 6 && !dragged.current) {
          dragged.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.dataset.held = "";
        }
        if (!dragged.current) return;
        d.at = by / (d.way || 1);
        put(d.sign * by);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        delete e.currentTarget.dataset.held;
        if (!d || !dragged.current) return;
        if (d.at > 0.6) act();
        else put(0);
      }}
      onPointerCancel={(e) => {
        drag.current = null;
        delete e.currentTarget.dataset.held;
        put(0);
      }}
      // the click that ends a drag has been dealt with above
      onClick={() => (dragged.current ? (dragged.current = false) : rest["aria-disabled"] ? undefined : act())}
    >
      <span ref={key} className="slide-key">
        {children}
      </span>
      <span aria-hidden className="slide-way">
        {[0, 1, 2].map((n) => (
          <svg key={n} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ltr:rotate-180" style={{ "--n": n } as CSSProperties}>
            <path d="M14.5 6L8.5 12l6 6" />
          </svg>
        ))}
      </span>
      <span aria-hidden className="slide-end">
        <Icon name="check" size={20} />
      </span>
    </button>
  );
}

/* ---------- pictures ---------- */
const POSES = {
  hello: { h: 846, under: [["red", 76.6, 55.4]], eyes: [38.8, 46.8] },
  happy: { h: 808, under: [["black", 24.3, 55.6], ["red", 77.8, 58.7]], eyes: null },
  think: { h: 714, under: [], eyes: [41.1, 33.1] },
  point: { h: 475, under: [["red", 54.2, 45.3]], eyes: null },
} as const;
/** the lab's robot. `alive`: it breathes, blinks and moves its arm; only on pages where nothing is being measured */
export function Mascot({ pose, size, alive, className = "", style }: { pose: keyof typeof POSES; size?: number | string; alive?: boolean; className?: string; style?: CSSProperties }) {
  const p = POSES[pose];
  const src = (part: string) => `/art/bot-${pose}-${part}.webp`;
  return (
    <span aria-hidden className={`bot ${className}`} data-pose={pose} data-alive={alive || undefined} style={{ ...style, width: size, aspectRatio: `760 / ${p.h}` }}>
      {p.under.map(([arm, x, y]) => (
        <img key={arm} src={src(arm)} alt="" draggable={false} className={`bot-${arm}`} style={{ transformOrigin: `${x}% ${y}%` }} />
      ))}
      <img src={src("base")} alt="" draggable={false} />
      {p.eyes && <img src={src("eyes")} alt="" draggable={false} className="bot-eyes" style={{ transformOrigin: `${p.eyes[0]}% ${p.eyes[1]}%` }} />}
    </span>
  );
}
/** the mascot's face in a circle: the student's place in the bar */
export const Face = ({ size = 52 }: { size?: number }) => (
  <span aria-hidden className="face lit" style={{ width: size, height: size }}>
    <img src="/art/bot-hello-red.webp" alt="" draggable={false} />
    <img src="/art/bot-hello-base.webp" alt="" draggable={false} />
    <img src="/art/bot-hello-eyes.webp" alt="" draggable={false} />
  </span>
);

/** colour and part that stand for an experiment, and its name as short as a card needs it */
export const LOOK: Record<string, { hue: string; part: string; en: string; ar: string }> = {
  ex1: { hue: "var(--c-coral)", part: "ex1", en: "The diode and its curve", ar: "الدايود وخواصه" },
  ex2: { hue: "var(--c-mint)", part: "ex2", en: "Clipping and clamping", ar: "القطع والمسك" },
  ex3: { hue: "var(--c-yellow)", part: "ex3", en: "Rectifiers", ar: "دوائر التقويم" },
  ex4: { hue: "var(--c-blue)", part: "ex4", en: "BJT characteristics", ar: "خواص BJT" },
  ex5: { hue: "var(--c-pink)", part: "ex5", en: "Common emitter amplifier", ar: "مكبر الباعث المشترك" },
  ex6: { hue: "var(--c-lime)", part: "ex6", en: "Switch and cascade", ar: "المفتاح والمتتالي" },
  ex7: { hue: "var(--c-lavender)", part: "ex7", en: "FET characteristics", ar: "خواص FET" },
  rc: { hue: "var(--c-sky)", part: "rc", en: "Integrator and differentiator", ar: "المكامل والمفاضل" },
};
export const PartImg = ({ id, className = "", alive }: { id: string; className?: string; alive?: boolean }) => <img aria-hidden src={`/art/part-${LOOK[id]?.part ?? "ex1"}.webp`} alt="" draggable={false} loading="lazy" decoding="async" data-alive={alive || undefined} className={`part-img ${className}`} />;

/* ---------- figures ---------- */
/** an arc that fills as far as `at` (0 … 1); what it means is written inside */
export function Arc({ at, size = 214, width = 20, sweep = 270, color = "var(--color-accent)", rail = "var(--wash2)", ticks, children, className = "" }: { at: number; size?: number; width?: number; sweep?: number; color?: string; rail?: string; ticks?: number; children?: ReactNode; className?: string }) {
  const R = 100 - (width * 100) / size - 1,
    L = (2 * Math.PI * R * sweep) / 360;
  const v = Math.min(1, Math.max(0, at));
  const from = 90 + (360 - sweep) / 2;
  const [on, setOn] = useState(0);
  // drawn from empty once it is seen
  useEffect(() => {
    const id = requestAnimationFrame(() => setOn(v));
    return () => cancelAnimationFrame(id);
  }, [v]);
  const w = (width * 200) / size;
  return (
    <span className={`relative grid shrink-0 place-items-center ${className}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden>
        <g transform={`rotate(${from} 100 100)`} fill="none" strokeLinecap="round" strokeWidth={w}>
          <circle cx="100" cy="100" r={R} stroke={rail} strokeDasharray={`${L} 999`} />
          {v > 0 && <circle className="arc-on" cx="100" cy="100" r={R} stroke={color} strokeDasharray={`${Math.max(0.01, L * on)} 999`} />}
        </g>
        {ticks &&
          Array.from({ length: ticks }, (_, i) => {
            const a = ((from + (sweep * i) / (ticks - 1)) * Math.PI) / 180,
              q = R - w / 2 - 14;
            return <circle key={i} cx={100 + q * Math.cos(a)} cy={100 + q * Math.sin(a)} r="1.9" fill="var(--color-mute)" opacity="0.55" />;
          })}
      </svg>
      <span className="relative text-center">{children}</span>
    </span>
  );
}
/** a thin bar with what is done of it */
export const Bar = ({ at, className = "", on = "currentColor" }: { at: number; className?: string; on?: string }) => (
  <span aria-hidden className={`bar ${className}`}>
    <span style={{ width: `${Math.min(1, Math.max(0, at)) * 100}%`, background: on }} />
  </span>
);

/** the arrow that leads on, in the direction of reading */
export function On({ size = 20 }: { size?: number }) {
  const ar = useBench((s) => s.lang === "ar");
  return <Icon name={ar ? "prev" : "next"} size={size} />;
}
export function Back({ size = 22 }: { size?: number }) {
  const ar = useBench((s) => s.lang === "ar");
  return <Icon name={ar ? "next" : "prev"} size={size} />;
}
