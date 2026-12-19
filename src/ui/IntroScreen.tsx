"use client";
import { useEffect, useRef, useState } from "react";
import { useBench } from "@/store/bench";
import { useLoad } from "./loadProgress";
import { useUi } from "./uiState";
import { sfx } from "@/audio/audio";

/** once entered, reloads in the same tab go straight to the bench */
export const ENTERED_KEY = "mosul-elab-entered";

const TXT = {
  uni: { ar: "جامعة الموصل · كلية الهندسة", en: "University of Mosul · College of Engineering" },
  title: { ar: "مختبر الدوائر الإلكترونية", en: "Electronic Circuits Laboratory" },
  purpose: {
    ar: "منضدة المختبر نفسها على شاشتك: لوحات KL ومصادر التغذية وراسم الإشارة والمقاييس. توصّل دوائر التجارب بالأسلاك وتقيسها وتملأ جداولها كما تفعل في المختبر.",
    en: "The lab bench itself on your screen: the KL boards, supplies, scope and meters. Wire each experiment's circuits, measure them and fill in their tables as you would in the lab.",
  },
  f1: { ar: "٧ تجارب", en: "7 experiments" },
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
};

function Screw({ className }: { className: string }) {
  return <span className={`screw absolute ${className}`} aria-hidden />;
}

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
export function IntroScreen() {
  const lang = useBench((s) => s.lang);
  const ready = useUi((s) => s.ready);
  const [shown, setShown] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const t0 = useRef(typeof performance !== "undefined" ? performance.now() : 0);
  const L = lang === "ar" ? "ar" : "en";

  // smooth the progress; while the engine code downloads, creep towards 28 %
  useEffect(() => {
    let raf = 0;
    const tick = () => {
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
    setTimeout(() => setGone(true), 600);
  };

  // already entered in this tab: open the bench by itself as soon as it is ready
  useEffect(() => {
    if (!ready) return;
    let again = false;
    try {
      again = sessionStorage.getItem(ENTERED_KEY) === "1";
    } catch {}
    if (again) {
      setLeaving(true);
      const id = setTimeout(() => setGone(true), 600);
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
      className="absolute inset-0 z-50 grid place-items-center overflow-hidden p-3 transition-opacity duration-500"
      style={{
        opacity: leaving ? 0 : 1,
        pointerEvents: leaving ? "none" : "auto",
        background: "radial-gradient(ellipse at 50% 35%, #26302f 0%, #1a2023 55%, #121618 100%)",
      }}
      dir={L === "ar" ? "rtl" : "ltr"}
    >
      {/* bench mat grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{ backgroundImage: "linear-gradient(#cfe 1px, transparent 1px), linear-gradient(90deg, #cfe 1px, transparent 1px)", backgroundSize: "28px 28px" }}
      />

      <section className="enamel relative w-[min(100%,31rem)] rounded-lg px-5 pb-5 pt-6 sm:px-7">
        <Screw className="start-2 top-2" />
        <Screw className="end-2 top-2" />
        <Screw className="bottom-2 start-2" />
        <Screw className="bottom-2 end-2" />

        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] font-medium text-black/55">{TXT.uni[L]}</span>
          <button
            className="rounded border border-black/25 px-2 py-0.5 text-[11px] font-semibold text-black/70 hover:bg-black/5"
            onClick={() => useBench.getState().setLang(L === "ar" ? "en" : "ar")}
          >
            {L === "ar" ? "EN" : "عربي"}
          </button>
        </div>

        <h1 className="mt-2 text-[1.6rem] font-bold italic leading-[1.15] tracking-tight sm:text-[1.85rem]">{TXT.title[L]}</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-black/70">{TXT.purpose[L]}</p>

        {/* scope window: also the progress meter */}
        <div className="mt-4 overflow-hidden rounded-md border-[3px] border-[#2b3135] bg-[#05080a] shadow-[inset_0_2px_6px_rgba(0,0,0,0.8)]" dir="ltr">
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
              {ready ? "READY" : `${pct}%`}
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
            <div key={a.en} className="rounded border border-black/45 px-1 py-2">
              <div className="text-[12.5px] font-bold leading-tight">{a[L]}</div>
              <div className="mt-0.5 text-[10.5px] leading-tight text-black/55">
                {b[L]}
              </div>
            </div>
          ))}
        </div>

        {/* developer */}
        <div className="mt-4 flex items-center gap-3 border-t border-dashed border-black/30 pt-3.5">
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-medium text-black/50">{TXT.dev[L]}</div>
            <div className="text-[15px] font-bold leading-tight">{TXT.name[L]}</div>
            <p className="mt-0.5 text-[11.5px] leading-snug text-black/60">{TXT.bio[L]}</p>
          </div>
          <a
            href="https://instagram.com/tjd_162"
            target="_blank"
            rel="noopener noreferrer"
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-black/30 px-2.5 py-1.5 font-mono text-[12px] font-medium text-black/75 hover:bg-black/5"
            dir="ltr"
          >
            <InstagramGlyph />
            @tjd_162
          </a>
        </div>

        {/* the key into the lab: fills while the bench loads */}
        <button
          onClick={enter}
          disabled={!ready}
          className="relative mt-4 block h-12 w-full overflow-hidden rounded-md text-[15px] font-bold text-[#1c1a14] transition-transform active:translate-y-px disabled:cursor-wait"
          style={{
            background: ready ? "linear-gradient(180deg,#e2bd65,#c89a3c)" : "#c9c4b6",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.45), 0 0 0 1px rgba(0,0,0,0.45), 0 3px 0 #6d5628",
          }}
        >
          {!ready && <span className="absolute inset-y-0 start-0 bg-[#d8b25a]/70 transition-[width] duration-300" style={{ width: `${pct}%` }} />}
          <span className="relative">{ready ? TXT.enter[L] : `${TXT.loading[L]} · ${pct}%`}</span>
        </button>
      </section>
    </div>
  );
}
