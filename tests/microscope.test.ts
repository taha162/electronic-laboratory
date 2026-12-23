/** The Physics Microscope says what the solver says, names the right operating state, and never touches the bench. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bjtEval, diodeEval, fetEval, VT } from "../src/sim/devices";
import { bjtAt, circuitAt, diodeAt, thermalVoltage } from "../src/sim/temperature";
import { BJTS, DIODES, FETS } from "../src/sim/models";
import { solveBench } from "./lib/what-if";
import { bjtRegion, diodeRegion, fetRegion, icAt, inspectPart, levelOfPart, REGIONS, show, type View } from "../src/lab/microscope";
import { NOT_HERE, SIGNS, WORDS } from "../src/lab/microWords";
import { dialsOf, liveChanges, buildWhatIf } from "../src/lab/whatIf";
import { circuitVersion } from "../src/lab/circuitVersion";
import { readSaveFile, saveFileText, type Snapshot } from "../src/store/bench";
import type { CustomPart, PartKind } from "../src/lab/types";
import { allSteps, analyse, emptyBench, stepBench } from "./lib/bench";
import { near } from "./lib/check";

type Loose = [id: string, kind: PartKind, pins: string[], opt?: { value?: number; model?: string }];
/** parts on the free breadboard, by column: "a5" is a socket, and "p12", "m12", "gnd" the trainer's */
export function board(parts: Loose[], extra: Partial<Snapshot> = {}): Snapshot {
  const jack = (x: string) => (/^[a-j]\d+$/.test(x) ? `m:bb.${x}` : `tr:ps.${x}`);
  let n = 0;
  const wires: Snapshot["wires"] = [];
  const customParts: CustomPart[] = parts.map(([id, kind, pins, opt], k) => {
    // every pin sits in a row of its own; a cord takes it to where it belongs
    const gpins = pins.map((x, i) => {
      const own = `m:bb.${"abcde"[i]}${20 + 5 * k + i}`;
      if (x !== "nc") wires.push({ id: `w${n++}`, a: own, b: jack(x), color: "black", kind: "wire" });
      return own;
    });
    return { id, kind, label: id, pins: gpins.map((g) => g.slice(2)), gpins, ...opt };
  });
  return { ...emptyBench("breadboard"), customParts, wires, ...extra };
}
const look = (s: Snapshot, id: string) => inspectPart(analyse(s).an, `u.${id}`)!;
const row = (v: View, sym: string) => v.rows.find((r) => r.sym === sym)!.value!;

const series = (kind: PartKind, model: string, r: number, reversed = false, supply = "p12") =>
  board([
    ["R1", "R", [supply, "a5"], { value: r }],
    ["X", kind, reversed ? ["gnd", "b5"] : ["b5", "gnd"], { model }],
  ]);
const ce = (rb: number, rc: number, model = "2N3904") => {
  const pnp = BJTS[model].polarity < 0;
  const vcc = pnp ? "m12" : "p12";
  return board([
    ["RB", "R", [vcc, "a5"], { value: rb }],
    ["RC", "R", [vcc, "a10"], { value: rc }],
    ["Q", pnp ? "PNP" : "NPN", ["b10", "b5", "gnd"], { model }],
  ]);
};
const fet = (kind: "NJF" | "NMOS", vg: "gnd" | "p5" | "m5", rd: number) =>
  board([
    ["RD", "R", ["p12", "a10"], { value: rd }],
    ["F", kind, ["b10", vg, "gnd"]],
  ]);

test("a silicon diode: the values are the solver's and the equation gives the same current", () => {
  const s = series("D", "1N4148", 10e3);
  const { r, b, an } = analyse(s);
  const v = inspectPart(an, "u.X")!;
  assert.equal(v.level, "full");
  assert.equal(v.region!.id, "forward");
  // the node voltage straight from the solver's result
  near(row(v, "V_{AK}"), r.nodeStats[b.nodeIndex("m:bb.b5") * 4], 1e-9, "V");
  near(row(v, "I"), diodeEval(row(v, "V_{AK}"), DIODES["1N4148"]).i, 1e-4, "I = Shockley(V)");
  near(row(v, "I"), (12 - row(v, "V_{AK}")) / 10e3, 2e-3, "and what the resistor passes");
  near(row(v, "P"), row(v, "V_{AK}") * row(v, "I"), 1e-4, "P = V·I");
  near(row(v, "r_d"), (1.75 * VT) / row(v, "I"), 1e-3, "r_d = nV_T/I");
  assert.equal(v.eqs.find((e) => e.id === "shockley")!.gives, show(row(v, "I"), "A"));
  // the operating point lies on the drawn curve
  const [x, y] = v.curve!.op!;
  const pts = v.curve!.lines[0].pts;
  const k = pts.findIndex((p) => p[1] >= y && p[0] > 0);
  assert.ok(pts[k - 1][0] <= x + 1e-9 && pts[k][0] >= x - 1e-9, "on the curve");
  assert.equal(v.rows.find((q) => q.sym === "r_d")!.basis, "derived");
  assert.equal(v.rows.find((q) => q.sym === "I")!.basis, "calc");
});

test("every operating state of a diode, a Zener and an LED", () => {
  assert.equal(look(series("D", "1N4148", 10e3, true), "X").region!.id, "reverse");
  assert.equal(look(series("Z", "1N4733", 1e3, true), "X").region!.id, "breakdown");
  assert.equal(look(series("Z", "1N4740", 1e3, true, "p5"), "X").region!.id, "reverse");
  assert.equal(look(series("LED", "LED_RED", 1e3), "X").region!.id, "forward");
  assert.equal(diodeRegion(DIODES["1N4148"], 0, 0).id, "zero");
  assert.equal(diodeRegion(DIODES["1N4148"], 0.05, diodeEval(0.05, DIODES["1N4148"]).i).id, "weak");
  const z = look(series("Z", "1N4733", 1e3, true), "X");
  near(-row(z, "V_{AK}"), 5.1, 0.02, "the Zener voltage");
  near(row(z, "I"), diodeEval(row(z, "V_{AK}"), DIODES["1N4733"]).i, 1e-3, "breakdown current");
  assert.equal(z.eqs.find((e) => e.id === "zener")!.gives, show(row(z, "I"), "A"));
});

test("a transistor in cut-off, active and saturated, NPN and PNP", () => {
  for (const model of ["2N3904", "C1815", "2N3906", "2N2904"]) {
    const m = BJTS[model],
      s = m.polarity;
    const a = look(ce(1e6, 1e3, model), "Q");
    assert.equal(a.region!.id, "active", model);
    const ideal = bjtEval(m, s * row(a, "V_{BE}"), s * row(a, "V_{BC}"));
    near(row(a, "I_C"), s * ideal.ic, 1e-3, `${model} I_C`);
    near(row(a, "I_B"), s * ideal.ib, 1e-3, `${model} I_B`);
    near(row(a, "I_E"), row(a, "I_C") + row(a, "I_B"), 1e-6, "Kirchhoff");
    assert.equal(Math.sign(row(a, "I_C")), s, "the direction of the current");
    for (const e of ["junction", "gain"]) assert.equal(a.eqs.find((q) => q.id === e)!.gives, show(Math.abs(row(a, "I_C")), "A"), `${model} ${e}`);
    near(row(a, "g_m"), Math.abs(row(a, "I_C")) / VT, 2e-3, "g_m");
    const sat = look(ce(47e3, 10e3, model), "Q");
    assert.equal(sat.region!.id, "sat", model);
    assert.ok(Math.abs(row(sat, "V_{CE}")) < 0.3 && row(sat, "I_C") / row(sat, "I_B") < m.bf * 0.9);
    // the curve for the present base current passes through the operating point
    near(icAt(m, s * row(sat, "I_B"), s * row(sat, "V_{CE}")), s * row(sat, "I_C"), 1e-3, "on the saturated part of the curve");
  }
  const off = look(board([["RC", "R", ["p12", "a10"], { value: 1e3 }], ["Q", "NPN", ["b10", "gnd", "gnd"]]]), "Q");
  assert.equal(off.region!.id, "cutoff");
  assert.equal(bjtRegion(BJTS["2N3904"], -5, 0.6).id, "inverse");
});

test("JFET and MOSFET: cut-off, ohmic and pinch-off by the solver's own square law", () => {
  const j = look(fet("NJF", "gnd", 1e3), "F");
  assert.equal(j.region!.id, "sat");
  near(row(j, "I_D"), fetEval(FETS["2SK30"], row(j, "V_{GS}"), row(j, "V_{DS}")).id, 1e-3, "I_D");
  assert.equal(j.eqs.find((e) => e.id === "square")!.gives, show(fetEval(FETS["2SK30"], row(j, "V_{GS}"), row(j, "V_{DS}")).id, "A"));
  assert.equal(look(fet("NJF", "m5", 1e3), "F").region!.id, "cutoff");
  assert.equal(look(fet("NJF", "gnd", 10e3), "F").region!.id, "ohmic");
  assert.ok(look(fet("NJF", "p5", 1e3), "F").warn, "a positive gate opens the gate junction, and it says so");
  const m = look(fet("NMOS", "p5", 470), "F");
  assert.equal(m.region!.id, "sat");
  near(row(m, "I_D"), 1.1e-3 * 9 * (1 + 0.01 * row(m, "V_{DS}")), 2e-3, "K·V_ov²(1+λV_DS)");
  near(row(m, "V_{ov}"), 3, 1e-3, "overdrive");
  assert.equal(look(fet("NMOS", "p5", 10e3), "F").region!.id, "ohmic");
  assert.equal(look(fet("NMOS", "gnd", 1e3), "F").region!.id, "cutoff");
  assert.equal(fetRegion(FETS.NMOS, 5, -1).id, "swapped");
});

test("resistor, capacitor and inductor have the two outer levels only", () => {
  const s = board([["R1", "R", ["p12", "a5"], { value: 1e3 }], ["R2", "R", ["b5", "gnd"], { value: 2e3 }], ["C1", "C", ["c5", "gnd"], { value: 1e-6 }]]);
  const r = look(s, "R2");
  assert.equal(r.level, "two");
  near(row(r, "V"), 8, 1e-3, "V");
  assert.equal(r.eqs[0].gives, show(row(r, "I"), "A"));
  const c = look(s, "C1");
  near(row(c, "Q"), 8e-6, 1e-3, "Q = CV");
  near(row(c, "I"), 0, 1, "no steady current", 1e-9);
  for (const k of ["R", "RV", "POT", "VR", "C", "CP", "L"]) assert.equal(levelOfPart(k), "two");
});

test("a part that is not supported, or has no operating point, says so and shows no state", () => {
  const s = series("D", "1N4148", 10e3);
  const { an } = analyse(s);
  for (const p of an.parts.values()) {
    const v = inspectPart(an, p.id)!;
    if (v.level !== "none") assert.ok(WORDS[p.kind] && SIGNS[p.kind], `${p.kind} has its words`);
    else {
      assert.ok(v.rows.length === 0 && v.region === null && v.curve === null, p.kind);
      assert.ok((NOT_HERE[p.kind] ?? NOT_HERE.other).ar.length > 20);
    }
  }
  assert.equal(levelOfPart("OA"), "none");
  assert.equal(inspectPart(an, "u.nothing"), null);
  const burnt = look({ ...s, damaged: ["u.X"] }, "X");
  assert.ok(burnt.state === "burnt" && !burnt.region && !burnt.rows.length && !burnt.curve, "burnt");
  const open = look(board([["X", "D", ["p12", "nc"], { model: "1N4148" }]]), "X");
  assert.ok(open.state === "open" && !open.known && !open.region && open.rows[0].value === null, "open: the voltage is unknown, not 0");
  const dead = look({ ...s, power: false }, "X");
  assert.ok(!dead.region || dead.region.id === "zero", "without power");
});

test("a circuit that changes with time: the instant of the largest current, and the share of each state", () => {
  const { an } = analyse(stepBench("ex2", 3).snap);
  const d = [...an.parts.values()].find((p) => p.kind === "D" && p.state === "active")!;
  const v = inspectPart(an, d.id)!;
  assert.ok(v.ac && v.region!.id === "forward");
  near(v.shares.reduce((a, s) => a + s.share, 0), 1, 1e-9, "shares add to the whole period");
  assert.ok(v.shares.some((s) => s.id === "forward") && v.shares.some((s) => s.id === "reverse"));
  near(row(v, "I"), diodeEval(row(v, "V_{AK}"), DIODES[d.value]).i, 0.01, "the same equation at that instant");
  const blocked = inspectPart(an, d.id, { phase: (v.phase + 0.5) % 1 })!;
  assert.equal(blocked.region!.id, "reverse");
});

test("all 58 steps: every part can be opened, every number is finite, and the equations agree with the solver", () => {
  let seen = 0;
  for (const st of allSteps()) {
    const { an } = analyse(stepBench(st.ex, st.i).snap);
    for (const p of an.parts.values()) {
      if (!p.onBoard) continue;
      const v = inspectPart(an, p.id, { heat: 0.5 })!;
      const where = `${st.ex}/${st.i} ${p.id} ${v.region?.id}`;
      for (const r of v.rows) assert.ok(r.value === null || Number.isFinite(r.value), `${where} ${r.sym}`);
      for (const e of v.eqs) assert.ok(!/NaN|Infinity|undefined/.test(`${e.used ?? ""} ${e.gives ?? ""}`), `${where} ${e.id}: ${e.used} = ${e.gives}`);
      // the formula renderer knows one pair of braces, not a pair inside another
      for (const e of [...v.eqs.flatMap((e) => [e.eq, e.used, e.gives]), ...v.rows.map((r) => r.eq)]) assert.ok(!/\{[^}]*\{/.test(e ?? ""), `${where}: ${e}`);
      for (const c of v.curve ? [v.curve] : []) assert.ok(c.x.max > c.x.min && c.y.max > c.y.min && c.lines.every((q) => q.pts.every((x) => x.every(Number.isFinite))), `${where} curve`);
      if (v.level !== "full" || !v.region) continue;
      seen++;
      const want = (sym: string) => row(v, sym);
      if (v.ac) continue; // the stored waveform has 256 points; the steady steps are compared exactly
      if (p.kind === "D" || p.kind === "Z" || p.kind === "LED") near(diodeEval(want("V_{AK}"), DIODES[p.value] ?? DIODES[p.def!.model ?? "LED_RED"]).i, want("I"), 1e-3, where, 1e-9);
      if (p.kind === "NPN" || p.kind === "PNP") near(BJTS[p.value].polarity * bjtEval(BJTS[p.value], BJTS[p.value].polarity * want("V_{BE}"), BJTS[p.value].polarity * want("V_{BC}")).ic, want("I_C"), 1e-3, where, 1e-9);
    }
  }
  assert.ok(seen > 60, String(seen));
});

test("temperature: about −2 mV/K at a silicon junction, less in germanium, and none at 27 °C", () => {
  const vAt = (m: { is: number; n: number }, i: number) => m.n * VT * Math.log(i / m.is + 1);
  for (const [name, lo, hi] of [["1N4148", -2.4, -1.6], ["1N4001", -2.4, -1.6], ["1N34A", -1.9, -1.3]] as const) {
    const m = DIODES[name];
    const slope = ((vAt(diodeAt(m, 37), 1e-3) - vAt(diodeAt(m, 17), 1e-3)) / 20) * 1e3;
    assert.ok(slope > lo && slope < hi, `${name}: ${slope.toFixed(2)} mV/K`);
    assert.equal(diodeAt(m, 27), m, "the bench's own temperature changes nothing");
  }
  const q = BJTS["2N3904"];
  const vbe = (t: number) => ((m) => m.nf * VT * Math.log(1e-3 / m.is))(bjtAt(q, t));
  const slope = ((vbe(37) - vbe(17)) / 20) * 1e3;
  assert.ok(slope > -2.4 && slope < -1.5, `V_BE: ${slope.toFixed(2)} mV/K`);
  assert.ok(bjtAt(q, 77).bf > q.bf * 1.2 && bjtAt(q, 77).bf < q.bf * 1.35, "β rises");
  near(thermalVoltage(77), VT * (350.15 / 300.15), 1e-12, "kT/q");
  // the equivalent model is the junction at that temperature, not an approximation of it
  const m = DIODES["1N4148"],
    t = 60,
    r = (t + 273.15) / 300.15;
  const is = m.is * r ** (3 / m.n) * Math.exp(((r - 1) * 1.11) / (m.n * VT * r));
  near(diodeEval(0.6, diodeAt(m, t)).i, is * (Math.exp(0.6 / (m.n * VT * r)) - 1), 1e-9, "same current");
  assert.ok(diodeAt(DIODES["1N4740"], 77).bv! > 10.2 && diodeAt(DIODES["1N4740"], 77).bv! < 10.6);
});

test("LED and FET do not follow the temperature, and the run says which parts stay behind", () => {
  const { an } = analyse(fet("NMOS", "p5", 470));
  assert.ok(!dialsOf(an, an.parts.get("u.F")!).some((d) => d.key === "temp"));
  assert.deepEqual(circuitAt(an.built.circuit, 60).fixed, ["u.F"]);
  const led = analyse(series("LED", "LED_RED", 1e3)).an;
  assert.ok(!dialsOf(led, led.parts.get("u.X")!).some((d) => d.key === "temp"));
});

test("what if: the hypothetical run follows theory and leaves the bench exactly as it was", () => {
  const s = series("D", "1N4148", 10e3);
  const before = JSON.stringify(s);
  const { an, b } = analyse(s);
  const kept = JSON.stringify(b.circuit);
  const p = an.parts.get("u.X")!;
  const dials = dialsOf(an, p);
  assert.deepEqual(dials.map((d) => d.key).sort(), ["r:u.R1", "temp", "v:src.ps.p12"], "its own circuit, nothing else");
  const now = inspectPart(an, "u.X")!;
  const half = inspectPart(solveBench(buildWhatIf(s, { "r:u.R1": 5e3 })), "u.X")!;
  near(row(half, "I"), (12 - row(half, "V_{AK}")) / 5e3, 2e-3, "half the resistor");
  const hot = inspectPart(solveBench(buildWhatIf(s, { temp: 77 })), "u.X", { temp: 77 })!;
  const slope = ((row(hot, "V_{AK}") - row(now, "V_{AK}")) / 50) * 1e3;
  assert.ok(slope > -2.4 && slope < -1.6, `${slope} mV/K in the circuit`);
  assert.equal(hot.eqs.find((e) => e.id === "shockley")!.gives, show(row(hot, "I"), "A"), "the equation holds at 77 °C too");
  near(hot.params.find((q) => q.sym === "n")!.value, 1.75, 1e-9, "n itself has not changed");
  const off = inspectPart(solveBench(buildWhatIf(s, { "v:src.ps.p12": 0 })), "u.X")!;
  near(row(off, "I"), 0, 1, "no supply", 1e-9);
  assert.equal(JSON.stringify(s), before);
  assert.equal(JSON.stringify(b.circuit), kept);
  assert.deepEqual(liveChanges(dials, { "r:u.R1": 10e3, "r:u.gone": 5, temp: 27 }), {}, "a change that changes nothing, or whose part is gone, is no change");
});

test("a knob, a gain and a threshold can be varied; parts of another circuit are not offered", () => {
  const s = ce(1e6, 1e3);
  const other = board([["RX", "R", ["p5", "a12"], { value: 1e3 }], ["RY", "R", ["b12", "gnd"], { value: 1e3 }]]);
  s.customParts.push(...other.customParts.map((p) => ({ ...p, gpins: p.gpins.map((g) => g.replace(/(\d+)$/, (n) => String(+n + 20))) })));
  s.wires.push(...other.wires.map((w) => ({ ...w, id: `o${w.id}`, a: w.a.replace(/(\d+)$/, (n) => String(+n + 20)) })));
  const { an } = analyse(s);
  const keys = dialsOf(an, an.parts.get("u.Q")!).map((d) => d.key);
  assert.ok(keys.includes("bf:u.Q") && keys.includes("r:u.RB") && keys.includes("r:u.RC") && !keys.includes("r:u.RX") && !keys.includes("v:src.ps.p5"), keys.join());
  const now = inspectPart(an, "u.Q")!,
    more = inspectPart(solveBench(buildWhatIf(s, { "bf:u.Q": 300 })), "u.Q")!;
  near(row(more, "I_C") / row(now, "I_C"), 2, 0.05, "twice the gain, twice the current");
});

test("one name per circuit: order, colours and ids do not matter, anything electrical does", () => {
  const s = series("D", "1N4148", 10e3);
  const v = circuitVersion(s);
  const same = { ...s, wires: [...s.wires].reverse().map((w, i) => ({ ...w, id: `z${i}`, a: w.b, b: w.a, color: "red" as const })), customParts: [...s.customParts].reverse() };
  assert.equal(circuitVersion(same), v);
  assert.equal(circuitVersion({ ...s, knobs: { ...s.knobs, "dvm.sel": 1 } }), v, "a display switch is no change");
  assert.equal(circuitVersion({ ...s, scope: { ...s.scope, tdiv: 5e-3 } }), v, "nor is the time base");
  const others = [
    { ...s, power: false },
    { ...s, knobs: { ...s.knobs, "adj.v": 0.31 } },
    { ...s, wires: s.wires.slice(1) },
    { ...s, damaged: ["u.X"] },
    { ...s, labMode: "real" as const },
    { ...s, dmmMode: "ohm" as const },
    { ...s, customParts: s.customParts.map((p) => (p.id === "R1" ? { ...p, value: 10001 } : p)) },
    { ...s, customParts: s.customParts.map((p) => (p.id === "X" ? { ...p, gpins: [...p.gpins].reverse() } : p)) },
  ].map(circuitVersion);
  assert.equal(new Set([v, ...others]).size, others.length + 1, "every electrical change has its own name");
});

test("a save with a part the simulator does not know is refused; damaged ids are repaired", () => {
  const s = series("D", "1N4148", 10e3);
  const file = (snapshot: unknown) => readSaveFile(saveFileText([{ id: "a", name: "x", date: 1, experimentId: null, step: 0, snapshot, results: {} } as never]));
  assert.ok(file(s).ok);
  const part = (k: number, o: object) => ({ ...s, customParts: s.customParts.map((p, i) => (i === k ? { ...p, ...o } : p)) });
  for (const [k, o] of [[1, { model: "1N9999" }], [1, { model: "constructor" }], [1, { model: "2N3904" }], [0, { value: 0 }], [0, { value: -5 }], [0, { value: 1e40 }], [0, { value: "10" }]] as const) assert.equal(file(part(k, o)).ok, false, JSON.stringify(o));
  const twice = file({ ...s, wires: s.wires.map((w) => ({ ...w, id: "same", color: "pink" })) });
  assert.ok(twice.ok);
  const w = twice.saves[0].snapshot.wires;
  assert.ok(new Set(w.map((x) => x.id)).size === w.length && w.every((x) => x.color === "black"));
});

test("the words exist in both languages for every region", () => {
  for (const r of Object.values(REGIONS)) assert.ok(r.name.en && r.name.ar && r.why.en && /[\u0600-\u06FF]/.test(r.why.ar));
});
