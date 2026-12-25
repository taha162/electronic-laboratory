"use client";
/** The part itself, large, beside its page on a wide screen: the glass diode with its layers named, or the picture of the crystal; and the voltage across it on a scale. */
import type { CSSProperties } from "react";
import type { View } from "@/lab/microscope";
import { show } from "@/lab/microscope";
import type { L10n } from "@/lab/experiments";
import { Eq } from "../lab/Eq";
import { useT } from "../i18n";
import { useMicro } from "./store";
import { Inside, Key } from "./Inside";
import { KIND } from "./Tags";
import { W } from "./words";

const l = (en: string, ar: string): L10n => ({ en, ar });
/** in the units of the picture (1200 wide): the point meant, and where its name stands */
const NAMES = [
  { id: "p", at: [557, 372], to: [250, 78], name: l("P layer", "طبقة P"), what: l("the anode", "الأنود") },
  { id: "n", at: [598, 306], to: [640, 58], name: l("N layer", "طبقة N"), what: l("the cathode", "الكاثود") },
  { id: "ring", at: [676, 372], to: [890, 668], name: l("The band", "الحلقة"), what: l("marks the cathode", "تدل على الكاثود") },
] as const;

/** a glass diode with its two layers and its band; the light in it follows its state */
export function Glass({ v }: { v: View }) {
  const { lang } = useT();
  const lit = v.region?.id === "forward" || v.region?.id === "breakdown";
  return (
    <figure className="glass-part" role="img" aria-label={NAMES.map((n) => `${n.name[lang]}: ${n.what[lang]}`).join(lang === "ar" ? "، " : ", ")} data-glass={lit ? "on" : "off"}>
      <i aria-hidden className="glass-floor" />
      <i aria-hidden className="glass-light" />
      <img src="/art/diode.webp" alt="" draggable={false} />
      <svg viewBox="0 0 1200 760" aria-hidden>
        {NAMES.map((n) => (
          <g key={n.id}>
            <path d={`M${n.at[0]} ${n.at[1]}L${n.to[0]} ${n.to[1]}`} />
            <circle cx={n.at[0]} cy={n.at[1]} r="17" className="fill-white/45" />
            <circle cx={n.at[0]} cy={n.at[1]} r="9" className="glass-dot" />
          </g>
        ))}
      </svg>
      {NAMES.map((n) => (
        <span key={n.id} aria-hidden className="glass-name" style={{ left: `${n.to[0] / 12}%`, top: `${n.to[1] / 7.6}%` }}>
          <b>{n.name[lang]}</b>
          <span>{n.what[lang]}</span>
        </span>
      ))}
    </figure>
  );
}

const nice = (x: number) => {
  const e = 10 ** Math.floor(Math.log10(x || 1));
  return [1, 2, 5, 10].map((k) => k * e).find((s) => s >= x * 0.999)!;
};
/** a rule with the voltage across the part marked on it */
function Rule({ v }: { v: View }) {
  const { lang } = useT();
  const row = v.rows.find((r) => ["V_{AK}", "V_{CE}", "V_{EC}", "V_{DS}"].includes(r.sym));
  const x = v.known && row && row.value !== null ? row.value : null;
  if (!row) return null;
  const end = Math.max(1, nice(Math.abs(x ?? 0)));
  const [lo, hi] = (x ?? 0) < -0.02 ? [-end, 0] : [0, end];
  const at = x === null ? 0 : (hi - x) / (hi - lo);
  return (
    <div className="v-rule" dir="ltr" data-rule>
      <span className="v-rule-name" dir={lang === "ar" ? "rtl" : "ltr"}>
        <Eq s={row.sym} />
      </span>
      <span className="v-rule-bar">
        {Array.from({ length: 11 }, (_, k) => (
          <span key={k} data-tick={k % 5 === 0 || undefined}>
            {k % 5 === 0 && <bdi>{show(hi - ((hi - lo) * k) / 10, "V").replace(/^(−?\d+)\.0+ /, "$1 ")}</bdi>}
          </span>
        ))}
        {x !== null && (
          <span className="v-rule-mark" style={{ top: `${Math.min(1, Math.max(0, at)) * 100}%` }}>
            <bdi>{show(x, "V")}</bdi>
          </span>
        )}
      </span>
    </div>
  );
}

export const canStage = (v: View | null): v is View => !!v && v.level === "full" && v.state !== "burnt";
export const isGlass = (v: View) => v.kind === "D" || v.kind === "Z";

export function Stage({ v, model }: { v: View; model?: string }) {
  const { lang } = useT();
  const moving = useMicro((s) => s.moving);
  return (
    <section className="micro-stage" aria-label={W.inside[lang]} data-micro-stage data-moving={moving || undefined}>
      <Rule v={v} />
      {isGlass(v) ? (
        <Glass v={v} />
      ) : (
        <div className="tile crystal rise" style={{ "--i": 0 } as CSSProperties}>
          {v.region ? (
            <>
              <Inside v={v} moving={moving} model={model} />
              <Key v={v} />
            </>
          ) : (
            <p className="p-8 text-center">{W.nothing[lang]}</p>
          )}
        </div>
      )}
      <div className="stage-foot">
        <span className="text-[.8125rem] text-[var(--color-mute)]">
          {KIND.illus.name[lang]}: {KIND.illus.what[lang]}
        </span>
        <button className="btn" data-stage-off onClick={() => useMicro.setState({ stage: false })}>
          {W.seeBench[lang]}
        </button>
      </div>
    </section>
  );
}
