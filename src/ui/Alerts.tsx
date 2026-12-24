"use client";
import { Icon } from "./icons";
import { useBench } from "@/store/bench";
import { retrySimulation, useSim } from "@/lab/simController";
import { SOURCE_LIMITS } from "@/lab/netlist";
import { reading } from "@/lab/units";
import { useHeat } from "@/lab/heat";
import { THERMAL_SPEED } from "@/lab/realism";
import { ELEVATED, levelOf } from "@/lab/thermal";
import { useT } from "./i18n";
import { openInstruments, useUi } from "./uiState";

const pill = "glass flex min-h-11 items-center gap-2 rounded-full px-3.5 py-1 text-xs";

/** realistic fault indicators: supplies in current limit, overheating and burnt parts */
export function Alerts() {
  const { t } = useT();
  const overload = useSim((s) => s.readings.overload);
  const stress = useSim((s) => s.readings.stress);
  const damaged = useBench((s) => s.damaged ?? []);
  const fuses = useBench((s) => s.fuses ?? []);
  const speed = useBench((s) => THERMAL_SPEED[s.labMode ?? "teach"]);
  const { h, label } = useHeat();
  const veil = useUi((s) => s.veil);
  const panel = useBench((s) => s.panel !== "none");
  const drawing = useUi((s) => s.schematic);
  const error = useSim((s) => s.error);
  const unsettled = useSim((s) => s.unsettled);
  // parts above their rating now, or still hot from before; burnt ones have their own line
  const hot = [...new Set([...stress.map((q) => q.id), ...Object.keys(h).filter((id) => h[id] >= ELEVATED)])].filter((id) => !damaged.includes(id));
  const names = veil ? [] : [...new Set(overload.map((id) => SOURCE_LIMITS[id]?.name ?? id))];
  if (!error && !unsettled && !names.length && !hot.length && !damaged.length && !fuses.length) return null;
  return (
    // on a wide screen the lines stand in what an open panel (end) and the schematic (start) leave free
    <div
      className={`pointer-events-none absolute inset-x-0 top-[calc(6.3rem+var(--top-x,0px)+var(--share-h,0px))] z-20 flex flex-col items-center gap-1.5 px-2 text-[.8125rem] md:top-[calc(var(--top-h,4.4rem)+var(--share-h,0px)+var(--read-h,0px))] md:text-sm [@media(max-height:519px)]:top-[calc(4.4rem+var(--share-h,0px))] [&>*]:pointer-events-auto ${
        panel ? "md:end-[var(--side-w,0rem)]" : ""
      } ${drawing ? `md:start-[calc(max(21rem,min(44rem,46vw))+0.9rem)] ${panel ? "" : "md:max-xl:top-[calc(var(--top-h,4.4rem)+11.2rem)]"}` : ""}`}
    >
      {error && (
        <div role="alert" className="glass flex max-w-[26rem] items-start gap-3 rounded-2xl !border-[var(--color-bad)]/50 px-4 py-3 text-xs">
          <div>
            <div className="font-semibold text-bad-ink">{t("simFailTitle")}</div>
            <div className="mt-1 leading-relaxed">{t(`simFail_${error}`)}</div>
          </div>
          <button className="btn shrink-0" onClick={retrySimulation}>
            {t("simRetry")}
          </button>
        </div>
      )}
      {unsettled && <div role="status" className="glass rounded-full px-3 py-1.5 text-xs">{t("simUnsettled")}</div>}
      {names.length > 0 && (
        <button className={`${pill} !border-[var(--color-bad)]/40 text-bad-ink`} data-alert="overload" onClick={() => openInstruments("sources")}>
          <Icon name="bolt" size={16} className="shrink-0 text-hot" />
          <span>
            {t("overload")}: <b dir="ltr">{names.join(", ")}</b>
          </span>
        </button>
      )}
      {fuses.length > 0 && (
        <button className={pill} data-alert="fuse" onClick={() => openInstruments("meters")}>
          <Icon name="bolt" size={16} className="shrink-0 text-bad-ink" />
          <span>
            {t("fuseBlown")} <bdi>{fuses.map((f) => (f === "dmm" ? 1 : 2)).join(" + ")}</bdi> · <u>{t("why")}</u>
          </span>
        </button>
      )}
      {hot.length > 0 && veil && (
        <div role="status" className={`${pill} text-warn-ink`} data-alert="hot">
          <Icon name="flame" size={16} className="shrink-0 text-hot" /> {t("smellsHot")}
        </div>
      )}
      {hot.length > 0 && !veil && (
        <button className={`${pill} text-warn-ink`} data-alert="hot" onClick={() => openInstruments("heat")}>
          <Icon name="flame" size={16} className="shrink-0 text-hot" />
          <span className="text-start">
            {hot.slice(0, 3).map((id) => {
              const q = stress.find((x) => x.id === id);
              return (
                <span key={id} className="me-2 inline-block whitespace-nowrap">
                  <b dir="ltr">{q?.label ?? label[id] ?? id.slice(2)}</b> {t(q && (h[id] ?? 0) < ELEVATED ? "heating" : `lv_${levelOf(h[id] ?? 0)}`)}{" "}
                  <bdi dir="ltr" className="font-mono">
                    {Math.round((h[id] ?? 0) * 100)}%{q ? ` · ${reading(q.power, "W")} / ${reading(q.rating, "W")}` : ""}
                  </bdi>
                </span>
              );
            })}
            {hot.length > 3 && <bdi>+{hot.length - 3} </bdi>}
            <bdi dir="ltr" className="whitespace-nowrap text-[.6875rem] opacity-80" title={t("heatSpeed")}>
              ⏱ ×{speed}
            </bdi>
          </span>
        </button>
      )}
      {damaged.length > 0 && (
        <div className={pill}>
          <Icon name="burst" size={16} className="me-1 align-[-3px] text-bad-ink" />{t("burnt")}: <span dir="ltr">{damaged.map((d) => d.replace(/^[mu]\./, "")).join(", ")}</span>
          {/* in a challenge parts are replaced on its own page, one by one */}
          {!veil && (
            <button className="btn min-h-11 shrink-0 !rounded-full" onClick={() => useBench.getState().repairAll()}>
              {t("replace")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
