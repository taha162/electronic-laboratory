"use client";
import { useBench } from "@/store/bench";
import { Panel } from "./ExperimentPanel";
import { useT } from "./i18n";

export function HelpPanel() {
  const { t, tl } = useT();
  return (
    <Panel title={t("help")} onClose={() => useBench.getState().setPanel("none")}>
      <ul className="flex flex-col gap-2 text-[13px] leading-relaxed">
        {tl("helpBody").map((l) => (
          <li key={l} className="rounded-lg bg-white/[0.04] px-3 py-2">
            {l}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

