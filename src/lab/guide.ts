"use client";
/**
 * The contextual guide: what would be the next useful thing to do, read from the bench as it is.
 * A pure reading of the store, the last solution and the notebook; it changes nothing itself.
 *
 * The reference of a step is compared electrically (points joined or kept apart), so another socket
 * on the same line is as good as the one in the drawing. Causes that the circuit does not prove are
 * worded as likely ones.
 */
import { snapshotOf, useBench, type DmmMode, type Snapshot } from "@/store/bench";
import { fmtEng } from "@/sim/measure";
import type { SimResult } from "@/sim/types";
import type { ScopeFrame } from "@/scope/renderScope";
import { adviseDmm } from "./advice";
import { adviseScope } from "./adviseScope";
import type { Analysis, Target } from "./analysis";
import { circuitsOf } from "./circuits";
import { circuitProgress, colName, done, rowName, tableOf } from "./evaluate";
import { checkStep, dvmRange, jackLabel, missingParts, stepParts } from "./experimentActions";
import { effectiveStep, EXPERIMENT_BY_ID, type ExperimentDef, type StepDef } from "./experiments";
import { getModule } from "./modules";
import { buildCircuit, SOURCE_LIMITS, type BuiltCircuit } from "./netlist";
import type { DmmReading, Readings } from "./simController";
import { partsOf, required } from "./study";
import { ctxOf, withUnit } from "./theory";
import { adjVoltage, fgAmplitudeVpp, fgFrequency } from "./trainer";
import type { DmmId, LeadId, Wire } from "./types";

export type Act =
  | { do: "experiments" | "power" | "repair" | "undo" | "table" | "wave" | "analyze" }
  | { do: "board"; id: string }
  | { do: "fuse"; id: DmmId }
  | { do: "step"; id: number }
  | { do: "remove"; id: string }
  | { do: "wire"; pair: [string, string]; color?: string; kind?: "wire" | "clip" }
  | { do: "lead"; id: LeadId; to: string }
  | { do: "mode"; which: DmmId; mode: DmmMode }
  | { do: "knob"; id: string; v: number }
  | { do: "scope"; ch: 0 | 1; set: Partial<{ on: boolean; coupling: "DC" | "AC" | "GND"; vdiv: number; pos: number }> }
  | { do: "tdiv"; v: number };

export interface Issue {
  /** the same key = the same remark: it is not told again as something new */
  key: string;
  kind: "start" | "stop" | "wrong" | "missing" | "set" | "read" | "next";
  /** one to three remarks, each saying more than the one before */
  say: string[];
  /** what to ring on the screen (CSS selectors), from the second remark on */
  marks: string[];
  /** two points to join: ringed, and at the last remark shown as a cord */
  pair?: [string, string];
  /** the same points in the live schematic */
  points?: Target[];
  /** what the app may do instead of the student, and only when asked; `free`: offered at once */
  act?: Act;
  free?: boolean;
  /** a proposal, not a mistake: it can be skipped */
  soft?: boolean;
}

export interface Live {
  /** the solution belongs to the bench as it stands */
  fresh: boolean;
  built: BuiltCircuit | null;
  result: SimResult | null;
  error: string | null;
  readings: Readings;
  an: Analysis | null;
  frame: ScopeFrame | null;
}

const GND = "tr:ps.gnd";
/** terminals that hold a voltage by themselves */
export const SUPPLY = ["tr:ps.p5", "tr:ps.m5", "tr:ps.p12", "tr:ps.m12", "tr:adj.vp", "tr:adj.vm", "tr:fg.out", "tr:ac.a", "tr:ac.b"];
const NO_LEADS = { "osc.ch1": null, "osc.ch1g": null, "osc.ch2": null, "osc.ch2g": null, "dmm.v": null, "dmm.com": null, "dmm2.v": null, "dmm2.com": null } as Snapshot["leads"];

/* ---------- the reference of a step ---------- */
interface Ref {
  node: (id: string) => number;
  /** joined by the printed lines alone */
  bare: (id: string) => number;
  /** the points that matter in this step */
  used: string[];
}
let refs: { key: string; ref: Ref } | null = null;
export function reference(exp: ExperimentDef, i: number, step: StepDef, module: string): Ref {
  const key = `${exp.id}/${i}`;
  if (refs?.key === key) return refs.ref;
  const base: Snapshot = { ...snapshotOf(useBench.getState()), moduleId: module, wires: [], leads: NO_LEADS, customParts: stepParts(step), damaged: [], fuses: [], hidden: undefined, power: true };
  const wires = (step.wires ?? []).map(([a, b], k): Wire => ({ id: `ref${k}`, a, b, color: "red", kind: "wire" }));
  const own = buildCircuit(base),
    all = buildCircuit({ ...base, wires });
  const used = [...new Set([...wires.flatMap((w) => [w.a, w.b]), ...Object.values(step.leads ?? {}).filter((x): x is string => !!x), ...(step.parts ?? []).flatMap((p) => p.pins)])];
  const ref = { node: all.nodeOf, bare: own.nodeOf, used };
  refs = { key, ref };
  return ref;
}

/** a cord that joins two points which the step keeps apart */
export interface Wrong {
  wire: Wire;
  /** the two points of the step it joins */
  joins: [string, string];
}
export function wrongCords(wires: Wire[], ref: Ref, now: (id: string) => number): Wrong[] {
  const out: Wrong[] = [];
  const points = [...new Set([...ref.used, ...SUPPLY, GND])];
  const groups = new Map<number, Map<number, string>>();
  for (const p of points) {
    const g = groups.get(now(p)) ?? new Map<number, string>();
    if (!g.has(ref.node(p))) g.set(ref.node(p), p);
    groups.set(now(p), g);
  }
  for (const [net, g] of groups) {
    if (g.size < 2) continue;
    const bad = wires.filter((w) => now(w.a) === net && ref.node(w.a) !== ref.node(w.b));
    // the cord whose own two ends are points of the step says most; else the one laid last
    const both = bad.filter((w) => g.has(ref.node(w.a)) && g.has(ref.node(w.b)));
    const wire = both.at(-1) ?? bad.at(-1);
    if (!wire) continue;
    const at = (id: string) => (g.has(ref.node(id)) ? id : undefined);
    const rest = [...g.values()];
    const a = at(wire.a) ?? rest.find((p) => ref.node(p) !== ref.node(wire.b))!;
    const b = at(wire.b) ?? rest.find((p) => ref.node(p) !== ref.node(a))!;
    out.push({ wire, joins: [a, b] });
  }
  return out;
}

/** cords without which a supply would no longer be joined straight to the ground (or to the other supply) */
export function shorting(s: Snapshot, now: (id: string) => number): { wire: Wire; sup: string } | null {
  const pair = [...SUPPLY.filter((x) => x !== "tr:fg.out").map((x) => [x, GND]), ["tr:ps.p12", "tr:ps.m12"], ["tr:ps.p5", "tr:ps.p12"], ["tr:ac.a", "tr:ac.ct"], ["tr:ac.b", "tr:ac.ct"], ["tr:ac.a", "tr:ac.b"]].find(([a, b]) => now(a) === now(b));
  if (!pair) return null;
  const on = s.wires.filter((w) => now(w.a) === now(pair[0]));
  for (const wire of [...on].reverse()) {
    const b = buildCircuit({ ...s, wires: s.wires.filter((w) => w !== wire) });
    if (b.nodeOf(pair[0]) !== b.nodeOf(pair[1])) return { wire, sup: pair[0] };
  }
  return on.length ? { wire: on.at(-1)!, sup: pair[0] } : null;
}

/* ---------- words ---------- */
const L = (s: string) => `\u2066${s}\u2069`;
/** where a socket is, as one would say it; Latin names keep their order in Arabic */
export function spot(id: string, module: string, ar: boolean): string {
  let s = jackLabel(id, module);
  const m = /^block (\w+) · (.*)$/.exec(s);
  if (m) {
    const [, blk, what] = m;
    s = module === "breadboard" ? (ar ? `الثقب ${id.replace("m:bb.", "")}` : `hole ${id.replace("m:bb.", "")}`) : blk === "p" ? (ar ? `${what} على اللوحة` : `${what} of the board`) : ar ? `${what} في القسم ${blk}` : `${what} in block ${blk}`;
  }
  return ar ? s.replace(/[+−±-]?[A-Za-z0-9][\w+−.-]*(?: [A-Za-z0-9][\w+−.-]*)*/g, L) : s;
}
const isLead = (id: string) => !id.includes(":");
const METER: Record<string, [string, string]> = {
  dcv: ["V ⎓ (DC volts)", "V ⎓ (فولتية مستمرة)"],
  acv: ["V ~ (AC volts)", "V ~ (فولتية متناوبة)"],
  dca: ["mA ⎓ (DC current)", "mA ⎓ (تيار مستمر)"],
  aca: ["mA ~ (AC current)", "mA ~ (تيار متناوب)"],
  ohm: ["Ω (resistance)", "Ω (مقاومة)"],
  diode: ["the diode test", "فحص الدايود"],
  off: ["OFF", "OFF"],
};
export const meterName = (m: DmmMode, ar: boolean) => METER[m][ar ? 1 : 0];

/** parts of the board that hang on a point through the printed lines */
function partsAt(id: string, module: string, bare: (id: string) => number): string[] {
  if (isLead(id)) return [];
  const n = bare(id);
  if (n === bare(GND)) return [];
  return [...new Set(getModule(module).parts.filter((p) => p.label && p.pins.some((x) => bare(`m:${x}`) === n)).map((p) => p.label!))].slice(0, 2);
}

/** what a connection is for */
function purpose(pair: [string, string], module: string, ref: Ref, step: StepDef, ar: boolean): { area: string; why: string } {
  const T = (en: string, a: string) => (ar ? a : en);
  const ids = pair.map((x) => (isLead(x) ? ((step.leads as Record<string, string | null>)[x] ?? x) : x));
  const lead = pair.find(isLead) as LeadId | undefined;
  if (lead?.startsWith("osc")) {
    const ch = L(`CH${lead[6]}`);
    return lead.endsWith("g")
      ? { area: T(`The oscilloscope has no reference point on ${ch}.`, `ينقص الراسم نقطة مرجعية على ${ch}.`), why: T("The scope shows the voltage between the probe and its ground clip.", "الراسم يعرض الجهد بين المجس وماسك الأرضي.") }
      : { area: T(`The circuit is wired. ${ch} of the oscilloscope does not see its point yet.`, `الدائرة موصولة، لكن ${ch} في الراسم لا يرى نقطته بعد.`), why: T("The probe shows how the voltage of this point changes with time.", "المجس يعرض كيف تتغير فولتية هذه النقطة مع الزمن.") };
  }
  if (lead) {
    const k = lead.startsWith("dmm2") ? 2 : 1,
      mode = (k === 1 ? step.dmmMode : step.dmm2Mode) ?? "dcv",
      amps = mode === "dca" || mode === "aca";
    return {
      area: amps
        ? T(`Multimeter ${k} is to measure a current here. A lead is still missing.`, `الملتيميتر ${L(String(k))} يقيس تيارًا هنا، وأحد أطرافه ما زال ناقصًا.`)
        : T(`Multimeter ${k} still needs a lead on its point.`, `الملتيميتر ${L(String(k))} ينقصه طرف على نقطته.`),
      why: amps
        ? T("An ammeter is part of the loop: the current goes in at the red lead and out at COM. Without it the circuit stays open here.", "الأميتر جزء من الحلقة: يدخل التيار من الطرف الأحمر ويخرج من COM. من دونه تبقى الدائرة مفتوحة هنا.")
        : mode === "ohm" || mode === "diode"
          ? T("The meter sends its own small current from the red lead to COM, so both must be on the part.", "الجهاز يرسل تيارًا صغيرًا من الطرف الأحمر إلى COM، فيجب أن يكون الطرفان على القطعة.")
          : T("A voltage is always between two points: the meter shows red against COM.", "الجهد دائمًا بين نقطتين: الجهاز يعرض الأحمر بالنسبة إلى COM."),
    };
  }
  const sup = ids.find((x) => SUPPLY.includes(x));
  const vr = ids.find((x) => /^tr:vr\d/.test(x));
  const meter = ids.find((x) => /^tr:(dvm|m\d)\./.test(x));
  const gnd = ids.some((x) => ref.node(x) === ref.node(GND));
  if (sup === "tr:fg.out") return { area: T("The circuit has no input signal yet.", "لا توجد إشارة دخل للدائرة بعد."), why: T("The generator gives the signal that the circuit works on. Its return goes through the common ground.", "المولد يعطي الإشارة التي تعمل عليها الدائرة، ويعود تيارها عبر الأرضي المشترك.") };
  if (sup) return { area: T("The circuit has no supply yet. Which terminal of the trainer feeds it?", "الدائرة بلا مصدر بعد. أي طرف في الجهاز يغذيها؟"), why: T("Every current of this circuit starts from this supply.", "كل تيار في هذه الدائرة يبدأ من هذا المصدر.") };
  if (vr) {
    const n = L(vr.slice(3, 6).toUpperCase());
    return { area: T(`Look at the potentiometer ${n} of the trainer: one of its terminals is not in the circuit.`, `انظر إلى المقاومة المتغيرة ${n} في الجهاز: أحد أطرافها ليس في الدائرة.`), why: T(`With ${n} you set the working point: B is the moving contact, A and C are the ends.`, `بواسطة ${n} تضبط نقطة العمل: ${L("B")} هو الطرف المتحرك و ${L("A")} و ${L("C")} هما الطرفان.`) };
  }
  if (meter) {
    const amps = /^tr:m[24]\./.test(meter);
    return { area: T("A panel meter of the trainer is not connected yet.", "أحد مقاييس لوحة الجهاز غير موصول بعد."), why: amps ? T("It measures a current, so the current must pass through it.", "هو يقيس تيارًا، فيجب أن يمر التيار من خلاله.") : T("It measures a voltage, so it stands across two points beside the circuit.", "هو يقيس جهدًا، فيوضع على نقطتين بالتوازي مع الدائرة.") };
  }
  const [pa, pb] = ids.map((x) => partsAt(x, module, ref.bare));
  const names = (p: string[]) => L(p.join(", "));
  if (gnd) {
    const p = names([...new Set([...pa, ...pb])]);
    return { area: pa.length || pb.length ? T(`Follow the current through ${p}: it has no way back yet.`, `تتبّع التيار عبر ${p}: ليس له طريق عودة بعد.`) : T("The current has no way back to the supply yet.", "ليس للتيار طريق عودة إلى المصدر بعد."), why: T("Without the ground the loop is open and no current flows.", "من دون الأرضي تبقى الحلقة مفتوحة ولا يمر تيار.") };
  }
  if (pa.length && pb.length)
    return { area: T(`There is a gap between ${names(pa)} and ${names(pb)}.`, `توجد فجوة بين ${names(pa)} و ${names(pb)}.`), why: T(`This joins ${names(pa)} to ${names(pb)}, so that they are in one path.`, `هذه الوصلة تجمع ${names(pa)} مع ${names(pb)} في مسار واحد.`) };
  const p = [...pa, ...pb];
  return { area: p.length ? T(`Something is still open beside ${names(p)}.`, `ما زال شيء مفتوحًا قرب ${names(p)}.`) : T("The circuit still has an open place.", "ما زال في الدائرة موضع مفتوح."), why: T("Compare with the drawing: these two points are one line there.", "قارن بالرسم: هاتان النقطتان على خط واحد فيه.") };
}

const sel = (id: string) => (isLead(id) ? `[data-lead="${id}"]` : `[data-jack="${id}"]`);
const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;

/* ---------- the guide ---------- */
export function guideNow(live: Live, skipped: ReadonlySet<string> = new Set()): Issue | "wait" {
  const st = useBench.getState();
  const s = snapshotOf(st);
  const ar = st.lang === "ar";
  const T = (en: string, a: string) => (ar ? a : en);
  const mod = s.moduleId;
  const at = (id: string) => spot(id, mod, ar);
  const net = (jack: string): Target => ({ kind: "net", jack });
  const ok = (i: Issue | null) => (i && !(i.soft && skipped.has(i.key)) ? i : null);
  const undo: Pick<Issue, "act"> = st.past.length ? { act: { do: "undo" } } : {};

  if (live.error)
    return {
      key: `error/${live.error}`,
      kind: "stop",
      say: [
        T("This circuit has no solution that the simulator can stand behind, so the instruments show nothing.", "لا يوجد لهذه الدائرة حل يمكن للمحاكي أن يضمنه، لذلك لا تعرض الأجهزة شيئًا."),
        T("The last change is the likely cause. Look at it first, or take it back.", "آخر تغيير هو السبب المرجّح. راجعه أولًا أو تراجع عنه."),
      ],
      marks: [],
      ...undo,
    };

  const exp = st.experimentId ? EXPERIMENT_BY_ID[st.experimentId] : null;
  const step = exp ? effectiveStep(exp, st.step) : null;
  const board = step?.module ?? exp?.module;
  const built = buildCircuit(s);
  const now = built.nodeOf;
  const limits = [...new Set(live.readings.overload.map((x) => SOURCE_LIMITS[x]?.name ?? x))];
  const limited = live.fresh && limits.length ? T(` ${limits.join(", ")} is at its current limit now.`, ` المصدر ${L(limits.join(", "))} عند حد تياره الآن.`) : "";

  if (exp && step && board && mod !== board)
    return {
      key: `board/${board}`,
      kind: "start",
      say: [T(`This step is built on the board ${getModule(board).code}, and another one is in the trainer.`, `هذه الخطوة تُبنى على اللوحة ${L(getModule(board).code)}، وفي الجهاز لوحة أخرى.`)],
      marks: ["[data-board]"],
      act: { do: "board", id: board },
      free: true,
    };

  /* wrong before missing: it can burn something, and it hides what the rest does */
  const ref = exp && step && board ? reference(exp, st.step, step, board) : null;
  if (ref && step) {
    const wrong = wrongCords(s.wires, ref, now);
    if (wrong.length) {
      const { wire, joins } = wrong[0];
      const sup = joins.find((x) => SUPPLY.includes(x)),
        toGnd = joins.some((x) => ref.node(x) === ref.node(GND));
      const amp = ([["dmm.v", "dmm.com", step.dmmMode], ["dmm2.v", "dmm2.com", step.dmm2Mode]] as const).find(([v, c, m]) => {
        const l = step.leads as Record<string, string | null> | undefined;
        if (m !== "dca" && m !== "aca") return false;
        const [x, y] = [l?.[v], l?.[c]];
        return !!x && !!y && joins.every((j) => ref.node(j) === ref.node(x) || ref.node(j) === ref.node(y));
      });
      // one end may be right: is a connection from that point still missing?
      const open = checkStep(board!, step).pairs.filter(([a, b]) => !isLead(a) && !isLead(b));
      const move = [wire.a, wire.b].flatMap((end, k) => open.flatMap(([a, b]) => (ref.node(end) === ref.node(a) ? [{ keep: end, from: k ? wire.a : wire.b, to: b }] : ref.node(end) === ref.node(b) ? [{ keep: end, from: k ? wire.a : wire.b, to: a }] : [])))[0];
      return {
        key: `wrong/${wire.id}`,
        kind: "wrong",
        say: [
          sup && toGnd
            ? T(`One cord joins a supply straight to the ground: a short circuit.${limited}`, `أحد الأسلاك يصل مصدرًا بالأرضي مباشرة: دائرة قصر.${limited}`)
            : amp
              ? T("One cord goes around the ammeter, so the current passes beside the meter instead of through it.", "أحد الأسلاك يلتف حول الأميتر، فيمر التيار بجانب الجهاز لا من خلاله.")
              : T(`One cord joins two points that are separate in this step.${limited}`, `أحد الأسلاك يجمع نقطتين منفصلتين في هذه الخطوة.${limited}`),
          T(`It is the cord from ${at(wire.a)} to ${at(wire.b)}. In the drawing no line joins ${at(joins[0])} with ${at(joins[1])}.`, `هو السلك من ${at(wire.a)} إلى ${at(wire.b)}. لا يوجد في الرسم خط يجمع ${at(joins[0])} مع ${at(joins[1])}.`),
          move
            ? T(`Its end at ${at(move.keep)} is probably right: from there the step goes to ${at(move.to)}. Take the other end out and move it there.`, `طرفه عند ${at(move.keep)} صحيح على الأرجح: من هناك تتجه الخطوة إلى ${at(move.to)}. اسحب الطرف الآخر وانقله إليها.`)
            : T("Take this cord out, then look at the instruments again.", "أزل هذا السلك ثم انظر إلى الأجهزة من جديد."),
        ],
        marks: [sel(wire.a), sel(wire.b)],
        points: [{ kind: "wire", id: wire.id }],
        act: { do: "remove", id: wire.id },
      };
    }
  }
  // from here on the instruments have a say: they must speak of this bench, not of the one before
  if (!live.fresh) return "wait";
  if (limits.length) {
    const sh = shorting(s, now);
    return {
      key: `limit/${limits.join()}/${sh?.wire.id ?? ""}`,
      kind: "stop",
      say: [
        T(`${limits.join(", ")} is at its current limit: its voltage has collapsed because too much current is drawn.`, `المصدر ${L(limits.join(", "))} عند حد تياره: انخفض جهده لأن التيار المسحوب كبير جدًا.`),
        sh
          ? T(`The cord from ${at(sh.wire.a)} to ${at(sh.wire.b)} closes a path with almost no resistance.`, `السلك من ${at(sh.wire.a)} إلى ${at(sh.wire.b)} يغلق مسارًا بلا مقاومة تُذكر.`)
          : T("Likely causes: a path from the supply to the ground without enough resistance in it, or a control turned too far. Look for the part that gets hot.", "الأسباب المرجّحة: مسار من المصدر إلى الأرضي بلا مقاومة كافية، أو مقبض مُدار أكثر من اللازم. ابحث عن القطعة التي تسخن."),
        T("Switch the power off, take this path apart, and switch on again.", "أطفئ التغذية، وافتح هذا المسار، ثم شغّل من جديد."),
      ],
      marks: sh ? [sel(sh.wire.a), sel(sh.wire.b)] : [],
      points: sh ? [{ kind: "wire", id: sh.wire.id }] : undefined,
      act: sh ? { do: "remove", id: sh.wire.id } : { do: "power" },
    };
  }
  const burnt = s.damaged ?? [];
  if (burnt.length) {
    const ids = burnt.map((d) => d.slice(2));
    const label = ids.map((x) => getModule(mod).parts.find((p) => p.id === x)?.label ?? s.customParts.find((p) => p.id === x)?.label ?? x).join(", ");
    return {
      key: `burnt/${burnt.join()}`,
      kind: "stop",
      say: [
        T(`${label} is burnt and is now an open circuit. A new one burns too if the cause is still there.`, `${L(label)} محترقة وصارت دائرة مفتوحة. والجديدة ستحترق أيضًا إن بقي السبب.`),
        T("Likely causes: more current than its rating, because a series resistor was bridged, a supply was set too high, or the part was in backwards. Correct that, then replace the part.", "الأسباب المرجّحة: تيار أكبر من المقرر لها بسبب تجاوز مقاومة التوالي أو رفع المصدر كثيرًا أو تركيب معكوس. صحّح ذلك ثم استبدل القطعة."),
      ],
      marks: ids.map((x) => `[data-part="${x}"]`),
      points: burnt.map((id) => ({ kind: "part", id })),
      act: { do: "repair" },
    };
  }
  for (const f of s.fuses ?? []) {
    const mode = f === "dmm" ? s.dmmMode : (s.dmm2Mode ?? "dca");
    if (mode !== "dca" && mode !== "aca") continue;
    const n = f === "dmm" ? 1 : 2;
    return {
      key: `fuse/${f}`,
      kind: "stop",
      say: [
        T(`The fuse of multimeter ${n} has blown: no current passes through it, however well it is connected.`, `فيوز الملتيميتر ${L(String(n))} محترق: لا يمر فيه تيار مهما كان توصيله صحيحًا.`),
        T("Most often the ammeter stood straight across a supply. Put it in series with the circuit, then replace the fuse.", "في الغالب كان الأميتر موصولًا مباشرة على مصدر. ضعه على التوالي مع الدائرة ثم استبدل الفيوز."),
      ],
      marks: [`[data-dial="${f}"]`],
      act: { do: "fuse", id: f },
    };
  }

  if (ref && step && exp) {
    const parts = missingParts(step, s.customParts, now);
    if (parts.length) {
      const p = parts[0];
      return {
        key: `part/${p.kind}/${p.pins.join()}`,
        kind: "missing",
        say: [
          T(`A part of this circuit is not on the breadboard yet: ${p.name}.`, `قطعة من هذه الدائرة ليست على لوحة التجارب بعد: ${p.name}.`),
          T(`Take it from the drawer and put it in ${p.pins.map(at).join(", ")}${p.names ? ` (${p.names.join(", ")})` : ""}.`, `خذها من درج القطع وضعها في ${p.pins.map(at).join("، ")}${p.names ? ` (${p.names.join("، ")})` : ""}.`),
        ],
        marks: p.pins.map(sel),
      };
    }
    const { pairs } = checkStep(mod, step);
    const wires = pairs.filter(([a]) => !isLead(a));
    if (wires.length) {
      const [a, b] = wires[0];
      const { area, why } = purpose([a, b], mod, ref, step, ar);
      // a cord that starts right and ends on a socket that is on no line of the step
      const used = new Set([...ref.used, ...SUPPLY, GND].map(ref.node));
      const stray = s.wires.flatMap((w) => ([[w.a, w.b], [w.b, w.a]] as const).flatMap(([x, y]) => (!used.has(ref.node(y)) && ref.bare(y) !== ref.bare(x) ? (ref.node(x) === ref.node(a) ? [{ w, x, y, to: b }] : ref.node(x) === ref.node(b) ? [{ w, x, y, to: a }] : []) : [])))[0];
      const def = step.wires!.find((w) => w[0] === a && w[1] === b);
      if (stray)
        return {
          key: `stray/${stray.w.id}/${a}/${b}`,
          kind: "wrong",
          say: [
            T(`One of your cords starts at the right point but ends on a socket that this circuit does not use.`, "أحد أسلاكك يبدأ من النقطة الصحيحة لكنه ينتهي في مقبس لا تستعمله هذه الدائرة."),
            T(`It ends at ${at(stray.y)}. From ${at(stray.x)} the circuit goes to ${at(stray.to)}. ${why}`, `ينتهي عند ${at(stray.y)}. من ${at(stray.x)} تتجه الدائرة إلى ${at(stray.to)}. ${why}`),
            T("Pull that end out and put it in the marked socket, or let me add the missing cord.", "اسحب ذلك الطرف وضعه في المقبس المحدد، أو دعني أضيف السلك الناقص."),
          ],
          marks: [],
          pair: [a, b],
          points: [net(a), net(b)],
          act: { do: "wire", pair: [a, b], color: def?.[2], kind: def?.[3] },
        };
      return {
        key: `wire/${a}/${b}`,
        kind: "missing",
        say: [area, T(`Connect ${at(a)} to ${at(b)}. ${why}`, `صِل ${at(a)} مع ${at(b)}. ${why}`), T("The dashed line shows where the cord goes. Lay it yourself, or let me do this one.", "الخط المتقطع يبيّن مسار السلك. ضعه بنفسك، أو دعني أضع هذا وحده.")],
        marks: [],
        pair: [a, b],
        points: [net(a), net(b)],
        act: { do: "wire", pair: [a, b], color: def?.[2], kind: def?.[3] },
      };
    }
    if (pairs.length) {
      const [lead, jack] = pairs[0] as [LeadId, string];
      const { area, why } = purpose([lead, jack], mod, ref, step, ar);
      const has = s.leads[lead];
      return {
        key: `lead/${lead}/${jack}`,
        kind: has ? "wrong" : "missing",
        say: [
          has ? T(`The ${at(lead)} is on a point that this step does not measure.`, `${at(lead)} على نقطة لا تقيسها هذه الخطوة.`) : area,
          has ? T(`It is at ${at(has)}; the step wants ${at(jack)}. ${why}`, `هو الآن عند ${at(has)}، والخطوة تريد ${at(jack)}. ${why}`) : T(`Put the ${at(lead)} in ${at(jack)}. ${why}`, `ضع ${at(lead)} في ${at(jack)}. ${why}`),
          T("Tap the lead, then the marked socket. Or let me move this one.", "المس الطرف ثم المقبس المحدد. أو دعني أنقل هذا وحده."),
        ],
        marks: [],
        pair: [lead, jack],
        points: [net(jack)],
        act: { do: "lead", id: lead, to: jack },
      };
    }
    for (const [f, want, have] of [["dmm", step.dmmMode, s.dmmMode], ["dmm2", step.dmm2Mode, s.dmm2Mode ?? "dca"]] as const) {
      if (!want || want === have) continue;
      const n = f === "dmm" ? 1 : 2,
        amps = (m: DmmMode) => m === "dca" || m === "aca";
      return {
        key: `mode/${f}/${want}/${have}`,
        kind: "set",
        say: [
          T(`The leads are right. Look at the dial of multimeter ${n}: does it measure what this step asks for?`, `الأطراف في مكانها. انظر إلى قرص الملتيميتر ${L(String(n))}: هل يقيس ما تطلبه هذه الخطوة؟`),
          T(`It stands on ${meterName(have, ar)}; the step needs ${meterName(want, ar)}.`, `هو على ${meterName(have, ar)}، والخطوة تحتاج ${meterName(want, ar)}.`) +
            (amps(want) && !amps(have)
              ? T(" On the voltage function its 10 MΩ also blocks the current of the loop.", ` وعلى وظيفة الجهد تمنع مقاومته ${L("10 MΩ")} تيار الحلقة أيضًا.`)
              : amps(have) && !amps(want)
                ? T(" On a current function the meter is almost a short circuit between its leads.", " وعلى وظيفة التيار يكون الجهاز شبه قصر بين طرفيه.")
                : ""),
        ],
        marks: [`[data-dial="${f}"]`],
        act: { do: "mode", which: f, mode: want },
      };
    }
    const k = step.knobs ?? {};
    for (const id of ["fg.func", "fg.range"] as const) {
      if (k[id] === undefined || Math.round(k[id]) === Math.round(s.knobs[id] ?? 0) || now("tr:fg.out") < 0) continue;
      const names = id === "fg.func" ? (ar ? ["جيبية", "مثلثية", "مربعة"] : ["sine", "triangle", "square"]) : ["10 Hz", "100 Hz", "1 kHz", "10 kHz"];
      const want = names[Math.round(k[id])];
      return {
        key: `${id}/${k[id]}`,
        kind: "set",
        say: [
          id === "fg.func" ? T("The generator gives another waveform than this step uses.", "المولد يعطي موجة غير التي تستعملها هذه الخطوة.") : T("The generator is on another frequency range than this step uses.", "المولد على مدى تردد غير الذي تستعمله هذه الخطوة."),
          T(`Turn ${id === "fg.func" ? "FUNCTION" : "RANGE"} to ${want}.`, `أدر ${L(id === "fg.func" ? "FUNCTION" : "RANGE")} إلى ${ar && id === "fg.func" ? want : L(want)}.`),
        ],
        marks: [`[data-knob="${id}"]`],
        act: { do: "knob", id, v: k[id] },
      };
    }
  }

  const range = step ? dvmRange(step, s.knobs, live.readings.dvm.v) : null;
  if (range)
    return {
      key: `dvm.rng/${range}`,
      kind: "set",
      say: [
        range === "x.xx"
          ? T("The DC VOLTAGE meter shows one decimal only, which is too coarse here.", "مقياس الفولتية الرقمي يعرض خانة عشرية واحدة فقط، وهذا لا يكفي هنا.")
          : T("The voltage is beyond the range that the DC VOLTAGE meter stands on, so it shows a lone 1.", `الفولتية تتجاوز المدى الذي عليه مقياس الفولتية الرقمي، لذلك يعرض ${L("1")} فقط.`),
        T(`Slide its RANGE switch, beside the display, to ${range}.`, `حرّك مفتاح ${L("RANGE")} بجانب شاشته إلى ${L(range)}.`),
      ],
      marks: ['[data-switch="dvm.rng"]'],
      act: { do: "knob", id: "dvm.rng", v: range === "x.xx" ? 1 : 0 },
    };

  const used = s.wires.length > 0 || s.customParts.length > 0;
  if (!s.power && (used || (exp && !Object.values(step?.leads ?? {}).every((x) => !x))))
    return {
      key: "power",
      kind: "set",
      say: [T("Everything is connected. The trainer is still switched off.", "كل شيء موصول، لكن الجهاز ما زال مطفأً.")],
      marks: ["[data-power]"],
      act: { do: "power" },
      free: true,
    };

  const cs = exp ? circuitsOf(exp) : [];
  const circuit = cs.find((c) => c.idx.includes(st.step));
  const x = exp ? ctxOf(st.results[exp.id], st.resultSources[exp.id], st.work[exp.id]) : null;
  const progress = exp && circuit && x ? circuitProgress(exp, circuit.id, x) : null;

  /* the starting position of the controls, while nothing has been measured yet */
  if (exp && step?.knobs && progress && progress.have === 0)
    for (const [id, v] of Object.entries(step.knobs)) {
      const cur = s.knobs[id] ?? 0;
      if (near(cur, v, 0.02) || id === "fg.func" || id === "fg.range" || id === "dvm.rng") continue;
      const name = id === "fg.amp" ? "AMPLITUDE" : id === "fg.freq" ? "FREQUENCY" : id === "adj.v" ? "ADJUST POWER" : id.toUpperCase();
      const val = (p: number) => (id === "fg.amp" ? `${fgAmplitudeVpp(p).toFixed(2)} Vpp` : id === "fg.freq" ? fmtEng(fgFrequency(s.knobs["fg.range"] ?? 2, p), "Hz") : id === "adj.v" ? `±${adjVoltage(p).toFixed(1)} V` : `${Math.round(p * 100)} %`);
      const i = ok({
        key: `knob/${exp.id}/${st.step}/${id}`,
        kind: "set",
        soft: true,
        say: [
          T(`The circuit is complete. Before you measure, set ${name}.`, `الدائرة مكتملة. قبل القياس اضبط ${L(name)}.`),
          T(`A good starting position is ${val(v)}; it is at ${val(cur)} now. From there vary it as the table asks.`, `موضع بداية مناسب هو ${L(val(v))}، وهو الآن على ${L(val(cur))}. ومن هناك غيّره كما يطلب الجدول.`),
        ],
        marks: [`[data-knob="${id}"]`],
        act: { do: "knob", id, v },
      });
      if (i) return i;
    }

  /* what the instruments say about themselves */
  if (live.an && live.built)
    for (const which of ["dmm", "dmm2"] as const) {
      const r: DmmReading = live.readings[which];
      if (!s.leads[`${which}.v`] && !s.leads[`${which}.com`]) continue;
      const bad = adviseDmm(live.an, which, r).find((q) => q.tone === "bad");
      if (!bad) continue;
      const n = which === "dmm" ? 1 : 2;
      const i = ok({
        key: `dmm/${which}/${bad.id}/${s.leads[`${which}.v`]}/${s.leads[`${which}.com`]}`,
        kind: "read",
        soft: true,
        say: [T(`Multimeter ${n} shows ${r.text} ${r.unit}, but this number does not mean what it seems to.`, `الملتيميتر ${L(String(n))} يعرض ${L(`${r.text} ${r.unit}`)}، لكن هذا الرقم لا يعني ما يبدو.`), ar ? bad.ar : bad.en],
        marks: [`[data-dial="${which}"]`, sel(`${which}.v`), sel(`${which}.com`)],
      });
      if (i) return i;
    }
  const wantCh = step?.scope?.ch;
  if (live.frame && live.result)
    for (const r of adviseScope(live.frame, s.scope, live.result, wantCh)) {
      if (r.tone === "info" && !r.act) continue;
      const i = ok({ key: `scope/${r.id}/${exp?.id ?? ""}/${st.step}`, kind: "read", soft: true, say: [ar ? r.hint.ar : r.hint.en, ar ? r.ar : r.en], marks: ["[data-scope]"], act: r.act });
      if (i) return i;
    }

  if (!exp || !x || !progress || !circuit)
    return {
      key: "none",
      kind: "start",
      say: [used ? T("Nothing on this bench speaks against your circuit. Open an experiment, and I can compare it with its steps.", "لا شيء على الطاولة يدل على خطأ في دائرتك. افتح تجربة لأتمكن من مقارنتها بخطواتها.") : T("Choose an experiment first. I then follow its steps with you.", "اختر تجربة أولًا، ثم أتابع خطواتها معك.")],
      marks: ['[data-tour="experiments"]'],
      act: { do: "experiments" },
      free: true,
    };

  /* the circuit is right: what is to be read, then where to go on */
  if (!done(progress)) {
    if (progress.waveOnly)
      return {
        key: `wave/${exp.id}/${circuit.id}`,
        kind: "next",
        say: [T("The circuit works. Look at the waveform on the oscilloscope and record it.", "الدائرة تعمل. انظر إلى الموجة على الراسم وسجّلها.")],
        marks: ["[data-scope]"],
        act: { do: "wave" },
        free: true,
      };
    for (const p of partsOf(exp, circuit.id)) {
      const t = tableOf(exp, p.table);
      for (const r of p.rows)
        for (let c = 0; c < t.cols.length; c++) {
          if (!required(t.id, r, c, circuit.id) || x.raw(t.id, r, c).trim()) continue;
          const col = withUnit(t.id, c, colName(t, c, ar)),
            row = rowName(t, r, ar);
          const pos = circuit.idx.indexOf(st.step),
            more = pos >= 0 && pos < circuit.idx.length - 1;
          return {
            key: `cell/${t.id}/${r}/${c}`,
            kind: "next",
            say: [
              T(`The circuit is as the step wants it. Next empty place in the table: ${col}, row “${row}”.`, `الدائرة كما تريدها الخطوة. أول خانة فارغة في الجدول: ${ar ? L(col) : col}، الصف «${row}».`),
              more
                ? T("Record what can be read from this circuit, then go to the next step of the circuit for the rest.", "سجّل ما يمكن قراءته من هذه الدائرة، ثم انتقل إلى الخطوة التالية من الدائرة لإكمال الباقي.")
                : T("Set the condition of the row, wait for the reading to settle, and record it with “Read” or type it.", "اضبط شرط الصف، وانتظر حتى تستقر القراءة، ثم سجّلها بزر «اقرأ» أو اكتبها."),
            ],
            marks: ['[data-dial="dmm"]', '[data-dial="dmm2"]'],
            act: { do: "table" },
            free: true,
          };
        }
    }
  }
  const nextC = [...cs.slice(cs.indexOf(circuit) + 1), ...cs.slice(0, cs.indexOf(circuit))].find((c) => !done(circuitProgress(exp, c.id, x)));
  if (nextC)
    return {
      key: `circuit/${nextC.id}`,
      kind: "next",
      say: [T(`This circuit has all its results. The next one is: ${nextC.title.en}.`, `اكتملت نتائج هذه الدائرة. التالية: ${nextC.title.ar}.`)],
      marks: [],
      act: { do: "step", id: nextC.idx[0] },
      free: true,
    };
  return {
    key: `analyze/${exp.id}`,
    kind: "next",
    say: [T("All results of this experiment are in. Compare them with theory and explain the differences.", "كل نتائج هذه التجربة مسجلة. قارنها بالنظرية وفسّر الفروق.")],
    marks: [],
    act: { do: "analyze" },
    free: true,
  };
}
