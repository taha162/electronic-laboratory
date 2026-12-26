"use client";
/** "Where does the current go?": what drives the circuit, what the load gets, and the part between them, from the solved circuit. */
import type { CSSProperties, ReactNode } from "react";
import type { Analysis, PartInfo } from "@/lab/analysis";
import { flowSummary, peakOf, type Side } from "@/lab/flowSummary";
import { show } from "@/lab/microscope";
import { useSim } from "@/lab/simController";
import { useBench } from "@/store/bench";
import { useT } from "./i18n";
import { Icon } from "./icons";
import { KINDS } from "./kinds";
import { Duo, Mascot } from "./kit";
import { openMicro } from "./micro/store";
import { useUi } from "./uiState";

const l = (en: string, ar: string) => ({ en, ar });
const W = {
  title: l("Where does the current go?", "إلى أين يذهب التيار؟"),
  in: l("Input", "الدخل"),
  out: l("Output", "الخرج"),
  peak: l("peak", "القمة"),
  steady: l("steady", "ثابت"),
  across: l("across", "على"),
  inside: l("Inside the circuit", "داخل الدائرة"),
  cycle: l("Means over one full period", "متوسط دورة كاملة"),
  dc: l("A circuit that does not change with time", "دائرة لا تتغير مع الزمن"),
  source: l("Source", "المصدر"),
  power: l("Power of", "قدرة"),
  current: l("Current of", "تيار"),
  open: l("Open", "افتح"),
  load: l("The load here is the resistor that takes the most power.", "الحمل هنا هو المقاومة التي تأخذ أكبر قدرة."),
  noLoad: l("There is no output here: no resistor in this circuit takes the current, so it comes back to its source.", "لا يوجد خرج هنا: ليس في هذه الدائرة مقاومة تأخذ التيار، فيعود إلى مصدره."),
  none: l("No current flows now", "لا تيار الآن"),
  off: l("The trainer is off. Switch it on and the values appear here.", "الجهاز مطفأ. شغّله فتظهر القيم هنا."),
  dry: l("Nothing on the bench drives a current: a circuit is still open, or its source is not connected.", "لا شيء على الطاولة يدفع تيارًا: الدائرة ما زالت مفتوحة، أو مصدرها غير موصول."),
  busy: l("Calculating…", "جارٍ الحساب…"),
};
/** Latin names keep their order inside Arabic text */
const iso = (s: string) => `\u2066${s}\u2069`;
const nameOf = (p: PartInfo, lang: "en" | "ar") => (p.kind === "FG" || p.kind === "AC" || p.kind === "OHM" || p.kind === "SPK" ? KINDS[p.kind][lang] : iso(p.label));

/** two periods: a line, or bars where the voltage never changes its sign */
function Trace({ s }: { s: Side }) {
  const w = s.wave;
  if (!w) return <svg viewBox="0 0 140 40" className="flow-wave" aria-hidden><path d="M2 14H138" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>;
  const top = Math.max(Math.abs(s.v.min), Math.abs(s.v.max)) || 1;
  const oneSided = s.v.min > -0.06 * top || s.v.max < 0.06 * top;
  if (oneSided)
    return (
      <svg viewBox="0 0 140 40" className="flow-wave" aria-hidden>
        {Array.from({ length: 25 }, (_, k) => {
          const y = Math.abs(w[Math.floor((((k + 0.5) * 2) / 25) * w.length) % w.length]) / top;
          return y < 0.05 ? <circle key={k} cx={4 + k * 5.5} cy="37" r="1.4" fill="currentColor" opacity=".4" /> : <path key={k} d={`M${4 + k * 5.5} 37V${(37 - 33 * y).toFixed(1)}`} stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />;
        })}
      </svg>
    );
  const d = Array.from({ length: 97 }, (_, k) => `${k ? "L" : "M"}${(2 + (k * 136) / 96).toFixed(1)} ${(20 - (17 * w[Math.floor((k * 2 * w.length) / 96) % w.length]) / top).toFixed(1)}`).join("");
  return (
    <svg viewBox="0 0 140 40" className="flow-wave" aria-hidden>
      <path d="M2 20H138" stroke="currentColor" opacity=".35" />
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

const DRAW: Partial<Record<PartInfo["kind"], ReactNode>> = {
  D: <path d="M2 12h20M8 6v12l8-6zM16.5 6v12" />,
  Z: <path d="M2 12h20M8 6v12l8-6zM14.5 6l2 1.5v9l2 1.5" />,
  LED: <path d="M2 13h20M8 7v12l8-6zM16.5 7v12M17 5l3-3M20.5 6.5l2.5-2.5" />,
  NPN: <path d="M3 12h6M9 6v12M9 10l7-5V2M9 14l7 5v3M13 19l3 0l-.8-3" />,
  PNP: <path d="M3 12h6M9 6v12M9 10l7-5V2M9 14l7 5v3M12.6 13.6l-3 .6l1.4 2.6" />,
  NJF: <path d="M3 15h6M9 5v14M9 8h7V2M9 16h7v6M5.5 13l3 2l-3 2" />,
  NMOS: <path d="M3 12h5M8 6v12M11.5 5v4M11.5 10.5v3M11.5 15v4M11.5 7H17V2M11.5 17H17v5M11.5 12H17v5" />,
  C: <path d="M2 12h7M9 5v14M15 5v14M15 12h7" />,
  CP: <path d="M2 12h7M9 5v14M17 5q-4 7 0 14M15 12h7M4 6h3M5.5 4.5v3" />,
  L: <path d="M2 14h2a3 3 0 0 1 5.3 0a3 3 0 0 1 5.4 0a3 3 0 0 1 5.3 0h2" />,
};

export function Flow({ an }: { an: Analysis | null }) {
  const { t, lang } = useT();
  const power = useBench((s) => s.power);
  const error = useSim((s) => s.error);
  const s = an && flowSummary(an);
  if (!s)
    return (
      <div className="flow" data-flow-none>
        <Duo as="h2" first={2} className="flow-title rise">
          {W.title[lang]}
        </Duo>
        <div className="tile rise flex flex-col items-center gap-3 p-6 text-center">
          <Mascot pose="think" size={150} />
          <p className="text-[1.15rem] font-bold">{(an || error || !power ? W.none : W.busy)[lang]}</p>
          <p className="text-[.9375rem] leading-relaxed text-ink2">{!power ? W.off[lang] : an ? W.dry[lang] : error ? t("noValues") : ""}</p>
        </div>
      </div>
    );
  const { source, through, load } = s;
  const ac = s.period > 0;
  const side = (x: Side, name: string, sub: string, tone: "blue" | "orange", i: number) => (
    <div className="flow-side rise" data-alone={!load || undefined} data-tone={tone} data-flow-side={x.part.id} style={{ "--i": i } as CSSProperties}>
      <span className="text-[1rem] font-medium">{name}</span>
      <span className="text-[.8125rem] leading-snug text-ink2">{sub}</span>
      <bdi dir="ltr" className="flow-value">
        {show(ac ? Math.abs(peakOf(x.v)) : x.v.mean, "V")}
      </bdi>
      <Trace s={x} />
    </div>
  );
  const node = (icon: string, name: string, value: string, id: string) => (
    <span className="flow-node" data-flow={id}>
      <Icon name={icon} size={18} />
      <span>{name}</span>
      <bdi dir="ltr">{value}</bdi>
    </span>
  );
  const mid = through?.part ?? load?.part ?? source.part;
  // over a period of an alternating current the mean is nothing: what it amounts to is its RMS
  const both = !!load && ac && Math.abs(load.i.mean) < 0.05 * load.i.rms;
  return (
    <div className="flow" data-flow-page>
      <Duo as="h2" first={2} className="flow-title rise">
        {W.title[lang]}
      </Duo>
      <div className="flow-sides">
        {side(source, W.in[lang], `${nameOf(source.part, lang)}${lang === "ar" ? "، " : ", "}${(ac && source.wave ? W.peak : W.steady)[lang]}`, "blue", 0)}
        {load && side(load, `${W.out[lang]} ${W.across[lang]} ${nameOf(load.part, lang)}`, (ac ? W.peak : W.steady)[lang], "orange", 1)}
      </div>
      <section className="flow-inside rise" style={{ "--i": 2 } as CSSProperties}>
        <h3 className="text-[1.125rem] font-bold leading-tight">{W.inside[lang]}</h3>
        <p className="mt-0.5 text-[.8125rem] text-[var(--color-mute)]">{(ac ? W.cycle : W.dc)[lang]}</p>
        <div className="flow-net" data-pair={!load || undefined}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="flow-lines">
            {/* one for each value that is there: without a load there are two, and one line through the part between them */}
            {(load ? ["M30 25H44Q48 25 48 32V50", "M70 25H56Q52 25 52 32V50", "M30 75H44Q48 75 48 68V50", "M70 75H56Q52 75 52 68V50"] : ["M20 50H80"]).map((d) => (
              <path key={d} d={d} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {node("sine", `${W.source[lang]}${ac ? " RMS" : ""}`, show(ac ? source.v.rms : source.v.mean, "V"), "source")}
          {node("cord", `${W.power[lang]} ${nameOf(mid, lang)}`, show(through ? through.p : (load?.p ?? source.p), "W"), "through")}
          {load && node("power", `${W.power[lang]} ${nameOf(load.part, lang)}`, show(load.p, "W"), "load-power")}
          {load && node("gauge", `${W.current[lang]} ${nameOf(load.part, lang)}${both ? " RMS" : ""}`, show(both ? load.i.rms : Math.abs(load.i.mean), "A"), "load-current")}
          <span aria-hidden className="flow-chip">
            <i>
              <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                {DRAW[mid.kind] ?? <path d="M1 12h4l1.6-5l3 10l3-10l3 10l1.7-5H23" />}
              </svg>
            </i>
          </span>
        </div>
        <p className="mt-2.5 text-[.8125rem] text-[var(--color-mute)]" data-no-load={!load || undefined}>{(load ? W.load : W.noLoad)[lang]}</p>
      </section>
      {through && (
        <button
          className="cta w-full"
          data-ink=""
          data-open-part={through.part.id}
          onClick={() => {
            useUi.getState().setInside(false);
            openMicro(through.part.id);
          }}
        >
          {W.open[lang]} {KINDS[through.part.kind][lang]} {iso(through.part.label)}
        </button>
      )}
    </div>
  );
}
