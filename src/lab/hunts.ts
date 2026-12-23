/**
 * The challenges of the Fault Hunt. Each starts from a circuit of the experiments with one fault in
 * it: a hidden one inside a part or a cord, a cord in the wrong socket, a wrong setting, or an
 * instrument that is used wrongly on a healthy circuit. Everything the student then reads comes from
 * the simulation of that bench; nothing here holds a reading.
 */
import { DEFAULT_LEADS, DEFAULT_SCOPE, defaultKnobs, type DmmMode, type ScopeSettings, type Snapshot } from "@/store/saved";
import type { Analysis } from "./analysis";
import { EXPERIMENT_BY_ID, effectiveStep, type L10n } from "./experiments";
import { getModule } from "./modules";
import type { HiddenFault, LeadId, PartKind, Wire, WireColor } from "./types";

export type What = "open" | "short" | "reversed" | "socket" | "setting" | "function" | "leads" | "coupling";
/** "this is at fault, in this way": a part, a cord ("w.H0"), a control ("k.vr4") or an instrument ("i.dmm") */
export interface Claim {
  where: string;
  what: What;
}
export const sameClaim = (a: Claim, b: Claim) => a.where === b.where && a.what === b.what;

/** two points of the circuit and what is looked at between them */
export interface Point {
  name: L10n;
  red: string;
  com: string;
  as: "dc" | "pp";
}

export interface Hunt {
  id: string;
  kind: "circuit" | "measure";
  level: 1 | 2 | 3;
  /** the symptom; never the cause */
  title: L10n;
  brief: L10n;
  exp: string;
  step: number;
  /** what is changed on the step's bench so that the instruments are free to use */
  setup: (s: Snapshot) => Snapshot;
  /** puts the fault in */
  spoil: (s: Snapshot) => Snapshot;
  /** takes the fault out of any later state of this bench, for "what would a healthy circuit read here" */
  heal?: (s: Snapshot) => Snapshot;
  truth: Claim;
  /** true observations that are not yet the cause */
  partial?: { claim: Claim; say: L10n }[];
  /** what else could cause the symptom; the evidence should rule these out. `as` puts a wrong setting into the bench */
  suspects: (Claim & { as?: (s: Snapshot) => Snapshot })[];
  /** what a healthy circuit gives, calculated when the challenge opens */
  points: Point[];
  /** the bench works again; without it, `points` must agree with the healthy circuit */
  works?: (an: Analysis, s: Snapshot) => boolean;
  hints: L10n[];
  cause: L10n;
  ask: { q: L10n; options: L10n[]; right: number; why: L10n };
}

const l = (en: string, ar: string): L10n => ({ en, ar });

/* ---- building the bench ---- */
const cord = (id: string, a: string, b: string, color: WireColor = "red", kind: Wire["kind"] = "wire"): Wire => ({ id, a, b, color, kind });
/** the step's reference bench with fixed cord names (H0, H1 …), so that a challenge always starts the same */
function bench(exp: string, i: number): Snapshot {
  const e = EXPERIMENT_BY_ID[exp];
  const st = effectiveStep(e, i);
  const d = DEFAULT_SCOPE,
    ch = st.scope?.ch;
  return {
    moduleId: st.module ?? e.module,
    wires: (st.wires ?? []).map(([a, b, color, kind], k) => cord(`H${k}`, a, b, color, kind)),
    leads: { ...DEFAULT_LEADS, ...(st.leads as Record<LeadId, string | null>) },
    knobs: { ...defaultKnobs(), ...st.knobs },
    power: true,
    scope: { ...d, tdiv: st.scope?.tdiv ?? d.tdiv, ch: [{ ...d.ch[0], ...ch?.[0] }, { ...d.ch[1], ...ch?.[1] }] as ScopeSettings["ch"] },
    dmmMode: "dcv",
    dmm2Mode: "dcv",
    customParts: [],
    damaged: [],
    fuses: [],
  };
}
const without = (s: Snapshot, ...ends: string[]): Snapshot => ({ ...s, wires: s.wires.filter((w) => !ends.some((e) => w.a.startsWith(e) || w.b.startsWith(e))) });
const plus = (s: Snapshot, ...ws: Wire[]): Snapshot => ({ ...s, wires: [...s.wires, ...ws] });
const leads = (s: Snapshot, x: Partial<Record<LeadId, string | null>>): Snapshot => ({ ...s, leads: { ...s.leads, ...x } });
const FREE = { "dmm.v": null, "dmm.com": null, "dmm2.v": null, "dmm2.com": null } as const;
const hide = (...h: HiddenFault[]) => (s: Snapshot): Snapshot => ({ ...s, hidden: h });
const knob = (id: string, v: number) => (s: Snapshot): Snapshot => ({ ...s, knobs: { ...s.knobs, [id]: v } });
/** the control is put right only where it still stands wrong */
const unknob = (id: string, bad: (v: number) => boolean, good: number) => (s: Snapshot): Snapshot => (bad(s.knobs[id]) ? knob(id, good)(s) : s);
/** one end of a cord in another socket */
const move = (id: string, from: string, to: string) => (s: Snapshot): Snapshot => ({ ...s, wires: s.wires.map((w) => (w.id === id ? { ...w, a: w.a === from ? to : w.a, b: w.b === from ? to : w.b } : w)) });
const atEnds = (s: Snapshot, meter: "dmm" | "dmm2") => [s.leads[`${meter}.v`], s.leads[`${meter}.com`]] as const;

/** the amplifier of block a without the panel meter, its two ammeters replaced by clips */
const amplifier = (s: Snapshot): Snapshot => plus(leads(without(s, "tr:dvm"), FREE), cord("HB", "m:a.tp2", "m:a.qb", "red", "clip"), cord("HC", "m:a.k5", "m:a.qc", "red", "clip"));
/** the collector swings freely between the ends of the load line */
const linear = (an: Analysis) => {
  const v = an.between(an.netOf("m:a.qc")!, an.netOf("m:a.tp3")!);
  return !!v && v.mean > 4 && v.mean < 8 && v.min > 0.6 && v.max < 11 && v.max - v.min > 0.8;
};
const same = (an: Analysis, a: string | null, b: string) => !!a && an.netOf(a)?.id === an.netOf(b)?.id;

const TP3: Point = { name: l("DC voltage at TP3 against TP4", "الجهد المستمر على TP3 بالنسبة إلى TP4"), red: "m:c.tp3", com: "m:c.tp4", as: "dc" };
const VCE: Point = { name: l("V_CE of Q1 (collector to emitter)", "‏V_CE للترانزستور Q1 (الجامع إلى الباعث)"), red: "m:a.qc", com: "m:a.tp3", as: "dc" };
const VOUT: Point = { name: l("Output at TP5, peak to peak", "الخرج على TP5 من القمة إلى القمة"), red: "m:a.tp5", com: "tr:ps.gnd", as: "pp" };
const VIN: Point = { name: l("Input at TP1, peak to peak", "الدخل على TP1 من القمة إلى القمة"), red: "m:a.tp1", com: "tr:ps.gnd", as: "pp" };

export const HUNTS: Hunt[] = [
  /* ================= faults in the circuit ================= */
  {
    id: "negative",
    kind: "circuit",
    level: 1,
    title: l("The rectifier gives a negative voltage", "المقوّم يعطي فولتية سالبة"),
    brief: l(
      "This half-wave rectifier should give a positive DC voltage at TP3. The multimeter shows about the right size, but with a minus sign. The cords were checked against the diagram.",
      "يجب أن يعطي مقوّم نصف الموجة هذا فولتية مستمرة موجبة على TP3. الملتيميتر يعرض مقدارًا قريبًا من الصحيح لكن بإشارة سالبة. الأسلاك روجعت مع المخطط.",
    ),
    exp: "ex3",
    step: 0,
    setup: (s) => s,
    spoil: hide({ el: "m.CR5b", what: "reversed" }),
    truth: { where: "m.CR5b", what: "reversed" },
    suspects: [{ where: "m.CR5b", what: "open" }, { where: "m.CR5b", what: "short" }, { where: "m.R7", what: "open" }, { where: "i.dmm", what: "leads" }],
    points: [TP3],
    hints: [
      l("A minus sign has two possible origins: the instrument, or the current itself. Which lead is on which point?", "للإشارة السالبة مصدران محتملان: الجهاز، أو التيار نفسه. أي طرف على أي نقطة؟"),
      l("Look at the shape of the wave at TP3 on the oscilloscope. Which half of the input arrives there?", "انظر إلى شكل الموجة على TP3 بالراسم. أي نصف من موجة الدخل يصل إلى هناك؟"),
      l("Switch the power off and use the diode test across the diode between TP1 and TP3, in both directions. The red lead must be on the anode for a reading.", "أطفئ التغذية واستعمل فحص الدايود على الدايود بين TP1 وTP3 في الاتجاهين. لا تظهر قراءة إلا والطرف الأحمر على الأنود."),
    ],
    cause: l(
      "The diode between TP1 and TP3 is in the wrong way round. It conducts during the negative half cycles, so the current flows through R7 from TP4 to TP3 and the output is the negative half of the wave.",
      "الدايود بين TP1 وTP3 مركّب بالعكس. فهو يوصل في أنصاف الموجة السالبة، ويمر التيار في R7 من TP4 إلى TP3، فيكون الخرج هو النصف السالب من الموجة.",
    ),
    ask: {
      q: l("Why is the size of the DC voltage unchanged?", "لماذا لم يتغير مقدار الجهد المستمر؟"),
      options: [
        l("Both halves of the sine have the same shape, and the diode takes the same drop in either position", "نصفا الموجة الجيبية متماثلان، والدايود يُسقط الجهد نفسه في الوضعين"),
        l("The multimeter shows the absolute value", "الملتيميتر يعرض القيمة المطلقة"),
        l("The diode also conducts in reverse, only less", "الدايود يوصل في الاتجاه العكسي أيضًا ولكن أقل"),
      ],
      right: 0,
      why: l("The average of one half-wave is (V_p − V_D)/π for either half. Only the direction of the current is reversed.", "متوسط نصف الموجة هو (V_p − V_D)/π لأي من النصفين. الذي انعكس هو اتجاه التيار فقط."),
    },
  },
  {
    id: "nocurrent",
    kind: "circuit",
    level: 1,
    title: l("No collector current", "لا يوجد تيار جامع"),
    brief: l(
      "The circuit measures the collector current of Q2 on the panel's mA meter. Base current flows, but the mA meter stays at zero. All cords are in the right sockets.",
      "الدائرة تقيس تيار الجامع للترانزستور Q2 على مقياس mA في اللوحة. تيار القاعدة موجود لكن مقياس mA ثابت على الصفر. كل الأسلاك في مقابسها الصحيحة.",
    ),
    exp: "ex4",
    step: 1,
    setup: (s) => plus(leads(s, FREE), cord("HB", "m:a.s7", "m:a.r1"), cord("HE", "m:a.q2e", "m:a.s6")),
    spoil: hide({ el: "w.H6", what: "open" }),
    truth: { where: "w.H6", what: "open" },
    suspects: [{ where: "m.Q2", what: "open" }, { where: "m.R3", what: "open" }, { where: "w.H0", what: "open" }, { where: "w.H5", what: "open" }],
    points: [{ name: l("V_CE of Q2 (collector to emitter)", "‏V_CE للترانزستور Q2 (الجامع إلى الباعث)"), red: "m:a.q2c", com: "m:a.q2e", as: "dc" }, { name: l("Voltage of the R3 end at the meter", "جهد طرف R3 عند المقياس"), red: "m:a.r3", com: "tr:ps.gnd", as: "dc" }],
    hints: [
      l("No current in a series path means that the path is open somewhere. Which points lie on the way from +12 V to the collector?", "انعدام التيار في مسار على التوالي يعني أن المسار مفتوح في مكان ما. ما النقاط الواقعة بين +12 V والجامع؟"),
      l("Where no current flows, nothing drops: each point up to the break has the full supply voltage. Follow the voltage step by step.", "حيث لا يمر تيار لا يهبط جهد: كل نقطة قبل الانقطاع عليها جهد المصدر كاملًا. تتبّع الجهد خطوة خطوة."),
      l("Compare the two ends of each cord on this path. A cord is a conductor: both its ends must have the same voltage.", "قارن طرفي كل سلك في هذا المسار. السلك موصل، فيجب أن يكون جهد طرفيه متساويًا."),
    ],
    cause: l(
      "The cord from the mA meter to the collector is broken inside. Up to its first end there are 12 V, because no current flows and nothing drops; at its other end there is almost nothing.",
      "السلك من مقياس mA إلى الجامع مقطوع من الداخل. على طرفه الأول 12 V لأن التيار لا يمر ولا يهبط جهد، وعلى طرفه الآخر لا يوجد شيء تقريبًا.",
    ),
    ask: {
      q: l("Why does the point before the break show the full 12 V although R3 lies in between?", "لماذا تعرض النقطة قبل الانقطاع 12 V كاملة مع أن R3 يقع قبلها؟"),
      options: [
        l("R3 is short-circuited", "‏R3 مقصور"),
        l("Without current the drop I·R across R3 is zero", "بدون تيار يكون الهبوط I·R على R3 صفرًا"),
        l("The meter supplies the 12 V", "المقياس هو الذي يعطي 12 V"),
      ],
      right: 1,
      why: l("V = I·R: no current, no drop. The full supply voltage therefore stands across the break.", "‏V = I·R: لا تيار فلا هبوط. لذلك يظهر جهد المصدر كاملًا على مكان الانقطاع."),
    },
  },
  {
    id: "half",
    kind: "circuit",
    level: 2,
    title: l("Only half the voltage", "نصف الفولتية فقط"),
    brief: l(
      "This is a full-wave rectifier with a centre-tapped winding. It gives only about half of the DC voltage it should. Somebody wired it in a hurry.",
      "هذا مقوّم موجة كاملة بملف ذي نقطة وسط. يعطي نحو نصف الجهد المستمر المطلوب فقط. شخص ما وصّله على عجل.",
    ),
    exp: "ex3",
    step: 2,
    setup: (s) => s,
    spoil: move("H1", "tr:ac.b", "tr:ac.ct"),
    heal: move("H1", "tr:ac.ct", "tr:ac.b"),
    truth: { where: "w.H1", what: "socket" },
    suspects: [{ where: "m.CR5d", what: "open" }, { where: "m.CR5b", what: "open" }],
    partial: [{ claim: { where: "w.H1", what: "open" }, say: l("Close: nothing arrives through this cord. But its conductor is whole. Look at where its other end is plugged in.", "قريب: لا يصل شيء عبر هذا السلك. لكن موصله سليم. انظر أين وُصل طرفه الآخر.") }],
    points: [TP3, { name: l("Winding at TP2 against the centre tap, peak to peak", "الملف على TP2 بالنسبة إلى نقطة الوسط، من القمة إلى القمة"), red: "m:c.tp2", com: "m:c.ct", as: "pp" }],
    hints: [
      l("Look at the output on the oscilloscope. How many humps are there in 20 ms, and how many should there be?", "انظر إلى الخرج على الراسم. كم نتوءًا يوجد في 20 ms، وكم يجب أن يكون؟"),
      l("One of the two halves is missing. Either its diode does not conduct, or nothing arrives at its diode.", "أحد النصفين غائب. إما أن دايوده لا يوصل، أو أن شيئًا لا يصل إلى دايوده."),
      l("Measure the AC voltage at TP1 and at TP2, each against the centre tap (~ function), then follow the cord back to the source.", "قِس الجهد المتناوب على TP1 ثم على TP2 بالنسبة إلى نقطة الوسط (وظيفة ~)، ثم تتبّع السلك إلى المصدر."),
    ],
    cause: l(
      "The cord of TP2 is plugged into the centre tap (0 V) of the winding instead of its second 9 V end. The second diode gets no voltage, so every other hump is missing and the average halves.",
      "سلك TP2 موصول بنقطة وسط الملف (0 V) بدل طرفه الثاني 9 V. الدايود الثاني لا يصله جهد، فيغيب نتوء من كل اثنين وينخفض المتوسط إلى النصف.",
    ),
    ask: {
      q: l("An open second diode gives exactly the same output. Which reading tells the two apart?", "الدايود الثاني المفتوح يعطي الخرج نفسه تمامًا. أي قراءة تميّز بين الحالتين؟"),
      options: [
        l("The DC voltage at TP3", "الجهد المستمر على TP3"),
        l("The frequency at TP3", "التردد على TP3"),
        l("The AC voltage at TP2 against the centre tap", "الجهد المتناوب على TP2 بالنسبة إلى نقطة الوسط"),
      ],
      right: 2,
      why: l("With an open diode TP2 still has its 9 V AC; with the wrong socket it has none. At TP3 both look the same.", "مع دايود مفتوح يبقى على TP2 جهد 9 V المتناوب، ومع المقبس الخطأ لا يوجد شيء. أما على TP3 فالحالتان متشابهتان."),
    },
  },
  {
    id: "gain",
    kind: "circuit",
    level: 2,
    title: l("The gain has collapsed", "انهار الكسب"),
    brief: l(
      "A common-emitter amplifier with divider bias. The input is right and there is an output, but it is about forty times too small.",
      "مكبر باعث مشترك بانحياز مقسم الجهد. الدخل صحيح ويوجد خرج، لكنه أصغر من المطلوب بنحو أربعين مرة.",
    ),
    exp: "ex5",
    step: 4,
    setup: amplifier,
    spoil: hide({ el: "m.C2", what: "open" }),
    truth: { where: "m.C2", what: "open" },
    suspects: [{ where: "m.C1", what: "open" }, { where: "m.R7", what: "open" }, { where: "m.R4", what: "short" }, { where: "k.vr2", what: "setting", as: knob("vr2", 0.2) }],
    points: [VCE, VIN, VOUT],
    hints: [
      l("Separate DC from AC. First find out whether the operating point is right.", "افصل بين المستمر والمتناوب. ابدأ بمعرفة هل نقطة التشغيل صحيحة."),
      l("The bias is healthy, so the parts that carry direct current are too. Which parts matter only to the signal?", "الانحياز سليم، إذن القطع التي يمر فيها التيار المستمر سليمة. أي القطع لا يهمّ إلا الإشارة؟"),
      l("The emitter should be at signal ground. Look at TP3 with the oscilloscope at 10 or 50 mV per division, AC coupling.", "يجب أن يكون الباعث على أرضي بالنسبة للإشارة. انظر إلى TP3 بالراسم على 50 mV لكل قسم وباقتران AC."),
    ],
    cause: l(
      "The bypass capacitor C2 is open. The signal current of the emitter now has to pass through R7, whose voltage works against the input. The gain falls from −R_C/r_e to about −R_C/R_E.",
      "متسعة الإمرار C2 مفتوحة. تيار الإشارة في الباعث صار يمر في R7، وجهدها يعاكس الدخل. ينخفض الكسب من ‎−R_C/r_e إلى نحو ‎−R_C/R_E.",
    ),
    ask: {
      q: l("Why did V_CE not change?", "لماذا لم يتغير V_CE؟"),
      options: [
        l("A capacitor carries no direct current, so it has no part in the bias", "المتسعة لا تمرر تيارًا مستمرًا، فلا دور لها في الانحياز"),
        l("C2 is too small to matter", "‏C2 صغيرة جدًا فلا أثر لها"),
        l("The multimeter does not see such small changes", "الملتيميتر لا يرى تغيرًا بهذا الصغر"),
      ],
      right: 0,
      why: l("For DC a charged capacitor is an open circuit whether it is healthy or not. That is why healthy bias and small gain together point to it.", "بالنسبة للتيار المستمر المتسعة المشحونة دائرة مفتوحة سواء كانت سليمة أم لا. لذلك يشير الانحياز السليم مع الكسب الصغير إليها."),
    },
  },
  {
    id: "flatbottom",
    kind: "circuit",
    level: 2,
    title: l("The sine is flat at the bottom", "الموجة مسطحة من الأسفل"),
    brief: l(
      "A common-emitter amplifier with fixed bias. The input is a clean 20 mV sine, but the lower part of the output is cut off.",
      "مكبر باعث مشترك بانحياز ثابت. الدخل موجة جيبية نظيفة 20 mV، لكن الجزء السفلي من الخرج مقطوع.",
    ),
    exp: "ex5",
    step: 1,
    setup: amplifier,
    spoil: knob("vr4", 0.25),
    heal: unknob("vr4", (v) => v < 0.6, 0.97),
    truth: { where: "k.vr4", what: "setting" },
    suspects: [{ where: "k.fg.amp", what: "setting", as: knob("fg.amp", 0.1) }, { where: "m.C1", what: "short" }, { where: "m.R5", what: "open" }],
    points: [VCE, VIN, VOUT],
    works: linear,
    hints: [
      l("The output can move only between two limits. Which limit is at the bottom?", "الخرج يتحرك بين حدين فقط. ما الحد السفلي؟"),
      l("Where does the output stand without a signal? Measure V_CE with the multimeter (⎓).", "أين يقف الخرج بدون إشارة؟ قِس V_CE بالملتيميتر (⎓)."),
      l("The resting point is too close to saturation: the base current is too large. What sets it?", "نقطة السكون قريبة جدًا من التشبع: تيار القاعدة كبير. ما الذي يحدده؟"),
    ],
    cause: l(
      "VR4 is set too low, so the base current is too large. V_CE rests near saturation and the lower half of the swing has no room: the transistor saturates in every cycle.",
      "‏VR4 مضبوطة على قيمة منخفضة فتيار القاعدة كبير. يستقر V_CE قرب التشبع ولا يبقى مجال للنصف السفلي من التأرجح: يتشبع الترانزستور في كل دورة.",
    ),
    ask: {
      q: l("Where should V_CE rest for the largest undistorted swing at V_CC = 12 V?", "أين يجب أن يستقر V_CE للحصول على أكبر تأرجح بلا تشويه عند V_CC = 12 V؟"),
      options: [l("Near 12 V", "قرب 12 V"), l("Near 6 V", "قرب 6 V"), l("Near 0.2 V", "قرب 0.2 V")],
      right: 1,
      why: l("In the middle of the load line the swing has about equal room towards cut-off (12 V) and towards saturation (0.2 V).", "في منتصف خط الحمل يكون المجال متساويًا تقريبًا نحو القطع (12 V) ونحو التشبع (0.2 V)."),
    },
  },
  {
    id: "bothflat",
    kind: "circuit",
    level: 2,
    title: l("Both peaks are flat", "القمتان مسطحتان"),
    brief: l(
      "The same amplifier, set up by another group. V_CE without a signal was measured earlier as 6 V, which is right. Yet the output looks almost like a square wave.",
      "المكبر نفسه عند مجموعة أخرى. قيس V_CE بدون إشارة سابقًا فكان 6 V وهذا صحيح. ومع ذلك يبدو الخرج كأنه موجة مربعة.",
    ),
    exp: "ex5",
    step: 1,
    setup: (s) => ({ ...amplifier(s), scope: { ...s.scope, ch: [s.scope.ch[0], { ...s.scope.ch[1], vdiv: 2 }] } }),
    spoil: knob("fg.amp", 0.1),
    heal: unknob("fg.amp", (v) => v > 0.045, 0.0316),
    truth: { where: "k.fg.amp", what: "setting" },
    suspects: [{ where: "k.vr4", what: "setting", as: knob("vr4", 0.25) }, { where: "m.C1", what: "open" }, { where: "m.R5", what: "short" }],
    points: [VCE, VIN, VOUT],
    works: linear,
    hints: [
      l("When both ends are cut, the output wants to move further than the supply allows. What decides how far it wants to move?", "عندما يُقطع الطرفان يكون الخرج راغبًا في تأرجح أكبر مما يسمح به المصدر. ما الذي يحدد مقدار التأرجح؟"),
      l("Output swing = gain × input. The gain is about 190. Measure the input at TP1.", "تأرجح الخرج = الكسب × الدخل. الكسب نحو 190. قِس الدخل على TP1."),
      l("The input is about ten times the 20 mV of the sheet. Which control sets it?", "الدخل نحو عشرة أضعاف 20 mV المذكورة في الشيت. أي مقبض يحدده؟"),
    ],
    cause: l(
      "The generator's amplitude is far too large. Multiplied by the gain, the output would need tens of volts; it has only 12 V, so the transistor is driven into cut-off and into saturation in every cycle.",
      "سعة المولد أكبر بكثير من المطلوب. مضروبة في الكسب يحتاج الخرج عشرات الفولتات وليس لديه إلا 12 V، فيدخل الترانزستور القطع والتشبع في كل دورة.",
    ),
    ask: {
      q: l("The input is 200 mV peak to peak and the gain about 190. What would the output be without limits?", "الدخل 200 mV من القمة إلى القمة والكسب نحو 190. كم سيكون الخرج لولا الحدود؟"),
      options: [l("About 1 V", "نحو 1 V"), l("About 12 V", "نحو 12 V"), l("About 38 V", "نحو 38 V")],
      right: 2,
      why: l("0.2 V × 190 = 38 V. The supply is 12 V, so more than two thirds of it is cut away.", "‏0.2 V × 190 = 38 V. المصدر 12 V فقط، فيُقطع أكثر من ثلثي الموجة."),
    },
  },
  {
    id: "neveron",
    kind: "circuit",
    level: 2,
    title: l("The switch never turns on", "المفتاح لا يعمل أبدًا"),
    brief: l(
      "The transistor Q3 should be switched on by the +5 V at its base resistor. It stays off: the full 12 V stand across it. The +5 V supply was tested this morning and was fine.",
      "يجب أن يشغّل جهد +5 V عند مقاومة القاعدة الترانزستور Q3. لكنه يبقى مطفأ وعليه 12 V كاملة. مصدر +5 V فُحص هذا الصباح وكان سليمًا.",
    ),
    exp: "ex6",
    step: 1,
    setup: (s) => plus(leads(s, FREE), cord("HB", "m:c.r15", "m:c.bb"), cord("HC", "m:c.r17", "m:c.c1")),
    spoil: move("H1", "m:c.p5", "m:c.e1"),
    heal: move("H1", "m:c.e1", "m:c.p5"),
    truth: { where: "w.H1", what: "socket" },
    partial: [{ claim: { where: "s.ps.p5", what: "short" }, say: l("True: the +5 V supply is overloaded and holds its limit current. But a supply does not overload itself. What draws the current?", "صحيح: مصدر +5 V محمّل فوق طاقته ويثبت عند حد التيار. لكن المصدر لا يحمّل نفسه. ما الذي يسحب التيار؟") }],
    suspects: [{ where: "w.H1", what: "open" }, { where: "m.R15", what: "open" }, { where: "m.Q3", what: "open" }],
    points: [{ name: l("V_CE of Q3 (collector to emitter)", "‏V_CE للترانزستور Q3 (الجامع إلى الباعث)"), red: "m:c.c1", com: "m:c.e1", as: "dc" }, { name: l("The +5 V supply at its socket", "مصدر +5 V عند مقبسه"), red: "tr:ps.p5", com: "tr:ps.gnd", as: "dc" }, { name: l("+5 V input of block c", "مدخل +5 V في الكتلة c"), red: "m:c.p5", com: "tr:ps.gnd", as: "dc" }],
    hints: [
      l("Start at the source of the base current and work towards the base.", "ابدأ من مصدر تيار القاعدة واتجه نحو القاعدة."),
      l("Measure the +5 V directly at the supply's own sockets. Is it 5 V?", "قِس +5 V مباشرة عند مقبسي المصدر نفسه. هل هي 5 V؟"),
      l("A supply that reads almost 0 V while switched on is short-circuited: it gives its limit current and the voltage collapses. Follow its cord to the other end.", "المصدر الذي يقرأ 0 V تقريبًا وهو يعمل مقصور: يعطي أقصى تياره وينهار جهده. تتبّع سلكه إلى طرفه الآخر."),
    ],
    cause: l(
      "The +5 V cord is plugged into the emitter socket of Q3, which is clipped to ground. The supply is short-circuited, goes into its current limit and its voltage falls to almost zero. No base current can flow.",
      "سلك +5 V موصول بمقبس باعث Q3 المشبوك بالأرضي. المصدر مقصور، فيدخل حد التيار ويهبط جهده إلى الصفر تقريبًا، ولا يمر أي تيار قاعدة.",
    ),
    ask: {
      q: l("What does a current-limited supply do when it is short-circuited?", "ماذا يفعل المصدر المحدود التيار عند قصره؟"),
      options: [
        l("It keeps its voltage and gives as much current as asked", "يحافظ على جهده ويعطي أي تيار يُطلب"),
        l("It switches off and must be reset", "ينطفئ ويحتاج إعادة تشغيل"),
        l("It holds its largest current, and its voltage falls to I·R of the load", "يثبت عند أقصى تيار وينخفض جهده إلى I·R للحمل"),
      ],
      right: 2,
      why: l("Above the limit the supply is a source of constant current. Into a cord of a few milliohms that leaves only millivolts.", "فوق الحد يصبح المصدر مصدر تيار ثابت. ومع سلك مقاومته ملي أومات لا يبقى إلا ملي فولتات."),
    },
  },
  {
    id: "burns",
    kind: "circuit",
    level: 3,
    title: l("The LED burns out every time", "الـLED يحترق كل مرة"),
    brief: l(
      "The LED CR4 is burnt. It has already been replaced once, and the new one burnt within seconds. Find the reason before you fit another one.",
      "الـLED المسمى CR4 محترق. استُبدل مرة من قبل فاحترق الجديد خلال ثوانٍ. اعرف السبب قبل أن تركّب واحدًا آخر.",
    ),
    exp: "ex1",
    step: 7,
    setup: (s) => ({ ...knob("vr3", 0)(plus(leads(without(s, "tr:dvm"), FREE), cord("HK", "m:e.k4", "m:e.b1"))), damaged: ["m.CR4"] }),
    spoil: hide({ el: "m.R2", what: "short" }),
    truth: { where: "m.R2", what: "short" },
    partial: [{ claim: { where: "m.CR4", what: "open" }, say: l("True, it is burnt and open. But the last one burnt as well: something lets too much current through.", "صحيح، هو محترق ومفتوح. لكن الذي قبله احترق أيضًا: شيء ما يسمح بمرور تيار أكبر من اللازم.") }],
    suspects: [{ where: "m.R2", what: "open" }, { where: "w.HK", what: "open" }],
    points: [{ name: l("Voltage across the LED", "الجهد على الـLED"), red: "m:e.A", com: "m:e.k4", as: "dc" }],
    hints: [
      l("A part burns when its power is above its rating. What should limit the current of an LED?", "تحترق القطعة عندما تتجاوز قدرتها المقررة. ما الذي يجب أن يحدّ تيار الـLED؟"),
      l("The current is limited by R2 (470 Ω) alone, because VR3 stands at zero. Is R2 really 470 Ω?", "الذي يحدّ التيار هو R2 (‏470 Ω) وحدها لأن VR3 على الصفر. هل R2 فعلًا 470 Ω؟"),
      l("Switch the power off and measure R2 with the Ω function.", "أطفئ التغذية وقِس R2 بوظيفة Ω."),
    ],
    cause: l(
      "The series resistor R2 is short-circuited. Nothing limits the LED's current but the supply's own limit of about 1 A, so the LED takes some 2 W instead of 0.04 W and burns in seconds.",
      "المقاومة المتوالية R2 مقصورة. لا يحدّ تيار الـLED إلا حد المصدر نفسه، نحو 1 A، فيأخذ الـLED نحو 2 W بدل 0.04 W ويحترق خلال ثوانٍ.",
    ),
    ask: {
      q: l("How large is the LED's current with a healthy 470 Ω and V_LED ≈ 2 V?", "كم تيار الـLED مع مقاومة سليمة 470 Ω و V_LED ≈ 2 V؟"),
      options: [l("About 2 mA", "نحو 2 mA"), l("About 21 mA", "نحو 21 mA"), l("About 210 mA", "نحو 210 mA")],
      right: 1,
      why: l("I = (12 V − 2 V)/470 Ω = 21 mA. A healthy LED carries that for ever.", "‏I = (12 V − 2 V)/470 Ω = 21 mA، ويتحمله الـLED السليم دائمًا."),
    },
  },
  /* ================= faults of the measurement ================= */
  {
    id: "nooutput",
    kind: "measure",
    level: 1,
    title: l("The filtered supply gives almost nothing", "المجهز المرشَّح لا يعطي شيئًا تقريبًا"),
    brief: l(
      "A full-wave rectifier with a 220 µF capacitor should give about 11 V. The multimeter at its output reads well below 1 V.",
      "مقوّم موجة كاملة مع متسعة 220 µF يجب أن يعطي نحو 11 V. الملتيميتر على خرجه يقرأ أقل بكثير من 1 V.",
    ),
    exp: "ex3",
    step: 3,
    setup: (s) => ({ ...leads(s, { "osc.ch1": null, "osc.ch1g": null }), dmmMode: "dcv" as DmmMode }),
    spoil: (s) => ({ ...s, dmmMode: "acv" }),
    truth: { where: "i.dmm", what: "function" },
    suspects: [{ where: "m.C6", what: "short" }, { where: "w.H3", what: "open" }, { where: "m.R8", what: "short" }],
    points: [TP3],
    works: (an, s) => s.dmmMode === "dcv" && same(an, s.leads["dmm.v"], "m:c.tp3") && same(an, s.leads["dmm.com"], "m:c.tp4"),
    hints: [
      l("Before you blame the circuit, ask what the instrument is set to measure.", "قبل أن تتهم الدائرة اسأل: ماذا ضُبط الجهاز ليقيس؟"),
      l("Look at the same output with another instrument, for example the oscilloscope with DC coupling.", "انظر إلى الخرج نفسه بجهاز آخر، مثل الراسم باقتران DC."),
      l("The dial stands on ~. That function leaves out the steady part of a voltage.", "القرص على ~. هذه الوظيفة تهمل الجزء الثابت من الجهد."),
    ],
    cause: l(
      "The circuit is healthy. The multimeter stands on V~, which shows only the alternating part: the small ripple on top of about 11 V DC.",
      "الدائرة سليمة. الملتيميتر على V~ التي تعرض الجزء المتناوب فقط: التموج الصغير فوق نحو 11 V مستمرة.",
    ),
    ask: {
      q: l("What does the V~ function show at this output?", "ماذا تعرض وظيفة V~ على هذا الخرج؟"),
      options: [l("The ripple", "التموج"), l("The average value", "القيمة المتوسطة"), l("The peak value", "القيمة العظمى")],
      right: 0,
      why: l("A series capacitor in the meter's AC input blocks the steady part. What remains is the ripple's RMS value, the V_AC of the ripple factor.", "متسعة على التوالي في مدخل AC تحجب الجزء الثابت. يبقى التموج بقيمته RMS، وهو V_AC في معامل التموج."),
    },
  },
  {
    id: "cutoff",
    kind: "measure",
    level: 2,
    title: l("V_CE reads 12 V: is the transistor off?", "‏V_CE يقرأ 12 V: هل الترانزستور مطفأ؟"),
    brief: l(
      "Your partner measures V_CE of Q1 and reads 12 V, so the transistor must be in cut-off, they say. But the base current looks right. Who is wrong, the transistor or the measurement?",
      "زميلك يقيس V_CE للترانزستور Q1 ويقرأ 12 V، ويقول إن الترانزستور في حالة القطع. لكن تيار القاعدة يبدو صحيحًا. من المخطئ: الترانزستور أم القياس؟",
    ),
    exp: "ex5",
    step: 0,
    setup: (s) => leads(amplifier(s), { "dmm.v": "m:a.qc", "dmm.com": "m:a.tp3" }),
    spoil: (s) => leads(s, { "dmm.v": "m:a.tp4" }),
    truth: { where: "i.dmm", what: "leads" },
    suspects: [{ where: "m.Q1", what: "open" }, { where: "m.R1", what: "open" }, { where: "m.R5", what: "short" }],
    points: [VCE],
    works: (an, s) => s.dmmMode === "dcv" && same(an, atEnds(s, "dmm")[0], "m:a.qc") && same(an, atEnds(s, "dmm")[1], "m:a.tp3"),
    hints: [
      l("V_CE is a voltage between two particular points. Which two points does the meter touch?", "‏V_CE جهد بين نقطتين محددتين. ما النقطتان اللتان يلمسهما الجهاز؟"),
      l("Measure the drop across R5 as well. If the transistor were off, no current would flow and the drop would be zero.", "قِس أيضًا الهبوط على R5. لو كان الترانزستور مطفأ لما مر تيار ولكان الهبوط صفرًا."),
      l("Compare the socket of the red lead with the collector in the diagram: which side of R5 is it on?", "قارن مقبس الطرف الأحمر بالجامع في المخطط: على أي جهة من R5 هو؟"),
    ],
    cause: l(
      "The circuit is healthy. The red lead is on the supply side of R5, not on the collector. The meter therefore shows V_CC, which is always 12 V, whatever the transistor does.",
      "الدائرة سليمة. الطرف الأحمر على جهة المصدر من R5 لا على الجامع. لذلك يعرض الجهاز V_CC وهي 12 V دائمًا مهما فعل الترانزستور.",
    ),
    ask: {
      q: l("Which reading would have proved that current flows in the collector?", "أي قراءة كانت ستثبت مرور تيار في الجامع؟"),
      options: [l("V_CC against ground", "‏V_CC بالنسبة للأرضي"), l("The voltage across R5", "الجهد على R5"), l("V_BE", "‏V_BE")],
      right: 1,
      why: l("I_C = V_R5/R5. A drop across the collector resistor is direct evidence of collector current.", "‏I_C = V_{R5}/R5. الهبوط على مقاومة الجامع دليل مباشر على تيار الجامع."),
    },
  },
  {
    id: "noclamp",
    kind: "measure",
    level: 2,
    title: l("The clamper does not shift the wave", "الماسك لا يزيح الموجة"),
    brief: l(
      "A clamper should push the whole square wave below zero. On the oscilloscope the output is still centred on the zero line, just like the input.",
      "يجب أن تدفع دائرة الماسك الموجة المربعة كلها تحت الصفر. على الراسم يبقى الخرج متمركزًا حول خط الصفر مثل الدخل تمامًا.",
    ),
    exp: "ex2",
    step: 11,
    setup: (s) => s,
    spoil: (s) => ({ ...s, scope: { ...s.scope, ch: [s.scope.ch[0], { ...s.scope.ch[1], coupling: "AC" }] } }),
    truth: { where: "i.ch2", what: "coupling" },
    suspects: [{ where: "m.CR13", what: "open" }, { where: "m.C1", what: "short" }, { where: "w.H2", what: "open" }],
    points: [{ name: l("DC voltage at the output (OUT)", "الجهد المستمر على الخرج (OUT)"), red: "m:d.out", com: "tr:ps.gnd", as: "dc" }, { name: l("Output, peak to peak", "الخرج من القمة إلى القمة"), red: "m:d.out", com: "tr:ps.gnd", as: "pp" }],
    works: (an, s) => s.scope.ch[1].coupling === "DC" && s.scope.ch[1].on && same(an, s.leads["osc.ch2"], "m:d.out"),
    hints: [
      l("A clamper changes only the DC level. Is the instrument able to show a DC level now?", "الماسك يغيّر المستوى المستمر فقط. هل يستطيع الجهاز الآن عرض مستوى مستمر؟"),
      l("Measure the average voltage of the output with the multimeter (⎓) and compare it with the trace.", "قِس متوسط جهد الخرج بالملتيميتر (⎓) وقارنه بما يظهر على الشاشة."),
      l("Compare the settings of CH1 and CH2 on the screen's header or in the control panel (CTRL).", "قارن إعدادات CH1 وCH2 في أعلى الشاشة أو في لوحة التحكم (CTRL)."),
    ],
    cause: l(
      "The circuit is healthy. CH2 has AC coupling, which removes the average of every signal. The shift is exactly that average, so the screen hides the one thing a clamper does.",
      "الدائرة سليمة. القناة CH2 على اقتران AC الذي يزيل متوسط كل إشارة. والإزاحة هي هذا المتوسط بالذات، فتخفي الشاشة الشيء الوحيد الذي يفعله الماسك.",
    ),
    ask: {
      q: l("When is AC coupling the right choice?", "متى يكون اقتران AC هو الاختيار الصحيح؟"),
      options: [
        l("Always when the signal alternates", "دائمًا عندما تكون الإشارة متناوبة"),
        l("To see a small signal on top of a large DC voltage", "لرؤية إشارة صغيرة فوق جهد مستمر كبير"),
        l("To measure the DC level", "لقياس المستوى المستمر"),
      ],
      right: 1,
      why: l("Ripple or an amplifier's output can then be enlarged without running off the screen. For DC levels the coupling must be DC.", "عندها يمكن تكبير التموج أو خرج المكبر دون أن يخرج من الشاشة. أما للمستويات المستمرة فيجب أن يكون الاقتران DC."),
    },
  },
];
export const HUNT_BY_ID: Record<string, Hunt> = Object.fromEntries(HUNTS.map((h) => [h.id, h]));

/** the bench as it should be, and as the student finds it: the same every time */
export const healthyBench = (h: Hunt): Snapshot => ((s) => ({ ...s, damaged: [] }))(h.setup(bench(h.exp, h.step)));
export const foundBench = (h: Hunt): Snapshot => h.spoil(h.setup(bench(h.exp, h.step)));

/** this bench with the fault taken out and burnt parts replaced */
export const healed = (h: Hunt, s: Snapshot): Snapshot => ({ ...(h.heal ? h.heal(s) : s), hidden: [], damaged: [] });

/** the fault is still in this bench; a measurement challenge has a healthy circuit throughout */
export function stillFaulty(h: Hunt, s: Snapshot): boolean {
  if (h.kind === "measure") return true;
  const x = healed(h, s);
  return !!s.hidden?.length || x.wires !== s.wires && JSON.stringify(x.wires) !== JSON.stringify(s.wires) || x.knobs !== s.knobs;
}

/** a claim that can be put into the simulator, as a hidden fault */
export const asFault = (c: Claim): HiddenFault | null => (/^[mw]\./.test(c.where) && (c.what === "open" || c.what === "short" || c.what === "reversed") ? { el: c.where, what: c.what } : null);

/* ---- what can be claimed ---- */
const POLAR: PartKind[] = ["D", "Z", "LED", "CP"];
export const CONTROLS: Record<string, L10n> = {
  "k.vr1": l("VR1", "VR1"),
  "k.vr2": l("VR2", "VR2"),
  "k.vr3": l("VR3", "VR3"),
  "k.vr4": l("VR4", "VR4"),
  "k.fg.amp": l("Generator: amplitude", "المولد: السعة"),
  "k.fg.freq": l("Generator: frequency", "المولد: التردد"),
  "k.adj.v": l("Adjustable supply: voltage", "المصدر المتغير: الجهد"),
};
export const SUPPLIES: Record<string, L10n> = { "s.ps.p12": l("+12 V supply", "مصدر +12 V"), "s.ps.p5": l("+5 V supply", "مصدر +5 V"), "s.adj.vp": l("Adjustable supply", "المصدر المتغير") };
export const METERS: Record<string, L10n> = {
  "i.dmm": l("Multimeter 1", "الملتيميتر 1"),
  "i.dmm2": l("Multimeter 2", "الملتيميتر 2"),
  "i.ch1": l("Oscilloscope CH1", "الراسم CH1"),
  "i.ch2": l("Oscilloscope CH2", "الراسم CH2"),
};
/** the four diodes of the bridge carry one designator; they are told apart by where they sit */
export const BRIDGE: Record<string, string> = { CR5: "TP4 → TP1", CR5b: "TP1 → TP3", CR5c: "TP4 → TP2", CR5d: "TP2 → TP3" };

export interface Places {
  parts: string[];
  cords: string[];
  controls: string[];
  supplies: string[];
  meters: string[];
}
/** everything of this challenge that could be at fault, whether it is or not */
export function placesOf(h: Hunt, parts: string[]): Places {
  const s = healthyBench(h);
  const on = (id: string) => s.wires.some((w) => w.a.startsWith(`tr:${id}`) || w.b.startsWith(`tr:${id}`));
  return {
    parts,
    cords: s.wires.map((w) => `w.${w.id}`),
    controls: Object.keys(CONTROLS).filter((k) => on(k.slice(2).split(".")[0])),
    supplies: Object.keys(SUPPLIES).filter((k) => on(k.slice(2))),
    meters: Object.keys(METERS),
  };
}
export function whatsOf(h: Hunt, where: string): What[] {
  if (where.startsWith("m.")) {
    const p = getModule(healthyBench(h).moduleId).parts.find((q) => q.id === where.slice(2));
    return p && POLAR.includes(p.kind) ? ["open", "short", "reversed"] : p && p.pins.length > 2 ? ["open"] : ["open", "short"];
  }
  if (where.startsWith("w.")) return ["open", "socket"];
  if (where.startsWith("k.")) return ["setting"];
  if (where.startsWith("s.")) return ["open", "short"];
  return where.startsWith("i.ch") ? ["coupling", "leads"] : ["function", "leads"];
}
