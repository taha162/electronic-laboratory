/** Putting a student's results beside theory: comparisons, calculations from the tables, and what is still open. */
import { EXPERIMENT_BY_ID, type ExperimentDef, type L10n, type TableDef } from "./experiments";
import { circuitsOf } from "./circuits";
import { parseNum, sourceKind, type SourceKind } from "./results";
import { BIAS, compareCell, FC, gain, isWord, judge, list, plainEq, said, RECT, SHAPES, spread, target, theoryRow, u, uncertainty, unitOf, VT, type Ctx, type Ref, type Verdict } from "./theory";
import { DIODES } from "@/sim/models";
import { l, partsOf, pid, predictionsOf, required, STUDY } from "./study";
import { SCOPE_LIMITS, scopeNoise } from "./realism";
import type { Work } from "./work";

export const rowName = (t: TableDef, r: number, ar: boolean) => (ar && t.rowsAr?.[r]) || t.rows[r];
/** tables whose columns are the steps of a swept voltage */
const SWEPT: Record<string, string> = { t42: "VCE", t71: "VDS", t73: "VGS" };
export const colName = (t: TableDef, c: number, ar: boolean) => (SWEPT[t.id] ? `${SWEPT[t.id]} = ${t.cols[c].replace("-", "−")} V` : (ar && t.colsAr?.[c]) || t.cols[c]);
export const tableOf = (exp: ExperimentDef, id: string) => exp.tables.find((t) => t.id === id)!;

/* ---------- measured beside theory ---------- */
export interface Row {
  table: TableDef;
  r: number;
  c: number;
  raw: string;
  source: SourceKind;
  err: number;
  ref: Ref;
  verdict: Verdict | null;
}
/** every filled cell of a circuit that theory has something to say about */
export function compareCircuit(exp: ExperimentDef, circuit: string, x: Ctx): Row[] {
  const out: Row[] = [];
  for (const p of partsOf(exp, circuit)) {
    const t = tableOf(exp, p.table);
    for (const r of p.rows)
      t.cols.forEach((_, c) => {
        // the theoretical rows are the theory: they are not compared with themselves
        if (theoryRow(t.id, r) || !x.raw(t.id, r, c).trim()) return;
        const k = compareCell(t.id, r, c, x, t.rows, t.cols);
        if (k) out.push({ table: t, r, c, raw: x.raw(t.id, r, c), source: sourceKind(x.source(t.id, r, c)), ...k });
      });
  }
  return out;
}

/* ---------- calculations ---------- */
export interface Derived {
  id: string;
  circuit: string;
  title: L10n;
  unit: string;
  eq: string;
  /** null while a value it needs is missing */
  value: number | null;
  err: number;
  used: string;
  ref: Ref | null;
  verdict: Verdict | null;
}
interface Def {
  id: string;
  circuit: string;
  title: L10n;
  unit: string;
  eq: string;
  get: (x: Ctx) => number | null;
  used?: (x: Ctx) => string;
  ref?: (x: Ctx) => Ref | null;
  /** uncertainty of a value taken from a recorded waveform, and of the input its theory starts from */
  err?: (x: Ctx) => [value: number, theory: number];
}
/** the voltage at which the current passes `at` mA, between two neighbouring rows (the current is exponential, so its logarithm is interpolated) */
function turnOn(x: Ctx, t: string, n: number, at: number): number | null {
  for (let r = 1; r < n; r++) {
    const [v0, i0, v1, i1] = [x.get(t, r - 1, 0), x.get(t, r - 1, 1), x.get(t, r, 0), x.get(t, r, 1)];
    if (v0 === null || v1 === null || !i0 || !i1 || i0 <= 0 || i0 > at || i1 < at) continue;
    return v0 + ((v1 - v0) * Math.log(at / i0)) / (Math.log(i1 / i0) || 1);
  }
  return null;
}
const vOf = (model: string, i: number) => DIODES[model].n * VT * Math.log(i / DIODES[model].is + 1);
const on = (id: string, circuit: string, what: L10n, t: string, n: number, model: string, at: number): Def => ({
  id,
  circuit,
  title: l(`Voltage at which ${what.en} carries ${at} mA`, `الفولتية التي يمر عندها ${at}mA في ${what.ar}`),
  unit: "V",
  eq: `V_F (I_F = ${at} mA)`,
  get: (x) => turnOn(x, t, n, at),
  used: () => `between the two rows around ${at} mA, ln(I_F) interpolated`,
  ref: () => ({ v: vOf(model, at * 1e-3), tol: 0.03, unit: "V", eq: "V_F = n·V_T·ln(I_F/I_S)", used: `n = ${DIODES[model].n}`, basis: "typical", why: ["device"] }),
});
const wave = (x: Ctx, step: number, ch: 0 | 1) => x.work?.waves[String(step)]?.meas[ch] ?? null;
/** error limit of an extreme of a recorded trace */
function waveErr(x: Ctx, step: number, ch: 0 | 1): number {
  const w = x.work?.waves[String(step)],
    m = w?.meas[ch];
  if (!w || !m) return 0;
  return w.mode === "real" ? SCOPE_LIMITS.accuracy * Math.max(Math.abs(m[0]), Math.abs(m[1])) + scopeNoise(w.vdiv[ch]) : w.vdiv[ch] / 100;
}
/** a square wave's half period and amplitude as the scope measured them */
function square(x: Ctx, step: number) {
  const m = wave(x, step, 0);
  return m && m[3] > 0 ? { vp: (m[0] - m[1]) / 2, half: 0.5 / m[3] } : null;
}
const ratio = (a: number | null, b: number | null) => (a === null || !b ? null : a / b);
const HWR = Math.sqrt((Math.PI / 2) ** 2 - 1),
  FWR = Math.sqrt(Math.PI ** 2 / 8 - 1);
const T31 = ["hw", "hw", "hwc", "hwc", "fw", "fwc", "fwc", "br", "brc", "brc"];
const VR4 = [l("", ""), l("", ""), l(", VR4 min", "، VR4 أدنى"), l(", VR4 max", "، VR4 أعلى"), l("", ""), l(", VR4 min", "، VR4 أدنى"), l(", VR4 max", "، VR4 أعلى"), l("", ""), l(", VR4 min", "، VR4 أدنى"), l(", VR4 max", "، VR4 أعلى")];
const stage = (id: string, title: L10n, eq: string, get: Def["get"], ref: Def["ref"]): Def => ({ id, circuit: "cas", title, unit: "", eq, get, ref });
const cas = (v: number, eq: string, used: string): Ref => ({ v, tol: 0.2 * v, unit: "", eq, used, basis: "target", why: ["re", "coupling", "setting"] });

const DEFS: Record<string, Def[]> = {
  ex1: [
    on("vsi", "fwd", l("the silicon diode", "دايود السيليكون"), "t12", 9, "1N4001", 0.5),
    on("vge", "fwd", l("the germanium diode", "دايود الجرمانيوم"), "t12g", 11, "1N34A", 0.5),
    {
      id: "rf",
      circuit: "fwd",
      title: l("Static resistance of the silicon diode in the last row", "المقاومة الساكنة لدايود السيليكون في الصف الأخير"),
      unit: "Ω",
      eq: "R_F = V_F/I_F",
      get: (x) => ((v, i) => (v !== null && i ? (v / i) * 1e3 : null))(x.get("t12", 8, 0), x.get("t12", 8, 1)),
    },
    {
      id: "rd",
      circuit: "fwd",
      title: l("Dynamic resistance between the last two rows (silicon)", "المقاومة الديناميكية بين الصفين الأخيرين (سيليكون)"),
      unit: "Ω",
      eq: "r_d = ΔV_F/ΔI_F",
      get: (x) => {
        const [v0, i0, v1, i1] = [x.get("t12", 7, 0), x.get("t12", 7, 1), x.get("t12", 8, 0), x.get("t12", 8, 1)];
        return v0 === null || v1 === null || i0 === null || i1 === null || i1 === i0 ? null : ((v1 - v0) / (i1 - i0)) * 1e3;
      },
      ref: (x) => {
        const [i0, i1] = [x.get("t12", 7, 1), x.get("t12", 8, 1)];
        if (!i0 || !i1 || i1 <= i0 || i0 <= 0) return null;
        const v = ((DIODES["1N4001"].n * VT * Math.log(i1 / i0)) / (i1 - i0)) * 1e3;
        return { v, tol: 0.1 * v, unit: "Ω", eq: "r_d = n·V_T·ln(I_2/I_1)/(I_2 − I_1)", used: list("n = 1.98", u("I_1", i0, "mA"), u("I_2", i1, "mA")), basis: "yours", why: ["device", "resolution"] };
      },
    },
    {
      id: "vz",
      circuit: "zener",
      title: l("Zener voltage: average of the rows where I_r ≥ 0.4 mA", "جهد الزينر: متوسط الصفوف التي فيها I_r ≥ 0.4mA"),
      unit: "V",
      eq: "V_Z = mean(V_z)",
      get: (x) => {
        const v = Array.from({ length: 9 }, (_, r) => ((x.get("t14", r, 1) ?? 0) >= 0.4 ? x.get("t14", r, 2) : null)).filter((y): y is number => y !== null);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      },
      ref: () => ({ v: 10, tol: 0.5, unit: "V", eq: "V_Z = 10 V ± 5 %", used: "1N4740A", basis: "board", why: ["zener"] }),
    },
    on("vled", "led", l("the LED", "الـLED"), "t15", 6, "LED_RED", 1),
  ],
  // the peak-to-peak value a clamper must not change, a clipper reduces
  ex2: SHAPES.map((s, r): Def => ({
    id: `pp${r}`,
    circuit: "",
    title: l("Output peak to peak", "الخرج من القمة إلى القمة"),
    unit: "V",
    eq: "V_{pp} = V_{max} − V_{min}",
    get: (x) => ((a, b) => (a === null || b === null ? null : a - b))(x.get("t2", r, 1), x.get("t2", r, 2)),
    ref: (x) => {
      const vp = Math.abs(x.get("t2", r, 0) ?? s.vpp ?? 10) / 2;
      const v = s.max(vp) - s.min(vp);
      const clamp = r >= 9 && r <= 14;
      return { v, tol: clamp ? 0.05 * v : 2 * (s.tol ?? 0.3), unit: "V", eq: clamp ? "V_{out(pp)} = V_{in(pp)}" : "V_{pp} = V_{max} − V_{min}", used: list(u("V_p", vp, "V"), !clamp && s.used), basis: "board", why: clamp ? ["brief"] : s.why };
    },
  })),
  ex3: RECT.flatMap((x, r): Def[] =>
    !x
      ? []
      : [
          {
            id: `r${r}`,
            circuit: T31[r],
            title: l(`Ripple factor${VR4[r].en}`, `معامل التموج${VR4[r].ar}`),
            unit: "",
            eq: "r = V_{AC}/V_{DC}",
            get: (y) => ratio(y.get("t31", r, 1), y.get("t31", r, 0)),
            ref: () => {
              if (!x.C) return { v: x.kind === "hw" ? HWR : FWR, tol: 0.1 * (x.kind === "hw" ? HWR : FWR), unit: "", eq: x.kind === "hw" ? "r = √((π/2)² − 1) = 1.21" : "r = √(π²/8 − 1) = 0.483", used: "sine half-waves", basis: "board", why: ["drop", "acMeter"] };
              const v = 1 / (2 * Math.sqrt(3) * (x.kind === "hw" ? 50 : 100) * x.R * x.C);
              return { v, tol: x.R < 1e5 ? 0.35 * v : 0.002, unit: "", eq: "r = 1/(2√3·f·R_L·C)", used: `f = ${x.kind === "hw" ? 50 : 100} Hz, C = ${Math.round(x.C * 1e6)} µF, R_L = ${x.R < 1e3 ? "200 Ω" : "1 MΩ"}`, basis: "board", why: ["ripple", "acMeter"] };
            },
          },
        ],
  ),
  ex4: (["t41", "t42pnp"] as const).map((t, k): Def => ({
    id: `b${k}`,
    circuit: k ? "pnp" : "npn",
    title: l("Average β of the active rows", "متوسط β للصفوف الفعالة"),
    unit: "",
    eq: "β = mean(I_C/I_B)",
    get: (x) => {
      const v = (k ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4]).map((r) => ((ib, ic) => (ib && ic !== null ? Math.abs((ic * 1e3) / ib) : null))(x.get(t, r, 0), x.get(t, r, 1))).filter((y): y is number => y !== null);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    },
    ref: () => ({ range: k ? [40, 160] : [120, 400], tol: 0, unit: "", eq: "β = I_C/I_B", used: k ? "2N2904" : "2SC1815 (Y, GR)", basis: "typical", why: ["gain", "early"] }),
  })),
  ex5: BIAS.flatMap((b, k): Def[] => {
    const circuit = ["fixed", "emitter", "emitter", "divider"][k],
      tag = k === 1 ? l(", VR1 min", "، VR1 أدنى") : k === 2 ? l(", VR1 max", "، VR1 أعلى") : l("", "");
    return [
      {
        id: `sat${k}`,
        circuit,
        title: l(`Load line meets the current axis at${tag.en}`, `تقاطع خط الحمل مع محور التيار${tag.ar}`),
        unit: "mA",
        eq: b.re ? "I_{C(sat)} = V_{CC}/(R_C + R_E)" : "I_{C(sat)} = V_{CC}/R_C",
        get: () => 12 / (b.rc + b.re),
        used: () => list("V_{CC} = 12 V", `R_C = ${b.rc}K`, b.re > 0 && `R_E = ${b.re}K`),
      },
      {
        id: `re${k}`,
        circuit,
        title: l(`Emitter's AC resistance at your I_C${tag.en}`, `مقاومة الباعث المتناوبة عند I_C الذي قسته${tag.ar}`),
        unit: "Ω",
        eq: "r_e = 26 mV/I_C",
        get: (x) => ((i) => (i ? 26 / Math.abs(i) : null))(x.get("t51", 2 * k, 0)),
        used: (x) => ((i) => (i ? u("I_C", i, "mA") : ""))(x.get("t51", 2 * k, 0)),
      },
    ];
  }),
  ex6: [
    { id: "ap", circuit: "cb", title: l("Power gain", "كسب القدرة"), unit: "", eq: "A_p = A_i·A_v", get: (x) => ((a, b) => (a === null || b === null ? null : a * b))(x.get("t61", 0, 3), x.get("t61", 0, 4)), ref: () => ({ v: 229, tol: 48, unit: "", eq: "A_p = α·R_C/r_e", used: "α ≈ 0.993, R_C = 3.3K, r_e = 14.3 Ω", basis: "target", why: ["re", "setting"] }) },
    { id: "pd", circuit: "sw", title: l("Power in the transistor, saturated", "القدرة في الترانزستور وهو مشبع"), unit: "mW", eq: "P = V_{CE}·I_C", get: (x) => ((a, b) => (a === null || b === null ? null : a * b))(x.get("t62", 0, 3), x.get("t62", 0, 2)) },
    { id: "bs", circuit: "sw", title: l("I_C/I_B in saturation (far below β)", "I_C/I_B في الإشباع (أقل بكثير من β)"), unit: "", eq: "β_{sat} = I_C/I_B", get: (x) => ((a, b) => (a === null || !b ? null : (a * 1e3) / b))(x.get("t62", 0, 2), x.get("t62", 0, 1)), ref: () => ({ v: 27.7, tol: 2.5, unit: "", eq: "I_C/I_B = (12/2.2K)/(4.3/22K)", used: "V_{CC} = 12 V, V_{BE} = 0.7 V", basis: "board", why: ["parts"] }) },
    stage("av1", l("Gain of stage 1", "كسب المرحلة 1"), "A_{v1} = V_{c1}/V_{b1}", (x) => ratio(x.get("t63", 0, 2), x.get("t63", 0, 1)), () => cas(185, "A_{v1} = (R_5∥R_{in2})/√(r_e² + X_{C2}²)", "R_5 = 3.3K, R_{in2} ≈ 25K, r_e = 14.3 Ω, X_{C2} = 7.2 Ω")),
    stage("av2", l("Gain of stage 2", "كسب المرحلة 2"), "A_{v2} = V_{out}/V_{b2}", (x) => ratio(x.get("t63", 1, 4), x.get("t63", 1, 3)), () => ({ ...cas(2.18, "A_{v2} = R_{17}/(R_{16} + r_e)", "R_{17} = 2.2K, R_{16} = 1K, r_e ≈ 10 Ω"), tol: 0.17, why: ["parts", "re"] })),
    stage("av", l("Overall gain", "الكسب الكلي"), "A_v = V_{out}/V_{in}", (x) => ratio(x.get("t63", 2, 4), x.get("t63", 2, 0)), () => cas(403, "A_v = A_{v1}·A_{v2}", "A_{v1} = 185, A_{v2} = 2.18")),
    stage("avn", l("Overall gain without the bypass capacitor", "الكسب الكلي بدون متسعة التمرير"), "A_v = V_{out}/V_{in}", (x) => ratio(x.get("t63", 3, 4), x.get("t63", 3, 0)), () => ({ ...cas(6.24, "A_v = (R_5∥R_{in2})/(R_7 + r_e)·A_{v2}", "R_5 = 3.3K, R_7 = 1K, A_{v2} = 2.18"), tol: 0.8, why: ["parts", "re"] })),
  ],
  ex7: [
    {
      id: "gm",
      circuit: "transfer",
      title: l("Transconductance near V_GS = −1 V", "المواصلة التبادلية قرب V_GS = −1V"),
      unit: "mA/V",
      eq: "g_m = ΔI_D/ΔV_{GS}",
      get: (x) => ((a, b) => (a === null || b === null ? null : a - b))(x.get("t73", 0, 1), x.get("t73", 0, 3)),
      used: () => "V_{GS} = −0.5 V and −1.5 V",
      ref: (x) => {
        const [id, off] = [x.get("t72", 0, 0), x.get("t72", 0, 1)];
        const own = !!id && !!off,
          i = own ? id! : 4,
          v = own ? Math.abs(off!) : 3.5;
        const g = ((2 * i) / v) * (1 - 1 / v);
        return { v: g, tol: 0.15 * g, unit: "mA/V", eq: "g_m = (2I_{DSS}/|V_{GS(off)}|)·(1 − V_{GS}/V_{GS(off)})", used: list(u("I_{DSS}", i, "mA"), u("V_{GS(off)}", -v, "V")), basis: own ? "yours" : "typical", why: ["channel", "typicalFet"] };
      },
    },
  ],
  rc: [
    {
      id: "int",
      circuit: "int",
      title: l("Integrator output, peak to peak (from the recorded waveform)", "خرج المكامل من القمة إلى القمة (من الموجة المسجلة)"),
      unit: "V",
      eq: "V_{pp} = V_{max} − V_{min}",
      get: (x) => ((m) => m && m[0] - m[1])(wave(x, 0, 1)),
      err: (x) => [2 * waveErr(x, 0, 1), waveErr(x, 0, 0) / 2],
      ref: (x) => ((s) => s && { v: 2 * s.vp * Math.tanh(s.half / 2 / 1e-3), tol: 0.06 * 2 * s.vp * Math.tanh(s.half / 2e-3), unit: "V", eq: "V_{pp} = 2V_p·tanh(T/4τ)", used: list(u("V_p", s.vp, "V"), "τ = 100K × 0.01 µF = 1 ms", u("T", 2 * s.half * 1e3, "ms")), basis: "yours" as const, why: ["probe" as const, "parts" as const] })(square(x, 0)),
    },
    {
      id: "diff",
      circuit: "diff",
      title: l("Height of the differentiator's spikes (from the recorded waveform)", "ارتفاع نبضات المفاضل (من الموجة المسجلة)"),
      unit: "V",
      eq: "V_{max}",
      get: (x) => wave(x, 1, 1)?.[0] ?? null,
      err: (x) => [waveErr(x, 1, 1), 2 * waveErr(x, 1, 0)],
      ref: (x) => ((s) => s && { v: 2 * s.vp, tol: 0.08 * 2 * s.vp, unit: "V", eq: "V_{max} ≈ 2V_p (τ ≪ T/2)", used: u("V_p", s.vp, "V"), basis: "yours" as const, why: ["probe" as const, "parts" as const] })(square(x, 1)),
    },
    {
      id: "rl",
      circuit: "rl",
      title: l("Height of the coil's spikes (from the recorded waveform)", "ارتفاع نبضات الملف (من الموجة المسجلة)"),
      unit: "V",
      eq: "V_{max}",
      get: (x) => wave(x, 2, 1)?.[0] ?? null,
      err: (x) => [waveErr(x, 2, 1), 2 * waveErr(x, 2, 0)],
      ref: (x) =>
        ((s) => {
          if (!s) return null;
          const v = s.vp * (1 + 1000 / 1300);
          return { v, ideal: 2 * s.vp, tol: 0.1 * v, unit: "V", eq: "V_{max} = V_p·(1 + R_9/(R_9 + R_L))", used: list(u("V_p", s.vp, "V"), "R_9 = 1K, R_L = 300 Ω (coil), VR1 = 0"), basis: "yours" as const, why: ["parts" as const, "setting" as const] };
        })(square(x, 2)),
    },
    {
      id: "fc",
      circuit: "lp",
      title: l("Cut-off frequency from your points", "تردد القطع من نقاطك"),
      unit: "Hz",
      eq: "|V_{out}/V_{in}| = 0.707",
      get: (x) => {
        const p = Array.from({ length: 7 }, (_, r) => [x.get("trc", r, 0), ratio(x.get("trc", r, 2), x.get("trc", r, 1))] as const).filter((q): q is readonly [number, number] => !!q[0] && q[1] !== null && q[1] > 0);
        for (let k = 1; k < p.length; k++) {
          const [[f0, g0], [f1, g1]] = [p[k - 1], p[k]];
          if (g0 >= Math.SQRT1_2 && g1 < Math.SQRT1_2) return Math.exp(Math.log(f0) + (Math.log(f1 / f0) * Math.log(g0 * Math.SQRT2)) / Math.log(g0 / g1));
        }
        return null;
      },
      used: () => "between the two points around 0.707, on logarithmic scales",
      ref: () => ({ v: FC, tol: 0.08 * FC, unit: "Hz", eq: "f_c = 1/(2πRC)", used: "R = 10K, C = 0.01 µF", basis: "board", why: ["parts", "probe"] }),
    },
  ],
};
export function derivedOf(exp: ExperimentDef, x: Ctx, circuit?: string): Derived[] {
  const cs = circuitsOf(exp);
  return (DEFS[exp.id] ?? [])
    .map((d, k) => ({ ...d, circuit: d.circuit || cs[k].id }))
    .filter((d) => !circuit || d.circuit === circuit)
    .map((d) => {
      const value = d.get(x);
      const base = d.ref?.(x) ?? null;
      const [ev, et] = d.err?.(x) ?? [0, 0];
      const ref = base && base.v !== undefined ? { ...base, tol: base.tol + et + spread(x, (y) => d.ref!(y)?.v) } : base;
      const err = value === null ? 0 : ev + spread(x, d.get);
      return { id: d.id, circuit: d.circuit, title: d.title, unit: d.unit, eq: d.eq, value, err, used: d.used?.(x) ?? "", ref, verdict: value !== null && ref ? judge(String(value), ref, err + 1e-9) : null };
    });
}

/* ---------- how far the work has come ---------- */
export interface Progress {
  /** cells the procedure asks for, and how many hold something */
  need: number;
  have: number;
  /** a waveform is the only record of this circuit */
  waveOnly: boolean;
  wave: boolean;
}
export function circuitProgress(exp: ExperimentDef, circuit: string, x: Ctx): Progress {
  let need = 0,
    have = 0;
  for (const p of partsOf(exp, circuit)) {
    const t = tableOf(exp, p.table);
    for (const r of p.rows)
      t.cols.forEach((_, c) => {
        if (!required(t.id, r, c, circuit)) return;
        need++;
        if (x.raw(t.id, r, c).trim()) have++;
      });
  }
  const cs = circuitsOf(exp).find((c) => c.id === circuit)!;
  const wave = cs.idx.some((i) => x.work?.waves[String(i)]);
  return { need, have, waveOnly: need === 0, wave };
}
export const done = (p: Progress) => (p.waveOnly ? p.wave : p.have >= p.need);

/** questions of the sheet, then the guided ones, with the key their answers are kept under */
export const questionsOf = (exp: ExperimentDef): { key: string; q: L10n; sheet: boolean }[] => [
  ...(exp.questions ?? []).map((q, i) => ({ key: `q${i}`, q, sheet: true })),
  ...STUDY[exp.id].guided.map((q, i) => ({ key: `g${i}`, q, sheet: false })),
];

export interface OpenItem {
  text: L10n;
  stage: "measure" | "explain";
  circuit?: string;
}
/** everything the report would show as not done */
export function openItems(exp: ExperimentDef, x: Ctx): OpenItem[] {
  const out: OpenItem[] = [];
  for (const c of circuitsOf(exp)) {
    const p = circuitProgress(exp, c.id, x);
    if (done(p)) continue;
    out.push({
      circuit: c.id,
      stage: "measure",
      text: p.waveOnly
        ? l(`${c.title.en}: no waveform recorded`, `${c.title.ar}: لم تُسجل موجة`)
        : l(`${c.title.en}: ${p.need - p.have} of ${p.need} values missing`, `${c.title.ar}: ينقص ${p.need - p.have} من ${p.need} قيمة`),
    });
  }
  const w = x.work;
  const qs = questionsOf(exp),
    empty = qs.filter((q) => !w?.answers[q.key]?.trim()).length;
  if (empty) out.push({ stage: "explain", text: l(`${empty} of ${qs.length} questions unanswered`, `${empty} من ${qs.length} سؤالاً بلا إجابة`) });
  if (!w?.discussion.trim()) out.push({ stage: "explain", text: l("No discussion of the results", "لا توجد مناقشة للنتائج") });
  if (!w?.conclusion.trim()) out.push({ stage: "explain", text: l("No conclusion", "لا يوجد استنتاج") });
  return out;
}
/** any result, waveform or written word: opening the experiment alone is not enough to finish it */
export const started = (exp: ExperimentDef, x: Ctx) => circuitsOf(exp).some((c) => ((p) => p.have > 0 || p.wave)(circuitProgress(exp, c.id, x)));

/* ---------- predictions ---------- */
export interface Guess {
  circuit: string;
  id: string;
  q: L10n;
  unit: string;
  given: string;
  late: boolean;
  /** what theory says, in words or as a number with its unit */
  answer: L10n;
  because: L10n | null;
  /** null when nothing was predicted or it cannot be judged */
  right: boolean | null;
}
/** predictions beside theory with nominal values (never with the student's readings) */
export function guesses(exp: ExperimentDef, circuit: string, work: Work | undefined, none: Ctx): Guess[] {
  return predictionsOf(exp, circuit).map((p) => {
    const g = work?.predictions[pid(circuit, p.id)];
    const base = { circuit, id: p.id, q: p.q, given: g?.v ?? "", late: !!g?.late };
    if (p.options) {
      const k = g ? Number(g.v) : NaN;
      return { ...base, unit: "", given: "", ...(g && p.options[k] ? { given: String(k) } : {}), answer: p.options[p.right!], because: p.because ?? null, right: g ? k === p.right : null };
    }
    const [t, r, c] = p.cell!;
    const tb = tableOf(exp, t);
    const cmp = compareCell(t, r, c, { ...none, raw: (a, b, d) => (g && a === t && b === r && d === c ? g.v : none.raw(a, b, d)) }, tb.rows, tb.cols);
    const ref = cmp?.ref;
    const fmt = (n: number) => String(+n.toPrecision(3)).replace("-", "−");
    const unit = unitOf(t, c);
    const s = !ref ? "—" : ref.range ? `${fmt(ref.range[0])} … ${fmt(ref.range[1])}` : fmt(ref.v ?? NaN);
    // a prediction is a guess before the calculation: within a quarter of theory counts as right
    const v = (g ? parseNum(g.v) : null) ?? NaN;
    const loose = ref?.v !== undefined && Number.isFinite(v) && Math.abs(Math.abs(v) - Math.abs(ref.v)) <= Math.max(ref.tol, 0.25 * Math.abs(ref.v)) && (ref.abs || Math.sign(v) === Math.sign(ref.v) || Math.abs(ref.v) < 0.7);
    return { ...base, unit, answer: l(s, s), because: ref ? l(plainEq(ref.eq), plainEq(said(ref.eq, true))) : null, right: g && ref ? loose || cmp?.verdict?.kind === "within" : null };
  });
}

export { gain, isWord, target, uncertainty };
export const expOf = (id: string) => EXPERIMENT_BY_ID[id];
