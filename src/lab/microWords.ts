/** The words of the Physics Microscope, by kind of part: what it does, what acts on it, and what the simulator leaves out. */
import type { L10n } from "./experiments";
import type { PartInfo } from "./analysis";

const l = (en: string, ar: string): L10n => ({ en, ar });

/** a phenomenon the simulator does not represent, and what would be needed to calculate it */
export interface Absent {
  what: L10n;
  needs: L10n;
}
export interface Words {
  /** the idea in simple words */
  idea: L10n[];
  /** what a change does */
  acts: L10n[];
  /** the real part against the model used here */
  real: L10n;
  model: L10n;
  /** where its parameters come from */
  origin: L10n;
  absent: Absent[];
}

const TEMP = l("It works at 27 °C in every run of the bench. Another temperature can be tried under “What if”.", "يعمل عند 27 °C في كل تشغيل للطاولة. يمكن تجربة حرارة أخرى في «ماذا لو».");
const NO_TEMP: Absent = {
  what: l("Any effect of temperature on this part", "أي تأثير للحرارة في هذه القطعة"),
  needs: l("Needs published temperature data of the exact part and a model fitted to them.", "يحتاج بيانات حرارية منشورة للقطعة نفسها ونموذجًا مضبوطًا عليها."),
};
const DOPING: Absent = {
  what: l("Doping, numbers of carriers, electric field and the true width of the depletion region", "التطعيم وأعداد الحاملات والمجال الكهربائي والعرض الحقيقي لمنطقة الاستنزاف"),
  needs: l("Needs the doping and the dimensions of the chip, which makers do not publish, and a device simulator.", "يحتاج تطعيم الشريحة وأبعادها، وهي لا يعلنها المصنّعون، ومحاكيًا للأجهزة نفسها."),
};
const CJ: Absent = {
  what: l("Junction and diffusion capacitance: switching and high-frequency delays", "سعة الوصلة وسعة الانتشار: تأخير الفتح والغلق والترددات العالية"),
  needs: l("Needs the capacitances C_J0 and the transit time of the part in the solver.", "يحتاج إدخال السعة C_J0 وزمن العبور للقطعة في المحاكي."),
};
const RS: Absent = {
  what: l("Series resistance of the chip and its leads", "المقاومة المتسلسلة للشريحة وأطرافها"),
  needs: l("Needs R_S of the part; it matters above some tens of mA.", "يحتاج R_S للقطعة؛ ويظهر أثره فوق بضع عشرات من mA."),
};
const BV: Absent = {
  what: l("Reverse breakdown: here it blocks any reverse voltage", "الانهيار العكسي: هنا تمنع أي جهد عكسي مهما بلغ"),
  needs: l("Needs the breakdown voltage of the part in the solver.", "يحتاج إدخال جهد الانهيار للقطعة في المحاكي."),
};

const DIODE: Words = {
  idea: [
    l("A diode is one crystal with two halves. The p side has mobile holes, the n side has mobile electrons.", "الدايود بلورة واحدة من نصفين: في جهة p فجوات متحركة، وفي جهة n إلكترونات متحركة."),
    l("Where the halves meet the carriers have cancelled each other. What is left is a depletion region with a barrier that keeps the rest apart.", "عند التقاء النصفين ألغت الحاملات بعضها بعضًا، فبقيت منطقة استنزاف فيها حاجز يفصل الباقي."),
    l("A forward voltage lowers the barrier and current flows. A reverse voltage raises it and the current stops.", "الجهد الأمامي يخفض الحاجز فيمر التيار، والجهد العكسي يرفعه فيتوقف."),
  ],
  acts: [
    l("Raise the supply: the current grows almost in proportion, and the diode's own voltage hardly moves.", "ارفع جهد المصدر: يزداد التيار بتناسب تقريبًا، وجهد الدايود نفسه لا يكاد يتغير."),
    l("Increase the series resistor: the current falls. That resistor sets the current, not the diode.", "زد المقاومة المتسلسلة: يقل التيار. هي التي تحدد التيار لا الدايود."),
    l("Warm it: the same current needs about 2 mV less for every degree.", "سخّنه: التيار نفسه يحتاج جهدًا أقل بنحو 2 mV لكل درجة."),
  ],
  real: l("A real diode also has series resistance, capacitance, a breakdown voltage, and a spread from one piece to the next.", "للدايود الحقيقي أيضًا مقاومة متسلسلة وسعة وجهد انهيار، ويختلف من قطعة إلى أخرى."),
  model: l("The simulator uses Shockley's equation alone: one exponential with I_S and n.", "المحاكي يستعمل معادلة شوكلي وحدها: دالة أسية واحدة بالمعاملين I_S و n."),
  origin: l("I_S and n are fitted to typical forward voltages of the data sheet; they are not measured on this part.", "I_S و n مضبوطان على جهود أمامية نموذجية من ورقة البيانات، وليسا مقاسين على هذه القطعة."),
  absent: [BV, CJ, RS, DOPING],
};
const BJT = (pnp: boolean): Words => ({
  idea: [
    pnp
      ? l("Three layers, p-n-p. The emitter is full of holes, and the base between is very thin.", "ثلاث طبقات p-n-p. الباعث مليء بالفجوات، والقاعدة بينهما رقيقة جدًا.")
      : l("Three layers, n-p-n. The emitter is full of electrons, and the base between is very thin.", "ثلاث طبقات n-p-n. الباعث مليء بالإلكترونات، والقاعدة بينهما رقيقة جدًا."),
    l("A small base current opens the base-emitter junction. Most of the carriers that enter the thin base cross it and are collected.", "تيار قاعدة صغير يفتح وصلة القاعدة-الباعث. معظم الحاملات الداخلة إلى القاعدة الرقيقة تعبرها ويجمعها الجامع."),
    l("So a small current controls a larger one, about β times as large.", "وهكذا يتحكم تيار صغير بتيار أكبر منه بنحو β مرة."),
  ],
  acts: [
    l("More base current: more collector current, until the collector resistor takes nearly all the supply. Then it saturates.", "تيار قاعدة أكبر: تيار جامع أكبر، إلى أن تأخذ مقاومة الجامع معظم جهد المصدر، وعندها يتشبع."),
    l("A larger collector resistor: V_CE falls sooner, so saturation comes at a smaller base current.", "مقاومة جامع أكبر: ينخفض V_CE أسرع، فيأتي التشبع عند تيار قاعدة أصغر."),
    l("Warm it: V_BE falls by about 2 mV per degree and β rises, so the operating point drifts.", "سخّنه: يقل V_BE بنحو 2 mV لكل درجة ويرتفع β، فتنزاح نقطة العمل."),
  ],
  real: l("In a real transistor β depends on the current, the junctions have capacitance, and high voltages break it down.", "في الترانزستور الحقيقي يتغير β مع التيار، وللوصلات سعة، والجهود العالية تسبب انهيارًا."),
  model: l("The simulator uses the Ebers-Moll equations with the Early effect and one constant β.", "المحاكي يستعمل معادلات إيبرز-مول مع تأثير إيرلي و β ثابتة."),
  origin: l("β is a typical value within the data-sheet range, so it is assumed. In Real Lab mode this part has its own.", "β قيمة نموذجية ضمن مدى ورقة البيانات، أي أنها مفترضة. في وضع المختبر الحقيقي لهذه القطعة قيمتها الخاصة."),
  absent: [
    { what: l("The change of β with the current", "تغير β مع التيار"), needs: l("Needs the high- and low-current parameters of a Gummel-Poon model.", "يحتاج معاملات التيار العالي والمنخفض في نموذج غَمل-بون.") },
    { what: l("Breakdown of its junctions", "انهيار وصلاته"), needs: BV.needs },
    CJ,
    DOPING,
  ],
});

export const WORDS: Partial<Record<PartInfo["kind"], Words>> = {
  D: DIODE,
  Z: {
    ...DIODE,
    idea: [
      l("Forward, a Zener is an ordinary diode. It is made to be used the other way round.", "الزينر في الاتجاه الأمامي دايود عادي، لكنه مصنوع ليستعمل بالعكس."),
      l("In reverse it blocks until the voltage reaches V_Z. There the field is so strong that carriers get through, and the current can grow freely.", "في الاتجاه العكسي يمنع التيار حتى يبلغ الجهد V_Z. عندها يصبح المجال قويًا إلى حد أن الحاملات تعبر، فيكبر التيار بحرية."),
      l("The voltage hardly changes while the current does. That is why it regulates a voltage.", "الجهد لا يكاد يتغير بينما يتغير التيار. لهذا ينظم الجهد."),
    ],
    acts: [
      l("Raise the supply: the extra voltage falls on the series resistor, and V_Z stays nearly the same.", "ارفع جهد المصدر: يقع الجهد الزائد على المقاومة المتسلسلة ويبقى V_Z شبه ثابت."),
      l("Draw more load current: the Zener current falls by the same amount. When none is left, regulation is lost.", "اسحب تيار حمل أكبر: يقل تيار الزينر بالمقدار نفسه. وإذا لم يبق منه شيء ضاع التنظيم."),
      l("Increase the series resistor: less current for Zener and load together.", "زد المقاومة المتسلسلة: يقل التيار المتاح للزينر والحمل معًا."),
    ],
    real: l("A real Zener has a softer knee and a resistance of some ohms. Below about 5 V tunnelling dominates, above it the avalanche.", "للزينر الحقيقي ركبة أنعم ومقاومة بضعة أومات. تحت نحو 5 V يغلب النفق الكمي وفوقه الانهيار الجرفي."),
    model: l("The simulator adds one steep exponential at V_Z to the diode. It does not tell tunnelling from avalanche.", "المحاكي يضيف إلى الدايود دالة أسية حادة عند V_Z، ولا يميز بين النفق الكمي والانهيار الجرفي."),
    origin: l("V_Z is the nominal voltage. That it holds at 1 mA is assumed, and so is its change with temperature.", "V_Z هو الجهد الاسمي. أما أنه يتحقق عند 1 mA فمفترض، وكذلك تغيره مع الحرارة."),
    absent: [
      { what: l("Which mechanism breaks it down: tunnelling (Zener) or avalanche", "أي آلية تسبب الانهيار: النفق الكمي (زينر) أم الجرفي"), needs: DOPING.needs },
      { what: l("Its real dynamic resistance and the leakage before the knee", "مقاومته الديناميكية الحقيقية والتسرب قبل الركبة"), needs: l("Needs Z_ZT and I_R of the part fitted into the model.", "يحتاج ضبط Z_ZT و I_R للقطعة في النموذج.") },
      CJ,
      DOPING,
    ],
  },
  LED: {
    ...DIODE,
    idea: [
      l("An LED is a diode of another crystal. Its barrier is higher, so it needs about 1.8 to 2.2 V.", "الثنائي الضوئي دايود من بلورة أخرى. حاجزه أعلى، فيحتاج نحو 1.8 إلى 2.2 V."),
      l("When an electron falls into a hole the two disappear together. This is recombination, and in this crystal the energy leaves as light.", "عندما يسقط إلكترون في فجوة يختفيان معًا. هذه إعادة الاتحاد، وفي هذه البلورة تخرج الطاقة ضوءًا."),
      l("More current, more recombinations each second, more light. The colour depends on the crystal, not on the current.", "تيار أكبر يعني عمليات اتحاد أكثر في الثانية وضوءًا أكثر. واللون يحدده نوع البلورة لا التيار."),
    ],
    acts: DIODE.acts.slice(0, 2),
    model: l("The simulator uses Shockley's equation with other parameters. The brightness on the bench follows the current; no light output is calculated.", "المحاكي يستعمل معادلة شوكلي بمعاملات أخرى. السطوع على الطاولة يتبع التيار، ولا تُحسب كمية الضوء."),
    absent: [
      { what: l("Light power, wavelength and efficiency", "قدرة الضوء وطوله الموجي وكفاءته"), needs: l("Needs the optical data sheet of the exact LED.", "يحتاج ورقة البيانات الضوئية للثنائي نفسه.") },
      NO_TEMP,
      BV,
      CJ,
      DOPING,
    ],
  },
  NPN: BJT(false),
  PNP: BJT(true),
  NJF: {
    idea: [
      l("A bar of n material joins source and drain: the channel. It conducts with no gate voltage at all.", "شريط من مادة n يصل المنبع بالمصرف: هو القناة. وهي توصل حتى بلا جهد على البوابة."),
      l("The gate is a p region beside it. A negative gate voltage widens the depletion region, which squeezes the channel from the side.", "البوابة منطقة p بجانبه. الجهد السالب على البوابة يوسع منطقة الاستنزاف فتضيق القناة من الجانب."),
      l("At V_GS(off) the channel is closed. Almost no gate current is needed.", "عند V_GS(off) تنغلق القناة. ولا تحتاج البوابة تيارًا يذكر."),
    ],
    acts: [
      l("Make the gate more negative: the drain current falls with the square of the distance to V_GS(off).", "اجعل البوابة أكثر سالبية: يقل تيار المصرف مع مربع البعد عن V_GS(off)."),
      l("Raise V_DS from zero: the current rises like through a resistor, then levels off at pinch-off.", "ارفع V_DS من الصفر: يرتفع التيار كما في مقاومة، ثم يستقر عند الاختناق."),
      l("Increase the drain resistor: V_DS falls, and the transistor may leave saturation.", "زد مقاومة المصرف: ينخفض V_DS وقد يخرج الترانزستور من التشبع."),
    ],
    real: l("Real 2SK30A pieces differ widely: I_DSS runs from 0.3 to 6.5 mA over the grades of the type.", "تختلف قطع 2SK30A الحقيقية كثيرًا: I_DSS من 0.3 إلى 6.5 mA عبر أصناف هذا النوع."),
    model: l("The simulator uses the square law with a slight slope λ, and two diodes from the gate to the channel.", "المحاكي يستعمل القانون التربيعي مع ميل طفيف λ، ودايودين من البوابة إلى القناة."),
    origin: l("I_DSS and V_GS(off) are assumed, inside the spread of the data sheet.", "I_DSS و V_GS(off) مفترضان، ضمن مدى ورقة البيانات."),
    absent: [NO_TEMP, { what: l("Breakdown between gate and channel", "الانهيار بين البوابة والقناة"), needs: BV.needs }, CJ, DOPING],
  },
  NMOS: {
    idea: [
      l("Source and drain are two n islands in p material. Without a gate voltage nothing joins them.", "المنبع والمصرف جزيرتان من n في مادة p. بلا جهد على البوابة لا شيء يصل بينهما."),
      l("The gate is insulated by oxide. A positive gate voltage draws electrons to the surface until they form a channel.", "البوابة معزولة بالأكسيد. الجهد الموجب عليها يجذب الإلكترونات إلى السطح حتى تكوّن قناة."),
      l("The channel appears above V_th. No steady gate current flows through the oxide.", "تظهر القناة فوق V_th. ولا يمر تيار ثابت في البوابة عبر الأكسيد."),
    ],
    acts: [
      l("Raise V_GS above the threshold: the drain current grows with the square of the overdrive.", "ارفع V_GS فوق العتبة: يزداد تيار المصرف مع مربع جهد القيادة الزائد."),
      l("Raise V_DS from zero: the current rises like through a resistor, then levels off at pinch-off.", "ارفع V_DS من الصفر: يرتفع التيار كما في مقاومة، ثم يستقر عند الاختناق."),
      l("Increase the drain resistor: V_DS falls, and the transistor may become ohmic.", "زد مقاومة المصرف: ينخفض V_DS وقد يدخل الترانزستور المنطقة الأومية."),
    ],
    real: l("A real MOSFET already conducts a little below V_th, and a power type has a diode between source and drain.", "الـ MOSFET الحقيقي يوصل قليلًا حتى تحت V_th، وفي أنواع القدرة دايود بين المنبع والمصرف."),
    model: l("The simulator uses the square law with a slight slope λ. The gate is a perfect insulator.", "المحاكي يستعمل القانون التربيعي مع ميل طفيف λ، والبوابة عازل تام."),
    origin: l("All parameters are assumed: the board does not name the part.", "كل المعاملات مفترضة: اللوحة لا تذكر رقم القطعة."),
    absent: [
      NO_TEMP,
      { what: l("Current below the threshold, and the body diode", "التيار تحت العتبة ودايود الجسم"), needs: l("Needs the type number and a fuller MOSFET model.", "يحتاج رقم القطعة ونموذج MOSFET أكمل.") },
      { what: l("The charge of the gate and its delay", "شحنة البوابة وتأخيرها"), needs: l("Needs the gate capacitances of the part in the solver.", "يحتاج إدخال سعات البوابة للقطعة في المحاكي.") },
      DOPING,
    ],
  },
  R: {
    idea: [l("A resistor holds the current back. The voltage across it and the current through it always grow together.", "المقاومة تعيق التيار. الجهد على طرفيها والتيار فيها يكبران معًا دائمًا."), l("The energy it takes becomes heat.", "والطاقة التي تأخذها تصبح حرارة.")],
    acts: [l("Double the voltage: twice the current and four times the heat.", "ضاعف الجهد: تيار مضاعف وحرارة أربعة أضعاف."), l("Double the resistance at the same voltage: half the current.", "ضاعف المقاومة عند الجهد نفسه: نصف التيار.")],
    real: l("A real resistor is off its printed value and changes a little when it warms up.", "المقاومة الحقيقية تختلف عن قيمتها المطبوعة وتتغير قليلًا عندما تسخن."),
    model: l("The simulator uses Ohm's law exactly. In Real Lab mode the value itself is off by up to 5 %.", "المحاكي يستعمل قانون أوم تمامًا. في وضع المختبر الحقيقي تنحرف القيمة نفسها حتى 5 %."),
    origin: l("The printed value.", "القيمة المطبوعة."),
    absent: [{ what: l("The change of its value with temperature", "تغير قيمتها مع الحرارة"), needs: l("Needs the temperature coefficient of the part (some 100 ppm/K).", "يحتاج معامل الحرارة للقطعة (مئات ppm/K).") }],
  },
  C: {
    idea: [l("A capacitor stores charge on two plates. Its voltage tells how full it is.", "المتسعة تخزن الشحنة على لوحين، وجهدها يدل على مقدار امتلائها."), l("Current flows only while the voltage changes. So it blocks a steady voltage and lets a changing one act through.", "يمر التيار فقط أثناء تغير الجهد. لذلك تمنع الجهد الثابت وتنقل أثر الجهد المتغير.")],
    acts: [l("Raise the frequency: the reactance falls and more current flows.", "ارفع التردد: تقل المفاعلة ويمر تيار أكبر."), l("A larger capacitance: slower charging, less ripple.", "سعة أكبر: شحن أبطأ وتموج أقل.")],
    real: l("A real capacitor leaks, has some series resistance, and electrolytic ones are far off their print.", "المتسعة الحقيقية تسرب قليلًا ولها مقاومة متسلسلة، والكيميائية تنحرف كثيرًا عن المطبوع."),
    model: l("The simulator uses an ideal capacitance.", "المحاكي يستعمل سعة مثالية."),
    origin: l("The printed value.", "القيمة المطبوعة."),
    absent: [{ what: l("Leakage, series resistance (ESR) and highest voltage", "التسرب والمقاومة المتسلسلة (ESR) والجهد الأقصى"), needs: l("Needs these figures from the data sheet of the part.", "يحتاج هذه الأرقام من ورقة بيانات القطعة.") }],
  },
  L: {
    idea: [l("An inductor stores energy in a magnetic field around its wire. The field resists any change of the current.", "الملف يخزن الطاقة في مجال مغناطيسي حول سلكه، والمجال يقاوم أي تغير في التيار."), l("With a steady current only the resistance of the wire is left.", "ومع تيار ثابت لا تبقى إلا مقاومة السلك.")],
    acts: [l("Raise the frequency: the reactance rises and less current flows.", "ارفع التردد: تزداد المفاعلة ويقل التيار."), l("A larger inductance: the current changes more slowly.", "محاثة أكبر: يتغير التيار أبطأ.")],
    real: l("A real coil has losses in its core, and its inductance falls when the core saturates.", "للملف الحقيقي فقد في قلبه، وتقل محاثته عندما يتشبع القلب."),
    model: l("The simulator uses an ideal inductance in series with the resistance of the wire.", "المحاكي يستعمل محاثة مثالية على التوالي مع مقاومة السلك."),
    origin: l("The printed value; the resistance of the wire is assumed (3 Ω per mH).", "القيمة المطبوعة؛ ومقاومة السلك مفترضة (3 Ω لكل mH)."),
    absent: [{ what: l("Saturation and losses of the core, capacitance of the winding", "تشبع القلب وفقده وسعة اللفات"), needs: l("Needs data of the core and of the winding.", "يحتاج بيانات القلب واللف.") }],
  },
};
WORDS.RV = WORDS.R;
WORDS.CP = WORDS.C;
WORDS.POT = WORDS.VR = {
  ...WORDS.R!,
  idea: [l("One resistor with a sliding contact B. The knob decides how much of it lies on each side.", "مقاومة واحدة لها تماس منزلق B. المقبض يحدد كم منها يقع على كل جهة."), l("Between two voltages the wiper gives any voltage in between: a divider.", "وبين جهدين يعطي المنزلق أي جهد بينهما: مقسم جهد.")],
  acts: [l("Turn the knob: one side grows by what the other loses.", "أدر المقبض: يزيد طرف بقدر ما ينقص الآخر."), l("Load the wiper: its voltage falls below the unloaded value.", "حمّل المنزلق: ينخفض جهده عن قيمته بلا حمل.")],
};

/** parts the microscope does not open, and why */
export const NOT_HERE: Partial<Record<PartInfo["kind"], L10n>> & { other: L10n } = {
  OA: l("An op-amp holds some twenty transistors. The simulator has a model of its behaviour as a whole, not of its inside, so there is no internal state to show.", "المكبر العملياتي فيه نحو عشرين ترانزستورًا. المحاكي فيه نموذج لسلوكه الكلي لا لداخله، فلا توجد حالة داخلية لعرضها."),
  SPK: l("The loudspeaker is an 8 Ω resistor in the simulator. Its motion is not calculated.", "السماعة في المحاكي مقاومة 8 Ω، وحركتها لا تُحسب."),
  other: l("This is a source or an instrument, not a component. Its settings and readings are on the bench.", "هذا مصدر أو جهاز قياس وليس مكوّنًا. ضبطه وقراءاته على الطاولة."),
};

/** the note about temperature, for the parts that have one */
export const TEMP_NOTE = TEMP;
/** how currents are counted */
export const SIGNS: Partial<Record<PartInfo["kind"], L10n>> = {
  D: l("Conventional current, positive from anode to cathode.", "التيار الاصطلاحي، موجب من الأنود إلى الكاثود."),
  NPN: l("Conventional current: I_C and I_B are positive into the transistor, I_E is positive out of it.", "التيار الاصطلاحي: I_C و I_B موجبان عند الدخول إلى الترانزستور، و I_E موجب عند الخروج منه."),
  PNP: l("Counted as for an NPN: into collector and base, out of the emitter. In a PNP every current runs the other way, so all are negative.", "تُحسب كما في NPN: إلى الجامع والقاعدة، ومن الباعث إلى الخارج. في PNP يجري كل تيار بالعكس، فتظهر كلها سالبة."),
  NJF: l("Conventional current, positive into the drain and into the gate.", "التيار الاصطلاحي، موجب عند الدخول إلى المصرف وإلى البوابة."),
  R: l("Conventional current, positive from the first terminal to the second.", "التيار الاصطلاحي، موجب من الطرف الأول إلى الثاني."),
};
SIGNS.Z = SIGNS.LED = SIGNS.D;
SIGNS.NMOS = SIGNS.NJF;
SIGNS.RV = SIGNS.C = SIGNS.CP = SIGNS.L = SIGNS.R;
SIGNS.POT = SIGNS.VR = l("Conventional current, positive into A and out of C.", "التيار الاصطلاحي، موجب عند الدخول إلى A والخروج من C.");

/** what a part has to say when it has no operating point */
export const STATES = {
  burnt: l("This part has burnt out. It is an open circuit until it is replaced, so it has no operating state.", "هذه القطعة محترقة. هي دائرة مفتوحة حتى تُستبدل، فلا حالة عمل لها."),
  open: l("One of its terminals leads nowhere, so no current can flow. Connect it to see how it works.", "أحد أطرافها لا يصل إلى شيء، فلا يمكن أن يمر تيار. وصّلها لترى كيف تعمل."),
  unpowered: l("Nothing in its circuit supplies it. Switch the power on, or connect a source.", "لا شيء في دائرتها يغذيها. شغّل التغذية أو وصّل مصدرًا."),
  short: l("All its terminals are on the same point, so there is no voltage across it.", "كل أطرافها على النقطة نفسها، فلا جهد عليها."),
  unknown: l("The voltage of one of its terminals is not defined, so its state cannot be calculated.", "جهد أحد أطرافها غير محدد، فلا يمكن حساب حالتها."),
} satisfies Record<string, L10n>;
