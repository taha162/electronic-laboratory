/**
 * Why a multimeter shows what it shows. Every remark is a fact of the circuit as it is wired and
 * solved (leads, nets, currents), never a comparison with an expected answer.
 */
import { runSimulation } from "@/sim/solver";
import type { DmmMode } from "@/store/bench";
import type { Analysis, PartInfo } from "./analysis";
import { AC_BAND, DMM_FUSE, DMM_SHUNT, formatDmm } from "./dmm";
import type { BuiltCircuit } from "./netlist";
import type { DmmReading } from "./simController";
import type { DmmId } from "./types";
import { reading } from "./units";

export interface Remark {
  id: string;
  /** bad: the reading does not mean what it seems to; warn: mind this; info: how to read it */
  tone: "bad" | "warn" | "info";
  en: string;
  ar: string;
}

/** Latin names and numbers keep their order inside Arabic text */
const L = (s: string) => `\u2066${s}\u2069`;
const SOURCES = ["DC", "AC", "FG"];
const JUNCTIONS = ["D", "Z", "LED", "NPN", "PNP", "NJF", "NMOS"];

/** are two nodes of the solved circuit still joined when some elements are taken away?
 *  `noGround`: two circuits that share only the ground are not one circuit */
function joined(b: BuiltCircuit, x: number, y: number, without: (id: string) => boolean, noGround = false): boolean {
  const g = Array.from({ length: b.circuit.nodeCount }, (_, i) => i);
  const find = (i: number): number => (g[i] === i ? i : (g[i] = find(g[i])));
  for (const e of b.circuit.elements) {
    if (without(e.id)) continue;
    const n = e.t === "Q" ? [e.c, e.b, e.e] : e.t === "F" ? [e.d, e.s] : e.t === "D" ? [e.a, e.k] : e.t === "OA" ? [] : [e.a, e.b];
    const m = noGround ? n.filter(Boolean) : n;
    for (let i = 1; i < m.length; i++) g[find(m[i])] = find(m[0]);
  }
  return find(x) === find(y);
}

/** the parts whose only complete circuit runs through this meter */
function inSeries(an: Analysis, own: (id: string) => boolean): string[] {
  // other voltmeters and the oscilloscope do not count as a path
  const idle = (id: string) => own(id) || /^(osc|dvm|m\d)\.|^dmm2?\.r$/.test(id);
  const names = new Set<string>();
  for (const e of an.built.circuit.elements) {
    if (!(e.t === "R" || e.t === "D") || !/^([mu]\.|vr\d)/.test(e.id)) continue;
    const [x, y] = e.t === "D" ? [e.a, e.k] : [e.a, e.b];
    if (joined(an.built, x, y, (id) => idle(id) || id === e.id)) continue; // it has a circuit of its own
    if (!joined(an.built, x, y, (id) => id === e.id || (idle(id) && !own(id)))) continue; // a dead end either way
    const part = [...an.parts.values()].find((p) => e.id === p.id || e.id.startsWith(`${p.id}.`));
    names.add(part?.label ?? e.id);
  }
  return [...names];
}

export function adviseDmm(an: Analysis, which: DmmId, r: DmmReading): Remark[] {
  const out: Remark[] = [];
  const say = (id: string, tone: Remark["tone"], en: string, ar: string) => out.push({ id, tone, en, ar });
  const s = an.built.snap;
  const mode: DmmMode = r.mode;
  if (mode === "off") return out;
  const volts = mode === "dcv" || mode === "acv",
    amps = mode === "dca" || mode === "aca",
    ohms = mode === "ohm" || mode === "diode";

  if (amps && s.fuses?.includes(which))
    say("fuse", "bad", `The 400 mA fuse has blown, so no current can pass through the meter. Volts and ohms still work. Remove the cause first, then replace the fuse.`, `فيوز ${L("400 mA")} محترق، فلا يمر أي تيار في الجهاز. قياس الجهد والمقاومة ما زال يعمل. أزل السبب أولًا ثم استبدل الفيوز.`);

  const [red, com] = [s.leads[`${which}.v`], s.leads[`${which}.com`]];
  if (!red || !com) {
    if (!red && !com) say("noLeads", "bad", "Neither lead is connected.", "لا الطرف الأحمر ولا الأسود موصول.");
    else if (!red) say("noRed", "bad", "The red lead is not connected: a meter needs two points.", "الطرف الأحمر غير موصول: الجهاز يحتاج نقطتين.");
    else say("noCom", "bad", "The black COM lead is not connected: a voltage is always between two points, and a current needs a way out.", "الطرف الأسود COM غير موصول: الجهد دائمًا بين نقطتين، والتيار يحتاج طريق خروج.");
    return out;
  }
  const a = an.netOf(red)!,
    b = an.netOf(com)!;
  if (a.id === b.id) {
    if (volts) say("samePoint", "warn", "Both leads are on the same electrical point, so there is no voltage between them.", "الطرفان على نقطة كهربائية واحدة، فلا يوجد جهد بينهما.");
    else if (amps) say("samePointA", "bad", "Both leads are on the same electrical point: the current passes through the cord beside the meter, not through it. Open the circuit and put the meter in the gap.", "الطرفان على نقطة كهربائية واحدة: التيار يمر في السلك بجانب الجهاز لا فيه. افتح الدائرة وضع الجهاز في الفتحة.");
    else say("samePointR", "info", "Both leads are on the same electrical point: this is a short circuit.", "الطرفان على نقطة كهربائية واحدة: هذا قصر.");
    return out;
  }

  /** things connected straight across the two leads */
  const across = (kinds: (p: PartInfo) => boolean) => [...an.parts.values()].filter((p) => p.id !== which && kinds(p) && p.pins.length === 2 && ((p.pins[0].net === a.id && p.pins[1].net === b.id) || (p.pins[0].net === b.id && p.pins[1].net === a.id)));
  const [na, nb] = [an.built.nodeIndex(`${which}.v`), an.built.nodeIndex(`${which}.com`)];
  const own = (id: string) => id.startsWith(`${which}.`);
  const varies = an.period > 0;
  const small = mode === "dcv" || mode === "acv" ? 2e-3 : 2e-2; // V, mA

  if (ohms) {
    const inGroup = an.built.circuit.elements.some((e) => e.t === "V" && e.id.startsWith("src.") && [na, nb].some((n) => n > 0 && [e.a, e.b].some((x) => x > 0 && joined(an.built, n, x, own, true))));
    if (inGroup)
      say("powered", "bad", "There is a working supply in this circuit. The meter finds a resistance by sending its own small current, so this number means nothing. Switch the power off, or disconnect the part first.", "في هذه الدائرة مصدر يعمل. الجهاز يحسب المقاومة بإرسال تيار صغير من عنده، لذلك هذا الرقم بلا معنى. أطفئ الجهاز أو افصل القطعة أولًا.");
    else {
      const direct = across((p) => p.onBoard);
      if (r.text === "OL")
        say("olR", "info", mode === "diode" ? "OL: the test current cannot pass. Either the diode is reversed (red belongs on the anode), or the path is open." : "OL: more than 40 MΩ. There is no path for the test current, or a diode blocks it in this direction.", mode === "diode" ? "‏OL: تيار الفحص لا يمر. إما الدايود معكوس (الأحمر على الأنود)، أو المسار مفتوح." : `‏OL: أكثر من ${L("40 MΩ")}. لا مسار لتيار الفحص، أو أن دايود يمنعه في هذا الاتجاه.`);
      else if (direct.length && na >= 0 && nb >= 0 && joined(an.built, na, nb, (id) => own(id) || direct.some((p) => id === p.id || id.startsWith(`${p.id}.`))))
        say("parallel", "warn", `The meter reads everything between its leads: ${direct.map((p) => p.label).join(", ")} together with another path in parallel. For the part alone, lift one end of it.`, `الجهاز يقيس كل ما بين طرفيه: ${L(direct.map((p) => p.label).join(", "))} مع مسار آخر على التوازي. لقياس القطعة وحدها افصل أحد طرفيها.`);
      else if (direct.length > 1) say("parallel2", "warn", `${direct.map((p) => p.label).join(" and ")} are in parallel: the reading is of both together.`, `${L(direct.map((p) => p.label).join(" · "))} على التوازي: القراءة لهما معًا.`);
      if (mode === "ohm" && r.text !== "OL" && direct.some((p) => JUNCTIONS.includes(p.kind)))
        say("junction", "warn", "A diode has no fixed resistance: this number depends on the meter's test current. Use the diode function.", "الدايود ليست له مقاومة ثابتة: هذا الرقم يعتمد على تيار فحص الجهاز. استعمل وظيفة الدايود.");
      if (mode === "diode" && r.value !== null && r.text !== "OL")
        say("vf", "info", "The number is the voltage across the part at the meter's small test current: about 0.5 to 0.7 V for silicon, 0.2 to 0.4 V for germanium. Near zero means a short circuit.", `الرقم هو الجهد على القطعة عند تيار الفحص الصغير: نحو ${L("0.5–0.7 V")} للسيليكون و ${L("0.2–0.4 V")} للجرمانيوم. القريب من الصفر يعني قصرًا.`);
    }
    return out;
  }

  if (r.open) {
    if (volts) say("openV", "bad", "No circuit joins the two points, so there is no voltage to measure. This 0 is an open lead, not a measured 0 V.", "لا دائرة تربط النقطتين، فلا يوجد جهد يُقاس. هذا الصفر سببه طرف مفتوح وليس جهدًا مقيسًا قيمته صفر.");
    else if (!s.fuses?.includes(which)) say("openA", "bad", "The circuit is not closed through the meter, so no current flows. It must be part of the loop: current in at the red lead, out at COM.", "الدائرة غير مغلقة عبر الجهاز، فلا يمر تيار. يجب أن يكون جزءًا من الحلقة: يدخل التيار من الأحمر ويخرج من COM.");
    return out;
  }

  if (amps && !s.fuses?.includes(which)) {
    const src = across((p) => SOURCES.includes(p.kind));
    const part = across((p) => p.onBoard && p.kind !== "C" && p.kind !== "CP");
    if (src.length)
      say("shortsSource", "bad", `The ammeter is straight across ${src[0].label}. It is only ${DMM_SHUNT} Ω, so this is nearly a short circuit, and the current is the supply's, not your circuit's. An ammeter goes in series: open the circuit and put it in the gap.`, `الأميتر موصول مباشرة على ${L(src[0].label)}. مقاومته ${L(`${DMM_SHUNT} Ω`)} فقط، فهذا شبه قصر، والتيار هو تيار المصدر لا تيار دائرتك. الأميتر يوصل على التوالي: افتح الدائرة وضعه في الفتحة.`);
    else if (part.length)
      say("acrossPart", "bad", `The ammeter is in parallel with ${part[0].label}. Its ${DMM_SHUNT} Ω carries the current past the part, so this is not the current of ${part[0].label}. Put the meter in series with it.`, `الأميتر على التوازي مع ${L(part[0].label)}. مقاومته ${L(`${DMM_SHUNT} Ω`)} تأخذ التيار بدل القطعة، فهذه القراءة ليست تيار ${L(part[0].label)}. ضعه على التوالي معها.`);
    if (r.text === "OL") say("olA", "bad", `OL: more than the 400 mA range can show. The fuse is rated for ${DMM_FUSE * 1000} mA and will blow.`, `‏OL: أكثر مما يعرضه مدى ${L("400 mA")}. الفيوز مقرر لـ ${L(`${DMM_FUSE * 1000} mA`)} وسيحترق.`);
    else if (Math.abs(r.value ?? 0) < 1e-4) say("noCurrent", "info", "Practically no current flows here.", "لا يمر هنا تيار يُذكر.");
    const v = (Math.abs(r.exact ?? 0) / 1000) * DMM_SHUNT;
    if (!src.length && !part.length && v >= 0.02) say("burden", "info", `The meter itself takes ${reading(v, "V")} (its burden: current × ${DMM_SHUNT} Ω), so the rest of the circuit gets that much less.`, `الجهاز نفسه يأخذ ${L(reading(v, "V"))} (التيار × ${L(`${DMM_SHUNT} Ω`)})، فيقل ما يصل إلى بقية الدائرة بهذا المقدار.`);
  }
  if (volts) {
    // (a coupling capacitor charged through a diode looks the same but is no mistake)
    const plain = !varies || !an.built.circuit.elements.some((e) => e.t === "C" && !e.id.startsWith("osc."));
    const chain = plain && na >= 0 && nb >= 0 && Math.abs(r.exact ?? 0) > small ? inSeries(an, own) : [];
    if (chain.length) {
      const names = chain.join(", ");
      say("series", "warn", `The meter is in series with ${names}: this loop is closed only through the meter, and its 10 MΩ lets almost no current pass. So ${names} drops nothing and the meter shows nearly the whole source voltage. To measure the voltage of a part, close the circuit without the meter and put it across the part.`, `الجهاز على التوالي مع ${L(names)}: هذه الحلقة لا تُغلق إلا عبر الجهاز، ومقاومته ${L("10 MΩ")} لا تمرر تيارًا يُذكر. لذلك لا يهبط جهد على ${L(names)} ويعرض الجهاز تقريبًا جهد المصدر كله. لقياس جهد قطعة أغلق الدائرة بدون الجهاز ثم ضعه على التوازي معها.`);
    }
    if (r.text === "OL") say("olV", "bad", "OL: more than the 600 V maximum.", `‏OL: أكثر من الحد الأقصى ${L("600 V")}.`);
  }

  const st = volts ? an.between(a, b) : an.current([[`${which}.am`, 1]]);
  if (st) {
    const k = volts ? 1 : 1000,
      unit = volts ? "V" : "A";
    const ac = Math.sqrt(Math.max(st.rms * st.rms - st.mean * st.mean, 0));
    const dcMode = mode === "dcv" || mode === "dca";
    if (dcMode && (r.value ?? 0) < -small)
      say("reversed", "warn", volts ? "The minus sign: the red lead is at the lower voltage. Swap the leads for a positive reading; the size is right." : "The minus sign: the current enters at COM and leaves at the red lead. Swap the leads for a positive reading; the size is right.", volts ? "إشارة السالب: الطرف الأحمر على الجهد الأقل. بدّل الطرفين لتصبح موجبة؛ المقدار صحيح." : "إشارة السالب: التيار يدخل من COM ويخرج من الأحمر. بدّل الطرفين لتصبح موجبة؛ المقدار صحيح.");
    if (dcMode && varies && ac * k > small && ac > 0.02 * Math.abs(st.mean))
      say("hasAc", "info", `This function shows the average only. There is also an alternating part of ${reading(ac, unit)} RMS: see it with the ~ function or the oscilloscope.`, `هذه الوظيفة تعرض المتوسط فقط. يوجد أيضًا جزء متناوب قيمته ${L(`${reading(ac, unit)} RMS`)}: تراه بوظيفة ~ أو بالراسم.`);
    if (!dcMode && Math.abs(st.mean) * k > small && Math.abs(st.mean) > 0.02 * ac)
      say("hasDc", "info", `This function shows the alternating part only. The steady part, ${reading(st.mean, unit)}, is left out: use the ⎓ function for it.`, `هذه الوظيفة تعرض الجزء المتناوب فقط. الجزء المستمر ${L(reading(st.mean, unit))} غير محسوب: استعمل له وظيفة ⎓.`);
    if (!dcMode && !varies) say("noAc", "info", "Nothing alternates in this circuit: the ~ function reads zero.", "لا شيء متناوب في هذه الدائرة: وظيفة ~ تقرأ صفرًا.");
    if (!dcMode && r.trueAc !== undefined && r.exact != null && r.trueAc * k > small && Math.abs(r.exact - r.trueAc * k) > 0.01 * r.trueAc * k)
      say("notSine", "warn", `This meter takes the average of the rectified wave and scales it for a sine. This wave is not a sine: its true RMS value is ${reading(r.trueAc, unit)}.`, `هذا الجهاز يأخذ متوسط الموجة المقوّمة ويعايره للموجة الجيبية. هذه الموجة ليست جيبية: قيمة RMS الحقيقية لها ${L(reading(r.trueAc, unit))}.`);
    if (!dcMode && an.built.mode === "real" && r.freq && (r.freq > AC_BAND[1] * 1.05 || r.freq < AC_BAND[0] * 0.95))
      say("acBand", "warn", `The maker states the AC accuracy for ${AC_BAND[0]} to ${AC_BAND[1]} Hz only. At this frequency the error of a real meter is unknown and can be larger than shown.`, `المصنّع يحدد دقة التيار المتناوب بين ${L(`${AC_BAND[0]}–${AC_BAND[1]} Hz`)} فقط. عند هذا التردد خطأ الجهاز الحقيقي غير معروف وقد يكون أكبر.`);
  }
  return out;
}

/**
 * What the circuit would give without the meter's own resistance: the value of an ideal meter, in
 * the function's base unit (V or mA). DC circuits only (one small operating point); null otherwise.
 */
export function idealReading(b: BuiltCircuit, which: DmmId, mode: DmmMode): number | null {
  if (b.activeFreqs.length || (mode !== "dcv" && mode !== "dca") || b.open.has(which)) return null;
  const id = mode === "dcv" ? `${which}.r` : `${which}.am`;
  if (!b.circuit.elements.some((e) => e.id === id)) return null;
  const elements = b.circuit.elements.map((e) => (e.id !== id ? e : e.t === "R" ? { ...e, r: 1e12 } : e.t === "AM" ? { ...e, r: 1e-3 } : e));
  const res = runSimulation({ seq: 0, circuit: { ...b.circuit, elements }, probes: b.probes.filter((p) => p.id === which), tStop: 0, tCapture: 0, dtMax: 1, maxPoints: 2 });
  const v = res.op[which];
  return res.ok && Number.isFinite(v) ? v * (mode === "dca" ? 1000 : 1) : null;
}

/** the comparison in words, when the meter changes the circuit by more than one count and 0.5 % */
export function compareIdeal(mode: DmmMode, exact: number, ideal: number): Remark | null {
  const d = exact - ideal;
  if (Math.abs(d) < 0.005 * Math.abs(ideal) || Math.abs(d) < 1e-3) return null;
  const f = formatDmm(mode, ideal),
    now = formatDmm(mode, exact);
  const pct = ideal ? `${Math.abs((100 * d) / ideal).toFixed(1)} %` : "";
  const i = `${f.text} ${f.unit}`,
    n = `${now.text} ${now.unit}`;
  return mode === "dcv"
    ? { id: "ideal", tone: "info", en: `Without the meter this voltage is ${i}. The meter's 10 MΩ takes a little current and pulls it to ${n} (${pct}).`, ar: `بدون الجهاز يكون هذا الجهد ${L(i)}. مقاومة الجهاز ${L("10 MΩ")} تسحب تيارًا صغيرًا فتجعله ${L(n)} (فرق ${L(pct)}).` }
    : { id: "ideal", tone: "info", en: `With an ideal ammeter this current would be ${i}. The meter's ${DMM_SHUNT} Ω makes it ${n} (${pct}).`, ar: `بأميتر مثالي يكون هذا التيار ${L(i)}. مقاومة الجهاز ${L(`${DMM_SHUNT} Ω`)} تجعله ${L(n)} (فرق ${L(pct)}).` };
}
