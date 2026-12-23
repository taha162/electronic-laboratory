"use client";
/** The readings of whatever is selected on the bench or in the schematic, and the path between two selections. */
import { useBench } from "@/store/bench";
import type { Analysis, Combo, Net, PartInfo, Path, Stats, Target } from "@/lab/analysis";
import { jackLabel } from "@/lab/experimentActions";
import { useLive } from "@/lab/live";
import { CURRENT_COLOR } from "@/lab/scale";
import { useSim } from "@/lab/simController";
import { reading } from "@/lab/units";
import { useHeat } from "@/lab/heat";
import { heatOf, levelOf } from "@/lab/thermal";
import { TOLERANCE, spreadOf } from "@/lab/realism";
import { useT, type TKey } from "./i18n";
import { Icon } from "./icons";

const KINDS: Record<string, { en: string; ar: string }> = {
  R: { en: "Resistor", ar: "مقاومة" },
  RV: { en: "Variable resistor", ar: "مقاومة متغيرة" },
  POT: { en: "Potentiometer", ar: "مقاومة متغيرة (بوتنشوميتر)" },
  VR: { en: "Potentiometer", ar: "مقاومة متغيرة (بوتنشوميتر)" },
  C: { en: "Capacitor", ar: "متسعة" },
  CP: { en: "Electrolytic capacitor", ar: "متسعة كيميائية" },
  L: { en: "Inductor", ar: "ملف" },
  D: { en: "Diode", ar: "دايود" },
  Z: { en: "Zener diode", ar: "دايود زينر" },
  LED: { en: "LED", ar: "ثنائي ضوئي" },
  NPN: { en: "NPN transistor", ar: "ترانزستور NPN" },
  PNP: { en: "PNP transistor", ar: "ترانزستور PNP" },
  NJF: { en: "N-channel JFET", ar: "ترانزستور JFET قناة N" },
  NMOS: { en: "N-channel MOSFET", ar: "ترانزستور MOSFET قناة N" },
  FG: { en: "Function generator", ar: "مولد الدوال" },
  DC: { en: "DC supply", ar: "مصدر مستمر" },
  AC: { en: "Transformer winding", ar: "ملف المحول" },
  SPK: { en: "Loudspeaker", ar: "السماعة" },
  VM: { en: "Voltmeter", ar: "فولتميتر" },
  AMM: { en: "Ammeter", ar: "أميتر" },
  OHM: { en: "Multimeter (test source)", ar: "ملتيميتر (مصدر فحص)" },
  SCOPE: { en: "Oscilloscope input", ar: "مدخل الراسم" },
};

/** Latin names and numbers keep their order inside Arabic text */
export const ltr = (s: string) => `\u2066${s}\u2069`;

export function nameOf(tg: Target, an: Analysis | null, lang: "en" | "ar", t: (k: TKey) => string): string {
  const mod = useBench.getState().moduleId;
  if (tg.kind === "part") {
    const p = an?.parts.get(tg.id);
    return p?.label || (p && KINDS[p.kind]?.[lang]) || tg.id.replace(/^[mu]\./, "");
  }
  if (tg.kind === "wire") {
    if (tg.id.startsWith("lead:")) return `${t("lead")} ${ltr(leadName(tg.id.slice(5)))}`;
    return t(useBench.getState().wires.find((w) => w.id === tg.id)?.kind === "clip" ? "clip" : "cord");
  }
  const n = an?.netOf(tg.jack);
  if (n?.state === "ground") return "GND";
  return n ? n.name : jackLabel(tg.jack, mod);
}
const leadName = (l: string) => ({ "osc.ch1": "CH1", "osc.ch2": "CH2", "osc.ch1g": "CH1 ⏚", "osc.ch2g": "CH2 ⏚", "dmm.v": "DMM 1 V/Ω", "dmm.com": "DMM 1 COM", "dmm2.v": "DMM 2 V/Ω", "dmm2.com": "DMM 2 COM" })[l] ?? l;
const ends = (j: string, mod: string) => ltr(j.includes(":") ? jackLabel(j, mod) : leadName(j));

/** a small trace of one period with the instant shown marked on it */
function Trace({ w, color, phase }: { w: Float64Array; color: string; phase: number | null }) {
  let lo = Infinity,
    hi = -Infinity;
  for (const x of w) (lo = Math.min(lo, x)), (hi = Math.max(hi, x));
  if (hi - lo < 1e-9) return null;
  const Y = (x: number) => 30 - ((x - lo) / (hi - lo)) * 28;
  let d = "";
  for (let i = 0; i <= w.length; i += 2) d += `${i ? "L" : "M"}${((i / w.length) * 120).toFixed(1)} ${Y(w[i % w.length]).toFixed(1)}`;
  return (
    <svg viewBox="0 0 120 32" className="h-8 w-full" preserveAspectRatio="none" aria-hidden direction="ltr">
      {lo < 0 && hi > 0 && <path d={`M0 ${Y(0)}H120`} stroke="#c9ced6" strokeWidth={0.6} />}
      <path d={d} fill="none" stroke={color} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
      {phase !== null && <path d={`M${phase * 120} 0V32`} stroke="#141b24" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

interface Row {
  name: string;
  unit: "V" | "A" | "W";
  s: Stats | null;
  wave?: Float64Array | null;
  dir?: string;
}

function Rows({ rows, an }: { rows: Row[]; an: Analysis }) {
  const { t } = useT();
  const q = useLive((s) => s.quantity);
  const phase = useLive((s) => (s.quantity === "inst" ? s.phase : 0));
  if (!an.period)
    return (
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-1.5">
        {rows.map((r) => (
          <div key={r.name} className="rounded-lg bg-[var(--color-wash)] px-2.5 py-1.5">
            <dt className="text-[11px] text-[var(--color-mute)]">
              <bdi>{r.name}</bdi> {r.dir && <span className="text-[10px]">{r.dir}</span>}
            </dt>
            <dd className="font-mono text-[15px] font-semibold" dir="ltr">
              {r.s ? reading(r.s.mean, r.unit) : t("floating")}
            </dd>
          </div>
        ))}
      </dl>
    );
  const ac = (s: Stats) => Math.sqrt(Math.max(s.rms * s.rms - s.mean * s.mean, 0));
  const head = (k: "rms" | "mean" | "inst") => (q === k ? "text-[var(--color-ink)] font-semibold" : "font-normal");
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-2">
      {rows.map((r) => (
        <div key={r.name} className="rounded-lg bg-[var(--color-wash)] px-2.5 py-1.5">
          <div className="flex items-baseline justify-between gap-2 text-[11px] text-[var(--color-mute)]">
            <span>
              <bdi className="font-semibold text-[var(--color-ink)]">{r.name}</bdi> {r.dir}
            </span>
            {q === "inst" && r.s && (
              <span className={head("inst")}>
                {t("q_inst")}{" "}
                <bdi dir="ltr" className="inline-block min-w-[4.6rem] text-end font-mono text-[13px]">
                  {reading(r.wave ? an.at(r.wave, phase) : r.s.mean, r.unit)}
                </bdi>
              </span>
            )}
          </div>
          {!r.s ? (
            <div className="text-[13px]">{t("floating")}</div>
          ) : (
            <>
              {r.wave && <Trace w={r.wave} color={r.unit === "V" ? "#1f63e0" : CURRENT_COLOR} phase={q === "inst" ? phase : null} />}
              <dl className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(8.2rem,1fr))] gap-x-3 gap-y-1 text-[10.5px] text-[var(--color-mute)]">
                {(
                  [
                    [t("q_rms"), reading(r.s.rms, r.unit), head("rms")],
                    [t("q_mean"), reading(r.s.mean, r.unit), head("mean")],
                    [t("acRms"), reading(ac(r.s), r.unit), ""],
                    [t("minMax"), `${reading(r.s.min, r.unit)} … ${reading(r.s.max, r.unit)}`, ""],
                  ] as const
                ).map(([k, v, c]) => (
                  <div key={k} className={c}>
                    <dt className="whitespace-nowrap">{k}</dt>
                    <dd className="whitespace-nowrap font-mono text-[12.5px] text-[var(--color-ink)]" dir="ltr">
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** the voltages and currents that describe a part, by the names a student knows them by */
function partRows(p: PartInfo, an: Analysis, t: (k: TKey) => string, power: number | null): Row[] {
  const net = (i: number) => an.nets.get(p.pins[i].net)!;
  const V = (name: string, a: number, b: number): Row => {
    const [x, y] = [net(a), net(b)];
    const s = an.between(x, y);
    const [wx, wy] = [an.netWave(x), an.netWave(y)];
    return { name, unit: "V", s, wave: s && wx && wy ? wx.map((q, j) => q - wy[j]) : null };
  };
  const I = (name: string, c: Combo, dir?: string): Row => ({ name, unit: "A", s: an.current(c), wave: an.comboWave(c), dir });
  const neg = (c: Combo): Combo => c.map(([b, x]) => [b, -x]);
  const pins = p.pins.map((q) => q.name);
  const way = (a: string, b: string) => t("dirNote").replace("{a}", ltr(a)).replace("{b}", ltr(b));
  switch (p.kind) {
    case "NPN":
    case "PNP":
      return [V("VBE", 1, 2), V("VCE", 0, 2), I("IC", p.pins[0].into), I("IB", p.pins[1].into), I("IE", neg(p.pins[2].into))];
    case "NJF":
    case "NMOS":
      return [V("VGS", 1, 2), V("VDS", 0, 2), I("ID", p.pins[0].into)];
    case "POT":
    case "VR":
      return [V("VAB", 0, 1), V("VBC", 1, 2), I("IA", p.pins[0].into, `→ A`), I("IB", p.pins[1].into, `→ B`), I("IC", p.pins[2].into, `→ C`)];
    case "FG":
    case "DC":
    case "AC":
      // a source: what it gives, out of its live terminal
      return [V("V", 0, 1), I("I", neg(p.pins[0].into), way(p.pins[1].name, p.pins[0].name)), ...(power !== null ? [{ name: t("powerGiven"), unit: "W", s: { mean: -power, min: -power, max: -power, rms: Math.abs(power) } } as Row] : [])];
    default: {
      const [a, b] = pins[0] === "1" ? [ltr(an.nets.get(p.pins[0].net)!.name), ltr(an.nets.get(p.pins[1].net)!.name)] : pins;
      const rows = [V("V", 0, 1), I("I", p.pins[0].into, way(a, b))];
      if (power !== null && !["C", "CP", "L", "VM", "AMM", "SCOPE", "OHM"].includes(p.kind)) rows.push({ name: t("powerW"), unit: "W", s: { mean: power, min: power, max: power, rms: power } });
      return rows;
    }
  }
}

/** its rating, how warm it is, and in Real Lab mode how far it may be from its printed value */
function HeatLine({ p }: { p: PartInfo }) {
  const { t, lang } = useT();
  const h = useHeat((s) => s.h[p.id] ?? 0);
  const real = useBench((s) => s.labMode === "real");
  const heat = p.def ? heatOf(p.def) : null;
  const tol = real && p.def ? TOLERANCE[p.def.kind] : undefined;
  if (!heat && !tol) return null;
  const what = { value: { en: "of the printed value", ar: "من القيمة المطبوعة" }, gain: { en: "of the usual gain", ar: "من الكسب المعتاد" }, current: { en: "of the usual current", ar: "من التيار المعتاد" } }[p.def ? spreadOf(p.def.kind) : "value"];
  return (
    <p className="mt-1.5 text-[12px]">
      {heat && (
        <>
          {t("ratedPower")}: <bdi className="font-mono">{reading(heat.rating, "W")}</bdi>
          {!heat.source && ` (${t("basis_assumed")})`} · {t("tab_heat")}: <bdi className="font-mono">{Math.round(h * 100)} %</bdi> {p.state !== "burnt" && `(${t(`lv_${levelOf(h)}`)})`}
        </>
      )}
      {tol && (
        <span className="block">
          <bdi className="font-mono">±{Math.round(tol * 100)} %</bdi> {what[lang]} · {t("modeNow")}
        </span>
      )}
    </p>
  );
}

function PartCard({ p, an }: { p: PartInfo; an: Analysis }) {
  const { t, lang } = useT();
  const live = p.state === "active" || p.state === "idle" || p.state === "short";
  const rows = partRows(p, an, t, live ? an.power(p) : null);
  return (
    <>
      <p className="mb-2 text-[12px] text-[var(--color-mute)]">
        {KINDS[p.kind]?.[lang]} {p.value && <bdi className="text-[var(--color-ink)]">{p.value}</bdi>} · {t(`st_${p.state}`)}
      </p>
      <Rows rows={rows.filter((r) => r.unit !== "W" || !an.period)} an={an} />
      {an.period > 0 &&
        rows
          .filter((r) => r.unit === "W")
          .map((r) => (
            <p key={r.name} className="mt-1.5 text-[12px]">
              {r.name}: <bdi className="font-mono font-semibold">{reading(r.s!.mean, "W")}</bdi> ({t("q_mean")})
            </p>
          ))}
      <HeatLine p={p} />
      {p.onBoard && <p className="mt-2 text-[11px] text-[var(--color-mute)]">{t("howMeasurePart")}</p>}
    </>
  );
}

function NetCard({ net, an }: { net: Net; an: Analysis }) {
  const { t } = useT();
  const mod = useBench((s) => s.moduleId);
  const socks = [...new Set(net.jacks.filter((j) => j.includes(":") && !an.mod.jacks.find((x) => `m:${x.id}` === j)?.hidden).map((j) => jackLabel(j, mod)))];
  const parts = [...new Set(net.pins.map((q) => q.part))].filter((id) => id !== "osc.leak").map((id) => an.parts.get(id)!.label);
  const list = (xs: string[]) => ltr(xs.slice(0, 8).join(" · ") + (xs.length > 8 ? ` · +${xs.length - 8}` : ""));
  return (
    <>
      {net.state === "ground" ? (
        <p className="text-[13px] font-semibold">{t("ground")}</p>
      ) : net.state === "floating" ? (
        <p className="text-[12.5px]">{t("floatNote")}</p>
      ) : (
        <>
          <Rows rows={[{ name: "V", unit: "V", s: net.v, wave: an.netWave(net) }]} an={an} />
          <p className="mt-1.5 text-[11px] text-[var(--color-mute)]">
            {t("vRef")}. {t("howMeasure")}
          </p>
        </>
      )}
      {!an.mod.breadboard && socks.length > 1 && (
        <p className="mt-1.5 text-[11.5px]">
          <span className="text-[var(--color-mute)]">{t("joins")}:</span> {list(socks)}
        </p>
      )}
      {parts.length > 0 && (
        <p className="mt-1 text-[11.5px]">
          <span className="text-[var(--color-mute)]">{t("partsHere")}:</span> {list(parts)}
        </p>
      )}
    </>
  );
}

function WireCard({ id, an }: { id: string; an: Analysis }) {
  const { t } = useT();
  const mod = useBench((s) => s.moduleId);
  const c = an.cords.get(id);
  if (!c) return null;
  const net = an.nets.get(c.net)!;
  // named in the direction the (mean) current runs
  const back = an.current(c.i).mean < 0;
  const i: Combo = back ? c.i.map(([b, x]) => [b, -x]) : c.i;
  const [a, b] = back ? [c.b, c.a] : [c.a, c.b];
  return (
    <>
      <Rows
        rows={[
          { name: "I", unit: "A", s: an.current(i), wave: an.comboWave(i), dir: t("dirNote").replace("{a}", ends(a, mod)).replace("{b}", ends(b, mod)) },
          { name: `V (${t("point")})`, unit: "V", s: net.v, wave: net.v ? an.netWave(net) : null },
        ]}
        an={an}
      />
      {c.shared && <p className="mt-1.5 text-[11.5px]">{t("sharedNote")}</p>}
    </>
  );
}

function PathCard({ an, path, a, b }: { an: Analysis; path: Path | null; a: Target; b: Target }) {
  const { t, lang } = useT();
  const net = (x: Target) => (x.kind === "net" ? an.netOf(x.jack) : null);
  const [na, nb] = [net(a), net(b)];
  const same = !!na && !!nb && na.id === nb.id;
  const vab = na && nb && !same ? an.between(na, nb) : null;
  const [wa, wb] = [na && an.netWave(na), nb && an.netWave(nb)];
  const names = path?.parts.map((id) => nameOf({ kind: "part", id }, an, lang, t)) ?? [];
  return (
    <>
      <p className="text-[13px]" role="status">
        {same ? t("pathSame") : !path ? t("pathNone") : names.length ? `${t("pathThrough")} ${ltr(names.join(" → "))}` : t("pathDirect")}
        {path?.ground && !same && ` · ${t("pathGround")}`}
      </p>
      {na && nb && !same && (
        <div className="mt-2">
          <Rows rows={[{ name: `V (${na.name} − ${nb.name})`, unit: "V", s: vab, wave: vab && wa && wb ? wa.map((x, j) => x - wb[j]) : null }]} an={an} />
        </div>
      )}
    </>
  );
}

export function Inspector({ an, path }: { an: Analysis | null; path: Path | null }) {
  const { t, lang } = useT();
  const sel = useLive((s) => s.sel),
    sel2 = useLive((s) => s.sel2),
    picking = useLive((s) => s.picking);
  if (!sel) return null;
  const L = useLive.getState();
  const part = sel.kind === "part" ? an?.parts.get(sel.id) : null;
  const net = sel.kind === "net" ? an?.netOf(sel.jack) : null;
  const title = (x: Target) => <bdi>{nameOf(x, an, lang, t)}</bdi>;
  return (
    <div data-inspector role="region" aria-label={t("inspect")} className="scroll-thin max-h-full overflow-y-auto border-t border-[var(--color-edge)] bg-white px-3 pb-3 pt-1.5">
      <header className="mb-1 flex flex-wrap items-center gap-x-1.5">
        <h3 className="min-w-0 flex-[1_1_7rem] truncate text-[14px] font-bold">
          {sel.kind === "net" && net?.state !== "ground" && <span className="font-normal text-[var(--color-mute)]">{t("point")} </span>}
          {title(sel)}
          {sel2 && <> ⟶ {title(sel2)}</>}
        </h3>
        <button className="btn btn-ghost" data-on={picking} aria-pressed={picking} onClick={() => L.setPicking(!picking)}>
          <Icon name="route" size={16} /> {t("pathTo")}
        </button>
        <button className="btn btn-ghost icon-btn !rounded-full" aria-label={t("close")} onClick={() => L.select(null)}>
          <Icon name="close" size={16} />
        </button>
      </header>
      {picking ? (
        <p className="rounded-lg bg-[var(--color-ink)] px-3 py-2 text-[12.5px] text-white" role="status">
          {t("pathPick")}
        </p>
      ) : !an ? (
        <p className="text-[12.5px] text-[var(--color-mute)]">{t(useSim.getState().error ? "noValues" : "stale")}</p>
      ) : sel2 ? (
        <PathCard an={an} path={path} a={sel} b={sel2} />
      ) : part ? (
        <PartCard p={part} an={an} />
      ) : net ? (
        <NetCard net={net} an={an} />
      ) : sel.kind === "wire" ? (
        <WireCard id={sel.id} an={an} />
      ) : null}
    </div>
  );
}
