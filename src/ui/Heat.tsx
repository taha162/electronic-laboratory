"use client";
/** How hot each part is: it stands beside voltage and current in the look inside the circuit. Every number comes from the last solution. */
import { useBench } from "@/store/bench";
import { useHeat } from "@/lab/heat";
import { useAnalysis } from "@/lab/live";
import { THERMAL_SPEED, type LabMode } from "@/lab/realism";
import { useSim } from "@/lab/simController";
import { FAIL, celsius, heatOf, levelOf, timeToFail } from "@/lab/thermal";
import type { PartDef } from "@/lab/types";
import { reading } from "@/lab/units";
import { useT, type TKey } from "./i18n";

export const LEVEL_COLOR = { normal: "var(--color-ok)", elevated: "var(--warn)", excessive: "var(--hot)", failed: "var(--danger)" } as const;

/** one part's heat: how far it is towards its rated rise (the line), and towards failure */
function HeatBar({ h }: { h: number }) {
  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-wash)] ring-1 ring-[var(--color-edge)]" dir="ltr" aria-hidden>
      <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${Math.min(h / FAIL, 1) * 100}%`, background: LEVEL_COLOR[levelOf(h)] }} />
      <div className="absolute inset-y-0 w-[2px] bg-[var(--color-ink)]" style={{ left: `${100 / FAIL}%` }} />
    </div>
  );
}

const speedText = (mode: LabMode | undefined, t: (k: TKey) => string) => `${t("heatSpeed")}: \u2066×${THERMAL_SPEED[mode ?? "teach"]}\u2069 (${t(mode === "real" ? "heatReal" : "heatFast")})`;

export function Heat({ notes }: { notes: boolean }) {
  const { t } = useT();
  const mode = useBench((s) => s.labMode);
  const loads = useSim((s) => s.readings.loads.parts);
  const failed = useSim((s) => s.error);
  const { h, label } = useHeat();
  const damaged = useBench((s) => s.damaged ?? []);
  const custom = useBench((s) => s.customParts);
  const an = useAnalysis();
  const def = (id: string): PartDef | undefined => an?.parts.get(id)?.def ?? custom.find((p) => `u.${p.id}` === id);
  const ids = [...new Set([...damaged, ...Object.values(loads).filter((l) => l.power / l.rating > 0.01).map((l) => l.id), ...Object.keys(h).filter((id) => h[id] >= 0.02)])].sort((a, b) => (h[b] ?? 0) - (h[a] ?? 0));
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto bg-card px-3 pb-3" data-heat-list>
      {!ids.length && <p className="py-3 text-[.8125rem]">{t(failed ? "noValues" : "heatNone")}</p>}
      {ids.map((id) => {
        const burnt = damaged.includes(id);
        const l = burnt ? undefined : loads[id];
        const x = h[id] ?? 0;
        const load = l ? l.power / l.rating : 0;
        const d = def(id);
        const heat = d ? heatOf(d) : null;
        const c = heat && !burnt ? celsius(heat, x) : null;
        const left = l && load > FAIL ? timeToFail(x, load, l.tau) : null;
        const lv = burnt ? "failed" : levelOf(x);
        return (
          <section key={id} className="border-b border-[var(--color-edge)] py-2.5 last:border-0" data-heat={id} data-level={lv}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[.8125rem]">
              <b dir="ltr">{l?.label ?? label[id] ?? d?.label ?? id.slice(2)}</b>
              <span style={{ color: lv === "normal" ? undefined : LEVEL_COLOR[lv === "elevated" ? "excessive" : lv] }}>
                {t(`lv_${lv}`)}
                {Math.abs(load - x) > 0.02 && !burnt && ` · ${t(load > x ? "heating" : "cooling")}`}
              </span>
            </div>
            <HeatBar h={x} />
            <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[.75rem] text-[var(--color-mute)]">
              <span>
                <bdi className="font-mono text-[var(--color-ink)]">{Math.round(x * 100)} %</bdi>
                {c !== null && (
                  <>
                    {" "}
                    · {t("heatEst")} <bdi className="font-mono text-[var(--color-ink)]">{Math.round(c)} °C</bdi>
                  </>
                )}
              </span>
              {l && !failed && (
                <bdi dir="ltr" className="font-mono">
                  <span className="text-[var(--color-ink)]">{reading(l.power, "W")}</span> / {reading(l.rating, "W")}
                </bdi>
              )}
            </p>
            {left !== null && (
              <p className="mt-1 text-[.75rem] font-semibold text-bad-ink">
                {t("heatFailsIn")} <bdi>{Math.max(1, Math.round(left / THERMAL_SPEED[mode ?? "teach"]))}</bdi> {t("sec")}
              </p>
            )}
            {burnt && (
              <button className="btn btn-primary mt-2 min-h-11" onClick={() => useBench.getState().repair(id)}>
                {t("replace")} <bdi dir="ltr">{d?.label ?? id.slice(2)}</bdi>
              </button>
            )}
          </section>
        );
      })}
      <p className="pt-2 text-[.71875rem] text-[var(--color-mute)]" data-heat-speed>
        {speedText(mode, t)}
      </p>
      {notes && <p className="pt-1 text-[.71875rem] leading-relaxed text-[var(--color-mute)]">{t("heatNote")}</p>}
    </div>
  );
}
