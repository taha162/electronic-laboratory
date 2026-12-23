/**
 * Does the circuit do what was asked? It is simulated by the bench's own engine, at the working
 * points the specification names, and its parts are compared with their limits. The same check runs
 * on a proposal before it is placed and on the bench after any change: it knows the circuit only by
 * its parts, cords and named points, never by how it was made.
 */
import { Analysis, type Net, type PartInfo } from "@/lab/analysis";
import { circuitVersion } from "@/lab/circuitVersion";
import type { L10n } from "@/lab/experiments";
import { getModule } from "@/lab/modules";
import { AC_VRMS, buildCircuit, SOURCE_LIMITS, type BuiltCircuit } from "@/lab/netlist";
import { inStock } from "@/lab/stock";
import { heatOf } from "@/lab/thermal";
import { fgDialFor } from "@/lab/trainer";
import type { CustomPart } from "@/lab/types";
import { si } from "@/lab/units";
import { buildWhatIf, type Changes } from "@/lab/changed";
import { modelFits } from "@/sim/models";
import type { SimResult } from "@/sim/types";
import type { Snapshot } from "@/store/saved";
import { supplyFor, tdivFor, VRRM } from "./make";
import { L, type Spec } from "./spec";

/** answers with the solved circuit, or null when it has no solution (or the answer is no longer wanted) */
export type Solve = (key: string, build: () => BuiltCircuit) => Promise<{ r: SimResult; b: BuiltCircuit } | null>;

export interface Goal {
  id: string;
  name: L10n;
  unit: string;
  /** what was found; two values when several working points differ. null = could not be measured */
  got: [number, number] | null;
  want?: number;
  min?: number;
  max?: number;
  ok: boolean;
}
export interface Issue {
  id: string;
  /** true = the circuit does not pass; false = worth knowing */
  bad: boolean;
  text: L10n;
  /** the parts it is about, as ids on the bench */
  parts: string[];
}
export interface Report {
  /** the circuit this was found for */
  version: string;
  /** every requirement met, no fault, every run solved */
  ok: boolean;
  goals: Goal[];
  issues: Issue[];
  /** the working points that were simulated */
  runs: L10n[];
}

const T = (en: string, ar: string): L10n => ({ en, ar });
/** limits of the parts beyond power: the figures of the data sheets named in docs/SIMULATOR.md */
export const BJT_MAX: Record<string, { vceo: number; ic: number; vebo: number }> = {
  "2N3904": { vceo: 40, ic: 0.2, vebo: 6 },
  C1815: { vceo: 50, ic: 0.15, vebo: 5 },
};
const LED_VR = 5;

/** ids of the parts that fill a role: R1, or R1a and R1b, or their copies in a trial with tolerances */
export const roleParts = (parts: CustomPart[], role: string) => parts.filter((p) => new RegExp(`^${role}[a-f]?(~\\d+)?$`).test(p.id));

class Bench {
  runs: L10n[] = [];
  issues = new Map<string, Issue>();
  constructor(
    readonly s: Snapshot,
    readonly at: Record<string, string>,
    readonly spec: Spec,
    private readonly solve: Solve,
    private readonly deep: boolean,
  ) {}
  num(id: string) {
    return this.spec.v[id] as number;
  }
  issue(id: string, bad: boolean, text: L10n, parts: string[] = []) {
    const old = this.issues.get(id);
    if (!old || (bad && !old.bad)) this.issues.set(id, { id, bad, text, parts });
  }
  async run(name: L10n, o: { changes?: Changes; snap?: (s: Snapshot) => Snapshot; tdiv?: number; quiet?: boolean } = {}): Promise<Analysis | null> {
    let s = o.snap ? o.snap(this.s) : this.s;
    if (o.tdiv) s = { ...s, scope: { ...s.scope, tdiv: o.tdiv } };
    if (!o.quiet) this.runs.push(name);
    const key = `design|${circuitVersion(s)}|${s.scope.tdiv}|${JSON.stringify(Object.entries(o.changes ?? {}).sort())}`;
    const y = await this.solve(key, () => (o.changes ? buildWhatIf(s, o.changes) : buildCircuit(s)));
    if (!y || !y.r.ok) {
      this.issue("solve", true, T(`The simulation found no solution (${name.en}).`, `لم تجد المحاكاة حلًا (${name.ar}).`));
      return null;
    }
    if (y.r.settled === false) this.issue("settle", true, T(`The circuit had not settled when the calculation ended (${name.en}), so its values cannot be relied on.`, `لم تستقر الدائرة قبل نهاية الحساب (${name.ar})، فلا يُعتمد على قيمها.`));
    const an = new Analysis(y.b, y.r);
    if (this.deep) this.limits(an, name);
    return an;
  }
  net(an: Analysis, point: string): Net | null {
    const h = this.at[point];
    return h ? an.netOf(h) : null;
  }
  volts(an: Analysis | null, a: string, b = "gnd") {
    const x = an && this.net(an, a),
      y = an && this.net(an, b);
    return x && y ? an.between(x, y) : null;
  }
  /** current through a role: the sum over its parallel parts, or that of its first part in a chain */
  current(an: Analysis | null, role: string) {
    if (!an) return null;
    const ps = roleParts(this.s.customParts, role).map((p) => an.parts.get(`u.${p.id}`)).filter((p): p is PartInfo => !!p);
    if (!ps.length) return null;
    const first = ps[0].pins[0].net;
    const side = ps.filter((p) => p.pins[0].net === first);
    const all = side.map((p) => an.current(p.pins[0].into));
    return { mean: all.reduce((s, c) => s + c.mean, 0), max: all.reduce((s, c) => s + c.max, 0) };
  }

  /** what the parts stand, at this working point */
  private limits(an: Analysis, run: L10n) {
    for (const p of an.parts.values()) {
      const lim = SOURCE_LIMITS[p.id]?.lim;
      if (lim && p.pins.length) {
        const c = an.current(p.pins[0].into);
        if (Math.max(Math.abs(c.min), Math.abs(c.max)) > lim * 0.98) this.issue(`lim:${p.id}`, true, T(`The supply ${SOURCE_LIMITS[p.id].name} is at its current limit of ${si(lim, "A")} (${run.en}): look for a short circuit.`, `المصدر ${L(SOURCE_LIMITS[p.id].name)} عند حد تياره ${L(si(lim, "A"))} (${run.ar}): ابحث عن قصر.`));
      }
      if (!p.onBoard) continue;
      const def = p.def as CustomPart,
        id = def.id,
        name = L(p.label);
      const heat = heatOf(def),
        w = an.power(p);
      if (heat && w !== null && w > heat.rating * 0.8) this.issue(`heat:${id}`, w > heat.rating, T(`${p.label} takes ${si(w, "W")} (${run.en}); it stands ${si(heat.rating, "W")}.`, `${name} يستهلك ${L(si(w, "W"))} (${run.ar})، وحدّه ${L(si(heat.rating, "W"))}.`), [id]);
      const nets = p.pins.map((q) => an.nets.get(q.net)!);
      const over = (what: L10n, v: number | undefined, max: number) => {
        if (v !== undefined && v > max * 0.8) this.issue(`volt:${id}`, v > max, T(`${p.label}: ${what.en} reaches ${si(v, "V")} (${run.en}); the limit is ${max} V.`, `${name}: ${what.ar} يصل إلى ${L(si(v, "V"))} (${run.ar})، والحد ${L(`${max} V`)}.`), [id]);
      };
      const rev = T("the reverse voltage", "الجهد العكسي");
      if (def.kind === "D" || def.kind === "LED") over(rev, an.between(nets[1], nets[0])?.max, def.kind === "LED" ? LED_VR : (VRRM[def.model ?? "1N4148"] ?? 100));
      const q = def.kind === "NPN" ? BJT_MAX[def.model ?? "2N3904"] : undefined;
      if (q) {
        over(T("the collector-emitter voltage", "جهد المجمع–الباعث"), an.between(nets[0], nets[2])?.max, q.vceo);
        over(T("the reverse voltage of the base", "الجهد العكسي للقاعدة"), an.between(nets[2], nets[1])?.max, q.vebo);
        const ic = an.current(p.pins[0].into).max;
        if (ic > q.ic * 0.8) this.issue(`ic:${id}`, ic > q.ic, T(`${p.label}: the collector current reaches ${si(ic, "A")} (${run.en}); the limit is ${si(q.ic, "A")}.`, `${name}: تيار المجمع يصل إلى ${L(si(ic, "A"))} (${run.ar})، والحد ${L(si(q.ic, "A"))}.`), [id]);
      }
      if (def.kind === "CP") {
        const v = an.between(nets[0], nets[1]);
        if (v && v.min < -0.5) this.issue(`pol:${id}`, true, T(`${p.label} is the wrong way round: its + leg is ${si(-v.min, "V")} below the other.`, `${name} مقلوب: طرفه ${L("+")} أخفض من الآخر بمقدار ${L(si(-v.min, "V"))}.`), [id]);
      }
    }
  }

  /** what can be said without knowing the purpose: parts, legs, cords, supplies */
  build(an: Analysis) {
    const s = this.s,
      mod = getModule(s.moduleId);
    const holes = new Set(mod.jacks.map((j) => `m:${j.id}`));
    if (!s.power) this.issue("power", true, T("The trainer is switched off.", "الجهاز مطفأ."));
    for (const p of s.customParts) {
      const n = p.label ?? p.id;
      if (!modelFits(p.kind, p.model) || !p.gpins.every((g) => holes.has(g))) this.issue(`part:${p.id}`, true, T(`${n} is not a part the simulator knows, or it does not stand on the board.`, `${L(n)} ليس قطعة يعرفها المحاكي، أو ليس على اللوحة.`), [p.id]);
      else if (!inStock(p.kind, p.value, p.model)) this.issue(`stock:${p.id}`, false, T(`${n}: this value is not in the drawer.`, `${L(n)}: هذه القيمة غير موجودة في الدرج.`), [p.id]);
      const i = an.parts.get(`u.${p.id}`);
      const say = (en: string, ar: string, bad = true) => this.issue(`state:${p.id}`, bad, T(`${n} ${en}`, `${L(n)} ${ar}`), [p.id]);
      if (i?.state === "burnt") say("is burnt out. Replace it.", "محترق. استبدله.");
      else if (i?.state === "short") say("has both legs on the same point, so it does nothing.", "طرفاه على النقطة نفسها، فلا يعمل شيئًا.");
      else if (i?.state === "open") say("has a leg that leads nowhere.", "له طرف غير موصول بشيء.");
      else if (i?.state === "unpowered") say("gets no supply.", "لا تصله التغذية.");
    }
    const src = (Object.entries({ "ps.p5": "+5V", "ps.m5": "−5V", "ps.p12": "+12V", "ps.m12": "−12V", "adj.vp": "V+", "adj.vm": "V−", "fg.out": "FG", "ac.a": "9V~", "ac.b": "9V~" }) as [string, string][])
      .map(([j, name]) => ({ name, net: an.netOf(`tr:${j}`), j }))
      .filter((x) => x.net && s.wires.some((w) => w.a === `tr:${x.j}` || w.b === `tr:${x.j}`));
    src.forEach((a, i) => {
      if (a.net!.state === "ground" && !a.j.startsWith("ac.")) this.issue(`gnd:${a.j}`, true, T(`${a.name} is joined straight to ground.`, `${L(a.name)} موصول مباشرة بالأرضي.`));
      for (const b of src.slice(i + 1)) if (a.net === b.net) this.issue(`join:${a.j}`, true, T(`${a.name} and ${b.name} are joined to each other.`, `${L(a.name)} و${L(b.name)} موصولان ببعضهما.`));
    });
    for (const w of s.wires) {
      const n = an.netOf(w.a);
      const other = s.wires.filter((x) => x !== w);
      const lone = (h: string) => {
        const strip = this.strip(h);
        return h.startsWith("m:") && !s.customParts.some((p) => p.gpins.some((g) => this.strip(g) === strip)) && !other.some((x) => this.strip(x.a) === strip || this.strip(x.b) === strip) && !Object.values(s.leads).some((l) => l && this.strip(l) === strip);
      };
      if (n && (this.strip(w.a) === this.strip(w.b) || lone(w.a) || lone(w.b))) this.issue(`cord:${w.id}`, false, T("A cord joins nothing new.", "سلك لا يصل شيئًا جديدًا."));
    }
  }
  /** the group of holes a hole belongs to: a rail, or the upper or lower half of a column */
  private strip(h: string): string {
    const m = /^m:bb\.(t[pn]|b[pn]|[a-j])(\d*)$/.exec(h);
    return !m ? h : m[1].length === 2 ? m[1] : `${m[1] <= "e" ? "u" : "l"}${m[2]}`;
  }
  /** the cord that brings a supply to a point of the circuit */
  feedOf(point: string) {
    const h = this.at[point] && this.strip(this.at[point]);
    return this.s.wires.find((w) => (w.a.startsWith("tr:") && this.strip(w.b) === h) || (w.b.startsWith("tr:") && this.strip(w.a) === h));
  }
}

/** a goal from the values found at several working points */
function goal(id: string, name: L10n, unit: string, vals: (number | null | undefined)[], lim: { want?: number; min?: number; max?: number }): Goal {
  const good = vals.every((v) => v !== null && v !== undefined && Number.isFinite(v)) && vals.length > 0;
  const got = good ? ([Math.min(...(vals as number[])), Math.max(...(vals as number[]))] as [number, number]) : null;
  // a thousandth of slack: the solver's rounding is no fault of the circuit
  const ok = !!got && (lim.min === undefined || got[0] >= lim.min - Math.abs(lim.min) * 1e-3) && (lim.max === undefined || got[1] <= lim.max + Math.abs(lim.max) * 1e-3);
  return { id, name, unit, got, ...lim, ok };
}
const around = (x: number, tol: number) => ({ want: x, min: x * (1 - tol), max: x * (1 + tol) });
const pp = (s: { min: number; max: number } | null) => (s ? s.max - s.min : null);
const NOMINAL = T("as specified: every source as set, every part at its printed value", "كما في المواصفات: كل مصدر على قيمته المضبوطة وكل قطعة بقيمتها المطبوعة");

const without = (role: string) => (s: Snapshot): Snapshot => {
  const gone = new Set(roleParts(s.customParts, role));
  return { ...s, customParts: s.customParts.filter((p) => !gone.has(p)) };
};

type Goals = (b: Bench, first: Analysis | null) => Promise<Goal[]>;
/** the same circuit with its supply at the ends of the named range */
async function corners(b: Bench): Promise<{ lo: Changes; hi: Changes } | null> {
  const [vs, dv] = [b.num("vs"), b.num("vary")];
  if (!dv) return null;
  const src = `v:src.${supplyFor(vs).jack}`;
  return { lo: { [src]: vs * (1 - dv) }, hi: { [src]: vs * (1 + dv) } };
}
const lowest = T("supply at its lowest", "المصدر في أدناه"),
  highest = T("supply at its highest", "المصدر في أعلاه");

const divider: Goals = async (b, an) => {
  const c = await corners(b);
  const runs = [an, ...(c ? [await b.run(lowest, { changes: c.lo }), await b.run(highest, { changes: c.hi })] : [])];
  return [
    goal("vo", T("Output voltage", "جهد الخرج"), "V", runs.map((r) => b.volts(r, "out")?.mean), around(b.num("vo"), b.num("tol"))),
    goal("is", T("Current from the supply", "التيار من المصدر"), "A", runs.map((r) => b.current(r, "R1")?.mean), { max: b.num("imax") }),
  ];
};
const led: Goals = async (b, an) => {
  const c = await corners(b);
  const runs = [an, ...(c ? [await b.run(lowest, { changes: c.lo }), await b.run(highest, { changes: c.hi })] : [])];
  return [goal("i", T("LED current", "تيار الـLED"), "A", runs.map((r) => b.current(r, "D1")?.mean), around(b.num("i"), b.num("tol")))];
};
/** the generator set to another frequency */
const tuned = (f: number): Changes => ({ "knob:fg.range": fgDialFor(f).range, "knob:fg.freq": fgDialFor(f).dial });
const at = (f: number) => T(`at ${si(f, "Hz")}`, `عند ${L(si(f, "Hz"))}`);
const filter: Goals = async (b) => {
  const low = b.spec.kind === "lowpass",
    fc = b.num("fc"),
    tol = b.num("tol");
  const gain = async (f: number) => {
    const an = await b.run(at(f), { changes: tuned(f), tdiv: tdivFor(f) });
    const [i, o] = [pp(b.volts(an, "in")), pp(b.volts(an, "out"))];
    return i && o !== null && i > 0.01 ? o / i : null;
  };
  const pass = Math.min(Math.max(low ? fc / 20 : fc * 20, 10), 100e3),
    stop = Math.min(Math.max(low ? fc * 10 : fc / 10, 10), 100e3);
  const g0 = await gain(pass),
    gs = await gain(stop);
  // the cut-off is searched for with the simulator itself: the formula only says where to look next
  let f = fc,
    found: number | null = null,
    lo = 10,
    hi = 100e3;
  for (let k = 0; g0 && k < 8; k++) {
    const g = await gain(f);
    if (g === null) break;
    const x = g / g0;
    if (Math.abs(x * Math.SQRT2 - 1) < 0.001) {
      found = f;
      break;
    }
    if (x > Math.SQRT1_2 === low) lo = f;
    else hi = f;
    if (x >= 0.9999 || x <= 1e-3) f = Math.sqrt(lo * hi);
    else {
      const r = Math.sqrt(1 / (x * x) - 1);
      f = low ? f / r : f * r;
      if (!(f > lo && f < hi)) f = Math.sqrt(lo * hi);
    }
  }
  return [
    goal("fc", T("Cut-off frequency (−3 dB)", `تردد القطع (${L("−3 dB")})`), "Hz", [found], around(fc, tol)),
    goal("g0", T(`Share of the signal that passes at ${si(pass, "Hz")}`, `الجزء المار من الإشارة عند ${L(si(pass, "Hz"))}`), "%", [g0 && g0 * 100], { min: 88 }),
    goal("gs", T(`Share that still passes at ${si(stop, "Hz")}`, `ما يبقى منها عند ${L(si(stop, "Hz"))}`), "%", [gs && g0 && (gs / g0) * 100], { max: Math.max(12, (120 * Math.min(fc, stop)) / Math.max(fc, stop)) }),
  ];
};
const zener: Goals = async (b, full) => {
  const c = await corners(b);
  const low = c ? await b.run(T("supply at its lowest, full load", "المصدر في أدناه والحمل كامل"), { changes: c.lo }) : full,
    high = c ? await b.run(T("supply at its highest, full load", "المصدر في أعلاه والحمل كامل"), { changes: c.hi }) : full,
    open = await b.run(c ? T("supply at its highest, no load", "المصدر في أعلاه وبلا حمل") : T("no load", "بلا حمل"), { snap: without("RL"), changes: c?.hi });
  const v = [...new Set([full, low, high, open])].map((r) => b.volts(r, "out")?.mean);
  const iz = b.current(low, "D1"),
    il = b.current(full, "RL");
  return [
    goal("vo", T("Output voltage", "جهد الخرج"), "V", v, around(b.num("vo"), b.num("tol"))),
    goal("iz", T("Smallest Zener current", "أقل تيار في الزينر"), "A", [iz && -iz.mean], { min: b.num("iz") }),
    goal("il", T("Load current", "تيار الحمل"), "A", [il?.mean], around(b.num("i"), 0.1)),
  ];
};
const rectifier: Goals = async (b, an) => {
  const v = b.volts(an, "out"),
    i = b.current(an, "RL"),
    vo = b.num("vo");
  return [
    goal("vo", T("Output voltage, mean", "متوسط جهد الخرج"), "V", [v?.mean], vo ? { min: vo } : { min: 1 }),
    goal("rip", T("Ripple (peak to peak)", "التموج (من القمة إلى القمة)"), "V", [pp(v)], { max: b.num("rip") }),
    goal("il", T("Load current", "تيار الحمل"), "A", [i?.mean], around(b.num("i"), 0.1)),
  ];
};
const amplifier: Goals = async (b, an) => {
  const flow = b.num("flow"),
    gain = b.num("gain"),
    swing = b.num("swing");
  const vce = an && (() => {
    const q = roleParts(b.s.customParts, "Q1").map((p) => an.parts.get(`u.${p.id}`))[0];
    return q ? an.between(an.nets.get(q.pins[0].net)!, an.nets.get(q.pins[2].net)!) : null;
  })();
  const low = await b.run(at(flow), { changes: tuned(flow), tdiv: tdivFor(flow) });
  const g = (r: Analysis | null) => {
    const [i, o] = [pp(b.volts(r, "in")), pp(b.volts(r, "out"))];
    return i && o !== null && i > 1e-4 ? o / i : null;
  };
  const [g1, g2] = [g(an), g(low)];
  const o = b.volts(an, "out");
  if (o && pp(o)! > 0) {
    const up = o.max - o.mean,
      down = o.mean - o.min,
      uneven = Math.abs(up - down) / Math.max(up, down);
    if (uneven > 0.1) b.issue("uneven", false, T(`The two half-waves of the output differ by ${(uneven * 100).toFixed(0)} %: the signal is distorted. A smaller signal or more emitter resistance without capacitor helps.`, `نصفا موجة الخرج يختلفان بنسبة ${L(`${(uneven * 100).toFixed(0)} %`)}: الإشارة مشوهة. إشارة أصغر أو مقاومة باعث أكبر من دون متسعة تقلل ذلك.`));
  }
  return [
    goal("av", T("Voltage gain at 1 kHz", `كسب الجهد عند ${L("1 kHz")}`), "×", [g1], around(gain, b.num("tol"))),
    goal("low", T(`Gain at ${si(flow, "Hz")}, share of it`, `نسبة الكسب الباقية عند ${L(si(flow, "Hz"))}`), "%", [g1 && g2 && (g2 / g1) * 100], { min: 70.7 }),
    goal("swing", T("Output signal (peak to peak)", "إشارة الخرج (من القمة إلى القمة)"), "V", [pp(o)], { want: swing, min: swing * (1 - Math.max(b.num("tol"), 0.2)) }),
    goal("vce", T("Smallest collector-emitter voltage", "أقل جهد بين المجمع والباعث"), "V", [vce?.min], { min: 0.3 }),
  ];
};
const transistorSwitch: Goals = async (b, on) => {
  const cord = b.feedOf("ctl");
  const off = cord && (await b.run(T("control at 0 V", `جهد التحكم ${L("0 V")}`), { snap: (s) => ({ ...s, wires: s.wires.map((w) => (w.id === cord.id ? { ...w, ...(w.a.startsWith("tr:") ? { a: "tr:ps.gnd" } : { b: "tr:ps.gnd" }) } : w)) }) }));
  if (!cord) b.issue("ctl", true, T("The control cord from the trainer to the base resistor is missing.", "سلك التحكم من الجهاز إلى مقاومة القاعدة مفقود."));
  return [
    goal("i", T("LED current when ON", "تيار الـLED عند التشغيل"), "A", [b.current(on, "D1")?.mean], around(b.num("i"), b.num("tol"))),
    goal("sat", T("Voltage left across the transistor", "الجهد المتبقي على الترانزستور"), "V", [b.volts(on, "c")?.mean], { max: 0.3 }),
    goal("off", T("LED current when OFF", "تيار الـLED عند الإطفاء"), "A", [off ? b.current(off, "D1")?.mean : null], { max: 10e-6 }),
  ];
};
const GOALS: Record<Spec["kind"], Goals> = { divider, led, lowpass: filter, highpass: filter, zener, half: rectifier, bridge: rectifier, ce: amplifier, switch: transistorSwitch };

/** the supply the specification counts on, against the one that is there */
function supplies(b: Bench, an: Analysis) {
  const said = b.spec.v.vs as number | undefined;
  if (said !== undefined) {
    const v = b.volts(an, "vcc")?.mean;
    if (v === undefined || v < said * 0.3) b.issue("vs", true, T("No supply voltage reaches the circuit.", "لا يصل جهد التغذية إلى الدائرة."));
    else if (Math.abs(v / said - 1) > 0.03) b.issue("vs", false, T(`The supply gives ${si(v, "V")}; the specification says ${said} V.`, `المصدر يعطي ${L(si(v, "V"))}، والمواصفات تقول ${L(`${said} V`)}.`));
  }
  const von = b.spec.v.von as number | undefined;
  const c = von === undefined ? undefined : b.volts(an, "ctl")?.mean;
  if (von && c !== undefined && Math.abs(c / von - 1) > 0.03) b.issue("von", false, T(`The control voltage is ${si(c, "V")}; the specification says ${von} V.`, `جهد التحكم ${L(si(c, "V"))}، والمواصفات تقول ${L(`${von} V`)}.`));
  if (b.spec.v.ac !== undefined) {
    const want = AC_VRMS * (b.spec.v.ac === "18" ? 2 : 1),
      got = b.spec.kind === "bridge" ? b.volts(an, "a", "b") : b.volts(an, "a");
    if (!got || Math.abs(got.rms / want - 1) > 0.15) b.issue("vs", !got, T(got ? `The AC source gives ${si(got.rms, "V")} RMS; the specification says ${want} V.` : "The AC source is not connected.", got ? `مصدر التيار المتناوب يعطي ${L(`${si(got.rms, "V")} RMS`)}، والمواصفات تقول ${L(`${want} V`)}.` : "مصدر التيار المتناوب غير موصول."));
  }
}

/** simulate the circuit and compare it with the specification */
export async function checkDesign(s: Snapshot, spec: Spec, points: Record<string, string>, solve: Solve): Promise<Report> {
  const b = new Bench(s, points, spec, solve, true);
  const an = await b.run(NOMINAL);
  let goals: Goal[] = [];
  if (an) {
    b.build(an);
    supplies(b, an);
    goals = await GOALS[spec.kind](b, an);
  }
  const issues = [...b.issues.values()].sort((x, y) => +y.bad - +x.bad);
  return { version: circuitVersion(s), ok: goals.length > 0 && goals.every((g) => g.ok) && !issues.some((i) => i.bad), goals, issues, runs: b.runs };
}

/**
 * The first requirement in `n` builds from real parts: each value off its print within the tolerance
 * of Real Lab mode. Returns the lowest and highest value found, and how many builds met it.
 */
export async function tryBuilds(s: Snapshot, spec: Spec, points: Record<string, string>, solve: Solve, n = 6): Promise<{ goal: Goal; met: number; n: number } | null> {
  const all: Goal[] = [];
  for (let k = 1; k <= n; k++) {
    const real: Snapshot = { ...s, labMode: "real", customParts: s.customParts.map((p) => ({ ...p, id: `${p.id}~${k}` })) };
    const b = new Bench(real, points, spec, solve, false);
    const an = await b.run(NOMINAL);
    const g = an && (await GOALS[spec.kind](b, an))[0];
    if (!g?.got) return null;
    all.push(g);
  }
  const got: [number, number] = [Math.min(...all.map((g) => g.got![0])), Math.max(...all.map((g) => g.got![1]))];
  return { goal: { ...all[0], got, ok: all.every((g) => g.ok) }, met: all.filter((g) => g.ok).length, n };
}
