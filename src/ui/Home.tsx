"use client";
/** The first page inside the lab: go on where the work stopped, how far it has come, and every experiment one press away. */
import type { CSSProperties } from "react";
import { useBench } from "@/store/bench";
import { circuitsOf } from "@/lab/circuits";
import { EXPERIMENTS, EXPERIMENT_BY_ID } from "@/lab/experiments";
import { HuntBusy } from "./HuntBusy";
import { useT } from "./i18n";
import { Arc, Bar, Duo, LOOK, Mascot, On, PartImg } from "./kit";
import { openExperiment } from "./openExperiment";
import { Page } from "./Page";
import { TOTAL, useStanding, useStopped } from "./progress";
import { Seal } from "./Seal";
import { startTour, useTour } from "./tourStore";
import { usePhone } from "./usePhone";
import { useW } from "./lab/words";

const st = () => useBench.getState();

/** the short tour, offered on the very first visit */
export function TourOffer() {
  const { w } = useW();
  if (!useTour((s) => s.offer)) return null;
  return (
    <div className="card rise flex items-center gap-3 p-4 ps-5" data-coach="offer">
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{w("tour")}</span>
        <span className="mt-0.5 block text-[.8125rem] leading-relaxed text-[var(--color-mute)]">{w("tourSub")}</span>
      </span>
      <button className="btn btn-primary min-h-11" data-tour-start onClick={startTour}>
        {w("tourGo")}
      </button>
    </div>
  );
}

function Continue({ phone }: { phone: boolean }) {
  const { lang } = useT();
  const { w } = useW();
  const stopped = useStopped();
  // nothing begun yet: the first circuit of the first experiment
  const exp = stopped?.exp ?? EXPERIMENTS[0];
  const circuit = stopped?.circuit ?? (stopped ? undefined : circuitsOf(exp)[0]);
  const p = stopped?.p;
  const wave = p?.waveOnly;
  return (
    <button className="go-on lit rise" {...(stopped ? { "data-continue": exp.id } : { "data-begin": "" })} onClick={() => openExperiment(exp.id)}>
      <span className="relative z-[1] flex min-w-0 flex-1 flex-col items-start text-start">
        <span className="go-small">{w(stopped ? (phone ? "contShort" : "cont") : "begin")}</span>
        <span className="go-title">{(circuit ?? exp).title[lang]}</span>
        <span className="mt-auto w-full">
          <span className="go-far flex items-center gap-3">
            {p && <Bar at={wave ? +p.wave : p.need ? p.have / p.need : 0} on="#fff" className="!h-2 max-w-[17rem] flex-1 bg-white/40" />}
            <bdi className={p && !wave ? "whitespace-nowrap" : ""}>{p && !wave ? w("ofValues", { n: p.have, m: p.need }) : `${exp.no} · ${LOOK[exp.id][lang]}`}</bdi>
          </span>
          {!phone && (
            <span className="cta mt-6 w-fit !text-[1.0625rem]" data-ink="">
              {w(stopped ? "goOn" : "begin")} <On />
            </span>
          )}
        </span>
      </span>
      <PartImg id={exp.id} alive className="go-part" />
    </button>
  );
}

export function HuntCard({ phone }: { phone: boolean }) {
  const { t } = useT();
  return (
    <button className="hunt-card lit rise" style={{ "--i": 2 } as CSSProperties} data-open-hunt="" onClick={() => st().setPanel("hunt")}>
      <span className="flex items-start gap-3">
        <span className="min-w-0 flex-1 text-start">
          <span className="block text-[1.45rem] font-bold leading-tight">{t("hunt")}</span>
          <span className="mt-1 block text-[.9375rem] leading-relaxed text-ink2">{t(phone ? "huntShort" : "huntSub")}</span>
        </span>
        <span aria-hidden className="round" data-on={phone}>
          <On />
        </span>
      </span>
      <Mascot pose="think" alive className="hunt-bot" />
    </button>
  );
}

export function Home() {
  const { t } = useT();
  // a challenge has the bench: nothing else can be opened beside it
  return useBench((s) => s.stash?.by === "hunt") ? <HuntBusy title={t("home")} /> : <Rooms />;
}
function Rooms() {
  const { t, lang } = useT();
  const { w } = useW();
  const { phone, narrow } = usePhone();
  const all = useStanding();
  const last = useBench((s) => s.experimentId ?? (EXPERIMENT_BY_ID[s.owner] ? s.owner : null));
  const n = all.reduce((k, e) => k + e.n, 0);
  const small = phone || narrow;
  if (phone)
    return (
      <Page id="home" label={t("home")} className="home px-5">
        <div className="rise flex items-center gap-3 text-[.875rem]" data-progress={`${n}/${TOTAL}`}>
          <span>{w("yourProgress")}</span>
          <Bar at={n / TOTAL} on="var(--color-accent)" className="!h-2 flex-1" />
          <bdi className="font-medium">
            {n}/{TOTAL}
          </bdi>
        </div>
        <Duo as="h1" first={2} className="rise mb-5 mt-6 !text-[2.15rem] [&>i]:block">
          {w("whatToday")}
        </Duo>
        <div className="flex flex-col gap-4">
          <TourOffer />
          <Continue phone />
          <HuntCard phone />
        </div>
      </Page>
    );
  return (
    <Page id="home" label={t("home")} className="home px-7">
      <h1 className="sr-only">{w("whatToday")}</h1>
      <TourOffer />
      <div className="home-top">
        <Continue phone={false} />
        <div className="card rise flex flex-col p-6" style={{ "--i": 1 } as CSSProperties}>
          <h2 className="text-[1.25rem] font-bold">{w("yourProgress")}</h2>
          <div className="grid flex-1 place-items-center" data-progress={`${n}/${TOTAL}`}>
            <Arc at={n / TOTAL} sweep={260} ticks={13}>
              <span className="block text-[3.1rem] font-bold leading-none">{n}</span>
              <span className="mt-2 block text-[.9375rem] text-[var(--color-mute)]">{w("ofCircuits", { n: TOTAL })}</span>
            </Arc>
          </div>
        </div>
        <HuntCard phone={false} />
      </div>
      <h2 className="mb-3 mt-6 text-[1.6rem] font-bold">{t("experiments")}</h2>
      <div className="columns" data-narrow={small || undefined}>
        {all.map(({ exp: e, n, of, finishedAt }, i) => (
          <button key={e.id} data-experiment={e.id} className="column lit rise" data-now={last === e.id || undefined} style={{ "--hue": LOOK[e.id].hue, "--i": i + 1 } as CSSProperties} title={e.title[lang]} onClick={() => openExperiment(e.id)}>
            <span className="column-no">{e.no}</span>
            <span className="column-name">{LOOK[e.id][lang]}</span>
            <PartImg id={e.id} className="column-part" />
            {finishedAt && <Seal at={finishedAt} ar={lang === "ar"} size={58} className="absolute end-3 top-3" />}
            <span className="mt-auto flex w-full items-center gap-3">
              <Bar at={n / of} className="flex-1" />
              <bdi className="text-[.875rem]">
                {n}/{of}
              </bdi>
            </span>
          </button>
        ))}
      </div>
    </Page>
  );
}
