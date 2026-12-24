/**
 * The circuits of each lab sheet, drawn as cards. A card shows one figure of the sheet and opens
 * the steps that build and measure it (matched by the start of the step's English title).
 */
import type { El, Fig, Pt, TwoKind } from "./schematicTypes";
import type { ExperimentDef, L10n } from "./experiments";

export const GROUPS = {
  series: { en: "Series clippers", ar: "دوائر القطع المتوالية" },
  parallel: { en: "Parallel clippers", ar: "دوائر القطع المتوازية" },
  clamp: { en: "Clampers", ar: "دوائر المسك" },
  extra: { en: "Extra circuits", ar: "دوائر إضافية" },
} as const;

export interface CircuitDef {
  id: string;
  /** the sheet's figure number, if it has one */
  fig?: string;
  title: L10n;
  /** a sheet with many circuits lists them in groups */
  group?: keyof typeof GROUPS;
  /** one line under the drawing */
  note?: L10n;
  draw: Fig;
  /** steps of this circuit: the start of each step's English title, in order */
  steps: string[];
  /** results tables filled from this circuit */
  tables?: string[];
}

/* ---------- drawing helpers (grid units) ---------- */
const two =
  (t: TwoKind) =>
  (a: Pt, b: Pt, l?: string, v?: string, side?: 1 | -1): El => ({ t, a, b, l, v, side });
const R = two("R");
const C = two("C");
const CP = two("CP");
const L = two("L");
const D = two("D");
const Z = two("Z");
const LED = two("LED");
const BAT = two("BAT");
const RV = two("RV");
const AC = (a: Pt, b: Pt, l?: string, v?: string, side?: 1 | -1): El => ({ t: "AC", a, b, l, v, side });
const SQ = (a: Pt, b: Pt, l?: string, v?: string, side?: 1 | -1): El => ({ t: "SQ", a, b, l, v, side });
const M = (a: Pt, b: Pt, m: string): El => ({ t: "M", a, b, m });
const POT = (a: Pt, b: Pt, w: Pt, l?: string, v?: string, side?: 1 | -1): El => ({ t: "POT", a, b, w, l, v, side });
const W = (...p: Pt[]): El => ({ t: "w", p });
const G = (x: number, y: number): El => ({ t: "gnd", at: [x, y] });
const dot = (x: number, y: number): El => ({ t: "dot", at: [x, y] });
const T = (x: number, y: number, s?: string, dir?: "l" | "r" | "u" | "d"): El => ({ t: "term", at: [x, y], s, dir });
const X = (x: number, y: number, s: string, anchor: "start" | "middle" | "end" = "middle", size?: number): El => ({ t: "txt", at: [x, y], s, anchor, size });
const NPN = (x: number, y: number, l?: string, v?: string, o: { flip?: boolean; vflip?: boolean } = {}): El => ({ t: "NPN", at: [x, y], l, v, ...o });
const PNP = (x: number, y: number, l?: string, v?: string, o: { flip?: boolean; vflip?: boolean } = {}): El => ({ t: "PNP", at: [x, y], l, v, ...o });
const JF = (x: number, y: number, l?: string, v?: string): El => ({ t: "NJF", at: [x, y], l, v });
const fig = (...els: El[]): Fig => ({ els });

/* ---------- shared circuit shapes ---------- */

/** Vi → series part (x = 2 … se) → Vo at x = ox, with a return line and the shunt parts */
function seriesFig(series: El[], shunt: El[] = [], ox = 10, se = 6): Fig {
  return fig(
    T(0, 0, "", "l"),
    T(0, 5, "", "l"),
    X(0, 2.9, "Vi"),
    W([0, 0], [2, 0]),
    ...series,
    W([se, 0], [ox, 0]),
    T(ox, 0),
    T(ox, 5),
    X(ox + 0.6, 2.9, "Vo", "start"),
    W([0, 5], [ox, 5]),
    ...shunt,
    G(1.2, 5),
  );
}

/** a parallel clipper: R in series, then the shunt branch at x = 7 */
function parallelClipper(branch: El[]): Fig {
  return seriesFig([R([2, 0], [6, 0], "R", "10K")], [dot(7, 0), dot(7, 5), ...branch], 11.5);
}

/** a clamper: C1 in series, R5 to ground, then the diode branch at x = 9 */
function clamper(branch: El[]): Fig {
  return fig(
    T(0, 0, "", "l"),
    T(0, 5, "", "l"),
    X(0, 2.9, "Vi"),
    W([0, 0], [1, 0]),
    C([1, 0], [3.4, 0], "C1", "0.1µ"),
    W([3.4, 0], [12.5, 0]),
    R([5, 0], [5, 5], "R5", "1M"),
    dot(5, 0),
    dot(5, 5),
    dot(9, 0),
    dot(9, 5),
    ...branch,
    T(12.5, 0),
    T(12.5, 5),
    X(13.1, 2.9, "Vo", "start"),
    W([0, 5], [12.5, 5]),
    G(1.2, 5),
  );
}

/** diode-curve circuit of Fig. 1.11/1.12: supply → R1 → VR2 divider → meter → device → ground, DC V meter across */
function curveFig(supply: string, device: El, meter: string): Fig {
  return fig(
    T(0, 0, supply, "l"),
    W([0, 0], [1, 0]),
    R([1, 0], [4.5, 0], "R1", "1K"),
    W([4.5, 0], [6.5, 0]),
    POT([6.5, 0], [6.5, 6], [8, 3], "VR2", "10K", -1),
    W([8, 3], [9, 3]),
    M([9, 3], [12, 3], meter),
    W([12, 3], [14, 3]),
    device,
    W([14, 6], [14, 7], [6.5, 7], [6.5, 6]),
    dot(14, 3),
    dot(14, 7),
    W([14, 3], [18, 3]),
    M([18, 3], [18, 7], "V"),
    W([18, 7], [14, 7]),
    G(10, 7),
  );
}

/** rectifier output: load from (x, 0) to (x, 5) */
const loadR = (x: number, l: string, v: string) => [R([x, 0], [x, 5], l, v), dot(x, 0), dot(x, 5)];
/** R8 200 in series with the VR4 rheostat (1M) */
const loadR8VR4 = (x: number) => [R([x, 0], [x, 2.5], "R8", "200"), RV([x, 2.5], [x, 5], "VR4", "1M"), dot(x, 0), dot(x, 5)];

/* ---------- Experiment 1 ---------- */
const EX1: CircuitDef[] = [
  {
    id: "test",
    title: { en: "Diode test with the multimeter", ar: "فحص الدايود بالملتيميتر" },
    note: { en: "Section 3.1 · Table 1.1", ar: "الفقرة 3.1 · الجدول 1.1" },
    draw: fig(
      D([3, 1], [3, 5], "CR1", "CR2 · CR3 · LED", -1),
      W([3, 1], [3, 0], [8, 0], [8, 1.5]),
      M([8, 1.5], [8, 4.5], "→|"),
      W([8, 4.5], [8, 6], [3, 6], [3, 5]),
      X(9.6, 1.3, "V/Ω (+)", "start", 9),
      X(9.6, 5.4, "COM", "start", 9),
    ),
    steps: ["3.1 Diode test mode (forward)", "3.1 Diode test mode (reverse)"],
    tables: ["t11"],
  },
  {
    id: "fwd",
    fig: "1.11",
    title: { en: "Forward bias circuit (Si CR1, Ge CR2)", ar: "دائرة الانحياز الأمامي (سيليكون CR1، جرمانيوم CR2)" },
    note: { en: "Figure 1.11 · Table 1.2", ar: "الشكل 1.11 · الجدول 1.2" },
    draw: curveFig("+12V", D([14, 3], [14, 6], "CR1", undefined, -1), "mA"),
    steps: ["3.2 Forward V-I curve (Si", "3.2 Forward V-I curve (Ge"],
    tables: ["t12", "t12g"],
  },
  {
    id: "rev",
    fig: "1.11",
    title: { en: "Reverse bias circuit (CR1)", ar: "دائرة الانحياز العكسي (CR1)" },
    note: { en: "Figure 1.11 · Table 1.3", ar: "الشكل 1.11 · الجدول 1.3" },
    draw: curveFig("+12V", D([14, 6], [14, 3], "CR1", undefined, -1), "µA"),
    steps: ["3.2 Reverse bias"],
    tables: ["t13"],
  },
  {
    id: "zener",
    fig: "1.12",
    title: { en: "Zener diode CR3 (forward and reverse)", ar: "دايود الزينر CR3 (أمامي وعكسي)" },
    note: { en: "Figure 1.12 · Table 1.4", ar: "الشكل 1.12 · الجدول 1.4" },
    draw: curveFig("3–18V", Z([14, 6], [14, 3], "CR3", "10V", -1), "mA"),
    steps: ["3.3 Zener diode (CR3) forward", "3.3 Zener diode (CR3) reverse"],
    tables: ["t14f", "t14"],
  },
  {
    id: "led",
    fig: "1.13",
    title: { en: "LED circuit (forward and reverse)", ar: "دائرة الثنائي الضوئي LED (أمامي وعكسي)" },
    note: { en: "Figure 1.13 · Tables 1.5 and 1.6", ar: "الشكل 1.13 · الجدولان 1.5 و 1.6" },
    draw: fig(
      T(0, 0, "+12V", "l"),
      W([0, 0], [1, 0]),
      R([1, 0], [4.5, 0], "R2", "470"),
      W([4.5, 0], [5.5, 0]),
      RV([5.5, 0], [9.5, 0], "VR3", "100K"),
      W([9.5, 0], [12, 0]),
      LED([12, 0], [12, 3.5], "CR4", undefined, -1),
      M([12, 3.5], [12, 6.5], "mA"),
      W([12, 6.5], [12, 7]),
      G(12, 7),
      dot(12, 0),
      dot(12, 3.5),
      W([12, 0], [16.5, 0]),
      M([16.5, 0], [16.5, 3.5], "V"),
      W([16.5, 3.5], [12, 3.5]),
    ),
    steps: ["3.4 LED characteristic", "3.4 LED reverse"],
    tables: ["t15", "t16"],
  },
];

/* ---------- Experiment 2 ---------- */
const bat = (a: Pt, b: Pt, l = "V", v = "3V") => BAT(a, b, l, v);
const EX2: CircuitDef[] = [
  {
    id: "s-a",
    group: "series",
    fig: "2.15 (a)",
    title: { en: "Series clipper (a)", ar: "القاطع المتوالي (a)" },
    note: { en: "Figure 2.15 (a) · 10 Vp-p, 1 kHz", ar: "الشكل 2.15 (a) · ‏10Vp-p و 1kHz" },
    draw: seriesFig([D([2, 0], [6, 0], "CR9", "1N4148")], [R([7, 0], [7, 5], "R3", "10K"), dot(7, 0), dot(7, 5)], 10),
    steps: ["Adjust the function generator", "2.6.1 Series clipper (a)"],
    tables: ["t2"],
  },
  {
    id: "s-b",
    group: "series",
    fig: "2.15 (b)",
    title: { en: "Series clipper (b)", ar: "القاطع المتوالي (b)" },
    note: { en: "Figure 2.15 (b)", ar: "الشكل 2.15 (b)" },
    draw: seriesFig([D([6, 0], [2, 0], "CR9", "1N4148")], [R([7, 0], [7, 5], "R3", "10K"), dot(7, 0), dot(7, 5)], 10),
    steps: ["2.6.1 Series clipper (b)"],
    tables: ["t2"],
  },
  {
    id: "p1",
    group: "parallel",
    title: { en: "Parallel clipper 1: diode down", ar: "القاطع المتوازي 1: الدايود للأسفل" },
    note: { en: "Parallel clipping table, circuit 1", ar: "جدول القاطع المتوازي، الدائرة 1" },
    draw: parallelClipper([D([7, 0], [7, 5], "CR12")]),
    steps: ["2.6.2 Parallel clipper — diode down, no bias"],
    tables: ["t2"],
  },
  {
    id: "p2",
    group: "parallel",
    title: { en: "Parallel clipper 2: diode up", ar: "القاطع المتوازي 2: الدايود للأعلى" },
    note: { en: "Parallel clipping table, circuit 2", ar: "جدول القاطع المتوازي، الدائرة 2" },
    draw: parallelClipper([D([7, 5], [7, 0], "CR12")]),
    steps: ["2.6.2 Parallel clipper — diode up, no bias"],
    tables: ["t2"],
  },
  {
    id: "p3",
    group: "parallel",
    title: { en: "Parallel clipper 3: diode down, +V", ar: "القاطع المتوازي 3: الدايود للأسفل و +V" },
    note: { en: "Parallel clipping table, circuit 3 · V = 3 V", ar: "جدول القاطع المتوازي، الدائرة 3 · ‏V = 3V" },
    draw: parallelClipper([D([7, 0], [7, 2.7], "CR12"), bat([7, 2.7], [7, 5])]),
    steps: ["2.6.2 Parallel clipper with 3 V bias"],
    tables: ["t2"],
  },
  {
    id: "p4",
    group: "parallel",
    title: { en: "Parallel clipper 4: diode up, −V", ar: "القاطع المتوازي 4: الدايود للأعلى و −V" },
    note: { en: "Parallel clipping table, circuit 4 (Multisim)", ar: "جدول القاطع المتوازي، الدائرة 4 (Multisim)" },
    draw: parallelClipper([D([7, 2.7], [7, 0], "CR12"), bat([7, 5], [7, 2.7])]),
    steps: ["2.6.2 Parallel clipper — diode up, V = −3 V"],
    tables: ["t2"],
  },
  {
    id: "p5",
    group: "parallel",
    title: { en: "Parallel clipper 5: diode down, −V", ar: "القاطع المتوازي 5: الدايود للأسفل و −V" },
    note: { en: "Parallel clipping table, circuit 5 (Multisim)", ar: "جدول القاطع المتوازي، الدائرة 5 (Multisim)" },
    draw: parallelClipper([D([7, 0], [7, 2.7], "CR12"), bat([7, 5], [7, 2.7])]),
    steps: ["2.6.2 Parallel clipper — diode down, V = −3 V"],
    tables: ["t2"],
  },
  {
    id: "p6",
    group: "parallel",
    title: { en: "Parallel clipper 6: diode up, +V", ar: "القاطع المتوازي 6: الدايود للأعلى و +V" },
    note: { en: "Parallel clipping table, circuit 6 (Multisim)", ar: "جدول القاطع المتوازي، الدائرة 6 (Multisim)" },
    draw: parallelClipper([D([7, 2.7], [7, 0], "CR12"), bat([7, 2.7], [7, 5])]),
    steps: ["2.6.2 Parallel clipper — diode up, V = +3 V"],
    tables: ["t2"],
  },
  {
    id: "zc",
    group: "parallel",
    title: { en: "Zener clipper (block c)", ar: "القاطع بالزينر (block c)" },
    note: { en: "On the board, beside the parallel clipper", ar: "على اللوحة بجانب القاطع المتوازي" },
    draw: seriesFig([R([2, 0], [6, 0], "R4", "10K")], [Z([7, 2.5], [7, 0], "CR10", "5.1V"), Z([7, 2.5], [7, 5], "CR11", "5.1V"), dot(7, 0), dot(7, 5)], 11.5),
    steps: ["Zener clipper"],
    tables: ["t2"],
  },
  {
    id: "c-a",
    group: "clamp",
    fig: "2.19 (a)",
    title: { en: "Clamper (a)", ar: "دائرة المسك (a)" },
    note: { en: "Figure 2.19 (a) · square wave Vp = 5 V", ar: "الشكل 2.19 (a) · موجة مربعة Vp = 5V" },
    draw: clamper([D([9, 5], [9, 0], "CR14")]),
    steps: ["2.6.3 Clamper (a)"],
    tables: ["t2"],
  },
  {
    id: "c-b",
    group: "clamp",
    fig: "2.19 (b)",
    title: { en: "Clamper (b)", ar: "دائرة المسك (b)" },
    note: { en: "Figure 2.19 (b)", ar: "الشكل 2.19 (b)" },
    draw: clamper([D([9, 0], [9, 5], "CR13")]),
    steps: ["2.6.3 Clamper (b)"],
    tables: ["t2"],
  },
  {
    id: "bc1",
    group: "clamp",
    title: { en: "Biased clamper: CR13, E = +3 V", ar: "ماسك منحاز: CR13، ‏E = +3V" },
    note: { en: "Repeated circuits (a) and (b)", ar: "الدوائر المكررة (a) و (b)" },
    draw: clamper([D([9, 0], [9, 2.7], "CR13"), bat([9, 2.7], [9, 5], "E", "3V")]),
    steps: ["Biased clamper (V+ = 3 V)"],
    tables: ["t2"],
  },
  {
    id: "bc2",
    group: "clamp",
    title: { en: "Biased clamper: CR13, E = −3 V", ar: "ماسك منحاز: CR13، ‏E = −3V" },
    note: { en: "Repeated circuits (a) and (b)", ar: "الدوائر المكررة (a) و (b)" },
    draw: clamper([D([9, 0], [9, 2.7], "CR13"), bat([9, 5], [9, 2.7], "E", "3V")]),
    steps: ["Biased clamper, CR13 to V−"],
    tables: ["t2"],
  },
  {
    id: "bc3",
    group: "clamp",
    title: { en: "Biased clamper: CR14, E = +3 V", ar: "ماسك منحاز: CR14، ‏E = +3V" },
    note: { en: "Repeated circuits (c) and (d)", ar: "الدوائر المكررة (c) و (d)" },
    draw: clamper([D([9, 2.7], [9, 0], "CR14"), bat([9, 2.7], [9, 5], "E", "3V")]),
    steps: ["Biased clamper, CR14 to V+"],
    tables: ["t2"],
  },
  {
    id: "bc4",
    group: "clamp",
    title: { en: "Biased clamper: CR14, E = −3 V", ar: "ماسك منحاز: CR14، ‏E = −3V" },
    note: { en: "Repeated circuits (c) and (d)", ar: "الدوائر المكررة (c) و (d)" },
    draw: clamper([D([9, 2.7], [9, 0], "CR14"), bat([9, 5], [9, 2.7], "E", "3V")]),
    steps: ["Biased clamper, CR14 to V−"],
    tables: ["t2"],
  },
  {
    id: "ms-a",
    group: "extra",
    fig: "(a)",
    title: { en: "Extra circuit (a): clipper with a 47 µF filter", ar: "الدائرة الإضافية (a): قاطع مع متسعة 47µF" },
    note: { en: "Multisim page · sine 10 Vp-p, 1 kHz · free breadboard", ar: "صفحة Multisim · جيبية 10Vp-p و 1kHz · لوحة التجميع الحرة" },
    draw: seriesFig(
      [R([2, 0], [5, 0], "", "1K"), D([5, 0], [8, 0])],
      [CP([9.5, 0], [9.5, 5], "", "47µ", -1), R([12, 0], [12, 5], "", "10K"), dot(9.5, 0), dot(9.5, 5), dot(12, 0), dot(12, 5)],
      15.5,
      8,
    ),
    steps: ["Extra circuit (a)"],
    tables: ["t2"],
  },
  {
    id: "ms-b",
    group: "extra",
    fig: "(b)",
    title: { en: "Extra circuit (b): shunt diode with a 47 µF filter", ar: "الدائرة الإضافية (b): دايود على التوازي مع متسعة 47µF" },
    note: { en: "Multisim page · sine 10 Vp-p, 1 kHz · free breadboard", ar: "صفحة Multisim · جيبية 10Vp-p و 1kHz · لوحة التجميع الحرة" },
    draw: seriesFig(
      [R([2, 0], [5, 0], "", "1K")],
      [D([6, 0], [6, 5]), CP([9.5, 5], [9.5, 0], "", "47µ", -1), R([12.5, 0], [12.5, 5], "", "10K"), dot(6, 0), dot(6, 5), dot(9.5, 0), dot(9.5, 5), dot(12.5, 0), dot(12.5, 5)],
      15.5,
      5,
    ),
    steps: ["Extra circuit (b)"],
    tables: ["t2"],
  },
  {
    id: "ms-c",
    group: "extra",
    fig: "(c)",
    title: { en: "Extra circuit (c): C–R with a series diode", ar: "الدائرة الإضافية (c): ‏C–R مع دايود متوالٍ" },
    note: { en: "Multisim page · square 10 Vp-p, 1 kHz · free breadboard", ar: "صفحة Multisim · مربعة 10Vp-p و 1kHz · لوحة التجميع الحرة" },
    draw: fig(
      T(0, 0, "", "l"),
      T(0, 5, "", "l"),
      X(0, 2.9, "Vi"),
      C([0, 0], [3, 0], "", "0.1µ"),
      W([3, 0], [5, 0]),
      R([4, 0], [4, 5], "", "10K"),
      dot(4, 0),
      dot(4, 5),
      D([5, 0], [8, 0]),
      T(9, 0),
      W([8, 0], [9, 0]),
      W([0, 5], [9, 5]),
      T(9, 5),
      X(9, 2.9, "Vo"),
      G(1.2, 5),
    ),
    steps: ["Extra circuit (c)"],
    tables: ["t2"],
  },
  {
    id: "ms-d",
    group: "extra",
    fig: "(d)",
    title: { en: "Extra circuit (d): C–R with the diode reversed", ar: "الدائرة الإضافية (d): ‏C–R مع دايود معكوس" },
    note: { en: "Multisim page · square 10 Vp-p, 1 kHz · free breadboard", ar: "صفحة Multisim · مربعة 10Vp-p و 1kHz · لوحة التجميع الحرة" },
    draw: fig(
      T(0, 0, "", "l"),
      T(0, 5, "", "l"),
      X(0, 2.9, "Vi"),
      C([0, 0], [3, 0], "", "0.1µ"),
      W([3, 0], [5, 0]),
      R([4, 0], [4, 5], "", "10K"),
      dot(4, 0),
      dot(4, 5),
      D([8, 0], [5, 0]),
      T(9, 0),
      W([8, 0], [9, 0]),
      W([0, 5], [9, 5]),
      T(9, 5),
      X(9, 2.9, "Vo"),
      G(1.2, 5),
    ),
    steps: ["Extra circuit (d)"],
    tables: ["t2"],
  },
];

/* ---------- Experiment 3 ---------- */
/** the output: from (x0, 0)/(x0, 5) to the Vo terminals at x = ox */
const outPair = (x0: number, ox: number): El[] => [W([x0, 5], [ox, 5]), T(ox, 0, "Vo"), T(ox, 5)];
function halfWave(load: El[], cap: El[] = [], ox = 13): Fig {
  return fig(
    AC([0, 1], [0, 4], "VAC", "9V", -1),
    W([0, 1], [0, 0], [2, 0]),
    D([2, 0], [5, 0], "CR5"),
    W([5, 0], [ox, 0]),
    ...cap,
    ...load,
    W([0, 4], [0, 5]),
    ...outPair(0, ox),
    G(0, 5),
  );
}
function fullWave(load: El[], cap: El[] = [], ox = 13): Fig {
  return fig(
    AC([0, 0.6], [0, 2.8], "VAC1", "9V", -1),
    AC([0, 3.2], [0, 5.4], "VAC2", "9V", -1),
    W([0, 2.8], [0, 3.2]),
    W([0, 3], [2.6, 3]),
    dot(0, 3),
    G(2.6, 3),
    W([0, 0.6], [0, 0], [2, 0]),
    D([2, 0], [5, 0], "CR5"),
    W([0, 5.4], [0, 6], [2, 6]),
    D([2, 6], [5, 6], "CR5", undefined, -1),
    W([5, 6], [6, 6], [6, 0]),
    W([5, 0], [ox, 0]),
    dot(6, 0),
    ...cap,
    ...load,
    W([7.5, 5], [ox, 5]),
    T(ox, 0, "Vo"),
    T(ox, 5),
    G(7.5, 5),
  );
}
function bridge(load: El[], cap: El[] = [], ox = 15): Fig {
  // the diamond: top (6, 0) is +, bottom (6, 6) is −, the AC goes to the left (3, 3) and right (9, 3) corners
  return fig(
    AC([0, 1.8], [0, 4.2], "VAC", "18V", -1),
    W([0, 1.8], [0, 1], [1.8, 1], [1.8, 3], [3, 3]),
    W([0, 4.2], [0, 7.6], [10.2, 7.6], [10.2, 3], [9, 3]),
    D([3, 3], [6, 0]),
    D([9, 3], [6, 0]),
    D([6, 6], [3, 3]),
    D([6, 6], [9, 3]),
    X(3.9, 1.1, "D1", "end", 9),
    X(8.1, 1.1, "D2", "start", 9),
    X(3.9, 5.6, "D3", "end", 9),
    X(8.1, 5.6, "D4", "start", 9),
    dot(3, 3),
    dot(9, 3),
    W([6, 0], [ox, 0]),
    W([6, 6], [ox, 6]),
    ...cap,
    ...load,
    T(ox, 0, "Vo"),
    T(ox, 6),
    G(13, 6),
  );
}
const EX3: CircuitDef[] = [
  {
    id: "hw",
    fig: "3.5",
    title: { en: "Half-wave rectifier", ar: "مقوم نصف موجة" },
    note: { en: "Figure 3.5 · R7 = 1K", ar: "الشكل 3.5 · ‏R7 = 1K" },
    draw: halfWave(loadR(10, "R7", "1K")),
    steps: ["Half-wave rectifier, no capacitor"],
    tables: ["t31"],
  },
  {
    id: "hwc",
    fig: "3.6",
    title: { en: "Half-wave rectifier with filter capacitor", ar: "مقوم نصف موجة مع متسعة ترشيح" },
    note: { en: "Figure 3.6 · C6 = 220 µF, VR4 min/max", ar: "الشكل 3.6 · ‏C6 = 220µF و VR4 أدنى/أعلى" },
    draw: halfWave(loadR8VR4(11), [CP([8, 0], [8, 5], "C6", "220µ", -1), dot(8, 0), dot(8, 5)], 14.5),
    steps: ["Half-wave with 220"],
    tables: ["t31"],
  },
  {
    id: "fw",
    fig: "3.7",
    title: { en: "Full-wave rectifier (centre tap)", ar: "مقوم موجة كاملة (نقطة وسطية)" },
    note: { en: "Figure 3.7 · two 9 V windings", ar: "الشكل 3.7 · ملفان 9V" },
    draw: fullWave(loadR(10, "R7", "1K")),
    steps: ["Full-wave, centre tapped"],
    tables: ["t31"],
  },
  {
    id: "fwc",
    fig: "3.8",
    title: { en: "Full-wave rectifier with filter capacitor", ar: "مقوم موجة كاملة مع متسعة ترشيح" },
    note: { en: "Figure 3.8 · C6 = 220 µF", ar: "الشكل 3.8 · ‏C6 = 220µF" },
    draw: fullWave(loadR8VR4(12), [CP([9.5, 0], [9.5, 5], "C6", "220µ", -1), dot(9.5, 0), dot(9.5, 5)], 15),
    steps: ["Full-wave with 220"],
    tables: ["t31"],
  },
  {
    id: "br",
    fig: "3.9",
    title: { en: "Bridge rectifier", ar: "المقوم القنطري" },
    note: { en: "Figure 3.9 · AC 18 V", ar: "الشكل 3.9 · ‏AC 18V" },
    draw: bridge([R([12, 0], [12, 6], "R7", "1K"), dot(12, 0), dot(12, 6)]),
    steps: ["Bridge rectifier (Fig. 3.9)"],
    tables: ["t31"],
  },
  {
    id: "brc",
    fig: "3.10",
    title: { en: "Bridge rectifier with filter capacitor", ar: "المقوم القنطري مع متسعة ترشيح" },
    note: { en: "Figure 3.10 · C7 = 100 µF", ar: "الشكل 3.10 · ‏C7 = 100µF" },
    draw: bridge(
      [R([17, 0], [17, 3], "R8", "200"), RV([17, 3], [17, 6], "VR4", "1M"), dot(17, 0), dot(17, 6)],
      [CP([13, 0], [13, 6], "C7", "100µ"), dot(13, 0), dot(13, 6)],
      19.5,
    ),
    steps: ["Bridge with 100"],
    tables: ["t31"],
  },
];

/* ---------- Experiment 4 ---------- */
const EX4: CircuitDef[] = [
  {
    id: "test",
    title: { en: "Testing a transistor with the multimeter", ar: "فحص الترانزستور بالملتيميتر" },
    note: { en: "Readings 1–3 · free breadboard", ar: "القراءات 1–3 · لوحة التجميع الحرة" },
    draw: fig(
      NPN(3, 3, "NPN", "C1815"),
      T(1.5, 3, "B", "l"),
      T(4, 1, "C", "u"),
      T(4, 5, "E", "d"),
      W([4, 1], [4, 0.6]),
      W([4, 5], [4, 5.4]),
      W([1.5, 3], [1.5, 7], [7, 7]),
      M([7, 7], [10, 7], "→|"),
      W([10, 7], [11, 7], [11, 5.4], [4, 5.4]),
      X(5.5, 6.6, "V/Ω", "middle", 8.5),
      X(11.4, 6.2, "COM", "start", 8.5),
    ),
    steps: ["Testing a transistor"],
    tables: ["t40"],
  },
  {
    id: "npn",
    fig: "4.3",
    title: { en: "NPN transistor Q2", ar: "الترانزستور NPN ‏Q2" },
    note: { en: "Figure 4.3 · Table 1", ar: "الشكل 4.3 · الجدول 1" },
    draw: fig(
      T(14, -4, "+12V"),
      W([1, -4], [14, -4]),
      POT([1, -4], [1, 8], [2.6, 3], "VR2", "10K", -1),
      W([2.6, 3], [3, 3]),
      R([3, 3], [6, 3], "R1", "47K"),
      M([6, 3], [8.5, 3], "µA"),
      NPN(10, 3, "Q2", "C1815"),
      R([11, -4], [11, -1.5], "R3", "1K"),
      M([11, -1.5], [11, 1], "mA"),
      M([11, 5], [11, 7.5], "mA"),
      W([11, 7.5], [11, 8]),
      W([1, 8], [11, 8]),
      G(6, 8),
      dot(11, -4),
    ),
    steps: ["Measure IB, IC, IE (NPN"],
    tables: ["t41"],
  },
  {
    id: "pnp",
    fig: "4.4",
    title: { en: "PNP transistor Q1", ar: "الترانزستور PNP ‏Q1" },
    note: { en: "Figure 4.4 · Table 2", ar: "الشكل 4.4 · الجدول 2" },
    draw: fig(
      T(14, -4, "+12V"),
      W([1, -4], [14, -4]),
      POT([1, -4], [1, 10], [2.6, 3], "VR2", "10K", -1),
      W([2.6, 3], [3, 3]),
      M([3, 3], [5.5, 3], "µA"),
      R([5.5, 3], [8.5, 3], "R1", "47K"),
      PNP(10, 3, "Q1", "2N2904", { vflip: true }),
      M([11, -4], [11, 1], "mA"),
      M([11, 5], [11, 7.5], "mA"),
      R([11, 7.5], [11, 10], "R2", "1K"),
      W([1, 10], [11, 10]),
      G(6, 10),
      dot(11, -4),
    ),
    steps: ["Measure IB, IC, IE (PNP"],
    tables: ["t42pnp"],
  },
  {
    id: "out",
    fig: "4.5",
    title: { en: "Output characteristic IC–VCE", ar: "منحني الخرج IC–VCE" },
    note: { en: "Figure 4.5 · VR1 1K, VR2 10K, R1 47K, R4 100", ar: "الشكل 4.5 · ‏VR1 1K و VR2 10K و R1 47K و R4 100" },
    draw: fig(
      T(17, -5, "+12V"),
      W([1, -5], [17, -5]),
      POT([1, -5], [1, 9], [2.6, 6], "VR2", "10K", -1),
      W([2.6, 6], [3, 6]),
      R([3, 6], [5.6, 6], "R1", "47K"),
      W([5.6, 6], [6, 6]),
      M([6, 6], [9, 6], "µA"),
      W([9, 6], [9.5, 6]),
      NPN(11, 6, "Q2", "C1815"),
      R([12, -5], [12, -2.5], "R4", "100"),
      RV([12, -2.5], [12, 0.3], "VR1", "1K"),
      M([12, 0.6], [12, 3.4], "mA"),
      W([12, 0.3], [12, 0.6]),
      W([12, 3.4], [12, 4]),
      dot(12, 3.7),
      W([12, 3.7], [16.5, 3.7]),
      M([16.5, 3.7], [16.5, 9], "V"),
      W([12, 8], [12, 9]),
      W([1, 9], [16.5, 9]),
      dot(12, 9),
      dot(12, -5),
      G(7, 9),
    ),
    steps: ["Output characteristic IC–VCE"],
    tables: ["t42"],
  },
];

/* ---------- Experiment 5 ---------- */
/** common-emitter input: Vi → C1 (22µ) → base node at (5, 6.5) */
const ceInput = (): El[] => [T(-2.6, 6.5, "Vi", "l"), W([-2.6, 6.5], [-1.2, 6.5]), CP([1.6, 6.5], [-1.2, 6.5], "C1", "22µ"), W([1.6, 6.5], [5, 6.5]), dot(5, 6.5)];
const ceCore = (rc: El, emitter: El[]): El[] => [
  W([5, 0], [13, 0]),
  T(13, 0, "12V"),
  M([5.5, 6.5], [8, 6.5], "A"),
  W([5, 6.5], [5.5, 6.5]),
  NPN(9.5, 6.5, "Q1"),
  rc,
  M([10.5, 2.3], [10.5, 4.5], "A"),
  dot(10.5, 4.5),
  W([10.5, 4.5], [13, 4.5]),
  T(13, 4.5, "Vo (Vc)"),
  dot(10.5, 0),
  ...emitter,
];
const EX5: CircuitDef[] = [
  {
    id: "fixed",
    fig: "5.3",
    title: { en: "A — Fixed bias", ar: "أ — الانحياز الثابت" },
    note: { en: "Figure 5.3 · Tables 1 and 2", ar: "الشكل 5.3 · الجدولان 1 و 2" },
    draw: fig(
      ...ceInput(),
      RV([5, 0], [5, 3], "VR4", "1M", -1),
      R([5, 3], [5, 6.5], "R1", "47K", -1),
      ...ceCore(R([10.5, 0], [10.5, 2.3], "R5", "3.3K"), [W([10.5, 8.5], [10.5, 9.5]), G(10.5, 9.5)]),
    ),
    steps: ["A — Fixed bias (Fig. 5.3), DC", "A — Fixed bias, AC gain"],
    tables: ["t51", "t52"],
  },
  {
    id: "emitter",
    fig: "5.4",
    title: { en: "B — Emitter self-bias", ar: "ب — انحياز الباعث الذاتي" },
    note: { en: "Figure 5.4 · VR1 min and max · Tables 3 and 4", ar: "الشكل 5.4 · ‏VR1 أدنى وأعلى · الجدولان 3 و 4" },
    draw: fig(
      ...ceInput(),
      RV([5, 0], [5, 3], "VR4", "1M", -1),
      R([5, 3], [5, 6.5], "R1", "47K", -1),
      ...ceCore(R([10.5, 0], [10.5, 2.3], "R6", "2.2K"), [RV([10.5, 8.5], [10.5, 11], "VR1", "1K"), G(10.5, 11)]),
    ),
    steps: ["B — Emitter self-bias (Fig. 5.4)", "B — Emitter self-bias, VR1 maximum"],
    tables: ["t51", "t52"],
  },
  {
    id: "divider",
    fig: "5.5",
    title: { en: "C — Voltage-divider bias", ar: "ج — انحياز مقسم الجهد" },
    note: { en: "Figure 5.5 · with and without C2 · Tables 5, 6 and 7", ar: "الشكل 5.5 · مع C2 وبدونها · الجداول 5 و 6 و 7" },
    draw: fig(
      ...ceInput(),
      R([5, 0], [5, 6.5], "R1", "47K", -1),
      RV([5, 6.5], [5, 9], "VR2", "10K", -1),
      R([5, 9], [5, 11.5], "R2", "1K", -1),
      G(5, 11.5),
      ...ceCore(R([10.5, 0], [10.5, 2.3], "R4", "4.7K"), [
        W([10.5, 8.5], [10.5, 9]),
        R([10.5, 9], [10.5, 11.5], "R7", "1K", -1),
        W([10.5, 9], [12.5, 9]),
        CP([12.5, 9], [12.5, 11.5], "C2", "22µ"),
        W([10.5, 11.5], [12.5, 11.5]),
        dot(10.5, 9),
        dot(10.5, 11.5),
        G(10.5, 11.5),
      ]),
    ),
    steps: ["C — Voltage-divider bias (Fig. 5.5)", "C — Divider bias without C2"],
    tables: ["t51", "t52"],
  },
];

/* ---------- Experiment 6 ---------- */
const EX6: CircuitDef[] = [
  {
    id: "cb",
    fig: "6.1",
    title: { en: "Common-base amplifier", ar: "مكبر القاعدة المشتركة" },
    note: { en: "Figure 6.1 · block b · Table 1", ar: "الشكل 6.1 · ‏block b · الجدول 1" },
    draw: fig(
      W([2, -2], [15, -2]),
      T(15, -2, "+12V"),
      R([2, -2], [2, 3], "R11", "22K", -1),
      POT([2, 3], [2, 9], [3.6, 6], "VR2", "", -1),
      G(2, 9),
      dot(2, -2),
      W([3.6, 6], [8.5, 6]),
      dot(6, 6),
      CP([6, 6], [6, 8.5], "C4", "100µ", -1),
      G(6, 8.5),
      NPN(10, 6, "Q2", "2N3904"),
      R([11, -2], [11, 0.8], "R12", "3.3K"),
      dot(11, -2),
      M([11, 0.8], [11, 3.2], "mA"),
      W([11, 3.2], [11, 4]),
      dot(11, 3.6),
      W([11, 3.6], [14, 3.6]),
      T(14, 3.6, "OUT"),
      W([11, 8], [11, 8.5]),
      M([11, 8.5], [11, 11], "mA"),
      W([11, 11], [11, 12.5]),
      R([11, 12.5], [8, 12.5], "R10", "100"),
      W([8, 12.5], [5.5, 12.5]),
      dot(5.5, 12.5),
      R([5.5, 12.5], [5.5, 15], "R8", "2.2K", -1),
      G(5.5, 15),
      W([5.5, 12.5], [3.2, 12.5]),
      CP([3.2, 12.5], [0.4, 12.5], "C3", "10µ"),
      W([0.4, 12.5], [-0.6, 12.5]),
      T(-0.6, 12.5, "Vin", "l"),
    ),
    steps: ["1. Common base"],
    tables: ["t61"],
  },
  {
    id: "sw",
    fig: "6.2",
    title: { en: "Transistor as a switch", ar: "الترانزستور كمفتاح" },
    note: { en: "Figure 6.2 · block c · Table 2", ar: "الشكل 6.2 · ‏block c · الجدول 2" },
    draw: fig(
      T(0, 5, "IN", "u"),
      W([-2, 5], [0, 5]),
      BAT([-2, 5], [-2, 8], "", "5V", -1),
      G(-2, 8),
      R([0, 5], [3.4, 5], "R15", "22K"),
      M([3.4, 5], [6.2, 5], "A"),
      W([6.2, 5], [7, 5]),
      NPN(8.5, 5, "Q3", "C1815"),
      W([9.5, 7], [9.5, 8]),
      G(9.5, 8),
      R([9.5, -1], [9.5, 1.2], "R17", "2.2K"),
      M([9.5, 1.2], [9.5, 3], "A"),
      dot(9.5, 3),
      W([9.5, 3], [12, 3]),
      T(12, 3, "OUT"),
      T(9.5, -1, "Vcc (12V)", "u"),
    ),
    steps: ["2. Transistor as a switch"],
    tables: ["t62"],
  },
  {
    id: "cas",
    fig: "6.3",
    title: { en: "Two-stage (cascade) amplifier", ar: "المكبر المتتالي (مرحلتان)" },
    note: { en: "As wired on KL-23003 (blocks a and c) · Table 3", ar: "كما يُوصل على KL-23003 ‏(block a و c) · الجدول 3" },
    draw: fig(
      W([4, 0], [26, 0]),
      T(26, 0, "+12V"),
      T(-2.6, 7, "Vi", "l"),
      W([-2.6, 7], [-1.2, 7]),
      CP([1.6, 7], [-1.2, 7], "C1", "22µ"),
      W([1.6, 7], [4, 7]),
      dot(4, 7),
      R([4, 0], [4, 3], "R1", "47K", -1),
      RV([4, 3], [4, 7], "VR4", "1M", -1),
      NPN(5.5, 7, "Q1"),
      R([6.5, 0], [6.5, 4], "R5", "3.3K"),
      dot(6.5, 0),
      W([6.5, 4], [6.5, 5]),
      dot(6.5, 4),
      W([6.5, 9], [6.5, 9.5]),
      R([6.5, 9.5], [6.5, 12], "R7", "1K", -1),
      W([6.5, 9.5], [8.3, 9.5]),
      CP([8.3, 9.5], [8.3, 12], "C2", "22µ"),
      W([6.5, 12], [8.3, 12]),
      dot(6.5, 9.5),
      dot(6.5, 12),
      G(6.5, 12),
      W([6.5, 4], [9.6, 4]),
      CP([12.4, 4], [9.6, 4], "C5", "10µ"),
      W([12.4, 4], [15, 4]),
      dot(15, 4),
      R([15, 1.5], [15, 4], "R13", "10K"),
      W([15, 1.5], [17.4, 1.5]),
      POT([19, 0], [19, 3], [17.4, 1.5], "VR3", ""),
      dot(19, 0),
      G(19, 3),
      R([15, 4], [15, 7], "R14", "1K"),
      W([15, 7], [21, 7]),
      NPN(22.5, 7, "Q3"),
      R([23.5, 0], [23.5, 4], "R17", "2.2K"),
      dot(23.5, 0),
      W([23.5, 4], [23.5, 5]),
      dot(23.5, 4),
      W([23.5, 4], [26, 4]),
      T(26, 4, "Vout"),
      R([23.5, 9], [23.5, 11.5], "R16", "1K"),
      G(23.5, 11.5),
    ),
    steps: ["3. Cascade (two stages)", "3. Cascade with the bypass capacitor removed"],
    tables: ["t63"],
  },
];

/* ---------- Experiment 7 ---------- */
/** drain side: drain → R6 → mA → supply (+ on top) → common line at y = 7 */
const drainSide = (supply: string): El[] => [
  JF(6, 4, "Q3", "2SK30"),
  W([7, 2], [7, 0]),
  R([7, 0], [10, 0], "R6", "1K"),
  M([10, 0], [13, 0], "mA"),
  W([13, 0], [14, 0]),
  BAT([14, 0], [14, 7], "", supply),
  W([7, 6], [7, 7]),
  dot(7, 7),
];
/** gate side of Fig. 2: 12 V battery (+ to the common line) across VR4, wiper to the gate */
const gateSupply = (): El[] => [
  BAT([-3, 7], [-3, 3], "", "12V", -1),
  W([-3, 3], [-3, 1], [0.5, 1]),
  POT([0.5, 1], [0.5, 7], [2.3, 4], "VR4", "1M", -1),
  W([2.3, 4], [4.5, 4]),
  W([-3, 7], [14, 7]),
  dot(0.5, 7),
  G(4, 7),
];
const EX7: CircuitDef[] = [
  {
    id: "idss",
    fig: "1",
    title: { en: "A — Measuring IDSS (VGS = 0)", ar: "A — قياس IDSS ‏(VGS = 0)" },
    note: { en: "Figure 1 · Table 1", ar: "الشكل 1 · الجدول 1" },
    draw: fig(...drainSide("3–18V"), W([4.5, 4], [3.5, 4], [3.5, 7], [14, 7]), G(10, 7)),
    steps: ["A. Measurement of IDSS", "A. Table 1"],
    tables: ["t71", "t72"],
  },
  {
    id: "out",
    title: { en: "B — Output characteristic ID–VDS", ar: "B — منحني الخرج ID–VDS" },
    note: { en: "VGS from VR4 · Tables 2–8", ar: "VGS من VR4 · الجداول 2–8" },
    draw: fig(...drainSide("3–18V"), ...gateSupply()),
    steps: ["B. Output characteristic"],
    tables: ["t71"],
  },
  {
    id: "off",
    fig: "2",
    title: { en: "C — Measuring VGS(off)", ar: "C — قياس VGS(off)" },
    note: { en: "Figure 2 · ID = 0 → VP", ar: "الشكل 2 · ‏ID = 0 ← VP" },
    draw: fig(...drainSide("12V"), ...gateSupply()),
    steps: ["C. Measurement of VGS(off)"],
    tables: ["t72"],
  },
  {
    id: "transfer",
    title: { en: "D — Transfer characteristic ID–VGS", ar: "D — منحني الانتقال ID–VGS" },
    note: { en: "Same circuit as C · Table 9", ar: "نفس دائرة C · الجدول 9" },
    draw: fig(...drainSide("12V"), ...gateSupply()),
    steps: ["D. Transfer characteristic"],
    tables: ["t73"],
  },
];

/* ---------- RC / RL ---------- */
const rcFig = (series: El, shunt: El, src: "AC" | "SQ"): Fig =>
  fig(
    (src === "AC" ? AC : SQ)([0, 1], [0, 4], "IN", undefined, -1),
    W([0, 1], [0, 0], [1, 0]),
    series,
    W([5, 0], [8, 0]),
    dot(6.5, 0),
    shunt,
    W([0, 4], [0, 5], [8, 5]),
    dot(6.5, 5),
    G(0, 5),
    T(8, 0, "TP2"),
    T(8, 5),
  );
const RC: CircuitDef[] = [
  {
    id: "int",
    title: { en: "RC integrator", ar: "المكامل RC" },
    note: { en: "R11 100K → C10 0.01µ · τ = 1 ms", ar: "R11 100K ← C10 0.01µ · ‏τ = 1ms" },
    draw: rcFig(R([1, 0], [5, 0], "R11", "100K"), C([6.5, 0], [6.5, 5], "C10", "0.01µ"), "SQ"),
    steps: ["RC integrator"],
  },
  {
    id: "diff",
    title: { en: "RC differentiator", ar: "المفاضل RC" },
    note: { en: "C9 0.01µ → VR3", ar: "C9 0.01µ ← VR3" },
    draw: rcFig(C([1, 0], [5, 0], "C9", "0.01µ"), RV([6.5, 0], [6.5, 5], "VR3", "100K"), "SQ"),
    steps: ["RC differentiator"],
  },
  {
    id: "rl",
    title: { en: "RL circuit", ar: "دائرة RL" },
    note: { en: "VR1 + R9 → L2 100 mH", ar: "VR1 + R9 ← L2 100mH" },
    draw: rcFig(R([1, 0], [5, 0], "VR1 + R9", "1K"), L([6.5, 0], [6.5, 5], "L2", "100mH"), "SQ"),
    steps: ["RL circuit"],
  },
  {
    id: "lp",
    title: { en: "RC low-pass filter", ar: "مرشح RC للترددات المنخفضة" },
    note: { en: "R10 10K → C10 0.01µ · fc ≈ 1.6 kHz", ar: "R10 10K ← C10 0.01µ · ‏fc ≈ 1.6kHz" },
    draw: rcFig(R([1, 0], [5, 0], "R10", "10K"), C([6.5, 0], [6.5, 5], "C10", "0.01µ"), "AC"),
    steps: ["RC low-pass"],
    tables: ["trc"],
  },
];

export const CIRCUITS: Record<string, CircuitDef[]> = { ex1: EX1, ex2: EX2, ex3: EX3, ex4: EX4, ex5: EX5, ex6: EX6, ex7: EX7, rc: RC };

/** the circuits of an experiment, each with the indices of its steps (in the experiment's order) */
export function circuitsOf(exp: ExperimentDef): (CircuitDef & { idx: number[] })[] {
  return (CIRCUITS[exp.id] ?? []).map((c) => ({
    ...c,
    idx: c.steps.map((p) => exp.steps.findIndex((s) => s.title.en.startsWith(p))).filter((i) => i >= 0),
  }));
}

/** the same circuits in their groups; null = this sheet has none */
export function grouped<T extends CircuitDef>(list: T[]): { group: keyof typeof GROUPS | null; list: T[] }[] {
  const out: { group: keyof typeof GROUPS | null; list: T[] }[] = [];
  for (const c of list) {
    const g = c.group ?? null;
    if (out.at(-1)?.group === g && out.length) out.at(-1)!.list.push(c);
    else out.push({ group: g, list: [c] });
  }
  return out;
}
