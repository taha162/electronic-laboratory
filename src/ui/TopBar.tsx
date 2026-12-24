"use client";
import { Icon } from "./icons";
import { useEffect, useRef } from "react";
import { CLOUD } from "@/cloud/config";
import { useBench } from "@/store/bench";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { useLive } from "@/lab/live";
import { useT } from "./i18n";
import { openInstruments, useUi } from "./uiState";
import { extraRows, usePhone } from "./usePhone";
import { useTheme, type ThemeChoice } from "./theme";
import { SIZES, useTextSize } from "./textSize";
import { useMenu } from "./useMenu";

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
  const hunting = useBench((s) => s.stash?.by === "hunt");
  const task = useBench((s) => s.task?.spec.title);
  const shared = useBench((s) => (s.stash?.by === "shared" ? s.stash.title : undefined));
  const exp = expId ? EXPERIMENT_BY_ID[expId] : null;
  return (
    <div className={`glass pointer-events-auto flex min-w-0 shrink items-center rounded-[1.1rem] ${bare ? "p-1.5" : compact ? "gap-2 py-1.5 pe-3 ps-1.5" : "gap-2.5 py-1.5 pe-4 ps-1.5"}`}>
      <LabMark size={compact ? 28 : 30} />
      {/* an upright phone has no room beside six keys with their names */}
      <div className={`min-w-0 leading-tight ${bare ? "sr-only" : ""}`}>
        <div className={`truncate font-semibold ${compact ? "text-[.78125rem]" : "text-[.84375rem]"}`}>{compact ? (lang === "ar" ? "مختبر الدوائر" : "Circuits Lab") : t("appTitle")}</div>
        {!compact && (
          <div className="truncate text-[.6875rem] text-[var(--color-mute)]">
            {hunting ? t("hunt") : shared !== undefined ? `${t("share")}: ${shared}` : task ? `${t("task")}: ${task}` : exp ? `${lang === "ar" ? "التجربة" : "Exp."} ${exp.no} · ${exp.title[lang]}` : t("appSub")}
          </div>
        )}
      </div>
    </div>
  );
}

const LOOKS: ThemeChoice[] = ["auto", "light", "dark"];

/** what is set once and then left alone, and the pages that few steps need */
function More({ close }: { close: () => void }) {
  const { t } = useT();
  const st = useBench.getState();
  const panel = useBench((s) => s.panel),
    sound = useBench((s) => s.sound),
    mode = useBench((s) => s.labMode ?? "teach"),
    hunting = useBench((s) => s.stash?.by === "hunt");
  const tab = useUi((s) => s.instTab);
  const { choice, choose } = useTheme();
  const text = useTextSize();
  const item = (id: string, icon: string, text: string, run: () => void, on: boolean, value?: string) => (
    <button className="task" {...{ [`data-${id}`]: "" }} aria-current={on ? "page" : undefined} onClick={() => (run(), close())}>
      <Icon name={icon} size={18} className="shrink-0" /> <span className="min-w-0 flex-1">{text}</span>
      {value && <span className="text-[.75rem] text-[var(--color-mute)]">{value}</span>}
    </button>
  );
  return (
    <div role="group" aria-label={t("more")} data-more-menu className="popover absolute end-0 top-[calc(100%+6px)] z-40 flex max-h-[calc(100dvh-7rem)] w-[min(17rem,calc(100vw-2rem))] flex-col gap-0.5 overflow-y-auto">
      {item("lab-mode", "flask", t("modeBtn"), () => openInstruments("mode"), panel === "dmm" && tab === "mode", t(`mode_${mode}`))}
      {item("instruments", "gauge", t("instruments"), () => openInstruments("meters"), panel === "dmm" && tab !== "mode")}
      {CLOUD && item("account", "account", t("account"), () => panel !== "account" && st.setPanel("account"), panel === "account")}
      {CLOUD && !hunting && item("share", "share", t("share"), () => panel !== "share" && st.setPanel("share"), panel === "share")}
      <div className="mt-1 border-t border-[var(--color-edge)] px-2.5 pb-1 pt-2">
        <span id="text-size" className="flex items-center gap-2 text-[.8125rem]">
          <Icon name="textSize" size={18} className="shrink-0" /> {t("textSize")}
        </span>
        <div role="radiogroup" aria-labelledby="text-size" className="mt-1.5 grid grid-cols-4 gap-1 rounded-xl bg-[var(--color-wash)] p-1" dir="ltr">
          {SIZES.map((x) => (
            <button key={x} role="radio" aria-checked={text.size === x} data-text-size={x} data-on={text.size === x} className="btn justify-center !px-0 !text-[.75rem]" onClick={() => text.choose(x)}>
              {x}%
            </button>
          ))}
        </div>
      </div>
      <div className="border-t border-[var(--color-edge)] px-2.5 pb-1 pt-2">
        <span id="look" className="flex items-center gap-2 text-[.8125rem]">
          <Icon name="moon" size={18} className="shrink-0" /> {t("look")}
        </span>
        <div role="radiogroup" aria-labelledby="look" className="mt-1.5 grid grid-cols-[auto_auto_auto] gap-1 rounded-xl bg-[var(--color-wash)] p-1">
          {LOOKS.map((x) => (
            <button key={x} role="radio" aria-checked={choice === x} data-look={x} data-on={choice === x} className="btn justify-center !px-1 !text-[.75rem]" onClick={() => choose(x)}>
              {t(`look_${x}`)}
            </button>
          ))}
        </div>
      </div>
      <button className="task border-t border-[var(--color-edge)]" role="switch" data-sound aria-checked={sound} onClick={() => st.setSound(!sound)}>
        <Icon name={sound ? "soundOn" : "soundOff"} size={18} className="shrink-0" /> <span className="min-w-0 flex-1">{t("sound")}</span>
        <span className="text-[.75rem] text-[var(--color-mute)]">{t(sound ? "isOn" : "isOff")}</span>
      </button>
    </div>
  );
}

/** six places, each with its word. Whatever is added to the lab goes into one of them, not onto the bar (PROGRESS.md) */
export function TopBar() {
  const { t, lang } = useT();
  const panel = useBench((s) => s.panel);
  const inside = useUi((s) => s.schematic || s.insight || s.flow);
  const schematic = useUi((s) => s.schematic);
  const st = useBench.getState();
  const hunting = useBench((s) => s.stash?.by === "hunt");
  const veil = useUi((s) => s.veil);
  const task = useBench((s) => !!s.task);
  const { phone, landscape, narrow } = usePhone();
  // with larger text an upright phone needs its whole width for the six words
  const large = useTextSize((s) => s.size > 100);
  const cap = phone || narrow ? "btn key-cap" : "btn btn-ghost";
  // on a tablet the bar takes two rows; what hangs below it asks for its height
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement.style;
    const el = bar.current;
    if (!el) return;
    if (phone) return extraRows(el, 1, "--top-x");
    const ro = new ResizeObserver(() => root.setProperty("--top-h", `${el.offsetHeight - 2}px`));
    ro.observe(el);
    return () => (ro.disconnect(), void root.removeProperty("--top-h"));
  }, [phone]);
  const menu = useMenu<"more">();
  /** the page that the first place shows: the challenge or the assignment that is on, or the experiments */
  const [first, icon, word] = hunting ? (["hunt", "target", phone ? "s_hunt" : "hunt"] as const) : task ? (["task", "flask", phone ? "s_task" : "task"] as const) : (["experiment", "flask", "experiments"] as const);
  return (
    <div ref={bar} className={`pointer-events-none absolute inset-x-0 top-0 flex items-start ${phone && !landscape ? "justify-center" : "justify-between"} ${phone ? "gap-1.5 p-2" : "flex-wrap gap-2 p-3"}`}>
      {/* on a phone on its side the schematic takes this place */}
      {(phone && landscape && schematic) || (phone && !landscape && large) ? landscape && <span /> : <Nameplate compact={phone} bare={phone && !landscape} />}
      <nav aria-label={t("places")} data-topbar className={`glass pointer-events-auto relative flex items-center rounded-[1.1rem] ${phone && !landscape && large ? "flex-wrap justify-center" : "shrink-0"} ${phone ? "gap-0.5 p-1" : "gap-1 p-1.5"}`}>
        <button className={cap} data-on={panel === first || (first === "experiment" && (panel === "hunt" || panel === "design"))} data-tour="experiments" {...(hunting ? { "data-hunt-open": "" } : task ? { "data-task": "" } : {})} onClick={() => st.setPanel(first)}>
          <Icon name={icon} /> <span>{t(word)}</span>
        </button>
        <button className={cap} data-inside data-tour="inside" data-on={inside} aria-pressed={inside} title={t("insideTip")} aria-disabled={veil || undefined} style={veil ? { opacity: 0.45 } : undefined} onClick={() => (veil ? st.notify(t("huntVeil")) : (useUi.getState().setInside(!inside), inside && useLive.getState().select(null)))}>
          <Icon name="xray" /> <span>{t(phone ? "s_inside" : "inside")}</span>
        </button>
        <button className={cap} data-on={panel === "saves"} data-tour="saves" onClick={() => st.setPanel("saves")}>
          <Icon name="saves" /> <span>{t(phone ? "s_saves" : "saves")}</span>
        </button>
        <button className={cap} data-on={panel === "help"} data-tour="help" onClick={() => st.setPanel("help")}>
          <Icon name="help" /> <span>{t("help")}</span>
        </button>
        <div ref={menu.box} className={phone && !landscape ? "" : "relative"}>
          <button className={cap} data-more {...menu.button("more")}>
            <Icon name="more" /> <span>{t("more")}</span>
          </button>
          {menu.open && <More close={() => menu.setOpen(null)} />}
        </div>
        <button className={`${cap} font-semibold`} data-lang lang={lang === "ar" ? "en" : "ar"} onClick={() => st.setLang(lang === "ar" ? "en" : "ar")}>
          <Icon name="lang" /> <span>{lang === "ar" ? "English" : "العربية"}</span>
        </button>
      </nav>
    </div>
  );
}
