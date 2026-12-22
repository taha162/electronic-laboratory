/**
 * The solver against theory and independent references.
 * Tolerances: linear DC 0.1 %, nonlinear DC 2 %, transient and AC 5 %, KCL 1 nA or 1e-6 of the
 * largest branch current. Most checks use a tighter figure than allowed, so drift shows early.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { runSimulation } from "../src/sim/solver";
import { measure } from "../src/sim/measure";
import { BJTS, DIODES, FETS } from "../src/sim/models";
import type { Circuit, Element, ProbeSpec } from "../src/sim/types";
import { fundamental, near } from "./lib/check";
import { referenceDC } from "./lib/reference";

const LIN = 1e-3, NONLIN = 0.02, DYN = 0.05;
const VT = 0.025852;
const R = (id: string, a: number, b: number, r: number): Element => ({ t: "R", id, a, b, r });
const C = (id: string, a: number, b: number, c: number): Element => ({ t: "C", id, a, b, c });
const L = (id: string, a: number, b: number, l: number): Element => ({ t: "L", id, a, b, l });
const V = (id: string, a: number, v: number, rs = 0.05, ilim?: number): Element => ({ t: "V", id, a, b: 0, w: { kind: "dc", v }, rs, ilim });
const W = (id: string, a: number, kind: "sine" | "square" | "triangle", amp: number, freq: number, rs = 1e-3, b = 0): Element => ({ t: "V", id, a, b, w: { kind, amp, freq, offset: 0 }, rs });
const D = (id: string, a: number, k: number, m: keyof typeof DIODES): Element => ({ t: "D", id, a, k, m: DIODES[m] });
const v = (n: number): ProbeSpec => ({ id: `v${n}`, kind: "v", a: n, b: 0 });
const i = (el: string): ProbeSpec => ({ id: el, kind: "i", el });
const nodes = (els: Element[]) => 1 + Math.max(...els.flatMap((e) => ("a" in e && "b" in e ? [e.a, e.b] : "k" in e ? [e.a, e.k] : e.t === "Q" ? [e.c, e.b, e.e] : e.t === "F" ? [e.d, e.g, e.s] : [])));
const circuit = (els: Element[]): Circuit => ({ nodeCount: nodes(els), elements: els });

function dc(els: Element[], probes: ProbeSpec[]) {
  const r = runSimulation({ seq: 1, circuit: circuit(els), probes, tStop: 0, tCapture: 0, dtMax: 1, maxPoints: 10 });
  assert.ok(r.ok, r.message);
  assert.ok(r.stats.kcl!.ratio <= 1);
  return r.op;
}
function tran(els: Element[], probes: ProbeSpec[], freq: number, periods = 3, settle = 400) {
  const T = 1 / freq;
  const r = runSimulation({ seq: 1, circuit: circuit(els), probes, tCapture: settle * T, tStop: (settle + periods) * T, dtMax: T / 1000, dtSettle: T / 80, period: T, maxPoints: 4000 });
  assert.ok(r.ok, r.message);
  assert.ok(r.settled, "reaches steady state");
  return r;
}
/** root of an increasing function */
function bisect(f: (x: number) => number, lo: number, hi: number) {
  for (let k = 0; k < 200; k++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}

test("linear DC: divider, ladder, superposition, bridge (0.1 %)", () => {
  near(dc([V("v", 1, 12, 1e-3), R("a", 1, 2, 1e3), R("b", 2, 0, 2e3)], [v(2)]).v2, 8, LIN, "divider");
  // R-2R ladder: each stage halves the voltage
  const lad = dc([V("v", 1, 16, 1e-3), R("s1", 1, 2, 1e3), R("p1", 2, 0, 2e3), R("s2", 2, 3, 1e3), R("p2", 3, 0, 2e3), R("s3", 3, 4, 1e3), R("p3", 4, 0, 1e3)], [v(2), v(3), v(4)]);
  near(lad.v2, 8, LIN, "ladder 1");
  near(lad.v3, 4, LIN, "ladder 2");
  near(lad.v4, 2, LIN, "ladder 3");
  // two sources through resistors into a common load (Millman)
  near(dc([V("p", 1, 12, 1e-3), V("n", 2, -5, 1e-3), R("a", 1, 3, 1e3), R("b", 2, 3, 2.2e3), R("c", 3, 0, 4.7e3)], [v(3)]).v3, (12 / 1e3 - 5 / 2.2e3) / (1 / 1e3 + 1 / 2.2e3 + 1 / 4.7e3), LIN, "Millman");
  // unbalanced Wheatstone bridge, detector 1 kΩ: Thevenin
  const vt = 10 * (330 / 1330 - 680 / 1680), rt = (1000 * 330) / 1330 + (1000 * 680) / 1680;
  const br = dc([V("v", 1, 10, 1e-4), R("a", 1, 2, 1e3), R("b", 2, 0, 330), R("c", 1, 3, 1e3), R("d", 3, 0, 680), R("g", 2, 3, 1e3)], [i("g"), i("v")]);
  near(br.g, vt / (rt + 1e3), LIN, "bridge current and sign");
  assert.ok(br.v > 0, "a source delivers positive current");
});

test("KVL: element voltages around a loop add up to the source", () => {
  const o = dc([V("v", 1, 9), R("a", 1, 2, 470), D("d", 2, 3, "1N4148"), R("b", 3, 0, 1e3)], [v(1), v(2), v(3), i("a"), i("b"), i("d"), i("v")]);
  near(o.a * 470 + (o.v2 - o.v3) + o.b * 1e3, 9 - 0.05 * o.v, 1e-6, "loop");
  near(o.a, o.d, 1e-6, "series currents");
  near(o.d, o.b, 1e-6, "series currents");
});

for (const [m, vs, rs] of [["1N4001", 12, 1e3], ["1N4148", 5, 1e4], ["1N34A", 3, 1e3], ["1N4740", 5, 1e3], ["LED_RED", 12, 470], ["LED_GRN", 12, 470]] as const)
  test(`forward ${m}: ${vs} V through ${rs} Ω (2 %)`, () => {
    const d = DIODES[m];
    const want = bisect((x) => d.is * (Math.exp(x / (d.n * VT)) - 1) - (vs - x) / rs, 0, vs > 3 ? 3 : vs);
    const o = dc([V("v", 1, vs, 1e-3), R("r", 1, 2, rs), D("d", 2, 0, m)], [v(2), i("d")]);
    near(o.v2, want, NONLIN / 10, "drop");
    near(o.d, (vs - want) / rs, NONLIN / 10, "current");
  });

test("diode drop follows the current, it is not a constant", () => {
  const f = (r: number) => dc([V("v", 1, 12, 1e-3), R("r", 1, 2, r), D("d", 2, 0, "1N4001")], [v(2)]).v2;
  // one decade of current moves the junction by n·VT·ln 10 = 118 mV
  near(f(1e3) - f(1e4), 1.98 * VT * Math.log(10), 0.05, "decade step");
});

test("reverse diode blocks; only leakage flows and the full voltage stands across it", () => {
  const o = dc([V("v", 1, -10), R("r", 1, 2, 1e3), D("d", 2, 0, "1N4148")], [v(2), i("d")]);
  near(o.v2, -10, 1e-4, "voltage");
  near(o.d, -(DIODES["1N4148"].is + 10e-12), 0.02, "saturation current");
});

test("Zener: blocks below breakdown, regulates above it, conducts forward", () => {
  const z = (vs: number, load = 1e9) => dc([V("v", 1, vs, 1e-3), R("r", 1, 2, 1e3), D("z", 0, 2, "1N4740"), R("l", 2, 0, load)], [v(2), i("z")]);
  near(z(8).v2, 8, 1e-3, "below breakdown");
  for (const vs of [12, 15, 18]) {
    const want = bisect((x) => 1e-3 * Math.exp((x - 10) / VT) - (vs - x) / 1e3, 9, 11);
    near(z(vs).v2, want, NONLIN / 10, `regulation at ${vs} V`);
  }
  assert.ok(z(18).v2 - z(12).v2 < 0.06, "6 V of line change moves the output by less than 60 mV");
  assert.ok(z(15, 1500).v2 < 9.1, "drops out of regulation when the load takes all the current");
  assert.ok(z(-5).v2 > -0.85 && z(-5).v2 < -0.6, "forward drop");
});

test("BJT: cut-off, active, saturation and mirror-image PNP", () => {
  const m = BJTS["2N3904"];
  const q = (vbb: number, rb: number, rc: number) =>
    dc([V("vcc", 1, 12), V("vbb", 2, vbb), R("rb", 2, 3, rb), R("rc", 1, 4, rc), { t: "Q", id: "q", c: 4, b: 3, e: 0, m }], [v(3), v(4), i("q"), i("rb")]);
  const off = q(0.2, 1e4, 1e3);
  assert.ok(Math.abs(off.q) < 1e-7 && off.v4 > 11.99, "cut-off");
  const act = q(2, 1e5, 1e3);
  // independent: IB from the junction, IC = beta·IB·(1 + VCB/VA)
  const vbe = bisect((x) => (m.is * (Math.exp(x / VT) - 1)) / m.bf - (2 - x) / 1e5, 0, 1);
  const ib = (2 - vbe) / 1e5;
  const ic = bisect((x) => x - m.bf * ib * (1 + (12 - x * 1e3 - vbe) / m.vaf), 0, 0.012);
  near(act.q, ic, NONLIN, "active collector current");
  near(act.rb, ib, NONLIN, "base current");
  const sat = q(12, 1e4, 1e3);
  assert.ok(sat.v4 < 0.2 && sat.v4 > 0.01, `saturated VCE ${sat.v4}`);
  assert.ok(sat.q / sat.rb < m.bf / 2, "forced beta is well below beta");
  // a PNP with the same parameters and mirrored supplies gives mirrored answers
  const p = dc([V("vcc", 1, -12), V("vbb", 2, -2), R("rb", 2, 3, 1e5), R("rc", 1, 4, 1e3), { t: "Q", id: "q", c: 4, b: 3, e: 0, m: { ...m, polarity: -1 } }], [v(4), i("q")]);
  near(p.v4, -act.v4, 1e-6, "PNP mirror");
  near(p.q, -act.q, 1e-6, "PNP mirror current");
});

test("JFET and MOSFET: ohmic, saturation and pinch-off", () => {
  const j = FETS["2SK30"], idss = 4e-3, voff = -3.5;
  const f = (vgs: number, vds: number, m = j) => dc([V("d", 1, vds, 1e-3), V("g", 2, vgs, 1e-3), { t: "F", id: "q", d: 1, g: 2, s: 0, m }], [i("q")]).q;
  for (const vgs of [0, -1, -2, -3]) near(f(vgs, 10), idss * (1 - vgs / voff) ** 2 * (1 + 0.015 * 10), NONLIN / 10, `ID at VGS ${vgs}`);
  near(f(0, 1), j.beta * (2 * 3.5 * 1 - 1) * 1.015, NONLIN / 10, "ohmic region");
  assert.ok(Math.abs(f(-4, 10)) < 1e-10, "pinched off");
  near(f(4, 10, FETS.NMOS), 1.1e-3 * 4 * 1.1, NONLIN / 10, "NMOS saturation");
  assert.ok(Math.abs(f(1.5, 10, FETS.NMOS)) < 1e-10, "NMOS below threshold");
  near(f(0, -1), -f(1, 1, j), NONLIN, "drain and source swap when VDS reverses");
});

test("supply limit: untouched below it, constant current above it, short circuit", () => {
  const s = (r: number) => dc([V("v", 1, 12, 0.05, 1), R("l", 1, 0, r)], [v(1), i("v")]);
  near(s(24).v1, 12 * (24 / 24.05), LIN, "0.5 A load");
  near(s(8).v, 1, LIN, "8 Ω draws the limit");
  near(s(8).v1, 8, LIN, "and the voltage gives way");
  near(s(0.01).v, 1, LIN, "short circuit");
  assert.ok(s(0.01).v1 < 0.02);
  const two = dc([V("p", 1, 12, 0.05, 1), V("n", 1, -12, 0.05, 1)], [v(1), i("p"), i("n")]);
  near(two.p, 1, LIN, "+12 V tied to −12 V");
  near(two.v1, 0, 0, "meets in the middle", 1e-6);
});

test("contradictory ideal sources are reported, never turned into a reading", () => {
  const r = runSimulation({ seq: 1, circuit: circuit([V("a", 1, 5, 0), V("b", 1, 12, 0), R("r", 1, 0, 1e3)]), probes: [v(1)], tStop: 0, tCapture: 0, dtMax: 1, maxPoints: 10 });
  assert.equal(r.ok, false);
  assert.equal(r.code, "op");
  assert.deepEqual(Object.keys(r.data), []);
});

test("a run past its time budget is reported", () => {
  const r = runSimulation({ seq: 1, circuit: circuit([W("s", 1, "sine", 5, 1e3), R("r", 1, 2, 1e3), C("c", 2, 0, 1e-6)]), probes: [v(2)], tStop: 10, tCapture: 0, dtMax: 1e-6, maxPoints: 1000, maxMs: 20 });
  assert.equal(r.ok, false);
  assert.equal(r.code, "timeout");
});

test("separate circuits do not influence each other; floating nodes stay finite", () => {
  const a: Element[] = [V("v", 1, 12), R("a", 1, 2, 1e3), R("b", 2, 0, 1e3)];
  const alone = dc(a, [v(2)]).v2;
  // second loop with its own source and no ground, third one a lone resistor in the air
  const o = dc([...a, { t: "V", id: "f", a: 3, b: 4, w: { kind: "dc", v: 5 }, rs: 0.05 }, R("fr", 3, 4, 1e3), R("x", 5, 6, 1e3)], [v(2), i("fr"), i("x"), v(5)]);
  near(o.v2, alone, 1e-9, "unchanged");
  near(o.fr, 5e-3 * (1000 / 1000.05), LIN, "the floating loop works by itself");
  near(o.x, 0, 0, "nothing in the lone resistor", 1e-15);
  assert.ok(Number.isFinite(o.v5));
});

test("RC low-pass at, below and above cut-off: amplitude and phase", () => {
  const r = 1e3, c = 0.1e-6, fc = 1 / (2 * Math.PI * r * c);
  for (const k of [0.1, 1, 10]) {
    const f = fc * k;
    const s = tran([W("s", 1, "sine", 5, f), R("r", 1, 2, r), C("c", 2, 0, c)], [v(1), v(2), i("c"), i("r")], f);
    const vi = fundamental(s.t, s.data.v1, f), vo = fundamental(s.t, s.data.v2, f);
    near(vo.amp / vi.amp, 1 / Math.hypot(1, k), DYN / 5, `gain at ${k} fc`);
    near(vo.phase - vi.phase, -Math.atan(k), DYN / 5, `phase at ${k} fc`);
    // the capacitor's current is reported, and equals the resistor's
    near(fundamental(s.t, s.data.c, f).amp, fundamental(s.t, s.data.r, f).amp, 1e-3, "series current");
  }
});

test("RC and RL with a square wave: exponential edges with the right time constant", () => {
  const T = 1e-3, tau = 0.2e-3, V0 = 5;
  const x = Math.exp(-T / 2 / tau);
  const peak = (V0 * (1 - x)) / (1 + x); // steady-state extreme of the exponential
  const at = (t: number) => V0 - (V0 + peak) * Math.exp(-t / tau); // first half period
  const rc = tran([W("s", 1, "square", V0, 1 / T), R("r", 1, 2, 1e3), C("c", 2, 0, tau / 1e3)], [v(2)], 1 / T);
  const rl = tran([W("s", 1, "square", V0, 1 / T), L("l", 1, 2, tau * 1e3), R("r", 2, 0, 1e3)], [v(2)], 1 / T);
  for (const [name, s] of [["RC", rc], ["RL", rl]] as const) {
    near(measure(s.t, s.data.v2).max, peak, DYN / 5, `${name} peak`);
    for (const t of [0.1e-3, 0.2e-3, 0.4e-3]) {
      let k = 0;
      while (s.t[k] < t) k++;
      near(s.data.v2[k], at(s.t[k]), DYN / 5, `${name} at ${t * 1e3} ms`, 0.02);
    }
  }
});

test("series RLC: resonance and both sides of it", () => {
  const l = 10e-3, c = 1e-6, r = 10, f0 = 1 / (2 * Math.PI * Math.sqrt(l * c));
  for (const k of [0.8, 1, 1.25]) {
    const f = f0 * k, X = 2 * Math.PI * f * l - 1 / (2 * Math.PI * f * c);
    const s = tran([W("s", 1, "sine", 1, f), L("l", 1, 2, l), C("c", 2, 3, c), R("r", 3, 0, r)], [v(1), v(3), v(2)], f, 3, 600);
    near(fundamental(s.t, s.data.v3, f).amp, r / Math.hypot(r, X), DYN / 2, `VR at ${k} f0`);
    near(fundamental(s.t, s.data.v3, f).phase - fundamental(s.t, s.data.v1, f).phase, -Math.atan2(X, r), DYN, `phase at ${k} f0`, 0.03);
    if (k === 1) near(fundamental(s.t, s.data.v2, f).amp, Math.hypot(1, 0) * Math.sqrt(l / c) / r, DYN, "capacitor voltage = Q·Vin", 0.05);
  }
});

test("rectifiers: half wave, full wave and bridge against point-by-point integration", () => {
  const vp = 9 * Math.SQRT2, rl = 1e3, d = DIODES["1N4001"];
  // exact static drop at every phase angle
  const out = (u: number, n: number) => (u <= 0 ? 0 : bisect((x) => x / rl - d.is * (Math.exp((u - x) / n / (d.n * VT)) - 1), 0, u));
  const mean = (g: (th: number) => number) => {
    let s = 0;
    for (let k = 0; k < 4000; k++) s += g((2 * Math.PI * (k + 0.5)) / 4000);
    return s / 4000;
  };
  const hw = tran([W("s", 1, "sine", vp, 50), D("d", 1, 2, "1N4001"), R("l", 2, 0, rl)], [v(2)], 50, 3, 3 + 5);
  const m = measure(hw.t, hw.data.v2);
  near(m.mean, mean((th) => out(vp * Math.sin(th), 1)), DYN / 10, "half-wave mean");
  near(m.max, out(vp, 1), DYN / 10, "half-wave peak");
  near(m.freq, 50, 1e-3, "half-wave ripple frequency");
  const fw = tran([W("a", 1, "sine", vp, 50), { t: "V", id: "b", a: 0, b: 2, w: { kind: "sine", amp: vp, freq: 50, offset: 0 }, rs: 1e-3 }, D("d1", 1, 3, "1N4001"), D("d2", 2, 3, "1N4001"), R("l", 3, 0, rl)], [v(3)], 50, 3, 8);
  near(measure(fw.t, fw.data.v3).mean, mean((th) => out(vp * Math.abs(Math.sin(th)), 1)), DYN / 10, "full-wave mean");
  near(measure(fw.t, fw.data.v3).freq, 100, 1e-3, "full-wave ripple frequency");
  const br = tran([W("s", 1, "sine", vp, 50, 1e-3, 2), D("a", 1, 3, "1N4001"), D("b", 2, 3, "1N4001"), D("c", 0, 1, "1N4001"), D("d", 0, 2, "1N4001"), R("l", 3, 0, rl)], [v(3)], 50, 3, 8);
  near(measure(br.t, br.data.v3).mean, mean((th) => out(vp * Math.abs(Math.sin(th)), 2)), DYN / 10, "bridge mean (two drops)");
});

test("capacitor filter: ripple follows I/(f·C)", () => {
  const vp = 9 * Math.SQRT2;
  const s = tran([W("s", 1, "sine", vp, 50, 0.1), D("d", 1, 2, "1N4001"), C("c", 2, 0, 470e-6), R("l", 2, 0, 2e3)], [v(2)], 50);
  const m = measure(s.t, s.data.v2);
  // the capacitor alone feeds the load between the peaks: discharge from the peak over T minus the conduction time
  const cond = Math.acos(m.min / m.max) / (2 * Math.PI * 50);
  near(m.vpp, m.max * (1 - Math.exp(-(0.02 - cond) / (2e3 * 470e-6))), DYN, "ripple");
  assert.ok(m.max < vp - 0.5 && m.max > vp - 0.9);
});

test("clipper and clamper levels", () => {
  const clip = tran([W("s", 1, "sine", 10, 1e3), R("r", 1, 2, 1e3), D("d", 2, 3, "1N4148"), V("b", 3, 3)], [v(2)], 1e3, 3, 10);
  const c = DIODES["1N4148"];
  const top = 3 + bisect((x) => c.is * (Math.exp(x / (c.n * VT)) - 1) - (7 - x) / 1e3, 0, 1);
  near(measure(clip.t, clip.data.v2).max, top, DYN / 10, "clip level");
  near(measure(clip.t, clip.data.v2).min, -10, DYN / 10, "other half untouched");
  const cl = tran([W("s", 1, "square", 5, 1e3, 50), C("c", 1, 2, 0.1e-6), D("d", 2, 3, "1N4148"), R("r", 2, 3, 1e6), V("b", 3, 3)], [v(2)], 1e3, 3, 2000);
  const k = measure(cl.t, cl.data.v2);
  near(k.vpp, 10, DYN / 2, "clamping keeps the swing");
  assert.ok(k.max > 3.2 && k.max < 3.6, `clamped at the bias plus a small drop: ${k.max}`);
  // no net charge into the capacitor per cycle: the 1 MΩ discharge equals the diode's charge
  near(k.mean, k.max - 5, DYN, "level follows the ceiling");
});

test("common-emitter amplifier: gain gm·RC, inverted, with the bias the reference finds", () => {
  const q = BJTS["2N3904"];
  const els: Element[] = [V("vcc", 1, 12), W("s", 2, "sine", 1e-3, 1e3, 1), C("ci", 2, 3, 47e-6), R("r1", 1, 3, 47e3), R("r2", 3, 0, 10e3), R("rc", 1, 4, 2.2e3), R("re", 5, 0, 470), C("ce", 5, 0, 1e-3), { t: "Q", id: "q", c: 4, b: 3, e: 5, m: q }];
  const op = referenceDC(circuit(els))!;
  const s = tran(els, [v(2), v(3), v(4)], 1e3, 4, 3000);
  near(measure(s.t, s.data.v4).mean, op[4], NONLIN, "collector bias");
  const ic = (12 - op[4]) / 2.2e3, gm = ic / VT, ro = (q.vaf + op[4] - op[5]) / ic;
  const vb = fundamental(s.t, s.data.v3, 1e3), vc = fundamental(s.t, s.data.v4, 1e3);
  near(vc.amp / vb.amp, gm / (1 / 2.2e3 + 1 / ro), DYN, "gain");
  near(Math.cos(vc.phase - vb.phase), -1, 0.01, "phase inversion");
});

test("Kirchhoff holds on 400 random networks, or the run says it has no solution", () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  let solved = 0, compared = 0;
  for (let k = 0; k < 400; k++) {
    const N = 3 + Math.floor(rnd() * 5);
    const node = () => Math.floor(rnd() * (N + 1));
    const pair = (): [number, number] => {
      const a = node();
      let b = node();
      while (b === a) b = node();
      return [a, b];
    };
    const els: Element[] = [V("v0", 1, pick([12, -12, 5, 18]), 0.05, 1)];
    for (let n = 1; n < N; n++) els.push(R(`c${n}`, n, n + 1, 10 ** (2 + 3 * rnd()))); // connected
    for (let n = 0; n < 4 + rnd() * 6; n++) {
      const [a, b] = pair();
      const kind = rnd();
      if (kind < 0.4) els.push(R(`r${n}`, a, b, 10 ** (1 + 5 * rnd())));
      else if (kind < 0.7) els.push(D(`d${n}`, a, b, pick(["1N4001", "1N4148", "1N34A", "1N4740", "1N4733", "LED_RED"] as const)));
      else if (kind < 0.9) {
        let e = node();
        while (e === a || e === b) e = node();
        els.push({ t: "Q", id: `q${n}`, c: a, b, e, m: pick([BJTS["2N3904"], BJTS["2N2904"]]) });
      } else els.push({ t: "V", id: `w${n}`, a, b, w: { kind: "dc", v: pick([3, 5, -5, 9]) }, rs: 0.05, ilim: 1 });
    }
    const c: Circuit = { nodeCount: N + 1, elements: els };
    const r = runSimulation({ seq: k, circuit: c, probes: Array.from({ length: N }, (_, n) => v(n + 1)), tStop: 0, tCapture: 0, dtMax: 1, maxPoints: 10 });
    if (!r.ok) {
      assert.ok(r.code);
      continue;
    }
    solved++;
    assert.ok(r.stats.kcl!.ratio <= 1, `network ${k}`);
    const ref = referenceDC(c);
    if (!ref) continue;
    compared++;
    // circuits with several stable states may differ; the residual check above still covers them
    const bistable = els.filter((e) => e.t === "Q").length > 1;
    if (!bistable) for (let n = 1; n <= N; n++) near(r.op[`v${n}`], ref[n], NONLIN, `network ${k} node ${n}`, 2e-3);
  }
  console.log(`   ${solved}/400 solved, ${compared} compared with the reference`);
  assert.ok(solved >= 396, `only ${solved} of 400 solved`);
  assert.ok(compared >= 300, `only ${compared} compared`);
});
