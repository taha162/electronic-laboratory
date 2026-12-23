/**
 * The laboratory report as data. Everything in it is taken from what the student recorded or wrote;
 * what is missing stays missing and is listed as such.
 */
import type { CellModes, Snapshot } from "@/store/bench";
import type { ExperimentDef, L10n, TableDef } from "./experiments";
import { circuitsOf } from "./circuits";
import { chartsOf, csv, hasData, theoryBeside, type ChartModel } from "./charts";
import { circuitProgress, colName, compareCircuit, derivedOf, done, guesses, openItems, questionsOf, rowName, started, tableOf, type Derived, type Guess, type OpenItem, type Progress, type Row } from "./evaluate";
import { getModule } from "./modules";
import { fgSettings } from "./netlist";
import { SOURCE_NAMES, sourceKind, type SourceKind } from "./results";
import { l, partsOf } from "./study";
import { compareCell, ctxOf, plainEq, said, theoryRow, unitOf, type Ctx } from "./theory";
import { adjVoltage, VR_LABELS, VR_VALUES } from "./trainer";
import { si } from "./units";
import type { Setup, Wave, Work } from "./work";

export interface Setting {
  name: L10n;
  value: L10n;
}
const same = (s: string) => l(s, s);
const FN: Record<string, L10n> = {
  off: l("off", "مطفأ"),
  dcv: l("DC volts", "فولتية مستمرة"),
  acv: l("AC volts", "فولتية متناوبة"),
  ohm: l("resistance", "مقاومة"),
  diode: l("diode test", "فحص الدايود"),
  dca: l("DC current", "تيار مستمر"),
  aca: l("AC current", "تيار متناوب"),
};
const SHAPE: Record<string, L10n> = { sine: l("sine", "جيبية"), triangle: l("triangle", "مثلثة"), square: l("square", "مربعة"), dc: l("DC", "مستمر") };

/** how the instruments and sources that take part in a set-up were adjusted */
export function settingsOf(s: Snapshot): Setting[] {
  const out: Setting[] = [];
  const add = (name: L10n, value: L10n) => out.push({ name, value });
  const wired = (id: string) => s.wires.some((w) => w.a.startsWith(id) || w.b.startsWith(id));
  const m = getModule(s.moduleId);
  add(l("Board", "اللوحة"), same(m.code));
  add(l("Lab mode", "وضع المختبر"), s.labMode === "real" ? l("Real Lab", "مختبر حقيقي") : l("Teaching", "تعليم"));
  if (!s.power) add(l("Power", "القدرة"), l("off", "مطفأة"));
  if (wired("tr:fg.out")) {
    const g = fgSettings(s.knobs);
    const f = `${+g.vpp.toPrecision(3)} V p-p, ${si(g.freq, "Hz")}`;
    add(l("Function generator (dials)", "مولد الإشارة (التدريج)"), l(`${SHAPE[g.kind].en}, ${f}`, `${SHAPE[g.kind].ar}، \u2066${f}\u2069`));
  }
  if (wired("tr:adj.v")) add(l("ADJUST POWER (dial)", "ADJUST POWER (التدريج)"), same(`±${adjVoltage(s.knobs["adj.v"] ?? 0).toFixed(1)} V`));
  for (const k of ["vr1", "vr2", "vr3", "vr4"]) {
    if (!wired(`tr:${k}.`)) continue;
    const x = s.knobs[k] ?? 0.5;
    add(same(`${k.toUpperCase()} (${VR_LABELS[k]})`), l(`${Math.round(x * 100)} % (${si(x * VR_VALUES[k], "Ω")})`, `\u2066${Math.round(x * 100)} % (${si(x * VR_VALUES[k], "Ω")})\u2069`));
  }
  if (s.leads["dmm.v"] && s.leads["dmm.com"]) add(l("Multimeter 1", "ملتيميتر 1"), FN[s.dmmMode]);
  if (s.leads["dmm2.v"] && s.leads["dmm2.com"]) add(l("Multimeter 2", "ملتيميتر 2"), FN[s.dmm2Mode ?? "dca"]);
  if (s.leads["osc.ch1"] || s.leads["osc.ch2"]) {
    add(l("Oscilloscope, time/div", "الراسم، زمن/قسم"), same(si(s.scope.tdiv, "s")));
    s.scope.ch.forEach((c, i) => {
      if (c.on && s.leads[`osc.ch${i + 1}` as "osc.ch1"]) add(same(`CH${i + 1}`), same(`${si(c.vdiv, "V")}/div, ${c.coupling}, ${c.probe}X`));
    });
  }
  if (s.damaged?.length) add(l("Damaged parts", "قطع تالفة"), same(s.damaged.map((d) => d.slice(2)).join(", ")));
  return out;
}

/** how much of the wiring that gave a reading was laid by "Show me": its cords say so themselves */
export type Shown = "all" | "some" | null;
export const shownIn = (s: Snapshot): Shown => {
  const app = s.wires.filter((x) => x.by === "app").length;
  return !app ? null : app === s.wires.length ? "all" : "some";
};

export interface TablePart {
  table: TableDef;
  rows: number[];
}
export interface CircuitReport {
  id: string;
  title: L10n;
  note?: L10n;
  draw: ReturnType<typeof circuitsOf>[number]["draw"];
  progress: Progress;
  done: boolean;
  parts: TablePart[];
  guesses: Guess[];
  rows: Row[];
  derived: Derived[];
  charts: ChartModel[];
  setups: { step: number; title: L10n; setup: Setup; settings: Setting[]; shown: Shown }[];
  waves: { step: number; title: L10n; wave: Wave }[];
}
export interface Report {
  exp: ExperimentDef;
  x: Ctx;
  modes: Record<string, string[][]>;
  started: boolean;
  circuits: CircuitReport[];
  /** plots that belong to more than one circuit are printed once, after the last of them */
  shared: ChartModel[];
  questions: { key: string; q: L10n; sheet: boolean; answer: string }[];
  discussion: string;
  conclusion: string;
  open: OpenItem[];
  finishedAt: number | null;
  /** lab modes the values were taken in */
  taken: { teach: number; real: number };
}
export function buildReport(exp: ExperimentDef, s: { results: Record<string, string[][]> | undefined; modes: CellModes | undefined; sources: Parameters<typeof ctxOf>[1]; work: Work | undefined }): Report {
  const x = ctxOf(s.results, s.sources, s.work),
    w = s.work,
    none = ctxOf(undefined);
  const all = chartsOf(exp, x).filter(hasData).map(theoryBeside);
  const shared = all.filter((c) => c.circuits.length > 1);
  const taken = { teach: 0, real: 0 };
  for (const t of exp.tables)
    t.rows.forEach((_, r) =>
      t.cols.forEach((_, c) => {
        if (!x.raw(t.id, r, c).trim()) return;
        const m = s.modes?.[t.id]?.[r]?.[c];
        if (m === "r") taken.real++;
        else if (m === "t") taken.teach++;
      }),
    );
  return {
    exp,
    x,
    modes: s.modes ?? {},
    started: started(exp, x),
    circuits: circuitsOf(exp).map((c): CircuitReport => {
      const progress = circuitProgress(exp, c.id, x);
      return {
        id: c.id,
        title: c.title,
        note: c.note,
        draw: c.draw,
        progress,
        done: done(progress),
        parts: partsOf(exp, c.id).map((p) => ({ table: tableOf(exp, p.table), rows: p.rows })),
        guesses: guesses(exp, c.id, w, none),
        rows: compareCircuit(exp, c.id, x),
        derived: derivedOf(exp, x, c.id).filter((d) => d.value !== null && (progress.have > 0 || progress.wave)),
        charts: all.filter((q) => q.circuits.length === 1 && q.circuits[0] === c.id),
        setups: c.idx.flatMap((i) => ((q) => (q ? [{ step: i, title: exp.steps[i].title, setup: q, settings: settingsOf(q.snap), shown: shownIn(q.snap) }] : []))(w?.setups[String(i)])),
        waves: c.idx.flatMap((i) => ((q) => (q ? [{ step: i, title: exp.steps[i].title, wave: q }] : []))(w?.waves[String(i)])),
      };
    }),
    shared,
    questions: questionsOf(exp).map((q) => ({ ...q, answer: w?.answers[q.key]?.trim() ?? "" })),
    discussion: w?.discussion.trim() ?? "",
    conclusion: w?.conclusion.trim() ?? "",
    open: openItems(exp, x),
    finishedAt: w?.finishedAt ?? null,
    taken,
  };
}

const VERDICT: Record<string, L10n> = {
  within: l("within tolerance", "ضمن السماح"),
  differs: l("outside tolerance", "خارج السماح"),
  unresolved: l("not precise enough to tell", "الدقة لا تكفي للحكم"),
};
export const verdictText = (k: string) => VERDICT[k];

/** every recorded value on its own line, with its unit, origin and theory */
export function resultsCsv(r: Report, ar: boolean): string {
  const t = (s: L10n) => plainEq(s[ar ? "ar" : "en"]);
  const n = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "" : +v.toPrecision(4));
  const src = (k: SourceKind) => (k ? t(SOURCE_NAMES[k]) : ar ? "غير معروف" : "unknown");
  const head = ar
    ? ["الجدول", "الصف", "العمود", "الوحدة", "القيمة", "المصدر", "وضع المختبر", "القيمة النظرية", "السماح", "الفرق", "الفرق %", "الحكم", "المعادلة"]
    : ["table", "row", "column", "unit", "value", "origin", "lab mode", "theory", "tolerance", "difference", "difference %", "verdict", "equation"];
  const out: (string | number)[][] = [[`${ar ? "التجربة" : "Experiment"} ${r.exp.no}: ${t(r.exp.title)}`], head];
  for (const tb of r.exp.tables)
    tb.rows.forEach((_, i) =>
      tb.cols.forEach((_, c) => {
        const raw = r.x.raw(tb.id, i, c);
        if (!raw.trim()) return;
        const k = theoryRow(tb.id, i) ? null : compareCell(tb.id, i, c, r.x, tb.rows, tb.cols);
        const ref = k?.ref,
          v = k?.verdict;
        const m = r.modes[tb.id]?.[i]?.[c];
        const th = !ref ? "" : ref.v !== undefined ? n(ref.v) : ref.range ? `${n(ref.range[0])} … ${n(ref.range[1])}` : ref.ol ? "OL" : "";
        out.push([t(tb.title), rowName(tb, i, ar), colName(tb, c, ar), unitOf(tb.id, c), raw, src(sourceKind(r.x.source(tb.id, i, c))), m === "r" ? (ar ? "مختبر حقيقي" : "Real Lab") : m === "t" ? (ar ? "تعليم" : "Teaching") : "", th, ref?.v !== undefined ? n(ref.tol) : "", n(v?.diff), n(v?.pct), v ? t(verdictText(v.kind)) : "", ref ? plainEq(said(ref.eq, ar)) : ""]);
      }),
    );
  for (const c of r.circuits)
    for (const d of c.derived)
      out.push([ar ? "حسابات" : "calculations", t(c.title), t(d.title), d.unit, n(d.value), src("c"), "", !d.ref ? "" : d.ref.v !== undefined ? n(d.ref.v) : d.ref.range ? `${n(d.ref.range[0])} … ${n(d.ref.range[1])}` : "", d.ref?.v !== undefined ? n(d.ref.tol) : "", n(d.verdict?.diff), n(d.verdict?.pct), d.verdict ? t(verdictText(d.verdict.kind)) : "", plainEq(said(d.eq, ar))]);
  return csv(out);
}
