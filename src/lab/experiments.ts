/**
 * University of Mosul — Electronic Circuits Laboratory experiments (2026-2027).
 * Each step carries reference wiring so the bench can be auto-wired or checked.
 */
import type { LeadId, PartKind, WireColor } from "./types";
import type { DmmMode, ScopeSettings } from "@/store/saved";

export type L10n = { en: string; ar: string };

export interface StepDef {
  title: L10n;
  text: L10n;
  /** [jackA, jackB, color?, kind?] */
  wires?: [string, string, WireColor?, ("wire" | "clip")?][];
  leads?: Partial<Record<LeadId, string | null>>;
  knobs?: Record<string, number>;
  dmmMode?: DmmMode;
  /** function of the second multimeter */
  dmm2Mode?: DmmMode;
  scope?: Partial<Pick<ScopeSettings, "tdiv">> & { ch?: [Partial<ScopeSettings["ch"][0]>, Partial<ScopeSettings["ch"][1]>] };
  /** what to observe */
  expect?: L10n;
  /** the board this step is built on, when it is not the experiment's own (e.g. the free breadboard) */
  module?: string;
  /** loose parts placed on that board by "show me" (pins are global jack ids) */
  parts?: StepPart[];
}

/** a loose part of a step, placed on the free breadboard */
export interface StepPart {
  kind: PartKind;
  value?: number;
  model?: string;
  text?: string;
  pins: string[];
}

export interface TableDef {
  id: string;
  title: L10n;
  cols: string[];
  rows: string[];
  /** Arabic column / row labels where the English ones are words (same order) */
  colsAr?: string[];
  rowsAr?: string[];
}

export interface ExperimentDef {
  id: string;
  no: string;
  module: string;
  title: L10n;
  objective: L10n;
  steps: StepDef[];
  tables: TableDef[];
  questions?: L10n[];
}

const fg = (vpp: number) => Math.sqrt(vpp / 20); // amplitude dial for a given Vpp (open circuit)
// frequency dial for 1 kHz on the 1k range
const F1K = { "fg.range": 2, "fg.freq": 0 };

export const EXPERIMENTS: ExperimentDef[] = [
  /* ============================ EXP 1 ============================ */
  {
    id: "ex1",
    no: "1",
    module: "kl23001",
    title: { en: "Diode Test and Characteristics", ar: "فحص الدايود وخواصه" },
    objective: {
      en: "Test diodes with the multimeter, then plot the V-I characteristic of the Si diode CR1 and the Zener CR3 on KL-23001 block a.",
      ar: "فحص الدايودات بجهاز الملتيميتر ثم رسم منحني الخواص (V-I) لدايود السيليكون CR1 ودايود الزينر CR3 على block a في KL-23001.",
    },
    steps: [
      {
        title: { en: "3.1 Diode test mode (forward)", ar: "3.1 وضع فحص الدايود (انحياز أمامي)" },
        text: {
          en: "Set the multimeter dial to ▶| (diode test). Put the red lead on the anode of CR1 (upper socket) and the black (COM) lead on its cathode (lower socket). Record the reading as Multimeter value 1.",
          ar: "اضبط مفتاح الملتيميتر على ▶| (فحص الدايود). ضع الطرف الأحمر على أنود CR1 (المقبس العلوي) والأسود (COM) على الكاثود (المقبس السفلي). سجّل القراءة كقيمة 1.",
        },
        dmmMode: "diode",
        leads: { "dmm.v": "m:a.d1a", "dmm.com": "m:a.d1k" },
        expect: { en: "≈ 0.5 – 0.8 V for silicon.", ar: "حوالي 0.5 – 0.8 فولت للسيليكون." },
      },
      {
        title: { en: "3.1 Diode test mode (reverse)", ar: "3.1 وضع فحص الدايود (انحياز عكسي)" },
        text: {
          en: "Reverse the test leads and record Multimeter value 2. Repeat for CR2 (Ge) and CR3 (Zener) and fill Table 1.1.",
          ar: "اعكس أطراف الفحص وسجّل القيمة 2. كرر لـ CR2 (جرمانيوم) و CR3 (زينر) واملأ الجدول 1.1.",
        },
        dmmMode: "diode",
        leads: { "dmm.v": "m:a.d1k", "dmm.com": "m:a.d1a" },
        expect: { en: "OL — the good diode blocks in reverse.", ar: "OL — الدايود السليم لا يمرر بالاتجاه العكسي." },
      },
      {
        title: { en: "3.2 Forward V-I curve (Si, CR1)", ar: "3.2 منحني الانحياز الأمامي (CR1)" },
        text: {
          en: "+12V of the KL-21001 to the +12V supply socket of the module, and a clip from block a's +12V socket to R1. Patch the KL-21001 VR2 (10KΩ) into A, B, C of block a. Multimeter on mA (DC) in series from the OUT row to the CR1 anode; clip the CR1 cathode down to the bar below it and the bar to the GND rail. DC VOLTAGE meter of the KL-21001 across CR1. Turn VR2 so VF takes the values of Table 1.2 and record IF.",
          ar: "وصّل +12V من جهاز KL-21001 إلى مقبس +12V في صف التغذية للبورد، وضع مشبكاً من مقبس +12V في block a إلى R1. اربط VR2 (10KΩ) من جهاز KL-21001 بالمقابس A و B و C في block a. الملتيميتر على mA (DC) على التوالي من صف OUT إلى أنود CR1؛ اربط كاثود CR1 بمشبك إلى القضيب الذي تحته، والقضيب إلى خط الأرضي. وصّل مقياس الفولتية الرقمي للجهاز على طرفي CR1. دوّر VR2 حتى تصبح VF بقيم الجدول 1.2 وسجّل IF.",
        },
        dmmMode: "dca",
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["m:a.v12", "m:a.r1", "red", "clip"],
          ["tr:vr2.a", "m:a.A", "white"],
          ["tr:vr2.b", "m:a.B", "white"],
          ["tr:vr2.c", "m:a.C", "white"],
          ["m:a.d1k", "m:a.m2", "black", "clip"],
          ["m:a.m2", "m:a.g1", "black", "clip"],
          ["tr:dvm.v", "m:a.d1a", "yellow"],
          ["tr:dvm.com", "m:a.tp3", "black"],
        ],
        leads: { "dmm.v": "m:a.o1", "dmm.com": "m:a.d1a" },
        knobs: { vr2: 0.85 },
      },
      {
        title: { en: "3.2 Reverse bias (CR1)", ar: "3.2 الانحياز العكسي (CR1)" },
        text: {
          en: "Turn the supply off and re-locate the clips: the current now enters the CR1 cathode (multimeter on μA from the OUT row to the cathode) and the anode returns to GND through the socket beside it, the bar and the rail. Adjust VR2 for the reverse voltages of Table 1.3 and record IR.",
          ar: "أطفئ المصدر وأعد ترتيب المشابك: التيار يدخل الآن من كاثود CR1 (الملتيميتر على μA من صف OUT إلى الكاثود) ويعود الأنود إلى الأرضي عبر المقبس المجاور له والقضيب والخط. اضبط VR2 للحصول على فولتيات الجدول 1.3 وسجّل IR.",
        },
        dmmMode: "dca",
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["m:a.v12", "m:a.r1", "red", "clip"],
          ["tr:vr2.a", "m:a.A", "white"],
          ["tr:vr2.b", "m:a.B", "white"],
          ["tr:vr2.c", "m:a.C", "white"],
          ["m:a.k30", "m:a.m1", "black", "clip"],
          ["m:a.m2", "m:a.g1", "black", "clip"],
          ["tr:dvm.v", "m:a.d1k", "yellow"],
          ["tr:dvm.com", "m:a.tp3", "black"],
        ],
        leads: { "dmm.v": "m:a.o1", "dmm.com": "m:a.d1k" },
        knobs: { vr2: 0.6 },
      },
      {
        title: { en: "3.3 Zener diode (CR3) forward", ar: "3.3 دايود الزينر (CR3) بانحياز أمامي" },
        text: {
          en: "First row of Table 1.4. Same supply and VR2 as 3.2, now on CR3 in the forward direction: multimeter (mA) from the OUT socket beside CR3 to the CR3 anode (lower socket); clip the socket under the CR3 cathode down to the bar and the bar to the GND rail. DC VOLTAGE meter across CR3. Turn VR2 so VF = 0.1 … 0.75 V and record IF — forward biased, a Zener behaves like an ordinary silicon diode.",
          ar: "الصف الأول من الجدول 1.4. نفس التغذية و VR2 كما في 3.2، لكن على CR3 بالاتجاه الأمامي: الملتيميتر (mA) من مقبس OUT المجاور لـ CR3 إلى أنود CR3 (المقبس السفلي)؛ واربط المقبس الذي تحت كاثود CR3 بمشبك إلى القضيب والقضيب إلى خط الأرضي. مقياس الفولتية الرقمي على طرفي CR3. دوّر VR2 لتكون VF = 0.1 … 0.75V وسجّل IF — في الانحياز الأمامي يتصرف الزينر كدايود سيليكون عادي.",
        },
        dmmMode: "dca",
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["m:a.v12", "m:a.r1", "red", "clip"],
          ["tr:vr2.a", "m:a.A", "white"],
          ["tr:vr2.b", "m:a.B", "white"],
          ["tr:vr2.c", "m:a.C", "white"],
          ["m:a.k34", "m:a.m4", "black", "clip"],
          ["m:a.m5", "m:a.g4", "black", "clip"],
          ["tr:dvm.v", "m:a.d3a", "yellow"],
          ["tr:dvm.com", "m:a.tp3", "black"],
        ],
        leads: { "dmm.v": "m:a.out2", "dmm.com": "m:a.d3a" },
        knobs: { vr2: 0.85 },
        expect: { en: "Like CR1: almost no current below ≈ 0.5 V, then a few mA by 0.7 V.", ar: "مثل CR1: لا تيار تقريباً تحت ≈ 0.5V، ثم عدة mA عند 0.7V." },
      },
      {
        title: { en: "3.3 Zener diode (CR3) reverse — breakdown", ar: "3.3 دايود الزينر (CR3) بانحياز عكسي — الانهيار" },
        text: {
          en: "Second row of Table 1.4. Vr is the applied voltage, so feed R1 from the ADJUST POWER V+ output instead of +12V and read Vr on multimeter 2 (DC V) across V+ and GND. Leave VR2 at its A end. CR3 is reverse biased: multimeter 1 (mA) from the OUT row to its cathode, anode clipped down to the bar and the bar to GND; the DC VOLTAGE meter across CR3 gives Vz (third row). Turn ADJUST POWER for Vr = 3 … 14 V and record Ir and Vz: below ≈ 10 V almost no current flows; above it Ir rises while Vz stays ≈ 10 V.",
          ar: "الصف الثاني من الجدول 1.4. Vr هو الجهد المسلّط، لذا غذِّ R1 من مخرج ADJUST POWER V+ بدلاً من +12V واقرأ Vr على الملتيميتر 2 (DC V) بين V+ و GND. اترك VR2 عند طرف A. يكون CR3 بانحياز عكسي: الملتيميتر 1 (mA) من صف OUT إلى الكاثود، والأنود بمشبك إلى القضيب ثم القضيب إلى الأرضي؛ ومقياس الفولتية الرقمي على طرفي CR3 يعطي Vz (الصف الثالث). دوّر ADJUST POWER لتكون Vr = 3 … 14V وسجّل Ir و Vz: تحت ≈ 10V لا يمر تيار تقريباً، وفوقها يزداد Ir بينما تبقى Vz ≈ 10V.",
        },
        dmmMode: "dca",
        dmm2Mode: "dcv",
        wires: [
          ["tr:adj.vp", "m:a.r1", "red"],
          ["tr:vr2.a", "m:a.A", "white"],
          ["tr:vr2.b", "m:a.B", "white"],
          ["tr:vr2.c", "m:a.C", "white"],
          ["m:a.d3a", "m:a.m5", "black", "clip"],
          ["m:a.m5", "m:a.g4", "black", "clip"],
          ["tr:dvm.v", "m:a.d3k", "yellow"],
          ["tr:dvm.com", "m:a.tp3", "black"],
        ],
        leads: { "dmm.v": "m:a.o4", "dmm.com": "m:a.d3k", "dmm2.v": "tr:adj.vp", "dmm2.com": "tr:adj.gnd" },
        knobs: { "adj.v": 0.6, vr2: 0 },
        expect: { en: "At Vr = 12 V: Ir ≈ 1 mA and Vz ≈ 10 V.", ar: "عند Vr = 12V: ‏Ir ≈ 1mA و Vz ≈ 10V." },
      },
    ],
    tables: [
      { id: "t11", title: { en: "Table 1.1", ar: "الجدول 1.1" }, cols: ["Value 1", "Value 2", "Validity", "Type"], rows: ["CR1", "CR2", "CR3", "LED"] },
      {
        id: "t12",
        title: { en: "Table 1.2 — forward (Si)", ar: "الجدول 1.2 — أمامي" },
        cols: ["VF (V)", "IF (mA)"],
        rows: ["0.1", "0.2", "0.3", "0.4", "0.5", "0.55", "0.6", "0.65", "0.7"],
      },
      { id: "t13", title: { en: "Table 1.3 — reverse", ar: "الجدول 1.3 — عكسي" }, cols: ["VR (V)", "IR (μA)"], rows: ["1", "2", "3", "4", "5"] },
      {
        id: "t14f",
        title: { en: "Table 1.4 — Zener forward (CR3)", ar: "الجدول 1.4 — الزينر بانحياز أمامي (CR3)" },
        cols: ["Vf (V)", "IF (mA)"],
        rows: ["0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.75"],
      },
      {
        id: "t14",
        title: { en: "Table 1.4 — Zener reverse (CR3)", ar: "الجدول 1.4 — الزينر بانحياز عكسي (CR3)" },
        cols: ["Vr (V)", "Ir (mA)", "Vz (V)"],
        rows: ["3", "5", "7", "10", "11", "11.5", "12", "13", "14"],
      },
    ],
    questions: [
      { en: "Explain why the forward drop of a silicon diode is typically ≈ 0.7 V. Compare this value with your measurement. What could cause the difference?", ar: "اشرح لماذا يكون هبوط الجهد الأمامي لدايود السيليكون ≈ 0.7V عادةً. قارن هذه القيمة بقياسك. ما الذي قد يسبب الفرق؟" },
      { en: "Sketch the expected I–V curve of the diode in forward and reverse bias, and describe how your results match or differ from it.", ar: "ارسم منحني I–V المتوقع للدايود في الانحياز الأمامي والعكسي، وصف كيف تتطابق نتائجك معه أو تختلف عنه." },
      { en: "What happens to a diode when the reverse voltage exceeds the breakdown voltage? Why is this region usually avoided in normal circuits?", ar: "ماذا يحدث للدايود عندما يتجاوز الجهد العكسي جهد الانهيار؟ ولماذا تُتجنب هذه المنطقة عادةً في الدوائر؟" },
      { en: "Name two practical uses of diodes other than rectification and explain which diode property makes each possible.", ar: "اذكر تطبيقين عمليين للدايود غير التقويم، واشرح أي خاصية للدايود تجعل كلاً منهما ممكناً." },
      { en: "If the silicon diode were replaced with an LED, how would the I–V curve differ, and what else could you observe?", ar: "لو استبدلت دايود السيليكون بثنائي ضوئي LED، كيف سيختلف منحني I–V، وما الذي يمكنك ملاحظته أيضاً؟" },
      { en: "With a source swept from −10 V to +10 V through a series resistor, compare the I–V curves of a silicon diode (1N4148), a germanium diode (1N34) and a green LED (Multisim).", ar: "بمصدر يتغير من −10V إلى +10V عبر مقاومة متوالية، قارن منحنيات I–V لدايود سيليكون (1N4148) ودايود جرمانيوم (1N34) وثنائي ضوئي أخضر (Multisim)." },
    ],
  },
  /* ============================ EXP 2 ============================ */
  {
    id: "ex2",
    no: "2",
    module: "kl23001",
    title: { en: "Clipping and Clamping Circuits", ar: "دوائر القطع والمسك (Clipper & Clamper)" },
    objective: {
      en: "Series clipper (block b), parallel clipper (block c) and clampers (block d) of KL-23001 on the oscilloscope, with a 10 Vp-p, 1 kHz input.",
      ar: "القاطع المتوالي (block b) والقاطع المتوازي (block c) ودوائر المسك (block d) في KL-23001 على راسم الإشارة، بإشارة دخل 10Vp-p و 1kHz.",
    },
    steps: [
      {
        title: { en: "Adjust the function generator", ar: "ضبط مولد الدوال" },
        text: {
          en: "Connect the generator OUTPUT to CH1 and adjust a 10 Vp-p (= 3.54 Vrms), 1 kHz sine wave. Read VPP and Freq on the FNIRSI screen.",
          ar: "وصّل مخرج المولد إلى CH1 واضبط موجة جيبية 10Vp-p (= 3.54Vrms) بتردد 1kHz. اقرأ VPP و Freq على شاشة FNIRSI.",
        },
        leads: { "osc.ch1": "tr:fg.out", "osc.ch2": null },
        knobs: { "fg.func": 0, "fg.amp": fg(10), ...F1K },
        scope: { tdiv: 500e-6, ch: [{ vdiv: 5, coupling: "DC" }, { vdiv: 5, coupling: "DC" }] },
      },
      {
        title: { en: "2.6.1 Series clipper (a)", ar: "2.6.1 القاطع المتوالي (a)" },
        text: {
          en: "Block b, Fig. 2.15 (a): the signal into TP2, CR9 (1N4148) to the output with a clip, and R3 (10K) clipped down to the GND rail. CH1 on TP2 (input), CH2 on TP3 (output). Draw both.",
          ar: "Block b، الشكل 2.15 (a): الإشارة إلى TP2، ومشبك من CR9 (1N4148) إلى الخرج، ومشبك من R3 (10K) إلى خط الأرضي. CH1 على TP2 (الدخل) و CH2 على TP3 (الخرج). ارسم الإشارتين.",
        },
        wires: [
          ["tr:fg.out", "m:b.tp2", "green"],
          ["m:b.k", "m:b.o", "red", "clip"],
          ["m:b.r3", "m:b.g1", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:b.tp2", "osc.ch2": "m:b.tp3" },
        knobs: { "fg.func": 0, "fg.amp": fg(10), ...F1K },
        expect: { en: "Negative half-cycles removed; peak ≈ 5 − 0.7 V.", ar: "تُحذف الأنصاف السالبة؛ القمة ≈ 5 − 0.7 فولت." },
      },
      {
        title: { en: "2.6.1 Series clipper (b) — reversed diode", ar: "2.6.1 القاطع المتوالي (b) — دايود معكوس" },
        text: {
          en: "Fig. 2.15 (b): turn off, move the generator from TP2 to TP1 and move the clip so the TP2 side of CR9 feeds the output. Observe TP3 again.",
          ar: "الشكل 2.15 (b): أطفئ الأجهزة، انقل المولد من TP2 إلى TP1 وانقل المشبك بحيث يغذي طرفُ TP2 للدايود CR9 الخرجَ. شاهد TP3 مجدداً.",
        },
        wires: [
          ["tr:fg.out", "m:b.tp1", "green"],
          ["m:b.a2", "m:b.o2", "red", "clip"],
          ["m:b.r3", "m:b.g1", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:b.tp1", "osc.ch2": "m:b.tp3" },
        expect: { en: "Positive half-cycles removed.", ar: "تُحذف الأنصاف الموجبة." },
      },
      {
        title: { en: "2.6.2 Parallel clipper with 3 V bias", ar: "2.6.2 القاطع المتوازي مع انحياز 3V" },
        text: {
          en: "Block c: signal to TP1 → R4 (10K) → TP2. Clip the output to the CR12 anode; its cathode goes to the ADJUST POWER V+ (3 V). Observe TP2.",
          ar: "Block c: الإشارة إلى TP1 ← R4 (10K) ← TP2. اربط الخرج بأنود CR12 بمشبك، ووصّل كاثوده بـ ADJUST POWER V+ (3V). شاهد TP2.",
        },
        wires: [
          ["tr:fg.out", "m:c.tp1", "green"],
          ["m:c.o1", "m:c.d12a", "red", "clip"],
          ["m:c.d12k2", "tr:adj.vp", "yellow"],
        ],
        leads: { "osc.ch1": "m:c.tp1", "osc.ch2": "m:c.tp2" },
        knobs: { "adj.v": 0 },
        expect: { en: "Output limited to ≈ 3 + 0.6 = 3.6 V.", ar: "الخرج محدد عند ≈ 3.6 فولت." },
      },
      {
        title: { en: "2.6.3 Clamper (a)", ar: "2.6.3 دائرة المسك (a)" },
        text: {
          en: "Block d, Fig. 2.19 (a): square wave Vp = 5 V, 1 kHz into IN. Clip the output (top centre socket) to the CR14 cathode, and the CR14 anode down to the GND rail. Plot the output.",
          ar: "Block d، الشكل 2.19 (a): موجة مربعة Vp=5V و 1kHz إلى IN. اربط الخرج (المقبس العلوي الأوسط) بكاثود CR14 بمشبك، وأنود CR14 إلى خط الأرضي. ارسم الخرج.",
        },
        wires: [
          ["tr:fg.out", "m:d.in", "green"],
          ["m:d.63", "m:d.64", "red", "clip"],
          ["m:d.79", "m:d.g2", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:d.in", "osc.ch2": "m:d.out" },
        knobs: { "fg.func": 2, "fg.amp": fg(10), ...F1K },
        scope: { ch: [{ vdiv: 5, coupling: "DC" }, { vdiv: 5, coupling: "DC" }] },
        expect: { en: "Same 10 Vp-p shape shifted up: min ≈ −0.5 V (the diode drop), max ≈ +9.5 V.", ar: "نفس الشكل مزاح للأعلى: القاع ≈ −0.5 فولت (هبوط الدايود) والقمة ≈ +9.5 فولت." },
      },
      {
        title: { en: "2.6.3 Clamper (b)", ar: "2.6.3 دائرة المسك (b)" },
        text: {
          en: "Fig. 2.19 (b): use CR13 instead — clip the output to the CR13 anode and the CR13 cathode down to the GND rail.",
          ar: "الشكل 2.19 (b): استخدم CR13 — اربط الخرج بأنود CR13 بمشبك، وكاثود CR13 إلى خط الأرضي.",
        },
        wires: [
          ["tr:fg.out", "m:d.in", "green"],
          ["m:d.62", "m:d.63", "red", "clip"],
          ["m:d.77", "m:d.g1", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:d.in", "osc.ch2": "m:d.out" },
        knobs: { "fg.func": 2 },
        expect: { en: "Shifted down: max ≈ +0.5 V, min ≈ −9.5 V.", ar: "مزاح للأسفل: القمة ≈ +0.5 والقاع ≈ −9.5 فولت." },
      },
      {
        title: { en: "Biased clamper (V+ = 3 V)", ar: "ماسك منحاز (V+ = 3V)" },
        text: {
          en: "As in (b) but return the CR13 cathode to the V+ bar (fed from the module's V+ socket by the ADJUST POWER V+, 3 V).",
          ar: "كما في (b) لكن أرجع كاثود CR13 إلى قضيب V+ (المغذّى من مقبس V+ في البورد بواسطة ADJUST POWER V+ عند 3V).",
        },
        wires: [
          ["tr:fg.out", "m:d.in", "green"],
          ["tr:adj.vp", "m:p.vp", "yellow"],
          ["m:d.62", "m:d.63", "red", "clip"],
          ["m:d.77", "m:d.66", "blue", "clip"],
        ],
        leads: { "osc.ch1": "m:d.in", "osc.ch2": "m:d.out" },
        knobs: { "fg.func": 2, "adj.v": 0 },
        expect: { en: "Shifted down to a ceiling of ≈ 3 + 0.4 = +3.4 V (the diode conducts only briefly, so its drop is small).", ar: "مزاح للأسفل حتى سقف ≈ 3 + 0.4 = +3.4 فولت (الدايود يوصل لحظات قصيرة فيكون هبوطه صغيراً)." },
      },
    ],
    tables: [
      {
        id: "t2",
        title: { en: "Waveform record", ar: "سجل الإشارات" },
        cols: ["Vin p-p", "Vout max", "Vout min", "Notes"],
        rows: ["Series (a)", "Series (b)", "Parallel 3V", "Clamper (a)", "Clamper (b)", "Biased clamper"],
      },
    ],
  },
  /* ============================ EXP 3 ============================ */
  {
    id: "ex3",
    no: "3",
    module: "kl23002",
    title: { en: "Rectifiers", ar: "دوائر التقويم" },
    objective: {
      en: "Half-wave, centre-tapped full-wave and bridge rectifiers with and without a filter capacitor (KL-23002 block c, 9 V AC of the KL-21001).",
      ar: "مقوم نصف موجة، موجة كاملة بنقطة وسطية، والمقوم القنطري مع وبدون متسعة ترشيح (block c في KL-23002، 9V AC من جهاز KL-21001).",
    },
    steps: [
      {
        title: { en: "Half-wave rectifier, no capacitor (Fig. 3.5)", ar: "مقوم نصف موجة بدون متسعة (الشكل 3.5)" },
        text: {
          en: "9 V AC to TP1, the AC 0 V to the GND socket under it. Clips: GND to the bottom bar (TP4) and R7 (1K) to the bar. Measure VDC and VAC of OUT (TP3) with the multimeter (Table 3.1) and watch the waveform.",
          ar: "9V AC إلى TP1، و 0V للمصدر المتناوب إلى مقبس GND تحته. المشابك: GND إلى القضيب السفلي (TP4) و R7 (1K) إلى القضيب. قس VDC و VAC للخرج OUT (TP3) بالملتيميتر (الجدول 3.1) وشاهد الموجة.",
        },
        wires: [
          ["tr:ac.a", "m:c.tp1", "red"],
          ["tr:ac.ct", "m:c.ct", "white"],
          ["m:c.s3", "m:c.u3", "black", "clip"],
          ["m:c.r7", "m:c.u4", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:c.tp3", "osc.ch1g": "m:c.tp4", "osc.ch2": null, "dmm.v": "m:c.tp3", "dmm.com": "m:c.tp4" },
        dmmMode: "dcv",
        scope: { tdiv: 5e-3, ch: [{ vdiv: 5, coupling: "DC" }, {}] },
        expect: { en: "VDC ≈ 0.318·Vm ≈ 3.8 V; one hump per 20 ms.", ar: "VDC ≈ 0.318·Vm ≈ 3.8 فولت؛ نبضة واحدة كل 20ms." },
      },
      {
        title: { en: "Half-wave with 220 μF, VR4 min/max (Fig. 3.6)", ar: "نصف موجة مع 220μF، VR4 أدنى/أعلى (الشكل 3.6)" },
        text: {
          en: "Clip C6 (220 μF) to the bar instead of R7, and load with R8 (200Ω) + VR4: patch the KL-21001 VR4 (1MΩ) A–B into the VR4 sockets and clip R8 to the bar. Record with VR4 at minimum, then at maximum.",
          ar: "اربط C6 (220μF) بالقضيب بدلاً من R7، واجعل الحمل R8 (200Ω) + VR4: اربط VR4 (1MΩ) من جهاز KL-21001 بطرفيها A–B بمقابس VR4 ثم اربط R8 بالقضيب. سجّل عند VR4 أدنى ثم أعلى قيمة.",
        },
        wires: [
          ["tr:ac.a", "m:c.tp1", "red"],
          ["tr:ac.ct", "m:c.ct", "white"],
          ["m:c.s3", "m:c.u3", "black", "clip"],
          ["m:c.c6", "m:c.u7", "black", "clip"],
          ["tr:vr4.a", "m:c.vrB", "blue"],
          ["tr:vr4.b", "m:c.vrA", "blue"],
          ["m:c.r8", "m:c.u5", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:c.tp3", "osc.ch1g": "m:c.tp4", "dmm.v": "m:c.tp3", "dmm.com": "m:c.tp4" },
        knobs: { vr4: 0 },
        dmmMode: "dcv",
        expect: { en: "Larger load resistance → smaller ripple.", ar: "كلما زادت مقاومة الحمل قلّ التموج." },
      },
      {
        title: { en: "Full-wave, centre tapped (Fig. 3.7)", ar: "موجة كاملة بنقطة وسطية (الشكل 3.7)" },
        text: {
          en: "+9 V AC to TP1, −9 V AC to TP2 and the 0 V to the GND socket between them. Clips: GND to the bar and R7 to the bar. Measure OUT (Table 3.2).",
          ar: "+9V AC إلى TP1 و −9V AC إلى TP2 والـ 0V إلى مقبس GND بينهما. المشابك: GND إلى القضيب و R7 إلى القضيب. قس الخرج (الجدول 3.2).",
        },
        wires: [
          ["tr:ac.a", "m:c.tp1", "red"],
          ["tr:ac.b", "m:c.tp2", "yellow"],
          ["tr:ac.ct", "m:c.ct", "white"],
          ["m:c.s3", "m:c.u3", "black", "clip"],
          ["m:c.r7", "m:c.u4", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:c.tp3", "osc.ch1g": "m:c.tp4", "dmm.v": "m:c.tp3", "dmm.com": "m:c.tp4" },
        dmmMode: "dcv",
        expect: { en: "Two humps per 20 ms (100 Hz); VDC ≈ 0.636·Vm.", ar: "نبضتان كل 20ms (100Hz)؛ VDC ≈ 0.636·Vm." },
      },
      {
        title: { en: "Full-wave with 220 μF (Fig. 3.8)", ar: "موجة كاملة مع 220μF (الشكل 3.8)" },
        text: {
          en: "Turn off, then clip C6 and R8 to the bar (R7 out) with the KL-21001 VR4 patched in. Record VR4 at minimum and at maximum.",
          ar: "أطفئ، ثم اربط C6 و R8 بالقضيب (بدون R7) مع ربط VR4 من جهاز KL-21001. سجّل عند VR4 أدنى ثم أعلى قيمة.",
        },
        wires: [
          ["tr:ac.a", "m:c.tp1", "red"],
          ["tr:ac.b", "m:c.tp2", "yellow"],
          ["tr:ac.ct", "m:c.ct", "white"],
          ["m:c.s3", "m:c.u3", "black", "clip"],
          ["m:c.c6", "m:c.u7", "black", "clip"],
          ["tr:vr4.a", "m:c.vrB", "blue"],
          ["tr:vr4.b", "m:c.vrA", "blue"],
          ["m:c.r8", "m:c.u5", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:c.tp3", "osc.ch1g": "m:c.tp4", "dmm.v": "m:c.tp3", "dmm.com": "m:c.tp4" },
        knobs: { vr4: 0 },
        dmmMode: "dcv",
      },
      {
        title: { en: "Bridge rectifier (Fig. 3.9)", ar: "المقوم القنطري (الشكل 3.9)" },
        text: {
          en: "18 V AC across TP1–TP2 (no centre tap, the GND socket stays free). Clips: the bridge's negative corner (second socket) to the bar and R7 to the bar. Measure OUT against TP4 (Table 3.3).",
          ar: "18V AC بين TP1 و TP2 (بدون نقطة وسطية، ومقبس GND يبقى حراً). المشابك: الطرف السالب للقنطرة (المقبس الثاني) إلى القضيب و R7 إلى القضيب. قس الخرج بالنسبة لـ TP4 (الجدول 3.3).",
        },
        wires: [
          ["tr:ac.a", "m:c.tp1", "red"],
          ["tr:ac.b", "m:c.tp2", "yellow"],
          ["m:c.s2", "m:c.u2", "black", "clip"],
          ["m:c.r7", "m:c.u4", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:c.tp3", "osc.ch1g": "m:c.tp4", "dmm.v": "m:c.tp3", "dmm.com": "m:c.tp4" },
        dmmMode: "dcv",
        // twice the half-wave peaks: at 5 V/div the tops would leave the screen
        scope: { ch: [{ vdiv: 10 }, {}] },
      },
      {
        title: { en: "Bridge with 100 μF (Fig. 3.10)", ar: "القنطري مع 100μF (الشكل 3.10)" },
        text: {
          en: "Turn off, clip C7 (100 μF) and R8 to the bar (R7 out) with VR4 patched in; record VR4 at minimum and maximum.",
          ar: "أطفئ، واربط C7 (100μF) و R8 بالقضيب (بدون R7) مع ربط VR4؛ سجّل عند VR4 أدنى ثم أعلى قيمة.",
        },
        wires: [
          ["tr:ac.a", "m:c.tp1", "red"],
          ["tr:ac.b", "m:c.tp2", "yellow"],
          ["m:c.s2", "m:c.u2", "black", "clip"],
          ["m:c.c7", "m:c.u8", "black", "clip"],
          ["tr:vr4.a", "m:c.vrB", "blue"],
          ["tr:vr4.b", "m:c.vrA", "blue"],
          ["m:c.r8", "m:c.u5", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:c.tp3", "osc.ch1g": "m:c.tp4", "dmm.v": "m:c.tp3", "dmm.com": "m:c.tp4" },
        knobs: { vr4: 0 },
        dmmMode: "dcv",
      },
    ],
    tables: [
      {
        id: "t31",
        title: { en: "Tables 3.1–3.3", ar: "الجداول 3.1–3.3" },
        cols: ["VDC (avg)", "VAC (ripple)"],
        rows: ["Vin", "HW no C", "HW C VR4 min", "HW C VR4 max", "FW no C", "FW C min", "FW C max", "Bridge no C", "Bridge C min", "Bridge C max"],
      },
    ],
    questions: [
      { en: "Why does the half-wave output contain more ripple than the full-wave output, even with the same filter capacitor?", ar: "لماذا يحتوي خرج مقوم نصف الموجة على تموج أكبر من خرج الموجة الكاملة حتى مع نفس متسعة الترشيح؟" },
      { en: "How does increasing the load resistance RL affect the DC output voltage and the ripple in both rectifier types?", ar: "كيف تؤثر زيادة مقاومة الحمل RL على جهد الخرج المستمر وعلى التموج في نوعي المقوم؟" },
      { en: "Why is a full-wave rectifier generally preferred over a half-wave rectifier in DC power supplies? Give at least two technical advantages.", ar: "لماذا يُفضّل مقوم الموجة الكاملة عادةً على نصف الموجة في مجهزات القدرة المستمرة؟ اذكر ميزتين فنيتين على الأقل." },
    ],
  },
  /* ============================ EXP 4 ============================ */
  {
    id: "ex4",
    no: "4",
    module: "kl23002",
    title: { en: "BJT Characteristics", ar: "خواص الترانزستور ثنائي القطبية BJT" },
    objective: {
      en: "Measure IB, IC, IE and β of the NPN transistor Q2 (KL-23002 block a) and plot the output characteristic IC–VCE.",
      ar: "قياس IB و IC و IE و β للترانزستور NPN (Q2) في block a من KL-23002 ورسم منحني الخرج IC–VCE.",
    },
    steps: [
      {
        title: { en: "Testing a transistor with the multimeter", ar: "فحص الترانزستور بالملتيميتر" },
        text: {
          en: "On the board the base is reached only through R1, so test a loose transistor: choose the free breadboard from the board menu, place an NPN (C1815) and a PNP (2N3906), and set the multimeter to ▶| (diode test). Reading 1: red on B, black on E. Reading 2: red on B, black on C. Reading 3: red on C, black on E. Then swap the leads. An NPN shows ≈ 0.6 – 0.7 V for B→E and B→C (red on the base) and OL otherwise; a PNP shows it with the black lead on the base. C–E is OL both ways. The base is the terminal common to the two junction readings. Fill the test table.",
          ar: "على اللوحة لا يمكن الوصول إلى القاعدة إلا عبر R1، لذا افحص ترانزستوراً منفرداً: اختر لوحة التجميع الحرة من قائمة اللوحة، وضع ترانزستور NPN (C1815) وآخر PNP (2N3906)، واضبط الملتيميتر على ▶| (فحص الدايود). القراءة 1: الأحمر على B والأسود على E. القراءة 2: الأحمر على B والأسود على C. القراءة 3: الأحمر على C والأسود على E. ثم اعكس الأطراف. الترانزستور NPN يعطي ≈ 0.6 – 0.7V من B إلى E ومن B إلى C (الأحمر على القاعدة) و OL فيما عدا ذلك؛ أما PNP فيعطيها والأسود على القاعدة. وبين C و E تكون القراءة OL بالاتجاهين. القاعدة هي الطرف المشترك بين قراءتي الوصلتين. املأ جدول الفحص.",
        },
        expect: { en: "NPN: B–E and B–C ≈ 0.7 V with red on the base, C–E OL; a PNP shows ≈ 0.7 V with black on the base.", ar: "NPN: ‏B–E و B–C ≈ 0.7V والأحمر على القاعدة، و C–E ‏OL؛ و PNP يعطي ≈ 0.7V والأسود على القاعدة." },
      },
      {
        title: { en: "Measure IB, IC, IE (NPN Q2, Fig. 4.3)", ar: "قياس IB و IC و IE (NPN Q2، الشكل 4.3)" },
        text: {
          en: "+12V of the KL-21001 to the module's +12V supply socket. Patch the KL-21001 VR2 (10KΩ) into A, B, C of block a and clip B to the socket beside it. Multimeter 1 (μA) from there to R1 (IB); the DC CURRENT METER of the main unit from R3 (1K) to the Q2 collector (IC); multimeter 2 (mA) from the Q2 emitter to the GND rail (IE). DC VOLTAGE (digital) across C–E. Adjust VR2 for IB = 10 … 50 μA (Table 1).",
          ar: "وصّل +12V من جهاز KL-21001 إلى مقبس +12V في صف التغذية للبورد. اربط VR2 (10KΩ) من جهاز KL-21001 بالمقابس A و B و C في block a، واربط B بمشبك مع المقبس المجاور. الملتيميتر 1 (μA) من هناك إلى R1 (IB)، ومقياس التيار المستمر للجهاز من R3 (1K) إلى جامع Q2 (IC)، والملتيميتر 2 (mA) من باعث Q2 إلى خط الأرضي (IE). الفولتميتر الرقمي بين C و E. اضبط VR2 ليكون IB = 10 … 50 μA (الجدول 1).",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["tr:vr2.a", "m:a.vr2A", "white"],
          ["tr:vr2.b", "m:a.vr2B", "white"],
          ["tr:vr2.c", "m:a.vr2C", "white"],
          ["m:a.vr2B", "m:a.s7", "yellow", "clip"],
          ["tr:m2.p", "m:a.r3", "red"],
          ["tr:m2.n", "m:a.q2c", "black"],
          ["tr:dvm.v", "m:a.q2c", "yellow"],
          ["tr:dvm.com", "m:a.q2e", "black"],
        ],
        leads: { "dmm.v": "m:a.s7", "dmm.com": "m:a.r1", "dmm2.v": "m:a.q2e", "dmm2.com": "m:a.s6" },
        dmmMode: "dca",
        dmm2Mode: "dca",
        knobs: { vr2: 0.87 },
      },
      {
        title: { en: "Output characteristic IC–VCE (Fig. 4.5)", ar: "منحني الخرج IC–VCE (الشكل 4.5)" },
        text: {
          en: "Feed the collector from VR1 instead of R3: patch the KL-21001 VR1 (1KΩ) into A, B, C on the right (R4 100Ω from +12V), and put the DC CURRENT METER between the socket under VR1's B and the collector link. Keep IB fixed with VR2; vary VR1 so VCE = 0.1 … 6 V and record IC (Tables 3.a–3.f). Repeat for each IB.",
          ar: "غذِّ الجامع من VR1 بدلاً من R3: اربط VR1 (1KΩ) من جهاز KL-21001 بالمقابس A و B و C في اليمين (R4 100Ω من +12V)، وضع مقياس التيار المستمر بين المقبس تحت B الخاص بـ VR1 ووصلة الجامع. ثبّت IB بواسطة VR2؛ غيّر VR1 ليكون VCE = 0.1 … 6V وسجّل IC (الجداول 3.a–3.f). كرر لكل قيمة IB.",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["tr:vr2.a", "m:a.vr2A", "white"],
          ["tr:vr2.b", "m:a.vr2B", "white"],
          ["tr:vr2.c", "m:a.vr2C", "white"],
          ["m:a.vr2B", "m:a.s7", "yellow", "clip"],
          ["tr:vr1.a", "m:a.vr1A", "white"],
          ["tr:vr1.b", "m:a.vr1B", "white"],
          ["tr:vr1.c", "m:a.vr1C", "white"],
          ["tr:m2.p", "m:a.s3", "red"],
          ["tr:m2.n", "m:a.s2", "black"],
          ["tr:dvm.v", "m:a.q2c", "yellow"],
          ["tr:dvm.com", "m:a.q2e", "black"],
        ],
        leads: { "dmm.v": "m:a.s7", "dmm.com": "m:a.r1", "dmm2.v": "m:a.q2e", "dmm2.com": "m:a.s6" },
        dmmMode: "dca",
        dmm2Mode: "dca",
        knobs: { vr2: 0.87, vr1: 0.5 },
      },
    ],
    tables: [
      {
        id: "t40",
        title: { en: "Transistor test (diode-test mode)", ar: "فحص الترانزستور (وضع فحص الدايود)" },
        cols: ["Reading 1", "Reading 2", "Reading 3", "Type", "Terminals"],
        rows: ["Transistor 1", "Transistor 2"],
      },
      {
        id: "t41",
        title: { en: "Table 1 (NPN)", ar: "الجدول 1 (NPN)" },
        cols: ["IB (μA)", "IC (mA)", "VCE", "VBB", "VCC", "IE", "VBE", "β=IC/IB"],
        rows: ["cut-off", "10", "20", "30", "40", "saturation"],
      },
      {
        id: "t42",
        title: { en: "Output curve IC (mA)", ar: "منحني الخرج IC (mA)" },
        cols: ["0.1", "0.2", "0.3", "0.5", "0.7", "1", "3", "5", "6"],
        rows: ["IB=0", "IB=10μA", "IB=20μA", "IB=30μA", "IB=40μA", "IB=50μA"],
      },
    ],
    questions: [
      { en: "Why is IB far smaller than IC?", ar: "لماذا يكون IB أصغر بكثير من IC؟" },
      { en: "Plot the input and output characteristics (C.E.) of the transistor for both the NPN and the PNP cases.", ar: "ارسم منحنيي الدخل والخرج (باعث مشترك) للترانزستور في حالتي NPN و PNP." },
    ],
  },
  /* ============================ EXP 5 ============================ */
  {
    id: "ex5",
    no: "5",
    module: "kl23003",
    title: { en: "Transistor Amplifier — C.E. (fixed, emitter, divider bias)", ar: "مكبر الترانزستور — باعث مشترك (انحياز ثابت، باعث، مقسم جهد)" },
    objective: {
      en: "KL-23003 block a: set the Q-point (VCE = ½VCC), draw the DC load line and measure AC gain and phase of the CE amplifier.",
      ar: "block a في KL-23003: ضبط نقطة التشغيل (VCE = ½VCC) ورسم خط الحمل وقياس الكسب والطور للمكبر باعث مشترك.",
    },
    steps: [
      {
        title: { en: "A — Fixed bias (Fig. 5.3), DC", ar: "أ — الانحياز الثابت (الشكل 5.3)، التيار المستمر" },
        text: {
          en: "+12V of the KL-21001 to the module's +12V supply socket (it feeds TP4). Base: clip R1 (47K) down to the node and the node to VR4's A, and patch the KL-21001 VR4 (1MΩ) A–B into VR4. Multimeter 1 (μA) from TP2 to the Q1 base (IB). Collector: clip R5 (3.3K) into the collector bar and put multimeter 2 (mA) from the bar to the collector (IC); the DC VOLTAGE meter of the KL-21001 across C–E. Clip the emitter line straight to the GND bar. Turn VR4 for IB = 0 (cut-off) and for saturation, then set VCE ≈ ½VCC and record VBE, IB, IC (Table 1).",
          ar: "وصّل +12V من جهاز KL-21001 إلى مقبس +12V في صف التغذية للبورد (يغذي TP4). القاعدة: اربط R1 (47K) بمشبك إلى العقدة، والعقدة إلى A الخاص بـ VR4، واربط VR4 (1MΩ) من جهاز KL-21001 بطرفيها A–B مكان VR4. الملتيميتر 1 (μA) من TP2 إلى قاعدة Q1 (IB). الجامع: اربط R5 (3.3K) بمشبك إلى قضيب الجامع، وضع الملتيميتر 2 (mA) من القضيب إلى الجامع (IC)، ومقياس الفولتية الرقمي للجهاز بين C و E. اربط خط الباعث مباشرة بقضيب الأرضي. دوّر VR4 حتى IB = 0 (القطع) ثم حتى الإشباع، ثم اضبط VCE ≈ ½VCC وسجّل VBE و IB و IC (الجدول 1).",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["m:a.r1", "m:a.n1", "red", "clip"],
          ["m:a.n1", "m:a.vr4A", "red", "clip"],
          ["tr:vr4.a", "m:a.vr4A", "yellow"],
          ["tr:vr4.b", "m:a.B", "yellow"],
          ["tr:dvm.v", "m:a.qc", "yellow"],
          ["tr:dvm.com", "m:a.tp3", "black"],
          ["m:a.r5", "m:a.k2", "red", "clip"],
          ["m:a.r8l", "m:a.g4", "black", "clip"],
        ],
        leads: { "dmm.v": "m:a.tp2", "dmm.com": "m:a.qb", "dmm2.v": "m:a.k5", "dmm2.com": "m:a.qc", "osc.ch1": null, "osc.ch2": null },
        dmmMode: "dca",
        dmm2Mode: "dca",
        knobs: { vr4: 0.97 },
      },
      {
        title: { en: "A — Fixed bias, AC gain", ar: "أ — الانحياز الثابت، الكسب" },
        text: {
          en: "Keep the fixed-bias circuit. Signal generator to TP1 (IN, 1 kHz sine), CH1 on TP1 and CH2 on TP5 (OUT, AC). Raise the amplitude to the largest undistorted output and record Vi, Vo, Av and the phase.",
          ar: "أبقِ دائرة الانحياز الثابت. مولّد الإشارة إلى TP1 (IN، جيبية 1kHz)، و CH1 على TP1 و CH2 على TP5 (OUT، AC). زد السعة حتى أكبر خرج بلا تشوه وسجّل Vi و Vo و Av والطور.",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["m:a.r1", "m:a.n1", "red", "clip"],
          ["m:a.n1", "m:a.vr4A", "red", "clip"],
          ["tr:vr4.a", "m:a.vr4A", "yellow"],
          ["tr:vr4.b", "m:a.B", "yellow"],
          ["tr:dvm.v", "m:a.qc", "yellow"],
          ["tr:dvm.com", "m:a.tp3", "black"],
          ["m:a.r5", "m:a.k2", "red", "clip"],
          ["m:a.r8l", "m:a.g4", "black", "clip"],
          ["tr:fg.out", "m:a.tp1", "green"],
        ],
        leads: { "osc.ch1": "m:a.tp1", "osc.ch2": "m:a.tp5", "dmm.v": "m:a.tp2", "dmm.com": "m:a.qb", "dmm2.v": "m:a.k5", "dmm2.com": "m:a.qc" },
        dmmMode: "dca",
        dmm2Mode: "dca",
        knobs: { "fg.func": 0, "fg.amp": fg(0.02), ...F1K, vr4: 0.97 },
        scope: { tdiv: 500e-6, ch: [{ vdiv: 0.05, coupling: "AC" }, { vdiv: 1, coupling: "AC" }] },
      },
      {
        title: { en: "B — Emitter self-bias (Fig. 5.4)", ar: "ب — انحياز الباعث الذاتي (الشكل 5.4)" },
        text: {
          en: "Same base circuit (R1 47K + VR4) and the same two multimeters (IB, IC). Collector: clip R6 (2.2K) into the collector bar. Emitter: patch the KL-21001 VR1 (1KΩ) A–B into VR1 (emitter to the left socket) and clip that socket to the GND bar. With VR1 at minimum set VC = ½VCC with VR4 and record; then VR1 at maximum and repeat. Finally apply the signal and compare the gain.",
          ar: "نفس دائرة القاعدة (R1 47K + VR4) ونفس الملتيميترين (IB و IC). الجامع: اربط R6 (2.2K) بمشبك إلى قضيب الجامع. الباعث: اربط VR1 (1KΩ) من جهاز KL-21001 بطرفيها A–B مكان VR1 (من الباعث إلى المقبس الأيسر) واربط ذلك المقبس بقضيب الأرضي. مع VR1 على الأدنى اضبط VC = ½VCC بواسطة VR4 وسجّل؛ ثم VR1 على الأعلى وكرر. أخيراً أدخل الإشارة وقارن الكسب.",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["m:a.r1", "m:a.n1", "red", "clip"],
          ["m:a.n1", "m:a.vr4A", "red", "clip"],
          ["tr:vr4.a", "m:a.vr4A", "yellow"],
          ["tr:vr4.b", "m:a.B", "yellow"],
          ["tr:dvm.v", "m:a.qc", "yellow"],
          ["tr:dvm.com", "m:a.tp3", "black"],
          ["m:a.r6", "m:a.k1", "red", "clip"],
          ["tr:vr1.a", "m:a.v1A", "blue"],
          ["tr:vr1.b", "m:a.v1B", "blue"],
          ["m:a.v1l", "m:a.g1", "black", "clip"],
          ["tr:fg.out", "m:a.tp1", "green"],
        ],
        leads: { "osc.ch1": "m:a.tp1", "osc.ch2": "m:a.tp5", "dmm.v": "m:a.tp2", "dmm.com": "m:a.qb", "dmm2.v": "m:a.k5", "dmm2.com": "m:a.qc" },
        dmmMode: "dca",
        dmm2Mode: "dca",
        knobs: { vr4: 0.7, vr1: 0, "fg.func": 0, "fg.amp": fg(0.02), ...F1K },
        scope: { ch: [{ vdiv: 0.05, coupling: "AC" }, { vdiv: 1, coupling: "AC" }] },
      },
      {
        title: { en: "C — Voltage-divider bias (Fig. 5.5)", ar: "ج — انحياز مقسم الجهد (الشكل 5.5)" },
        text: {
          en: "Base: R1 47K from +12V to the node as before, VR4 at minimum, and clip the node's left socket down to VR2: patch the KL-21001 VR2 (10KΩ) A–B into VR2 (with R2 1K to GND). Collector: clip R4 (4.7K) into the collector bar (multimeters 1 and 2 stay on IB and IC). Emitter: clip R7 (1K) and C2 (22µ bypass) to the GND bar. Adjust VR2 for VCE = ½VCC, then apply the signal and record; remove the C2 clip and repeat (Tables 5–7).",
          ar: "القاعدة: R1 47K من +12V إلى العقدة كما سبق، و VR4 على الأدنى، واربط المقبس الأيسر للعقدة بمشبك إلى VR2: اربط VR2 (10KΩ) من جهاز KL-21001 بطرفيها A–B مكان VR2 (مع R2 1K إلى الأرضي). الجامع: اربط R4 (4.7K) بمشبك إلى قضيب الجامع (الملتيميتر 1 و 2 يبقيان على IB و IC). الباعث: اربط R7 (1K) و C2 (22µ تمرير) بقضيب الأرضي. اضبط VR2 ليكون VCE = ½VCC، ثم أدخل الإشارة وسجّل؛ انزع مشبك C2 وكرر (الجداول 5–7).",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["m:a.r1", "m:a.n1", "red", "clip"],
          ["m:a.n1", "m:a.vr4A", "red", "clip"],
          ["tr:vr4.a", "m:a.vr4A", "yellow"],
          ["tr:vr4.b", "m:a.B", "yellow"],
          ["m:a.n1l", "m:a.v2t", "red", "clip"],
          ["tr:vr2.a", "m:a.v2A", "white"],
          ["tr:vr2.b", "m:a.v2B", "white"],
          ["tr:dvm.v", "m:a.qc", "yellow"],
          ["tr:dvm.com", "m:a.tp3", "black"],
          ["m:a.r4", "m:a.k3", "red", "clip"],
          ["m:a.r7l", "m:a.g3", "black", "clip"],
          ["m:a.c2l", "m:a.g2", "black", "clip"],
          ["tr:fg.out", "m:a.tp1", "green"],
        ],
        leads: { "osc.ch1": "m:a.tp1", "osc.ch2": "m:a.tp5", "dmm.v": "m:a.tp2", "dmm.com": "m:a.qb", "dmm2.v": "m:a.k5", "dmm2.com": "m:a.qc" },
        dmmMode: "dca",
        dmm2Mode: "dca",
        knobs: { vr4: 0, vr2: 0.75, "fg.func": 0, "fg.amp": fg(0.02), ...F1K },
        scope: { ch: [{ vdiv: 0.05, coupling: "AC" }, { vdiv: 1, coupling: "AC" }] },
      },
    ],
    tables: [
      {
        id: "t51",
        title: { en: "DC (Q-point) — Tables 1 and 5", ar: "نقطة التشغيل — الجدولان 1 و 5" },
        cols: ["IC", "IB", "β", "VCE", "VBE"],
        rows: ["Fixed — measured", "Fixed — theoretical", "Emitter VR1 min — measured", "Emitter VR1 min — theoretical", "Emitter VR1 max — measured", "Emitter VR1 max — theoretical", "Divider — measured", "Divider — theoretical"],
      },
      {
        id: "t52",
        title: { en: "AC — Tables 2, 3, 4, 6 and 7", ar: "الإشارة المتناوبة — الجداول 2 و 3 و 4 و 6 و 7" },
        cols: ["Vi p-p", "Vo p-p", "Av", "Phase"],
        rows: ["Fixed (2)", "Emitter VR1 min (3)", "Emitter VR1 max (4)", "Divider + C2 (6)", "Divider no C2 (7)"],
      },
    ],
  },
  /* ============================ EXP 6 ============================ */
  {
    id: "ex6",
    no: "6",
    module: "kl23003",
    title: { en: "C.B. Amplifier, Transistor Switch, Cascade", ar: "مكبر قاعدة مشتركة، الترانزستور كمفتاح، المكبر المتتالي" },
    objective: {
      en: "KL-23003: common-base amplifier (block b), transistor in saturation / cut-off (block c), and a two-stage RC-coupled cascade (block a → block c).",
      ar: "KL-23003: مكبر القاعدة المشتركة (block b)، الترانزستور في حالتي التشبع والقطع (block c)، ومكبر من مرحلتين مقترن بالمتسعات (block a ← block c).",
    },
    steps: [
      {
        title: { en: "1. Common base (Fig. 6.1)", ar: "1. القاعدة المشتركة (الشكل 6.1)" },
        text: {
          en: "Block b. +12V of the KL-21001 to the module's +12V supply socket. Base bias: R11 (22K) from +12V and the KL-21001 VR2 (10KΩ) patched into A, B, C; C4 (100µ) holds the base at AC ground. Multimeter 2 (mA) from the socket above the collector (R12 3.3K, TP5) to the collector (IC); multimeter 1 (mA) from TP3 (Va) to the emitter (IE); the DC VOLTAGE meter of the KL-21001 on the collector. No signal: adjust VR2 so VC = VCB ≈ ½VCC. Then the signal to TP1 (1 kHz), CH1 on TP1, CH2 on TP5; measure Va, Vb and the gain (Table 1).",
          ar: "Block b. وصّل +12V من جهاز KL-21001 إلى مقبس +12V في صف التغذية للبورد. انحياز القاعدة: R11 (22K) من +12V، و VR2 (10KΩ) من جهاز KL-21001 مربوطة بالمقابس A و B و C؛ و C4 (100µ) تثبّت القاعدة على أرضي متناوب. الملتيميتر 2 (mA) من المقبس فوق الجامع (R12 3.3K، TP5) إلى الجامع (IC)؛ والملتيميتر 1 (mA) من TP3 (Va) إلى الباعث (IE)؛ ومقياس الفولتية الرقمي للجهاز على الجامع. بدون إشارة اضبط VR2 ليكون VC = VCB ≈ ½VCC. ثم الإشارة إلى TP1 (1kHz)، و CH1 على TP1 و CH2 على TP5؛ قس Va و Vb والكسب (الجدول 1).",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["tr:vr2.a", "m:b.v2A", "white"],
          ["tr:vr2.b", "m:b.v2B", "white"],
          ["tr:vr2.c", "m:b.v2C", "white"],
          ["tr:dvm.v", "m:b.qc", "yellow"],
          ["tr:dvm.com", "tr:ps.gnd", "black"],
          ["tr:fg.out", "m:b.tp1", "green"],
        ],
        leads: { "osc.ch1": "m:b.tp1", "osc.ch2": "m:b.tp5", "dmm.v": "m:b.qe", "dmm.com": "m:b.tp3", "dmm2.v": "m:b.ct", "dmm2.com": "m:b.qc" },
        dmmMode: "dca",
        dmm2Mode: "dca",
        knobs: { vr2: 0.66, "fg.func": 0, "fg.amp": fg(0.2), ...F1K },
        scope: { tdiv: 500e-6, ch: [{ vdiv: 0.1, coupling: "AC" }, { vdiv: 1, coupling: "AC" }] },
      },
      {
        title: { en: "2. Transistor as a switch (Fig. 6.2)", ar: "2. الترانزستور كمفتاح (الشكل 6.2)" },
        text: {
          en: "Block c. +12V to the supply socket (Vcc through R17 2.2K and the IC ammeter to the Q3 collector). +5V of the KL-21001 to the +5V socket: through R15 (22K) and multimeter 1 (μA) to the base (IB); multimeter 2 (mA) from R17 to the collector (IC). Clip the emitter to the GND rail and put the DC VOLTAGE meter of the KL-21001 across C–E. Read VBE, IB, IC and VCE (saturation); then remove the 5 V and read them again (cut-off) — Table 2.",
          ar: "Block c. وصّل +12V إلى مقبس التغذية (المصدر عبر R17 2.2K وأميتر IC إلى جامع Q3). وصّل +5V من جهاز KL-21001 إلى مقبس +5V: عبر R15 (22K) والملتيميتر 1 (μA) إلى القاعدة (IB)، والملتيميتر 2 (mA) من R17 إلى الجامع (IC). اربط الباعث بخط الأرضي وضع مقياس الفولتية الرقمي للجهاز بين C و E. اقرأ VBE و IB و IC و VCE (الإشباع)؛ ثم افصل 5V واقرأها مجدداً (القطع) — الجدول 2.",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["tr:ps.p5", "m:c.p5", "yellow"],
          ["m:c.e1", "m:c.g1", "black", "clip"],
          ["tr:dvm.v", "m:c.c1", "yellow"],
          ["tr:dvm.com", "m:c.e1", "black"],
        ],
        leads: { "dmm.v": "m:c.r15", "dmm.com": "m:c.bb", "dmm2.v": "m:c.r17", "dmm2.com": "m:c.c1", "osc.ch1": null, "osc.ch2": null },
        dmmMode: "dca",
        dmm2Mode: "dca",
      },
      {
        title: { en: "3. Cascade (two stages)", ar: "3. المكبر المتتالي (مرحلتان)" },
        text: {
          en: "Stage 1 = block a (Q1, fixed bias with VR4, R5 collector, R7 with C2 bypass); stage 2 = block c (Q3: the KL-21001 VR3 patched into block c's A, B, C with R13 and R14 to the base, R17 collector, R16 emitter). Wire TP5 of block a to IN of block c (C5 couples the stages). The board's parts differ from the manual's Fig. 6.3 (there stage 1 has an unbypassed 5.1K emitter resistor and stage 2 a 1K resistor bypassed by C3), so the gains differ from the figure's, but the method is the same. With no signal adjust VR4 then VR3 so VC1 and VC2 ≈ ½VCC. Then a few mV at 1 kHz to TP1, CH1 on TP1 and CH2 on the Q3 collector (AC); measure Vb1, Vc1, Vb2 and Vout.",
          ar: "المرحلة 1 = block a (Q1، انحياز ثابت بـ VR4، الجامع R5، و R7 مع متسعة التمرير C2)؛ المرحلة 2 = block c (Q3: اربط VR3 من جهاز KL-21001 بالمقابس A و B و C في block c مع R13 و R14 إلى القاعدة، والجامع R17، والباعث R16). وصّل TP5 في block a إلى IN في block c (المتسعة C5 تربط المرحلتين). قيم عناصر اللوحة تختلف عن الشكل 6.3 في الكراسة (هناك مقاومة باعث 5.1K بلا تمرير في المرحلة الأولى، و 1K ممررة بـ C3 في الثانية)، لذا تختلف قيم الكسب عن الشكل لكن الطريقة نفسها. بدون إشارة اضبط VR4 ثم VR3 ليكون VC1 و VC2 ≈ ½VCC. ثم أدخل بضعة mV بتردد 1kHz إلى TP1، و CH1 على TP1 و CH2 على جامع Q3 (AC)؛ قس Vb1 و Vc1 و Vb2 و Vout.",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["m:a.r1", "m:a.n1", "red", "clip"],
          ["m:a.n1", "m:a.vr4A", "red", "clip"],
          ["tr:vr4.a", "m:a.vr4A", "yellow"],
          ["tr:vr4.b", "m:a.B", "yellow"],
          ["m:a.tp2", "m:a.qb", "red", "clip"],
          ["m:a.r5", "m:a.k2", "red", "clip"],
          ["m:a.k5", "m:a.qc", "red", "clip"],
          ["m:a.r7l", "m:a.g3", "black", "clip"],
          ["m:a.c2l", "m:a.g2", "black", "clip"],
          ["m:a.tp5", "m:c.in", "green"],
          ["tr:vr3.a", "m:c.v2A", "blue"],
          ["tr:vr3.b", "m:c.v2B", "blue"],
          ["tr:vr3.c", "m:c.v2C", "blue"],
          ["m:c.r14", "m:c.qb", "red", "clip"],
          ["m:c.r17", "m:c.c1", "red", "clip"],
          ["tr:fg.out", "m:a.tp1", "green"],
        ],
        leads: { "osc.ch1": "m:a.tp1", "osc.ch2": "m:c.c1", "dmm.v": "m:a.qc", "dmm.com": "tr:ps.gnd", "dmm2.v": null, "dmm2.com": null },
        dmmMode: "dcv",
        knobs: { "fg.func": 0, "fg.amp": fg(0.004), ...F1K, vr4: 0.75, vr3: 0.36 },
        scope: { ch: [{ vdiv: 0.05, coupling: "AC", probe: 1 }, { vdiv: 1, coupling: "AC" }] },
      },
    ],
    tables: [
      { id: "t61", title: { en: "Table 1 (C.B.)", ar: "الجدول 1 (قاعدة مشتركة)" }, cols: ["VIN p-p", "Ve p-p", "VOUT p-p", "Ai", "Av", "Zi"], rows: ["CB"] },
      { id: "t62", title: { en: "Table 2 (switch)", ar: "الجدول 2 (مفتاح)" }, cols: ["VBE", "IB", "IC", "VCE"], rows: ["Saturation", "Cut-off"] },
      { id: "t63", title: { en: "Table 3 (cascade)", ar: "الجدول 3 (متتالي)" }, cols: ["Vin", "Vb1", "Vc1", "Vb2", "Vout"], rows: ["Stage 1", "Stage 2", "Overall"] },
    ],
  },
  /* ============================ EXP 7 ============================ */
  {
    id: "ex7",
    no: "7",
    module: "kl23004",
    title: { en: "FET – Characteristics", ar: "خواص الترانزستور FET" },
    objective: {
      en: "Understand the basic characteristics of the JFET: measure IDSS, plot the output characteristic ID–VDS for VGS = 0 … −4 V, measure VGS(off) and plot the transfer characteristic ID–VGS of the 2SK30 (Q3) on KL-23004 block b. ID = IDSS (1 − VGS / VGS(off))².",
      ar: "فهم الخواص الأساسية للترانزستور JFET: قياس IDSS، ورسم منحني الخرج ID–VDS عند VGS = 0 … −4V، وقياس VGS(off)، ورسم منحني الانتقال ID–VGS للترانزستور 2SK30 (Q3) في block b من KL-23004. ID = IDSS (1 − VGS / VGS(off))².",
    },
    steps: [
      {
        title: { en: "A. Measurement of IDSS — wire Fig. 1", ar: "A. قياس IDSS — توصيل الشكل 1" },
        text: {
          en: "Connect the circuit of Fig. 1: ADJUST POWER V+ of the KL-21001 to the module's V+ supply socket and GND to ⏚. Gate to ground: TP2 to the GND rail, and source S of Q3 to the socket under it. Drain D to the top of R6 (1K). Multimeter 2 (mA) is the ammeter between V+ (red) and the bottom of R6 (COM). Multimeter 1 (DC V) across D–S reads VDS.",
          ar: "وصّل دائرة الشكل 1: V+ من ADJUST POWER في جهاز KL-21001 إلى مقبس V+ في صف التغذية للبورد و GND إلى ⏚. البوابة إلى الأرضي: TP2 إلى خط الأرضي، والمصدر S للترانزستور Q3 إلى المقبس الذي تحته. المصرف D إلى أعلى R6 (1K). الملتيميتر 2 (mA) هو الأميتر بين V+ (الأحمر) وأسفل R6 (COM). الملتيميتر 1 (DC V) بين D و S يقرأ VDS.",
        },
        wires: [
          ["tr:adj.vp", "m:p.vp", "red"],
          ["tr:ps.gnd", "m:p.gnd", "black"],
          ["m:b.tp2", "m:b.g1", "black"],
          ["m:b.s3", "m:b.g2", "black"],
          ["m:b.d3", "m:b.r6t", "yellow"],
        ],
        leads: { "dmm.v": "m:b.d3", "dmm.com": "m:b.s3", "dmm2.v": "m:b.vp", "dmm2.com": "m:b.r6b" },
        dmmMode: "dcv",
        dmm2Mode: "dca",
        knobs: { "adj.v": 0.42 },
        expect: { en: "VDS ≈ 5 V and ID ≈ 4.3 mA: the channel is in saturation and ID hardly changes with VDS.", ar: "VDS ≈ 5V و ID ≈ 4.3mA: القناة في منطقة الإشباع ولا يتغير ID كثيراً مع VDS." },
      },
      {
        title: { en: "A. Table 1 (VGS = 0) — find IDSS", ar: "A. الجدول 1 (VGS = 0) — إيجاد IDSS" },
        text: {
          en: "Raise VDD with the ADJUST POWER knob (3 – 18 V) and record ID for VDS = 0.5 … 10 V in Table 1 (row VGS = 0). The supply starts at 3 V, so the lowest VDS is about 1 V; for 0.5 V patch the KL-21001 VR1 (1KΩ, A–B) in series with R6. ID rises steeply (ohmic region) then levels off: the flat value is IDSS.",
          ar: "ارفع VDD بمقبض ADJUST POWER (3 – 18V) وسجّل ID عند VDS = 0.5 … 10V في الجدول 1 (صف VGS = 0). يبدأ المصدر من 3V لذا أقل VDS حوالي 1V؛ ولقيمة 0.5V اربط VR1 (1KΩ، A–B) من جهاز KL-21001 على التوالي مع R6. يرتفع ID بسرعة (المنطقة الأومية) ثم يستقر: القيمة الثابتة هي IDSS.",
        },
        wires: [
          ["tr:adj.vp", "m:p.vp", "red"],
          ["tr:ps.gnd", "m:p.gnd", "black"],
          ["m:b.tp2", "m:b.g1", "black"],
          ["m:b.s3", "m:b.g2", "black"],
          ["m:b.d3", "m:b.r6t", "yellow"],
        ],
        leads: { "dmm.v": "m:b.d3", "dmm.com": "m:b.s3", "dmm2.v": "m:b.vp", "dmm2.com": "m:b.r6b" },
        dmmMode: "dcv",
        dmm2Mode: "dca",
        knobs: { "adj.v": 0.75 },
        expect: { en: "At VDS ≈ 10 V: ID ≈ IDSS ≈ 4.6 mA.", ar: "عند VDS ≈ 10V يكون ID ≈ IDSS ≈ 4.6mA." },
      },
      {
        title: { en: "B. Output characteristic — VGS from VR4", ar: "B. منحني الخرج — VGS من VR4" },
        text: {
          en: "Take the gate off ground. Patch the KL-21001 VR4 (1MΩ) into A, B, C of block b (C is grounded), feed −12V of the KL-21001 to the module's −12V socket and from the −12V socket of block b to the socket beside A. Join TP1 (wiper) to TP2 (gate). The DC VOLTAGE meter of the KL-21001 between TP1 and ground reads VGS. Set VGS = −0.5, −1, −1.5, −2, −2.5, −3, −4 V with VR4 and for each one repeat the VDS sweep (Tables 2 – 8).",
          ar: "افصل البوابة عن الأرضي. اربط VR4 (1MΩ) من جهاز KL-21001 بالمقابس A و B و C في block b (C مؤرض)، ووصّل −12V من الجهاز إلى مقبس −12V في صف التغذية، ومن مقبس −12V في block b إلى المقبس المجاور لـ A. اربط TP1 (المنزلق) بـ TP2 (البوابة). مقياس DC VOLTAGE في الجهاز بين TP1 والأرضي يقرأ VGS. اضبط VGS = −0.5 و −1 و −1.5 و −2 و −2.5 و −3 و −4V بواسطة VR4 وكرر لكل قيمة مسح VDS (الجداول 2 – 8).",
        },
        wires: [
          ["tr:adj.vp", "m:p.vp", "red"],
          ["tr:ps.gnd", "m:p.gnd", "black"],
          ["tr:ps.m12", "m:p.m12", "blue"],
          ["m:b.m12", "m:b.a1", "blue"],
          ["tr:vr4.a", "m:b.A", "white"],
          ["tr:vr4.b", "m:b.B", "white"],
          ["tr:vr4.c", "m:b.C", "white"],
          ["m:b.tp1", "m:b.tp2", "green"],
          ["m:b.s3", "m:b.g2", "black"],
          ["m:b.d3", "m:b.r6t", "yellow"],
          ["tr:dvm.v", "m:b.tp1", "yellow"],
          ["tr:dvm.com", "m:b.g1", "black"],
        ],
        leads: { "dmm.v": "m:b.d3", "dmm.com": "m:b.s3", "dmm2.v": "m:b.vp", "dmm2.com": "m:b.r6b" },
        dmmMode: "dcv",
        dmm2Mode: "dca",
        knobs: { "adj.v": 0.42, vr4: 1 - 1 / 12 },
        expect: { en: "VGS = −1 V: ID levels off near 2.2 mA — every step of VGS gives a lower curve.", ar: "عند VGS = −1V يستقر ID قرب 2.2mA — كل خطوة في VGS تعطي منحنياً أوطأ." },
      },
      {
        title: { en: "C. Measurement of VGS(off) — Fig. 2", ar: "C. قياس VGS(off) — الشكل 2" },
        text: {
          en: "Connect Fig. 2: feed the drain from the fixed +12V (module +12V socket) through the ammeter and R6 (1K); keep the gate on the VR4 wiper with 12 V across VR4. Turn VR4 until ID = 0, then read VGS with multimeter 1 between G (TP2) and S. This is VGS(off) (= −VP).",
          ar: "وصّل الشكل 2: غذِّ المصرف من +12V الثابت (مقبس +12V في البورد) عبر الأميتر و R6 (1K)، وأبقِ البوابة على منزلق VR4 وعليه 12V. دوّر VR4 حتى يصبح ID = 0 ثم اقرأ VGS بالملتيميتر 1 بين G (TP2) و S. هذه هي VGS(off) (= −VP).",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["tr:ps.m12", "m:p.m12", "blue"],
          ["tr:ps.gnd", "m:p.gnd", "black"],
          ["m:b.m12", "m:b.a1", "blue"],
          ["tr:vr4.a", "m:b.A", "white"],
          ["tr:vr4.b", "m:b.B", "white"],
          ["tr:vr4.c", "m:b.C", "white"],
          ["m:b.tp1", "m:b.tp2", "green"],
          ["m:b.s3", "m:b.g2", "black"],
          ["m:b.d3", "m:b.r6t", "yellow"],
        ],
        leads: { "dmm.v": "m:b.tp2", "dmm.com": "m:b.s3", "dmm2.v": "m:b.v12", "dmm2.com": "m:b.r6b" },
        dmmMode: "dcv",
        dmm2Mode: "dca",
        knobs: { vr4: 0.69 },
        expect: { en: "ID = 0 once VGS ≤ ≈ −3.5 V: VGS(off) ≈ −3.5 V for this 2SK30.", ar: "يصبح ID = 0 عندما VGS ≤ ≈ −3.5V: أي VGS(off) ≈ −3.5V لهذا الترانزستور 2SK30." },
      },
      {
        title: { en: "D. Transfer characteristic — Table 9", ar: "D. منحني الانتقال — الجدول 9" },
        text: {
          en: "With the Fig. 2 circuit, vary VGS with VR4 in steps of 0.5 V from 0 to −4 V and record ID in Table 9. Plot ID against VGS and compare with ID = IDSS (1 − VGS / VGS(off))² using your IDSS and VGS(off).",
          ar: "بدائرة الشكل 2 غيّر VGS بواسطة VR4 بخطوات 0.5V من 0 إلى −4V وسجّل ID في الجدول 9. ارسم ID مقابل VGS وقارنه بالعلاقة ID = IDSS (1 − VGS / VGS(off))² باستخدام قيمتي IDSS و VGS(off) اللتين قستهما.",
        },
        wires: [
          ["tr:ps.p12", "m:p.v12", "red"],
          ["tr:ps.m12", "m:p.m12", "blue"],
          ["tr:ps.gnd", "m:p.gnd", "black"],
          ["m:b.m12", "m:b.a1", "blue"],
          ["tr:vr4.a", "m:b.A", "white"],
          ["tr:vr4.b", "m:b.B", "white"],
          ["tr:vr4.c", "m:b.C", "white"],
          ["m:b.tp1", "m:b.tp2", "green"],
          ["m:b.s3", "m:b.g2", "black"],
          ["m:b.d3", "m:b.r6t", "yellow"],
        ],
        leads: { "dmm.v": "m:b.tp2", "dmm.com": "m:b.s3", "dmm2.v": "m:b.v12", "dmm2.com": "m:b.r6b" },
        dmmMode: "dcv",
        dmm2Mode: "dca",
        knobs: { vr4: 1 - 1.5 / 12 },
        expect: { en: "VGS = −1.5 V: ID ≈ 1.5 mA — the square law.", ar: "عند VGS = −1.5V يكون ID ≈ 1.5mA — العلاقة التربيعية." },
      },
    ],
    tables: [
      {
        id: "t71",
        title: { en: "Tables 1 – 8: ID (mA) against VDS (V) — output characteristic", ar: "الجداول 1 – 8: ID (mA) مقابل VDS (V) — منحني الخرج" },
        cols: ["0.5", "1", "1.5", "2", "2.5", "3", "5", "7", "9", "10"],
        rows: ["VGS = 0", "VGS = −0.5", "VGS = −1", "VGS = −1.5", "VGS = −2", "VGS = −2.5", "VGS = −3", "VGS = −4"],
      },
      { id: "t72", title: { en: "IDSS and VGS(off)", ar: "IDSS و VGS(off)" }, cols: ["IDSS (mA)", "VGS(off) (V)", "VP (V)"], rows: ["Measured"] },
      {
        id: "t73",
        title: { en: "Table 9: ID (mA) against VGS (V) — transfer characteristic", ar: "الجدول 9: ID (mA) مقابل VGS (V) — منحني الانتقال" },
        cols: ["0", "-0.5", "-1", "-1.5", "-2", "-2.5", "-3", "-3.5", "-4"],
        rows: ["ID measured", "ID = IDSS(1−VGS/VGS(off))²"],
      },
    ],
    questions: [
      { en: "From Table 1, what is IDSS? Where does the ohmic region end?", ar: "من الجدول 1، ما قيمة IDSS؟ وأين تنتهي المنطقة الأومية؟" },
      { en: "Why is the JFET called a voltage-controlled device while the BJT is current controlled?", ar: "لماذا يسمى JFET جهازاً متحكَّماً بالجهد بينما BJT متحكَّم بالتيار؟" },
      { en: "Compare the measured transfer curve with ID = IDSS(1 − VGS/VGS(off))². Why is the gate current practically zero?", ar: "قارن منحني الانتقال المقاس مع ID = IDSS(1 − VGS/VGS(off))². لماذا يكون تيار البوابة صفراً تقريباً؟" },
    ],
  },
  /* ============================ RC / RL (KL-23002 block d) ============================ */
  {
    id: "rc",
    no: "A",
    module: "kl23002",
    title: { en: "RC and RL Circuits — Integrator and Differentiator", ar: "دوائر RC و RL — المكامل والمفاضل" },
    objective: {
      en: "KL-23002 block d: pick a series element from the left column and a shunt element from the right row with clips; watch a 1 kHz square wave integrated and differentiated, and the RC low-pass response.",
      ar: "block d في KL-23002: اختر عنصراً متوالياً من العمود الأيسر وعنصراً على التوازي من الصف الأيمن بالمشابك؛ وشاهد موجة مربعة 1kHz بعد التكامل والتفاضل، واستجابة مرشح RC للترددات المنخفضة.",
    },
    steps: [
      {
        title: { en: "RC integrator: R11 → C10", ar: "المكامل RC: R11 ← C10" },
        text: {
          en: "Square wave 5 Vp-p, 1 kHz into IN. Clip R11 (100K) to the middle bar and C10 (0.01µ) down to the GND rail: τ = RC = 1 ms, twice the half period. CH1 on TP1, CH2 on TP2: the output is a small triangle wave.",
          ar: "موجة مربعة 5Vp-p و 1kHz إلى IN. اربط R11 (100K) بالقضيب الأوسط و C10 (0.01µ) إلى خط الأرضي: τ = RC = 1ms أي ضعف نصف الدورة. CH1 على TP1 و CH2 على TP2: الخرج موجة مثلثية صغيرة.",
        },
        wires: [
          ["tr:fg.out", "m:d.in", "green"],
          ["m:d.s5", "m:d.k5", "red", "clip"],
          ["m:d.b10", "m:d.r1", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:d.tp1", "osc.ch2": "m:d.tp2" },
        knobs: { "fg.func": 2, "fg.amp": fg(5), ...F1K },
        scope: { tdiv: 500e-6, ch: [{ vdiv: 2, coupling: "DC" }, { vdiv: 0.5, coupling: "AC" }] },
      },
      {
        title: { en: "RC differentiator: C9 → VR3", ar: "المفاضل RC: C9 ← VR3" },
        text: {
          en: "Clip C9 (0.01µ) to the bar instead; for the shunt resistor patch the KL-21001 VR3 (100KΩ) A–B into the VR3 at the right and clip it to the rail. With VR3 ≈ 10K (τ = 0.1 ms) the output is a train of spikes at every edge.",
          ar: "اربط C9 (0.01µ) بالقضيب بدلاً من ذلك؛ ولمقاومة التوازي اربط VR3 (100KΩ) من جهاز KL-21001 بطرفيها A–B بـ VR3 في اليمين واربطها بالخط. عند VR3 ≈ 10K (τ = 0.1ms) يكون الخرج نبضات حادة عند كل حافة.",
        },
        wires: [
          ["tr:fg.out", "m:d.in", "green"],
          ["m:d.s3", "m:d.k3", "red", "clip"],
          ["tr:vr3.a", "m:d.v3bA", "blue"],
          ["tr:vr3.b", "m:d.bv3", "blue"],
          ["m:d.bv3", "m:d.r6", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:d.tp1", "osc.ch2": "m:d.tp2" },
        knobs: { "fg.func": 2, "fg.amp": fg(5), ...F1K, vr3: 0.1 },
        scope: { tdiv: 500e-6, ch: [{ vdiv: 2, coupling: "DC" }, { vdiv: 2, coupling: "DC" }] },
      },
      {
        title: { en: "RL circuit: VR1 + R9 → L2", ar: "دائرة RL: VR1 + R9 ← L2" },
        text: {
          en: "Patch the KL-21001 VR1 (1KΩ) A–B between TP1 and B, clip R9 (1K) to the bar and L2 (100mH) down to the rail. τ = L/R ≈ 0.1 ms: the voltage across L spikes at each edge and decays. Turn VR1 and watch τ change.",
          ar: "اربط VR1 (1KΩ) من جهاز KL-21001 بطرفيها A–B بين TP1 و B، واربط R9 (1K) بالقضيب و L2 (100mH) إلى الخط. τ = L/R ≈ 0.1ms: الجهد على الملف يقفز عند كل حافة ثم يضمحل. دوّر VR1 وشاهد تغيّر τ.",
        },
        wires: [
          ["tr:fg.out", "m:d.in", "green"],
          ["tr:vr1.a", "m:d.tp1", "white"],
          ["tr:vr1.b", "m:d.v1B", "white"],
          ["m:d.s2", "m:d.k2", "red", "clip"],
          ["m:d.bL2", "m:d.r5", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:d.tp1", "osc.ch2": "m:d.tp2" },
        knobs: { "fg.func": 2, "fg.amp": fg(5), ...F1K, vr1: 0 },
        scope: { tdiv: 500e-6, ch: [{ vdiv: 2, coupling: "DC" }, { vdiv: 2, coupling: "DC" }] },
      },
      {
        title: { en: "RC low-pass: R10 → C10 (sine)", ar: "مرشح RC للترددات المنخفضة: R10 ← C10 (جيبية)" },
        text: {
          en: "Sine wave into IN; clip R10 (10K) to the bar and C10 (0.01µ) to the rail. Near f = 1/(2πRC) ≈ 1.6 kHz the output is 0.707 of the input with −45°. Sweep the frequency and fill the table.",
          ar: "موجة جيبية إلى IN؛ اربط R10 (10K) بالقضيب و C10 (0.01µ) بالخط. قرب f = 1/(2πRC) ≈ 1.6kHz يكون الخرج 0.707 من الدخل بفرق طور −45°. غيّر التردد واملأ الجدول.",
        },
        wires: [
          ["tr:fg.out", "m:d.in", "green"],
          ["m:d.s4", "m:d.k4", "red", "clip"],
          ["m:d.b10", "m:d.r1", "black", "clip"],
        ],
        leads: { "osc.ch1": "m:d.tp1", "osc.ch2": "m:d.tp2" },
        knobs: { "fg.func": 0, "fg.amp": fg(4), "fg.range": 2, "fg.freq": (1.59 - 1) / 9 },
        scope: { tdiv: 200e-6, ch: [{ vdiv: 1, coupling: "AC" }, { vdiv: 1, coupling: "AC" }] },
      },
    ],
    tables: [{ id: "trc", title: { en: "Frequency response (R10, C10)", ar: "الاستجابة الترددية (R10، C10)" }, cols: ["f (Hz)", "Vin p-p", "Vout p-p", "phase"], rows: ["200", "500", "1k", "1.6k", "2k", "5k", "10k"] }],
  },
];

/* ------------------------------------------------------------------ */
/* Further circuits from the manuals, derived from the step they vary  */
/* ------------------------------------------------------------------ */
type W = NonNullable<StepDef["wires"]>[number];
function addStep(exId: string, afterTitle: string, step: StepDef) {
  const ex = EXPERIMENTS.find((e) => e.id === exId)!;
  const i = ex.steps.findIndex((s) => s.title.en.startsWith(afterTitle));
  ex.steps.splice(i < 0 ? ex.steps.length : i + 1, 0, step);
}
function stepOf(exId: string, title: string): StepDef {
  return EXPERIMENTS.find((e) => e.id === exId)!.steps.find((s) => s.title.en.startsWith(title))!;
}
/** a copy of `base` with some wires swapped: [old jack pair → new wire | null] */
function rewire(base: StepDef, swaps: [string, string, W | null][], add: W[] = []): W[] {
  const out: W[] = [];
  for (const w of base.wires ?? []) {
    const s = swaps.find(([a, b]) => (w[0] === a && w[1] === b) || (w[0] === b && w[1] === a));
    if (!s) out.push(w);
    else if (s[2]) out.push(s[2]);
  }
  return [...out, ...add];
}

{
  // Exp 1 — germanium diode CR2 (second row of Table 1.2) and the LED (3.4, on block e)
  const si = stepOf("ex1", "3.2 Forward V-I curve (Si");
  addStep("ex1", "3.2 Reverse bias", {
    ...si,
    title: { en: "3.2 Forward V-I curve (Ge, CR2)", ar: "3.2 منحني الانحياز الأمامي (جرمانيوم CR2)" },
    text: {
      en: "Same circuit, now on the germanium diode CR2: multimeter (mA) from the OUT row to the CR2 anode, the CR2 cathode clipped down to the bar and the bar to GND; DC VOLTAGE meter across CR2. Turn VR2 for VF = 0.1 … 0.28 V (second row of Table 1.2) — the Ge knee is near 0.2 – 0.3 V.",
      ar: "نفس الدائرة لكن على دايود الجرمانيوم CR2: الملتيميتر (mA) من صف OUT إلى أنود CR2، وكاثود CR2 بمشبك إلى القضيب والقضيب إلى الأرضي؛ ومقياس الفولتية الرقمي على طرفي CR2. دوّر VR2 لتكون VF = 0.1 … 0.28V (الصف الثاني من الجدول 1.2) — ركبة الجرمانيوم قرب 0.2 – 0.3V.",
    },
    wires: rewire(si, [
      ["m:a.d1k", "m:a.m2", ["m:a.d2k", "m:a.m3", "black", "clip"]],
      ["tr:dvm.v", "m:a.d1a", ["tr:dvm.v", "m:a.d2a", "yellow"]],
    ]),
    leads: { "dmm.v": "m:a.o2", "dmm.com": "m:a.d2a" },
    knobs: { vr2: 0.97 },
    expect: { en: "A few mA already at VF ≈ 0.3 V.", ar: "عدة mA عند VF ≈ 0.3V فقط." },
  });
  addStep("ex1", "3.3 Zener diode (CR3) reverse", {
    title: { en: "3.4 LED characteristic (block e, CR4)", ar: "3.4 منحني الثنائي الضوئي LED (block e، CR4)" },
    text: {
      en: "Block e: clip the +12V IN socket to R2 (470Ω) and patch the KL-21001 VR3 (100KΩ) A–B into the VR place between R2 and the LED CR4. Multimeter (mA) from the CR4 cathode to the bottom bar, and clip the bar to GND. DC VOLTAGE meter across CR4. Turn VR3 so VF takes the values of Table 1.5, record IF and how bright CR4 glows. A red LED conducts only from ≈ 1.7 V.",
      ar: "Block e: اربط مقبس +12V IN بمشبك إلى R2 (470Ω)، واربط VR3 (100KΩ) من جهاز KL-21001 بطرفيها A–B مكان VR بين R2 والثنائي CR4. الملتيميتر (mA) من كاثود CR4 إلى القضيب السفلي، واربط القضيب بالأرضي. مقياس الفولتية الرقمي على طرفي CR4. دوّر VR3 لتكون VF بقيم الجدول 1.5، وسجّل IF ودرجة إضاءة CR4. الثنائي الأحمر لا يوصل إلا من ≈ 1.7V.",
    },
    wires: [
      ["tr:ps.p12", "m:p.v12", "red"],
      ["m:e.v12", "m:e.r2", "red", "clip"],
      ["tr:vr3.a", "m:e.top", "white"],
      ["tr:vr3.b", "m:e.A", "white"],
      ["m:e.b0", "m:e.gnd", "black", "clip"],
      ["tr:dvm.v", "m:e.A", "yellow"],
      ["tr:dvm.com", "m:e.k4", "black"],
    ],
    leads: { "dmm.v": "m:e.k4", "dmm.com": "m:e.b1" },
    dmmMode: "dca",
    knobs: { vr3: 0.12 },
    expect: { en: "IF ≈ 0.8 mA at VF ≈ 1.8 V and CR4 glows dimly; at VF ≈ 1.9 V it is ≈ 6 mA and bright.", ar: "IF ≈ 0.8mA عند VF ≈ 1.8V ويضيء CR4 بخفوت؛ وعند VF ≈ 1.9V يصبح ≈ 6mA ويضيء بقوة." },
  });
  addStep("ex1", "3.4 LED characteristic", {
    title: { en: "3.4 LED reverse bias (Table 1.6)", ar: "3.4 الثنائي الضوئي بانحياز عكسي (الجدول 1.6)" },
    text: {
      en: "Turn off and re-locate the connections so the LED is reverse biased: VR3 now works as a voltage divider — A to the R2 side (VR place), C to the GND socket of block e and the wiper B to the CR4 cathode. Multimeter (μA) from the CR4 anode to the bottom bar, bar to GND. DC VOLTAGE meter across CR4 (red on the cathode). Turn VR3 for VR = 1 … 5 V (Table 1.6). The LED stays dark and the current is tiny: the multimeter mostly reads the ≈ 0.1 μA per volt drawn by the 10 MΩ DC voltmeter.",
      ar: "أطفئ الأجهزة وأعد ترتيب التوصيلات ليكون الثنائي بانحياز عكسي: تعمل VR3 الآن كمقسم جهد — A إلى جهة R2 (مكان VR)، و C إلى مقبس الأرضي في block e، والطرف الأوسط B إلى كاثود CR4. الملتيميتر (μA) من أنود CR4 إلى القضيب السفلي، والقضيب إلى الأرضي. مقياس الفولتية الرقمي على طرفي CR4 (الأحمر على الكاثود). دوّر VR3 لتكون VR = 1 … 5V (الجدول 1.6). يبقى الثنائي مطفأً والتيار ضئيل جداً: يقرأ الملتيميتر غالباً ≈ 0.1μA لكل فولت يسحبها مقياس الفولتية (10MΩ).",
    },
    wires: [
      ["tr:ps.p12", "m:p.v12", "red"],
      ["m:e.v12", "m:e.r2", "red", "clip"],
      ["tr:vr3.a", "m:e.top", "white"],
      ["tr:vr3.c", "m:e.gnd", "white"],
      ["tr:vr3.b", "m:e.k4", "white"],
      ["m:e.b0", "m:e.gnd", "black", "clip"],
      ["tr:dvm.v", "m:e.k4", "yellow"],
      ["tr:dvm.com", "m:e.A", "black"],
    ],
    leads: { "dmm.v": "m:e.A", "dmm.com": "m:e.b1" },
    dmmMode: "dca",
    knobs: { vr3: 0.7 },
    expect: { en: "IR well under 1 μA; no light.", ar: "IR أقل بكثير من 1μA؛ ولا إضاءة." },
  });
  const ex1 = EXPERIMENTS.find((e) => e.id === "ex1")!;
  ex1.tables.splice(2, 0, {
    id: "t12g",
    title: { en: "Table 1.2 — forward (Ge, CR2)", ar: "الجدول 1.2 — أمامي (جرمانيوم CR2)" },
    cols: ["VF (V)", "IF (mA)"],
    rows: ["0.1", "0.15", "0.175", "0.18", "0.19", "0.2", "0.21", "0.23", "0.25", "0.27", "0.28"],
  });
  ex1.tables.push(
    { id: "t15", title: { en: "Table 1.5 — LED forward", ar: "الجدول 1.5 — LED أمامي" }, cols: ["VF (V)", "IF (mA)", "Illumination"], rows: ["1.7", "1.75", "1.8", "1.85", "1.9", "1.95"] },
    { id: "t16", title: { en: "Table 1.6 — LED reverse", ar: "الجدول 1.6 — LED عكسي" }, cols: ["VR (V)", "IR (μA)", "Illumination"], rows: ["1", "2", "3", "4", "5"] },
  );

  // Exp 2 — Zener double clipper (block c) and the biased clampers with E = ±3 V
  addStep("ex2", "2.6.2 Parallel clipper", {
    title: { en: "Zener clipper (CR10, CR11)", ar: "القاطع بالزينر (CR10، CR11)" },
    text: {
      en: "Block c: signal into TP1 → R4 (10K) → TP2. Clip the output bar to CR10: the back-to-back Zeners CR10 and CR11 (5.1 V) go to GND. Raise the sine to 16 Vp-p — both peaks are flattened at ≈ ±(VZ + VF) ≈ ±(5.1 + 0.5) ≈ ±5.6 V: the forward-biased Zener of each pair drops only ≈ 0.5 V at this small current. Write down Vr.",
      ar: "Block c: الإشارة إلى TP1 ← R4 (10K) ← TP2. اربط قضيب الخرج بمشبك إلى CR10: دايودا الزينر CR10 و CR11 (5.1V) المتعاكسان إلى الأرضي. ارفع الإشارة الجيبية إلى 16Vp-p — تُقطع القمتان عند ≈ ±(VZ + VF) ≈ ±(5.1 + 0.5) ≈ ±5.6V: الزينر المنحاز أمامياً في كل نصف يهبط عليه ≈ 0.5V فقط عند هذا التيار الصغير. سجّل Vr.",
    },
    wires: [
      ["tr:fg.out", "m:c.tp1", "green"],
      ["m:c.o1", "m:c.z1", "red", "clip"],
    ],
    leads: { "osc.ch1": "m:c.tp1", "osc.ch2": "m:c.tp2" },
    knobs: { "fg.func": 0, "fg.amp": fg(16), ...F1K },
    scope: { ch: [{ vdiv: 5, coupling: "DC" }, { vdiv: 5, coupling: "DC" }] },
    expect: { en: "Output clipped at about +5.6 V and −5.6 V.", ar: "الخرج مقطوع عند ≈ +5.6V و −5.6V." },
  });
  const bc = stepOf("ex2", "Biased clamper");
  addStep("ex2", "Biased clamper", {
    ...bc,
    title: { en: "Biased clamper, CR13 to V− (E = −3 V)", ar: "ماسك منحاز، CR13 إلى V− (E = −3V)" },
    text: {
      en: "Figure (a) of the extra circuits: the CR13 cathode returns to the V− bar instead, fed by ADJUST POWER V− (−3 V) through the module's V− socket.",
      ar: "الشكل (a) من الدوائر الإضافية: أرجع كاثود CR13 إلى قضيب V− بدلاً من ذلك، والمغذّى بـ ADJUST POWER V− (−3V) عبر مقبس V− في البورد.",
    },
    wires: rewire(bc, [
      ["tr:adj.vp", "m:p.vp", ["tr:adj.vm", "m:p.vm", "blue"]],
      ["m:d.77", "m:d.66", ["m:d.77", "m:d.78", "blue", "clip"]],
    ]),
    expect: { en: "Ceiling at ≈ −3 + 0.5 = −2.5 V.", ar: "السقف عند ≈ −3 + 0.5 = −2.5V." },
  });
  addStep("ex2", "Biased clamper, CR13", {
    ...bc,
    title: { en: "Biased clamper, CR14 to V+ (E = +3 V)", ar: "ماسك منحاز، CR14 إلى V+ (E = +3V)" },
    text: {
      en: "Figures (c, d): use CR14 — clip the output to the CR14 cathode and return its anode to the V+ socket beside it (ADJUST POWER V+ = 3 V). The waveform now sits on a floor of about 3 − 0.5 ≈ 2.5 V.",
      ar: "الشكلان (c, d): استخدم CR14 — اربط الخرج بكاثود CR14 بمشبك وأرجع أنوده إلى مقبس V+ المجاور (ADJUST POWER V+ = 3V). يرتكز الشكل الآن على أرضية تقارب 3 − 0.5 ≈ 2.5V.",
    },
    wires: [
      ["tr:fg.out", "m:d.in", "green"],
      ["tr:adj.vp", "m:p.vp", "yellow"],
      ["m:d.63", "m:d.64", "red", "clip"],
      ["m:d.79", "m:d.67", "blue", "clip"],
    ],
    expect: { en: "Floor at ≈ +2.5 V, peak ≈ +12.5 V.", ar: "الأرضية ≈ +2.5V والقمة ≈ +12.5V." },
  });
  addStep("ex2", "Biased clamper, CR14 to V+", {
    ...bc,
    title: { en: "Biased clamper, CR14 to V− (E = −3 V)", ar: "ماسك منحاز، CR14 إلى V− (E = −3V)" },
    text: {
      en: "The fourth extra circuit: keep CR14 with the output on its cathode, but return its anode to the V− bar (the socket beside it), fed by ADJUST POWER V− (−3 V) through the module's V− socket. The floor moves down to about −3 − 0.4 ≈ −3.4 V.",
      ar: "الدائرة الإضافية الرابعة: أبقِ CR14 والخرج على كاثوده، لكن أرجع أنوده إلى قضيب V− (المقبس المجاور)، المغذّى بـ ADJUST POWER V− (−3V) عبر مقبس V− في البورد. تنزل الأرضية إلى حوالي −3 − 0.4 ≈ −3.4V.",
    },
    wires: [
      ["tr:fg.out", "m:d.in", "green"],
      ["tr:adj.vm", "m:p.vm", "blue"],
      ["m:d.63", "m:d.64", "red", "clip"],
      ["m:d.79", "m:d.78", "blue", "clip"],
    ],
    expect: { en: "Floor at ≈ −3.4 V, peak ≈ +6.6 V.", ar: "الأرضية ≈ −3.4V والقمة ≈ +6.6V." },
  });

  // Exp 2 — the other parallel clippers of the manual's table (block c, CR12, V = 3 V from ADJUST POWER)
  const pc = stepOf("ex2", "2.6.2 Parallel clipper");
  const pclip = (en: string, ar: string, w: W[], exEn: string, exAr: string, t: string[]): StepDef => ({
    ...pc,
    title: { en, ar },
    text: { en: t[0], ar: t[1] },
    wires: [["tr:fg.out", "m:c.tp1", "green"], ...w],
    expect: { en: exEn, ar: exAr },
  });
  const outA: W = ["m:c.o1", "m:c.d12a", "red", "clip"]; // output on the CR12 anode (diode pointing down)
  const outK: W = ["m:c.o2", "m:c.d12k", "red", "clip"]; // output on the CR12 cathode (diode pointing up)
  const common =
    "Block c: signal to TP1 → R4 (10K) → TP2, CH1 on TP1 and CH2 on TP2. ";
  const commonAr = "Block c: الإشارة إلى TP1 ← R4 (10K) ← TP2، و CH1 على TP1 و CH2 على TP2. ";
  // added in reverse order: each one goes straight after its anchor
  addStep("ex2", "2.6.2 Parallel clipper with 3 V bias", pclip(
    "2.6.2 Parallel clipper — diode up, V = +3 V on the anode", "2.6.2 القاطع المتوازي — الدايود للأعلى، V = +3V على الأنود",
    [outK, ["m:c.d12a2", "tr:adj.vp", "yellow"]],
    "The output can't fall below ≈ 3 − 0.6 = 2.4 V.", "لا ينزل الخرج تحت ≈ 3 − 0.6 = 2.4V.",
    [common + "Sixth circuit of the table (Multisim in the manual): clip the output to the CR12 cathode and connect its anode (lower right socket) to ADJUST POWER V+ (3 V).",
     commonAr + "الدائرة السادسة في الجدول (Multisim في الكراسة): اربط الخرج بكاثود CR12 بمشبك، ووصّل أنوده (المقبس السفلي الأيمن) بـ ADJUST POWER V+ (3V)."],
  ));
  addStep("ex2", "2.6.2 Parallel clipper with 3 V bias", pclip(
    "2.6.2 Parallel clipper — diode down, V = −3 V on the cathode", "2.6.2 القاطع المتوازي — الدايود للأسفل، V = −3V على الكاثود",
    [outA, ["m:c.d12k2", "tr:adj.vm", "blue"]],
    "The output can't rise above ≈ −3 + 0.6 = −2.4 V.", "لا يرتفع الخرج فوق ≈ −3 + 0.6 = −2.4V.",
    [common + "Fifth circuit of the table (Multisim in the manual): clip the output to the CR12 anode and connect its cathode (lower socket) to ADJUST POWER V− (−3 V).",
     commonAr + "الدائرة الخامسة في الجدول (Multisim في الكراسة): اربط الخرج بأنود CR12 بمشبك، ووصّل كاثوده (المقبس السفلي) بـ ADJUST POWER V− (−3V)."],
  ));
  addStep("ex2", "2.6.2 Parallel clipper with 3 V bias", pclip(
    "2.6.2 Parallel clipper — diode up, V = −3 V on the anode", "2.6.2 القاطع المتوازي — الدايود للأعلى، V = −3V على الأنود",
    [outK, ["m:c.d12a2", "tr:adj.vm", "blue"]],
    "The output can't fall below ≈ −3 − 0.6 = −3.6 V.", "لا ينزل الخرج تحت ≈ −3 − 0.6 = −3.6V.",
    [common + "Fourth circuit of the table (Multisim in the manual): clip the output to the CR12 cathode and connect its anode (lower right socket) to ADJUST POWER V− (−3 V).",
     commonAr + "الدائرة الرابعة في الجدول (Multisim في الكراسة): اربط الخرج بكاثود CR12 بمشبك، ووصّل أنوده (المقبس السفلي الأيمن) بـ ADJUST POWER V− (−3V)."],
  ));
  addStep("ex2", "2.6.1 Series clipper (b)", pclip(
    "2.6.2 Parallel clipper — diode up, no bias", "2.6.2 القاطع المتوازي — الدايود للأعلى، بدون انحياز",
    [outK, ["m:c.d12a2", "m:c.g3", "black", "clip"]],
    "Negative half-cycles cut at ≈ −0.6 V.", "تُقطع الأنصاف السالبة عند ≈ −0.6V.",
    [common + "Second circuit of the table: clip the output to the CR12 cathode and its anode (lower right socket) down to the GND rail.",
     commonAr + "الدائرة الثانية في الجدول: اربط الخرج بكاثود CR12 بمشبك، وأنوده (المقبس السفلي الأيمن) إلى خط الأرضي."],
  ));
  addStep("ex2", "2.6.1 Series clipper (b)", pclip(
    "2.6.2 Parallel clipper — diode down, no bias", "2.6.2 القاطع المتوازي — الدايود للأسفل، بدون انحياز",
    [outA, ["m:c.d12k2", "m:c.g2", "black", "clip"]],
    "Positive half-cycles cut at ≈ +0.6 V.", "تُقطع الأنصاف الموجبة عند ≈ +0.6V.",
    [common + "First circuit of the table: clip the output to the CR12 anode and its cathode (lower socket) down to the GND rail.",
     commonAr + "الدائرة الأولى في الجدول: اربط الخرج بأنود CR12 بمشبك، وكاثوده (المقبس السفلي) إلى خط الأرضي."],
  ));
  const t2 = EXPERIMENTS.find((e) => e.id === "ex2")!.tables[0];
  t2.rows = ["Series (a)", "Series (b)", "Parallel, down", "Parallel, up", "Parallel, down +3V", "Parallel, up −3V", "Parallel, down −3V", "Parallel, up +3V", "Zener clipper", "Clamper (a)", "Clamper (b)", "Biased clamper +3V (CR13)", "Biased clamper −3V (CR13)", "Biased clamper +3V (CR14)", "Biased clamper −3V (CR14)", "Extra (a)", "Extra (b)", "Extra (c)", "Extra (d)"];

  // Exp 4 — PNP transistor Q1 (Fig. 4.4) on the same block
  addStep("ex4", "Measure IB, IC, IE", {
    title: { en: "Measure IB, IC, IE (PNP Q1, Fig. 4.4)", ar: "قياس IB و IC و IE (PNP Q1، الشكل 4.4)" },
    text: {
      en: "The PNP Q1 (2N2904) shares R1 and VR2 with Q2. Emitter: multimeter 2 (mA) from the socket under +12V (red) to the Q1 emitter. Base: VR2 patched into A, B, C and B clipped to the socket beside it; multimeter 1 (μA) from R1 (red) to that socket — base current flows out of a PNP. Collector: DC CURRENT METER of the KL-21001 from the Q1 collector to R2 (1K) to GND. DC VOLTAGE meter across E–C. Turn VR2 for IB = 0 … 50 μA (Table 2).",
      ar: "يشترك الترانزستور PNP ‏Q1 (2N2904) مع Q2 في R1 و VR2. الباعث: الملتيميتر 2 (mA) من المقبس تحت +12V (الأحمر) إلى باعث Q1. القاعدة: VR2 مربوطة بالمقابس A و B و C و B بمشبك إلى المقبس المجاور؛ والملتيميتر 1 (μA) من R1 (الأحمر) إلى ذلك المقبس — تيار القاعدة يخرج من ترانزستور PNP. الجامع: مقياس التيار المستمر للجهاز من جامع Q1 إلى R2 (1K) إلى الأرضي. مقياس الفولتية الرقمي بين E و C. دوّر VR2 ليكون IB = 0 … 50μA (الجدول 2).",
    },
    wires: [
      ["tr:ps.p12", "m:p.v12", "red"],
      ["tr:vr2.a", "m:a.vr2A", "white"],
      ["tr:vr2.b", "m:a.vr2B", "white"],
      ["tr:vr2.c", "m:a.vr2C", "white"],
      ["m:a.vr2B", "m:a.s7", "yellow", "clip"],
      ["tr:m2.p", "m:a.q1c", "red"],
      ["tr:m2.n", "m:a.r2", "black"],
      ["tr:dvm.v", "m:a.q1e", "yellow"],
      ["tr:dvm.com", "m:a.q1c", "black"],
    ],
    leads: { "dmm.v": "m:a.r1", "dmm.com": "m:a.s7", "dmm2.v": "m:a.t1", "dmm2.com": "m:a.q1e" },
    dmmMode: "dca",
    dmm2Mode: "dca",
    knobs: { vr2: 0.15 },
    expect: { en: "IB ≈ 23 μA gives IC ≈ 3.1 mA (β ≈ 135); IE = IB + IC.", ar: "IB ≈ 23μA يعطي IC ≈ 3.1mA (β ≈ 135)؛ و IE = IB + IC." },
  });
  EXPERIMENTS.find((e) => e.id === "ex4")!.tables.splice(2, 0, {
    id: "t42pnp",
    title: { en: "Table 2 (PNP)", ar: "الجدول 2 (PNP)" },
    cols: ["IB (μA)", "IC (mA)", "VCE", "VBB", "VCC", "IE", "VBE", "β=IC/IB"],
    rows: ["0", "10", "15", "20", "30", "40", "50"],
  });

  // Exp 5 — B with VR1 at maximum (Table 4) and C without the bypass capacitor (Table 7)
  const eb = stepOf("ex5", "B — Emitter self-bias");
  addStep("ex5", "B — Emitter self-bias", {
    ...eb,
    title: { en: "B — Emitter self-bias, VR1 maximum (Table 4)", ar: "ب — انحياز الباعث الذاتي، VR1 على الأعلى (الجدول 4)" },
    text: {
      en: "Turn the emitter resistor VR1 to maximum (1 kΩ), set VC = ½VCC again with VR4 and record the DC values and the gain (Graph 3, Table 4). More emitter resistance: a steadier Q-point and a lower gain.",
      ar: "دوّر مقاومة الباعث VR1 إلى الأعلى (1kΩ)، واضبط VC = ½VCC مرة أخرى بواسطة VR4، وسجّل القيم المستمرة والكسب (الرسم 3، الجدول 4). مقاومة باعث أكبر: نقطة تشغيل أثبت وكسب أقل.",
    },
    knobs: { ...eb.knobs, vr1: 1, vr4: 0.5 },
  });
  const vd = stepOf("ex5", "C — Voltage-divider bias");
  addStep("ex5", "C — Voltage-divider bias", {
    ...vd,
    title: { en: "C — Divider bias without C2 (Table 7)", ar: "ج — انحياز مقسم الجهد بدون C2 (الجدول 7)" },
    text: {
      en: "Remove the C2 (22 µF) clip so R7 is no longer bypassed, keep the same input and measure the output again (Table 7). The gain drops to about RC / RE.",
      ar: "انزع مشبك C2 (22µF) فلا تعود R7 ممررة، وأبقِ الإشارة نفسها وقس الخرج مرة أخرى (الجدول 7). ينخفض الكسب إلى حوالي RC / RE.",
    },
    wires: rewire(vd, [["m:a.c2l", "m:a.g2", null]]),
    scope: { ch: [{ vdiv: 0.05, coupling: "AC" }, { vdiv: 0.05, coupling: "AC" }] },
  });

  // Exp 6 — cascade with C3 disconnected (step 6)
  const cas = stepOf("ex6", "3. Cascade");
  addStep("ex6", "3. Cascade", {
    ...cas,
    title: { en: "3. Cascade with the bypass capacitor removed", ar: "3. المتتالي بعد فصل متسعة التمرير" },
    text: {
      en: "Step 6 of the manual: disconnect the emitter bypass capacitor and repeat steps 4 and 5. On the KL-23003 board the only bypass capacitor is C2 (22 µF) on stage 1, so remove its clip; in the manual's Fig. 6.3 it is C3 (47 µF) on stage 2. Either way, that stage's gain falls to about RC / RE and the overall gain falls with it.",
      ar: "الخطوة 6 في الكراسة: افصل متسعة تمرير الباعث وكرر الخطوتين 4 و 5. في لوحة KL-23003 متسعة التمرير الوحيدة هي C2 (22µF) في المرحلة الأولى، فانزع مشبكها؛ أما في الشكل 6.3 من الكراسة فهي C3 (47µF) في المرحلة الثانية. في الحالتين ينخفض كسب تلك المرحلة إلى حوالي RC / RE وينخفض معه الكسب الكلي.",
    },
    wires: rewire(cas, [["m:a.c2l", "m:a.g2", null]]),
  });
  EXPERIMENTS.find((e) => e.id === "ex6")!.tables[2].rows = ["Stage 1", "Stage 2", "Overall", "Overall (no bypass)"];

  // Exp 2 — the four extra circuits of the Multisim page, built on the free breadboard
  const bb = (x: string) => `m:bb.${x}`;
  const part = (kind: StepPart["kind"], pins: string[], o: Omit<StepPart, "kind" | "pins">): StepPart => ({ kind, pins: pins.map(bb), ...o });
  const R1K = (a: string, b: string) => part("R", [a, b], { value: 1e3, text: "1K" });
  const R10K = (a: string, b: string) => part("R", [a, b], { value: 10e3, text: "10K" });
  const DI = (an: string, k: string) => part("D", [an, k], { model: "1N4001", text: "1N4001" });
  const C47 = (plus: string, minus: string) => part("CP", [plus, minus], { value: 47e-6, text: "47µ" });
  const C100n = (a: string, b: string) => part("C", [a, b], { value: 100e-9, text: "100n" });
  const genWires: W[] = [
    ["tr:fg.out", bb("a1"), "green"],
    ["tr:fg.gnd", bb("tn1"), "black"],
  ];
  const extra = (
    letter: "a" | "b" | "c" | "d",
    parts: StepPart[],
    out: string,
    square: boolean,
    en: string,
    ar: string,
    expEn: string,
    expAr: string,
  ): StepDef => ({
    title: { en: `Extra circuit (${letter})`, ar: `الدائرة الإضافية (${letter})` },
    text: {
      en: `Free breadboard (the board menu, or “Wire it for me”). Generator output → column 1 of the top strip, generator GND → the top − rail. ${en} CH1 on column 1 (Vi), CH2 on the output (Vo). ${square ? "Square" : "Sine"} wave 10 Vp-p, 1 kHz; the sheet asks for both waves, so switch the FUNCTION knob to the ${square ? "sine" : "square"} wave afterwards and compare.`,
      ar: `لوحة التجميع الحرة (من قائمة اللوحة، أو «وصّلها بدلاً عني»). خرج المولد إلى العمود 1 في الشريط العلوي، وأرضي المولد إلى الخط السالب العلوي. ${ar} المجس CH1 على العمود 1 ‏(Vi)، والمجس CH2 على الخرج (Vo). موجة ${square ? "مربعة" : "جيبية"} 10Vp-p و 1kHz؛ والشيت يطلب الموجتين، لذا حوّل مفتاح FUNCTION بعدها إلى الموجة ${square ? "الجيبية" : "المربعة"} وقارن.`,
    },
    module: "breadboard",
    parts,
    wires: genWires,
    leads: { "osc.ch1": bb("e1"), "osc.ch2": bb(out), "osc.ch1g": null, "osc.ch2g": null, "dmm.v": bb(out), "dmm.com": bb("tn30") },
    dmmMode: "dcv",
    knobs: { "fg.func": square ? 2 : 0, "fg.amp": fg(10), ...F1K },
    scope: { tdiv: 500e-6, ch: [{ vdiv: 5, coupling: "DC" }, { vdiv: 5, coupling: "DC" }] },
    expect: { en: expEn, ar: expAr },
  });
  const last = "Biased clamper, CR14 to V−";
  addStep("ex2", last, extra(
    "a",
    [R1K("b1", "b5"), DI("c5", "c9"), C47("d9", "tn9"), R10K("e9", "tn12")],
    "a9",
    false,
    "1K from column 1 to column 5, the diode from 5 (anode) to 9, then the 47 µF (+ on column 9) and the 10K from column 9 to the − rail.",
    "المقاومة 1K من العمود 1 إلى العمود 5، والدايود من 5 (الأنود) إلى 9، ثم المتسعة 47µF (الطرف + على العمود 9) والمقاومة 10K من العمود 9 إلى الخط السالب.",
    "Vo is a nearly flat positive DC level (≈ +2.7 V here): the diode passes only the positive peaks and the 47 µF holds the charge, while the 10K slowly drains it.", "الخرج Vo مستوى DC موجب شبه ثابت (≈ +2.7V هنا): الدايود يمرر قمم الموجة الموجبة فقط والمتسعة 47µF تحتفظ بالشحنة بينما تفرغها المقاومة 10K ببطء.",
  ));
  addStep("ex2", "Extra circuit (a)", extra(
    "b",
    [R1K("b1", "b5"), DI("c5", "tn5"), C47("tn7", "d5"), R10K("e5", "tn10")],
    "a5",
    false,
    "1K from column 1 to column 5; from column 5 the diode down to the − rail (anode on 5), the 47 µF with its − on column 5 and + on the rail, and the 10K to the rail.",
    "المقاومة 1K من العمود 1 إلى العمود 5؛ ومن العمود 5 الدايود إلى الخط السالب (الأنود على 5)، والمتسعة 47µF وطرفها − على العمود 5 و + على الخط، والمقاومة 10K إلى الخط.",
    "Vo stays close to 0 V with a few tens of mV of ripple: the 47 µF (3.4 Ω at 1 kHz) holds the node still, so it never rises far enough to turn the diode on.", "الخرج Vo يبقى قريباً من 0V مع تموج بعشرات المللي فولت: المتسعة 47µF (‏3.4Ω عند 1kHz) تثبّت جهد النقطة فلا يرتفع بما يكفي لتشغيل الدايود.",
  ));
  addStep("ex2", "Extra circuit (b)", extra(
    "c",
    [C100n("b1", "b5"), R10K("c5", "tn5"), DI("d5", "d9")],
    "a9",
    true,
    "0.1 µF from column 1 to column 5, the 10K from column 5 to the − rail, and the diode from 5 (anode) to 9.",
    "المتسعة 0.1µF من العمود 1 إلى العمود 5، والمقاومة 10K من العمود 5 إلى الخط السالب، والدايود من 5 (الأنود) إلى 9.",
    "Only the positive part reaches Vo: pulses from 0 up to ≈ +5.8 V that sag as C charges (τ = 10K × 0.1 µF = 1 ms); the negative half is blocked.", "يصل الجزء الموجب فقط إلى Vo: نبضات من 0 حتى ≈ +5.8V تنخفض مع شحن المتسعة (‏τ = 10K × 0.1µF = 1ms)، والنصف السالب محجوب.",
  ));
  addStep("ex2", "Extra circuit (c)", extra(
    "d",
    [C100n("b1", "b5"), R10K("c5", "tn5"), DI("d9", "d5")],
    "a9",
    true,
    "As (c) with the diode turned round: cathode on column 5, anode on column 9.",
    "مثل (c) لكن الدايود معكوس: الكاثود على العمود 5 والأنود على العمود 9.",
    "The mirror image of (c): pulses from 0 down to ≈ −5.8 V; the positive half is blocked.", "صورة معكوسة لـ (c): نبضات من 0 حتى ≈ −5.8V، والنصف الموجب محجوب.",
  ));

  // Exp 4 — the transistor test on loose parts: NPN C1815 on columns 1–5, PNP 2N3906 on 7–11 (C, B, E)
  Object.assign(stepOf("ex4", "Testing a transistor"), {
    module: "breadboard",
    parts: [
      part("NPN", ["a1", "a3", "a5"], { model: "C1815", text: "C1815" }),
      part("PNP", ["a7", "a9", "a11"], { model: "2N3906", text: "2N3906" }),
    ],
    leads: { "dmm.v": bb("e3"), "dmm.com": bb("e5") },
    dmmMode: "diode",
  } satisfies Partial<StepDef>);

}

{
  // Arabic labels for the results tables (symbols and numbers stay as they are)
  const AR: Record<string, { cols?: string[]; rows?: string[] }> = {
    "ex1/t11": { cols: ["القراءة 1", "القراءة 2", "الصلاحية", "النوع"] },
    "ex1/t15": { cols: ["VF (V)", "IF (mA)", "الإضاءة"] },
    "ex1/t16": { cols: ["VR (V)", "IR (μA)", "الإضاءة"] },
    "ex2/t2": {
      cols: ["Vin p-p", "Vout max", "Vout min", "ملاحظات"],
      rows: ["متوالي (a)", "متوالي (b)", "متوازي، للأسفل", "متوازي، للأعلى", "متوازي، للأسفل +3V", "متوازي، للأعلى −3V", "متوازي، للأسفل −3V", "متوازي، للأعلى +3V", "قاطع الزينر", "ماسك (a)", "ماسك (b)", "ماسك منحاز +3V (CR13)", "ماسك منحاز −3V (CR13)", "ماسك منحاز +3V (CR14)", "ماسك منحاز −3V (CR14)", "إضافية (a)", "إضافية (b)", "إضافية (c)", "إضافية (d)"],
    },
    "ex3/t31": {
      cols: ["VDC (المتوسط)", "VAC (التموج)"],
      rows: ["Vin", "نصف موجة بدون C", "نصف موجة مع C، VR4 أدنى", "نصف موجة مع C، VR4 أعلى", "موجة كاملة بدون C", "موجة كاملة مع C، أدنى", "موجة كاملة مع C، أعلى", "قنطرة بدون C", "قنطرة مع C، أدنى", "قنطرة مع C، أعلى"],
    },
    "ex4/t40": { cols: ["القراءة 1", "القراءة 2", "القراءة 3", "النوع", "الأطراف"], rows: ["الترانزستور 1", "الترانزستور 2"] },
    "ex4/t41": { rows: ["القطع", "10", "20", "30", "40", "الإشباع"] },
    "ex5/t51": { rows: ["ثابت — مقاس", "ثابت — نظري", "الباعث VR1 أدنى — مقاس", "الباعث VR1 أدنى — نظري", "الباعث VR1 أعلى — مقاس", "الباعث VR1 أعلى — نظري", "مقسم الجهد — مقاس", "مقسم الجهد — نظري"] },
    "ex5/t52": { cols: ["Vi p-p", "Vo p-p", "Av", "الطور"], rows: ["ثابت (2)", "الباعث VR1 أدنى (3)", "الباعث VR1 أعلى (4)", "مقسم الجهد مع C2 (6)", "مقسم الجهد بدون C2 (7)"] },
    "ex6/t61": { rows: ["قاعدة مشتركة"] },
    "ex6/t62": { rows: ["الإشباع", "القطع"] },
    "ex6/t63": { rows: ["المرحلة 1", "المرحلة 2", "الكلي", "الكلي (بدون تمرير)"] },
    "ex7/t72": { rows: ["مقاس"] },
    "ex7/t73": { rows: ["ID المقاس", "ID = IDSS(1−VGS/VGS(off))²"] },
    "rc/trc": { cols: ["f (Hz)", "Vin p-p", "Vout p-p", "الطور"] },
  };
  for (const ex of EXPERIMENTS)
    for (const t of ex.tables) {
      const a = AR[`${ex.id}/${t.id}`];
      if (a?.cols && a.cols.length === t.cols.length) t.colsAr = a.cols;
      if (a?.rows && a.rows.length === t.rows.length) t.rowsAr = a.rows;
    }
}

export const EXPERIMENT_BY_ID = Object.fromEntries(EXPERIMENTS.map((e) => [e.id, e]));

/** the DC VOLTAGE meter of the trainer: its RANGE switch in every step that connects it, in the settings and in words */
for (const exp of EXPERIMENTS)
  exp.steps.forEach((s, i) => {
    if (!effectiveStep(exp, i).wires?.some((w) => w.includes("tr:dvm.v"))) return;
    // the Zener's breakdown is above the 9.99 V range
    const wide = s.title.en.includes("(CR3) reverse");
    s.knobs = { ...s.knobs, "dvm.rng": wide ? 0 : 1 };
    s.text = {
      en: `${s.text.en} ${wide ? "RANGE switch of the DC VOLTAGE meter: xx.x." : "RANGE switch of the DC VOLTAGE meter: x.xx (xx.x from 10 V up)."}`,
      ar: `${s.text.ar} ${wide ? "مفتاح RANGE في مقياس الفولتية الرقمي على xx.x." : "مفتاح RANGE في مقياس الفولتية الرقمي على x.xx (وعلى xx.x من 10V فما فوق)."}`,
    };
  });

/**
 * The full set-up of step `idx`: steps only list what changes from the step before, so
 * knobs, leads, meter functions and scope settings are gathered from the first step on,
 * and the wiring is the latest step's that has any. "Show me" and the wiring check use
 * this, so a step opened directly gets the same bench as one reached step by step.
 */
export function effectiveStep(exp: ExperimentDef, idx: number): StepDef {
  const i = Math.min(Math.max(idx, 0), exp.steps.length - 1);
  const out: StepDef = { ...exp.steps[i] };
  // only the steps built on the same board carry over (a breadboard step starts afresh)
  const board = (st: StepDef) => st.module ?? exp.module;
  const mod = board(exp.steps[i]);
  let wires: StepDef["wires"];
  let leads: StepDef["leads"];
  let knobs: StepDef["knobs"];
  let dmmMode: StepDef["dmmMode"];
  let dmm2Mode: StepDef["dmm2Mode"];
  let tdiv: number | undefined;
  const ch: [Record<string, unknown>, Record<string, unknown>] = [{}, {}];
  for (const st of exp.steps.slice(0, i + 1)) {
    if (board(st) !== mod) continue;
    if (st.wires) wires = st.wires;
    if (st.leads) leads = { ...leads, ...st.leads };
    if (st.knobs) knobs = { ...knobs, ...st.knobs };
    if (st.dmmMode) dmmMode = st.dmmMode;
    if (st.dmm2Mode) dmm2Mode = st.dmm2Mode;
    if (st.scope?.tdiv) tdiv = st.scope.tdiv;
    if (st.scope?.ch) {
      Object.assign(ch[0], st.scope.ch[0]);
      Object.assign(ch[1], st.scope.ch[1]);
    }
  }
  Object.assign(out, { wires, leads, knobs, dmmMode, dmm2Mode, module: mod });
  out.scope = { tdiv, ch: ch as NonNullable<StepDef["scope"]>["ch"] };
  return out;
}
