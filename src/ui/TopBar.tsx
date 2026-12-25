"use client";
import { useEffect, useRef } from "react";
import { CLOUD } from "@/cloud/config";
import { canRedo, lent, useBench } from "@/store/bench";
import { MODULES } from "@/lab/modules";
import { changeBoard } from "./board";
import { useT } from "./i18n";
import { Icon } from "./icons";
import { Back, Face } from "./kit";
import { Wordmark } from "./Logo";
import { useTour } from "./tourStore";
import { goHome, useFull, useInExperiment, usePlaces } from "./places";
import { sealDate, useSealed } from "./sealed";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";
import { useTheme, type ThemeChoice } from "./theme";
import { SIZES, useTextSize } from "./textSize";
import { useMenu } from "./useMenu";

const LOOKS: ThemeChoice[] = ["auto", "light", "dark"];

/** what is set once and then left alone, and the pages that few steps need; on a phone also what has no key over the bench */
function More({ close, start }: { close: () => void; start: boolean }) {
  const { t, lang } = useT();
  const st = useBench.getState();
  const panel = useBench((s) => s.panel),
    sound = useBench((s) => s.sound),
    mode = useBench((s) => s.labMode ?? "teach"),
    hunting = useBench((s) => s.stash?.by === "hunt"),
    moduleId = useBench((s) => s.moduleId),
    borrowed = useBench(lent),
    redoable = useBench(canRedo),
    wires = useBench((s) => s.wires.length);
  const full = useFull();
  const inside = useInExperiment();
  const { phone } = usePhone();
  const { choice, choose } = useTheme();
  const text = useTextSize();
  const item = (id: string, icon: string, text: string, run: () => void, on: boolean, value?: string, off?: boolean) => (
    <button key={id} className="task" {...{ [`data-${id}`]: "" }} disabled={off} style={off ? { opacity: 0.45 } : undefined} aria-current={on ? "page" : undefined} onClick={() => (run(), close())}>
      <Icon name={icon} size={18} className="shrink-0" /> <span className="min-w-0 flex-1" lang={id === "lang" ? (lang === "ar" ? "en" : "ar") : undefined}>{text}</span>
      {value && <span className="text-[.75rem] text-[var(--color-mute)]">{value}</span>}
    </button>
  );
  const page = (id: "saves" | "help") => (
    <button className="task" data-tour={id} aria-current={panel === id ? "page" : undefined} onClick={() => (panel !== id && st.setPanel(id), close())}>
      <Icon name={id} size={18} className="shrink-0" /> <span className="min-w-0 flex-1">{t(id === "saves" ? "myWork" : "help")}</span>
    </button>
  );
  const rule = "mt-1 border-t border-[var(--color-edge)] pt-1 first:mt-0 first:border-0";
  return (
    <div role="group" aria-label={t("more")} data-more-menu className={`popover absolute top-[calc(100%+0.5rem)] z-40 flex max-h-[calc(100dvh-var(--top-h)-var(--nav-h,0px)-1rem)] w-[min(18rem,calc(100vw-1.5rem))] flex-col gap-0.5 overflow-y-auto ${start ? "start-0" : "end-0"}`}>
      {phone && !full && (
        <div className={CLOUD || inside || panel !== "none" ? "mb-1 border-b border-[var(--color-edge)] pb-1" : ""}>
          {item("redo", "redo", t("redo"), () => st.redo(), false, undefined, !redoable)}
          {item("clear", "clear", t("clearAll"), () => st.clearWires(), false, String(wires), !wires)}
          <label className="flex items-center gap-2 px-2.5 py-1 text-[.8125rem]">
            <Icon name="board" size={18} className="shrink-0" /> <span className="shrink-0">{t("module")}</span>
            <select data-board disabled={borrowed} value={moduleId} onChange={(e) => (changeBoard(e.target.value), close())} className="min-w-0 flex-1" aria-label={t("module")}>
              {MODULES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name[lang]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {(inside || (phone && !full && panel !== "none")) && page("saves")}
      {CLOUD && item("account", "account", t("account"), () => panel !== "account" && st.setPanel("account"), panel === "account")}
      {CLOUD && !hunting && item("share", "share", t("share"), () => panel !== "share" && st.setPanel("share"), panel === "share")}
      <div className={`${rule} px-2.5 pb-1 !pt-2`}>
        <span id="lab-mode" className="flex items-center gap-2 text-[.8125rem]">
          <Icon name="flask" size={18} className="shrink-0" /> {t("modeBtn")}
        </span>
        <div role="radiogroup" aria-labelledby="lab-mode" data-lab-mode className="mt-1.5 grid grid-cols-2 gap-1 rounded-full bg-[var(--color-wash)] p-1">
          {(["teach", "real"] as const).map((m) => (
            <button key={m} role="radio" aria-checked={mode === m} data-mode={m} data-on={mode === m} className="btn btn-ghost justify-center !px-1 !text-[.75rem]" onClick={() => st.setLabMode(m)}>
              {t(`mode_${m}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="px-2.5 pb-1 pt-1.5">
        <span id="text-size" className="flex items-center gap-2 text-[.8125rem]">
          <Icon name="textSize" size={18} className="shrink-0" /> {t("textSize")}
        </span>
        <div role="radiogroup" aria-labelledby="text-size" className="mt-1.5 grid grid-cols-4 gap-1 rounded-full bg-[var(--color-wash)] p-1" dir="ltr">
          {SIZES.map((x) => (
            <button key={x} role="radio" aria-checked={text.size === x} data-text-size={x} data-on={text.size === x} className="btn btn-ghost justify-center !px-0 !text-[.75rem]" onClick={() => text.choose(x)}>
              {x}%
            </button>
          ))}
        </div>
      </div>
      <div className="px-2.5 pb-1 pt-1.5">
        <span id="look" className="flex items-center gap-2 text-[.8125rem]">
          <Icon name="moon" size={18} className="shrink-0" /> {t("look")}
        </span>
        <div role="radiogroup" aria-labelledby="look" className="mt-1.5 grid grid-cols-[auto_auto_auto] gap-1 rounded-full bg-[var(--color-wash)] p-1">
          {LOOKS.map((x) => (
            <button key={x} role="radio" aria-checked={choice === x} data-look={x} data-on={choice === x} className="btn btn-ghost justify-center !px-1 !text-[.75rem]" onClick={() => choose(x)}>
              {t(`look_${x}`)}
            </button>
          ))}
        </div>
      </div>
      <button className="task" role="switch" data-sound aria-checked={sound} onClick={() => st.setSound(!sound)}>
        <Icon name={sound ? "soundOn" : "soundOff"} size={18} className="shrink-0" /> <span className="min-w-0 flex-1">{t("sound")}</span>
        <span className="text-[.75rem] text-[var(--color-mute)]">{t(sound ? "isOn" : "isOff")}</span>
      </button>
      {phone && item("lang", "lang", lang === "ar" ? "English" : "العربية", () => st.setLang(lang === "ar" ? "en" : "ar"), false)}
      {phone && page("help")}
    </div>
  );
}

/** the way back of a phone: one place up */
function back() {
  const s = useBench.getState(),
    ui = useUi.getState();
  // the page of the currents covers a phone: back from it is where it was opened from
  if (ui.schematic && ui.schematicView === "flow") {
    ui.setInside(false);
    useUi.setState({ schematicView: "drawing" });
    if (s.panel === "none" && s.experimentId) useBench.getState().setPanel("experiment");
    return;
  }
  if (s.panel === "none" || (s.panel === "experiment" && (ui.expList || !s.experimentId))) return goHome();
  if (s.panel === "experiment") return void useUi.setState({ expList: true });
  // a page that was opened over the bench gives it back
  useBench.setState({ panel: "none" });
}

/**
 * The bar at the top: the lab's name, its places, and the rest behind the student's own picture.
 * Whatever is added to the lab goes into one of them, not onto the bar (PROGRESS.md).
 * While an experiment is open its stages stand where the places are (ExperimentPanel).
 */
export function TopBar() {
  const { t, lang } = useT();
  const ar = lang === "ar";
  const panel = useBench((s) => s.panel);
  const where = useBench((s) => (s.stash?.by === "hunt" ? t("hunt") : s.stash?.by === "shared" ? `${t("share")}: ${s.stash.title}` : s.task ? `${t("task")}: ${s.task.spec.title}` : null));
  const sealed = useSealed((s) => s.at);
  const { phone, landscape, narrow } = usePhone();
  const places = usePlaces();
  const inside = useInExperiment();
  const full = useFull();
  const schematic = useUi((s) => s.schematic);
  // everything under the bar is placed by its height
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => root.setProperty("--top-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => (ro.disconnect(), void root.removeProperty("--top-h"));
  }, []);
  const menu = useMenu<"more">();
  const sub = where ?? (sealed ? t("lastSeal").replace("{d}", sealDate(sealed)) : null);
  const name = (size: number, small: boolean) => (
    <button className="name pointer-events-auto min-w-0" data-logo aria-label={`${ar ? "مختبر الدوائر الإلكترونية" : "Electronic Circuits Lab"}: ${t("home")}`} onClick={goHome}>
      <Wordmark ar={ar} size={size} sub={sub} compact={small} />
    </button>
  );
  const more = (face: boolean, start = false) => (
    <div ref={menu.box} className="pointer-events-auto relative shrink-0">
      <button className={face ? "avatar" : "round"} aria-label={t("more")} title={t("more")} data-more {...menu.button("more")}>
        {face ? <Face /> : <Icon name="more" size={22} />}
      </button>
      {menu.open && <More start={start} close={() => menu.setOpen(null)} />}
    </div>
  );
  const help = (
    <button className="round pointer-events-auto" data-tour="help" aria-label={t("help")} title={t("help")} data-on={panel === "help"} onClick={() => panel !== "help" && useBench.getState().setPanel("help")}>
      <Icon name="help" size={22} />
    </button>
  );
  if (phone)
    // on its side with the schematic open, the drawing has the start half of the screen
    return (
      <header ref={bar} data-topbar className={`top-bar pointer-events-none absolute inset-x-0 top-0 z-[34] flex items-center justify-between gap-2 ${landscape ? "px-3 py-1.5" : "px-3 pb-1 pt-[max(0.6rem,env(safe-area-inset-top))]"}`}>
        {full === "home" ? (
          more(true, true)
        ) : (
          <button className={`round pointer-events-auto ${landscape && schematic ? "invisible" : ""}`} data-all={inside || undefined} aria-label={t("goBack")} onClick={back}>
            <Back />
          </button>
        )}
        {!(landscape && schematic) && name(landscape ? 30 : 34, true)}
        {landscape && !inside && !schematic && <Places places={places} />}
        {full === "home" ? help : more(false)}
      </header>
    );
  return (
    <header ref={bar} data-topbar className={`top-bar pointer-events-none absolute inset-x-0 top-0 z-[34] grid items-center gap-x-3 gap-y-2 ${narrow ? "grid-cols-[1fr_auto] px-4 pb-1 pt-3" : "grid-cols-[1fr_auto_1fr] px-7 pb-2 pt-4"}`}>
      {name(narrow ? 40 : 46, narrow)}
      {!inside && (
        <nav aria-label={t("places")} className={`glass pills pointer-events-auto justify-self-center ${narrow ? "order-3 col-span-2" : ""}`}>
          {places.map((p) => (
            <button key={p.id} {...p.mark} aria-current={p.on ? "page" : undefined} onClick={p.go}>
              {t(p.word)}
            </button>
          ))}
        </nav>
      )}
      {inside && <span aria-hidden className={`min-h-[3.45rem] ${narrow ? "order-3 col-span-2" : ""}`} />}
      <div className="flex items-center gap-2 justify-self-end">
        <button className="round pill-key pointer-events-auto" data-lang lang={ar ? "en" : "ar"} onClick={() => useBench.getState().setLang(ar ? "en" : "ar")}>
          {ar ? "English" : "العربية"}
        </button>
        {help}
        {more(true)}
      </div>
    </header>
  );
}

/** the places as a floating bar of signs: at the foot of an upright phone, in the top bar when it lies */
function Places({ places }: { places: ReturnType<typeof usePlaces> }) {
  const { t } = useT();
  const at = places.findIndex((p) => p.on);
  return (
    <nav aria-label={t("places")} data-nav className="foot pointer-events-auto" style={{ "--at": at } as React.CSSProperties}>
      {at >= 0 && <i aria-hidden />}
      {places.map((p) => (
        <button key={p.id} {...p.mark} aria-label={t(p.word)} title={t(p.word)} aria-current={p.on ? "page" : undefined} onClick={p.go}>
          <Icon name={p.icon} size={22} />
        </button>
      ))}
    </nav>
  );
}
export function Foot() {
  const { phone, landscape } = usePhone();
  const places = usePlaces();
  const inside = useInExperiment();
  const full = useFull();
  const panel = useBench((s) => s.panel);
  // over the bench only while nothing else stands at the foot of the screen
  const drawer = useUi((s) => s.partsOpen);
  const sheet = useBench((s) => s.moduleId === "breadboard" && drawer && !s.placing);
  // the card of the guide or of the tour stands over the bench too: together they would leave too little of it
  const card = useUi((s) => s.guide),
    tour = useTour((s) => s.on && !s.places);
  const here = phone && !landscape && !inside && (!!full || panel === "saves" || (panel === "none" && !sheet && !card && !tour));
  useEffect(() => {
    if (!here) return;
    const root = document.documentElement.style;
    root.setProperty("--nav-h", "calc(max(2.75rem, 44px) + 1.1rem + env(safe-area-inset-bottom))");
    return () => void root.removeProperty("--nav-h");
  }, [here]);
  if (!here) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[34] px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
      <Places places={places} />
    </div>
  );
}
