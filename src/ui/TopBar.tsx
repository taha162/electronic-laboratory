"use client";
import { Icon } from "./icons";
import { useEffect, useRef, useState } from "react";
import { aidOff, boardFixed } from "@/assign/rules";
import { CLOUD } from "@/cloud/config";
import { useBench } from "@/store/bench";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { useT } from "./i18n";
import { openInstruments, useUi } from "./uiState";
import { usePhone } from "./usePhone";
import { useTheme } from "./theme";
import { closeDesign, openDesign } from "./design/open";
import { closeMicro, openMicro } from "./micro/store";

/** the lab's mark: a sine on a screen, the same trace the scope shows */
export function LabMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden className="shrink-0">
      <rect width="26" height="26" rx="7" fill="#141b24" stroke="var(--color-edge)" />
      <path d="M4 13c2.2-6.5 4.4-6.5 6.6 0s4.4 6.5 6.6 0 3.3-4.9 4.8-3" fill="none" stroke="#f7e521" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** the lab's name and where you are in the experiment */
function Nameplate({ compact, bare }: { compact: boolean; bare: boolean }) {
  const { t, lang } = useT();
  const expId = useBench((s) => s.experimentId);
  const step = useBench((s) => s.step);
  const hunting = useBench((s) => s.stash?.by === "hunt");
  const task = useBench((s) => (s.stash ? null : s.task?.spec.title));
  const shared = useBench((s) => (s.stash?.by === "shared" ? s.stash.title : undefined));
  const exp = expId ? EXPERIMENT_BY_ID[expId] : null;
  return (
    <div className={`glass pointer-events-auto flex min-w-0 shrink items-center rounded-[1.1rem] ${bare ? "p-1.5" : compact ? "gap-2 py-1.5 pe-3 ps-1.5" : "gap-2.5 py-1.5 pe-4 ps-1.5"}`}>
      <LabMark size={compact ? 28 : 30} />
      {/* an upright phone has room for the mark or for four keys with their names */}
      <div className={`min-w-0 leading-tight ${bare ? "sr-only" : ""}`}>
        <div className={`truncate font-semibold ${compact ? "text-[12.5px]" : "text-[13.5px]"}`}>{compact ? (lang === "ar" ? "مختبر الدوائر" : "Circuits Lab") : t("appTitle")}</div>
        {!compact && (
          <div className="truncate text-[11px] text-[var(--color-mute)]">
            {hunting ? t("hunt") : shared !== undefined ? `${t("share")}: ${shared}` : task ? `${t("task")}: ${task}` : exp ? `${lang === "ar" ? "التجربة" : "Exp."} ${exp.no} · ${exp.title[lang]} · ${t("step")} ${step + 1}/${exp.steps.length}` : t("appSub")}
          </div>
        )}
      </div>
    </div>
  );
}

export function TopBar() {
  const { t, lang } = useT();
  const panel = useBench((s) => s.panel);
  const sound = useBench((s) => s.sound);
  const insight = useUi((s) => s.insight);
  const schematic = useUi((s) => s.schematic);
  const st = useBench.getState();
  const hunting = useBench((s) => s.stash?.by === "hunt");
  const veil = useUi((s) => s.veil);
  const task = useBench((s) => !s.stash && !!s.task);
  const noDesign = useBench((s) => aidOff(s, "design") || boardFixed(s)),
    noMicro = useBench((s) => aidOff(s, "micro"));
  const dim = (off: boolean) => (off ? { "aria-disabled": true, style: { opacity: 0.45 } } : {});
  /** a view that would give the fault of a challenge away stays shut until the challenge is over */
  const view = (open: () => void) => () => (veil ? st.notify(t("huntVeil")) : open());
  const [more, setMore] = useState(false);
  const { phone, landscape } = usePhone();
  const cap = phone ? "btn key-cap" : "btn btn-ghost";
  const mode = useBench((s) => s.labMode ?? "teach");
  // on a tablet the bar takes two rows; what hangs below it asks for its height
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement.style;
    if (phone || !bar.current) return void root.removeProperty("--top-h");
    const el = bar.current;
    const ro = new ResizeObserver(() => root.setProperty("--top-h", `${el.offsetHeight - 2}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone]);
  const guide = useUi((s) => s.guide);
  const dark = useTheme((s) => s.now === "dark");
  const extras = (
    <>
      {task && !hunting && (
        <button className="btn btn-ghost" data-on={panel === "experiment"} aria-label={t("experiments")} title={t("experiments")} onClick={() => st.setPanel("experiment")}>
          <Icon name="book" /> <span className={phone ? "" : "hidden 2xl:inline"}>{t("experiments")}</span>
        </button>
      )}
      {!hunting && (
        <button className="btn btn-ghost" data-on={guide} aria-pressed={guide} data-tour="guide" aria-label={t("guide")} title={t("guideTip")} onClick={() => (guide ? useUi.setState({ guide: false, mark: null }) : useUi.getState().setGuide(true))}>
          <Icon name="target" /> <span className={phone ? "" : "hidden lg:inline"}>{t("guide")}</span>
        </button>
      )}
      {!hunting && (
        <button className="btn btn-ghost" data-design {...dim(noDesign)} data-on={panel === "design"} aria-label={t("design")} title={t("design")} onClick={() => (panel === "design" ? closeDesign() : openDesign())}>
          <Icon name="design" /> <span className={phone ? "" : "hidden 2xl:inline"}>{phone ? t("design") : t("s_design")}</span>
        </button>
      )}
      {!hunting && (
        <button className="btn btn-ghost" data-micro {...dim(noMicro)} data-on={panel === "micro"} aria-label={t("micro")} title={t("micro")} onClick={() => (panel === "micro" ? closeMicro() : openMicro())}>
          <Icon name="micro" /> <span className={phone ? "" : "hidden 2xl:inline"}>{phone ? t("micro") : t("s_micro")}</span>
        </button>
      )}
      <button className="btn btn-ghost" data-on={panel === "dmm"} aria-label={`${t("modeBtn")}: ${t(`mode_${mode}`)}`} title={t("modeBtn")} onClick={() => openInstruments("mode")}>
        <Icon name="gauge" /> <span className={phone ? "" : "hidden xl:inline"}>{t(`mode_${mode}`)}</span>
      </button>
      {!hunting && (
        <button className="btn btn-ghost" data-on={panel === "hunt"} aria-label={t("hunt")} title={t("hunt")} onClick={() => st.setPanel("hunt")}>
          <Icon name="inspect" /> <span className={phone ? "" : "hidden 2xl:inline"}>{t("hunt")}</span>
        </button>
      )}
      <button className="btn btn-ghost" aria-label={t("sound")} aria-pressed={sound} title={t("sound")} onClick={() => st.setSound(!sound)}>
        <Icon name={sound ? "soundOn" : "soundOff"} /> {phone && <span>{t("sound")}</span>}
      </button>
      <button className="btn btn-ghost" data-theme-switch aria-label={t(dark ? "toLight" : "toDark")} title={t(dark ? "toLight" : "toDark")} onClick={() => useTheme.getState().choose(dark ? "light" : "dark")}>
        <Icon name={dark ? "sun" : "moon"} /> {phone && <span>{t(dark ? "toLight" : "toDark")}</span>}
      </button>
      {CLOUD && !hunting && (
        <button className="btn btn-ghost" data-share data-on={panel === "share"} aria-label={t("share")} title={t("share")} onClick={() => st.setPanel("share")}>
          <Icon name="share" /> {phone && <span>{t("share")}</span>}
        </button>
      )}
      {CLOUD && (
        <button className="btn btn-ghost" data-account data-on={panel === "account"} aria-label={t("account")} title={t("account")} onClick={() => st.setPanel("account")}>
          <Icon name="account" /> {phone && <span>{t("s_account")}</span>}
        </button>
      )}
      <button className="btn btn-ghost" data-on={panel === "help"} aria-label={t("help")} title={t("help")} onClick={() => st.setPanel("help")}>
        <Icon name="help" /> {phone && <span>{t("help")}</span>}
      </button>
      <button className="btn btn-ghost font-semibold" lang={lang === "ar" ? "en" : "ar"} aria-label={lang === "ar" ? "English" : "العربية"} onClick={() => st.setLang(lang === "ar" ? "en" : "ar")}>
        {lang === "ar" ? "EN" : "عربي"}
      </button>
    </>
  );
  return (
    <div ref={bar} className={`pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between ${phone ? "gap-1.5 p-2" : "flex-wrap gap-2 p-3"}`}>
      {/* on a phone on its side the schematic takes this place */}
      {phone && landscape && schematic ? <span /> : <Nameplate compact={phone} bare={phone && !landscape} />}
      <div className={`glass pointer-events-auto relative flex shrink-0 items-center rounded-[1.1rem] ${phone ? "gap-0.5 p-1" : "gap-1 p-1.5"}`}>
        {hunting ? (
          <button className={cap} data-on={panel === "hunt"} data-hunt-open onClick={() => st.setPanel("hunt")}>
            <Icon name="inspect" /> <span>{phone ? t("s_hunt") : t("hunt")}</span>
          </button>
        ) : task ? (
          <button className={cap} data-task data-on={panel === "task"} data-tour="experiments" onClick={() => st.setPanel("task")}>
            <Icon name="flask" /> <span>{phone ? t("s_task") : t("task")}</span>
          </button>
        ) : (
          <button className={cap} data-on={panel === "experiment"} data-tour="experiments" onClick={() => st.setPanel("experiment")}>
            <Icon name="flask" /> <span>{t("experiments")}</span>
          </button>
        )}
        <button className={cap} data-on={panel === "saves"} data-tour="saves" onClick={() => st.setPanel("saves")}>
          <Icon name="saves" /> <span>{phone ? t("s_saves") : t("saves")}</span>
        </button>
        <button className={cap} data-on={schematic} aria-pressed={schematic} aria-label={t("schematic")} title={t("schematicTip")} aria-disabled={veil || undefined} style={veil ? { opacity: 0.45 } : undefined} onClick={view(() => useUi.getState().setSchematic(!schematic))}>
          <Icon name="schematic" /> <span className={phone ? "" : "hidden lg:inline"}>{phone ? t("s_schematic") : t("schematic")}</span>
        </button>
        <button className={cap} data-tour="xray" data-on={insight} aria-pressed={insight} aria-label={t("insight")} title={t("insightTip")} aria-disabled={veil || undefined} style={veil ? { opacity: 0.45 } : undefined} onClick={view(() => useUi.getState().setInsight(!insight))}>
          <Icon name="xray" /> <span className={phone ? "" : "hidden lg:inline"}>{phone ? t("s_xray") : t("insight")}</span>
        </button>
        {!phone && (
          <>
            <span className="mx-1 h-5 w-px bg-[var(--color-edge)]" />
            <div className="flex items-center gap-1">{extras}</div>
          </>
        )}
        {/* phones: the rarely used buttons live in a small menu */}
        {phone && (
          <button className={cap} data-more data-on={more} aria-expanded={more} aria-label={t("more")} onClick={() => setMore(!more)}>
            <Icon name="more" /> <span>{t("s_more")}</span>
          </button>
        )}
        {phone && more && (
          <div className="glass sheet-in absolute end-0 top-[calc(100%+6px)] z-40 flex w-44 flex-col gap-1 rounded-2xl p-1.5 [&>.btn]:justify-start" onClick={() => setMore(false)}>
            {extras}
          </div>
        )}
      </div>
    </div>
  );
}
