/**
 * The study side of each experiment: why the circuit exists, its equations, what to look for,
 * what to be careful with, questions to predict and to explain, and which cells belong to which
 * circuit. Theory follows the laboratory sheets; nothing here gives a measured value away.
 */
import type { ExperimentDef, L10n } from "./experiments";
import { circuitsOf } from "./circuits";
import { isWord } from "./theory";

export const l = (en: string, ar: string): L10n => ({ en, ar });

export interface Prediction {
  id: string;
  q: L10n;
  /** a number, checked against the reference of this cell */
  cell?: [table: string, r: number, c: number];
  /** or a choice, with the right one and why */
  options?: L10n[];
  right?: number;
  because?: L10n;
}
export interface Study {
  purpose: L10n;
  theory: L10n[];
  eqs: { f: string; means: L10n }[];
  observe: L10n[];
  safety: L10n[];
  guided: L10n[];
}

const SUPPLY = l("Switch the power off before you change the wiring, and check polarity (red to +) before switching on.", "أطفئ القدرة قبل تغيير الأسلاك، وتأكد من القطبية (الأحمر إلى +) قبل التشغيل.");
const AMMETER = l("An ammeter goes in series. Across a supply it is a short circuit: its 400 mA fuse blows.", "مقياس التيار يُربط على التوالي. ربطه على طرفي مصدر قصر كهربائي يحرق فيوزه 400mA.");
const GROUNDS = l("Both scope ground clips are joined inside the instrument: put them on the same point of the circuit.", "ماسكا أرضي الراسم موصولان داخل الجهاز: ضعهما على النقطة نفسها من الدائرة.");

export const STUDY: Record<string, Study> = {
  ex1: {
    purpose: l("A diode lets current through one way only. The V–I curve shows how it does so, and is what every rectifier, clipper and regulator in the next experiments relies on.", "الدايود يمرر التيار باتجاه واحد فقط. منحني V–I يبيّن كيف يحدث ذلك، وعليه تعتمد دوائر التقويم والقطع والتنظيم في التجارب التالية."),
    theory: [
      l("In forward bias the applied voltage lowers the barrier of the junction (about 0.2 – 0.3 V in germanium, 0.6 – 0.7 V in silicon). Past it the current grows exponentially. In reverse bias only a tiny leakage flows.", "في الانحياز الأمامي تخفض الفولتية المسلطة حاجز الوصلة (نحو 0.2 – 0.3V للجرمانيوم و0.6 – 0.7V للسيليكون)، وبعده يزداد التيار أسياً. وفي الانحياز العكسي يمر تيار تسرب ضئيل فقط."),
      l("A Zener diode is made to conduct in reverse at its breakdown voltage V_Z and to hold that voltage nearly constant. An LED needs a higher forward voltage because it gives its energy out as light.", "دايود الزينر مصمم ليوصل عكسياً عند جهد الانهيار V_Z ويُبقي الفولتية شبه ثابتة. والثنائي الضوئي يحتاج فولتية أمامية أعلى لأنه يحوّل الطاقة إلى ضوء."),
    ],
    eqs: [
      { f: "I_F = I_S·(e^{V_F/(n·V_T)} − 1)", means: l("Shockley's equation; V_T ≈ 26 mV at room temperature", "معادلة شوكلي؛ V_T ≈ 26mV بدرجة حرارة الغرفة") },
      { f: "R_F = V_F/I_F", means: l("static resistance at one point", "المقاومة الساكنة عند نقطة") },
      { f: "r_d = ΔV_F/ΔI_F", means: l("dynamic resistance between two points", "المقاومة الديناميكية بين نقطتين") },
      { f: "P_{Zmax} = V_Z·I_{Zmax}", means: l("limit of the Zener", "حد قدرة الزينر") },
    ],
    observe: [
      l("Where the forward current stops being negligible, for silicon, germanium and the LED.", "أين يتوقف التيار الأمامي عن كونه مهملاً للسيليكون والجرمانيوم والـLED."),
      l("How the Zener's voltage behaves once its current starts to flow.", "كيف تتصرف فولتية الزينر بعد أن يبدأ تياره."),
    ],
    safety: [SUPPLY, AMMETER, l("Keep the series resistor (R1 or R2) in the circuit: a diode directly across a supply burns.", "أبقِ المقاومة على التوالي (R1 أو R2) في الدائرة: الدايود المربوط مباشرة على المصدر يحترق.")],
    guided: [
      l("Between which two rows of Table 1.2 does the silicon current grow most in proportion? What does that tell you about the shape of the curve?", "بين أي صفين من الجدول 1.2 تكون أكبر نسبة زيادة في تيار السيليكون؟ وماذا يخبرك ذلك عن شكل المنحني؟"),
      l("How much of your reverse current belongs to the voltmeter and not to the diode?", "كم من التيار العكسي الذي قسته يعود لمقياس الفولتية لا للدايود؟"),
    ],
  },
  ex2: {
    purpose: l("Clippers cut off part of a waveform (to protect an input or limit a level); clampers keep its shape and move it up or down.", "دوائر القطع تزيل جزءاً من الموجة (لحماية مدخل أو تحديد مستوى)، ودوائر الإمساك تُبقي شكلها وتزيحها للأعلى أو للأسفل."),
    theory: [
      l("Take each half-cycle by itself: decide whether the diode is on or off, replace it by V_D or by an open circuit, and read the output. A bias E in series with the diode moves the cutting level to E ± V_D.", "خذ كل نصف دورة على حدة: قرر هل الدايود موصل أم قاطع، وعوّضه بـV_D أو بدائرة مفتوحة، ثم اقرأ الخرج. والفولتية E على التوالي مع الدايود تنقل مستوى القطع إلى E ± V_D."),
      l("In a clamper the capacitor charges to nearly the peak through the diode and then acts as a battery in series with the input. R·C must be much longer than the period.", "في دائرة الإمساك تُشحن المتسعة عبر الدايود إلى قرابة القمة ثم تعمل كبطارية على التوالي مع الدخل، ويجب أن يكون R·C أطول بكثير من الدورة."),
    ],
    eqs: [
      { f: "V_{out} = V_{in} − V_D", means: l("series clipper while the diode conducts", "القاطع المتوالي والدايود موصل") },
      { f: "V_{out} = E ± V_D", means: l("level of a biased parallel clipper", "مستوى القاطع المتوازي المنحاز") },
      { f: "V_C = V_p − V_D ± E", means: l("voltage the clamper's capacitor keeps", "الفولتية التي تحتفظ بها متسعة الماسك") },
      { f: "R·C ≫ T", means: l("condition for a clamper to keep the shape", "شرط محافظة الماسك على الشكل") },
    ],
    observe: [l("Both channels on DC coupling with the same zero line: a clamper's shift is invisible on AC.", "القناتان على DC وبخط صفر واحد: إزاحة الماسك لا تظهر على AC."), l("The corners where the diode starts and stops conducting.", "الزوايا التي يبدأ عندها الدايود التوصيل ويتوقف.")],
    safety: [GROUNDS, l("Set the 10 Vp-p on the scope before connecting the generator to the board.", "اضبط 10Vp-p على الراسم قبل ربط المولد باللوحة.")],
    guided: [
      l("How does the measured cutting level differ from the ideal one, and which part of the circuit causes it?", "كيف يختلف مستوى القطع المقاس عن المثالي، وأي جزء من الدائرة يسببه؟"),
      l("What happens to the output of clamper (a) if R5 is made 100 times smaller? Explain with R·C and the period.", "ماذا يحدث لخرج الماسك (a) لو صغّرت R5 مئة مرة؟ فسّر بواسطة R·C وزمن الدورة."),
      l("Which of the circuits you built keeps the peak-to-peak value of the input, and why?", "أي من الدوائر التي بنيتها تحافظ على قيمة القمة إلى القمة للدخل، ولماذا؟"),
    ],
  },
  ex3: {
    purpose: l("Turn the mains-frequency AC of the transformer into DC, and see what a filter capacitor and the load do to it: the first half of every power supply.", "تحويل التيار المتناوب للمحولة إلى مستمر، ورؤية تأثير متسعة الترشيح والحمل: النصف الأول من كل مجهز قدرة."),
    theory: [
      l("A half-wave rectifier uses one half-cycle in two; a full-wave one uses both, so its ripple has twice the frequency. The bridge has two diodes in the path, the centre-tapped circuit one.", "مقوّم نصف الموجة يستخدم نصف دورة من كل اثنتين، ومقوّم الموجة الكاملة يستخدمهما معاً فيتضاعف تردد التموج. في القنطرة دايودان في مسار التيار، وفي دائرة نقطة الوسط دايود واحد."),
      l("The capacitor charges to the peak and feeds the load between peaks. The lighter the load (the larger R_L), the less it discharges.", "تُشحن المتسعة إلى القمة وتغذي الحمل بين القمم. وكلما خف الحمل (كبرت R_L) قلّ تفريغها."),
    ],
    eqs: [
      { f: "V_m = √2·V_{rms}", means: l("peak of the winding", "قمة الملف") },
      { f: "V_{DC} = V_m/π = 0.318·V_m", means: l("half-wave, ideal diode", "نصف موجة، دايود مثالي") },
      { f: "V_{DC} = 2V_m/π = 0.636·V_m", means: l("full-wave and bridge, ideal diodes", "موجة كاملة وقنطرة، دايودات مثالية") },
      { f: "V_{r(pp)} ≈ V_{DC}/(f·R_L·C)", means: l("ripple with a filter; f = 50 Hz (half) or 100 Hz (full)", "التموج مع المرشح؛ f = 50Hz (نصف) أو 100Hz (كاملة)") },
      { f: "r = V_{AC}/V_{DC}", means: l("ripple factor", "معامل التموج") },
    ],
    observe: [l("How many humps there are in 20 ms.", "عدد القمم في 20ms."), l("How the ripple changes when VR4 goes from minimum to maximum.", "كيف يتغير التموج عندما ينتقل VR4 من أدناه إلى أعلاه.")],
    safety: [SUPPLY, l("Electrolytic capacitors have a polarity; reversed they are destroyed.", "المتسعات الكيميائية لها قطبية، وعكسها يتلفها."), l("The bridge's output is not referred to the transformer's centre: do not ground both at once, or a diode shorts the winding.", "خرج القنطرة ليس منسوباً إلى وسط المحولة: لا تؤرض الاثنين معاً وإلا قصّر أحد الدايودات الملف.")],
    guided: [
      l("Compare your ripple factors with and without the capacitor. Which change helped more: the capacitor or the second half-cycle?", "قارن معاملات التموج مع المتسعة وبدونها. أيهما أفاد أكثر: المتسعة أم نصف الدورة الثاني؟"),
      l("The bridge has twice the diode drop. Is its DC output still higher than the centre-tapped circuit's here? Why?", "في القنطرة ضعف هبوط الدايود. هل خرجها المستمر ما زال أعلى من دائرة نقطة الوسط هنا؟ ولماذا؟"),
    ],
  },
  ex4: {
    purpose: l("See how a small base current controls a large collector current, and plot the curves an amplifier designer reads from a data sheet.", "رؤية كيف يتحكم تيار قاعدة صغير بتيار جامع كبير، ورسم المنحنيات التي يقرؤها مصمم المكبرات من ورقة البيانات."),
    theory: [
      l("A transistor has two junctions. With the base–emitter junction on and the collector–base junction reversed it is in the active region, where I_C follows I_B.", "للترانزستور وصلتان. عندما توصل وصلة القاعدة–الباعث وتنعكس وصلة الجامع–القاعدة يكون في المنطقة الفعالة حيث يتبع I_C تيار القاعدة I_B."),
      l("With no base current it is cut off. When the collector resistor takes nearly all the supply voltage, V_CE falls below about 0.3 V and the transistor is saturated.", "بدون تيار قاعدة يكون في القطع. وعندما تأخذ مقاومة الجامع معظم فولتية المصدر تهبط V_CE تحت نحو 0.3V ويكون في الإشباع."),
    ],
    eqs: [
      { f: "β = I_C/I_B", means: l("current gain", "كسب التيار") },
      { f: "I_E = I_C + I_B", means: l("current law at the transistor", "قانون التيار عند الترانزستور") },
      { f: "V_{CE} = V_{CC} − I_C·R_C", means: l("load line", "خط الحمل") },
      { f: "V_{BB} = I_B·R_1 + V_{BE}", means: l("base loop", "حلقة القاعدة") },
    ],
    observe: [l("Whether β stays the same as I_B grows.", "هل تبقى β ثابتة مع زيادة I_B."), l("How flat I_C is once V_CE is above a few tenths of a volt.", "مدى استواء I_C بعد أن تتجاوز V_CE بضعة أعشار الفولت.")],
    safety: [SUPPLY, AMMETER, l("Turn VR2 slowly from the end where I_B is zero.", "دوّر VR2 ببطء ابتداءً من الطرف الذي يكون فيه I_B صفراً.")],
    guided: [
      l("Use two of your rows to show that I_E = I_C + I_B within the resolution of the meters.", "استخدم صفين من نتائجك لتبين أن I_E = I_C + I_B ضمن دقة المقاييس."),
      l("Mark on your output curves where the transistor is saturated, active and cut off.", "حدد على منحنيات الخرج أين يكون الترانزستور مشبعاً وفعالاً ومقطوعاً."),
    ],
  },
  ex5: {
    purpose: l("Set a transistor's operating point three ways, then use it to amplify a small signal and see what stability costs in gain.", "ضبط نقطة عمل الترانزستور بثلاث طرق، ثم استخدامه لتكبير إشارة صغيرة ورؤية ما تكلفه الاستقرارية من الكسب."),
    theory: [
      l("The DC load line joins V_CC on the voltage axis to V_CC/R_C on the current axis. The Q-point is put in its middle (V_CE = ½V_CC) so the output can swing equally both ways.", "يصل خط الحمل المستمر بين V_CC على محور الفولتية وV_CC/R_C على محور التيار. وتوضع نقطة العمل في وسطه (V_CE = ½V_CC) ليتأرجح الخرج بالتساوي في الاتجاهين."),
      l("An emitter resistor makes the operating point depend less on β, but in the signal path it lowers the gain. A bypass capacitor removes it for the signal only.", "مقاومة الباعث تقلل اعتماد نقطة العمل على β، لكنها في مسار الإشارة تخفض الكسب. ومتسعة التمرير تلغيها للإشارة فقط."),
    ],
    eqs: [
      { f: "I_{C(sat)} = V_{CC}/(R_C + R_E)", means: l("end of the load line on the current axis", "طرف خط الحمل على محور التيار") },
      { f: "r_e = 26 mV/I_E", means: l("the emitter's own AC resistance", "المقاومة المتناوبة الداخلية للباعث") },
      { f: "A_v = −R_C/r_e", means: l("gain with the emitter at AC ground", "الكسب والباعث على أرضي متناوب") },
      { f: "A_v = −R_C/(r_e + R_E)", means: l("gain with the emitter resistor in the signal path", "الكسب ومقاومة الباعث في مسار الإشارة") },
    ],
    observe: [l("Which peak of the output flattens first as the signal grows.", "أي قمة من الخرج تتسطح أولاً مع زيادة الإشارة."), l("The phase of the output against the input.", "طور الخرج بالنسبة للدخل.")],
    safety: [SUPPLY, AMMETER, l("Set the operating point with the generator's amplitude at zero; add the signal afterwards.", "اضبط نقطة العمل وسعة المولد صفر، ثم أضف الإشارة.")],
    guided: [
      l("Which of the three circuits moves its Q-point least when β changes? Explain with the emitter resistor.", "أي الدوائر الثلاث تتحرك نقطة عملها أقل عندما تتغير β؟ فسّر بمقاومة الباعث."),
      l("Compare the gain with and without C2. What does the bypass capacitor do, and what is the price of leaving it out?", "قارن الكسب مع C2 وبدونها. ماذا تفعل متسعة التمرير، وما ثمن حذفها؟"),
      l("When you raised the input until the output was distorted, was it cut off or saturation that came first? How does the load line show it?", "عندما رفعت الدخل حتى تشوه الخرج، هل جاء القطع أولاً أم الإشباع؟ وكيف يبين خط الحمل ذلك؟"),
    ],
  },
  ex6: {
    purpose: l("Three more uses of the transistor: a stage with a very low input resistance, a switch, and two stages in cascade.", "ثلاثة استخدامات أخرى للترانزستور: مرحلة بممانعة دخل منخفضة جداً، ومفتاح، ومرحلتان متتاليتان."),
    theory: [
      l("In common base the signal enters at the emitter: the current gain is just under 1, the voltage gain is large and the output is in phase with the input.", "في القاعدة المشتركة تدخل الإشارة من الباعث: كسب التيار أقل من 1 بقليل، وكسب الفولتية كبير، والخرج بطور الدخل نفسه."),
      l("As a switch the transistor is only ever cut off or saturated. In a cascade the gains multiply, and each stage loads the one before it.", "كمفتاح يكون الترانزستور إما مقطوعاً أو مشبعاً فقط. وفي المكبر المتتالي تُضرب المكاسب، وكل مرحلة تحمّل التي قبلها."),
    ],
    eqs: [
      { f: "A_i = I_C/I_E", means: l("current gain in common base", "كسب التيار في القاعدة المشتركة") },
      { f: "Z_i = 26 mV/I_E", means: l("input resistance at the emitter", "ممانعة الدخل عند الباعث") },
      { f: "A_p = A_i·A_v", means: l("power gain", "كسب القدرة") },
      { f: "I_{C(sat)} = (V_{CC} − V_{CE(sat)})/R_C", means: l("current of the closed switch", "تيار المفتاح المغلق") },
      { f: "A_v = A_{v1}·A_{v2}", means: l("two stages in cascade", "مرحلتان متتاليتان") },
    ],
    observe: [l("Whether the common-base output is inverted.", "هل خرج القاعدة المشتركة مقلوب."), l("The supply current of the switch in its two states.", "تيار المصدر في حالتي المفتاح.")],
    safety: [SUPPLY, AMMETER, l("A cascade needs only a few millivolts at its input; more drives the second stage into clipping.", "المكبر المتتالي يحتاج بضعة ميليفولتات فقط عند دخله، وما زاد يدفع المرحلة الثانية إلى القطع.")],
    guided: [
      l("Why is the common-base current gain slightly below 1, and how is there still a power gain?", "لماذا كسب التيار في القاعدة المشتركة أقل من 1 بقليل، وكيف يوجد كسب قدرة رغم ذلك؟"),
      l("What power does the transistor of the switch dissipate in each state? Use your V_CE and I_C.", "ما القدرة المبددة في ترانزستور المفتاح في كل حالة؟ استخدم V_CE وI_C من قياساتك."),
      l("Is your overall gain equal to the product of the two stage gains? What could make it smaller?", "هل الكسب الكلي يساوي حاصل ضرب كسبي المرحلتين؟ وما الذي قد يجعله أصغر؟"),
      l("What did removing the bypass capacitor change, and in which stage?", "ماذا تغير عند إزالة متسعة التمرير، وفي أي مرحلة؟"),
    ],
  },
  ex7: {
    purpose: l("Characterise a JFET: a transistor whose drain current is set by a gate voltage, with practically no gate current.", "توصيف ترانزستور JFET: ترانزستور يتحدد تيار مصرفه بفولتية البوابة، وتيار بوابته صفر عملياً."),
    theory: [
      l("With V_GS = 0 the channel is widest. As V_DS grows the current rises (ohmic region) until the channel pinches off, then stays nearly constant at I_DSS.", "عند V_GS = 0 تكون القناة أوسع ما يمكن. ومع زيادة V_DS يزداد التيار (المنطقة الأومية) حتى تُخنق القناة ثم يبقى شبه ثابت عند I_DSS."),
      l("A negative gate voltage narrows the channel, and at V_GS(off) no current flows. Between them the current follows a square law.", "فولتية البوابة السالبة تضيّق القناة، وعند V_GS(off) لا يمر تيار. وبينهما يتبع التيار قانوناً تربيعياً."),
    ],
    eqs: [
      { f: "I_D = I_{DSS}·(1 − V_{GS}/V_{GS(off)})²", means: l("saturation region", "منطقة التشبع") },
      { f: "V_{DS(sat)} = V_{GS} − V_{GS(off)}", means: l("where the ohmic region ends", "نهاية المنطقة الأومية") },
      { f: "V_P = −V_{GS(off)}", means: l("pinch-off voltage", "جهد الاختناق") },
      { f: "g_m = (2I_{DSS}/|V_{GS(off)}|)·(1 − V_{GS}/V_{GS(off)})", means: l("transconductance", "المواصلة التبادلية") },
    ],
    observe: [l("Where each output curve bends from rising to level.", "أين ينحني كل منحني خرج من الارتفاع إلى الاستواء."), l("How the spacing between curves changes with equal steps of V_GS.", "كيف تتغير المسافة بين المنحنيات لخطوات متساوية من V_GS.")],
    safety: [SUPPLY, AMMETER, l("Keep the gate negative or at zero: a positive gate turns its junction on.", "أبقِ البوابة سالبة أو صفراً: البوابة الموجبة تجعل وصلتها توصل.")],
    guided: [
      l("Estimate g_m near V_GS = −1 V from two of your transfer points and compare it with the formula.", "قدّر g_m قرب V_GS = −1V من نقطتين من منحني الانتقال وقارنها بالمعادلة."),
      l("The curves are not perfectly flat after pinch-off. What does the slope mean for an amplifier?", "المنحنيات ليست مستوية تماماً بعد الاختناق. ماذا يعني هذا الميل للمكبر؟"),
    ],
  },
  rc: {
    purpose: l("See how a capacitor or an inductor reshapes a waveform, and how the same RC circuit is a filter when the input is a sine.", "رؤية كيف تعيد المتسعة أو الملف تشكيل الموجة، وكيف تكون دائرة RC نفسها مرشحاً عندما يكون الدخل جيبياً."),
    theory: [
      l("If τ = RC is long beside the period, the capacitor's voltage follows the area under the input (integrator). If τ is short, the resistor's voltage shows only the edges (differentiator). With an inductor τ = L/R.", "إذا كان τ = RC طويلاً مقارنة بالدورة تتبع فولتية المتسعة المساحة تحت الدخل (مكامل). وإذا كان قصيراً تُظهر فولتية المقاومة الحواف فقط (مفاضل). ومع الملف τ = L/R."),
      l("For a sine the capacitor's reactance falls with frequency. At f_c it equals R: the output is 0.707 of the input and 45° behind it.", "للموجة الجيبية تقل ممانعة المتسعة مع التردد. وعند f_c تساوي R: يكون الخرج 0.707 من الدخل ومتأخراً 45°."),
    ],
    eqs: [
      { f: "τ = R·C,  τ = L/R", means: l("time constants", "الثوابت الزمنية") },
      { f: "V_{pp} = 2V_p·tanh(T/4τ)", means: l("output of the integrator with a square wave", "خرج المكامل مع موجة مربعة") },
      { f: "f_c = 1/(2πRC)", means: l("cut-off frequency", "تردد القطع") },
      { f: "|V_{out}/V_{in}| = 1/√(1 + (f/f_c)²)", means: l("low-pass gain", "كسب مرشح الترددات المنخفضة") },
      { f: "φ = −arctan(f/f_c)", means: l("phase of the output", "طور الخرج") },
    ],
    observe: [l("How long the output takes to settle after each edge, in units of τ.", "كم يستغرق الخرج ليستقر بعد كل حافة بوحدات τ."), l("The frequency at which the output falls to 0.707 of the input.", "التردد الذي يهبط عنده الخرج إلى 0.707 من الدخل.")],
    safety: [GROUNDS],
    guided: [
      l("Which circuit would you call an integrator only approximately, and what would make it a better one?", "أي دائرة تعدّها مكاملاً تقريبياً فقط، وما الذي يحسّنها؟"),
      l("Read f_c from your points where the gain crosses 0.707 and compare it with 1/(2πRC). Give the reasons for the difference.", "اقرأ f_c من نقاطك حيث يعبر الكسب 0.707 وقارنه بـ 1/(2πRC)، واذكر أسباب الفرق."),
      l("In the RL circuit the output does not fall to zero between the edges. Which property of the real coil explains it?", "في دائرة RL لا يهبط الخرج إلى الصفر بين الحواف. أي خاصية للملف الحقيقي تفسر ذلك؟"),
    ],
  },
};

/* ---------- which cells belong to which circuit ---------- */
export interface Part {
  table: string;
  rows: number[];
}
const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const ROWS: Record<string, Record<string, number[]>> = {
  "ex3/hw": { t31: [0, 1] },
  "ex3/hwc": { t31: [2, 3] },
  "ex3/fw": { t31: [4] },
  "ex3/fwc": { t31: [5, 6] },
  "ex3/br": { t31: [7] },
  "ex3/brc": { t31: [8, 9] },
  "ex5/fixed": { t51: [0, 1], t52: [0] },
  "ex5/emitter": { t51: span(2, 5), t52: [1, 2] },
  "ex5/divider": { t51: [6, 7], t52: [3, 4] },
  "ex7/idss": { t71: [0] },
  "ex7/out": { t71: span(1, 7) },
};
/** the rows of the tables that are filled from one circuit */
export function partsOf(exp: ExperimentDef, circuit: string): Part[] {
  const cs = circuitsOf(exp),
    k = cs.findIndex((c) => c.id === circuit);
  return (cs[k]?.tables ?? []).map((t) => ({ table: t, rows: exp.id === "ex2" ? [k] : ROWS[`${exp.id}/${circuit}`]?.[t] ?? exp.tables.find((x) => x.id === t)!.rows.map((_, i) => i) }));
}
/** cells the sheet's procedure fills; the others may be left empty without anything missing */
export function required(table: string, r: number, c: number, circuit?: string): boolean {
  if (table === "t63") return [[0, 1, 2], [3, 4], [0, 4], [0, 4]][r].includes(c);
  // the supply starts at 3 V: the lowest V_DS need an extra resistor, or cannot be reached at all
  if (table === "t71") return c >= 5;
  if (table === "t41" && r === 5) return c !== 3 && c !== 7;
  if ((table === "t41" || table === "t42pnp") && r === 0) return c !== 3 && c !== 6 && c !== 7;
  if (table === "t42pnp" || table === "t41") return true;
  if (table === "t72" && circuit) return circuit === "idss" ? c === 0 : c > 0;
  if (table === "t31" && r === 0) return c === 1;
  return !isWord(table, c) || table === "t11" || table === "t40";
}

/* ---------- predictions ---------- */
const num = (id: string, q: L10n, table: string, r: number, c: number): Prediction => ({ id, q, cell: [table, r, c] });
const pick = (id: string, q: L10n, right: number, because: L10n, ...options: L10n[]): Prediction => ({ id, q, options, right, because });
const HIGH = l("Highest output voltage (V)", "أعلى فولتية خرج (V)"),
  LOW = l("Lowest output voltage (V)", "أدنى فولتية خرج (V)");
const KEEP = l("What does the circuit do to the wave?", "ماذا تفعل الدائرة بالموجة؟");
const SHAPE = [l("removes the top", "تزيل الأعلى"), l("removes the bottom", "تزيل الأسفل"), l("cuts both sides", "تقطع الجهتين"), l("keeps the shape and moves it", "تُبقي الشكل وتزيحه"), l("makes it nearly a DC level", "تجعله شبه مستوى مستمر")];
/** per row of the waveform table: right answer and why */
const EX2: [number, L10n][] = [
  [1, l("The diode conducts only while the input is above V_D.", "الدايود يوصل فقط عندما يكون الدخل أعلى من V_D.")],
  [0, l("Reversed, the diode passes only the negative half-cycles.", "بعكسه يمرر الدايود أنصاف الدورة السالبة فقط.")],
  [0, l("The diode shorts the output to ground once it exceeds V_D.", "الدايود يقصّر الخرج إلى الأرضي حالما يتجاوز V_D.")],
  [1, l("The diode conducts when the output tries to go below −V_D.", "الدايود يوصل عندما يحاول الخرج النزول تحت −V_D.")],
  [0, l("The bias raises the cutting level to E + V_D.", "الانحياز يرفع مستوى القطع إلى E + V_D.")],
  [1, l("The bias lowers the cutting level to −(E + V_D).", "الانحياز يخفض مستوى القطع إلى −(E + V_D).")],
  [0, l("With the cathode at −E the diode conducts early: everything above −E + V_D is cut.", "والكاثود عند −E يوصل الدايود مبكراً: يُقطع كل ما فوق −E + V_D.")],
  [1, l("With the anode at +E everything below E − V_D is cut.", "والأنود عند +E يُقطع كل ما تحت E − V_D.")],
  [2, l("In each half-cycle one Zener breaks down and the other conducts forward.", "في كل نصف دورة ينهار أحد الزينرين ويوصل الآخر أمامياً.")],
  ...Array.from({ length: 6 }, (): [number, L10n] => [3, l("The charged capacitor adds a constant voltage to the input.", "المتسعة المشحونة تضيف فولتية ثابتة إلى الدخل.")]),
  [4, l("The capacitor is charged at the positive peaks and hardly discharges between them.", "تُشحن المتسعة عند القمم الموجبة ولا تكاد تتفرغ بينها.")],
  [4, l("The 47 µF is almost a short circuit at 1 kHz.", "المتسعة 47µF شبه قصر عند 1kHz.")],
  [1, l("The diode lets only the positive pulses of the C–R stage through.", "الدايود يمرر فقط النبضات الموجبة لمرحلة C–R.")],
  [0, l("The diode lets only the negative pulses through.", "الدايود يمرر النبضات السالبة فقط.")],
];
const DC = l("DC output (V)", "الخرج المستمر (V)");
const FREQ = (full: boolean) => pick("f", l("Frequency of the output's humps", "تردد قمم الخرج"), full ? 1 : 0, full ? l("Both half-cycles are used: two humps per period.", "يُستخدم نصفا الدورة: قمتان في كل دورة.") : l("One half-cycle in two is used.", "يُستخدم نصف دورة من كل اثنتين."), l("50 Hz", "50Hz"), l("100 Hz", "100Hz"), l("25 Hz", "25Hz"));
const LOAD = pick("load", l("A larger load resistance makes the ripple…", "زيادة مقاومة الحمل تجعل التموج…"), 1, l("The capacitor is discharged more slowly.", "تتفرغ المتسعة أبطأ."), l("larger", "أكبر"), l("smaller", "أصغر"), l("no different", "بلا تغيير"));
const INV = pick("phase", l("The output against the input is…", "الخرج بالنسبة للدخل…"), 1, l("More base voltage, more collector current, lower collector voltage.", "زيادة فولتية القاعدة تزيد تيار الجامع فتخفض فولتيته."), l("in phase", "بالطور نفسه"), l("inverted (180°)", "مقلوب (180°)"), l("90° behind", "متأخر 90°"));

const PREDICT: Record<string, Prediction[]> = {
  "ex1/test": [
    num("vf", l("Reading for CR1 (silicon) with red on the anode (V)", "قراءة CR1 (سيليكون) والأحمر على الأنود (V)"), "t11", 0, 0),
    pick("rev", l("Reading with the leads swapped", "القراءة بعد تبديل الطرفين"), 2, l("The junction is reverse biased: no current, so the meter is over range.", "الوصلة منحازة عكسياً: لا تيار، فتخرج القراءة عن المدى."), l("0 V", "0V"), l("the same", "نفسها"), l("OL (over range)", "OL (خارج المدى)")),
  ],
  "ex1/fwd": [
    pick("grow", l("From V_F = 0.6 V to 0.7 V the silicon diode's current becomes…", "من V_F = 0.6V إلى 0.7V يصبح تيار دايود السيليكون…"), 2, l("The current is exponential in the voltage.", "التيار أسّي مع الفولتية."), l("about the same", "كما هو تقريباً"), l("about 1.2 times larger", "أكبر بنحو 1.2 مرة"), l("many times larger", "أكبر بعدة مرات")),
    pick("ge", l("Which diode starts to conduct at the lower voltage?", "أي دايود يبدأ التوصيل عند فولتية أقل؟"), 1, l("Germanium has the lower barrier (0.2 – 0.3 V).", "للجرمانيوم حاجز أقل (0.2 – 0.3V)."), l("silicon CR1", "السيليكون CR1"), l("germanium CR2", "الجرمانيوم CR2"), l("both together", "كلاهما معاً")),
  ],
  "ex1/rev": [pick("ir", l("At V_R = 5 V the current is about…", "عند V_R = 5V يكون التيار نحو…"), 0, l("Only leakage and the voltmeter's own current flow.", "يمر تيار التسرب وتيار مقياس الفولتية فقط."), l("below 1 µA", "أقل من 1µA"), l("1 mA", "1mA"), l("50 mA", "50mA"))],
  "ex1/zener": [num("vz", l("V_z when the supply V_r is 13 V (V)", "V_z عندما يكون المصدر V_r = 13V ‏(V)"), "t14", 7, 2), num("iz", l("I_r at V_r = 13 V (mA)", "I_r عند V_r = 13V ‏(mA)"), "t14", 7, 1)],
  "ex1/led": [
    pick("vf", l("The LED's forward voltage, compared with silicon, is…", "الفولتية الأمامية للـLED مقارنة بالسيليكون…"), 0, l("A photon of red light carries about 1.9 eV.", "فوتون الضوء الأحمر يحمل نحو 1.9eV."), l("higher", "أعلى"), l("the same", "مساوية"), l("lower", "أقل")),
    pick("dark", l("Reverse biased at 5 V the LED…", "بانحياز عكسي 5V فإن الـLED…"), 2, l("No current, no light.", "لا تيار فلا ضوء."), l("glows brightly", "يضيء بقوة"), l("glows dimly", "يضيء بخفوت"), l("stays dark", "يبقى مطفأً")),
  ],
  "ex3/hw": [num("dc", DC, "t31", 1, 0), FREQ(false)],
  "ex3/hwc": [num("dc", l("DC output with VR4 at minimum (V)", "الخرج المستمر وVR4 عند أدناه (V)"), "t31", 2, 0), LOAD],
  "ex3/fw": [num("dc", DC, "t31", 4, 0), FREQ(true)],
  "ex3/fwc": [num("dc", l("DC output with VR4 at minimum (V)", "الخرج المستمر وVR4 عند أدناه (V)"), "t31", 5, 0), LOAD],
  "ex3/br": [num("dc", DC, "t31", 7, 0), FREQ(true)],
  "ex3/brc": [num("dc", l("DC output with VR4 at minimum (V)", "الخرج المستمر وVR4 عند أدناه (V)"), "t31", 8, 0), LOAD],
  "ex4/test": [pick("ce", l("Between C and E the diode test shows…", "بين C وE يُظهر فحص الدايود…"), 1, l("One of the two junctions is always reversed.", "إحدى الوصلتين تكون معكوسة دائماً."), l("≈ 0.7 V", "≈ 0.7V"), l("OL both ways", "OL في الاتجاهين"), l("0 V", "0V"))],
  "ex4/npn": [
    pick("dbl", l("If I_B doubles in the active region, I_C…", "إذا تضاعف I_B في المنطقة الفعالة فإن I_C…"), 1, l("I_C = β·I_B with β nearly constant.", "I_C = β·I_B وβ شبه ثابتة."), l("stays the same", "يبقى كما هو"), l("about doubles", "يتضاعف تقريباً"), l("halves", "ينتصف")),
    num("sat", l("Largest I_C this circuit can give (mA)", "أكبر I_C تعطيه هذه الدائرة (mA)"), "t41", 5, 1),
  ],
  "ex4/pnp": [pick("dir", l("To turn the PNP on, its base must be…", "ليوصل ترانزستور PNP يجب أن تكون قاعدته…"), 0, l("Its emitter–base junction conducts when the base is about 0.7 V below the emitter.", "وصلة الباعث–القاعدة توصل عندما تكون القاعدة أقل من الباعث بنحو 0.7V."), l("below the emitter", "أقل من الباعث"), l("above the emitter", "أعلى من الباعث"), l("at the collector's voltage", "بفولتية الجامع"))],
  "ex4/out": [pick("flat", l("With I_B fixed, as V_CE goes from 1 V to 6 V, I_C…", "مع ثبات I_B وتغير V_CE من 1V إلى 6V فإن I_C…"), 1, l("In the active region the base current sets I_C.", "في المنطقة الفعالة يحدد تيار القاعدة I_C."), l("grows six times", "يزداد ست مرات"), l("hardly changes", "بالكاد يتغير"), l("falls to zero", "يهبط إلى الصفر"))],
  "ex5/fixed": [num("ic", l("I_C at the Q-point V_CE = ½V_CC (mA)", "I_C عند نقطة العمل V_CE = ½V_CC ‏(mA)"), "t51", 0, 0), num("av", l("Size of the voltage gain |A_v|", "مقدار كسب الفولتية |A_v|"), "t52", 0, 2), INV],
  "ex5/emitter": [num("av", l("|A_v| with VR1 at maximum (R_E = 1K)", "|A_v| وVR1 عند أعلاه (R_E = 1K)"), "t52", 2, 2), INV],
  "ex5/divider": [
    num("ic", l("I_C at the Q-point V_CE = ½V_CC (mA)", "I_C عند نقطة العمل V_CE = ½V_CC ‏(mA)"), "t51", 6, 0),
    pick("c2", l("Removing the bypass capacitor C2 makes the gain…", "إزالة متسعة التمرير C2 تجعل الكسب…"), 1, l("The emitter resistor is then in the signal path.", "تصبح مقاومة الباعث في مسار الإشارة."), l("larger", "أكبر"), l("much smaller", "أصغر بكثير"), l("no different", "بلا تغيير")),
  ],
  "ex6/cb": [
    pick("ai", l("The current gain I_C/I_E is…", "كسب التيار I_C/I_E…"), 0, l("The base takes a small part of the emitter current.", "القاعدة تأخذ جزءاً صغيراً من تيار الباعث."), l("just below 1", "أقل من 1 بقليل"), l("exactly 1", "1 تماماً"), l("about 150", "نحو 150")),
    pick("phase", l("The output against the input is…", "الخرج بالنسبة للدخل…"), 0, l("Raising the emitter lowers I_C and raises the collector.", "رفع الباعث يقلل I_C فترتفع فولتية الجامع."), l("in phase", "بالطور نفسه"), l("inverted (180°)", "مقلوب (180°)"), l("90° behind", "متأخر 90°")),
  ],
  "ex6/sw": [num("ic", l("I_C with the switch closed (mA)", "I_C والمفتاح مغلق (mA)"), "t62", 0, 2), num("vce", l("V_CE with the switch open (V)", "V_CE والمفتاح مفتوح (V)"), "t62", 1, 3)],
  "ex6/cas": [pick("mul", l("The overall gain of the two stages is…", "الكسب الكلي للمرحلتين…"), 2, l("The output of the first stage is the input of the second.", "خرج المرحلة الأولى هو دخل الثانية."), l("the sum of the two gains", "مجموع الكسبين"), l("the larger of the two", "الأكبر منهما"), l("their product", "حاصل ضربهما"))],
  "ex7/idss": [pick("sat", l("With V_GS = 0, as V_DS keeps growing past pinch-off, I_D…", "عند V_GS = 0 ومع استمرار زيادة V_DS بعد الاختناق فإن I_D…"), 1, l("The channel is pinched off: the current is limited.", "القناة مخنوقة فالتيار محدود."), l("keeps growing in proportion", "يستمر بالزيادة طردياً"), l("levels off", "يستوي"), l("falls to zero", "يهبط إلى الصفر"))],
  "ex7/out": [pick("neg", l("A more negative V_GS makes I_D…", "جعل V_GS أكثر سالبية يجعل I_D…"), 1, l("The depletion region narrows the channel.", "منطقة الاستنزاف تضيّق القناة."), l("larger", "أكبر"), l("smaller", "أصغر"), l("no different", "بلا تغيير"))],
  "ex7/off": [pick("ig", l("The gate current during the measurement is…", "تيار البوابة أثناء القياس…"), 0, l("The gate junction is reverse biased.", "وصلة البوابة منحازة عكسياً."), l("practically zero", "صفر عملياً"), l("equal to I_D", "مساوٍ لـ I_D"), l("about 1 mA", "نحو 1mA"))],
  "ex7/transfer": [pick("half", l("At V_GS = ½V_GS(off) the current is about…", "عند V_GS = ½V_GS(off) يكون التيار نحو…"), 2, l("(1 − ½)² = ¼.", "(1 − ½)² = ¼."), l("I_DSS", "I_DSS"), l("½ I_DSS", "½ I_DSS"), l("¼ I_DSS", "¼ I_DSS"))],
  "rc/int": [pick("shape", l("Shape of the output with a square-wave input", "شكل الخرج مع دخل موجة مربعة"), 1, l("The capacitor charges almost at a constant rate.", "تُشحن المتسعة بمعدل شبه ثابت."), l("spikes at the edges", "نبضات عند الحواف"), l("nearly a triangle", "شبه مثلث"), l("the same square wave", "الموجة المربعة نفسها"))],
  "rc/diff": [pick("shape", l("Shape of the output with a square-wave input", "شكل الخرج مع دخل موجة مربعة"), 0, l("Current flows only just after each edge.", "يمر التيار بعد كل حافة مباشرة فقط."), l("spikes at the edges", "نبضات عند الحواف"), l("nearly a triangle", "شبه مثلث"), l("the same square wave", "الموجة المربعة نفسها"))],
  "rc/rl": [pick("shape", l("The voltage across the coil just after an edge is…", "فولتية الملف بعد الحافة مباشرة…"), 0, l("The coil opposes a sudden change of current.", "الملف يعارض تغير التيار المفاجئ."), l("at its largest", "في أقصاها"), l("zero", "صفر"), l("half of its final value", "نصف قيمتها النهائية"))],
  "rc/lp": [
    pick("fc", l("At f = f_c the output is…", "عند f = f_c يكون الخرج…"), 1, l("The reactance equals R: 1/√2.", "الممانعة تساوي R: ‏1/√2."), l("½ of the input", "½ الدخل"), l("0.707 of the input", "0.707 من الدخل"), l("equal to the input", "مساوياً للدخل")),
    num("ph", l("Phase of the output at 5 kHz (degrees)", "طور الخرج عند 5kHz (درجة)"), "trc", 5, 3),
  ],
};
export function predictionsOf(exp: ExperimentDef, circuit: string): Prediction[] {
  if (exp.id === "ex2") {
    const r = circuitsOf(exp).findIndex((c) => c.id === circuit);
    const [right, because] = EX2[r];
    return [pick("shape", KEEP, right, because, ...SHAPE), num("max", HIGH, "t2", r, 1), num("min", LOW, "t2", r, 2)];
  }
  return PREDICT[`${exp.id}/${circuit}`] ?? [];
}
/** key of a prediction inside the experiment's work */
export const pid = (circuit: string, id: string) => `${circuit}.${id}`;
