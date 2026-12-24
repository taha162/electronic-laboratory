"use client";
import { useBench } from "@/store/bench";
import { Panel } from "./Panel";
import { useT } from "./i18n";

/** what stands in the place of a page that belongs to the student's own bench while a challenge has the table */
export function HuntBusy({ title }: { title: string }) {
  const { t } = useT();
  const { setPanel } = useBench.getState();
  return (
    <Panel title={title} onClose={() => setPanel("none")}>
      <p className="text-[.84375rem] leading-relaxed">{t("huntBusy")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => setPanel("hunt")}>
          {t("huntOpen")}
        </button>
        <button className="btn" onClick={() => void import("@/lab/huntStore").then((m) => m.leaveHunt())}>
          {t("huntLeave")}
        </button>
      </div>
    </Panel>
  );
}
