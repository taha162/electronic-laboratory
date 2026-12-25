"use client";
import { useEffect, useState } from "react";
import { CLOUD } from "@/cloud/config";
import { useBench } from "@/store/bench";
import { useSimulationDriver, useSim } from "@/lab/simController";
import { JackChooser } from "./JackChooser";
import { useUi } from "./uiState";
import { applyStep, boardJoins as joined } from "@/lab/experimentActions";
import { effectiveStep, EXPERIMENTS } from "@/lab/experiments";
import { enterLab, useTour } from "./tourStore";
import { Foot, TopBar } from "./TopBar";
import { Dock } from "./Dock";
import { HoverTip, Readings, Toast } from "./Hud";
import { ScopePanel } from "./ScopePanel";
import { PartsPanel } from "./PartsPanel";
import { HelpPanel } from "./HelpPanel";
import { KnobSheet } from "./KnobSheet";
import { IntroScreen } from "./IntroScreen";
import { Alerts } from "./Alerts";
import { circuitVersion } from "@/lab/circuitVersion";
import { useLive } from "@/lab/live";
import { useHeat } from "@/lab/heat";
import { t, useT } from "./i18n";
import { part } from "./part";
import { followTheme } from "./theme";
import { followTextSize } from "./textSize";
import { startOffline, useOffline } from "./offline";
import { useLoad } from "./loadProgress";
import { useFull } from "./places";
import { installAudioUnlock } from "@/audio/audio";

// fetched when the bench is ready, so that it neither delays the first page nor its own first opening
const InstrumentsPanel = part(() => import("./InstrumentsPanel").then((m) => m.InstrumentsPanel), "panel");
const AnalysisDock = part(() => import("./AnalysisDock").then((m) => m.AnalysisDock));
const Home = part(() => import("./Home").then((m) => m.Home), "panel");
const ExperimentPanel = part(() => import("./ExperimentPanel").then((m) => m.ExperimentPanel), "panel");
const SavesPanel = part(() => import("./SavesPanel").then((m) => m.SavesPanel), "panel");
const HuntPanel = part(() => import("./HuntPanel").then((m) => m.HuntPanel), "panel");
const MicroPanel = part(() => import("./micro/MicroPanel").then((m) => m.MicroPanel), "panel");
const DesignPanel = part(() => import("./design/DesignPanel").then((m) => m.DesignPanel), "panel");
const AccountPanel = part(() => import("./cloud/AccountPanel").then((m) => m.AccountPanel), "panel");
const SharePanel = part(() => import("./share/SharePanel").then((m) => m.SharePanel), "panel");
const ShareBar = part(() => import("./share/ShareBar").then((m) => m.ShareBar));
const TaskPanel = part(() => import("./task/TaskPanel").then((m) => m.TaskPanel), "panel");
const GuideCard = part(() => import("./GuideCard").then((m) => m.GuideCard));
const Spotlight = part(() => import("./Coach").then((m) => m.Spotlight));
const TourCard = part(() => import("./TourCard").then((m) => m.TourCard));
// the start screen shows its progress and says when it cannot be fetched
const LabScene = part(() => import("@/bench2d/Bench2D").then((m) => m.default), "quiet", (retry) => useLoad.setState({ retry }));

/** a hand-in stands on the bench: says so, and leads back */
function ReviewBar() {
  const { t } = useT();
  return (
    <div role="status" data-reviewing className="glass sheet-in absolute inset-x-2 top-[calc(var(--top-h)+var(--read-h,0px)+0.2rem)] z-[16] mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-1.5 text-[.78125rem]">
      <span className="min-w-0 flex-1">{t("reviewing")}</span>
      <button
        className="btn btn-primary min-h-11"
        onClick={() => {
          useBench.getState().returnBench();
          useBench.setState({ panel: "account" });
        }}
      >
        {t("reviewBack")}
      </button>
    </div>
  );
}

export default function AppShell() {
  useSimulationDriver();
  const lang = useBench((s) => s.lang);
  const panel = useBench((s) => s.panel);
  const moduleId = useBench((s) => s.moduleId);
  const reviewing = useBench((s) => s.stash?.by === "review");
  const shared = useBench((s) => s.stash?.by === "shared");
  const guide = useUi((s) => s.guide);
  const inside = useUi((s) => s.insight || s.flow || s.schematic);
  const marked = useUi((s) => !!s.mark?.sels.length);
  const tour = useTour();
  /** a page has the whole screen: the bench and its tools rest behind it */
  const full = useFull();
  const [hydrated, setHydrated] = useState(false);
  const [intro, setIntro] = useState(true);
  /** the first page is a dialog: nothing behind it can be reached until it is left */
  const [behind, setBehind] = useState<boolean | "again">(true);
  // and then the keyboard goes on at the first of its places
  useEffect(() => {
    // once more when the first page is gone: the bar of the page that opens then is another one
    if (behind === false && (intro || document.activeElement === document.body)) document.querySelector<HTMLElement>("[data-topbar] button")?.focus({ preventScroll: true });
  }, [behind, intro]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  useEffect(() => {
    installAudioUnlock();
    const ends = [followTheme(), followTextSize(), startOffline()];
    // the connection goes or comes back while the lab is open
    const unsub = useOffline.subscribe((s, p) => {
      if (s.online === p.online) return;
      const b = useBench.getState();
      b.notify(t(b.lang, s.online ? "netBack" : s.state === "ready" ? "netGone" : "netGoneOpen"));
    });
    // on a small screen one sheet at a time
    const one = useUi.subscribe((s, p) => {
      const st = useBench.getState();
      if (s.schematic && !p.schematic && st.panel !== "none" && window.innerWidth < 1180) st.setPanel(st.panel);
    });
    return () => (unsub(), one(), ends.forEach((f) => f()));
  }, []);
  useEffect(() => {
    setHydrated(true);
    // a challenge goes on after a reload; a borrowed bench without one goes back to its owner
    if (useBench.getState().stash?.by === "review") useBench.getState().returnBench();
    if (useBench.getState().stash?.by === "shared") {
      // a shared bench goes on after a reload; if its part of the lab cannot be fetched, the bench is one's own again
      if (CLOUD) void import("./share/store").then((m) => m.resume()).catch(() => useBench.getState().returnBench());
      else useBench.getState().returnBench();
    } else if (useBench.getState().stash) void import("@/lab/huntStore").catch(() => {});
    // hand-ins that could not be sent yet
    if (CLOUD) {
      const waiting = () => localStorage.getItem("mosul-elab-outbox") && void import("./task/outbox").then((m) => m.flush()).catch(() => {});
      try {
        waiting();
      } catch {}
    }
    // the part after # is never sent to a server
    let left = false,
      unfollow = () => {};
    void import("./address").then((m) => left || (unfollow = m.followAddress())).catch(() => {});
    // automation / debugging handle
    const w = window as unknown as { __lab?: Record<string, unknown> };
    w.__lab = { ...(w.__lab ?? {}), bench: useBench, ui: useUi, sim: useSim, live: useLive, heat: useHeat, applyStep, effectiveStep, EXPERIMENTS, circuit: () => circuitVersion(useBench.getState()), joined };
    const later = setTimeout(() => void Promise.all([Home, ExperimentPanel, SavesPanel, InstrumentsPanel, HuntPanel, MicroPanel, DesignPanel, GuideCard, AnalysisDock, ...(CLOUD || useBench.getState().task ? [AccountPanel, TaskPanel] : []), ...(CLOUD ? [SharePanel] : [])].map((p) => p.get())).catch(() => {}), 1500);
    // the day of the newest seal stands beside the name
    let unseal = () => {};
    const seals = setTimeout(() => void import("./progress").then((m) => left || (unseal = m.watchSeals())).catch(() => {}), 1200);
    return () => ((left = true), clearTimeout(later), clearTimeout(seals), unseal(), unfollow());
  }, []);
  return (
    <main className="fixed inset-0 select-none">
      <div className="contents" inert={behind === true}>
        {/* the bench is never unmounted: behind a page it only goes out of sight and out of reach */}
        <div className={`absolute inset-0 ${full ? "invisible" : ""}`} inert={!!full}>
          {hydrated && <LabScene />}
        </div>
        {hydrated && (
          <>
            {!full && (
              <>
                <Readings />
                {inside && <AnalysisDock />}
                <Alerts />
                <Dock />
                <HoverTip />
                <KnobSheet />
                <JackChooser />
              </>
            )}
            <TopBar />
            <Foot />
            <Toast />
            {guide && !full && <GuideCard />}
            {tour.on && <TourCard />}
            {marked && <Spotlight />}
            {panel === "home" && <Home />}
            {panel === "experiment" && <ExperimentPanel />}
            {panel === "scope" && <ScopePanel />}
            {panel === "saves" && <SavesPanel />}
            {panel === "help" && <HelpPanel />}
            {panel === "hunt" && <HuntPanel />}
            {panel === "micro" && <MicroPanel />}
            {panel === "design" && <DesignPanel />}
            {panel === "account" && CLOUD && <AccountPanel />}
            {panel === "task" && <TaskPanel />}
            {panel === "share" && CLOUD && <SharePanel />}
            {reviewing && <ReviewBar />}
            {shared && <ShareBar />}
            {panel === "dmm" && <InstrumentsPanel />}
            {(panel === "parts" || (panel === "none" && moduleId === "breadboard")) && <PartsPanel />}
          </>
        )}
      </div>
      {intro && <IntroScreen onLeave={(again) => setBehind(again && "again")} onGone={(again) => (setIntro(false), again || enterLab())} />}
    </main>
  );
}
