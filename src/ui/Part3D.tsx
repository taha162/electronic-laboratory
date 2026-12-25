"use client";
/**
 * A part one can take in the hand: a finger, the mouse or the arrow keys turn it, a touch opens it. The
 * drawing is fetched when the place comes into view; until then, and where there is none, a picture stands there.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { reducedMotion } from "@/lab/live";
import type { Look } from "@/parts3d/models";
import { PARTS3D, type PartId } from "@/parts3d/names";
import type { Label } from "@/parts3d/models";
import type { Viewer, Way } from "@/parts3d/viewer";
import { useT } from "./i18n";

const load = () => Promise.all([import("@/parts3d/viewer"), import("@/parts3d/models")]);

const T = {
  how: { ar: "الأسهم تديرها، وEnter يفتحها ويغلقها.", en: "The arrow keys turn it, Enter opens and closes it." },
  drag: { ar: "اسحب لتديرها", en: "Drag to turn it" },
  open: { ar: "افتحها", en: "Open it" },
  shut: { ar: "أغلقها", en: "Close it" },
  prev: { ar: "القطعة السابقة", en: "Previous part" },
  next: { ar: "القطعة التالية", en: "Next part" },
  way: { ar: "جهة الجهد", en: "Direction of the voltage" },
  on: { ar: "يمرّر", en: "Conducts" },
  off: { ar: "يمنع", en: "Blocks" },
};
export const PART_WORDS = T;

export function Part3D({ id, look, way = null, open, setOpen, className = "" }: { id: PartId; look?: Look; way?: Way; open: boolean; setOpen: (on: boolean) => void; className?: string }) {
  const { lang } = useT();
  const box = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    lines = useRef<SVGPathElement>(null),
    tags = useRef<HTMLDivElement>(null);
  const [kit, setKit] = useState<{ v: Viewer; build: (typeof import("@/parts3d/models"))["build"] } | null>(null);
  const [labels, setLabels] = useState<Label[]>([]);
  const shown = useRef<Label[]>([]);
  const [touched, setTouched] = useState(false);
  /** the first picture has been drawn */
  const [drawn, setDrawn] = useState(false);
  const part = PARTS3D.find((p) => p.id === id)!;

  useEffect(() => {
    const el = box.current!;
    let gone = false,
      v: Viewer | null = null;
    const size = new ResizeObserver(() => v?.size(el.clientWidth, el.clientHeight));
    const draw = (k: number, at: (i: number) => [number, number]) => {
      let d = "";
      shown.current.forEach((n, i) => {
        const a = n.open === undefined ? 1 : n.open ? Math.max(0, k * 2 - 1) : Math.max(0, 1 - k * 2);
        const tag = tags.current?.children[i] as HTMLElement | undefined;
        if (tag) tag.style.opacity = String(a);
        if (a < 0.5) return;
        const [x, y] = at(i);
        d += `M${(x * 100).toFixed(2)} ${(y * 100).toFixed(2)}L${n.to[0]} ${n.to[1]}`;
      });
      lines.current?.setAttribute("d", d);
      setDrawn(true);
    };
    const seen = new IntersectionObserver(
      (e) => {
        if (!e.some((x) => x.isIntersecting)) return;
        seen.disconnect();
        load().then(
          ([{ Viewer }, { build }]) => {
            if (gone) return;
            try {
              v = new Viewer(canvas.current!, reducedMotion(), draw);
            } catch {
              return; // no 3D here: the picture stays
            }
            size.observe(el);
            v.size(el.clientWidth, el.clientHeight);
            setKit({ v, build });
          },
          () => {},
        );
      },
      { rootMargin: "120px" },
    );
    seen.observe(el);
    return () => {
      gone = true;
      seen.disconnect();
      size.disconnect();
      v?.dispose();
    };
  }, []);

  const { text, ohms, kind } = look ?? {};
  useEffect(() => {
    if (!kit) return;
    const m = kit.build(id, { text, ohms, kind });
    shown.current = m.labels;
    setLabels(m.labels);
    kit.v.show(m);
  }, [kit, id, text, ohms, kind]);
  useEffect(() => kit?.v.open(open), [kit, open, id]);
  useEffect(() => kit?.v.run(way), [kit, way, id]);

  const from = useRef<{ x: number; y: number; far: number; t: number } | null>(null);
  const down = (e: PointerEvent) => {
    if (e.button || !kit) return;
    from.current = { x: e.clientX, y: e.clientY, far: 0, t: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
    kit.v.grab(true);
  };
  const move = (e: PointerEvent) => {
    const f = from.current;
    if (!f || !kit) return;
    const dx = e.clientX - f.x,
      dy = e.clientY - f.y;
    f.far += Math.hypot(dx, dy);
    f.x = e.clientX;
    f.y = e.clientY;
    if (f.far < 5) return;
    kit.v.turn(dx * 0.0105, dy * 0.008);
    if (!touched) setTouched(true);
  };
  const up = (e: PointerEvent) => {
    const f = from.current;
    if (!f || !kit) return;
    from.current = null;
    kit.v.grab(false);
    if (e.type === "pointerup" && f.far < 5 && e.timeStamp - f.t < 450) setOpen(!open);
  };
  const keys = (e: KeyboardEvent) => {
    const by = ({ ArrowLeft: [-0.35, 0], ArrowRight: [0.35, 0], ArrowUp: [0, -0.25], ArrowDown: [0, 0.25] } as Record<string, [number, number]>)[e.key];
    if (by) kit?.v.step(...by);
    else if (e.key === "Enter" || e.key === " ") setOpen(!open);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div ref={box} className={`p3 ${className}`} data-p3={id} data-ready={drawn || undefined} data-open={open || undefined} data-way={way ?? undefined}>
      {!drawn && part.pic && <img className="p3-pic" src={`/art/${part.pic}.webp`} alt="" draggable={false} loading="lazy" />}
      <canvas ref={canvas} aria-hidden />
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none">
        <path ref={lines} />
      </svg>
      <div ref={tags} aria-hidden>
        {labels.map((n) => (
          <span key={n.name.en} className="p3-tag" style={{ left: `${n.to[0]}%`, top: `${n.to[1]}%`, opacity: 0 }}>
            <b>{n.name[lang]}</b>
            <span>{n.what[lang]}</span>
          </span>
        ))}
      </div>
      {/* the hand's place lies over all of it */}
      <div
        className="p3-hand"
        role="application"
        tabIndex={0}
        aria-label={`${part.name[lang]}. ${labels
          .filter((n) => n.open === undefined || n.open === open)
          .map((n) => `${n.name[lang]}: ${n.what[lang]}`)
          .join(lang === "ar" ? "، " : ", ")}. ${T.how[lang]}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={keys}
      />
      {drawn && !touched && !open && (
        <span aria-hidden className="p3-hint">
          <svg viewBox="0 0 34 14" width="30" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 1.5 1.5 5 5 8.5M29 1.5 32.5 5 29 8.5M1.8 5c5 6.6 25.4 6.6 30.4 0" />
          </svg>
          {T.drag[lang]}
        </span>
      )}
    </div>
  );
}

const Chevron = ({ back }: { back?: boolean }) => (
  <svg aria-hidden viewBox="0 0 10 16" width="9" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={back ? "rtl:rotate-180" : "ltr:rotate-180"}>
    <path d="M8 1.5 1.5 8 8 14.5" />
  </svg>
);
export function OpenKey({ open, setOpen }: { open: boolean; setOpen: (on: boolean) => void }) {
  const { lang } = useT();
  return (
    <button className="p3-open" aria-pressed={open} data-open-part onClick={() => setOpen(!open)}>
      {(open ? T.shut : T.open)[lang]}
    </button>
  );
}

/** all of them, one after the other */
export function Shelf({ className = "" }: { className?: string }) {
  const { lang } = useT();
  const [at, setAt] = useState(0),
    [open, setOpen] = useState(false),
    [on, setOn] = useState(true);
  const part = PARTS3D[at];
  const go = (d: number) => {
    setAt((at + d + PARTS3D.length) % PARTS3D.length);
    setOn(true);
  };
  return (
    <div className={`shelf ${className}`} data-shelf>
      <div className="shelf-turns">
        <button aria-label={T.prev[lang]} data-part-prev onClick={() => go(-1)}>
          <Chevron back />
        </button>
        <button aria-label={T.next[lang]} data-part-next onClick={() => go(1)}>
          <Chevron />
        </button>
      </div>
      <Part3D id={part.id} way={part.way ? (on ? "forward" : "reverse") : null} open={open} setOpen={setOpen} />
      <div className="shelf-keys">
        <b aria-live="polite" data-part-name>
          {part.name[lang]}
        </b>
        {part.way && (
          <span className="shelf-way" role="group" aria-label={T.way[lang]}>
            <button aria-pressed={on} data-way-on onClick={() => setOn(true)}>
              {T.on[lang]}
            </button>
            <button aria-pressed={!on} data-way-off onClick={() => setOn(false)}>
              {T.off[lang]}
            </button>
          </span>
        )}
        <OpenKey open={open} setOpen={setOpen} />
      </div>
    </div>
  );
}
