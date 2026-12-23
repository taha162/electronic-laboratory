"use client";
import { useBench } from "@/store/bench";
import { Panel } from "./Panel";
import { Icon } from "./icons";
import { useT } from "./i18n";
import { startTour } from "./tourStore";

export function HelpPanel() {
  const { t, tl } = useT();
  // a challenge keeps the table as it is
  const hunting = useBench((s) => s.stash?.by === "hunt");
  return (
    <Panel title={t("help")} onClose={() => useBench.getState().setPanel("none")}>
      <button className="btn btn-primary mb-1.5 w-full" data-tour-again disabled={hunting} onClick={startTour}>
        <Icon name="play" size={16} /> {t("tourAgain")}
      </button>
      <p className="mb-3 text-[11.5px] leading-relaxed text-[var(--color-mute)]">{t(hunting ? "tourNotNow" : "tourAbout")}</p>
      <ul className="flex flex-col gap-2 text-[13px] leading-relaxed">
        {tl("helpBody").map((l) => (
          <li key={l} className="rounded-xl bg-[var(--color-wash)] px-3 py-2">
            {l}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

