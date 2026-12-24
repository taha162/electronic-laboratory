/** What the interface tells the student is true: displays, the red meter's range, the report's note, and one Undo after "Show me". */
import "./lib/storage";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { draw7seg, drawTrainerPanel } from "../src/draw/panel";
import { formatDmm, NO_READINGS, readDvm, useSim } from "../src/lab/simController";
import { applyStep, checkStep, dvmRange } from "../src/lab/experimentActions";
import { effectiveStep, EXPERIMENT_BY_ID, EXPERIMENTS } from "../src/lab/experiments";
import { chartsOf } from "../src/lab/charts";
import { buildReport } from "../src/lab/report";
import { instrumentReadings } from "../src/lab/readings";
import { misfit } from "../src/lab/rowFit";
import { takeReading } from "../src/lab/record";
import { compareCell, ctxOf } from "../src/lab/theory";
import type { LiveReading } from "../src/lab/results";
import { readSaveFile, snapshotOf, useBench } from "../src/store/bench";
import { TRAINER_KNOBS } from "../src/lab/trainer";
import { LABS, settle, turn } from "./lib/student";
import { storage } from "./lib/storage";

const st = () => useBench.getState();
const reset = () => {
  localStorage.removeItem("mosul-elab-bench-v2");
  useBench.setState({ ...useBench.getInitialState(), lang: "en" }, true);
};

/* ---------- 1: the displays ---------- */
const SEGS: Record<string, string> = { abcdef: "0", bc: "1", abdeg: "2", abcdg: "3", bcfg: "4", acdfg: "5", acdefg: "6", abc: "7", abcdefg: "8", abcdfg: "9", g: "-", def: "L", "": "" };
/** what a person reads off a seven-segment display: every lit bar and dot by its place */
function readDisplay(str: string, x: number, y: number, h: number, digits: number, shape: { w?: number; t?: number; gap?: number; skew?: number } = {}) {
  const bars: { x: number; y: number; w: number; h: number }[] = [],
    dots: number[] = [];
  let pts: [number, number][] = [],
    arc: number | null = null;
  const ctx = {
    fillStyle: "",
    beginPath: () => ((pts = []), (arc = null)),
    moveTo: (a: number, b: number) => pts.push([a, b]),
    lineTo: (a: number, b: number) => pts.push([a, b]),
    arc: (a: number) => (arc = a),
    closePath: () => {},
    fill() {
      if (this.fillStyle !== "on") return;
      if (arc !== null) return void dots.push(arc);
      const xs = pts.map((p) => p[0]),
        ys = pts.map((p) => p[1]);
      bars.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
    },
  };
  draw7seg(ctx as unknown as CanvasRenderingContext2D, str, x, y, h, "on", "off", digits, shape);
  const w = h * (shape.w ?? 0.55),
    gap = h * (shape.gap ?? 0.22);
  const margin = bars.filter((b) => b.x + b.w / 2 < x);
  assert.ok(margin.every((b) => b.x >= 0 && b.x + b.w <= x + w * 0.2 && b.w > 1.2 * b.h), "the minus lies inside the display, clear of the first digit");
  let out = margin.length ? "-" : "";
  for (let i = 0; i < digits; i++) {
    const at = x + i * (w + gap);
    const on = bars.filter((b) => !margin.includes(b) && b.x + b.w / 2 > at - gap / 2 && b.x + b.w / 2 < at + w + gap / 2);
    const seg = on.map((b) => {
      const my = (b.y + b.h / 2 - y) / h,
        mx = (b.x + b.w / 2 - at) / w;
      return b.w > b.h ? (my < 0.25 ? "a" : my > 0.75 ? "d" : "g") : my < 0.5 ? (mx < 0.5 ? "f" : "b") : mx < 0.5 ? "e" : "c";
    });
    const ch = SEGS[seg.sort().join("")];
    assert.notEqual(ch, undefined, `${str}: segments ${seg}`);
    out += ch;
    if (dots.some((d) => d > at + w - gap / 2 && d < at + w + gap)) out += ".";
  }
  return out;
}
const dmm = (s: string) => readDisplay(s, 40, 44, 214, 4, { w: 0.43, t: 0.088, gap: 0.135, skew: 0.06 });
const red = (s: string) => readDisplay(s, 7, 5, 26, 3);

test("a display shows the same value as its live readout, sign included", () => {
  for (const s of ["-1.234", "-12.34", "-123.4", "-3.714", "1.234", "0.000", "-0.5"]) assert.equal(dmm(s), s);
  for (const s of ["-0.99", "-5.00", "-12.0", "9.99", "12.0"]) assert.equal(red(s), s);
  for (let v = -399; v < 400; v += 7.31) {
    const t = formatDmm("dcv", v / (Math.abs(v) > 200 ? 1 : 97)).text;
    assert.equal(dmm(t), t);
    for (const rng of [0, 1]) {
      const d = readDvm({ ...NO_READINGS, dvm: { v: v / 41, a: 0 } }, { "dvm.rng": rng }, true);
      if (d.text) assert.equal(red(d.text), d.text);
    }
  }
});

/* ---------- 2: the red meter's range ---------- */
const withMeter = EXPERIMENTS.flatMap((e) => e.steps.map((_, i) => ({ e, i, step: effectiveStep(e, i) }))).filter((x) => x.step.wires?.some((w) => w[0] === "tr:dvm.v"));

test("every step that connects the red meter sets its range and names the switch", () => {
  assert.equal(withMeter.length, 19);
  for (const { e, i, step } of withMeter) {
    const zener = e.id === "ex1" && i === 6;
    assert.equal(step.knobs?.["dvm.rng"], zener ? 0 : 1, `${e.id}/${i}`);
    assert.match(step.text.en, /RANGE switch/);
    assert.match(step.text.ar, /مفتاح RANGE/);
  }
});

test("Check wiring names the RANGE switch while it is on the wrong range, and not when the voltage needs that range", () => {
  reset();
  const e = EXPERIMENT_BY_ID.ex1,
    step = effectiveStep(e, 2);
  applyStep(e.module, step);
  settle();
  assert.ok(checkStep(e.module, step).ok);
  st().setKnob("dvm.rng", 0);
  assert.match(checkStep(e.module, step).missing.join(), /RANGE switch of the DC VOLTAGE meter: x\.xx/);
  assert.equal(dvmRange(step, { "dvm.rng": 0 }, 11.9), null, "12 V need the wide range");
  assert.equal(dvmRange(step, { "dvm.rng": 1 }, 11.9), "xx.x");
  assert.equal(dvmRange(effectiveStep(e, 6), { "dvm.rng": 0 }, 4), null);
});

test("Table 1.2 measured at its nine voltages draws a curve, not a vertical line", () => {
  reset();
  LABS.ex1("teach");
  const c = chartsOf(EXPERIMENT_BY_ID.ex1, ctxOf(st().results.ex1, st().resultSources.ex1, st().work.ex1)).find((x) => x.series.some((q) => q.kind === "measured" && q.pts.length === 9))!;
  const xs = c.series.find((q) => q.kind === "measured" && q.pts.length === 9)!.pts.map((p) => p.x);
  assert.equal(new Set(xs).size, 9, xs.join());
  // as "Show me" leaves the meter: two decimals, so each row keeps its own voltage
  const e = EXPERIMENT_BY_ID.ex1;
  applyStep(e.module, effectiveStep(e, 2));
  const seen = e.tables.find((t) => t.id === "t12")!.rows.map((v) => (turn("vr2", () => useSim.getState().readings.dvm.v, Number(v)), instrumentReadings().list.find((q) => q.name.startsWith("DC VOLTAGE"))!.text));
  assert.equal(new Set(seen).size, 9, seen.join());
});

test("a current judged by a voltage of one decimal is unresolved, and the range to use is named", () => {
  const t = EXPERIMENT_BY_ID.ex1.tables.find((x) => x.id === "t12")!;
  const cell = (vf: string, i: string) => compareCell("t12", 6, 1, ctxOf({ t12: [[], [], [], [], [], [], [vf, i]] }, { t12: [[], [], [], [], [], [], ["i", "i"]] }), t.rows, t.cols)!;
  const good = cell("0.58", "0.23");
  const coarse = cell("0.6", "0.23");
  assert.ok(coarse.ref.tol > 0.5 * coarse.ref.v!, "the allowed error really is that wide");
  assert.equal(coarse.verdict!.kind, "unresolved");
  assert.equal(coarse.ref.why[0], "range");
  assert.notEqual(good.verdict!.kind, "unresolved");
  assert.ok(!good.ref.why.includes("range"));
  assert.equal(cell("0.6", "300").verdict!.kind, "differs", "a value no reading of 0.6 V allows is still wrong");
});

test("a reading of another setting than the row's is noticed before it is saved", () => {
  const V = (name: string, v: number): LiveReading => ({ from: name, name, dim: "V", unit: "V", text: v.toFixed(2), value: v, volt: "" });
  const A = (name: string, mA: number): LiveReading => ({ from: name, name, dim: "A", unit: "mA", text: mA.toFixed(3), value: mA / 1e3 });
  const list = [A("DMM 1", 0.4), V("DC VOLTAGE meter", 0.5)];
  assert.deepEqual(misfit("t12", 2, 0, list[1], list), { shown: "0.50", wants: "0.3", unit: "V" });
  assert.deepEqual(misfit("t12", 2, 1, list[0], list), { shown: "0.50", wants: "0.3", unit: "V" }, "the current of 0.5 V does not go into the 0.3 V row either");
  assert.equal(misfit("t12", 4, 0, list[1], list), null);
  assert.equal(misfit("t12", 4, 1, list[0], list), null);
  assert.equal(misfit("t31", 0, 0, list[1], list), null, "a table without settings asks nothing");
  // the drain voltage must not be taken for the gate's
  assert.equal(misfit("t71", 0, 6, A("DMM 1", 2), [A("DMM 1", 2), V("DMM 2", 5)]), null);
  assert.equal(misfit("t71", 2, 6, A("DMM 1", 2), [A("DMM 1", 2), V("DMM 2", 5), V("DC VOLTAGE meter", -1)]), null);
  assert.ok(misfit("t71", 2, 6, A("DMM 1", 2), [A("DMM 1", 2), V("DMM 2", 5), V("DC VOLTAGE meter", -2)]));
});

/* ---------- 3: Check wiring in Arabic ---------- */
test("the arrows of Check wiring follow the direction of reading", () => {
  reset();
  const e = EXPERIMENT_BY_ID.ex1,
    step = effectiveStep(e, 2);
  useBench.setState({ lang: "ar" });
  const ar = checkStep(e.module, step).missing.join();
  assert.ok(ar.includes("←") && !ar.includes("→"));
  useBench.setState({ lang: "en" });
  const en = checkStep(e.module, step).missing.join();
  assert.ok(en.includes("→") && !en.includes("←"));
});

/* ---------- 4: the report's note ---------- */
const shownInReport = () => buildReport(EXPERIMENT_BY_ID.ex1, { results: st().results.ex1, modes: st().resultModes.ex1, sources: st().resultSources.ex1, work: st().work.ex1 }).circuits.flatMap((c) => c.setups.map((x) => x.shown));

test("the report says who wired the circuit that gave the reading, not who once pressed Show me", () => {
  reset();
  const e = EXPERIMENT_BY_ID.ex1,
    step = effectiveStep(e, 2);
  st().setExperiment("ex1");
  st().setStep(2);
  const take = () => (settle(), assert.ok(takeReading("ex1", "t12", 8, 1, instrumentReadings().list.find((x) => x.name === "DMM 1")!)));
  applyStep(e.module, step);
  take();
  assert.deepEqual(shownInReport(), ["all"]);
  st().undo();
  assert.equal(st().wires.length, 0);
  // the same circuit by hand
  step.wires!.forEach(([a, b]) => st().addWire(a, b));
  for (const [l, j] of Object.entries(step.leads!)) if (j) st().attachLead(l as never, j);
  st().setDmmMode("dca");
  take();
  assert.deepEqual(shownInReport(), [null]);
  st().removeWire(st().wires[0].id);
  applyStep(e.module, step, true);
  take();
  assert.deepEqual(shownInReport(), ["some"]);
});

/* ---------- 5: one Undo ---------- */
test("one Undo after Show me gives back the exact bench, and Redo its set-up", () => {
  for (const id of ["ex1", "ex3", "ex6"]) {
    reset();
    const e = EXPERIMENT_BY_ID[id],
      i = id === "ex1" ? 2 : 1,
      step = effectiveStep(e, i);
    st().addWire("tr:ps.p5", "tr:vr1.a");
    st().setDmmMode("ohm");
    st().setDmmMode("acv", "dmm2");
    st().setKnob("vr2", 0.123);
    st().setKnob("fg.range", 1);
    st().setScope((s) => ({ ...s, tdiv: 0.02 }));
    st().setPower(false);
    st().blowFuse("dmm");
    const before = structuredClone(snapshotOf(st())),
      n = st().past.length;
    applyStep(step.module ?? e.module, step);
    const after = structuredClone(snapshotOf(st()));
    assert.notDeepEqual(after, before);
    assert.equal(st().past.length, n + 1, "one change, also where the board changes");
    st().undo();
    assert.deepEqual(structuredClone(snapshotOf(st())), before, id);
    st().redo();
    assert.deepEqual(structuredClone(snapshotOf(st())), after, id);
  }
});

test("undoing a cord leaves the controls as they stand now", () => {
  reset();
  st().addWire("tr:ps.p5", "tr:vr1.a");
  st().setKnob("vr2", 0.3);
  st().setDmmMode("ohm");
  st().undo();
  assert.deepEqual([st().wires.length, st().knobs.vr2, st().dmmMode], [0, 0.3, "ohm"]);
});

/* ---------- work from before ---------- */
test("a file exported before the change opens with all its readings", async () => {
  const text = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
  const f = readSaveFile(text("ui-export.json"));
  assert.ok(f.ok && f.saves.length === 2 && !f.skipped);
  const old = JSON.parse(text("ui-export.json")).saves;
  for (const [i, x] of f.saves.entries()) {
    const y = JSON.parse(JSON.stringify(x));
    assert.deepEqual([y.results, y.resultModes, y.resultSources, y.snapshot, y.name], [old[i].results, old[i].resultModes, old[i].resultSources, old[i].snapshot, old[i].name]);
    for (const k of ["predictions", "closed", "answers", "discussion", "conclusion", "setups", "waves", "finishedAt"]) assert.deepEqual(y.work[k], old[i].work[k], k);
  }
  reset();
  storage.mem.set("mosul-elab-bench-v2", text("ui-storage.json"));
  await useBench.persist.rehydrate();
  const was = JSON.parse(text("ui-storage.json"));
  assert.equal(was.version, 8);
  assert.deepEqual([st().results, st().wires, st().leads, st().saves.length], [was.state.results, was.state.wires, was.state.leads, 2]);
});

/* ---------- 26: the printed panel ---------- */
test("the title of a switch stands clear of the marks of its scale and of its knob", () => {
  const texts: { s: string; x: number; y: number; size: number }[] = [];
  // a context that only remembers the texts, wherever the origin has been moved to
  const recorder = () => {
    let at = { x: 0, y: 0 };
    const kept: { x: number; y: number }[] = [];
    const own: Record<string, unknown> = {
      font: "",
      save: () => kept.push({ ...at }),
      restore: () => (at = kept.pop() ?? at),
      translate: (x: number, y: number) => (at = { x: at.x + x, y: at.y + y }),
      fillText: (s: string, x: number, y: number) => texts.push({ s, x: at.x + x, y: at.y + y, size: parseFloat(/([\d.]+)px/.exec(own.font as string)?.[1] ?? "0") }),
      measureText: (s: string) => ({ width: s.length * 2 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    };
    return new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : () => ({})), set: (o, k, v) => ((o[k as string] = v), true) }) as unknown as CanvasRenderingContext2D;
  };
  const had = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => null }) } as unknown as Document;
  try {
    drawTrainerPanel(recorder());
  } finally {
    globalThis.document = had;
  }
  for (const id of ["fg.func", "fg.range"]) {
    const kn = TRAINER_KNOBS.find((k) => k.id === id)!;
    const title = texts.find((t) => t.s === kn.label && Math.abs(t.x - kn.x) < 1)!;
    const marks = texts.filter((t) => kn.marks!.includes(t.s) && Math.hypot(t.x - kn.x, t.y - kn.y) < kn.r + 9);
    assert.equal(marks.length, kn.detents, `${id}: its marks are printed`);
    for (const m of marks) {
      const wide = (t: typeof m) => (t.s.length * t.size * 0.62) / 2;
      const apart = Math.abs(m.x - title.x) - wide(m) - wide(title) > 0 || Math.abs(m.y - title.y) - (m.size + title.size) / 2 > 0;
      assert.ok(apart, `${kn.label} is not printed over ${m.s}`);
    }
    // nor over the switch above it
    for (const k of TRAINER_KNOBS) if (k.id !== id) assert.ok(Math.hypot(k.x - title.x, k.y - title.y) > k.r + title.size / 2, `${kn.label} is clear of ${k.id}`);
  }
});
