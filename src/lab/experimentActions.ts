"use client";
import { useBench, newId, snapshotOf, DEFAULT_LEADS, DEFAULT_SCOPE, type ScopeSettings, type Snapshot } from "@/store/bench";
import { refusal } from "@/assign/rules";
import type { CustomPart, LeadId, Wire } from "./types";
import type { StepDef, StepPart } from "./experiments";
import { buildCircuit } from "./netlist";
import { useSim } from "./simController";
import { getModule } from "./modules";
import { TRAINER_JACKS } from "./trainer";

/**
 * What the RANGE switch of the DC VOLTAGE meter should stand on for what it measures now, null when it is right:
 * at one decimal a diode's curve is a vertical line, and from 10 V up the x.xx range shows nothing.
 */
export function dvmRange(step: StepDef, knobs: Record<string, number>, volts: number): "x.xx" | "xx.x" | null {
  if (!step.wires?.some((w) => w.includes("tr:dvm.v"))) return null;
  const fine = (knobs["dvm.rng"] ?? 0) > 0.5,
    fits = Math.abs(volts) < 9.995;
  if (!fine && fits && step.knobs?.["dvm.rng"] === 1) return "x.xx";
  return fine && Math.abs(volts) >= 9.995 ? "xx.x" : null;
}

const same = (w: { a: string; b: string }, a: string, b: string) => (w.a === a && w.b === b) || (w.a === b && w.b === a);
/** cords and loose parts of the student's own that "Show me" would take off the table */
export function ownWork(module: string, step: StepDef) {
  const s = useBench.getState();
  const wires = s.wires.filter((w) => w.by !== "app" && !step.wires?.some(([a, b]) => same(w, a, b)));
  const parts = step.parts ? (s.customParts as CustomPart[]).filter((p) => !/^S\d+$/.test(p.id)) : [];
  // another board takes its own cords with it, whatever the step says
  return { wires: step.wires || s.moduleId !== module ? wires.length : 0, parts: parts.length };
}

export interface Shown {
  added: number;
  removed: number;
  /** of the removed ones, the student's own */
  own: number;
  parts: number;
  leads: number;
}
/** what changed on the table between two benches, for the line under "Show me" */
export function difference(p: Pick<Snapshot, "wires" | "leads" | "customParts">, q: Pick<Snapshot, "wires" | "leads" | "customParts">): Shown {
  const gone = p.wires.filter((w) => !q.wires.some((x) => same(x, w.a, w.b)));
  const pins = (x: CustomPart) => `${x.kind}/${x.gpins.join()}`;
  const had = p.customParts.map(pins),
    has = q.customParts.map(pins);
  return {
    added: q.wires.filter((w) => !p.wires.some((x) => same(x, w.a, w.b))).length,
    removed: gone.length,
    own: gone.filter((w) => w.by !== "app").length,
    parts: has.filter((x) => !had.includes(x)).length,
    leads: (Object.keys(q.leads) as LeadId[]).filter((l) => q.leads[l] && q.leads[l] !== p.leads[l]).length,
  };
}

/** Apply a step's reference set-up to the bench ("show me"). `keep`: only add what is missing, leaving the student's cords. */
export function applyStep(module: string, step: StepDef, keep = false) {
  const s = useBench.getState();
  if (s.moduleId !== module) s.setModule(module);
  const patch: Partial<ReturnType<typeof useBench.getState>> = {};
  if (step.wires) {
    patch.wires = step.wires.map(
      ([a, b, color, kind]): Wire => ({ id: newId("w"), a, b, color: color ?? "red", kind: kind ?? "wire", by: "app" }),
    );
    // a cord that is already there stays the student's; with `keep` every other one stays too
    const had = useBench.getState().wires;
    patch.wires = patch.wires.map((w) => had.find((x) => same(x, w.a, w.b)) ?? w);
    if (keep) {
      const { nodeOf } = buildCircuit(snapshotOf(useBench.getState()));
      patch.wires = [...had, ...patch.wires.filter((w) => !had.includes(w) && nodeOf(w.a) !== nodeOf(w.b))];
    }
  }
  if (step.leads) patch.leads = { ...useBench.getState().leads, ...(step.leads as Record<LeadId, string | null>) };
  // sources an assignment keeps as they are stay
  if (step.knobs) patch.knobs = { ...useBench.getState().knobs, ...Object.fromEntries(Object.entries(step.knobs).filter(([id]) => !refusal(s, { k: "knob", id }))) };
  if (step.dmmMode) patch.dmmMode = step.dmmMode;
  if (step.dmm2Mode) patch.dmm2Mode = step.dmm2Mode;
  if (step.parts) {
    const all = stepParts(step),
      placed = useBench.getState().customParts as CustomPart[];
    const missing = keep ? missingParts(step, placed, buildCircuit(snapshotOf(useBench.getState())).nodeOf).map((p) => p.pins.join()) : [];
    patch.customParts = keep ? [...placed.filter((p) => !all.some((q) => q.id === p.id && missing.includes(q.pins.join()))), ...all.filter((p) => missing.includes(p.pins.join()))] : all;
  }
  if (step.scope) {
    // start from the default screen so nothing is left over from another step or experiment
    const sc = useBench.getState().scope;
    const d = DEFAULT_SCOPE;
    const ch = step.scope.ch;
    patch.scope = {
      ...sc,
      tdiv: step.scope.tdiv ?? d.tdiv,
      hpos: 0,
      trig: { ...sc.trig, src: d.trig.src, level: d.trig.level },
      ch: [
        { ...sc.ch[0], on: true, vdiv: d.ch[0].vdiv, coupling: d.ch[0].coupling, pos: 0, ...ch?.[0] },
        { ...sc.ch[1], on: true, vdiv: d.ch[1].vdiv, coupling: d.ch[1].coupling, pos: 0, ...ch?.[1] },
      ] as ScopeSettings["ch"],
      run: true,
    };
  }
  // the reference set-up is made with working parts
  useBench.getState().applySnapshot({ ...patch, power: true, damaged: [], fuses: [] }, s);
}

/** one line of a step's list put in place by the app; whatever else is on the bench stays as it is */
export function applyLine(step: StepDef, line: { id: string; kind: string; pair?: [string, string] }) {
  const s = useBench.getState();
  const patch: Partial<ReturnType<typeof useBench.getState>> = {};
  const [, key, at] = line.id.split("/");
  if (line.kind === "wire") {
    const [a, b] = line.pair!;
    const w = step.wires?.find((q) => q[0] === a && q[1] === b);
    patch.wires = [...s.wires, { id: newId("w"), a, b, color: w?.[2] ?? "red", kind: w?.[3] ?? "wire", by: "app" }];
  } else if (line.kind === "lead") patch.leads = { ...s.leads, [key]: at };
  else if (line.id.startsWith("wrong/")) patch.wires = s.wires.filter((w) => w.id !== key);
  else if (line.kind === "part") {
    const part = stepParts(step)[Number(key)];
    patch.customParts = [...(s.customParts as CustomPart[]).filter((p) => p.id !== part.id && p.pins.join() !== part.pins.join()), part];
  } else if (line.kind === "mode") {
    if (key === "dmm") patch.dmmMode = step.dmmMode;
    else patch.dmm2Mode = step.dmm2Mode;
  } else if (line.kind === "knob") {
    const no = refusal(s, { k: "knob", id: key });
    if (no) return s.notify(no[s.lang]);
    patch.knobs = { ...s.knobs, [key]: key === "dvm.rng" ? ((s.knobs[key] ?? 0) > 0.5 ? 0 : 1) : step.knobs![key] };
  } else return;
  s.applySnapshot(patch, s);
}

/** the loose parts of a step as bench parts */
export function stepParts(step: StepDef): CustomPart[] {
  return (step.parts ?? []).map((p, k) => ({ id: `S${k + 1}`, kind: p.kind, value: p.value, model: p.model, text: p.text, label: p.text, pins: p.pins, gpins: p.pins }));
}

const PART_NAMES: Record<string, [string, string]> = {
  R: ["resistor", "مقاومة"],
  C: ["capacitor", "متسعة"],
  CP: ["electrolytic", "متسعة كيميائية"],
  L: ["inductor", "ملف"],
  D: ["diode", "دايود"],
  Z: ["Zener", "زينر"],
  LED: ["LED", "LED"],
  NPN: ["NPN", "NPN"],
  PNP: ["PNP", "PNP"],
  NJF: ["JFET", "JFET"],
};

export interface CheckResult {
  ok: boolean;
  missing: string[];
  /** missing connections as socket pairs (lead ids for instrument leads) */
  pairs: [string, string][];
  /** loose parts that are not in their place */
  parts: { pins: string[] }[];
  /** burnt parts and blown fuses */
  repairs: string[];
}

const PIN_NAMES: Record<string, { en: string[]; ar: string[] }> = {
  D: { en: ["anode", "cathode"], ar: ["الأنود", "الكاثود"] },
  Z: { en: ["anode", "cathode"], ar: ["الأنود", "الكاثود"] },
  LED: { en: ["anode", "cathode"], ar: ["الأنود", "الكاثود"] },
  CP: { en: ["+", "−"], ar: ["+", "−"] },
  NPN: { en: ["collector", "base", "emitter"], ar: ["الجامع", "القاعدة", "الباعث"] },
  PNP: { en: ["collector", "base", "emitter"], ar: ["الجامع", "القاعدة", "الباعث"] },
  NJF: { en: ["drain", "gate", "source"], ar: ["المصرف", "البوابة", "المصدر"] },
  NMOS: { en: ["drain", "gate", "source"], ar: ["المصرف", "البوابة", "المصدر"] },
  POT: { en: ["A", "B", "C"], ar: ["A", "B", "C"] },
};

const ROW_NAMES: Record<string, string> = { v12: "+12V", m12: "−12V", v5: "+5V", m5: "−5V", vp: "V+", vm: "V−", gnd: "GND" };

/** the board itself joins these two sockets: for the circuit they are one point */
export function boardJoins(a: string, b: string) {
  const { nodeOf } = buildCircuit({ ...snapshotOf(useBench.getState()), wires: [], leads: DEFAULT_LEADS, customParts: [], hidden: undefined });
  return nodeOf(a) === nodeOf(b);
}

/** a lead of an instrument as it is marked there */
export const leadName = (l: string) => ({ "osc.ch1": "CH1", "osc.ch2": "CH2", "osc.ch1g": "CH1 ⏚", "osc.ch2g": "CH2 ⏚", "dmm.v": "DMM 1 V/Ω", "dmm.com": "DMM 1 COM", "dmm2.v": "DMM 2 V/Ω", "dmm2.com": "DMM 2 COM" })[l] ?? l;

const numbered = new Map<string, Map<string, string>>();
/**
 * A socket described the way a student reads it on the board, in the app's language. No two sockets on the table
 * share a name: those that would are numbered in reading order, row by row.
 */
function jackLabel(id: string, module: string): string {
  const ar = useBench.getState().lang === "ar";
  if (!/^(tr|m):/.test(id)) return plainLabel(id, module, ar);
  const key = `${id.startsWith("m:") ? module : "tr"} ${ar}`;
  let names = numbered.get(key);
  if (!names) {
    const all = id.startsWith("m:") ? getModule(module).jacks.map((j) => ({ ...j, id: `m:${j.id}` })) : TRAINER_JACKS.map((j) => ({ ...j, id: `tr:${j.id}` }));
    // sockets of one row are drawn a hair apart in height
    const sorted = all.filter((j) => !("hidden" in j && j.hidden)).sort((a, b) => Math.round(a.y / 4) - Math.round(b.y / 4) || a.x - b.x);
    const same = new Map<string, string[]>();
    for (const j of sorted) {
      const n = plainLabel(j.id, module, ar);
      same.set(n, [...(same.get(n) ?? []), j.id]);
    }
    names = new Map();
    for (const [n, ids] of same) ids.forEach((x, k) => names!.set(x, ids.length === 1 ? n : /(socket|المقبس) (near|on|قرب|على)/.test(n) ? n.replace(/(socket|المقبس) (?=near|on|قرب|على)/, `$1 ${k + 1} `) : `${n} (${k + 1})`));
    numbered.set(key, names);
  }
  return names.get(id) ?? plainLabel(id, module, ar);
}
function plainLabel(id: string, module: string, ar: boolean): string {
  if (id.startsWith("tr:")) {
    const j = TRAINER_JACKS.find((x) => `tr:${x.id}` === id);
    const sec = id.split(":")[1].split(".")[0];
    const names: Record<string, [string, string]> = {
      fg: ["Generator", "المولد"],
      ps: ["DC supply", "مجهز القدرة"],
      adj: ["Adjust power", "ADJUST POWER"],
      ac: ["AC source", "مصدر AC"],
      dvm: ["DC VOLTAGE meter", "مقياس الفولتية الرقمي"],
      vr1: ["VR1", "VR1"],
      vr2: ["VR2", "VR2"],
      vr3: ["VR3", "VR3"],
      vr4: ["VR4", "VR4"],
      m1: ["DC V meter", "مقياس الفولتية المستمرة"],
      m2: ["DC mA meter", "مقياس التيار المستمر"],
      m3: ["AC V meter", "مقياس الفولتية المتناوبة"],
      m4: ["AC mA meter", "مقياس التيار المتناوب"],
      spk: ["Speaker", "السماعة"],
    };
    const n = names[sec];
    // the red meter's own name stands on its first socket; its sockets are told apart as its display tells its two functions
    if (sec === "dvm") return `${n[ar ? 1 : 0]} · ${{ v: "V", a: "mA", com: "COM" }[id.split(".")[1]] ?? ""}`;
    return `${n ? n[ar ? 1 : 0] : sec} ${j?.label ?? ""}`.trim();
  }
  if (id.startsWith("m:")) {
    const m = getModule(module);
    const local = id.slice(2);
    const j = m.jacks.find((x) => x.id === local);
    const [blk, pin] = local.split(".");
    // the free board: its strips are numbered along the top, and lettered a to j
    if (blk === "bb") {
      const hole = /^([a-j])(\d+)$/.exec(pin);
      if (hole) return ar ? `العمود ${hole[2]} · الثقب ${hole[1]}` : `column ${hole[2]} · hole ${hole[1]}`;
      const rail = /^([tb])([pn])(\d*)$/.exec(pin);
      if (rail) {
        const s = rail[2] === "p" ? "+" : "−";
        return (ar ? `خط ${s} ${rail[1] === "t" ? "العلوي" : "السفلي"}` : `${rail[1] === "t" ? "top" : "bottom"} ${s} rail`) + (rail[3] ? ` · ${rail[3]}` : "");
      }
    }
    // the row of supply sockets has no letter of its own on the board
    if (blk === "p") return `${ar ? "صف التغذية" : "supply row"} · ${ROW_NAMES[pin] ?? j?.label ?? pin}`;
    let what = j?.label;
    if (!what) {
      // an unlabelled socket: name the part it belongs to, or the part it sits beside
      const p = m.parts.find((q) => q.pins.includes(local) && q.label);
      if (p) {
        const k = p.pins.indexOf(local);
        const pin = PIN_NAMES[p.kind]?.[ar ? "ar" : "en"][k];
        what = pin ? (ar ? `${pin} ${p.label}` : `${p.label} ${pin}`) : ar ? `طرف ${p.label}` : `${p.label} end`;
      } else if (j) {
        // a rail or row: the trace it sits on leads to earth or to a labelled socket
        const ids = m.traces.filter((t) => t.includes(local)).flat().filter((x): x is string => typeof x === "string");
        const labelled = ids.map((x) => m.jacks.find((y) => y.id === x)).find((y) => y?.label && !y.hidden);
        let best: { d: number; label: string } | null = null;
        for (const q of m.parts) {
          if (!q.label) continue;
          for (const pid of q.pins) {
            const pj = m.jacks.find((x) => x.id === pid);
            if (!pj) continue;
            const d = Math.hypot(pj.x - j.x, pj.y - j.y);
            if (!best || d < best.d) best = { d, label: q.label };
          }
        }
        if (ids.some((x) => m.earth?.includes(x))) what = ar ? "خط الأرضي" : "GND rail";
        else if (labelled?.label) what = ar ? `المقبس على خط ${labelled.label}` : `socket on the ${labelled.label} line`;
        else what = best ? (ar ? `المقبس قرب ${best.label}` : `socket near ${best.label}`) : ar ? "مقبس" : "socket";
      } else what = ar ? "مقبس" : "socket";
    }
    return `block ${blk} · ${what}`;
  }
  const leadNames: Record<string, [string, string]> = {
    "osc.ch1": ["CH1 probe", "مجس CH1"],
    "osc.ch2": ["CH2 probe", "مجس CH2"],
    "osc.ch1g": ["CH1 ground clip", "ماسك أرضي CH1"],
    "osc.ch2g": ["CH2 ground clip", "ماسك أرضي CH2"],
    "dmm.v": ["multimeter 1 red lead", "الطرف الأحمر للملتيميتر 1"],
    "dmm.com": ["multimeter 1 COM lead", "طرف COM للملتيميتر 1"],
    "dmm2.v": ["multimeter 2 red lead", "الطرف الأحمر للملتيميتر 2"],
    "dmm2.com": ["multimeter 2 COM lead", "طرف COM للملتيميتر 2"],
  };
  const l = leadNames[id];
  return l ? l[ar ? 1 : 0] : id;
}

const partName = (p: { kind: string; text?: string }, ar: boolean) => `${(PART_NAMES[p.kind] ?? [p.kind, p.kind])[ar ? 1 : 0]} ${p.text ?? ""}`.trim();
/** a loose part and its holes, as one line */
export const partLine = (p: { name: string; pins: string[] }, to: string) => `${p.name}: ${p.pins.map((x) => x.replace(/^m:bb\./, "")).join(` ${to} `)}`;
export const partText = (p: StepPart, ar: boolean) => partLine({ name: partName(p, ar), pins: p.pins }, ar ? "←" : "→");

/** loose parts of the step that do not sit between their points yet (either way round for R, C, L) */
export function missingParts(step: StepDef, placed: CustomPart[], nodeOf: (id: string) => number) {
  const ar = useBench.getState().lang === "ar";
  return (step.parts ?? [])
    .filter((p) => {
      const want = p.pins.map(nodeOf);
      const sym = p.kind === "R" || p.kind === "C" || p.kind === "L";
      return !placed.some((q) => {
        if (q.kind !== p.kind || q.gpins.length !== want.length) return false;
        const got = q.gpins.map(nodeOf);
        return got.every((n, k) => n === want[k]) || (sym && got[0] === want[1] && got[1] === want[0]);
      });
    })
    .map((p) => ({ kind: p.kind, pins: p.pins, name: partName(p, ar), names: PIN_NAMES[p.kind]?.[ar ? "ar" : "en"] }));
}

/** Electrically compare the bench with the step's reference connections. */
export function checkStep(module: string, step: StepDef): CheckResult {
  const s = useBench.getState();
  const ar = s.lang === "ar";
  if (s.moduleId !== module) return { ok: false, missing: [`${ar ? "اللوحة" : "module"} ${getModule(module).code}`], pairs: [], parts: [], repairs: [] };
  const built = buildCircuit(snapshotOf(s));
  const to = ar ? "←" : "→";
  const missing: string[] = [];
  const pairs: [string, string][] = [];
  const parts = missingParts(step, s.customParts as CustomPart[], built.nodeOf);
  for (const p of parts) missing.push(partLine(p, to));
  for (const [a, b] of step.wires ?? []) {
    if (built.nodeOf(a) !== built.nodeOf(b)) {
      missing.push(`${jackLabel(a, module)} ↔ ${jackLabel(b, module)}`);
      pairs.push([a, b]);
    }
  }
  for (const [lead, jack] of Object.entries(step.leads ?? {})) {
    if (!jack) continue;
    if (built.nodeOf(lead) !== built.nodeOf(jack)) {
      missing.push(`${jackLabel(lead, module)} ${to} ${jackLabel(jack, module)}`);
      pairs.push([lead, jack]);
    }
  }
  const repairs: string[] = [];
  // correct wiring around a burnt part still cannot give the step's results
  for (const id of s.damaged ?? []) {
    const own = id.slice(2);
    const p = getModule(module).parts.find((q) => q.id === own) ?? s.customParts.find((q) => q.id === own);
    const n = p?.label ?? own;
    repairs.push(ar ? `${n} محترقة: اضغط «استبدال»` : `${n} is burnt out: press Replace`);
  }
  // a meter with a blown fuse reads no current however well it is wired
  for (const f of s.fuses ?? []) if (["dca", "aca"].includes((f === "dmm" ? s.dmmMode : s.dmm2Mode) ?? "dca")) repairs.push(ar ? `فيوز الملتيميتر ${f === "dmm" ? 1 : 2} محترق: استبدله` : `the fuse of multimeter ${f === "dmm" ? 1 : 2} has blown: replace it`);
  missing.push(...repairs);
  if (step.dmmMode && s.dmmMode !== step.dmmMode) missing.push(`${ar ? "وظيفة الملتيميتر 1" : "multimeter 1 function"}: ${step.dmmMode.toUpperCase()}`);
  if (step.dmm2Mode && (s.dmm2Mode ?? "dca") !== step.dmm2Mode) missing.push(`${ar ? "وظيفة الملتيميتر 2" : "multimeter 2 function"}: ${step.dmm2Mode.toUpperCase()}`);
  const range = dvmRange(step, s.knobs, useSim.getState().readings.dvm.v);
  if (range) missing.push(ar ? `مفتاح RANGE في مقياس الفولتية الرقمي: ${range}` : `RANGE switch of the DC VOLTAGE meter: ${range}`);
  return { ok: missing.length === 0, missing, pairs, parts, repairs };
}

export { jackLabel };
