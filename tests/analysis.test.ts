/**
 * X-ray, current flow, schematic and inspector all read src/lab/analysis.ts. Here it is held to the
 * instruments, to Kirchhoff's laws at every socket, and to circuits worked out by hand.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { allSteps, analyse, emptyBench, simulate, stepBench, stats } from "./lib/bench";
import type { Analysis, Combo } from "../src/lab/analysis";
import type { Snapshot } from "../src/store/bench";
import type { Wire } from "../src/lab/types";

const w = (a: string, b: string, k = 0): Wire => ({ id: `w${k}-${a}-${b}`, a, b, color: "red", kind: "wire" });
const cords = (...p: [string, string][]) => p.map(([a, b], k) => w(a, b, k));
const near = (a: number, b: number, rel: number, abs: number, msg: string) => assert.ok(Math.abs(a - b) <= Math.max(rel * Math.max(Math.abs(a), Math.abs(b)), abs), `${msg}: ${a} against ${b}`);

/** at every socket: current arriving in the cords = current the component pins take */
function kirchhoff(an: Analysis, pick: (c: Combo) => number, tol: number, where: string) {
  const net = new Map<string, number>();
  const add = (v: string, x: number) => net.set(v, (net.get(v) ?? 0) + x);
  for (const c of an.cords.values()) {
    const i = pick(c.i);
    add(c.a, i);
    add(c.b, -i);
  }
  for (const p of an.parts.values()) for (const q of p.pins) add(q.jack, pick(q.into));
  for (const [v, x] of net) if (v !== "earth") assert.ok(Math.abs(x) <= tol, `${where}: ${x} A unaccounted for at ${v}`);
}

for (const { ex, i, title } of allSteps())
  test(`${ex}.${i + 1} ${title}: the views agree with the instruments and with Kirchhoff`, () => {
    const { snap, tdiv } = stepBench(ex, i);
    const plain = simulate(snap, tdiv).r;
    const { r, an } = analyse(snap, tdiv);
    assert.ok(r.ok && r.detail);
    // asking for the detail changes nothing the instruments show
    for (const id in plain.data) assert.deepEqual(r.data[id], plain.data[id], id);
    assert.deepEqual(r.nodeStats, plain.nodeStats);

    // the solver's own allowance (1 nA or 1e-6 of the largest current, per node) adds up along a net
    const tol = 1e-8 + 2e-6 * an.extremes().i;
    kirchhoff(an, (c) => an.current(c).mean, tol, "mean");
    if (an.period) for (const ph of [0, 0.13, 0.5, 0.77]) kirchhoff(an, (c) => an.pickI(c, "inst", ph), tol, `phase ${ph}`);

    const open = an.built.open;
    // multimeters and panel meters: same quantity, same two sockets
    for (const [id, v, com] of [["dmm", "dmm.v", "dmm.com"], ["dmm2", "dmm2.v", "dmm2.com"], ["m1", "tr:m1.p", "tr:m1.n"], ["dvm.v", "tr:dvm.v", "tr:dvm.com"]] as const) {
      const p = an.parts.get(id);
      if (!p || open.has(id)) continue;
      const m = stats(r, id)!;
      if (p.kind === "VM") {
        const x = an.between(an.netOf(v)!, an.netOf(com)!)!;
        near(x.mean, m.mean, 0.01, 2e-3 * Math.max(1, m.max - m.min), `${id} mean voltage`);
        near(x.rms, m.rms, 0.02, 2e-3, `${id} RMS voltage`);
      } else if (p.kind === "AMM") {
        const x = an.current(p.pins[0].into);
        near(x.mean, m.mean, 0.015, 1e-8 + 0.002 * (m.max - m.min), `${id} mean current`);
        near(x.rms, m.rms, 0.02, 1e-8, `${id} RMS current`);
        // the same current is in the lead that brings it there
        const lead = an.cords.get(`lead:${id}.v`);
        if (lead) near(an.current(lead.i).mean, -x.mean, 1e-6, tol, `${id} lead`);
      }
    }
    for (const [ch, tip] of [["ch1", "osc.ch1"], ["ch2", "osc.ch2"]] as const) {
      if (!snap.leads[tip] || open.has(ch)) continue;
      const m = stats(r, ch)!,
        x = an.between(an.netOf(tip)!, an.netOf("osc.ch1g")!)!;
      near(x.rms, m.rms, 0.02, 5e-3, `${ch} RMS`);
      near(x.max, m.max, 0.03, 0.01, `${ch} max`);
    }
  });

/* ---------------------------------------------------------------- */
/* worked by hand                                                     */
/* ---------------------------------------------------------------- */
const bench = (moduleId: string, over: Partial<Snapshot>): Snapshot => ({ ...emptyBench(moduleId), ...over });

test("a loop of +12 V through R4 = 10 kΩ: 1.2 mA in every cord, with its direction", () => {
  const an = analyse(bench("kl23001", { wires: cords(["tr:ps.p12", "m:c.tp1"], ["m:c.tp2", "tr:ps.gnd"]) })).an;
  const [a, b] = an.built.snap.wires.map((x) => an.current(an.cords.get(x.id)!.i).mean);
  near(a, 1.2e-3, 1e-3, 0, "supply cord");
  near(b, 1.2e-3, 1e-3, 0, "return cord");
  const r4 = an.parts.get("m.R4")!;
  assert.equal(r4.state, "active");
  near(an.current(r4.pins[0].into).mean, 1.2e-3, 1e-3, 0, "R4");
  near(an.netOf("m:c.tp1")!.v!.mean, 12, 1e-3, 0, "TP1");
  assert.equal(an.netOf("m:c.tp2")!.state, "ground");
});

test("the same loop fed from −12 V: the current runs the other way", () => {
  const an = analyse(bench("kl23001", { wires: cords(["tr:ps.m12", "m:c.tp1"], ["m:c.tp2", "tr:ps.gnd"]) })).an;
  near(an.current(an.cords.get(an.built.snap.wires[0].id)!.i).mean, -1.2e-3, 1e-3, 0, "supply cord");
  near(an.netOf("m:c.tp1")!.v!.mean, -12, 1e-3, 0, "TP1");
});

test("open circuit: no current anywhere, the open end follows the supply, a free socket floats", () => {
  const an = analyse(bench("kl23001", { wires: cords(["tr:ps.p12", "m:c.tp1"]) })).an;
  const r4 = an.parts.get("m.R4")!;
  assert.equal(r4.state, "open");
  assert.equal(an.current(an.cords.get(an.built.snap.wires[0].id)!.i).mean, 0);
  // what a multimeter would show there
  near(an.netOf("m:c.tp2")!.v!.mean, 12, 1e-3, 0, "open end of R4");
  assert.equal(an.netOf("m:c.d12a")!.state, "floating");
  assert.equal(an.netOf("m:c.d12a")!.v, null);
  assert.equal(an.netOf("m:c.gnd")!.state, "ground");
});

test("an unloaded supply socket shows its voltage; the unconnected transformer winding floats", () => {
  const an = analyse(emptyBench("kl23001")).an;
  near(an.netOf("tr:ps.m5")!.v!.mean, -5, 1e-6, 0, "−5V");
  assert.equal(an.netOf("tr:ac.a")!.state, "floating");
  const off = analyse(bench("kl23001", { power: false })).an;
  assert.equal(off.netOf("tr:ps.p12")!.state, "floating");
});

test("neighbouring sockets are not connected until something joins them", () => {
  const an = analyse(bench("kl23001", { wires: cords(["tr:ps.p5", "m:a.d1k"]) })).an;
  assert.notEqual(an.netOf("m:a.d1k")!.id, an.netOf("m:a.d2k")!.id);
  assert.equal(an.netOf("m:a.d2k")!.state, "floating");
});

test("a component with both ends on one point is a short and carries nothing", () => {
  const an = analyse(bench("kl23001", { wires: cords(["tr:ps.p12", "m:c.tp1"], ["m:c.tp1", "m:c.tp2"]) })).an;
  assert.equal(an.parts.get("m.R4")!.state, "short");
});

test("a dead short on a supply shows the limited current in the cord", () => {
  const an = analyse(bench("kl23001", { wires: cords(["tr:ps.p5", "tr:ps.gnd"]) })).an;
  const i = an.current(an.cords.get(an.built.snap.wires[0].id)!.i).mean;
  assert.ok(i > 0.95 && i < 1.3, `${i} A`);
});

test("two cords in parallel share the current, and say so", () => {
  const an = analyse(bench("kl23001", { wires: [...cords(["tr:ps.p12", "m:c.tp1"], ["tr:ps.p12", "m:c.tp1"], ["m:c.tp2", "tr:adj.gnd"])] })).an;
  const [a, b, c] = an.built.snap.wires.map((x) => an.cords.get(x.id)!);
  assert.ok(a.shared && b.shared && !c.shared);
  near(an.current(a.i).mean, 0.6e-3, 1e-3, 0, "each half");
  near(an.current(a.i).mean + an.current(b.i).mean, an.current(c.i).mean, 1e-5, 0, "together");
});

test("transistor pins: emitter current = collector + base", () => {
  const { snap, tdiv } = stepBench("ex5", 0);
  const an = analyse(snap, tdiv).an;
  let seen = 0;
  for (const p of an.parts.values()) {
    if (p.kind !== "NPN" || p.state !== "active") continue;
    const [c, b, e] = p.pins.map((q) => an.current(q.into).mean);
    near(c + b, -e, 1e-9, 1e-15, p.id);
    seen++;
  }
  assert.ok(seen > 0);
});

test("time-varying: RMS, mean and the instant of a 1 kHz, 10 Vpp sine across R4", () => {
  const s = emptyBench("kl23001");
  const an = analyse({ ...s, knobs: { ...s.knobs, "fg.range": 2, "fg.freq": 0, "fg.func": 0, "fg.amp": Math.SQRT1_2 }, wires: cords(["tr:fg.out", "m:c.tp1"], ["m:c.tp2", "tr:fg.gnd"]) }).an;
  const n = an.netOf("m:c.tp1")!;
  near(an.period, 1e-3, 1e-9, 0, "period");
  const k = 10000 / 10050;
  near(an.pickV(n, "rms", 0)!, (5 * k) / Math.SQRT2, 2e-3, 0, "RMS");
  near(an.pickV(n, "mean", 0)!, 0, 0, 5e-3, "mean");
  near(an.pickV(n, "inst", 0.25)!, 5 * k, 2e-3, 0, "a quarter period in");
  near(an.pickV(n, "inst", 0.75)!, -5 * k, 2e-3, 0, "three quarters in");
  const r4 = an.parts.get("m.R4")!;
  near(an.pickI(r4.pins[0].into, "inst", 0.75), -5 / 10050, 2e-3, 0, "current turned round");
});

test("the path between two places runs through the components that join them", () => {
  const an = analyse(bench("kl23001", { wires: cords(["tr:ps.p12", "m:c.tp1"], ["m:c.o2", "m:c.d12a"], ["m:c.d12k", "m:c.g2"]) })).an;
  const p = an.path({ kind: "net", jack: "tr:ps.p12" }, { kind: "net", jack: "m:c.g4" })!;
  assert.deepEqual(p.parts, ["m.R4", "m.CR12"]);
  assert.equal(p.ground, false);
  assert.equal(an.path({ kind: "net", jack: "tr:ps.p12" }, { kind: "part", id: "m.CR1" }), null);
});
