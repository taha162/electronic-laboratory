"use client";
import { Icon } from "./icons";
import { useState } from "react";
import { useBench } from "@/store/bench";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { useT } from "./i18n";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";

/** the lab's name, printed like the trainer's own nameplate */
function Nameplate({ compact }: { compact: boolean }) {
  const { t, lang } = useT();
  const expId = useBench((s) => s.experimentId);
  const step = useBench((s) => s.step);
  const exp = expId ? EXPERIMENT_BY_ID[expId] : null;
  return (
    <div className={`enamel pointer-events-auto flex shrink-0 items-center rounded-md ${compact ? "gap-1.5 px-2 py-1.5" : "gap-2.5 px-3 py-2"}`}>
      <span className="screw !h-2 !w-2" />
      <div className="leading-tight">
        <div className={`font-bold italic tracking-tight ${compact ? "text-[12px]" : "text-[14px]"}`}>{compact ? (lang === "ar" ? "مختبر الدوائر" : "Circuits Lab") : t("appTitle")}</div>
        {!compact && (
          <div className="text-[10.5px] text-black/60">
            {exp ? `${lang === "ar" ? "التجربة" : "Exp."} ${exp.no} · ${exp.title[lang]} · ${t("step")} ${step + 1}/${exp.steps.length}` : t("appSub")}
          </div>
        )}
      </div>
      <span className="screw !h-2 !w-2" />
    </div>
  );
}

export function TopBar() {
  const { t, lang } = useT();
  const panel = useBench((s) => s.panel);
  const sound = useBench((s) => s.sound);
  const insight = useUi((s) => s.insight);
  const st = useBench.getState();
  const [more, setMore] = useState(false);
  const { phone } = usePhone();
  const cap = phone ? "btn key-cap" : "btn";
  const extras = (
    <>
      <button className="btn" data-on={sound} title={t("sound")} onClick={() => st.setSound(!sound)}>
        <Icon name={sound ? "soundOn" : "soundOff"} /> {phone && <span>{t("sound")}</span>}
      </button>
      <button className="btn" data-on={panel === "help"} onClick={() => st.setPanel("help")}>
        <Icon name="help" /> {phone && <span>{t("help")}</span>}
      </button>
      <button className="btn font-semibold" onClick={() => st.setLang(lang === "ar" ? "en" : "ar")}>
        {lang === "ar" ? "EN" : "عربي"}
      </button>
    </>
  );
  return (
    <div className={`pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between ${phone ? "gap-1.5 p-2" : "flex-wrap gap-2 p-3"}`}>
      <Nameplate compact={phone} />
      <div className={`glass pointer-events-auto relative flex items-center rounded-xl ${phone ? "gap-1 p-1.5" : "gap-1.5 p-2"}`}>
        <button className={cap} data-on={panel === "experiment"} onClick={() => st.setPanel("experiment")}>
          <Icon name="flask" /> <span>{t("experiments")}</span>
        </button>
        <button className={cap} data-on={panel === "saves"} onClick={() => st.setPanel("saves")}>
          <Icon name="saves" /> <span>{phone ? t("s_saves") : t("saves")}</span>
        </button>
        <button className={cap} data-on={insight} title={t("insightTip")} onClick={() => useUi.getState().setInsight(!insight)}>
          <Icon name="xray" /> <span className={phone ? "" : "hidden lg:inline"}>{phone ? t("s_xray") : t("insight")}</span>
        </button>
        {!phone && <div className="flex items-center gap-1.5">{extras}</div>}
        {/* phones: the rarely used buttons live in a small menu */}
        {phone && (
          <button className={cap} data-on={more} aria-label="more" onClick={() => setMore(!more)}>
            <Icon name="more" /> <span>{t("s_more")}</span>
          </button>
        )}
        {phone && more && (
          <div className="glass absolute end-0 top-[calc(100%+6px)] z-40 flex w-44 flex-col gap-1.5 rounded-xl p-2" onClick={() => setMore(false)}>
            {extras}
          </div>
        )}
      </div>
    </div>
  );
}
