"use client";
import { useEffect, useRef, useState } from "react";
import { useBench } from "@/store/bench";
import { EXPERIMENTS } from "@/lab/experiments";
import { useLoad } from "./loadProgress";
import { useUi } from "./uiState";
import { sfx } from "@/audio/audio";
import { LabMark } from "./TopBar";

/** once entered, reloads in the same tab go straight to the bench */
export const ENTERED_KEY = "mosul-elab-entered";

const TXT = {
  uni: { ar: "جامعة الموصل · كلية الهندسة", en: "University of Mosul · College of Engineering" },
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
  loading: { ar: "يجري تجهيز المختبر", en: "Preparing the bench" },
  failed: { ar: "تعذر تنزيل طاولة المختبر. تحقق من الاتصال بالإنترنت ثم أعد المحاولة.", en: "The bench could not be downloaded. Check the internet connection, then try again." },
  again: { ar: "إعادة المحاولة", en: "Try again" },
};

function InstagramGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" />
    </svg>
  );
}

/**
 * The first page: what the lab is, who made it, and the key into the bench.
 * It doubles as the loading curtain: the scope window traces the real load progress
 * and the key unlocks once the bench is drawn.
 */
const entered = () => {
  try {
    return sessionStorage.getItem(ENTERED_KEY) === "1";
  } catch {
    return false;
  }
};

export function IntroScreen({ onLeave, onGone }: { /** the bench behind it may be used again */ onLeave: (again: boolean) => void; onGone: (again: boolean) => void }) {
  const lang = useBench((s) => s.lang);
  const ready = useUi((s) => s.ready);
  const retry = useLoad((s) => s.retry);
  const [shown, setShown] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const key = useRef<HTMLButtonElement>(null);
  // a dialog: the keyboard starts at the one thing to press, and everything behind it is inert (AppShell)
  // Entered before in this tab, it leaves by itself and asks for nothing
  useEffect(() => {
    if (!entered()) key.current?.focus({ preventScroll: true });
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

  const enter = () => {
    if (!ready || leaving) return;
    try {
      sessionStorage.setItem(ENTERED_KEY, "1");
    } catch {}
    sfx("tick");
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

  // the scope window: one sine that is drawn as far as the loading has got
  const W = 300,
    H = 64;
  let d = "";
  const span = ready ? 1 : shown / 100;
  const n = Math.max(2, Math.round(span * 150));
  for (let i = 0; i <= n; i++) {
    const x = (i / 150) * W;
    const y = H / 2 - Math.sin((i / 150) * Math.PI * 5) * (H * 0.3);
    d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)} `;
  }

  return (
    <div
      role="dialog"
      inert={leaving}
      aria-modal="true"
      aria-labelledby="intro-title"
      className="absolute inset-0 z-50 grid place-items-center overflow-hidden p-3 transition-opacity duration-500"
      style={{
        opacity: leaving ? 0 : 1,
        pointerEvents: leaving ? "none" : "auto",
        background: "radial-gradient(ellipse at 50% 30%, var(--table-a) 0%, var(--table-b) 60%, var(--table-c) 100%)",
      }}
      dir={L === "ar" ? "rtl" : "ltr"}
    >
      {/* graph-paper bench */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{ backgroundImage: "linear-gradient(var(--color-edge) 1px, transparent 1px), linear-gradient(90deg, var(--color-edge) 1px, transparent 1px)", backgroundSize: "24px 24px" }}
      />

      <section className="glass relative w-[min(100%,31rem)] rounded-[1.5rem] px-5 pb-5 pt-5 sm:px-7 sm:pt-6">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-[.6875rem] font-medium text-[var(--color-mute)]">
            <LabMark size={24} />
            {TXT.uni[L]}
          </span>
          <button
            lang={L === "ar" ? "en" : "ar"}
            aria-label={L === "ar" ? "English" : "العربية"}
            className="tap rounded-full bg-[var(--color-wash)] px-2.5 py-1 text-[.6875rem] font-semibold text-[var(--color-ink)] hover:bg-wash2"
            onClick={() => useBench.getState().setLang(L === "ar" ? "en" : "ar")}
          >
            {L === "ar" ? "EN" : "عربي"}
          </button>
        </div>

        <h1 id="intro-title" className="mt-3 text-[1.55rem] font-bold leading-[1.2] tracking-tight sm:text-[1.8rem]">{TXT.title[L]}</h1>
        <p className="mt-2 text-[.8125rem] leading-relaxed text-ink2">{TXT.purpose[L]}</p>

        {/* scope window: also the progress meter */}
        <div className="lcd mt-4 overflow-hidden rounded-xl p-1" dir="ltr">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`${pct}%`}>
            {Array.from({ length: 11 }).map((_, i) => (
              <line key={`v${i}`} x1={(i * W) / 10} x2={(i * W) / 10} y1={0} y2={H} stroke="rgba(160,175,170,0.16)" strokeDasharray="1 3" />
            ))}
            {Array.from({ length: 5 }).map((_, i) => (
              <line key={`h${i}`} x1={0} x2={W} y1={(i * H) / 4} y2={(i * H) / 4} stroke="rgba(160,175,170,0.16)" strokeDasharray="1 3" />
            ))}
            <path d={d} fill="none" stroke="#f7e521" strokeWidth="1.8" strokeLinejoin="round" style={{ filter: "drop-shadow(0 0 3px rgba(247,229,33,0.6))" }} />
            <text x={6} y={12} fill="#f7e521" fontSize="9" fontFamily="var(--font-mono)">
              CH1
            </text>
            <text x={W - 6} y={12} textAnchor="end" fill="#58e08e" fontSize="9" fontFamily="var(--font-mono)">
              {ready ? (L === "ar" ? "جاهز" : "READY") : `${pct}%`}
            </text>
          </svg>
        </div>

        {/* what it holds, silkscreened like the trainer's sections */}
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {(
            [
              [TXT.f1, TXT.f1s],
              [TXT.f2, TXT.f2s],
              [TXT.f3, TXT.f3s],
            ] as const
          ).map(([a, b]) => (
            <div key={a.en} className="rounded-xl bg-[var(--color-wash)] px-1 py-2.5">
              <div className="text-[.78125rem] font-bold leading-tight">{a[L]}</div>
              <div className="mt-0.5 text-[.6875rem] leading-tight text-[var(--color-mute)]">
                {b[L]}
              </div>
            </div>
          ))}
        </div>

        {/* developer */}
        <div className="mt-4 flex items-center gap-3 border-t border-[var(--color-edge)] pt-3.5">
          <div className="min-w-0 flex-1">
            <div className="text-[.6875rem] font-medium text-[var(--color-mute)]">{TXT.dev[L]}</div>
            <div className="text-[.9375rem] font-bold leading-tight">{TXT.name[L]}</div>
            <p className="mt-0.5 text-[.71875rem] leading-snug text-[var(--color-mute)]">{TXT.bio[L]}</p>
          </div>
          <a
            href="https://instagram.com/tjd_162"
            target="_blank"
            rel="noopener noreferrer"
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-wash)] px-3 py-1.5 tap font-mono text-[.75rem] font-medium text-[var(--color-ink)] hover:bg-wash2"
            dir="ltr"
          >
            <InstagramGlyph />
            @tjd_162
          </a>
        </div>

        {/* the key into the lab: fills while the bench loads */}
        {retry && (
          <p role="alert" data-load-failed className="mt-4 rounded-xl bg-[var(--color-bad)]/10 px-3 py-2 text-[.78125rem] leading-relaxed text-bad-ink">
            {TXT.failed[L]}
          </p>
        )}
        <button
          ref={key}
          data-enter
          onClick={retry ?? enter}
          aria-disabled={!ready && !retry}
          className={`relative mt-4 block h-12 w-full overflow-hidden rounded-xl text-[.9375rem] font-semibold transition-transform active:scale-[0.98] aria-disabled:cursor-wait ${ready || retry ? "bg-[var(--color-accent)] text-white shadow-[0_6px_16px_rgba(28,95,212,0.3)]" : "bg-[var(--color-wash)] text-[var(--color-ink)]"}`}
        >
          {!ready && !retry && <span className="absolute inset-y-0 start-0 bg-[var(--color-accent)]/15 transition-[width] duration-300" style={{ width: `${pct}%` }} />}
          <span className="relative">{retry ? TXT.again[L] : ready ? TXT.enter[L] : `${TXT.loading[L]} · ${pct}%`}</span>
        </button>
      </section>
    </div>
  );
}
