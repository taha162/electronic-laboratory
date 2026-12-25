"use client";
/** What the first page of a wide screen shows below the bench: what is in the lab, how one works in it, and the way in once more. */
import { useEffect, useRef } from "react";
import { useBench } from "@/store/bench";
import { Duo, Mascot, On } from "./kit";
import { LabJar, LabMark } from "./Logo";

const T = {
  same: { ar: "أجهزتك نفسها", en: "The same instruments" },
  sameSub: { ar: "لوحات KL وراسم الإشارة والملتيميتر كما هي في القاعة.", en: "The KL boards, the oscilloscope and the multimeters as they stand in the lab." },
  own: { ar: "قراءة من دائرتك", en: "Readings from your circuit" },
  ownSub: { ar: "كل رقم يُحسب من توصيلك أنت، لا من جدول جاهز.", en: "Every figure is computed from your own wiring, not taken from a table." },
  dc: { ar: "الخرج المستمر", en: "DC output" },
  in: { ar: "داخل القطعة", en: "Inside the part" },
  inSub: { ar: "افتح الدايود وشاهد متى يمرّر ومتى يمنع.", en: "Open the diode and see when it conducts and when it blocks." },
  way: { ar: "من التوصيل إلى النتيجة", en: "From wiring to result" },
  close: { ar: "الطاولة جاهزة", en: "The bench is ready" },
  closeSub: { ar: "ابدأ بالتجربة الأولى، وكل ما تعمله يبقى محفوظًا في متصفحك.", en: "Start with the first experiment. Everything you do stays in your browser." },
  enter: { ar: "ادخل المختبر", en: "Enter the lab" },
  by: { ar: "برمجة وتطوير:", en: "Designed and built by" },
  name: { ar: "المهندس طه", en: "Eng. Taha" },
};
const STEPS = [
  { ar: ["توقّع", "اكتب القيمة التي تنتظرها قبل أن توصّل."], en: ["Predict", "Write down the value you expect before you wire."] },
  { ar: ["وصّل", "سلك واحد في كل مرة، من أ إلى ب."], en: ["Wire", "One cord at a time, from A to B."] },
  { ar: ["قِس", "اقرأ الملتيميتر وراسم الإشارة."], en: ["Measure", "Read the multimeter and the oscilloscope."] },
  { ar: ["حلّل", "قارن قراءتك بالنظرية."], en: ["Analyze", "Compare your reading with theory."] },
];

export function Landing({ ready, enter }: { ready: boolean; enter: () => void }) {
  const L = useBench((s) => s.lang) === "ar" ? "ar" : "en";
  const box = useRef<HTMLDivElement>(null);
  // each part arrives when it is scrolled to
  useEffect(() => {
    const seen = new IntersectionObserver((l) => l.forEach((e) => e.isIntersecting && (e.target.setAttribute("data-seen", ""), seen.unobserve(e.target))), { threshold: 0.18 });
    box.current?.querySelectorAll("[data-arrive]").forEach((e) => seen.observe(e));
    return () => seen.disconnect();
  }, []);
  const go = (
    <button className="cta !px-9" aria-disabled={!ready} style={ready ? undefined : { opacity: 0.6 }} onClick={() => ready && enter()}>
      {T.enter[L]} <On />
    </button>
  );
  return (
    <div ref={box} className="land">
      <section className="land-three">
        <article className="land-card" data-arrive style={{ "--hue": "var(--c-yellow)" } as React.CSSProperties}>
          <h2>{T.same[L]}</h2>
          <p>{T.sameSub[L]}</p>
          <img className="land-bench" src="/art/bench.webp" alt="" loading="lazy" />
        </article>
        <article className="land-card" data-arrive style={{ "--hue": "var(--c-blue)" } as React.CSSProperties}>
          <h2>{T.own[L]}</h2>
          <p>{T.ownSub[L]}</p>
          <span className="land-value">
            <small>{T.dc[L]}</small>
            <b dir="ltr">
              3.714 <i>V</i>
            </b>
          </span>
          <span aria-hidden className="land-wave" dir="ltr">
            {Array.from({ length: 34 }, (_, k) => {
              const h = Math.sin(((k % 17) / 8.5) * Math.PI);
              return <i key={k} style={{ "--h": Math.max(0, h).toFixed(3), "--k": k } as React.CSSProperties} data-off={h < 0.06 || undefined} />;
            })}
          </span>
        </article>
        <article className="land-card" data-arrive style={{ "--hue": "var(--c-lavender)" } as React.CSSProperties}>
          <h2>{T.in[L]}</h2>
          <p>{T.inSub[L]}</p>
          <img className="land-diode" src="/art/diode.webp" alt="" loading="lazy" />
        </article>
      </section>

      <section className="land-way" data-arrive>
        {/* the cord that runs into the robot */}
        <svg aria-hidden viewBox="0 0 1456 620" preserveAspectRatio="none" className="land-cord">
          <defs>
            <linearGradient id="land-cord" x1="1" x2="0">
              <stop offset="0" stopColor="#ff7436" />
              <stop offset="0.4" stopColor="#ee3a2c" />
              <stop offset="1" stopColor="#c4161a" />
            </linearGradient>
          </defs>
          {[
            ["url(#land-cord)", 44, 0],
            ["rgb(255 255 255 / .38)", 7, -9],
          ].map(([c, w, y]) => (
            <path key={c as string} pathLength={1} d="M1480 40C1290 20 1240 160 1000 166S700 44 540 46 226 176 330 330" fill="none" stroke={c as string} strokeWidth={w as number} strokeLinecap="round" transform={`translate(0 ${y})`} />
          ))}
        </svg>
        <Mascot pose="point" alive className="land-bot" />
        <Duo as="h2" first={L === "ar" ? 2 : 2} className="land-title [&>i]:block">
          {T.way[L]}
        </Duo>
        <ol className="land-steps">
          {STEPS.map((s, k) => (
            <li key={k}>
              <b>{k + 1}</b>
              <h3>{s[L][0]}</h3>
              <p>{s[L][1]}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="land-close" data-arrive>
        <LabJar size="13rem" charge={ready ? 1 : 0.4} className="land-jar" />
        <span className="flex-1 text-start">
          <h2 className="text-[2.3rem] font-bold leading-tight">{T.close[L]}</h2>
          <p className="mt-1.5 text-[1.0625rem] text-ink2">{T.closeSub[L]}</p>
        </span>
        {go}
      </section>
      <footer className="land-foot">
        <span className="flex items-center gap-3">
          <LabMark size={34} /> {T.by[L]} <b>{T.name[L]}</b>
        </span>
        <a href="https://instagram.com/tjd_162" target="_blank" rel="noopener noreferrer" dir="ltr">
          @tjd_162
        </a>
      </footer>
    </div>
  );
}
