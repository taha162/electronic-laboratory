"use client";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { CLOUD } from "@/cloud/config";
import { canRedo, canUndo, lent, useBench } from "@/store/bench";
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
import { roomForSix, usePhone } from "./usePhone";
import { useTheme, type ThemeChoice } from "./theme";
import { SIZES, useTextSize } from "./textSize";
import { useMenu } from "./useMenu";

const LOOKS: ThemeChoice[] = ["auto", "light", "dark"];

/** whose bench this is, when it is not the student's own */
function useWhere() {
  const { t } = useT();
  return useBench((s) => (s.stash?.by === "hunt" ? t("hunt") : s.stash?.by === "shared" ? `${t("share")}: ${s.stash.title}` : s.task ? `${t("task")}: ${s.task.spec.title}` : null));
}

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
    undoable = useBench(canUndo),
    redoable = useBench(canRedo),
    wires = useBench((s) => s.wires.length);
  const where = useWhere();
  const full = useFull();
  const inside = useInExperiment();
  const { phone } = usePhone();
  const docked = useUi((s) => s.schematic);
  const { choice, choose } = useTheme();
  const text = useTextSize();
  const bench = phone && !full;
  const item = (id: string, icon: string, word: string, run: () => void, { on, off, name, value }: { on?: boolean; off?: boolean; /** the whole of it, where the line has room for a word only */ name?: string; value?: ReactNode } = {}) => (
    <button key={id} className="task" {...{ [`data-${id}`]: "" }} disabled={off} aria-label={name} title={name} aria-current={on ? "page" : undefined} onClick={() => (run(), close())}>
      <Icon name={icon} size={17} className="shrink-0" /> <span className="min-w-0 flex-1 truncate" lang={id === "lang" ? (lang === "ar" ? "en" : "ar") : undefined}>{word}</span>
      {value}
    </button>
  );
  const page = (id: "saves" | "help") => (
    <button className="task" data-tour={id} aria-current={panel === id ? "page" : undefined} onClick={() => (panel !== id && st.setPanel(id), close())}>
      <Icon name={id} size={17} className="shrink-0" /> <span className="min-w-0 flex-1 truncate">{t(id === "saves" ? "myWork" : "help")}</span>
    </button>
  );
  /** one choice of a few: its sign, then the choices themselves */
  const setting = <T extends string | number>(id: string, icon: string, name: string, all: readonly T[], now: T, set: (x: T) => void, word: (x: T) => string) => (
    <div className="setting">
      <Icon name={icon} size={17} className="shrink-0" />
      <div role="radiogroup" aria-label={name} title={name} data-lab-mode={id === "mode" ? "" : undefined} dir={id === "text-size" ? "ltr" : undefined}>
        {all.map((x) => (
          <button key={x} role="radio" aria-checked={now === x} {...{ [`data-${id}`]: x }} data-on={now === x} onClick={() => set(x)}>
            {word(x)}
          </button>
        ))}
      </div>
    </div>
  );
  const speak = item("lang", "lang", lang === "ar" ? "English" : "العربية", () => st.setLang(lang === "ar" ? "en" : "ar"));
  const noise = (
    <button className="task" role="switch" data-sound aria-checked={sound} onClick={() => st.setSound(!sound)}>
      <Icon name={sound ? "soundOn" : "soundOff"} size={17} className="shrink-0" /> <span className="min-w-0 flex-1 truncate">{t("sound")}</span>
      <span className={phone ? "sr-only" : "text-[.75rem] text-[var(--color-mute)]"}>{t(sound ? "isOn" : "isOff")}</span>
    </button>
  );
  const pages = [
    (inside || (bench && panel !== "none")) && <Fragment key="saves">{page("saves")}</Fragment>,
    CLOUD && item("account", "account", t("account"), () => panel !== "account" && st.setPanel("account"), { on: panel === "account" }),
    CLOUD && !hunting && item("share", "share", t("share"), () => panel !== "share" && st.setPanel("share"), { on: panel === "share" }),
  ].filter(Boolean);
  return (
    <div role="group" aria-label={t("more")} data-more-menu className={`popover more-menu absolute top-[calc(100%+0.4rem)] z-40 ${start ? "start-0" : "end-0"}`}>
      {bench && (
        <>
          {where && (
            <p className="truncate px-2.5 pb-0.5 pt-1.5 text-[.75rem] text-[var(--color-mute)]" data-where>
              {where}
            </p>
          )}
          {!roomForSix(docked) && item("undo", "undo", t("undo"), () => st.undo(), { off: !undoable })}
          <div className="two">
            {item("redo", "redo", t("redo"), () => st.redo(), { off: !redoable })}
            {item("clear", "clear", t("clearShort"), () => st.clearWires(), { off: !wires, name: `${t("clearAll")} (${wires})` })}
          </div>
          <label className="setting" title={t("module")}>
            <Icon name="board" size={17} className="shrink-0" />
            <select data-board disabled={borrowed} value={moduleId} onChange={(e) => (changeBoard(e.target.value), close())} aria-label={t("module")}>
              {MODULES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name[lang]}
                </option>
              ))}
            </select>
          </label>
          <hr />
        </>
      )}
      {pages}
      {pages.length > 0 && <hr />}
      {setting("mode", "flask", t("modeBtn"), ["teach", "real"] as const, mode, (m) => st.setLabMode(m), (m) => t(`mode_${m}`))}
      {setting("text-size", "textSize", t("textSize"), SIZES, text.size, (x) => text.choose(x), (x) => `${x}%`)}
      {setting("look", "moon", t("look"), LOOKS, choice, (x) => choose(x), (x) => t(`look_${x}`))}
      {phone ? (
        <>
          <hr />
          <div className="two">
            {noise}
            {speak}
          </div>
          {page("help")}
        </>
      ) : (
        noise
      )}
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
  const where = useWhere();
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
  const sign = phone ? 20 : 22;
  const more = (face: boolean, start = false) => (
    <div ref={menu.box} className="pointer-events-auto relative shrink-0">
      <button className={face ? "avatar" : "round"} aria-label={t("more")} title={t("more")} data-more {...menu.button("more")}>
        {face ? <Face size={phone ? 44 : 52} /> : <Icon name="more" size={sign} />}
      </button>
      {menu.open && <More start={start} close={() => menu.setOpen(null)} />}
    </div>
  );
  const help = (
    <button className="round pointer-events-auto" data-tour="help" aria-label={t("help")} title={t("help")} data-on={panel === "help"} onClick={() => panel !== "help" && useBench.getState().setPanel("help")}>
      <Icon name="help" size={sign} />
    </button>
  );
  if (phone)
    // over the bench the tools stand between the two keys (Dock); the name has its place on the pages that take the whole screen.
    // On its side with the schematic open, the drawing has the start half of the screen
    return (
      <header ref={bar} data-topbar data-of-phone className="top-bar pointer-events-none absolute inset-x-0 top-0 z-[34] flex items-center justify-between gap-1">
        {full === "home" ? (
          more(true, true)
        ) : (
          <button className={`round pointer-events-auto ${landscape && schematic ? "invisible" : ""}`} data-all={inside || undefined} aria-label={t("goBack")} onClick={back}>
            <Back size={20} />
          </button>
        )}
        {full && name(28, true)}
        {!full && <span aria-hidden className="flex-1" />}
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
          <Icon name={p.icon} size={20} />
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
    root.setProperty("--nav-h", "calc(var(--tap) + 1.1rem + env(safe-area-inset-bottom))");
    return () => void root.removeProperty("--nav-h");
  }, [here]);
  if (!here) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[34] px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
      <Places places={places} />
    </div>
  );
}
