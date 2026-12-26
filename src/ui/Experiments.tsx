"use client";
/** Every experiment: a stack of cards to thumb through on a phone, a row to turn over on a wide screen. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { aidOff, boardFixed } from "@/assign/rules";
import { FREE, useBench } from "@/store/bench";
import { circuitsOf } from "@/lab/circuits";
import { effectiveStep, EXPERIMENT_BY_ID } from "@/lab/experiments";
import { getModule, MODULES } from "@/lab/modules";
import { changeBoard } from "./board";
import { openDesign } from "./design/open";
import { HuntCard, TourOffer } from "./Home";
import { useT } from "./i18n";
import { Icon } from "./icons";
import { Bar, Duo, LOOK, On, PartImg } from "./kit";
import { openExperiment } from "./openExperiment";
import { Page } from "./Page";
import { useStanding, type Standing } from "./progress";
import { Seal } from "./Seal";
import { usePhone } from "./usePhone";
import { counted, useW } from "./lab/words";

const st = () => useBench.getState();
/** what is done in each experiment, in a line; the sheet's full objective stands on its own page */
const AIM: Record<string, [en: string, ar: string]> = {
  ex1: ["Test diodes, then plot V–I for silicon and Zener.", "افحص الدايود ثم ارسم V–I للسيليكون والزينر."],
  ex2: ["Cut or shift a 10 Vp-p wave and watch it on the scope.", "اقطع موجة 10Vp-p أو أزحها، وراقبها على الراسم."],
  ex3: ["Turn 9 V AC into DC, then smooth it.", "حوّل 9V AC إلى مستمر، ثم رشّحه."],
  ex4: ["Measure IB, IC and β, and plot IC–VCE.", "قِس IB و IC و β، وارسم IC–VCE."],
  ex5: ["Set the operating point, then measure gain and phase.", "اضبط نقطة العمل، ثم قِس الكسب والطور."],
  ex6: ["Common base, a switch, and two stages in a row.", "قاعدة مشتركة، ومفتاح، ومرحلتان متتاليتان."],
  ex7: ["Measure IDSS and VGS(off), and plot both curves.", "قِس IDSS و VGS(off)، وارسم المنحنيين."],
  rc: ["Watch a 1 kHz square wave integrated and differentiated.", "شاهد موجة مربعة 1kHz بعد التكامل والتفاضل."],
};
const FILTERS = { all: () => true, begun: (e: Standing) => e.any && !e.finishedAt && e.n < e.of, done: (e: Standing) => !!e.finishedAt || e.n === e.of } as const;

/** the fault hunt, the design page and the free bench */
function Beyond({ phone }: { phone: boolean }) {
  const { t, lang } = useT();
  const { w } = useW();
  const lentOut = useBench((s) => !!s.stash || !!s.task);
  const noDesign = useBench((s) => aidOff(s, "design") || boardFixed(s));
  const board = useBench((s) => (s.owner === FREE ? s.moduleId : s.benches[FREE]?.snap.moduleId ?? s.moduleId));
  const free = (id?: string) => {
    st().openFree();
    if (id) changeBoard(id);
    st().setPanel("none");
  };
  const words = (title: string, sub: string) => (
    <span className="min-w-0 flex-1 text-start">
      <span className="block text-[1.25rem] font-bold leading-tight">{title}</span>
      <span className="mt-1 block text-[.875rem] leading-relaxed">{sub}</span>
    </span>
  );
  return (
    <>
      <h2 className="mb-3 mt-8 text-[1.6rem] font-bold">{w("beyond")}</h2>
      <div className={`grid gap-4 ${phone ? "" : "grid-cols-3"}`}>
        <HuntCard phone={phone} />
        <button className="sky-card rise" data-design="" aria-disabled={noDesign || undefined} style={noDesign ? { opacity: 0.45 } : undefined} onClick={openDesign}>
          {words(t("design"), w("designSub"))}
          <span aria-hidden className="round lit">
            <On />
          </span>
        </button>
        {!lentOut && (
          <div className="card rise flex flex-col justify-between gap-4 p-5">
            <button className="flex items-start gap-3 rounded-2xl" data-free onClick={() => free()}>
              {words(w("free"), w("freeSub"))}
              <span aria-hidden className="round">
                <On />
              </span>
            </button>
            <select className="min-h-11 w-full" data-free-board aria-label={`${w("free")}: ${w("board")}`} value={board} onChange={(e) => free(e.target.value)}>
              {MODULES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name[lang]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </>
  );
}

/** what a card says about the work done in it */
function Count({ e }: { e: Standing }) {
  const { w, ar } = useW();
  if (e.finishedAt) return <span data-exp-progress={e.exp.id}>{w(e.open ? "finishedOpen" : "finished")}</span>;
  if (e.any) return <bdi data-exp-progress={e.exp.id}>{w("nOf", { n: e.n, m: e.of })}</bdi>;
  return <bdi>{counted(e.of, "circuit", ar)}</bdi>;
}

function Phone({ all }: { all: Standing[] }) {
  const { t, lang } = useT();
  const { w } = useW();
  const [pick, setPick] = useState<keyof typeof FILTERS>("all");
  const shown = all.filter(FILTERS[pick]);
  return (
    <Page id="experiments" label={t("experiments")} className="px-4">
      <h1 className="rise px-1 text-[2.1rem] font-bold leading-tight">{t("experiments")}</h1>
      <div role="group" className="rise mb-4 mt-3 flex flex-wrap gap-2">
        {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((f) => (
          <button key={f} className="btn min-h-11 !px-5 !text-[.9375rem]" data-filter={f} data-on={pick === f} aria-pressed={pick === f} onClick={() => setPick(f)}>
            {w(`f_${f}`)}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <TourOffer />
        {shown.map((e, i) => (
          <button key={e.exp.id} data-experiment={e.exp.id} className="exp-card lit rise" style={{ "--hue": LOOK[e.exp.id].hue, "--i": i } as CSSProperties} onClick={() => openExperiment(e.exp.id)}>
            <span className="relative z-[1] flex w-[46%] flex-col items-start text-start">
              <span className="text-[2.5rem] font-light leading-none">{e.exp.no}</span>
              <span className="mt-2 text-[1.3rem] font-bold leading-[1.25]">{LOOK[e.exp.id][lang]}</span>
              <span className="mt-auto pt-3 text-[.875rem] text-ink2">
                <Count e={e} />
              </span>
            </span>
            <PartImg id={e.exp.id} className="exp-part" />
            {e.finishedAt ? <Seal at={e.finishedAt} ar={lang === "ar"} size={74} className="absolute bottom-3 end-3" /> : <Ring at={e.n / e.of} />}
          </button>
        ))}
        {!shown.length && <p className="card p-5 text-center text-[var(--color-mute)]">{w("f_none")}</p>}
      </div>
      <Beyond phone />
    </Page>
  );
}
/** the way in, with the circuits done as a ring around it */
const Ring = ({ at }: { at: number }) => (
  <span aria-hidden className="round exp-go">
    <svg viewBox="0 0 60 60" className="absolute -inset-[1.5px]">
      <circle cx="30" cy="30" r="28" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeDasharray={`${176 * at} 999`} transform="rotate(-90 30 30)" opacity={at ? 1 : 0} />
    </svg>
    <On size={22} />
  </span>
);

function Wide({ all }: { all: Standing[] }) {
  const { t, lang, dir } = useT();
  const { w } = useW();
  const last = useBench((s) => s.experimentId ?? (EXPERIMENT_BY_ID[s.owner] ? s.owner : null));
  const [at, setAt] = useState(() => Math.max(0, last ? all.findIndex((e) => e.exp.id === last) : all.findIndex((e) => e.n < e.of)));
  const e = all[at];
  const n = all.length;
  // the cards stand in a ring: past the last comes the first
  const go = (k: number) => setAt(((k % n) + n) % n);
  const sign = dir === "rtl" ? -1 : 1;
  // a pull sideways turns to the next card
  const from = useRef<number | null>(null);
  const moved = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let rest = 0;
    const wheel = (ev: WheelEvent) => {
      if (Math.abs(ev.deltaX) < 24 || Math.abs(ev.deltaX) < Math.abs(ev.deltaY) || ev.timeStamp < rest) return;
      ev.preventDefault();
      rest = ev.timeStamp + 420;
      setAt((k) => (k + Math.sign(ev.deltaX) * sign + n) % n);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [sign, n]);
  const first = effectiveStep(e.exp, circuitsOf(e.exp)[0].idx[0]);
  const links = (first.wires?.length ?? 0) + Object.values(first.leads ?? {}).filter(Boolean).length;
  const fact = (icon: string, name: string, value: ReactNode) => (
    <span className="flex items-center gap-3">
      <span aria-hidden className="round !h-12 !w-12">
        <Icon name={icon} size={22} />
      </span>
      <span className="text-start leading-tight">
        <span className="block text-[.8125rem] text-[var(--color-mute)]">{name}</span>
        <bdi className="mt-0.5 block text-[1rem] font-medium">{value}</bdi>
      </span>
    </span>
  );
  return (
    <Page id="experiments" label={t("experiments")} className="px-7">
      <Duo as="h1" className="rise text-center !text-[2.6rem]">
        {w("chooseYours")}
      </Duo>
      <div className="mx-auto mt-3 max-w-xl">
        <TourOffer />
      </div>
      <div
        ref={box}
        className="fan"
        onPointerDown={(ev) => ((from.current = ev.clientX), (moved.current = false))}
        onPointerMove={(ev) => {
          if (from.current === null) return;
          const d = ev.clientX - from.current;
          if (Math.abs(d) < 60) return;
          moved.current = true;
          from.current = null;
          go(at - Math.sign(d) * sign);
        }}
        onPointerUp={() => (from.current = null)}
        onPointerLeave={() => (from.current = null)}
        onKeyDown={(ev) => {
          const d = ev.key === "ArrowRight" ? sign : ev.key === "ArrowLeft" ? -sign : 0;
          if (!d) return;
          ev.preventDefault();
          go(at + d);
          const to = (at + d + n) % n;
          requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-experiment="${all[to].exp.id}"]`)?.focus({ preventScroll: true }));
        }}
      >
        {all.map((x, k) => {
          const d = ((k - at + n + n / 2 - 1) % n) - (n / 2 - 1);
          return (
            <button
              key={x.exp.id}
              data-experiment={x.exp.id}
              data-at={d === 0 || undefined}
              aria-current={d === 0 ? "true" : undefined}
              tabIndex={d === 0 ? 0 : -1}
              className="fan-card lit"
              style={{ "--hue": LOOK[x.exp.id].hue, "--d": d * sign, "--far": Math.abs(d), ...(Math.abs(d) > 2 ? { opacity: 0, pointerEvents: "none" } : {}), zIndex: 9 - Math.abs(d) } as CSSProperties}
              // a card at the side comes forward first, the one in front opens
              onClick={() => (moved.current ? (moved.current = false) : d ? go(k) : openExperiment(x.exp.id))}
            >
              <span className="block text-[3.2rem] font-light leading-none">{x.exp.no}</span>
              <span className="fan-name">{LOOK[x.exp.id][lang]}</span>
              <span className="fan-goal">{AIM[x.exp.id]?.[lang === "ar" ? 1 : 0] ?? x.exp.objective[lang]}</span>
              <PartImg id={x.exp.id} alive={d === 0} className="fan-part" />
              {x.finishedAt && <Seal at={x.finishedAt} ar={lang === "ar"} size={104} className="absolute bottom-5 start-5" />}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-center gap-1.5" role="group" aria-label={t("experiments")}>
        {all.map((x, k) => (
          <button key={x.exp.id} className="fan-dot" data-pick={x.exp.id} aria-pressed={k === at} aria-label={`${t("experiment")} ${x.exp.no}`} onClick={() => go(k)}>
            {x.exp.no}
          </button>
        ))}
      </div>
      <div className="glass fan-info rise" key="info">
        {fact("board", t("module"), getModule(e.exp.module).code)}
        {fact("bench", t("circuits"), <Count e={e} />)}
        {fact("cord", w("firstCircuit"), counted(links, "link", lang === "ar"))}
        <span className="hidden w-24 lg:block">
          <Bar at={e.n / e.of} on="var(--color-accent)" />
        </span>
        <button className="cta ms-auto !min-h-[3.8rem] !px-8" data-start={e.exp.id} {...(last === e.exp.id ? { "data-continue": last } : {})} onClick={() => openExperiment(e.exp.id)}>
          {w(e.any || last === e.exp.id ? "goOnExp" : "startExp", { n: e.exp.no })} <On />
        </button>
      </div>
      <Beyond phone={false} />
    </Page>
  );
}

export function Experiments() {
  const { phone } = usePhone();
  const all = useStanding();
  return phone ? <Phone all={all} /> : <Wide all={all} />;
}
