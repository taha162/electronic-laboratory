"use client";
import { CLOUD } from "@/cloud/config";
import { useBench } from "@/store/bench";
import { Panel } from "./Panel";
import { Icon } from "./icons";
import { useT } from "./i18n";
import { useOffline } from "./offline";
import { startTour } from "./tourStore";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";

export function HelpPanel() {
  const { t, tl } = useT();
  const { phone } = usePhone();
  const { state, online, installed, install } = useOffline();
  // a challenge keeps the table as it is
  const hunting = useBench((s) => s.stash?.by === "hunt");
  return (
    <Panel title={t("help")} onClose={() => useBench.getState().setPanel("none")}>
      <button className="btn btn-primary mb-1.5 w-full !whitespace-normal !leading-snug" data-tour-again disabled={hunting} onClick={startTour}>
        <Icon name="play" size={16} /> {t("tourAgain")}
      </button>
      <p className="text-[.75rem] leading-relaxed text-[var(--color-mute)]">{t(hunting ? "tourNotNow" : "tourAbout")}</p>

      {!hunting && (
        <button className="btn mt-3 w-full" data-guide onClick={() => (useUi.getState().setGuide(true), phone && useBench.getState().setPanel("none"))}>
          <Icon name="target" size={16} /> {t("guide")}
        </button>
      )}
      {!hunting && <p className="mt-1.5 text-[.75rem] leading-relaxed text-[var(--color-mute)]">{t("guideTip")}</p>}

      <h3 className="sec">{t("howTo")}</h3>
      <ul className="flex flex-col gap-2 text-[.8125rem] leading-relaxed">
        {tl("helpBody").map((l) => (
          <li key={l} className="rounded-xl bg-[var(--color-wash)] px-3 py-2">
            {l}
          </li>
        ))}
      </ul>

      <h3 className="sec">{t("net")}</h3>
      <div data-offline={state} className="flex flex-col gap-2 text-[.8125rem] leading-relaxed">
        <p className={`flex items-start gap-2 rounded-xl px-3 py-2 ${state === "ready" ? "bg-[var(--color-ok)]/10 text-ok-ink" : "bg-[var(--color-wash)]"}`} role="status">
          {state === "ready" && <Icon name="check" size={16} className="mt-1 shrink-0" />}
          <span>
            {!online && <b>{t("netOff")} </b>}
            {t(`net_${state}`)}
          </span>
        </p>
        <p>{t(CLOUD ? "netWorkAccount" : "netWork")}</p>
        <p>{t(CLOUD ? "netNeedsAccount" : "netNeeds")}</p>
        {install && (
          <button className="btn self-start" onClick={() => void install.prompt().then(() => useOffline.setState({ install: null }))}>
            <Icon name="download" size={16} /> {t("netInstall")}
          </button>
        )}
        {!installed && <p>{t("netHome")}</p>}
      </div>
    </Panel>
  );
}
