/**
 * The plots each experiment asks for, as data: measured points taken from the result tables,
 * theory as separate series, and recorded waveforms. No point exists here that is not in a table,
 * a record or a stated formula, and measured points are never joined across a gap.
 */
import type { ExperimentDef, L10n } from "./experiments";
import { circuitsOf } from "./circuits";
import { DIODES } from "@/sim/models";
import { parseNum, show } from "./results";
import { l } from "./study";
import { BIAS, drain, expected, FC, jfet, plainEq, RECT, SHAPES, shockley, target, type Ctx } from "./theory";
import { derivedOf, tableOf } from "./evaluate";

export interface Pt {
  x: number;
  y: number;
  /** which row of the table it came from */
  row?: number;
}
export interface Series {
  id: string;
  name: L10n;
  kind: "measured" | "theory";
  /** fixed colour slot of the thing plotted: measured and theory of one device share it */
  slot: number;
  pts: Pt[];
  /** join measured points of neighbouring rows (a thin guide, not data) */
  join?: boolean;
}
export interface Axis {
  label: L10n;
  unit: string;
  /** a logarithmic scale is offered ("may") or is the plot's own ("is") */
  log?: "may" | "is";
  ticks?: number[];
}
export interface ChartModel {
  id: string;
  circuits: string[];
  title: L10n;
  form: "xy" | "dots";
  x: Axis;
  y: Axis;
  series: Series[];
  /** names of the categories of a dot plot, by x */
  cats?: L10n[];
  /** levels from theory drawn across the plot */
  levels?: { y: number; name: L10n }[];
  /** ordered family (I_B, V_GS): one hue from light to dark instead of separate colours */
  family?: boolean;
  /** measured points the plot could have and does not */
  missing: number;
  note?: L10n;
}

const V = (en: string, ar: string, unit: string, log?: Axis["log"]): Axis => ({ label: l(en, ar), unit, log });
const M = l("measured", "مقاس"),
  T = l("theory", "نظري");
const both = (a: L10n, b: L10n) => l(`${a.en}, ${b.en}`, `${a.ar}، ${b.ar}`);
/** points of two columns of a table, row by row; `sx`, `sy` −1 for reverse quantities, which belong in the third quadrant */
function points(x: Ctx, t: string, rows: number[], cx: number, cy: number, sx = 1, sy = 1): Pt[] {
  return rows.flatMap((r) => {
    const [a, b] = [x.get(t, r, cx), x.get(t, r, cy)];
    return a === null || b === null ? [] : [{ x: sx * a, y: sy * b, row: r }];
  });
}
const line = (f: (x: number) => number, a: number, b: number, n = 80): Pt[] => Array.from({ length: n + 1 }, (_, k) => ((x) => ({ x, y: f(x) }))(a + ((b - a) * k) / n));
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);
const top = (p: Pt[], floor: number, k: "x" | "y" = "y") => Math.max(floor, ...p.map((q) => Math.abs(q[k])));

function iv(id: string, circuits: string[], title: L10n, x: Ctx, items: { t: string; n: number; model: string; name: L10n; v0: number; v1: number }[]): ChartModel {
  const series: Series[] = [];
  let missing = 0;
  items.forEach((d, slot) => {
    const pts = points(x, d.t, upTo(d.n), 0, 1);
    missing += d.n - pts.length;
    series.push({ id: d.t, name: both(d.name, M), kind: "measured", slot, pts });
    series.push({ id: `${d.t}-th`, name: both(d.name, T), kind: "theory", slot, pts: line((v) => shockley(DIODES[d.model], v) * 1e3, d.v0, d.v1) });
  });
  return { id, circuits, title, form: "xy", x: V("Forward voltage V_F", "الفولتية الأمامية V_F", "V"), y: V("Forward current I_F", "التيار الأمامي I_F", "mA", "may"), series, missing };
}
function rev(id: string, circuits: string[], title: L10n, x: Ctx, t: string, model: string): ChartModel {
  const pts = points(x, t, upTo(5), 0, 1, -1, -1);
  const is = DIODES[model].is * 1e6;
  return {
    id,
    circuits,
    title,
    form: "xy",
    x: V("Diode voltage", "فولتية الدايود", "V"),
    y: V("Current read by the ammeter", "التيار الذي يقرؤه الأميتر", "µA"),
    series: [
      { id: t, name: M, kind: "measured", slot: 0, pts },
      { id: `${t}-th`, name: l("theory with the 10 MΩ voltmeter", "نظري مع مقياس الفولتية 10MΩ"), kind: "theory", slot: 0, pts: line((v) => -is + v / 10, -5, 0, 1) },
    ],
    missing: 5 - pts.length,
    note: l("Reverse voltage and current are drawn as negative values.", "رُسمت الفولتية والتيار العكسيان بقيم سالبة."),
  };
}
const dots = (id: string, circuits: string[], title: L10n, y: Axis, rows: { name: L10n; m: number | null; t: number | null }[]): ChartModel => ({
  id,
  circuits,
  title,
  form: "dots",
  x: { label: l("", ""), unit: "" },
  y,
  cats: rows.map((r) => r.name),
  series: [
    { id: "m", name: M, kind: "measured", slot: 0, pts: rows.flatMap((r, i) => (r.m === null ? [] : [{ x: i, y: r.m, row: i }])) },
    { id: "t", name: T, kind: "theory", slot: 1, pts: rows.flatMap((r, i) => (r.t === null ? [] : [{ x: i, y: r.t, row: i }])) },
  ],
  missing: rows.filter((r) => r.m === null).length,
});

/** the plots of an experiment made from its tables */
function tableCharts(exp: ExperimentDef, x: Ctx): ChartModel[] {
  const cell = (t: string, r: number, c: number) => {
    const tb = tableOf(exp, t);
    return expected(t, r, c, x, tb.rows, tb.cols);
  };
  switch (exp.id) {
    case "ex1": {
      const zf = points(x, "t14f", upTo(8), 0, 1),
        zr = points(x, "t14", upTo(9), 2, 1, -1, -1);
      const deep = top(zr, 3);
      return [
        iv("iv", ["fwd"], l("Forward characteristic: silicon and germanium", "الخاصية الأمامية: سيليكون وجرمانيوم"), x, [
          { t: "t12", n: 9, model: "1N4001", name: l("Si CR1", "سيليكون CR1"), v0: 0.1, v1: 0.71 },
          { t: "t12g", n: 11, model: "1N34A", name: l("Ge CR2", "جرمانيوم CR2"), v0: 0.1, v1: 0.31 },
        ]),
        rev("ivr", ["rev"], l("Reverse characteristic of CR1", "الخاصية العكسية لـ CR1"), x, "t13", "1N4001"),
        {
          id: "zener",
          circuits: ["zener"],
          title: l("Zener characteristic, forward and reverse", "خاصية الزينر الأمامية والعكسية"),
          form: "xy",
          x: V("Diode voltage", "فولتية الدايود", "V"),
          y: V("Diode current", "تيار الدايود", "mA"),
          series: [
            { id: "zf", name: both(l("forward", "أمامي"), M), kind: "measured", slot: 0, pts: zf },
            { id: "zr", name: both(l("reverse", "عكسي"), M), kind: "measured", slot: 1, pts: zr },
            { id: "zf-th", name: both(l("forward", "أمامي"), T), kind: "theory", slot: 0, pts: line((v) => shockley(DIODES["1N4740"], v) * 1e3, 0, 0.75) },
            { id: "zr-th", name: both(l("reverse", "عكسي"), T), kind: "theory", slot: 1, pts: [{ x: 0, y: 0 }, { x: -10, y: 0 }, { x: -10, y: -deep }] },
          ],
          missing: 17 - zf.length - zr.length,
          note: l("Reverse voltage and current are drawn as negative values.", "رُسمت الفولتية والتيار العكسيان بقيم سالبة."),
        },
        iv("led", ["led"], l("LED forward characteristic", "الخاصية الأمامية للـLED"), x, [{ t: "t15", n: 6, model: "LED_RED", name: l("red LED", "LED أحمر"), v0: 1.65, v1: 1.96 }]),
        rev("ledr", ["led"], l("LED reverse characteristic", "الخاصية العكسية للـLED"), x, "t16", "LED_RED"),
      ];
    }
    case "ex2": {
      const t = tableOf(exp, "t2");
      return [
        {
          id: "levels",
          circuits: circuitsOf(exp).map((c) => c.id),
          title: l("Highest and lowest output of each circuit", "أعلى وأدنى خرج لكل دائرة"),
          form: "dots",
          x: { label: l("", ""), unit: "" },
          y: V("Output voltage", "فولتية الخرج", "V"),
          cats: t.rows.map((r, i) => l(r, t.rowsAr?.[i] ?? r)),
          series: ([1, 2] as const).flatMap((c, k): Series[] => {
            const n = k ? l("lowest", "الأدنى") : l("highest", "الأعلى");
            return [
              { id: `m${c}`, name: both(n, M), kind: "measured", slot: k, pts: upTo(t.rows.length).flatMap((r) => ((y) => (y === null ? [] : [{ x: r, y, row: r }]))(x.get("t2", r, c))) },
              { id: `t${c}`, name: both(n, T), kind: "theory", slot: k, pts: upTo(t.rows.length).flatMap((r) => ((y) => (y === undefined ? [] : [{ x: r, y, row: r }]))(cell("t2", r, c)?.v)) },
            ];
          }),
          missing: upTo(t.rows.length).reduce((n, r) => n + (x.get("t2", r, 1) === null ? 1 : 0) + (x.get("t2", r, 2) === null ? 1 : 0), 0),
        },
      ];
    }
    case "ex3": {
      const t = tableOf(exp, "t31");
      const rows = (c: number) => RECT.flatMap((q, r) => (q ? [{ name: l(t.rows[r], t.rowsAr?.[r] ?? t.rows[r]), m: x.get("t31", r, c), t: cell("t31", r, c)?.v ?? null }] : []));
      const all = circuitsOf(exp).map((c) => c.id);
      return [
        dots("vdc", all, l("DC output of the rectifiers", "الخرج المستمر لدوائر التقويم"), V("V_DC", "V_DC", "V"), rows(0)),
        dots("vac", all, l("Ripple of the rectifiers", "تموج دوائر التقويم"), V("V_AC", "V_AC", "V RMS"), rows(1)),
      ];
    }
    case "ex4": {
      const fam = (t: "t41" | "t42pnp", c: string, name: string): ChartModel[] => {
        const n = tableOf(exp, t).rows.length;
        const abs = (p: Pt[]) => p.map((q) => ({ ...q, x: Math.abs(q.x), y: Math.abs(q.y) }));
        const inp = abs(points(x, t, upTo(n), 6, 0)),
          tr = abs(points(x, t, upTo(n), 0, 1)),
          be = abs(points(x, t, upTo(n), 0, 7));
        return [
          { id: `in-${t}`, circuits: [c], title: l(`Input characteristic (${name})`, `خاصية الدخل (${name})`), form: "xy", x: V("V_BE", "V_BE", "V"), y: V("I_B", "I_B", "µA"), series: [{ id: "m", name: M, kind: "measured", slot: 0, pts: inp }], missing: n - inp.length },
          { id: `tr-${t}`, circuits: [c], title: l(`Collector current against base current (${name})`, `تيار الجامع مقابل تيار القاعدة (${name})`), form: "xy", x: V("I_B", "I_B", "µA"), y: V("I_C", "I_C", "mA"), series: [{ id: "m", name: M, kind: "measured", slot: 0, pts: tr }], missing: n - tr.length },
          { id: `be-${t}`, circuits: [c], title: l(`β against base current (${name})`, `β مقابل تيار القاعدة (${name})`), form: "xy", x: V("I_B", "I_B", "µA"), y: V("β", "β", ""), series: [{ id: "m", name: l("from the measurements", "من القياسات"), kind: "measured", slot: 0, pts: be }], missing: n - 1 - be.length },
        ];
      };
      const t = tableOf(exp, "t42");
      const vce = t.cols.map((c) => parseNum(c)!);
      const series = t.rows.map((_, r): Series => ({ id: `ib${r}`, name: l(`I_B = ${r * 10} µA`, `I_B = ${r * 10} µA`), kind: "measured", slot: r, join: true, pts: vce.flatMap((v, c) => ((y) => (y === null ? [] : [{ x: v, y, row: c }]))(x.get("t42", r, c))) }));
      return [
        ...fam("t41", "npn", "NPN"),
        ...fam("t42pnp", "pnp", "PNP"),
        { id: "out", circuits: ["out"], title: l("Output characteristic I_C–V_CE", "خاصية الخرج I_C–V_CE"), form: "xy", x: V("V_CE", "V_CE", "V"), y: V("I_C", "I_C", "mA"), series, family: true, missing: vce.length * t.rows.length - series.reduce((n, s) => n + s.pts.length, 0) },
      ];
    }
    case "ex5": {
      const ll = (k: number, id: string, circuit: string, name: L10n): ChartModel => {
        const b = BIAS[k],
          R = b.rc + b.re,
          q = target(k);
        const pts = ((ic, v) => (ic === null || v === null ? [] : [{ x: v, y: ic, row: 2 * k }]))(x.get("t51", 2 * k, 0), x.get("t51", 2 * k, 3));
        return {
          id,
          circuits: [circuit],
          title: l(`DC load line and Q-point: ${name.en}`, `خط الحمل المستمر ونقطة العمل: ${name.ar}`),
          form: "xy",
          x: V("V_CE", "V_CE", "V"),
          y: V("I_C", "I_C", "mA"),
          series: [
            { id: "q", name: l("Q-point, measured", "نقطة العمل، مقاسة"), kind: "measured", slot: 0, pts },
            { id: "ll", name: l("load line", "خط الحمل"), kind: "theory", slot: 0, pts: [{ x: 0, y: 12 / R }, { x: 12, y: 0 }] },
            { id: "qt", name: l("Q-point asked for", "نقطة العمل المطلوبة"), kind: "theory", slot: 1, pts: [{ x: 12 - q.ic * R, y: q.ic }] },
          ],
          missing: 1 - pts.length,
        };
      };
      const t = tableOf(exp, "t52");
      return [
        ll(0, "ll0", "fixed", l("fixed bias", "انحياز ثابت")),
        ll(1, "ll1", "emitter", l("emitter bias, VR1 min", "انحياز الباعث، VR1 أدنى")),
        ll(2, "ll2", "emitter", l("emitter bias, VR1 max", "انحياز الباعث، VR1 أعلى")),
        ll(3, "ll3", "divider", l("divider bias", "انحياز مقسم الجهد")),
        dots("gain", ["fixed", "emitter", "divider"], l("Size of the voltage gain", "مقدار كسب الفولتية"), { ...V("|A_v|", "|A_v|", ""), log: "may" }, t.rows.map((r, i) => ({ name: l(r, t.rowsAr?.[i] ?? r), m: ((g) => g && Math.abs(g))(x.get("t52", i, 2)), t: Math.abs(cell("t52", i, 2)?.v ?? NaN) || null }))),
      ];
    }
    case "ex6": {
      const g = derivedOf(exp, x, "cas");
      const pts = [0, 1].flatMap((r) => ((v, i) => (v === null || i === null ? [] : [{ x: v, y: i, row: r }]))(x.get("t62", r, 3), x.get("t62", r, 2)));
      return [
        {
          id: "sw",
          circuits: ["sw"],
          title: l("The switch's two states on the load line", "حالتا المفتاح على خط الحمل"),
          form: "xy",
          x: V("V_CE", "V_CE", "V"),
          y: V("I_C", "I_C", "mA"),
          series: [
            { id: "m", name: M, kind: "measured", slot: 0, pts },
            { id: "ll", name: l("load line, R_17 = 2.2K", "خط الحمل، R_17 = 2.2K"), kind: "theory", slot: 0, pts: [{ x: 0, y: 12 / 2.2 }, { x: 12, y: 0 }] },
          ],
          missing: 2 - pts.length,
        },
        dots("gains", ["cas"], l("Gains of the cascade", "مكاسب المكبر المتتالي"), { ...V("Gain", "الكسب", ""), log: "may" }, g.map((d) => ({ name: d.title, m: d.value === null ? null : Math.abs(d.value), t: d.ref?.v ?? null }))),
      ];
    }
    case "ex7": {
      const t = tableOf(exp, "t71"),
        t3 = tableOf(exp, "t73");
      const j = jfet(x);
      const vds = t.cols.map((c) => parseNum(c)!),
        vg = t3.cols.map((c) => parseNum(c)!);
      const vgs = (r: number) => (r === 7 ? -4 : -0.5 * r);
      const name = (r: number) => ((s) => l(s, s))(`V_GS = ${show(vgs(r), 2)} V`);
      const fam = t.rows.flatMap((_, r): Series[] => [
        { id: `m${r}`, name: name(r), kind: "measured", slot: r, join: true, pts: vds.flatMap((v, c) => ((y) => (y === null ? [] : [{ x: v, y, row: c }]))(x.get("t71", r, c))) },
        { id: `t${r}`, name: both(name(r), T), kind: "theory", slot: r, pts: line((v) => drain(j.id, j.vp, vgs(r), v), 0, 10, 50) },
      ]);
      const tr = vg.flatMap((v, c) => ((y) => (y === null ? [] : [{ x: v, y, row: c }]))(x.get("t73", 0, c)));
      const note = j.basis === "yours" ? l("Theory uses your own I_DSS and V_GS(off).", "النظري محسوب من I_DSS وV_GS(off) اللذين قستهما.") : l("Theory uses typical values (I_DSS = 4 mA, V_GS(off) = −3.5 V) until yours are in the table.", "النظري محسوب بقيم نموذجية (I_DSS = 4mA وV_GS(off) = −3.5V) إلى أن تسجل قيمك في الجدول.");
      return [
        { id: "out", circuits: ["idss", "out"], title: l("Output characteristic I_D–V_DS", "خاصية الخرج I_D–V_DS"), form: "xy", x: V("V_DS", "V_DS", "V"), y: V("I_D", "I_D", "mA"), series: fam, family: true, missing: 80 - fam.reduce((n, s) => n + (s.kind === "measured" ? s.pts.length : 0), 0), note },
        {
          id: "transfer",
          circuits: ["transfer", "off"],
          title: l("Transfer characteristic I_D–V_GS", "خاصية الانتقال I_D–V_GS"),
          form: "xy",
          x: V("V_GS", "V_GS", "V"),
          y: V("I_D", "I_D", "mA"),
          series: [
            { id: "m", name: M, kind: "measured", slot: 0, pts: tr },
            { id: "t", name: l("square law", "القانون التربيعي"), kind: "theory", slot: 0, pts: line((v) => drain(j.id, j.vp, v, 99), -4, 0) },
          ],
          missing: vg.length - tr.length,
          note,
        },
      ];
    }
    case "rc": {
      const rows = upTo(7);
      const gainPts = rows.flatMap((r) => ((f, a, b) => (!f || !a || b === null ? [] : [{ x: f, y: b / a, row: r }]))(x.get("trc", r, 0), x.get("trc", r, 1), x.get("trc", r, 2)));
      const ph = rows.flatMap((r) => ((f, p) => (!f || p === null ? [] : [{ x: f, y: -Math.abs(p), row: r }]))(x.get("trc", r, 0), x.get("trc", r, 3)));
      const f: Axis = { ...V("Frequency f", "التردد f", "Hz", "is") };
      const sweep = Array.from({ length: 81 }, (_, k) => 100 * 200 ** (k / 80));
      return [
        { id: "mag", circuits: ["lp"], title: l("Gain against frequency", "الكسب مقابل التردد"), form: "xy", x: f, y: V("|V_out/V_in|", "|V_out/V_in|", ""), series: [{ id: "m", name: M, kind: "measured", slot: 0, pts: gainPts }, { id: "t", name: T, kind: "theory", slot: 0, pts: sweep.map((q) => ({ x: q, y: 1 / Math.hypot(1, q / FC) })) }], levels: [{ y: Math.SQRT1_2, name: l("0.707", "0.707") }], missing: 7 - gainPts.length },
        { id: "phase", circuits: ["lp"], title: l("Phase against frequency", "الطور مقابل التردد"), form: "xy", x: f, y: V("Phase of V_out", "طور V_out", "°"), series: [{ id: "m", name: M, kind: "measured", slot: 0, pts: ph }, { id: "t", name: T, kind: "theory", slot: 0, pts: sweep.map((q) => ({ x: q, y: (-Math.atan(q / FC) * 180) / Math.PI })) }], missing: 7 - ph.length },
      ];
    }
  }
  return [];
}

/** recorded waveforms of a circuit: both channels against time, and for clippers and clampers output against input */
function waveCharts(exp: ExperimentDef, x: Ctx): ChartModel[] {
  const out: ChartModel[] = [];
  circuitsOf(exp).forEach((c, k) =>
    c.idx.forEach((i) => {
      const w = x.work?.waves[String(i)];
      if (!w) return;
      const step = exp.steps[i].title;
      const us = w.dt * Math.max(w.ch[0]?.length ?? 0, w.ch[1]?.length ?? 0) < 2e-3;
      const at = (n: number) => (w.t0 + n * w.dt) * (us ? 1e6 : 1e3);
      const series = w.ch.flatMap((d, ch): Series[] => (d ? [{ id: `ch${ch + 1}`, name: ch ? l("CH2", "CH2") : l("CH1", "CH1"), kind: "measured", slot: ch, join: true, pts: d.map((y, n) => ({ x: at(n), y })) }] : []));
      const s = exp.id === "ex2" ? SHAPES[k] : undefined;
      const vp = w.meas[0] ? (w.meas[0][0] - w.meas[0][1]) / 2 : 5;
      const dc = w.coupling[1] === "DC";
      out.push({
        id: `wave${i}`,
        circuits: [c.id],
        title: l(`Recorded waveform: ${step.en}`, `الموجة المسجلة: ${step.ar}`),
        form: "xy",
        x: V("Time", "الزمن", us ? "µs" : "ms"),
        y: V("Voltage", "الفولتية", "V"),
        series,
        ...(s && dc ? { levels: [{ y: s.max(vp), name: l("V_max, theory", "V_max نظري") }, { y: s.min(vp), name: l("V_min, theory", "V_min نظري") }] } : {}),
        missing: 0,
        ...(w.coupling.includes("AC") ? { note: l("A channel on AC coupling shows the signal without its DC level.", "القناة على AC تُظهر الإشارة بدون مستواها المستمر.") } : {}),
      });
      if (s && dc && w.coupling[0] === "DC" && w.ch[0] && w.ch[1])
        out.push({ id: `xy${i}`, circuits: [c.id], title: l(`Output against input: ${step.en}`, `الخرج مقابل الدخل: ${step.ar}`), form: "xy", x: V("Input (CH1)", "الدخل (CH1)", "V"), y: V("Output (CH2)", "الخرج (CH2)", "V"), series: [{ id: "xy", name: M, kind: "measured", slot: 0, pts: w.ch[0].map((v, n) => ({ x: v, y: w.ch[1]![n] })) }], missing: 0 });
    }),
  );
  return out;
}

/** a chart worth drawing holds at least one measured point */
export const hasData = (c: ChartModel) => c.series.some((s) => s.kind === "measured" && s.pts.length > 0);
export function chartsOf(exp: ExperimentDef, x: Ctx, circuit?: string): ChartModel[] {
  return [...tableCharts(exp, x), ...waveCharts(exp, x)].filter((c) => !circuit || c.circuits.includes(circuit));
}
/** in a plot of many circuits, theory stands only where there is a measurement to set beside it */
export const theoryBeside = (c: ChartModel): ChartModel => {
  if (c.form !== "dots") return c;
  const rows = new Set(c.series.filter((s) => s.kind === "measured").flatMap((s) => s.pts.map((p) => p.x)));
  return { ...c, series: c.series.map((s) => (s.kind === "theory" ? { ...s, pts: s.pts.filter((p) => rows.has(p.x)) } : s)) };
};
/** the chart without theory (before the student has predicted) */
export const measuredOnly = (c: ChartModel): ChartModel => ({ ...c, series: c.series.filter((s) => s.kind === "measured"), levels: undefined, note: c.series.some((s) => s.kind === "theory") && c.id !== "ivr" && c.id !== "ledr" && c.id !== "zener" ? undefined : c.note });

/** runs of measured points from neighbouring rows: only these may be joined */
export function runs(s: Series): Pt[][] {
  const out: Pt[][] = [];
  for (const p of s.pts) {
    const last = out.at(-1);
    if (last && (p.row === undefined || p.row === (last.at(-1)!.row ?? NaN) + 1)) last.push(p);
    else out.push([p]);
  }
  return out;
}

export const csvCell = (s: string | number) => {
  const t = String(s);
  // a spreadsheet would run a text that starts like a formula
  const safe = /^[=+@\t\r]/.test(t) || (/^-/.test(t) && !Number.isFinite(Number(t))) ? `'${t}` : t;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const csv = (rows: (string | number)[][]) => "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
export function chartCsv(c: ChartModel, ar: boolean): string {
  const t = (s: L10n) => plainEq(s[ar ? "ar" : "en"]);
  const axis = (a: Axis) => `${t(a.label)}${a.unit ? ` (${a.unit})` : ""}`;
  return csv([
    [t(c.title)],
    [ar ? "السلسلة" : "series", ar ? "النوع" : "kind", c.cats ? (ar ? "الدائرة" : "circuit") : axis(c.x), axis(c.y)],
    ...c.series.flatMap((s) => s.pts.map((p) => [t(s.name), s.kind === "measured" ? t(M) : t(T), c.cats ? t(c.cats[p.x]) : +p.x.toPrecision(6), +p.y.toPrecision(6)])),
  ]);
}
