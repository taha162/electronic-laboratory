"use client";
/**
 * The instruments beside the bench: what each multimeter shows and why, what each source really
 * gives, how hot each part is, and the lab mode. Every number comes from the last solution.
 */
import { useMemo, useState } from "react";
import { useBench, type DmmMode } from "@/store/bench";
import { adviseDmm, compareIdeal, idealReading, type Remark } from "@/lab/advice";
import type { Analysis } from "@/lab/analysis";
import { formatDmm } from "@/lab/dmm";
import { jackLabel } from "@/lab/experimentActions";
import { useHeat } from "@/lab/heat";
import { useAnalysis } from "@/lab/live";
import { AC_VRMS, fgSettings, SOURCE_LIMITS } from "@/lab/netlist";
import { EFFECTS, THERMAL_SPEED, type LabMode } from "@/lab/realism";
import { useSim } from "@/lab/simController";
import { FAIL, celsius, heatOf, levelOf, timeToFail } from "@/lab/thermal";
import { adjVoltage } from "@/lab/trainer";
import type { DmmId, PartDef } from "@/lab/types";
import { reading } from "@/lab/units";
import { fmtEng } from "@/sim/measure";
import { Panel } from "./Panel";
import { AdjustSlider, GeneratorForm } from "./GeneratorForm";
import { Icon } from "./icons";
import { useT, type TKey } from "./i18n";
import { useUi, type InstTab } from "./uiState";

const TABS: InstTab[] = ["meters", "sources", "heat", "mode"];
const ltr = (s: string) => `\u2066${s}\u2069`;
const card = "rounded-xl border border-[var(--color-edge)] bg-card p-3";

export function InstrumentsPanel() {
  const { t } = useT();
  const veil = useUi((s) => s.veil);
  const asked = useUi((s) => s.instTab);
  // what the supplies give and how hot each part is would name the fault of a challenge
  const tabs = veil ? TABS.filter((x) => x === "meters" || x === "mode") : TABS;
  const tab = tabs.includes(asked) ? asked : "meters";
  const exp = useBench((s) => s.experimentId);
  return (
    <Panel title={t(tab === "mode" ? "modeBtn" : "instruments")} onClose={() => useBench.getState().setPanel("none")} scrollKey={tab}>
      {exp && (
        <button className="btn mb-2 !text-[.75rem]" onClick={() => useBench.getState().setPanel("experiment")}>
          <Icon name="flask" size={16} /> {t("backToExp")}
        </button>
      )}
      <div role="tablist" aria-label={t("instruments")} className="mb-3 grid grid-flow-col auto-cols-fr gap-1 rounded-xl bg-[var(--color-wash)] p-1">
        {tabs.map((x) => (
          <button key={x} role="tab" aria-selected={tab === x} className="btn min-h-11 justify-center !px-1 !text-[.78125rem]" data-on={tab === x} onClick={() => useUi.setState({ instTab: x })}>
            {t(`tab_${x}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={t(`tab_${tab}`)}>
        {tab === "meters" ? <Meters /> : tab === "sources" ? <Sources /> : tab === "heat" ? <HeatList /> : <ModePage />}
      </div>
      {tab !== "mode" && <Calculation />}
    </Panel>
  );
}

/** the figures of the last calculation, for who wants to know where the readings come from */
function Calculation() {
  const { t } = useT();
  const stats = useSim((s) => (s.error ? undefined : s.result?.stats));
  if (!stats) return null;
  // each piece in its own direction, or the Arabic word pulls the next number to itself
  return (
    <p className="mt-3 border-t border-[var(--color-edge)] pt-2 text-[.71875rem] text-[var(--color-mute)]" data-solver>
      {t("simOf")} <bdi>{`MNA ${stats.unknowns}×${stats.unknowns}`}</bdi> · <bdi data-steps>{`${stats.steps.toLocaleString("en-US")} ${t("simSteps")}`}</bdi> · <bdi>{`${stats.ms.toFixed(0)} ms`}</bdi>
    </p>
  );
}

/* ---------------------------------------------------------------- */
/* multimeters                                                        */
/* ---------------------------------------------------------------- */
const FUNCS: { m: DmmMode; sign: string }[] = [
  { m: "dcv", sign: "V ⎓" },
  { m: "acv", sign: "V ~" },
  { m: "dca", sign: "mA ⎓" },
  { m: "aca", sign: "mA ~" },
  { m: "ohm", sign: "Ω" },
  { m: "diode", sign: "▶|" },
  { m: "off", sign: "OFF" },
];

function Meters() {
  const an = useAnalysis();
  return (
    <div className="flex flex-col gap-3">
      <Meter which="dmm" an={an} />
      <Meter which="dmm2" an={an} />
    </div>
  );
}

const TONES: Record<Remark["tone"], string> = { bad: "bg-[var(--color-bad)]/10", warn: "bg-warn-wash", info: "bg-[var(--color-wash)]" };

function Meter({ which, an }: { which: DmmId; an: Analysis | null }) {
  const { t, lang } = useT();
  const mode = useBench((s) => (which === "dmm" ? s.dmmMode : (s.dmm2Mode ?? "dca")));
  const real = useBench((s) => s.labMode === "real");
  const leads = useBench((s) => s.leads);
  const mod = useBench((s) => s.moduleId);
  const blown = useBench((s) => (s.fuses ?? []).includes(which));
  const r = useSim((s) => s.readings[which]);
  const failed = useSim((s) => s.error);
  const [asked, setAsked] = useState(false);
  const veil = useUi((s) => s.veil);
  const show = !veil && (!real || asked);
  // the reading and the analysis must belong to the same function and wiring
  const remarks = useMemo(() => {
    if (!an || r.mode !== mode || failed || !show) return null;
    const list = adviseDmm(an, which, r);
    if (!list.some((x) => x.tone === "bad") && r.exact != null) {
      const ideal = idealReading(an.built, which, mode);
      const c = ideal === null ? null : compareIdeal(mode, r.exact, ideal);
      if (c) list.push(c);
    }
    return list;
  }, [an, r, mode, which, failed, show]);
  const end = (l: string) => {
    const j = leads[l as "dmm.v"];
    // Latin names inside an Arabic label keep their own order ("+12V")
    return j ? <bdi>{jackLabel(j, mod).replace(/[+−±-]?[A-Za-z0-9][\w+−-]*(?: [A-Za-z0-9]\w*)*/g, (x) => ltr(x))}</bdi> : <span className="text-bad-ink">{t("notConnected")}</span>;
  };
  const n = which === "dmm" ? 1 : 2;
  const lim = real && r.limit && r.mode === mode && !r.open ? r.limit : null;
  return (
    <section className={card} data-meter={which}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-[.8125rem] font-semibold">
          {t("dmm")} {n}
          <span className="block text-[.6875rem] font-normal text-[var(--color-mute)]">{t(`fn_${mode}`)}</span>
        </h3>
        <output className="lcd rounded-lg px-3 py-1.5 font-mono text-xl font-semibold" dir="ltr" aria-live="polite">
          {mode === "off" ? "OFF" : `${r.text} ${r.unit}`}
        </output>
      </div>
      <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label={`${t("dmm")} ${n}`}>
        {FUNCS.map(({ m, sign }) => (
          <button key={m} role="radio" aria-checked={mode === m} aria-label={t(`fn_${m}`)} title={t(`fn_${m}`)} className="btn min-h-11 justify-center !px-1 font-mono !text-[.78125rem]" data-on={mode === m} onClick={() => useBench.getState().setDmmMode(m, which)}>
            <bdi dir="ltr">{sign}</bdi>
          </button>
        ))}
      </div>
      {mode !== "off" && (
        <>
          <p className="mt-2 text-[.75rem] leading-relaxed">
            <span className="text-lead">● {t("redLead")}:</span> {end(`${which}.v`)} &nbsp; <span>● {t("comLead")}:</span> {end(`${which}.com`)}
          </p>
          {real && !failed && !r.open && r.value !== null && (
            <p className="mt-1 text-[.75rem]" data-limit>
              {lim ? (
                <>
                  {t("accuracy")}:{" "}
                  <bdi dir="ltr" className="font-mono">
                    ±{errorText(mode, lim.abs, r.value)} (±{lim.pct} % ±{lim.digits})
                  </bdi>{" "}
                  · {t(lim.spec ? "basis_spec" : "basis_assumed")}
                </>
              ) : (
                t("accNone")
              )}
            </p>
          )}
          {blown && (
            <button className="btn btn-primary mt-2 min-h-11" onClick={() => useBench.getState().replaceFuse(which)}>
              {t("replaceFuse")} <bdi dir="ltr">400 mA</bdi>
            </button>
          )}
          {real && !veil && (
            <button className="btn mt-2 min-h-11" aria-expanded={asked} onClick={() => setAsked(!asked)}>
              <Icon name="help" size={16} /> {t(asked ? "hideExplain" : "explain")}
            </button>
          )}
          {show && (
            <ul className="mt-2 flex flex-col gap-1.5 text-[.78125rem] leading-relaxed" data-remarks>
              {failed ? (
                <li>{t("noValues")}</li>
              ) : !remarks ? (
                <li className="text-[var(--color-mute)]">{t("stale")}</li>
              ) : remarks.length ? (
                remarks.map((x) => (
                  <li key={x.id} data-remark={x.id} className={`rounded-lg px-2.5 py-2 ${TONES[x.tone]}`}>
                    {x.tone === "bad" && <Icon name="bolt" size={14} className="me-1 inline align-[-2px] text-bad-ink" />}
                    {x[lang]}
                  </li>
                ))
              ) : (
                <li className="text-[var(--color-mute)]">{t("noRemarks")}</li>
              )}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** the limit in the unit of the reading it belongs to */
function errorText(mode: DmmMode, abs: number, value: number): string {
  const { unit } = formatDmm(mode, value);
  const k: Record<string, number> = { mV: 1e3, V: 1, "µA": 1e3, mA: 1, "Ω": 1, "kΩ": 1e-3, "MΩ": 1e-6 };
  return `${+(abs * (k[unit] ?? 1)).toPrecision(2)} ${unit}`;
}

/* ---------------------------------------------------------------- */
/* sources                                                            */
/* ---------------------------------------------------------------- */
interface Source {
  id: string;
  name: string;
  set: string;
  now: (v: { mean: number; min: number; max: number; rms: number }) => string;
  ac?: boolean;
}

function Sources() {
  const { t } = useT();
  const an = useAnalysis();
  const failed = useSim((s) => s.error);
  const power = useBench((s) => s.power);
  const knobs = useBench((s) => s.knobs);
  const over = useSim((s) => s.readings.overload);
  const fg = fgSettings(knobs);
  const adj = adjVoltage(knobs["adj.v"] ?? 0);
  const dc = (id: string, name: string, v: number): Source => ({ id, name, set: `${v.toFixed(v % 1 ? 1 : 0).replace("-", "−")} V`, now: (s) => reading(s.mean, "V") });
  const vpp = (v: number) => `${v < 1 ? `${(v * 1000).toFixed(0)} m` : `${v.toFixed(2)} `}Vpp`;
  const list: Source[] = [
    { id: "src.fg", name: "FG", set: `${vpp(fg.vpp)} · ${fmtEng(fg.freq, "Hz")}`, now: (s) => vpp(s.max - s.min), ac: true },
    dc("src.ps.p5", "+5V", 5),
    dc("src.ps.m5", "−5V", -5),
    dc("src.ps.p12", "+12V", 12),
    dc("src.ps.m12", "−12V", -12),
    dc("src.adj.vp", "ADJUST V+", adj),
    dc("src.adj.vm", "ADJUST V−", -adj),
    { id: "src.ac1", name: "AC 9V–0V", set: `${AC_VRMS} V RMS`, now: (s) => `${reading(s.rms, "V")} RMS`, ac: true },
    { id: "src.ac2", name: "AC 0V–9V", set: `${AC_VRMS} V RMS`, now: (s) => `${reading(s.rms, "V")} RMS`, ac: true },
  ];
  const wired = list.map((s) => {
    const p = an?.parts.get(s.id);
    const v = p ? an!.between(an!.nets.get(p.pins[0].net)!, an!.nets.get(p.pins[1].net)!) : null;
    const i = p ? an!.current(p.pins[0].into) : null;
    const amps = i ? (s.ac ? i.rms : Math.abs(i.mean)) : 0;
    const state: "off" | "limit" | "free" | "ok" = !power ? "off" : over.includes(s.id) ? "limit" : amps < 1e-6 ? "free" : "ok";
    return { ...s, v, amps, state };
  });
  const limited = wired.some((s) => s.state === "limit");
  const Row = (s: (typeof wired)[number]) => (
    <tr key={s.id} data-source={s.id} data-state={s.state} className="border-t border-[var(--color-edge)] align-top">
      <th scope="row" className="py-2 pe-2 text-start font-semibold">
        <bdi dir="ltr">{s.name}</bdi>
        <span className={`block text-[.6875rem] font-normal ${s.state === "limit" ? "font-semibold text-bad-ink" : "text-[var(--color-mute)]"}`}>{t(`src_${s.state}` as TKey)}</span>
      </th>
      <td className="py-2 pe-2 font-mono">
        <bdi>{s.set}</bdi>
      </td>
      <td className="py-2 pe-2 font-mono font-semibold">
        <bdi>{!power ? "0 V" : failed || !s.v ? "----" : s.now(s.v)}</bdi>
      </td>
      <td className="py-2 font-mono">
        <bdi>{!power ? "0 A" : failed || !an ? "----" : `${reading(s.amps, "A")}${s.ac && s.amps > 1e-6 ? " RMS" : ""}`}</bdi>
        <span className="block whitespace-nowrap text-[.6875rem] text-[var(--color-mute)]">
          {SOURCE_LIMITS[s.id] && `${t("maxOf")} `}
          <bdi dir="ltr">{SOURCE_LIMITS[s.id] ? `${SOURCE_LIMITS[s.id].lim} A` : "50 Ω"}</bdi>
        </span>
      </td>
    </tr>
  );
  return (
    <div className="flex flex-col gap-3">
      {limited && (
        <p role="status" className="rounded-lg bg-[var(--color-bad)]/10 px-3 py-2 text-[.78125rem] leading-relaxed">
          <Icon name="bolt" size={14} className="me-1 inline align-[-2px] text-bad-ink" />
          {t("srcLimitNote")}
        </p>
      )}
      {!power && <p className="rounded-lg bg-[var(--color-wash)] px-3 py-2 text-[.78125rem]">{t("powerOff")}</p>}
      <div className={card}>
        <table className="w-full text-[.75rem]">
          <thead className="text-[.6875rem] text-[var(--color-mute)]">
            <tr>
              <th className="pb-1.5" />
              <th className="pb-1.5 pe-2 text-start font-medium">{t("srcSet")}</th>
              <th className="pb-1.5 pe-2 text-start font-medium">{t("srcNow")}</th>
              <th className="pb-1.5 pe-2 text-start font-medium">{t("srcI")}</th>
            </tr>
          </thead>
          <tbody>{wired.map(Row)}</tbody>
        </table>
      </div>
      <section className={card}>
        <h3 className="mb-2 text-[.8125rem] font-semibold">{t("generator")}</h3>
        <GeneratorForm />
        <p className="mt-2 text-[.75rem] leading-relaxed text-[var(--color-mute)]">{t("fgNote")}</p>
        <div className="mt-2 border-t border-[var(--color-edge)] pt-1">
          <AdjustSlider />
        </div>
      </section>
      <p className="text-[.71875rem] leading-relaxed text-[var(--color-mute)]">{t("srcAssumed")}</p>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* heat                                                               */
/* ---------------------------------------------------------------- */
const LEVEL_COLOR = { normal: "var(--color-ok)", elevated: "var(--warn)", excessive: "var(--hot)", failed: "var(--danger)" } as const;

/** one part's heat: how far it is towards its rated rise, and towards failure */
export function HeatBar({ h }: { h: number }) {
  const lv = levelOf(h);
  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-wash)] ring-1 ring-[var(--color-edge)]" dir="ltr" aria-hidden>
      <div className="h-full rounded-full" style={{ width: `${Math.min(h / FAIL, 1) * 100}%`, background: LEVEL_COLOR[lv] }} />
      <div className="absolute inset-y-0 w-[2px] bg-[var(--color-ink)]" style={{ left: `${100 / FAIL}%` }} />
    </div>
  );
}

export const heatSpeedText = (mode: LabMode | undefined, t: (k: TKey) => string) => `${t("heatSpeed")}: ${ltr(`×${THERMAL_SPEED[mode ?? "teach"]}`)} (${t(mode === "real" ? "heatReal" : "heatFast")})`;

function HeatList() {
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
    <div className="flex flex-col gap-2.5">
      <p className="text-[.78125rem] font-semibold" data-heat-speed>
        {heatSpeedText(mode, t)}
      </p>
      {!ids.length && <p className="rounded-lg bg-[var(--color-wash)] px-3 py-2 text-[.78125rem]">{t(failed ? "noValues" : "heatNone")}</p>}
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
          <section key={id} className={card} data-heat={id} data-level={lv}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[.8125rem]">
              <b dir="ltr">{l?.label ?? label[id] ?? d?.label ?? id.slice(2)}</b>
              <span style={{ color: lv === "normal" ? undefined : LEVEL_COLOR[lv === "elevated" ? "excessive" : lv] }}>{t(`lv_${lv}`)}</span>
            </div>
            <HeatBar h={x} />
            <p className="mt-1.5 text-[.75rem] leading-relaxed">
              {l && !failed && (
                <>
                  {t("powerW")} <bdi className="font-mono font-semibold">{reading(l.power, "W")}</bdi> · {t("rated")} <bdi className="font-mono">{reading(l.rating, "W")}</bdi>
                  {heat && !heat.source && ` (${t("basis_assumed")})`} ·{" "}
                </>
              )}
              <bdi className="font-mono">{Math.round(x * 100)} %</bdi> {t("heatOf")}
              {c !== null && (
                <>
                  {" "}
                  · {t("heatEst")} <bdi className="font-mono">{Math.round(c)} °C</bdi>
                </>
              )}
              {Math.abs(load - x) > 0.02 && ` · ${t(load > x ? "heating" : "cooling")}`}
            </p>
            {left !== null && (
              <p className="mt-1 text-[.75rem] font-semibold text-bad-ink">
                {t("heatFailsIn")} <bdi>{Math.max(1, Math.round(left / THERMAL_SPEED[mode ?? "teach"]))}</bdi> {t("sec")}
              </p>
            )}
            {load > 1 && <p className="mt-1 text-[.75rem] leading-relaxed">{t("heatAdviceOver")}</p>}
            {burnt && (
              <button className="btn btn-primary mt-2 min-h-11" onClick={() => useBench.getState().repair(id)}>
                {t("replace")} <bdi dir="ltr">{d?.label ?? id.slice(2)}</bdi>
              </button>
            )}
          </section>
        );
      })}
      <p className="text-[.71875rem] leading-relaxed text-[var(--color-mute)]">{t("heatNote")}</p>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* lab mode                                                           */
/* ---------------------------------------------------------------- */
function ModePage() {
  const { t, lang } = useT();
  const mode = useBench((s) => s.labMode ?? "teach");
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("modeBtn")}>
        {(["teach", "real"] as const).map((m) => (
          <button key={m} role="radio" aria-checked={mode === m} data-mode={m} className={`flex min-h-11 flex-col gap-1 rounded-xl border-2 bg-card p-3 text-start ${mode === m ? "border-[var(--color-accent)]" : "border-[var(--color-edge)]"}`} onClick={() => useBench.getState().setLabMode(m)}>
            <span className="flex items-center gap-1.5 text-[.84375rem] font-semibold">
              <span aria-hidden className={`grid h-4 w-4 place-items-center rounded-full border-2 ${mode === m ? "border-[var(--color-accent)]" : "border-[var(--color-mute)]"}`}>
                {mode === m && <span className="h-2 w-2 rounded-full bg-[var(--color-accent)]" />}
              </span>
              {t(`mode_${m}`)}
            </span>
            <span className="text-[.75rem] leading-relaxed text-[var(--color-mute)]">{t(m === "teach" ? "modeTeachText" : "modeRealText")}</span>
          </button>
        ))}
      </div>
      <p className="text-[.78125rem] leading-relaxed">{t("modeKeeps")}</p>
      <h3 className="text-[.8125rem] font-semibold">{t("modeTable")}</h3>
      <ul className="flex flex-col gap-2" data-effects>
        {EFFECTS.map((e) => (
          <li key={e.id} className={card}>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2 text-[.8125rem]">
              <b>{e.name[lang]}</b>
              <span className="text-[.6875rem] text-[var(--color-mute)]">{t(`basis_${e.basis}`)}</span>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[.75rem] leading-relaxed">
              {(["teach", "real"] as const).map((m) => (
                <div key={m} className={`contents ${mode === m ? "font-medium" : "text-[var(--color-mute)]"}`}>
                  <dt>{t(`mode_${m}`)}:</dt>
                  <dd>{e[m][lang]}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <p className="text-[.71875rem] leading-relaxed text-[var(--color-mute)]">{t("modeClaim")}</p>
    </div>
  );
}
