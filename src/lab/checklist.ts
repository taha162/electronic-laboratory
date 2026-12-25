"use client";
/**
 * A step as a list of single things to do, made from the step's own data. What is done is read from
 * the bench (checkStep), so a line ticks itself however the student got there.
 */
import { snapshotOf, type BenchState } from "@/store/bench";
import { fmtEng } from "@/sim/measure";
import { checkStep, dvmRange, jackLabel, partText, type CheckResult } from "./experimentActions";
import { meterName, reference, wrongCords } from "./guide";
import type { ExperimentDef, StepDef } from "./experiments";
import { getModule } from "./modules";
import { buildCircuit } from "./netlist";
import type { WireColor } from "./types";
import { adjVoltage, fgAmplitudeVpp, fgFrequency } from "./trainer";

export type TaskKind = "fix" | "board" | "part" | "wire" | "lead" | "mode" | "knob";
export interface Task {
  id: string;
  kind: TaskKind;
  /** the line of the list */
  text: string;
  done: boolean;
  /** where it is on the bench, in the order the hand goes there (CSS selectors) */
  at: string[];
  /** two points to join, their names, and the colour of what joins them */
  pair?: [string, string];
  names?: [string, string];
  color?: WireColor;
}

const isLead = (id: string) => !id.includes(":");
const sel = (id: string) => (isLead(id) ? `[data-lead="${id}"]` : `[data-jack="${id}"]`);
const near = (a: number, b: number) => Math.abs(a - b) <= 0.03;

/** the knobs that belong to what the step wires: a generator that is not connected needs no setting */
function usedKnobs(step: StepDef) {
  const ends = [...(step.wires ?? []).flatMap(([a, b]) => [a, b]), ...Object.values(step.leads ?? {})];
  const has = (p: string) => ends.some((e) => e?.startsWith(p));
  return Object.entries(step.knobs ?? {}).filter(([id]) => (id.startsWith("fg.") ? has("tr:fg.") : id === "dvm.rng" ? has("tr:dvm.") : id === "adj.v" ? has("tr:adj.") : has(`tr:${id}.`)));
}

/**
 * `reached`: starting positions already set once; the control is then turned further on purpose.
 * `volts`: what the DC VOLTAGE meter measures now, for its range.
 */
export function checklist(exp: ExperimentDef, i: number, step: StepDef, s: BenchState, volts: number, reached: ReadonlySet<string> = new Set(), had?: CheckResult): Task[] {
  const ar = s.lang === "ar";
  const T = (en: string, a: string) => (ar ? a : en);
  const module = step.module ?? exp.module;
  const name = (id: string) => jackLabel(id, module);
  const to = ar ? "←" : "→";
  const here = s.moduleId === module;
  const found = had ?? checkStep(module, step);
  const out: Task[] = [];
  out.push({ id: "board", kind: "board", text: `${T("Board", "اللوحة")}: ${getModule(module).name[s.lang]}`, done: here, at: ["[data-board]"] });
  const open = (a: string, b: string) => !here || found.pairs.some((p) => p[0] === a && p[1] === b);
  if (here) {
    const now = buildCircuit(snapshotOf(s)).nodeOf;
    for (const { wire } of wrongCords(s.wires, reference(exp, i, step, module), now)) out.push({ id: `wrong/${wire.id}`, kind: "fix", text: T(`Take out: ${name(wire.a)} ↔ ${name(wire.b)}`, `أزل السلك: ${name(wire.a)} ↔ ${name(wire.b)}`), done: false, at: [sel(wire.a), sel(wire.b)] });
    for (const t of found.repairs) out.push({ id: `repair/${t}`, kind: "fix", text: t, done: false, at: [] });
  }
  (step.parts ?? []).forEach((p, k) => {
    const lost = !here ? true : found.parts.some((q) => q.pins.join() === p.pins.join());
    out.push({ id: `part/${k}`, kind: "part", text: partText(p, ar), done: !lost, at: p.pins.map(sel) });
  });
  for (const [a, b, color] of step.wires ?? []) out.push({ id: `wire/${a}/${b}`, kind: "wire", text: `${name(a)} ↔ ${name(b)}`, done: !open(a, b), at: [sel(a), sel(b)], pair: [a, b], names: [name(a), name(b)], color: color ?? "red" });
  for (const [l, j] of Object.entries(step.leads ?? {})) if (j) out.push({ id: `lead/${l}/${j}`, kind: "lead", text: `${name(l)} ${to} ${name(j)}`, done: !open(l, j), at: [sel(l), sel(j)], pair: [l, j], names: [name(l), name(j)], color: /com|gnd|\.g/.test(l) ? "black" : l.startsWith("ch2") ? "blue" : l.startsWith("ch1") ? "yellow" : "red" });
  for (const [f, want, have] of [["dmm", step.dmmMode, s.dmmMode], ["dmm2", step.dmm2Mode, s.dmm2Mode ?? "dca"]] as const)
    if (want && Object.entries(step.leads ?? {}).some(([l, j]) => j && l.startsWith(`${f}.`)))
      out.push({ id: `mode/${f}`, kind: "mode", text: `${T("multimeter", "الملتيميتر")} ${f === "dmm" ? 1 : 2}: ${meterName(want, ar)}`, done: want === have, at: [`[data-dial="${f}"]`] });
  for (const [id, v] of usedKnobs(step)) {
    const cur = s.knobs[id] ?? 0;
    const line = (text: string, done: boolean, at = `[data-knob="${id}"]`) => out.push({ id: `knob/${id}`, kind: "knob", text, done, at: [at] });
    const start = (what: string) => T(`${what} to start with`, `${what} في البداية`);
    const got = near(cur, v) || reached.has(id);
    if (id === "fg.func") line(`FUNCTION: ${(ar ? ["جيبية", "مثلثية", "مربعة"] : ["sine", "triangle", "square"])[Math.round(v)]}`, Math.round(cur) === Math.round(v));
    else if (id === "fg.range") line(`RANGE: ${["10 Hz", "100 Hz", "1 kHz", "10 kHz"][Math.round(v)]}`, Math.round(cur) === Math.round(v));
    else if (id === "dvm.rng") {
      const want = dvmRange(step, s.knobs, volts) ?? (cur > 0.5 ? "x.xx" : "xx.x");
      line(`${T("RANGE switch of the DC VOLTAGE meter", "مفتاح RANGE في مقياس الفولتية الرقمي")}: ${want}`, dvmRange(step, s.knobs, volts) === null, '[data-switch="dvm.rng"]');
    } else if (id === "fg.amp") line(start(`AMPLITUDE: ${fgAmplitudeVpp(v).toFixed(1)} Vpp`), got);
    else if (id === "fg.freq") line(start(`FREQUENCY: ${fmtEng(fgFrequency(step.knobs?.["fg.range"] ?? s.knobs["fg.range"] ?? 2, v), "Hz")}`), got);
    else if (id === "adj.v") line(start(`ADJUST POWER: ±${adjVoltage(v).toFixed(1)} V`), got);
    else line(start(`${id.toUpperCase()}: ${Math.round(v * 100)} %`), got);
  }
  return out;
}

/** starting positions that the controls stand on now */
export const startsReached = (step: StepDef, knobs: Record<string, number>) => usedKnobs(step).filter(([id, v]) => near(knobs[id] ?? 0, v)).map(([id]) => id);
