"use client";
import { useEffect, useRef, useState } from "react";
import { useBench, type PanelId } from "@/store/bench";
import { EXPERIMENTS } from "@/lab/experiments";
import { sfx } from "@/audio/audio";
import { Duo, Mascot, On, Slide } from "./kit";
import { useLoad } from "./loadProgress";
import { LabJar, LabMark } from "./Logo";
import { part } from "./part";
import { startTour } from "./tourStore";
import { useUi } from "./uiState";

/** once entered, reloads in the same tab go straight to the bench */
export const ENTERED_KEY = "mosul-elab-entered";
// what a wide screen shows further down is fetched for wide screens only
const Landing = part(() => import("./Landing").then((m) => m.Landing));

const TXT = {
  title: { ar: "مختبر الدوائر الإلكترونية", en: "Electronic Circuits Laboratory" },
  purpose: {
    ar: "منضدة المختبر نفسها على شاشتك: لوحات KL ومصادر التغذية وراسم الإشارة والمقاييس. توصّل دوائر التجارب بالأسلاك وتقيسها وتملأ جداولها كما تفعل في المختبر.",
    en: "The lab bench itself on your screen: the KL boards, supplies, scope and meters. Wire each experiment's circuits, measure them and fill in their tables as you would in the lab.",
  },
  f1: { ar: `${EXPERIMENTS.length} تجارب`, en: `${EXPERIMENTS.length} experiments` },
  f1s: { ar: "بخطواتها وجداولها", en: "steps and tables" },
  f2: { ar: "محاكاة حقيقية", en: "Real simulation" },
  f2s: { ar: "كل قراءة من دائرتك", en: "every reading is computed" },
  f3: { ar: "أجهزة المختبر", en: "The lab's instruments" },
  f3s: { ar: "لوحات KL والراسم", en: "KL boards, scope, meters" },
  dev: { ar: "التطوير", en: "Developed by" },
  name: { ar: "المهندس طه", en: "Eng. Taha" },
  bio: {
    ar: "مهندس ومطوّر، بنى هذا المختبر ليتدرّب الطلبة على تجاربهم قبل الجلسة وبعدها.",
    en: "Engineer and developer; built this lab so students can practise their experiments before and after the session.",
  },
  enter: { ar: "ادخل المختبر", en: "Enter the lab" },
  tour: { ar: "جولة في دقيقتين", en: "A two-minute tour" },
  loading: { ar: "يجري تجهيز المختبر", en: "Preparing the bench" },
  failed: { ar: "تعذر تنزيل طاولة المختبر. تحقق من الاتصال بالإنترنت ثم أعد المحاولة.", en: "The bench could not be downloaded. Check the internet connection, then try again." },
  again: { ar: "إعادة المحاولة", en: "Try again" },
  places: { ar: "أقسام المختبر", en: "The lab" },
};
const DOORS: { to: PanelId; ar: string; en: string }[] = [
  { to: "experiment", ar: "التجارب", en: "Experiments" },
  { to: "dmm", ar: "الأجهزة", en: "Instruments" },
  { to: "design", ar: "صمّم دائرة", en: "Design a circuit" },
  { to: "help", ar: "المساعدة", en: "Help" },
];

function InstagramGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" />
    </svg>
  );
}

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
  const [wide, setWide] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // a dialog: the keyboard starts at the one thing to press, and everything behind it is inert (AppShell)
  // Entered before in this tab, it leaves by itself and asks for nothing
  useEffect(() => {
    if (!entered()) box.current?.querySelector<HTMLElement>("[data-enter]")?.focus({ preventScroll: true });
    setWide(!entered() && matchMedia("(min-width: 768px) and (min-height: 520px)").matches);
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

  if (gone) return null;
  const pct = ready ? 100 : Math.min(99, Math.round(shown));
  const door = (to: PanelId) =>
    enter(() => {
      if (to === "experiment") useUi.setState({ expList: true });
      useBench.setState({ panel: to });
    });

  return (
    <div ref={box} role="dialog" inert={leaving} aria-modal="true" aria-labelledby="intro-title" data-leaving={leaving || undefined} className="intro ground scroll-thin" dir={L === "ar" ? "rtl" : "ltr"}>
      <section className="intro-hero">
        <div aria-hidden className="intro-room" />
        <header className="intro-bar">
          <span className="flex min-w-0 items-center gap-3">
            <LabMark size={46} charge={pct / 100} />
            <Duo className="min-w-0 text-[.9375rem] leading-tight sm:text-[1.0625rem]">{TXT.title[L]}</Duo>
          </span>
          <nav aria-label={TXT.places[L]} className="intro-nav">
            {DOORS.map((d) => (
              <button key={d.to} aria-disabled={!ready} onClick={() => door(d.to)}>
                {d[L]}
              </button>
            ))}
          </nav>
          <button lang={L === "ar" ? "en" : "ar"} aria-label={L === "ar" ? "English" : "العربية"} className="round pill-key" onClick={() => useBench.getState().setLang(L === "ar" ? "en" : "ar")}>
            {L === "ar" ? "English" : "عربي"}
          </button>
        </header>

        <div aria-hidden className="intro-stage">
          {/* the jar stands on the trainer, and the rod goes in as the loading gets on */}
          <div className="intro-bench">
            <img src="/art/bench.webp" alt="" draggable={false} />
            <LabJar className="intro-jar" charge={pct / 100} size="var(--jar)" />
          </div>
          <Mascot pose="hello" alive className="intro-bot" />
        </div>

        <div className="intro-words">
          <span aria-hidden className="handle intro-handle" />
          <Duo as="h1" id="intro-title" className="intro-title">
            {TXT.title[L]}
          </Duo>
          <p className="intro-purpose">{TXT.purpose[L]}</p>
          <dl className="intro-facts">
            {(
              [
                [TXT.f1, TXT.f1s],
                [TXT.f2, TXT.f2s],
                [TXT.f3, TXT.f3s],
              ] as const
            ).map(([a, b]) => (
              <div key={a.en}>
                <dt>{a[L]}</dt>
                <dd>{b[L]}</dd>
              </div>
            ))}
          </dl>
          {retry && (
            <p role="alert" data-load-failed className="mb-3 rounded-2xl bg-[var(--color-bad)]/10 px-4 py-2.5 text-[.8125rem] leading-relaxed text-bad-ink">
              {TXT.failed[L]}
            </p>
          )}
          <div className="intro-dev">
            <span className="min-w-0">
              <span className="block">
                {TXT.dev[L]}: <b>{TXT.name[L]}</b>
              </span>
              <span className="mt-0.5 block text-[.71875rem] leading-snug text-[var(--color-mute)]">{TXT.bio[L]}</span>
            </span>
            <a href="https://instagram.com/tjd_162" target="_blank" rel="noopener noreferrer" className="tap flex shrink-0 items-center gap-1.5 rounded-full px-2 font-mono text-[.8125rem] text-ink2 hover:text-ink" dir="ltr">
              <InstagramGlyph />
              @tjd_162
            </a>
          </div>
          <div className="intro-keys">
            {/* the tour enters the lab too; the key itself stays the last one */}
            <button className="intro-tour round pill-key" aria-disabled={!ready} onClick={() => enter(startTour)}>
              {TXT.tour[L]}
            </button>
            <Slide data-enter="" className="enter" aria-disabled={!ready && !retry} go={retry ?? (() => enter())}>
              {retry ? TXT.again[L] : ready ? TXT.enter[L] : `${TXT.loading[L]} · ${pct}%`}
              {ready && <On />}
            </Slide>
          </div>
        </div>
      </section>
      {wide && <Landing ready={ready} enter={() => enter()} />}
    </div>
  );
}
