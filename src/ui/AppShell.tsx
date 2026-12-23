"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useBench } from "@/store/bench";
import { useSimulationDriver, useSim } from "@/lab/simController";
import { useUi } from "./uiState";
import { applyStep } from "@/lab/experimentActions";
import { EXPERIMENTS } from "@/lab/experiments";
import { offerTour, useTour } from "./tourStore";
import { TopBar } from "./TopBar";
import { Dock } from "./Dock";
import { HoverTip, Readings, Toast } from "./Hud";
import { ScopePanel } from "./ScopePanel";
import { PartsPanel } from "./PartsPanel";
import { HelpPanel } from "./HelpPanel";
import { KnobSheet } from "./KnobSheet";
import { IntroScreen } from "./IntroScreen";
import { GeneratorChip } from "./GeneratorChip";
import { Alerts } from "./Alerts";
import { AnalysisDock } from "./AnalysisDock";
import { useLive } from "@/lab/live";
import { useHeat } from "@/lab/heat";
import { useT } from "./i18n";
import { installAudioUnlock } from "@/audio/audio";

// fetched when the bench is ready, so that it neither delays the first page nor its own first opening
const loadInstruments = () => import("./InstrumentsPanel").then((m) => m.InstrumentsPanel);
const InstrumentsPanel = dynamic(loadInstruments, { ssr: false });
const loadExperiment = () => import("./ExperimentPanel").then((m) => m.ExperimentPanel);
const ExperimentPanel = dynamic(loadExperiment, { ssr: false });
const loadSaves = () => import("./SavesPanel").then((m) => m.SavesPanel);
const SavesPanel = dynamic(loadSaves, { ssr: false });

const loadHunt = () => import("./HuntPanel").then((m) => m.HuntPanel);
const HuntPanel = dynamic(loadHunt, { ssr: false });

const loadGuide = () => import("./GuideCard").then((m) => m.GuideCard);
const GuideCard = dynamic(loadGuide, { ssr: false });
const Spotlight = dynamic(() => import("./Coach").then((m) => m.Spotlight), { ssr: false });

const TourCard = dynamic(() => import("./TourCard").then((m) => m.TourCard), { ssr: false });
const TourOffer = dynamic(() => import("./TourCard").then((m) => m.TourOffer), { ssr: false });

const LabScene = dynamic(() => import("@/bench2d/Bench2D"), {
  ssr: false,
  loading: () => null,
});



export default function AppShell() {
  useSimulationDriver();
  const lang = useBench((s) => s.lang);
  const panel = useBench((s) => s.panel);
  const moduleId = useBench((s) => s.moduleId);
  const guide = useUi((s) => s.guide);
  const marked = useUi((s) => !!s.mark?.sels.length);
  const tour = useTour();
  const [hydrated, setHydrated] = useState(false);
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  useEffect(() => {
    installAudioUnlock();
  }, []);
  useEffect(() => {
    setHydrated(true);
    // a challenge goes on after a reload; a borrowed bench without one goes back to its owner
    if (useBench.getState().stash) void import("@/lab/huntStore").catch(() => {});
    // automation / debugging handle
    const w = window as unknown as { __lab?: Record<string, unknown> };
    w.__lab = { ...(w.__lab ?? {}), bench: useBench, ui: useUi, sim: useSim, live: useLive, heat: useHeat, applyStep, EXPERIMENTS };
    const later = setTimeout(() => void Promise.all([loadExperiment(), loadSaves(), loadInstruments(), loadHunt(), loadGuide()]).catch(() => {}), 1500);
    return () => clearTimeout(later);
  }, []);
  return (
    <main className="fixed inset-0 select-none">
      <div className="absolute inset-0">{hydrated && <LabScene />}</div>
      {hydrated && (
        <>
          <TopBar />
          <Readings />
          <GeneratorChip />
          <AnalysisDock />
          <Alerts />
          <Dock />
          <HoverTip />
          <KnobSheet />
          <Toast />
          {guide && <GuideCard />}
          {tour.offer && !tour.on && <TourOffer />}
          {tour.on && <TourCard />}
          {marked && <Spotlight />}
          {panel === "experiment" && <ExperimentPanel />}
          {panel === "scope" && <ScopePanel />}
          {panel === "saves" && <SavesPanel />}
          {panel === "help" && <HelpPanel />}
          {panel === "hunt" && <HuntPanel />}
          {panel === "dmm" && <InstrumentsPanel />}
          {(panel === "parts" || moduleId === "breadboard") && panel !== "experiment" && panel !== "saves" && panel !== "help" && panel !== "scope" && panel !== "dmm" && panel !== "hunt" && <PartsPanel />}
        </>
      )}
      {intro && <IntroScreen onGone={() => (setIntro(false), offerTour())} />}
    </main>
  );
}
