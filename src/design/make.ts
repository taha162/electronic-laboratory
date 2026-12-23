/**
 * From a specification to a circuit: known topologies, engineering formulas, and the parts of the
 * drawer. Nothing here simulates; what is proposed is checked in check.ts by the bench's own engine.
 */
import type { L10n } from "@/lab/experiments";
import type { LeadId, PartKind } from "@/lab/types";
import { C_FILM, C_POLAR, R_BASIC, R_E12 } from "@/lab/stock";
import { fgDialFor } from "@/lab/trainer";
import { heatOf } from "@/lab/thermal";
import { si } from "@/lab/units";
import { AC_FREQ, AC_VRMS, SOURCE_RS } from "@/lab/netlist";
import { VT } from "@/sim/devices";
import { BJTS, DIODES } from "@/sim/models";
import type { Feed, Net, Piece } from "./layout";
import { one, pickC, pickR, pickText, type Pick } from "./pick";
import type { DesignKind } from "./record";
import { L, type Spec } from "./spec";

export interface Role {
  id: string;
  kind: PartKind;
  name: L10n;
  /** the calculated value, before a part of the drawer was taken */
  want?: string;
  got: string;
  why: L10n;
}
export interface Law {
  id: string;
  name: L10n;
  eq: string;
  used: string;
  gives: string;
}
export interface Plan {
  ok: true;
  kind: DesignKind;
  pieces: Piece[];
  nets: Net[];
  feeds: Feed[];
  leads: Partial<Record<LeadId, string>>;
  knobs: Record<string, number>;
  scope?: { tdiv: number; v1: number; v2: number; ac2?: boolean };
  roles: Role[];
  why: L10n[];
  laws: Law[];
  assume: L10n[];
  unsure: L10n[];
  better: L10n[];
}
/** the wishes contradict each other or go beyond the parts: said, with a way out */
export interface NoPlan {
  ok: false;
  why: L10n[];
  fix: L10n[];
}

const ohm = (r: number) => si(r, "Ω"),
  farad = (c: number) => si(c, "F"),
  amp = (i: number) => si(i, "A"),
  volt = (v: number) => `${+v.toFixed(v < 1 ? 3 : 2)} V`;
const no = (why: L10n | L10n[], fix: L10n | L10n[]): NoPlan => ({ ok: false, why: [why].flat(), fix: [fix].flat() });
const T = (en: string, ar: string): L10n => ({ en, ar });

/** forward voltage of a diode model at a current, and the voltage of a Zener in breakdown */
export const vf = (model: string, i: number) => DIODES[model].n * VT * Math.log(i / DIODES[model].is + 1);
export const vz = (model: string, i: number) => DIODES[model].bv! + DIODES[model].n * VT * Math.log(i / DIODES[model].ibv!);
const PMAX = heatOf({ id: "", kind: "R", pins: [] })!.rating;
/** parts are chosen for at most this share of their rating */
const COOL = 0.7;

/** the socket of the trainer that gives this voltage */
export function supplyFor(v: number): { jack: string; knobs: Record<string, number> } {
  if (Math.abs(v - 5) < 0.005) return { jack: "ps.p5", knobs: {} };
  if (Math.abs(v - 12) < 0.005) return { jack: "ps.p12", knobs: {} };
  return { jack: "adj.vp", knobs: { "adj.v": Math.min(Math.max((v - 3) / 15, 0), 1) } };
}
const generator = (vpp: number, f: number) => ({ "fg.func": 0, "fg.amp": Math.sqrt(vpp / 20), "fg.range": fgDialFor(f).range, "fg.freq": fgDialFor(f).dial });
const TDIV = [1e-6, 2e-6, 5e-6, 10e-6, 20e-6, 50e-6, 100e-6, 200e-6, 500e-6, 1e-3, 2e-3, 5e-3, 10e-3, 20e-3];
/** a time base that shows two or three periods */
export const tdivFor = (f: number) => TDIV.find((t) => t * 10 * f >= 2) ?? 20e-3;
const VDIV = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
const vdivFor = (vpp: number) => VDIV.find((d) => d * 6 >= vpp) ?? 10;

/** a role made of one part or of a group between the same two nets */
class Board {
  pieces: Piece[] = [];
  extra = new Map<string, string[]>();
  roles: Role[] = [];
  add(id: string, kind: PartKind, nets: string[], name: L10n, why: L10n, o: { pick?: Pick; model?: string; want?: number }) {
    const unit = kind === "R" ? ohm : farad;
    const p = o.pick ?? one(0);
    const n = p.parts.length;
    const names = p.parts.map((_, i) => (n === 1 ? id : id + "abcdef"[i]));
    p.parts.forEach((v, i) => {
      const own = p.how === "series" ? [i === 0 ? nets[0] : `${id}.${i}`, i === n - 1 ? nets[1] : `${id}.${i + 1}`] : nets;
      this.pieces.push({ id: names[i], kind, nets: own, ...(o.model ? { model: o.model } : { value: v }) });
    });
    // the points between the parts of a chain stand next to the net it starts from
    if (p.how === "series") this.extra.set(nets[0] === "vcc" || nets[0] === "gnd" ? nets[1] : nets[0], [...(this.extra.get(nets[0]) ?? []), ...p.parts.slice(1).map((_, i) => `${id}.${i + 1}`)]);
    this.roles.push({ id, kind, name, got: o.model ?? pickText(p, unit), ...(o.want ? { want: unit(o.want) } : {}), why });
  }
  nets(order: Net[]): Net[] {
    return order.flatMap((n) => [n, ...(this.extra.get(n.name) ?? []).map((name) => ({ name }))]);
  }
}
const stockOf = (s: Spec) => (s.v.parts === "basic" ? R_BASIC : R_E12);
const num = (s: Spec, id: string) => s.v[id] as number;

/** the load as real resistors; the drawer may not have exactly the wanted value */
function loadPick(s: Spec, r: number, v: number): Pick | null {
  const w = { power: (x: number) => (v * v) / x, many: 4, good: s.v.aim === "close" ? 0.005 : 0.03 };
  const p = pickR(r, stockOf(s), true, { ...w, each: PMAX * COOL }) ?? pickR(r, stockOf(s), true, { ...w, each: PMAX });
  return p && Math.abs(p.value / r - 1) < 0.08 ? p : null;
}
const loadRole = (b: Board, r: number, p: Pick, nets = ["out", "gnd"]) => b.add("RL", "R", nets, T("the load", "الحمل"), T("stands for whatever the output feeds", "تمثل ما يغذيه الخرج"), { pick: p, want: r });
const loadHeat = (v: number, i: number, s: Spec) => Math.abs(pickR(v / i, stockOf(s), true)!.value / (v / i) - 1) >= 0.08 ? no(T(`No resistor of this series, alone or in a pair, can stand for a load of ${ohm(v / i)}.`, `لا توجد في هذه المجموعة مقاومة، منفردة أو مع أخرى، تمثل حملًا مقداره ${L(ohm(v / i))}.`), T("Choose the E12 series or another load.", `اختر سلسلة ${L("E12")} أو حملًا آخر.`)) : no(T(`The load takes ${si(v * i, "W")}. The drawer has only ¼ W resistors, and even four of them side by side would be too hot.`, `الحمل يستهلك ${L(si(v * i, "W"))}، وفي الدرج مقاومات ${L("¼ W")} فقط، وحتى أربع منها على التوازي ستسخن أكثر من المسموح.`), T("Ask for a smaller load current.", "اطلب تيار حمل أقل."));
/** said when the part standing for the load is not exactly what was asked */
const loadNote = (r: number, p: Pick): L10n[] => (Math.abs(p.value / r - 1) < 0.002 ? [] : [T(`The load of ${ohm(r)} is stood in for by ${pickText(p, ohm)} = ${ohm(p.value)}.`, `الحمل ${L(ohm(r))} تمثله على اللوحة ${L(`${pickText(p, ohm)} = ${ohm(p.value)}`)}.`)]);

const METER = T("Wiring resistance and contact resistance of the breadboard are taken as zero.", "مقاومة الأسلاك ونقاط التلامس في لوحة التجارب تُعد صفرًا.");
const TOLER = T("The parts have exactly their printed value. Real resistors are usually within ±5 %, electrolytic capacitors within ±20 %.", `القطع بقيمتها المطبوعة تمامًا. المقاومات الحقيقية عادةً ضمن ${L("±5 %")}، والمتسعات الكيميائية ضمن ${L("±20 %")}.`);
const CAPV = T("The voltage rating of the capacitors: the drawer does not state one. Read it on the real part.", "الجهد الأقصى للمتسعات: غير مذكور في الدرج. اقرأه على القطعة الحقيقية.");
const HEAT = T("Heating of neighbouring parts, and a room warmer than 27 °C.", `تسخين القطع المتجاورة لبعضها، وغرفة أدفأ من ${L("27 °C")}.`);

/* ------------------------------------------------------------------ */
function divider(s: Spec, trim: number): Plan | NoPlan {
  const [vs, vo, rl, tol, imax, dv] = ["vs", "vo", "rl", "tol", "imax", "vary"].map((k) => num(s, k));
  if (vo >= vs) return no(T(`The output (${volt(vo)}) must be lower than the supply (${volt(vs)}): resistors can only take voltage away.`, `الخرج (${L(volt(vo))}) يجب أن يكون أقل من التغذية (${L(volt(vs))}): المقاومات تُنقص الجهد فقط.`), T("Raise the supply or lower the output.", "ارفع التغذية أو اخفض الخرج."));
  if (dv >= tol) return no(T(`A divider passes every change of the supply on: ±${+(dv * 100).toFixed(1)} % at the supply is ±${+(dv * 100).toFixed(1)} % at the output, and only ±${+(tol * 100).toFixed(1)} % is allowed.`, `المقسم ينقل كل تغير في المصدر إلى الخرج: ${L(`±${+(dv * 100).toFixed(1)} %`)} في المصدر تعني القدر نفسه في الخرج، والمسموح ${L(`±${+(tol * 100).toFixed(1)} %`)} فقط.`), T("Use the Zener regulator, or allow a larger error.", "استعمل منظم الزينر، أو اسمح بخطأ أكبر."));
  const il = rl ? vo / rl : 0;
  if (il * 1.05 > imax) return no(T(`The load alone takes ${amp(il)}; only ${amp(imax)} may be drawn from the supply.`, `الحمل وحده يأخذ ${L(amp(il))}، والمسموح سحبه من المصدر ${L(amp(imax))} فقط.`), T("Allow more current or use a larger load resistance.", "اسمح بتيار أكبر أو استعمل مقاومة حمل أكبر."));
  const stock = stockOf(s),
    room = tol - dv;
  const lp = rl ? loadPick(s, rl, vo) : null;
  if (rl && !lp) return loadHeat(vo, il, s);
  // the current through the lower resistor: ten times the load's keeps the output stiff, if it may be drawn
  const best = { cost: Infinity, a: null as Pick | null, b: null as Pick | null };
  const up = 1 + dv;
  const aim = Math.min(Math.max(10 * il, 0.5e-3), (imax / up) * 0.9);
  for (const two of s.v.aim === "close" ? [true] : [false, true]) {
    for (const k of [1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.1, 0.05, 0.02]) {
      const i = aim * k;
      if (i <= il * 1.02) break;
      const lower = pickR(vo / (i - il), stock, false, { power: (r) => (vo * up) ** 2 / r, each: PMAX * COOL });
      if (!lower) continue;
      const load = lp ? (lower.value * lp.value) / (lower.value + lp.value) : lower.value;
      const upper = pickR((load * (vs - vo * trim)) / (vo * trim), stock, two, { power: (r) => ((vs - vo) * up) ** 2 / r, each: PMAX * COOL, good: two ? room * (s.v.aim === "close" ? 0 : 0.5) : 0 });
      if (!upper) continue;
      const out = (vs * load) / (load + upper.value);
      if ((vs * up) / (load + upper.value) > imax) continue;
      const off = Math.abs(out / (vo * trim) - 1);
      if (off > room * 0.9) continue;
      const cost = (s.v.aim === "close" ? off * 100 : off * 10) + (upper.parts.length - 1) * (s.v.aim === "close" ? 0.02 : 1) + (1 - k) * 0.3;
      if (cost < best.cost) Object.assign(best, { cost, a: upper, b: lower });
    }
    if (best.a) break;
  }
  if (!best.a || !best.b) return no(T(`No pair of resistors from this series comes within ±${+(room * 100).toFixed(1)} % at no more than ${amp(imax)}, not even with two joined to one.`, `لا يوجد في هذه المجموعة زوج مقاومات يحقق ${L(`±${+(room * 100).toFixed(1)} %`)} بتيار لا يزيد على ${L(amp(imax))}، ولا حتى بجمع مقاومتين معًا.`), T("Allow a larger error or more current, or choose the E12 series.", `اسمح بخطأ أو تيار أكبر، أو اختر سلسلة ${L("E12")}.`));
  const { a, b: lo } = best;
  const b = new Board();
  const r2 = lp ? (lo.value * lp.value) / (lo.value + lp.value) : lo.value;
  b.add("R1", "R", ["vcc", "out"], T("upper resistor", "المقاومة العليا"), T(`takes the remaining ${volt(vs - vo)}`, `يهبط عليها الباقي ${L(volt(vs - vo))}`), { pick: a, want: (r2 * (vs - vo * trim)) / (vo * trim) });
  b.add("R2", "R", ["out", "gnd"], T("lower resistor", "المقاومة السفلى"), lp ? T(`carries ${amp(vo / lo.value)}, ${+(vo / lo.value / il).toFixed(1)} times the load current, so the load pulls the output down only a little`, `تيارها ${L(amp(vo / lo.value))}، أي ${L(`${+(vo / lo.value / il).toFixed(1)}`)} أضعاف تيار الحمل، فلا يخفض الحمل الخرج إلا قليلًا`) : T("sets the current through the divider", "تحدد تيار المقسم"), { pick: lo });
  if (lp) loadRole(b, rl, lp);
  const sup = supplyFor(vs);
  const free = (vs * lo.value) / (lo.value + a.value);
  return {
    ok: true, kind: s.kind, pieces: b.pieces, roles: b.roles, nets: b.nets([{ name: "out" }]), knobs: sup.knobs,
    feeds: [{ net: "vcc", jack: sup.jack, color: "red" }, { net: "gnd", jack: "ps.gnd", color: "black" }],
    leads: { "dmm.v": "out", "dmm.com": "gnd" },
    why: [T("Two resistors in series share the supply voltage in the ratio of their values. It is the simplest way to a lower voltage when the load takes little and always the same current.", "مقاومتان على التوالي تتقاسمان جهد المصدر بنسبة قيمتيهما. هذه أبسط طريقة لجهد أقل عندما يأخذ الحمل تيارًا صغيرًا وثابتًا.")],
    laws: [
      ...(lp ? [{ id: "par", name: T("lower resistor with the load", "المقاومة السفلى مع الحمل"), eq: "R_{2L} = R_2 ∥ R_L", used: `${ohm(lo.value)} ∥ ${ohm(lp.value)}`, gives: ohm(r2) }] : []),
      { id: "div", name: T("output voltage", "جهد الخرج"), eq: lp ? "V_o = V_S · R_{2L} / (R_1 + R_{2L})" : "V_o = V_S · R_2 / (R_1 + R_2)", used: `${volt(vs)} · ${ohm(r2)} / (${ohm(a.value)} + ${ohm(r2)})`, gives: volt((vs * r2) / (a.value + r2)) },
      ...(lp ? [{ id: "free", name: T("without the load", "من دون الحمل"), eq: "V_o = V_S · R_2 / (R_1 + R_2)", used: `${volt(vs)} · ${ohm(lo.value)} / (${ohm(a.value)} + ${ohm(lo.value)})`, gives: volt(free) }] : []),
      { id: "cur", name: T("current from the supply", "التيار من المصدر"), eq: lp ? "I_S = V_S / (R_1 + R_{2L})" : "I_S = V_S / (R_1 + R_2)", used: `${volt(vs)} / ${ohm(a.value + r2)}`, gives: amp(vs / (a.value + r2)) },
    ],
    assume: [...(lp ? [T(`The load behaves like a fixed resistance and takes ${amp(il)}.`, `الحمل يتصرف كمقاومة ثابتة ويأخذ ${L(amp(il))}.`)] : []), ...(lp ? loadNote(rl, lp) : []), TOLER, METER],
    unsure: [HEAT, ...(lp ? [T("A load whose current changes: the output would move with it.", "حمل يتغير تياره: سيتغير معه جهد الخرج.")] : [])],
    better: [lp ? T("Smaller resistors make the output stiffer but waste more current.", "مقاومات أصغر تجعل الخرج أثبت، لكنها تهدر تيارًا أكبر.") : T("Add the load you mean to connect and design again: it will pull the output down.", "أضف الحمل الذي ستوصله وأعد التصميم: سيخفض الخرج."), T("When supply or load change, a Zener regulator holds the voltage better.", "إذا تغير المصدر أو الحمل فمنظم الزينر يثبت الجهد أفضل.")],
  };
}

/* ------------------------------------------------------------------ */
const LED_NAME: Record<string, L10n> = { LED_RED: T("red LED", "LED أحمر"), LED_GRN: T("green LED", "LED أخضر"), LED_YEL: T("yellow LED", "LED أصفر") };
function ledPlan(s: Spec, trim: number): Plan | NoPlan {
  const [vs, i, tol, dv] = ["vs", "i", "tol", "vary"].map((k) => num(s, k)),
    model = s.v.led as string,
    f = vf(model, i);
  if (vs * (1 - dv) < f + 0.3) return no(T(`This LED needs about ${volt(f)}, and ${volt(vs * (1 - dv))} leaves too little for the resistor to set the current.`, `يحتاج هذا الـLED إلى نحو ${L(volt(f))}، و${L(volt(vs * (1 - dv)))} لا يترك للمقاومة ما يكفي لتحديد التيار.`), T("Use a higher supply.", "استعمل تغذية أعلى."));
  const swing = (vs * dv) / (vs - f);
  if (swing >= tol) return no(T(`When the supply moves by ±${+(dv * 100).toFixed(1)} %, the LED current moves by ±${+(swing * 100).toFixed(0)} %: more than the ±${+(tol * 100).toFixed(1)} % allowed.`, `إذا تغير المصدر ${L(`±${+(dv * 100).toFixed(1)} %`)} يتغير تيار الـLED ${L(`±${+(swing * 100).toFixed(0)} %`)}، وهذا أكثر من المسموح ${L(`±${+(tol * 100).toFixed(1)} %`)}.`), T("Use a higher supply, so that the resistor takes a larger share, or allow a larger error.", "استعمل تغذية أعلى لتأخذ المقاومة حصة أكبر، أو اسمح بخطأ أكبر."));
  const want = (vs - f) / (i * trim);
  const pick = pickR(want, stockOf(s), true, { power: (r) => (vs * (1 + dv) - f) ** 2 / r, each: PMAX * COOL, good: s.v.aim === "close" || trim !== 1 ? 0 : (tol - swing) * 0.7 });
  if (!pick || Math.abs(want / pick.value - 1) > (tol - swing) * 0.95) return no(T(`No resistor from this series, alone or in a pair, gives ${amp(i)} within the allowed error.`, `لا توجد في هذه المجموعة مقاومة، منفردة أو مع أخرى، تعطي ${L(amp(i))} ضمن الخطأ المسموح.`), T("Choose the E12 series or allow a larger error.", `اختر سلسلة ${L("E12")} أو اسمح بخطأ أكبر.`));
  const b = new Board();
  b.add("R1", "R", ["vcc", "a"], T("series resistor", "مقاومة التوالي"), T("sets the current: the LED itself would take far too much", "تحدد التيار: الـLED وحده يأخذ تيارًا كبيرًا جدًا"), { pick, want });
  b.add("D1", "LED", ["a", "gnd"], LED_NAME[model], T(`drops about ${volt(f)} at this current`, `يهبط عليه نحو ${L(volt(f))} عند هذا التيار`), { model });
  const sup = supplyFor(vs);
  return {
    ok: true, kind: s.kind, pieces: b.pieces, roles: b.roles, nets: b.nets([{ name: "a" }]), knobs: sup.knobs,
    feeds: [{ net: "vcc", jack: sup.jack, color: "red" }, { net: "gnd", jack: "ps.gnd", color: "black" }],
    leads: { "dmm.v": "a", "dmm.com": "gnd" },
    why: [T("An LED holds its voltage almost constant, so a small rise of the supply would raise its current many times. A resistor in series takes the rest of the voltage and sets the current.", "الـLED يبقي جهده شبه ثابت، لذا فإن ارتفاعًا صغيرًا في المصدر يضاعف تياره مرات. المقاومة على التوالي تأخذ بقية الجهد وتحدد التيار.")],
    laws: [
      { id: "vf", name: T("voltage of the LED", "جهد الـLED"), eq: "V_F = n·V_T·ln(I / I_S + 1)", used: `${DIODES[model].n} · 25.85 mV · ln(${amp(i)} / ${DIODES[model].is.toExponential(0).replace("e-", " · 10^{−")}} A + 1)`, gives: volt(f) },
      { id: "r", name: T("series resistor", "مقاومة التوالي"), eq: "R = (V_S − V_F) / I", used: `(${volt(vs)} − ${volt(f)}) / ${amp(i * trim)}`, gives: ohm(want) },
      { id: "p", name: T("power in the resistor", "القدرة في المقاومة"), eq: "P = (V_S − V_F)^2 / R", used: `(${volt(vs - f)})^2 / ${ohm(pick.value)}`, gives: si((vs - f) ** 2 / pick.value, "W") },
    ],
    assume: [T("The LED follows the simulator's typical model for its colour, not the data sheet of one type.", "الـLED يتبع نموذج المحاكي المعتاد للونه، وليس بيانات نوع محدد."), TOLER, METER],
    unsure: [T("How bright it is, and the highest current of your own LED: read its data sheet.", "شدة إضاءته، وأقصى تيار للـLED الذي لديك: راجع بياناته."), HEAT],
    better: [T("A higher supply makes the current less sensitive to the LED, but wastes more power in the resistor.", "التغذية الأعلى تجعل التيار أقل تأثرًا بالـLED، لكنها تهدر قدرة أكبر في المقاومة.")],
  };
}

/* ------------------------------------------------------------------ */
/** the input resistance of the scope, which stays connected */
const SCOPE_R = 1e6;
function filter(s: Spec, trim: number): Plan | NoPlan {
  const low = s.kind === "lowpass";
  const [asked, rl, tol] = ["fc", "rl", "tol"].map((k) => num(s, k)),
    fc = asked * trim;
  const stock = stockOf(s).filter((r) => r >= 470);
  const lp = rl ? loadPick(s, rl, 3.6) : null;
  if (rl && !lp) return loadHeat(3.6, 3.6 / rl, s);
  // the resistor that counts is the one the capacitor sees: ours beside the load
  const beside = 1 / ((lp ? 1 / lp.value : 0) + 1 / SCOPE_R);
  const seen = (r: number) => (r * beside) / (r + beside);
  let best: { cost: number; r: Pick; c: number } | null = null;
  for (const c of C_FILM)
    for (const two of s.v.aim === "close" ? [true] : [false, true]) {
      const rs = 1 / (2 * Math.PI * fc * c);
      const want = rs < beside ? (rs * beside) / (beside - rs) : 0;
      if (want < 470 || want > 330e3 || (low && want > beside / 9)) continue;
      const r = pickR(want, stock, two, { good: s.v.aim === "close" || trim !== 1 ? 0 : tol * 0.4 });
      if (!r || (low && r.value > beside / 9)) continue;
      const off = Math.abs(1 / (2 * Math.PI * seen(r.value) * c) / fc - 1);
      if (off > tol * 0.7) continue;
      const cost = off * (s.v.aim === "close" ? 100 : 5) + (r.parts.length - 1) * (s.v.aim === "close" ? 0.05 : 1) + Math.abs(Math.log10(r.value / 10e3)) * 0.5;
      if (!best || cost < best.cost) best = { cost, r, c };
    }
  if (!best)
    return no(
      low && lp ? T(`With a load of ${ohm(rl)} the filter's resistor must stay below ${ohm(rl / 9)}, or the load takes more than a tenth of the signal; the capacitors of the drawer (1 nF to 1 µF) then do not reach ${si(asked, "Hz")}.`, `مع حمل ${L(ohm(rl))} يجب أن تبقى مقاومة المرشح أقل من ${L(ohm(rl / 9))} وإلا أخذ الحمل أكثر من عُشر الإشارة، وعندها لا تصل متسعات الدرج (${L("1 nF … 1 µF")}) إلى ${L(si(asked, "Hz"))}.`) : T(`No resistor and capacitor of the drawer meet ${si(asked, "Hz")} within ±${+(tol * 100).toFixed(1)} %.`, `لا توجد في الدرج مقاومة ومتسعة تحققان ${L(si(asked, "Hz"))} ضمن ${L(`±${+(tol * 100).toFixed(1)} %`)}.`),
      low && lp ? T("Use a larger load resistance (an amplifier's input, for example) or a higher cut-off frequency.", "استعمل مقاومة حمل أكبر (مدخل مضخم مثلًا) أو تردد قطع أعلى.") : T("Allow a larger error or choose the E12 series.", `اسمح بخطأ أكبر أو اختر سلسلة ${L("E12")}.`),
    );
  const { r, c } = best;
  const b = new Board();
  const rw = 1 / (2 * Math.PI * fc * c);
  const want = (rw * beside) / (beside - rw);
  const cap = [T("holds the output still for fast signals", "تُبقي الخرج ثابتًا أمام الإشارات السريعة"), T("blocks DC and slow signals", "تحجب المستمر والإشارات البطيئة")];
  if (low) {
    b.add("R1", "R", ["in", "out"], T("filter resistor", "مقاومة المرشح"), T("together with C1 it sets the cut-off", "تحدد مع C1 تردد القطع"), { pick: r, want });
    b.add("C1", "C", ["out", "gnd"], T("filter capacitor", "متسعة المرشح"), cap[0], { pick: one(c) });
  } else {
    b.add("C1", "C", ["in", "out"], T("filter capacitor", "متسعة المرشح"), cap[1], { pick: one(c) });
    b.add("R1", "R", ["out", "gnd"], T("filter resistor", "مقاومة المرشح"), T("together with C1 it sets the cut-off", "تحدد مع C1 تردد القطع"), { pick: r, want });
  }
  if (lp) loadRole(b, rl, lp);
  const R = seen(r.value);
  return {
    ok: true, kind: s.kind, pieces: b.pieces, roles: b.roles, nets: b.nets([{ name: "in" }, { name: "out" }]), knobs: generator(10, fc),
    feeds: [{ net: "in", jack: "fg.out", color: "green" }, { net: "gnd", jack: "fg.gnd", color: "black" }],
    leads: { "osc.ch1": "in", "osc.ch2": "out" }, scope: { tdiv: tdivFor(fc), v1: 2, v2: 2 },
    why: [low ? T("At low frequencies the capacitor hardly conducts and the output follows the input; at high ones it is almost a short circuit to ground. One resistor and one capacitor do this without any supply.", "عند الترددات المنخفضة لا تمرر المتسعة تيارًا يُذكر فيتبع الخرج الدخل، وعند العالية تصبح شبه قصر إلى الأرضي. مقاومة ومتسعة تفعلان ذلك بلا تغذية.") : T("The capacitor lets fast changes through and blocks DC; the resistor draws the output back to 0 V. One resistor and one capacitor do this without any supply.", `المتسعة تمرر التغيرات السريعة وتحجب المستمر، والمقاومة تعيد الخرج إلى ${L("0 V")}. مقاومة ومتسعة تفعلان ذلك بلا تغذية.`)],
    laws: [
      { id: "par", name: T("resistance the capacitor sees, with the scope's 1 MΩ", `المقاومة التي تراها المتسعة، مع ${L("1 MΩ")} للراسم`), eq: `R = R_1 ∥ ${lp ? "R_L ∥ " : ""}1 MΩ`, used: `${ohm(r.value)} ∥ ${lp ? `${ohm(lp.value)} ∥ ` : ""}1MΩ`, gives: ohm(R) },
      { id: "fc", name: T("cut-off frequency", "تردد القطع"), eq: "f_c = 1 / (2π·R·C_1)", used: `1 / (2π · ${ohm(R)} · ${farad(c)})`, gives: si(1 / (2 * Math.PI * R * c), "Hz") },
      ...(low && lp ? [{ id: "g0", name: T("share that reaches the load", "الجزء الذي يصل إلى الحمل"), eq: "V_o / V_i = R_L / (R_1 + R_L)", used: `${ohm(lp.value)} / (${ohm(r.value)} + ${ohm(lp.value)})`, gives: `${+(lp.value / (r.value + lp.value)).toFixed(3)}` }] : []),
    ],
    assume: [T("The input is the voltage at the generator's socket (CH1), after its own 50 Ω.", `الدخل هو الجهد عند مقبس المولد (${L("CH1")})، بعد مقاومته الداخلية ${L("50 Ω")}.`), ...(lp ? loadNote(rl, lp) : []), T("The scope's 1 MΩ inputs stay connected; they are part of what was simulated.", `مداخل الراسم ${L("1 MΩ")} تبقى موصولة، وقد حُسبت ضمن المحاكاة.`), TOLER],
    unsure: [T("Capacitance of the breadboard and the cords: a few tens of picofarads, noticeable only with 1 nF.", `سعة لوحة التجارب والأسلاك: عشرات من ${L("pF")}، ولا تظهر إلا مع ${L("1 nF")}.`)],
    better: [T("One RC section falls by 20 dB per decade. Two sections one after the other fall twice as steeply.", `مرحلة RC واحدة تهبط ${L("20 dB")} لكل عشرة أضعاف في التردد. مرحلتان متتاليتان تهبطان ضعف ذلك.`), T("With 1 % resistors and film capacitors the real cut-off comes closer to the calculated one.", `بمقاومات ${L("1 %")} ومتسعات فيلمية يقترب تردد القطع الحقيقي من المحسوب.`)],
  };
}

/* ------------------------------------------------------------------ */
function zener(s: Spec, _trim: number): Plan | NoPlan {
  const [vs, vo, il, tol, dv, iz] = ["vs", "vo", "i", "tol", "vary", "iz"].map((k) => num(s, k));
  const [lo, hi] = [vs * (1 - dv), vs * (1 + dv)];
  const model = [...["1N4733", "1N4740"]].sort((a, b) => Math.abs(DIODES[a].bv! - vo) - Math.abs(DIODES[b].bv! - vo))[0];
  const v0 = vz(model, iz + il / 2);
  if (Math.abs(v0 / vo - 1) > tol) return no(T(`The drawer has Zeners for 5.1 V and 10 V. The nearer one gives ${volt(v0)}, ${+((v0 / vo - 1) * 100).toFixed(0)} % off ${volt(vo)}.`, `في الدرج زينر ${L("5.1 V")} و ${L("10 V")} فقط. الأقرب يعطي ${L(volt(v0))}، أي بفارق ${L(`${+((v0 / vo - 1) * 100).toFixed(0)} %`)} عن ${L(volt(vo))}.`), T("Ask for 5.1 V or 10 V, or allow a larger error.", `اطلب ${L("5.1 V")} أو ${L("10 V")}، أو اسمح بخطأ أكبر.`));
  const vLow = vz(model, iz);
  if (lo < vLow + 0.5) return no(T(`At its lowest the supply gives ${volt(lo)}. The Zener needs ${volt(vLow)} plus some voltage across the resistor before it.`, `في أدنى حالاته يعطي المصدر ${L(volt(lo))}، والزينر يحتاج ${L(volt(vLow))} إضافةً إلى هبوط على المقاومة قبله.`), T("Use a higher supply.", "استعمل تغذية أعلى."));
  const lp = loadPick(s, v0 / il, v0);
  if (!lp) return loadHeat(v0, il, s);
  // what the load on the board really takes, a little more or less than what was asked
  const real = Math.max(il, vLow / lp.value);
  const want = (lo - vLow) / (iz + real);
  const heat = (r: number) => (hi - vLow) ** 2 / r;
  const pick = pickR(want, stockOf(s), true, { side: "below", power: heat, each: PMAX * COOL, many: 4, good: s.v.aim === "close" ? 0 : 0.15 }) ?? pickR(want, stockOf(s), true, { side: "below", power: heat, each: PMAX, many: 4, good: 0.15 });
  if (!pick) return no(T(`The series resistor would take ${si(heat(want), "W")} at the highest supply voltage: too much even for four ¼ W resistors.`, `مقاومة التوالي ستستهلك ${L(si(heat(want), "W"))} عند أعلى جهد للمصدر، وهذا كثير حتى على أربع مقاومات ${L("¼ W")}.`), T("Use a lower supply or a smaller load current.", "استعمل تغذية أقل أو تيار حمل أصغر."));
  const izMax = (hi - vz(model, 20e-3)) / pick.value,
    pz = izMax * vz(model, izMax),
    pr = heatOf({ id: "", kind: "Z", pins: [], model })!.rating;
  const top = vz(model, izMax);
  if (vLow < vo * (1 - tol) || top > vo * (1 + tol)) return no(T(`Between its smallest and its largest current this Zener gives ${volt(vLow)} to ${volt(top)}: outside ${volt(vo)} ±${+(tol * 100).toFixed(1)} %.`, `بين أقل تيار وأكبره يعطي هذا الزينر من ${L(volt(vLow))} إلى ${L(volt(top))}، وهذا خارج ${L(`${volt(vo)} ±${+(tol * 100).toFixed(1)} %`)}.`), T(`Ask for about ${volt((vLow + top) / 2)}, or allow a larger error.`, `اطلب نحو ${L(volt((vLow + top) / 2))}، أو اسمح بخطأ أكبر.`));
  if (pz > pr) return no(T(`Without its load the Zener would take ${si(pz, "W")}; it stands ${pr} W.`, `من دون الحمل سيستهلك الزينر ${L(si(pz, "W"))}، وهو يتحمل ${L(`${pr} W`)}.`), T("Use a lower supply or a smaller load current.", "استعمل تغذية أقل أو تيار حمل أصغر."));
  const b = new Board();
  b.add("R1", "R", ["vcc", "out"], T("series resistor", "مقاومة التوالي"), T(`leaves the Zener at least ${amp(iz)} when the supply is lowest and the load largest`, `تترك للزينر ${L(amp(iz))} على الأقل عندما يكون المصدر في أدناه والحمل في أقصاه`), { pick, want });
  b.add("D1", "Z", ["gnd", "out"], T("Zener diode", "دايود الزينر"), T("works backwards, in breakdown, and holds the voltage", "يعمل عكسيًا في منطقة الانهيار ويثبت الجهد"), { model });
  loadRole(b, v0 / il, lp);
  const sup = supplyFor(vs);
  return {
    ok: true, kind: s.kind, pieces: b.pieces, roles: b.roles, nets: b.nets([{ name: "out" }]), knobs: sup.knobs,
    feeds: [{ net: "vcc", jack: sup.jack, color: "red" }, { net: "gnd", jack: "ps.gnd", color: "black" }],
    leads: { "dmm.v": "out", "dmm.com": "gnd" },
    why: [T("In breakdown a Zener's voltage hardly depends on its current. It takes whatever current the load leaves over, so the output stays while supply and load change.", "في منطقة الانهيار لا يكاد جهد الزينر يتأثر بتياره. يأخذ ما يتركه الحمل من تيار، فيبقى الخرج ثابتًا مع تغير المصدر والحمل.")],
    laws: [
      { id: "vz", name: T("Zener voltage at its smallest current", "جهد الزينر عند أقل تيار له"), eq: "V_Z = V_{Z0} + n·V_T·ln(I_Z / I_{Z0})", used: `${DIODES[model].bv} V + ${DIODES[model].n} · 25.85 mV · ln(${amp(iz)} / 1 mA)`, gives: volt(vLow) },
      { id: "r", name: T("largest series resistor", "أكبر مقاومة توالٍ"), eq: "R_1 = (V_{S,min} − V_Z) / (I_{Z,min} + I_L)", used: `(${volt(lo)} − ${volt(vLow)}) / (${amp(iz)} + ${amp(real)})`, gives: ohm(want) },
      { id: "pz", name: T("Zener power without the load, supply highest", "قدرة الزينر بلا حمل والمصدر في أعلاه"), eq: "P_Z = V_Z · (V_{S,max} − V_Z) / R_1", used: `${volt(vz(model, izMax))} · (${volt(hi)} − ${volt(vz(model, izMax))}) / ${ohm(pick.value)}`, gives: si(pz, "W") },
    ],
    assume: [T(`The load is between nothing and ${amp(il)}, the supply between ${volt(lo)} and ${volt(hi)}.`, `الحمل بين لا شيء و${L(amp(il))}، والمصدر بين ${L(volt(lo))} و${L(volt(hi))}.`), T(`Below ${amp(iz)} the Zener is taken as no longer regulating. This figure is a rule of thumb.`, `تحت ${L(amp(iz))} يُعد الزينر غير منظِّم. هذا الرقم قاعدة تقريبية.`), ...loadNote(v0 / il, lp), TOLER],
    unsure: [T("Real Zeners of this type are within ±5 % of their voltage, and their voltage moves with temperature.", `الزينر الحقيقي من هذا النوع ضمن ${L("±5 %")} من جهده، ويتغير جهده مع الحرارة.`), HEAT],
    better: [T("A smaller supply voltage wastes less power, as long as it stays above the output at its lowest.", "تغذية أقل تهدر قدرة أقل، ما دام أدناها فوق جهد الخرج."), T("For larger currents let the Zener drive a transistor (emitter follower).", "للتيارات الأكبر اجعل الزينر يقود ترانزستورًا (تابع الباعث).")],
  };
}

/* ------------------------------------------------------------------ */
/** highest reverse voltage a rectifier diode may see */
export const VRRM: Record<string, number> = { "1N4001": 50, "1N4148": 100, "1N34A": 60 };
function rectifier(s: Spec, _trim: number): Plan | NoPlan {
  const full = s.kind === "bridge";
  const [i, rip, vo] = ["i", "rip", "vo"].map((k) => num(s, k));
  const wind = s.v.ac === "18" ? 2 : 1;
  const vp = AC_VRMS * Math.SQRT2 * wind,
    f = AC_FREQ * (full ? 2 : 1),
    drops = full ? 2 : 1;
  // the diode conducts in short, strong pulses: about ten times the mean current, half of it per diode in a bridge
  const vd = vf("1N4001", i * 10);
  const peak = vp - drops * vd - i * 8 * SOURCE_RS.ac * wind;
  const piv = full ? vp : 2 * vp;
  if (piv > VRRM["1N4001"]) return no(T(`In a half-wave rectifier with a capacitor the diode must block twice the peak, ${volt(piv)}. The 1N4001 stands ${VRRM["1N4001"]} V.`, `في مقوّم نصف الموجة مع متسعة يجب أن يتحمل الدايود ضعف القمة، ${L(volt(piv))}. والـ${L("1N4001")} يتحمل ${L(`${VRRM["1N4001"]} V`)}.`), T("Use one winding, or the bridge rectifier: there each diode blocks the peak only once.", "استعمل ملفًا واحدًا، أو المقوّم الجسري: كل دايود فيه يحجب القمة مرة واحدة فقط."));
  if (rip > 0.35 * peak) return no(T(`A ripple of ${volt(rip)} on ${volt(peak)} is no longer a smoothed voltage, and the formulas do not hold.`, `تموج ${L(volt(rip))} على ${L(volt(peak))} لا يُعد جهدًا مُنعّمًا، ولا تصح معه المعادلات.`), T("Ask for a smaller ripple.", "اطلب تموجًا أقل."));
  const want = i / (f * rip);
  const c = pickC(want, C_POLAR, 3);
  if (!c) return no(T(`${amp(i)} with ${volt(rip)} of ripple needs ${farad(want)}; three of the largest capacitors make 3000 µF.`, `${L(amp(i))} مع تموج ${L(volt(rip))} يحتاج ${L(farad(want))}، وثلاث من أكبر المتسعات تعطي ${L("3000 µF")}.`), full ? T("Allow more ripple or a smaller current.", "اسمح بتموج أكبر أو تيار أقل.") : T("Allow more ripple, or use the bridge: it needs half the capacitance.", "اسمح بتموج أكبر، أو استعمل الجسر: يحتاج نصف السعة."));
  const real = (i / (f * c.value)) * 0.8;
  const avg = peak - real / 2;
  if (vo && avg < vo) return no(T(`This source and circuit give about ${volt(avg)}, less than the ${volt(vo)} asked for.`, `هذا المصدر مع هذه الدائرة يعطي نحو ${L(volt(avg))}، أقل من ${L(volt(vo))} المطلوبة.`), wind === 1 ? T("Use both windings (18 V RMS), with the bridge rectifier.", `استعمل الملفين معًا (${L("18 V RMS")}) مع المقوّم الجسري.`) : T("The trainer's transformer gives no more than this.", "محول الجهاز لا يعطي أكثر من ذلك."));
  const lp = loadPick(s, avg / i, peak);
  if (!lp) return loadHeat(avg, i, s);
  const b = new Board();
  const D = (id: string, a: string, k: string, en: string, ar: string) => b.add(id, "D", [a, k], T("rectifier diode", "دايود التقويم"), T(en, ar), { model: "1N4001" });
  if (full) {
    D("D1", "a", "out", "carries the current while the first end is positive", "يمرر التيار عندما يكون الطرف الأول موجبًا");
    D("D2", "b", "out", "carries it while the second end is positive", "يمرره عندما يكون الطرف الثاني موجبًا");
    D("D3", "gnd", "a", "brings the current back to the first end", "يعيد التيار إلى الطرف الأول");
    D("D4", "gnd", "b", "brings the current back to the second end", "يعيد التيار إلى الطرف الثاني");
  } else D("D1", "a", "out", "lets only the positive half through", "يمرر النصف الموجب فقط");
  b.add("C1", "CP", ["out", "gnd"], T("smoothing capacitor", "متسعة التنعيم"), T("feeds the load between two peaks", "تغذي الحمل بين قمتين"), { pick: c, want });
  loadRole(b, avg / i, lp);
  return {
    ok: true, kind: s.kind, pieces: b.pieces, roles: b.roles, nets: b.nets([{ name: "a" }, ...(full ? [{ name: "b" }] : []), { name: "out" }]), knobs: {},
    feeds: full ? [{ net: "a", jack: "ac.a", color: "yellow" }, { net: "b", jack: wind === 2 ? "ac.b" : "ac.ct", color: "blue" }] : [{ net: "a", jack: "ac.a", color: "yellow" }, { net: "gnd", jack: wind === 2 ? "ac.b" : "ac.ct", color: "black" }],
    leads: { ...(full ? {} : { "osc.ch1": "a" }), "osc.ch2": "out", "osc.ch2g": "gnd", "dmm.v": "out", "dmm.com": "gnd" }, scope: { tdiv: 5e-3, v1: vdivFor(2 * vp), v2: vdivFor(peak * 1.6) },
    why: [full ? T("Four diodes turn both halves of the wave the same way round. The capacitor is refilled 100 times a second and may be half as large as with one diode.", "أربعة دايودات توجه نصفي الموجة في اتجاه واحد. تُشحن المتسعة 100 مرة في الثانية، فيكفي نصف السعة اللازمة مع دايود واحد.") : T("One diode lets the positive half through, and the capacitor bridges the rest of the period. It is the smallest rectifier, good for small currents.", "دايود واحد يمرر النصف الموجب، والمتسعة تغطي بقية الدورة. هو أصغر مقوّم، ويناسب التيارات الصغيرة.")],
    laws: [
      { id: "vp", name: T("peak of the source", "قمة المصدر"), eq: "V_P = √2 · V_{RMS}", used: `1.414 · ${9 * wind} V`, gives: volt(vp) },
      { id: "c", name: T("smallest capacitor", "أصغر متسعة"), eq: "C = I_L / (f_r · ΔV)", used: `${amp(i)} / (${f} Hz · ${volt(rip)})`, gives: farad(want) },
      { id: "vo", name: T("mean output voltage, estimated", "متوسط جهد الخرج، تقديرًا"), eq: `V_o ≈ V_P − ${full ? "2·" : ""}V_F − ΔV/2`, used: `${volt(vp)} − ${full ? "2 · " : ""}${volt(vd)} − ${volt(real / 2)}`, gives: volt(avg) },
      { id: "piv", name: T("reverse voltage of a diode", "الجهد العكسي على الدايود"), eq: full ? "V_R ≈ V_P" : "V_R ≈ 2·V_P", used: full ? volt(vp) : `2 · ${volt(vp)}`, gives: `${volt(piv)} < ${VRRM["1N4001"]} V` },
    ],
    assume: [T("The load draws its current all the time; the capacitor formula counts the whole period as discharge, so the real ripple is somewhat smaller.", "الحمل يسحب تياره باستمرار. معادلة المتسعة تعد الدورة كلها تفريغًا، لذا يكون التموج الحقيقي أقل بقليل."), ...loadNote(avg / i, lp), TOLER],
    unsure: [CAPV, T(`Choose capacitors for at least ${Math.ceil((vp * 1.3) / 5) * 5} V.`, `اختر متسعات لجهد ${L(`${Math.ceil((vp * 1.3) / 5) * 5} V`)} على الأقل.`), T("The current surge at switch-on, when the capacitor is empty.", "اندفاع التيار لحظة التشغيل والمتسعة فارغة."), HEAT],
    better: [T("A larger capacitor lowers the ripple but makes the current pulses in the diodes stronger.", "متسعة أكبر تقلل التموج لكنها تقوي نبضات التيار في الدايودات."), T("A Zener regulator behind it removes most of the remaining ripple.", "منظم زينر بعدها يزيل معظم التموج المتبقي.")],
  };
}

/* ------------------------------------------------------------------ */
function amplifier(s: Spec, trim: number): Plan | NoPlan {
  const [vs, asked, rl, tol, swing, flow, ic0] = ["vs", "gain", "rl", "tol", "swing", "flow", "ic"].map((k) => num(s, k)),
    gain = asked * trim,
    model = s.v.q as string,
    q = BJTS[model],
    stock = stockOf(s);
  // without a load a large resistor still ties the output to 0 V
  const lp = rl ? loadPick(s, rl, swing) : one(100e3);
  if (!lp) return loadHeat(swing, swing / rl, s);
  const ve0 = Math.min(Math.max(vs * 0.12, 0.8), 2);
  const currents = s.given.includes("ic") ? [ic0] : [ic0, 2e-3, 0.5e-3, 3e-3, 5e-3, 8e-3];
  const ro = (ic: number) => (q.vaf + vs / 2) / ic;
  const par = (...r: number[]) => 1 / r.reduce((t, x) => t + 1 / x, 0);
  let most = 0,
    room = 0;
  type Pack = { ic: number; rc: Pick; re1: Pick | null; re2: Pick | null; ra: Pick; rb: Pick; ve: number; rac: number; re: number; vce: number; cost: number };
  let best: Pack | null = null;
  for (const [n, ic] of currents.entries()) {
    const re = VT / ic,
      rcFull = (vs - ve0) / 2 / ic;
    // a small gain needs a smaller collector resistor once the whole emitter resistor is left unbypassed
    const total = ve0 / ic;
    let rcWant = rcFull;
    const least = par(rcFull, lp.value) / (re + total);
    if (gain < least) {
      const r = gain * (re + total);
      rcWant = r < lp.value ? 1 / (1 / r - 1 / lp.value) : rcFull;
    }
    const rc = pickR(rcWant, stock, false, { power: (r) => ic * ic * r, each: PMAX * COOL })!;
    if (!rc) continue;
    const rac = par(rc.value, lp.value, ro(ic));
    most = Math.max(most, rac / re);
    const need = rac / gain - re;
    if (need < 0 && rac / re < gain * (1 - tol * 0.8)) continue;
    // the part of the emitter resistor that is left without a capacitor sets the gain
    let re1: Pick | null = null,
      re2: Pick | null = null;
    if (need > total * 0.85) re1 = pickR(need, stock, true, { good: tol * 0.3 });
    else {
      if (need > 3) re1 = pickR(need, stock, true, { good: need < 10 ? 1 : tol * 0.3 });
      re2 = pickR(total - (re1?.value ?? 0), stock, false);
    }
    const rem = (re1?.value ?? 0) + (re2?.value ?? 0);
    const est = rac / (re + (re1?.value ?? 0));
    if (Math.abs(est / gain - 1) > tol * 0.8) continue;
    const ve = ic * rem;
    const vb = ve + VT * Math.log(ic / q.is);
    const ib = ic / (q.bf * (1 + vs / 2 / q.vaf));
    const rb = pickR(vb / (10 * ib), stock, false)!;
    const ra = pickR((vs - vb) / (vb / rb.value + ib), stock, true, { good: 0.03 })!;
    const vce = vs - ic * (rc.value + rem);
    room = Math.max(room, 2 * Math.min(vce - 0.3, ic * rac));
    if (vce < 1 || swing / 2 > 0.8 * Math.min(vce - 0.3, ic * rac)) continue;
    const cost = n + Math.abs(est / gain - 1) * 5;
    if (!best || cost < best.cost) best = { ic, rc, re1, re2, ra, rb, ve, rac, re, vce, cost };
  }
  if (!best) {
    if (most < gain * (1 - tol * 0.8)) return no(T(`One stage with this supply and load reaches a gain of about ${Math.floor(most)} at most, not ${asked}.`, `مرحلة واحدة بهذه التغذية وهذا الحمل تصل إلى كسب نحو ${L(String(Math.floor(most)))} على الأكثر، وليس ${L(String(asked))}.`), T("Use a larger load resistance or a higher supply, or two stages.", "استعمل مقاومة حمل أكبر أو تغذية أعلى، أو مرحلتين."));
    return no(T(`An output of ${volt(swing)} peak to peak would be cut off: about ${volt(Math.max(room * 0.8, 0))} fits at this supply, load and current.`, `خرج ${L(volt(swing))} من القمة إلى القمة سيُقص: المتاح نحو ${L(volt(Math.max(room * 0.8, 0)))} بهذه التغذية وهذا الحمل والتيار.`), T("Ask for a smaller output signal, a higher supply, or leave the collector current to the design.", "اطلب إشارة خرج أصغر أو تغذية أعلى، أو اترك تيار المجمع للتصميم."));
  }
  const p = best;
  const rin = par(p.ra.value, p.rb.value, q.bf * (p.re + (p.re1?.value ?? 0)));
  // every capacitor stays well below its own corner, so that the three together lose less than 3 dB at the lowest frequency
  const w = 2 * Math.PI * flow;
  const c1w = 4 / (w * rin),
    c2w = 4 / (w * (p.rc.value + lp.value)),
    cew = p.re2 ? 2.2 / (w * par(p.re2.value, p.re + (p.re1?.value ?? 0) + par(p.ra.value, p.rb.value, 50) / q.bf)) : 0;
  const cap = (x: number): { pick: Pick; kind: PartKind } | null => {
    const film = pickC(x, C_FILM);
    if (film && film.value >= 100e-9) return { pick: film, kind: "C" };
    if (x <= 100e-9) return { pick: one(100e-9), kind: "C" };
    const el = pickC(x, C_POLAR, 2);
    return el && { pick: el, kind: "CP" };
  };
  const [c1, c2, ce] = [cap(c1w), cap(c2w), p.re2 ? cap(cew) : null];
  if (!c1 || !c2 || (p.re2 && !ce)) return no(T(`Signals down to ${si(flow, "Hz")} would need more than 2000 µF at the emitter.`, `الإشارات حتى ${L(si(flow, "Hz"))} تحتاج أكثر من ${L("2000 µF")} عند الباعث.`), T("Raise the lowest frequency.", "ارفع أدنى تردد."));
  const est = p.rac / (p.re + (p.re1?.value ?? 0));
  const b = new Board();
  b.add("C1", c1.kind, ["b", "in"], T("input coupling capacitor", "متسعة ربط الدخل"), T("lets the signal in and keeps the base voltage away from the source", "تُدخل الإشارة وتعزل جهد القاعدة عن المصدر"), { pick: c1.pick, want: c1w });
  b.add("R1", "R", ["vcc", "b"], T("upper base resistor", "مقاومة القاعدة العليا"), T("with R2 it sets the base voltage", "تحدد مع R2 جهد القاعدة"), { pick: p.ra });
  b.add("R2", "R", ["b", "gnd"], T("lower base resistor", "مقاومة القاعدة السفلى"), T("carries about ten times the base current, so the gain of the transistor hardly matters", "تيارها نحو عشرة أضعاف تيار القاعدة، فلا يكاد كسب الترانزستور يؤثر"), { pick: p.rb });
  b.add("Q1", "NPN", ["c", "b", p.re2 && !p.re1 ? "e2" : "e"], T("transistor", "الترانزستور"), T("turns the change of its base voltage into a change of collector current", "يحول تغير جهد قاعدته إلى تغير في تيار المجمع"), { model });
  b.add("RC", "R", ["vcc", "c"], T("collector resistor", "مقاومة المجمع"), T("turns the collector current into the output voltage", "تحول تيار المجمع إلى جهد الخرج"), { pick: p.rc, want: (vs - ve0) / 2 / p.ic });
  if (p.re1) b.add("RE1", "R", ["e", p.re2 ? "e2" : "gnd"], T("emitter resistor without capacitor", "مقاومة الباعث من دون متسعة"), T("sets the gain and makes it independent of the transistor", "تحدد الكسب وتجعله مستقلًا عن الترانزستور"), { pick: p.re1, want: p.rac / gain - p.re });
  if (p.re2) b.add("RE2", "R", ["e2", "gnd"], T("emitter resistor", "مقاومة الباعث"), T("holds the collector current steady", "تثبت تيار المجمع"), { pick: p.re2 });
  if (ce) b.add("CE", ce.kind, ["e2", "gnd"], T("emitter bypass capacitor", "متسعة تمرير الباعث"), T("short-circuits RE2 for the signal, so it does not lower the gain", "تقصر RE2 أمام الإشارة فلا تخفض الكسب"), { pick: ce.pick, want: cew });
  b.add("C2", c2.kind, ["c", "out"], T("output coupling capacitor", "متسعة ربط الخرج"), T("passes the signal on without the collector's DC voltage", "تمرر الإشارة من دون الجهد المستمر للمجمع"), { pick: c2.pick, want: c2w });
  if (rl) loadRole(b, rl, lp);
  else b.add("RL", "R", ["out", "gnd"], T("output resistor", "مقاومة الخرج"), T("ties the open output to 0 V", "تربط الخرج المفتوح بـ0 V"), { pick: lp });
  const sup = supplyFor(vs);
  const e = p.re1 ? [{ name: "e" }] : [{ name: "e2" }];
  const nets: Net[] = [{ name: "in" }, ...(p.re1 && p.re2 ? [{ name: "e2" }] : []), ...e, { name: "b", close: true }, { name: "c", close: true }, { name: "out" }];
  const vin = swing / est;
  return {
    ok: true, kind: s.kind, pieces: b.pieces, roles: b.roles, nets: b.nets(nets), knobs: { ...sup.knobs, ...generator(vin, 1000) },
    feeds: [{ net: "vcc", jack: sup.jack, color: "red" }, { net: "gnd", jack: "ps.gnd", color: "black" }, { net: "in", jack: "fg.out", color: "green" }],
    leads: { "osc.ch1": "in", "osc.ch2": "out", "dmm.v": "c", "dmm.com": "gnd" }, scope: { tdiv: 500e-6, v1: vdivFor(vin), v2: vdivFor(swing) },
    why: [T("The common emitter is the usual single stage for voltage gain. The divider at the base and the emitter resistor hold the operating point although the gain of transistors differs widely.", "الباعث المشترك هو المرحلة المعتادة لكسب الجهد. مقسم القاعدة ومقاومة الباعث يثبتان نقطة العمل رغم التفاوت الكبير في كسب الترانزستورات."), ...(p.re1 && p.re2 ? [T("The emitter resistor is split: RE1 sets the gain, RE2 only the operating point.", "مقاومة الباعث مقسومة: RE1 تحدد الكسب، وRE2 نقطة العمل فقط.")] : [])],
    laws: [
      { id: "ve", name: T("emitter voltage", "جهد الباعث"), eq: `V_E = I_C · ${p.re1 && p.re2 ? "(R_{E1} + R_{E2})" : p.re1 ? "R_{E1}" : "R_{E2}"}`, used: `${amp(p.ic)} · ${ohm(p.ve / p.ic)}`, gives: volt(p.ve) },
      { id: "vb", name: T("base voltage wanted", "جهد القاعدة المطلوب"), eq: "V_B = V_E + V_T·ln(I_C / I_S)", used: `${volt(p.ve)} + 25.85 mV · ln(${amp(p.ic)} / I_S)`, gives: volt(p.ve + VT * Math.log(p.ic / q.is)) },
      { id: "re", name: T("resistance of the emitter junction", "مقاومة وصلة الباعث"), eq: "r_e = V_T / I_C", used: `25.85 mV / ${amp(p.ic)}`, gives: ohm(p.re) },
      { id: "av", name: T("voltage gain (the sign means: turned over)", "كسب الجهد (الإشارة تعني: مقلوب)"), eq: `A_V = −(R_C ∥ R_L ∥ r_o) / ${p.re1 ? "(r_e + R_{E1})" : "r_e"}`, used: `−${ohm(p.rac)} / ${ohm(p.re + (p.re1?.value ?? 0))}`, gives: `−${+est.toPrecision(3)}` },
      { id: "vce", name: T("collector-emitter voltage at rest", "جهد المجمع–الباعث في السكون"), eq: "V_{CE} = V_S − I_C·(R_C + R_E)", used: `${volt(vs)} − ${amp(p.ic)} · ${ohm(p.rc.value + p.ve / p.ic)}`, gives: volt(p.vce) },
    ],
    assume: [T(`Current gain of the transistor: ${q.bf}, the simulator's typical value.`, `كسب تيار الترانزستور ${L(String(q.bf))}، وهي قيمة المحاكي المعتادة.`), T("The gain is measured at 1 kHz from the generator's socket to the load.", `يُقاس الكسب عند ${L("1 kHz")} من مقبس المولد إلى الحمل.`), ...(p.ic !== ic0 ? [T(`The collector current was raised or lowered to ${amp(p.ic)}, because ${amp(ic0)} does not reach what was asked.`, `عُدّل تيار المجمع إلى ${L(amp(p.ic))} لأن ${L(amp(ic0))} لا يحقق المطلوب.`)] : []), ...(rl ? loadNote(rl, lp) : []), TOLER],
    unsure: [T("The upper frequency limit and noise: the transistor model has no internal capacitances.", "الحد الأعلى للتردد والضجيج: نموذج الترانزستور بلا سعات داخلية."), CAPV, HEAT],
    better: [p.re1 ? T("More of the emitter resistor without capacitor lowers distortion, at the price of gain.", "زيادة جزء مقاومة الباعث غير الممرر تقلل التشويه، على حساب الكسب.") : T("A small emitter resistor without capacitor lowers distortion and makes the gain predictable, at the price of gain.", "مقاومة باعث صغيرة من دون متسعة تقلل التشويه وتجعل الكسب متوقعًا، على حساب مقداره."), T("An emitter follower behind it would drive smaller load resistances.", "تابع باعث بعده يستطيع تغذية مقاومات حمل أصغر.")],
  };
}

/* ------------------------------------------------------------------ */
function switchPlan(s: Spec, trim: number): Plan | NoPlan {
  const [vs, i, tol, von, over] = ["vs", "i", "tol", "von", "over"].map((k) => num(s, k)),
    model = s.v.led as string,
    tr = s.v.q as string,
    f = vf(model, i),
    sat = 0.05,
    vbe = VT * Math.log(i / BJTS[tr].is);
  const a = supplyFor(vs),
    b0 = supplyFor(von);
  if (a.jack === "adj.vp" && b0.jack === "adj.vp" && Math.abs(vs - von) > 0.01) return no(T(`The trainer has one adjustable supply: it cannot give ${volt(vs)} and ${volt(von)} at once.`, `في الجهاز مصدر متغير واحد: لا يستطيع إعطاء ${L(volt(vs))} و${L(volt(von))} معًا.`), T("Make one of them 5 V or 12 V, or both the same.", `اجعل أحدهما ${L("5 V")} أو ${L("12 V")}، أو اجعلهما متساويين.`));
  if (vs < f + sat + 0.3) return no(T(`This LED needs about ${volt(f)}; ${volt(vs)} leaves too little for the resistor.`, `يحتاج هذا الـLED نحو ${L(volt(f))}، و${L(volt(vs))} لا يترك للمقاومة ما يكفي.`), T("Use a higher supply.", "استعمل تغذية أعلى."));
  const want = (vs - f - sat) / (i * trim);
  const rc = pickR(want, stockOf(s), true, { power: (r) => (vs - f) ** 2 / r, each: PMAX * COOL, good: s.v.aim === "close" || trim !== 1 ? 0 : tol * 0.7 });
  if (!rc || Math.abs(want / rc.value - 1) > tol * 0.95) return no(T(`No resistor from this series, alone or in a pair, gives ${amp(i)} within the allowed error.`, `لا توجد في هذه المجموعة مقاومة، منفردة أو مع أخرى، تعطي ${L(amp(i))} ضمن الخطأ المسموح.`), T("Choose the E12 series or allow a larger error.", `اختر سلسلة ${L("E12")} أو اسمح بخطأ أكبر.`));
  const ib = i / over,
    rbw = (von - vbe) / ib;
  const rb = pickR(rbw, stockOf(s), false, { side: "below", power: (r) => (von - vbe) ** 2 / r, each: PMAX * COOL }) ?? pickR(rbw, stockOf(s), false)!;
  const b = new Board();
  b.add("RB", "R", ["ctl", "b"], T("base resistor", "مقاومة القاعدة"), T(`gives the base about a ${over}th of the LED current: enough to saturate the transistor`, `تعطي القاعدة نحو ${L(`1/${over}`)} من تيار الـLED، وهذا يكفي لتشبع الترانزستور`), { pick: rb, want: rbw });
  b.add("Q1", "NPN", ["c", "b", "gnd"], T("transistor as a switch", "الترانزستور كمفتاح"), T("closed when its base is driven, open when the base is at 0 V", "مغلق عند تغذية قاعدته، ومفتوح عندما تكون القاعدة على 0 V"), { model: tr });
  b.add("D1", "LED", ["x", "c"], LED_NAME[model], T(`drops about ${volt(f)}`, `يهبط عليه نحو ${L(volt(f))}`), { model });
  b.add("RC", "R", ["vcc", "x"], T("LED resistor", "مقاومة الـLED"), T("sets the LED current while the switch is closed", "تحدد تيار الـLED والمفتاح مغلق"), { pick: rc, want });
  return {
    ok: true, kind: s.kind, pieces: b.pieces, roles: b.roles, nets: b.nets([{ name: "ctl" }, { name: "b" }, { name: "c", close: true }, { name: "x" }]), knobs: { ...a.knobs, ...b0.knobs },
    feeds: [{ net: "vcc", jack: a.jack, color: "red" }, { net: "gnd", jack: "ps.gnd", color: "black" }, { net: "ctl", jack: b0.jack, color: "yellow" }],
    leads: { "dmm.v": "c", "dmm.com": "gnd" },
    why: [T("The transistor stands between the LED and ground. A small base current closes it, so a weak output can switch a current ten times as large.", "الترانزستور يقف بين الـLED والأرضي. تيار قاعدة صغير يغلقه، فيستطيع مخرج ضعيف التحكم بتيار أكبر عشر مرات.")],
    laws: [
      { id: "rc", name: T("LED resistor", "مقاومة الـLED"), eq: "R_C = (V_S − V_F − V_{CE,sat}) / I", used: `(${volt(vs)} − ${volt(f)} − ${volt(sat)}) / ${amp(i * trim)}`, gives: ohm(want) },
      { id: "ib", name: T("base current", "تيار القاعدة"), eq: `I_B = I / ${over}`, used: `${amp(i)} / ${over}`, gives: amp(ib) },
      { id: "rb", name: T("largest base resistor", "أكبر مقاومة قاعدة"), eq: "R_B = (V_{ON} − V_{BE}) / I_B", used: `(${volt(von)} − ${volt(vbe)}) / ${amp(ib)}`, gives: ohm(rbw) },
    ],
    assume: [T("To switch OFF, the control cord goes to 0 V. An open cord also turns it off, but picks up noise.", `للإطفاء يوصل سلك التحكم إلى ${L("0 V")}. تركه مفتوحًا يطفئه أيضًا لكنه يلتقط التشويش.`), T(`The control source can give ${amp(ib)}.`, `مصدر التحكم يستطيع إعطاء ${L(amp(ib))}.`), TOLER],
    unsure: [T("How fast it switches: the transistor model has no stored charge.", "سرعة الإبدال: نموذج الترانزستور لا يحسب الشحنة المخزونة."), T("The highest current of your own LED: read its data sheet.", "أقصى تيار للـLED الذي لديك: راجع بياناته.")],
    better: [T("A resistor of about 100 kΩ from the base to ground keeps the switch off when the control cord is open.", `مقاومة نحو ${L("100 kΩ")} من القاعدة إلى الأرضي تبقي المفتاح مطفأً إذا فُصل سلك التحكم.`), T("For motors and relays add a diode across the load against the voltage spike.", "للمحركات والمرحلات أضف دايودًا على الحمل ليحمي من قفزة الجهد.")],
  };
}

const MAKE: Record<DesignKind, (s: Spec, trim: number) => Plan | NoPlan> = { divider, led: ledPlan, lowpass: filter, highpass: filter, zener, half: rectifier, bridge: rectifier, ce: amplifier, switch: switchPlan };
/** `trim` aims the calculation a little above or below the wish, after a simulation has shown its error */
export const makePlan = (s: Spec, trim = 1): Plan | NoPlan => MAKE[s.kind](s, trim);
