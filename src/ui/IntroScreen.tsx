"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useBench, type PanelId } from "@/store/bench";
import { EXPERIMENTS } from "@/lab/experiments";
import { sfx } from "@/audio/audio";
import { Mascot, On } from "./kit";
import { useLoad } from "./loadProgress";
import { Wordmark } from "./Logo";
import { part } from "./part";
import { startTour } from "./tourStore";
import { useUi } from "./uiState";

/** once entered, reloads in the same tab go straight to the bench */
export const ENTERED_KEY = "mosul-elab-entered";
const Landing = part(() => import("./Landing").then((m) => m.Landing));
const Story = part(() => import("./Story").then((m) => m.Story));
/** the story has been shown on this device: it does not begin by itself again */
const TOLD_KEY = "mosul-elab-story";
/** this long after the bench is ready, if nothing has been touched, ms */
const TELL_AFTER = 2600;

/** the circuits of all the experiments; tests/content.test.ts counts them */
export const CIRCUITS = 48;
const TXT = {
  title: { ar: ["مختبر", "الدوائر", "الإلكترونية"], en: ["Electronic", "Circuits", "Laboratory"] },
  purpose: {
    ar: "طاولة المختبر نفسها على شاشتك. توصّل الأسلاك، وتقرأ الأجهزة، وتملأ جداولك.",
    en: "The lab bench itself on your screen. Wire it, read the instruments and fill in your tables.",
  },
  enter: { ar: "ادخل المختبر", en: "Enter the lab" },
  tour: { ar: "جولة في دقيقتين", en: "Two-minute tour" },
  loading: { ar: "يجري التجهيز", en: "Getting ready" },
  failed: { ar: "تعذر تنزيل طاولة المختبر. تحقق من الاتصال بالإنترنت ثم أعد المحاولة.", en: "The bench could not be downloaded. Check the internet connection, then try again." },
  again: { ar: "إعادة المحاولة", en: "Try again" },
  places: { ar: "أقسام المختبر", en: "The lab" },
  story: { ar: "قصة الشعار", en: "Our mark's story" },
};
const FACTS = [
  [EXPERIMENTS.length, "تجارب", "experiments"],
  [CIRCUITS, "دائرة", "circuits"],
  [4, "لوحات KL", "KL boards"],
] as const;
const DOORS: { to: PanelId; ar: string; en: string }[] = [
  { to: "experiment", ar: "التجارب", en: "Experiments" },
  { to: "design", ar: "صمّم دائرة", en: "Design a circuit" },
  { to: "help", ar: "المساعدة", en: "Help" },
];

/** the lab's key as a thing that hangs in the room: the rod goes in as far as the loading has got, and lights it */
function Tile({ charge }: { charge: number }) {
  return (
    <span aria-hidden className="hero-tile" data-lit={charge >= 1 || undefined} style={{ "--in": charge } as CSSProperties}>
      <i />
      {["tile", "rod", "jar", "spark"].map((n) => (
        <img key={n} src={`/art/tile-${n}.webp`} alt="" draggable={false} className={`t-${n}`} />
      ))}
    </span>
  );
}

const Play = () => (
  <svg aria-hidden viewBox="0 0 12 14" width="11" height="13" fill="currentColor">
    <path d="M1.2.6 11 6.1a1 1 0 0 1 0 1.8L1.2 13.4A.8.8 0 0 1 0 12.7V1.3A.8.8 0 0 1 1.2.6Z" />
  </svg>
);

const entered = () => {
  try {
    return sessionStorage.getItem(ENTERED_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * The first page: what the lab is, who made it, and the key into the bench. It doubles as the loading
 * curtain: the rod goes into the jar as far as the loading has got, and lights it once the bench is drawn.
 */
export function IntroScreen({ onLeave, onGone }: { /** the bench behind it may be used again */ onLeave: (again: boolean) => void; onGone: (again: boolean) => void }) {
  const lang = useBench((s) => s.lang);
  const ready = useUi((s) => s.ready);
  const retry = useLoad((s) => s.retry);
  const [shown, setShown] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const [more, setMore] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  /** the story of the mark: asked for, or begun by itself */
  const [story, setStory] = useState<"own" | "auto" | null>(null);
  const hero = useRef<HTMLElement>(null),
    under = useRef<HTMLDivElement>(null),
    teller = useRef<HTMLButtonElement>(null);
  // a dialog: the keyboard starts at the one thing to press, and everything behind it is inert (AppShell)
  // Entered before in this tab, it leaves by itself and asks for nothing
  useEffect(() => {
    if (!entered()) box.current?.querySelector<HTMLElement>("[data-enter]")?.focus({ preventScroll: true });
    setMore(!entered());
  }, []);
  const t0 = useRef(typeof performance !== "undefined" ? performance.now() : 0);
  const L = lang === "ar" ? "ar" : "en";

  // smooth the progress; while the engine code downloads, creep towards 28 %
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      // the meter stops for good once the bench is ready
      if (useUi.getState().ready) return setShown(100);
      raf = requestAnimationFrame(tick);
      const s = useLoad.getState();
      const goal = s.stage === "engine" && s.pct < 30 ? 28 * (1 - Math.exp(-(performance.now() - t0.current) / 2600)) : s.pct;
      setShown((v) => (Math.abs(goal - v) < 0.05 ? goal : v + (goal - v) * 0.12));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (ready) useLoad.getState().reach("done", 100);
  }, [ready]);

  const enter = (then?: () => void) => {
    if (!ready || leaving) return;
    try {
      sessionStorage.setItem(ENTERED_KEY, "1");
    } catch {}
    sfx("tick");
    then?.();
    setLeaving(true);
    onLeave(false);
    setTimeout(() => (setGone(true), onGone(false)), 600);
  };

  // already entered in this tab: open the bench by itself as soon as it is ready
  useEffect(() => {
    if (!ready) return;
    if (entered()) {
      setLeaving(true);
      onLeave(true);
      const id = setTimeout(() => (setGone(true), onGone(true)), 600);
      return () => clearTimeout(id);
    }
  }, [ready]);

  // The first time on a device the story begins by itself, once the bench is ready and nothing is touched.
  // Its files come before that, while the page rests
  useEffect(() => {
    if (!ready || entered()) return;
    const el = box.current!;
    let told = true;
    try {
      told = !!localStorage.getItem(TOLD_KEY);
    } catch {}
    const fetch = setTimeout(() => (Story.get(), import("@/parts3d/story")).catch(() => {}), 900);
    const begin = told || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : setTimeout(() => !document.hidden && setStory((s) => s ?? "auto"), TELL_AFTER);
    const stop = () => clearTimeout(begin);
    const on = ["pointerdown", "keydown", "wheel", "scroll"] as const;
    on.forEach((e) => el.addEventListener(e, stop, { passive: true }));
    return () => {
      clearTimeout(fetch);
      stop();
      on.forEach((e) => el.removeEventListener(e, stop));
    };
  }, [ready]);
  useEffect(() => {
    if (!story) return;
    try {
      localStorage.setItem(TOLD_KEY, "1");
    } catch {}
  }, [story]);
  const told = () => {
    // the keyboard goes back to where it came from
    const back = box.current?.querySelector(".story-keys")?.contains(document.activeElement);
    setStory(null);
    if (back) requestAnimationFrame(() => teller.current?.focus({ preventScroll: true }));
  };

  if (gone) return null;
  const pct = ready ? 100 : Math.min(99, Math.round(shown));
  const door = (to: PanelId) =>
    enter(() => {
      if (to === "experiment") useUi.setState({ expList: true });
      useBench.setState({ panel: to });
    });

  /** the circuit the page ends with: four cords */
  const begin = () => enter(() => void import("./openExperiment").then((m) => m.openHalfWave()));
  const brand = <Wordmark ar={L === "ar"} size={44} />;

  return (
    <div ref={box} role="dialog" inert={leaving} aria-modal="true" aria-labelledby="intro-title" data-leaving={leaving || undefined} className="intro scroll-thin" dir={L === "ar" ? "rtl" : "ltr"}>
      <section ref={hero} className="intro-hero">
        <div className="hero-scene">
          <Tile charge={pct / 100} />
          <Mascot pose="hello" alive className="hero-bot" />
          <button ref={teller} data-story="" className="hero-tell lens" aria-disabled={!ready} aria-busy={!!story || undefined} onClick={() => ready && setStory("own")}>
            <Play /> {TXT.story[L]}
          </button>
        </div>
        <header className="intro-bar">
          <span className="min-w-0">{brand}</span>
          <nav aria-label={TXT.places[L]} className="intro-nav">
            {DOORS.map((d) => (
              <button key={d.to} aria-disabled={!ready} onClick={() => door(d.to)}>
                {d[L]}
              </button>
            ))}
          </nav>
          <button lang={L === "ar" ? "en" : "ar"} aria-label={L === "ar" ? "English" : "العربية"} className="intro-lang" onClick={() => useBench.getState().setLang(L === "ar" ? "en" : "ar")}>
            {L === "ar" ? "English" : "عربي"}
          </button>
          <button className="intro-pill" aria-disabled={!ready} onClick={() => enter()}>
            <i aria-hidden /> {TXT.enter[L]}
          </button>
        </header>

        <div className="intro-words">
          <div className="intro-say">
            <div>
              <h1 id="intro-title" className="intro-title">
                {TXT.title[L].map((x) => (
                  <span key={x}>{x} </span>
                ))}
              </h1>
              <p className="intro-purpose">{TXT.purpose[L]}</p>
            </div>
            {story && <Story L={L} hero={hero} under={under} own={story === "own"} onDone={told} />}
          </div>
          {retry && (
            <p role="alert" data-load-failed className="mt-4 rounded-2xl bg-[var(--color-panel)] px-4 py-2.5 text-[.8125rem] leading-relaxed text-bad-ink">
              {TXT.failed[L]}
            </p>
          )}
          <div className="intro-keys">
            <button data-enter="" className="cta intro-enter" aria-disabled={!ready && !retry} style={{ "--at": pct / 100 } as CSSProperties} onClick={retry ?? (() => enter())}>
              {retry ? TXT.again[L] : ready ? TXT.enter[L] : <span>{TXT.loading[L]} · <bdi dir="ltr">{pct}%</bdi></span>}
              {ready && <On />}
            </button>
            {/* the tour enters the lab too */}
            <button className="intro-tour" aria-disabled={!ready} onClick={() => enter(startTour)}>
              <Play />
              {TXT.tour[L]}
            </button>
          </div>
          <div ref={under} className="intro-under">
            <dl className="intro-facts">
              {FACTS.map(([n, ar, en]) => (
                <div key={en}>
                  <dt>{L === "ar" ? ar : en}</dt>
                  <dd>{n}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
      {more && <Landing ready={ready} enter={begin} />}
    </div>
  );
}
