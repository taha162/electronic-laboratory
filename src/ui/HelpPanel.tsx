"use client";
import { CLOUD } from "@/cloud/config";
import { useBench } from "@/store/bench";
import { Panel } from "./Panel";
import { Icon } from "./icons";
import { useT } from "./i18n";
import { useOffline } from "./offline";
import { useTheme, type ThemeChoice } from "./theme";
import { startTour } from "./tourStore";

const LOOKS: ThemeChoice[] = ["auto", "light", "dark"];

export function HelpPanel() {
  const { t, tl } = useT();
  const { choice, choose } = useTheme();
  const { state, online, installed, install } = useOffline();
  // a challenge keeps the table as it is
  const hunting = useBench((s) => s.stash?.by === "hunt");
  return (
    <Panel title={t("help")} onClose={() => useBench.getState().setPanel("none")}>
      <button className="btn btn-primary mb-1.5 w-full" data-tour-again disabled={hunting} onClick={startTour}>
        <Icon name="play" size={16} /> {t("tourAgain")}
      </button>
      <p className="text-[12px] leading-relaxed text-[var(--color-mute)]">{t(hunting ? "tourNotNow" : "tourAbout")}</p>

      <h3 className="sec" id="look">
        {t("look")}
      </h3>
      <div role="radiogroup" aria-labelledby="look" className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--color-wash)] p-1">
        {LOOKS.map((x) => (
          <button key={x} role="radio" aria-checked={choice === x} data-look={x} data-on={choice === x} className="btn min-h-11 justify-center" onClick={() => choose(x)}>
            {t(`look_${x}`)}
          </button>
        ))}
      </div>

      <h3 className="sec">{t("howTo")}</h3>
      <ul className="flex flex-col gap-2 text-[13px] leading-relaxed">
        {tl("helpBody").map((l) => (
          <li key={l} className="rounded-xl bg-[var(--color-wash)] px-3 py-2">
            {l}
          </li>
        ))}
      </ul>

      <h3 className="sec">{t("net")}</h3>
      <div data-offline={state} className="flex flex-col gap-2 text-[13px] leading-relaxed">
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
