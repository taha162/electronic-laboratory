"use client";
import { useBench, newId, snapshotOf, DEFAULT_SCOPE, type ScopeSettings } from "@/store/bench";
import type { CustomPart, LeadId, Wire } from "./types";
import type { StepDef } from "./experiments";
import { buildCircuit } from "./netlist";
import { getModule } from "./modules";
import { TRAINER_JACKS } from "./trainer";

/** Apply a step's reference set-up to the bench ("show me"). */
export function applyStep(module: string, step: StepDef) {
  const s = useBench.getState();
  if (s.moduleId !== module) s.setModule(module);
  const patch: Partial<ReturnType<typeof useBench.getState>> = {};
  if (step.wires) {
    patch.wires = step.wires.map(
      ([a, b, color, kind]): Wire => ({ id: newId("w"), a, b, color: color ?? "red", kind: kind ?? "wire" }),
    );
  }
  if (step.leads) patch.leads = { ...useBench.getState().leads, ...(step.leads as Record<LeadId, string | null>) };
  if (step.knobs) patch.knobs = { ...useBench.getState().knobs, ...step.knobs };
  if (step.dmmMode) patch.dmmMode = step.dmmMode;
  if (step.dmm2Mode) patch.dmm2Mode = step.dmm2Mode;
  if (step.parts) patch.customParts = stepParts(step);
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
  useBench.getState().applySnapshot({ ...patch, power: true, damaged: [], fuses: [] });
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

/** a socket described the way a student reads it on the board, in the app's language */
function jackLabel(id: string, module: string): string {
  const ar = useBench.getState().lang === "ar";
  if (id.startsWith("tr:")) {
    const j = TRAINER_JACKS.find((x) => `tr:${x.id}` === id);
    const sec = id.split(":")[1].split(".")[0];
    const names: Record<string, [string, string]> = {
      fg: ["Generator", "المولد"],
      ps: ["DC supply", "مجهز القدرة"],
      adj: ["Adjust power", "ADJUST POWER"],
      ac: ["AC source", "مصدر AC"],
      dvm: ["DC meter", "مقياس الفولتية الرقمي"],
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
    return `${n ? n[ar ? 1 : 0] : sec} ${j?.label ?? ""}`.trim();
  }
  if (id.startsWith("m:")) {
    const m = getModule(module);
    const local = id.slice(2);
    const j = m.jacks.find((x) => x.id === local);
    const blk = local.split(".")[0];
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

/** Electrically compare the bench with the step's reference connections. */
export function checkStep(module: string, step: StepDef): CheckResult {
  const s = useBench.getState();
  const ar = s.lang === "ar";
  if (s.moduleId !== module) return { ok: false, missing: [`${ar ? "اللوحة" : "module"} ${getModule(module).code}`], pairs: [] };
  const built = buildCircuit(snapshotOf(s));
  const missing: string[] = [];
  const pairs: [string, string][] = [];
  // each loose part of the step must sit between the same points (either way round for R, C, L)
  const placed = s.customParts as CustomPart[];
  for (const p of step.parts ?? []) {
    const want = p.pins.map((x) => built.nodeOf(x));
    const sym = p.kind === "R" || p.kind === "C" || p.kind === "L";
    const same = (q: CustomPart) => {
      if (q.kind !== p.kind || q.gpins.length !== want.length) return false;
      const got = q.gpins.map((x) => built.nodeOf(x));
      if (got.every((n, k) => n === want[k])) return true;
      return sym && got[0] === want[1] && got[1] === want[0];
    };
    if (!placed.some(same)) {
      const n = PART_NAMES[p.kind] ?? [p.kind, p.kind];
      missing.push(`${n[ar ? 1 : 0]} ${p.text ?? ""}: ${p.pins.map((x) => x.replace(/^m:bb\./, "")).join(" → ")}`.replace(/  +/, " "));
    }
  }
  for (const [a, b] of step.wires ?? []) {
    if (built.nodeOf(a) !== built.nodeOf(b)) {
      missing.push(`${jackLabel(a, module)} ↔ ${jackLabel(b, module)}`);
      pairs.push([a, b]);
    }
  }
  for (const [lead, jack] of Object.entries(step.leads ?? {})) {
    if (!jack) continue;
    if (built.nodeOf(lead) !== built.nodeOf(jack)) {
      missing.push(`${jackLabel(lead, module)} → ${jackLabel(jack, module)}`);
      pairs.push([lead, jack]);
    }
  }
  // correct wiring around a burnt part still cannot give the step's results
  for (const id of s.damaged ?? []) {
    const own = id.slice(2);
    const p = getModule(module).parts.find((q) => q.id === own) ?? s.customParts.find((q) => q.id === own);
    const n = p?.label ?? own;
    missing.push(ar ? `${n} محترقة: اضغط «استبدال»` : `${n} is burnt out: press Replace`);
  }
  // a meter with a blown fuse reads no current however well it is wired
  for (const f of s.fuses ?? []) if (["dca", "aca"].includes((f === "dmm" ? s.dmmMode : s.dmm2Mode) ?? "dca")) missing.push(ar ? `فيوز الملتيميتر ${f === "dmm" ? 1 : 2} محترق: استبدله` : `the fuse of multimeter ${f === "dmm" ? 1 : 2} has blown: replace it`);
  if (step.dmmMode && s.dmmMode !== step.dmmMode) missing.push(`${ar ? "وظيفة الملتيميتر 1" : "multimeter 1 function"}: ${step.dmmMode.toUpperCase()}`);
  if (step.dmm2Mode && (s.dmm2Mode ?? "dca") !== step.dmm2Mode) missing.push(`${ar ? "وظيفة الملتيميتر 2" : "multimeter 2 function"}: ${step.dmm2Mode.toUpperCase()}`);
  return { ok: missing.length === 0, missing, pairs };
}

export { jackLabel };
