"use client";
/** What the first page shows below the bench: what is in the lab, how one works in it, and the way in once more. */
import { useEffect, useRef } from "react";
import { useBench } from "@/store/bench";
import { Mascot, On } from "./kit";
import { LabMark } from "./Logo";
import { Shelf } from "./Part3D";

const T = {
  same: { ar: "أجهزتك نفسها", en: "The same instruments" },
  sameSub: { ar: "لوحات KL وراسم الإشارة والملتيميتر كما هي في القاعة.", en: "The KL boards, the oscilloscope and the multimeters as they stand in the lab." },
  own: { ar: "قراءة من دائرتك", en: "Readings from your circuit" },
  ownSub: { ar: "كل رقم يُحسب من توصيلك أنت، لا من جدول جاهز.", en: "Every figure is computed from your own wiring, not taken from a table." },
  dc: { ar: "الخرج المستمر", en: "DC output" },
  in: { ar: "داخل القطعة", en: "Inside the part" },
  inSub: { ar: "افتح الدايود وشاهد متى يمرّر ومتى يمنع. ثم بقية القطع.", en: "Open the diode and see when it conducts and when it blocks. Then the other parts." },
  way: { ar: ["من التوصيل", "إلى النتيجة"], en: ["From wiring", "to result"] },
  close: { ar: "الطاولة جاهزة", en: "The bench is ready" },
  closeSub: { ar: "ابدأ بمقوم نصف الموجة، أربع وصلات فقط.", en: "Start with the half-wave rectifier: only four connections." },
  enter: { ar: "ادخل المختبر", en: "Enter the lab" },
  by: { ar: "برمجة وتطوير:", en: "Designed and built by" },
  name: { ar: "المهندس طه", en: "Eng. Taha" },
};
const STEPS = [
  { ar: ["توقّع", "اختر القيمة التي تنتظرها."], en: ["Predict", "Choose the value you expect."] },
  { ar: ["وصّل", "سلك واحد في كل مرة، من أ إلى ب."], en: ["Wire", "One cord at a time, from A to B."] },
  { ar: ["قِس", "اقرأ الملتيميتر وراسم الإشارة."], en: ["Measure", "Read the multimeter and the oscilloscope."] },
  { ar: ["حلّل", "قارن بالنظرية ثم اختم الدائرة."], en: ["Analyze", "Compare with theory, then stamp the circuit."] },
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
        <article className="land-card land-inside" data-arrive style={{ "--hue": "var(--c-lavender)" } as React.CSSProperties}>
          <h2>{T.in[L]}</h2>
          <p>{T.inSub[L]}</p>
          <Shelf />
        </article>
      </section>

      <section className="land-way" data-arrive>
        {/* the cord that runs into the robot: a flat drawing for a wide screen, a tall one for a phone */}
        {(
          [
            ["wide", 1500, 480, "M1530 8C1300 -30 1200 124 1020 124S760 23 558 23S285 60 285 186C285 214 293 236 306 262", 46],
            ["tall", 390, 330, "M420 18C330 -14 310 92 232 84S128 8 74 34S42 128 74 196", 24],
          ] as const
        ).map(([kind, W, H, d, w]) => (
          <svg key={kind} aria-hidden viewBox={`0 0 ${W} ${H}`} className={`land-cord ${kind}`}>
            <defs>
              <linearGradient id={`cord-${kind}`} x1="1" x2="0">
                <stop offset="0" stopColor="#ff7a3c" />
                <stop offset="0.42" stopColor="#ee3a2c" />
                <stop offset="1" stopColor="#c81a14" />
              </linearGradient>
            </defs>
            <path pathLength={1} d={d} fill="none" stroke={`url(#cord-${kind})`} strokeWidth={w} strokeLinecap="round" />
            <path pathLength={1} d={d} fill="none" stroke="rgb(255 255 255 / .36)" strokeWidth={w * 0.15} strokeLinecap="round" transform={`translate(0 ${-w * 0.22})`} />
          </svg>
        ))}
        <Mascot pose="point" alive className="land-bot" />
        <h2 className="land-title">
          <span>{T.way[L][0]} </span>
          <b>{T.way[L][1]}</b>
        </h2>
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
        <span className="min-w-0">
          <h2>{T.close[L]}</h2>
          <p>{T.closeSub[L]}</p>
        </span>
        {go}
      </section>
      <footer className="land-foot">
        <span className="flex items-center gap-3">
          <LabMark size={34} /> {T.by[L]} <b>{T.name[L]}</b>
        </span>
        <a href="https://instagram.com/tjd_162" target="_blank" rel="noopener noreferrer" dir="ltr" className="flex min-h-11 items-center">
          @tjd_162
        </a>
      </footer>
    </div>
  );
}
