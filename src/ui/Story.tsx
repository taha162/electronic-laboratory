"use client";
/**
 * The story of the lab's mark, told on the first page itself: the tile that hangs in the picture becomes the
 * jar found near Baghdad, opens, works, is doubted, and becomes the mark again. The words stand where the
 * title stood, the way into the lab stays where it is.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { reducedMotion } from "@/lab/live";
import type { Stage } from "@/parts3d/story";
import { LabJar } from "./Logo";

const load = () => import("@/parts3d/story");

/** each beat: its heading, its text, and how long it stays, in seconds */
const BEATS = [
  {
    s: 7,
    ar: ["شعارنا جرّة عمرها نحو ألفي عام", "جرّة فخار بطول 14 سم تقريبًا، عُثر عليها قرب بغداد عام 1936. تُعرف اليوم باسم «بطارية بغداد»."],
    en: ["Our mark is a jar about 2,000 years old", "A clay jar some 14 cm high, found near Baghdad in 1936. Today it is known as the Baghdad Battery."],
  },
  {
    s: 8.5,
    ar: ["في داخلها نحاس وحديد", "أنبوب نحاس، وفي وسطه قضيب حديد لا يلمسه. يثبّتهما سداد من القار عند الفوهة."],
    en: ["Inside: copper and iron", "A copper tube, and in the middle of it an iron rod that does not touch it. A plug of bitumen holds both at the mouth."],
  },
  {
    s: 9.5,
    ar: ["صُبّ فيها خلًّا فيسري التيار", "يذوب الحديد ببطء وتعبر إلكتروناته السلك إلى النحاس. نسخها الحديثة أعطت من نصف فولت إلى أكثر من فولت بقليل."],
    en: ["Pour in vinegar and a current flows", "The iron slowly dissolves and its electrons cross the cord to the copper. Modern copies gave from half a volt to a little over one."],
  },
  {
    s: 8.5,
    ar: ["هل كانت بطارية فعلًا؟", "لا دليل على ذلك. هي فرضية فيلهلم كونيغ، ويستبعدها أكثر علماء الآثار. يرى بعضهم أن الجرّة حفظت لفائف مكتوبة."],
    en: ["Was it really a battery?", "Nothing proves it. It is Wilhelm König's hypothesis, and most archaeologists reject it. Some think the jar kept written scrolls."],
  },
  {
    s: 8.5,
    ar: ["ومنها جاء شعار المختبر", "الجرّة طاولتك، والقضيب أول سلك توصله، والشرارة أول قراءة تخرج من دائرتك."],
    en: ["And so it became our mark", "The jar is your bench, the rod is the first cord you plug in, the spark is the first reading of your own circuit."],
  },
] as const;
const TAGS: { ar: string; en: string; sub?: string }[] = [
  { ar: "قضيب حديد", en: "Iron rod" },
  { ar: "قار", en: "Bitumen" },
  { ar: "أنبوب نحاس", en: "Copper tube" },
  { ar: "حديد −", en: "Iron −", sub: "Fe → Fe²⁺ + 2e⁻" },
  { ar: "نحاس +", en: "Copper +", sub: "2H⁺ + 2e⁻ → H₂" },
  { ar: "لفافة بردي؟", en: "A papyrus scroll?" },
];
const T = {
  name: { ar: "قصة الشعار", en: "The story of our mark" },
  stop: { ar: "إيقاف مؤقت", en: "Pause" },
  go: { ar: "متابعة", en: "Continue" },
  next: { ar: "التالي", en: "Next" },
  end: { ar: "إنهاء القصة", en: "End the story" },
  step: { ar: (n: number) => `${n} من ${BEATS.length}`, en: (n: number) => `${n} of ${BEATS.length}` },
};
const Sign = ({ d, solid }: { d: string; solid?: boolean }) => (
  <svg aria-hidden viewBox="0 0 24 24" width="21" height="21" fill={solid ? "currentColor" : "none"} stroke="currentColor" strokeWidth={solid ? 0 : 2} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

/** the words and the keys stand in `.intro-say` and `.intro-under`; the stage lies behind them in `hero` */
export function Story({ L, hero, under, own, onDone }: { L: "ar" | "en"; hero: RefObject<HTMLElement | null>; under: RefObject<HTMLElement | null>; /** asked for, not begun by itself */ own: boolean; onDone: () => void }) {
  const [beat, setBeat] = useState(-1);
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** no 3D here: the jar is a picture */
  const [flat, setFlat] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    aim = useRef<HTMLDivElement>(null),
    lines = useRef<SVGPathElement>(null),
    tags = useRef<HTMLDivElement>(null),
    first = useRef<HTMLButtonElement>(null);
  const stage = useRef<Stage | null>(null);
  const late = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [still] = useState(reducedMotion);
  const kit = useRef<(typeof import("@/parts3d/story"))["TAGS"]>([]);

  useEffect(() => {
    let gone = false,
      s: Stage | null = null;
    const box = hero.current!;
    const tile = box.querySelector<HTMLElement>(".hero-tile")!;
    // where it hangs when nothing moves it: the zoom of the picture and its own swing do not count
    const rect = { x: 0, y: 0, w: 1, h: 1 };
    let last = { tile: rect, aim: rect };
    const place = () => {
      const scene = tile.offsetParent as HTMLElement | null,
        a = aim.current;
      // the page may be on its way out already
      if (!scene || !a) return last;
      return (last = { tile: { x: scene.offsetLeft + tile.offsetLeft, y: scene.offsetTop + tile.offsetTop, w: tile.offsetWidth, h: tile.offsetHeight }, aim: { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight } });
    };
    const drawn = (k: number, b: number, at: (t: (typeof kit.current)[number]) => { mark: [number, number]; tag: [number, number] }) => {
      let d = "";
      kit.current.forEach((t, i) => {
        const e = tags.current?.children[i] as HTMLElement | undefined,
          a = t.beat === b ? k : 0;
        if (!e) return;
        if (e.style.opacity !== String(a)) (e.style.opacity = String(a)), (e.style.visibility = a ? "visible" : "hidden");
        if (!a) return;
        const { mark, tag } = at(t);
        // a word never leaves the screen
        const w = e.offsetWidth,
          left = Math.min(box.clientWidth - w - 6, Math.max(6, t.to[0] < 0 ? tag[0] - w : tag[0])),
          x = left + w / 2;
        e.style.transform = `translate(${left.toFixed(1)}px,${(tag[1] - e.offsetHeight / 2).toFixed(1)}px)`;
        d += `M${mark[0].toFixed(1)} ${mark[1].toFixed(1)}L${(mark[0] + (x - mark[0]) * k).toFixed(1)} ${(mark[1] + (tag[1] - mark[1]) * k).toFixed(1)}`;
      });
      lines.current?.setAttribute("d", d);
    };
    const begin = () => {
      if (gone) return;
      box.dataset.story = "on";
      setBeat(0);
      if (own) first.current?.focus({ preventScroll: true });
    };
    const size = new ResizeObserver(() => s?.size());
    load()
      .then(async (m) => {
        if (gone) return;
        kit.current = m.TAGS;
        s = stage.current = new m.Stage(canvas.current!, still, place, drawn);
        await s.prepare();
        size.observe(box);
      })
      .catch(() => setFlat(true))
      .finally(begin);
    return () => {
      gone = true;
      size.disconnect();
      s?.dispose();
      stage.current = null;
      delete box.dataset.story;
    };
  }, [hero, still, own]);

  useEffect(() => {
    if (beat >= 0) stage.current?.go(beat);
  }, [beat]);
  useEffect(() => stage.current?.pause(paused), [paused]);
  // out of sight it does not go on
  useEffect(() => {
    const eye = new IntersectionObserver((e) => !e[0].isIntersecting && setPaused(true));
    if (hero.current) eye.observe(hero.current);
    return () => eye.disconnect();
  }, [hero]);

  const leave = useCallback(() => {
    if (leaving) return;
    setLeaving(true);
    hero.current!.dataset.story = "out";
    Promise.race([stage.current?.leave() ?? null, new Promise((r) => setTimeout(r, still || !stage.current ? 500 : 1700))]).then(onDone);
  }, [leaving, hero, onDone, still]);
  const next = useCallback(() => {
    setPaused(false);
    if (beat + 1 < BEATS.length) setBeat(beat + 1);
    else leave();
  }, [beat, leave]);
  /** its time is over; where drawing is slow, the scene is seen to its end all the same */
  const over = useCallback(() => {
    if (stage.current && !stage.current.stands) late.current = setTimeout(over, 120);
    else next();
  }, [next]);
  useEffect(() => () => clearTimeout(late.current), [beat]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      leave();
    };
    const box = hero.current;
    box?.addEventListener("keydown", key);
    return () => box?.removeEventListener("keydown", key);
  }, [hero, leave]);

  const from = useRef<{ x: number; y: number } | null>(null);
  const down = (e: PointerEvent) => {
    from.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    stage.current?.grab(true);
  };
  const move = (e: PointerEvent) => {
    if (!from.current) return;
    stage.current?.turn((e.clientX - from.current.x) * 0.0105, (e.clientY - from.current.y) * 0.005);
    from.current = { x: e.clientX, y: e.clientY };
  };
  const up = () => {
    from.current = null;
    stage.current?.grab(false);
  };

  const b = BEATS[Math.max(0, beat)];
  const ratio = beat < 0 ? undefined : beat === 0 ? 0 : beat === 1 || beat === 3 ? 0.4 : 1;
  return (
    <>
      <section className="story-card lens" aria-label={T.name[L]} data-beat={beat} data-out={leaving || beat < 0 || undefined}>
        <div aria-live="polite" key={beat}>
          <h2>{b[L][0]}</h2>
          <p>{b[L][1]}</p>
        </div>
      </section>
      {hero.current &&
        createPortal(
          <div className="story-stage" data-beat={beat} data-lit={(beat === 2 || beat === 4) && !leaving ? "" : undefined}>
            <i aria-hidden />
            <canvas ref={canvas} aria-hidden />
            {flat && <LabJar size="" charge={ratio} className="story-flat" />}
            <div ref={aim} className="story-aim" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
            <svg aria-hidden>
              <path ref={lines} />
            </svg>
            <div ref={tags} aria-hidden>
              {TAGS.map((t) => (
                <span key={t.en} className="story-tag" style={{ opacity: 0, visibility: "hidden" }}>
                  <b>{t[L]}</b>
                  {t.sub && <bdi dir="ltr">{t.sub}</bdi>}
                </span>
              ))}
            </div>
          </div>,
          hero.current,
        )}
      {under.current &&
        createPortal(
          <div className="story-keys" role="group" aria-label={T.name[L]} data-out={leaving || beat < 0 || undefined}>
            <span className="story-bars" role="img" aria-label={T.step[L](Math.max(0, beat) + 1)}>
              {BEATS.map((x, k) => (
                <i key={k} data-was={k < beat || undefined}>
                  {k === beat && <b key={beat} style={{ "--for": `${x.s}s`, animationPlayState: paused ? "paused" : "running" } as CSSProperties} data-still={still || undefined} onAnimationEnd={still ? undefined : over} />}
                </i>
              ))}
            </span>
            {!still && (
              <button ref={first} className="round" data-story-pause aria-label={(paused ? T.go : T.stop)[L]} onClick={() => setPaused(!paused)}>
                <Sign solid d={paused ? "M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2Z" : "M7 5h3.4v14H7zM13.6 5H17v14h-3.4z"} />
              </button>
            )}
            <button ref={still ? first : undefined} className="round" data-story-next aria-label={T.next[L]} onClick={next}>
              <span className="rtl:rotate-180">
                <Sign d="M9 5l7 7-7 7" />
              </span>
            </button>
            <button className="round" data-story-end aria-label={T.end[L]} onClick={leave}>
              <Sign d="M6 6l12 12M18 6 6 18" />
            </button>
          </div>,
          under.current,
        )}
    </>
  );
}
