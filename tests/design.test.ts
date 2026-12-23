/**
 * The design engine (src/design): from a specification to a circuit on the free breadboard, checked by
 * the bench's own simulator. Wished-for values are compared with values worked out by hand here.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { checkDesign, tryBuilds, type Solve } from "../src/design/check";
import type { Proposal } from "../src/design/design";
import { designCircuit } from "../src/design/design";
import { makePlan } from "../src/design/make";
import { pickC, pickR } from "../src/design/pick";
import { KINDS, readDesign, type DesignKind } from "../src/design/record";
import { DESIGNS, fieldsOf, readSpec } from "../src/design/spec";
import { inStock, R_BASIC, R_E12, C_POLAR } from "../src/lab/stock";
import { getModule } from "../src/lab/modules";
import { buildCircuit } from "../src/lab/netlist";
import { modelFits } from "../src/sim/models";
import type { Snapshot } from "../src/store/bench";
import { design, solve } from "./lib/design";

/** an ordinary wish for each of the nine */
export const USUAL: Record<DesignKind, Record<string, unknown>> = {
  divider: { vs: 12, vo: 5, rl: 10e3 },
  led: { vs: 12, i: 10e-3 },
  lowpass: { fc: 1e3 },
  highpass: { fc: 500, rl: 10e3 },
  zener: { vs: 12, vo: 5, i: 10e-3 },
  half: { i: 10e-3 },
  bridge: { i: 20e-3 },
  ce: { vs: 12, gain: 50, rl: 10e3 },
  switch: { vs: 12 },
};
const made = new Map<DesignKind, Promise<Proposal>>();
const usual = (k: DesignKind) => made.get(k) ?? (made.set(k, design(k, USUAL[k]).then((d) => (assert.ok(d.ok), d))), made.get(k)!);
const got = (d: Proposal, id: string) => d.report.goals.find((g) => g.id === id)!.got!;
const refused = async (k: DesignKind, form: Record<string, unknown>, why: RegExp) => {
  const d = await design(k, form);
  assert.equal(d.ok, false, `${k} ${JSON.stringify(form)} should be refused`);
  if (d.ok) return;
  assert.match(d.why.map((x) => x.en).join(" "), why);
  assert.ok(d.fix.length && d.fix[0].en && d.fix[0].ar, "a way out is offered");
};

test("the nine circuits named to the student are the nine that are made", () => {
  assert.deepEqual(DESIGNS.map((d) => d.kind).sort(), [...KINDS].sort());
});

for (const k of KINDS)
  test(`${k}: an ordinary wish gives a circuit that passes, made only of parts and holes that exist`, async () => {
    const d = await usual(k);
    assert.ok(d.report.ok, JSON.stringify([d.report.goals, d.report.issues], null, 1));
    assert.ok(d.report.goals.length && d.report.goals.every((g) => g.got && g.ok));
    const holes = new Set(getModule("breadboard").jacks.map((j) => `m:${j.id}`));
    const seen = new Set<string>();
    for (const h of [...d.snap.customParts.flatMap((p) => p.gpins), ...d.snap.wires.flatMap((w) => [w.a, w.b]).filter((h) => h.startsWith("m:")), ...Object.values(d.snap.leads).filter((h): h is string => !!h)]) {
      assert.ok(holes.has(h), `${h} is a hole of the breadboard`);
      assert.ok(!seen.has(h), `${h} holds one leg or cord`);
      seen.add(h);
    }
    for (const p of d.snap.customParts) {
      assert.ok(inStock(p.kind, p.value, p.model) && modelFits(p.kind, p.model), `${p.id} is in the drawer`);
      assert.doesNotMatch(p.id, /^S\d+$|[.]/, "an id the experiment steps do not claim");
    }
    assert.equal(new Set(d.snap.customParts.map((p) => p.id)).size, d.snap.customParts.length);
    // the explanation is complete: reasons, equations with their numbers, assumptions, what stays open
    const p = d.plan;
    assert.ok(p.why.length && p.laws.length && p.assume.length && p.unsure.length && p.better.length);
    for (const r of p.roles) assert.ok(r.why.en && r.why.ar && r.name.ar && r.got);
    for (const l of p.laws) assert.ok(l.eq && l.used && l.gives && !/NaN|undefined|Infinity/.test(l.used + l.gives), l.id);
  });

test("every net of a plan is one node of the bench's netlist, and no two nets are joined", async () => {
  for (const k of KINDS) {
    const d = await usual(k);
    const b = buildCircuit(d.snap);
    const node = new Map<string, number>();
    for (const p of d.plan.pieces)
      p.nets.forEach((n, i) => {
        const at = b.nodeOf(d.snap.customParts.find((q) => q.id === p.id)!.gpins[i]);
        assert.equal(node.get(n) ?? at, at, `${k}: ${n} is one node`);
        node.set(n, at);
      });
    // the bridge stands on the transformer, not on the trainer's ground
    assert.equal(new Set(node.values()).size, node.size, `${k}: separate nets stay separate`);
  }
});

test("divider: loaded output by hand", async () => {
  const d = await usual("divider");
  const r = (id: string) => d.snap.customParts.find((p) => p.id === id)!.value!;
  // the meter's 10 MΩ stands beside the load
  const low = 1 / (1 / r("R2") + 1 / r("RL") + 1 / 10e6);
  assert.ok(Math.abs(got(d, "vo")[0] - (12 * low) / (low + r("R1"))) < 2e-3);
});
test("RC: the simulated cut-off is that of the parts, the scope's 1 MΩ included", async () => {
  for (const k of ["lowpass", "highpass"] as const) {
    const d = await usual(k);
    const v = (id: string) => d.snap.customParts.find((p) => p.id === id)?.value;
    const R = 1 / (1 / v("R1")! + 1 / (v("RL") ?? Infinity) + 1e-6);
    const f = 1 / (2 * Math.PI * R * v("C1")!);
    assert.ok(Math.abs(got(d, "fc")[0] / f - 1) < 0.01, `${k}: ${got(d, "fc")[0]} against ${f}`);
  }
});
test("Zener: held between the ends of the supply, with and without the load", async () => {
  const d = await design("zener", { vs: 12, vary: 0.2, vo: 5.1, i: 15e-3 });
  assert.ok(d.ok && d.report.ok);
  assert.ok(got(d, "iz")[0] >= 5e-3 * 0.999);
  assert.ok(got(d, "vo")[1] - got(d, "vo")[0] < 0.15);
  assert.ok(d.report.runs.length >= 4);
});
test("amplifier: a gain it cannot meet with one transistor is refused, one it can is met", async () => {
  await refused("ce", { vs: 6, gain: 280, rl: 1e3 }, /at most/);
  await refused("ce", { vs: 12, gain: 20, rl: 10e3, swing: 11 }, /cut off/);
  const d = await design("ce", { vs: 12, gain: 5, rl: 10e3 });
  assert.ok(d.ok && d.report.ok && Math.abs(got(d, "av")[0] / 5 - 1) < 0.2);
});

test("every specification of a spread of wishes ends in a circuit that passes or in a stated reason", async () => {
  const wishes: [DesignKind, Record<string, unknown>][] = [
    ["divider", { vs: 5, vo: 3.3, rl: 0, tol: 0.02 }],
    ["divider", { vs: 9, vo: 2, rl: 4.7e3, parts: "basic", aim: "close" }],
    ["divider", { vs: 12, vo: 6, rl: 1e3, imax: 0.02, vary: 0.03 }],
    ["led", { vs: 5, led: "LED_GRN", i: 5e-3, vary: 0.05 }],
    ["led", { vs: 18, led: "LED_YEL", i: 20e-3 }],
    ["lowpass", { fc: 159, rl: 100e3 }],
    ["lowpass", { fc: 40e3, tol: 0.05 }],
    ["highpass", { fc: 20 }],
    ["highpass", { fc: 9e3, parts: "basic" }],
    ["zener", { vs: 15, vo: 10, i: 8e-3 }],
    ["half", { i: 5e-3, rip: 0.5 }],
    ["bridge", { ac: "18", i: 20e-3, rip: 2, vo: 18 }],
    ["switch", { vs: 5, i: 5e-3, von: 3.3, led: "LED_GRN" }],
    ["switch", { vs: 9, von: 5, q: "C1815", i: 20e-3, parts: "basic" }],
  ];
  for (const [k, f] of wishes) {
    const d = await design(k, f);
    assert.ok(d.ok, `${k} ${JSON.stringify(f)}: ${!d.ok && d.why[0].en}`);
    assert.ok(d.report.ok, `${k} ${JSON.stringify(f)}: ${JSON.stringify([d.report.goals.filter((g) => !g.ok), d.report.issues])}`);
  }
});

test("wishes that contradict each other are refused with the reason", async () => {
  await refused("divider", { vs: 5, vo: 9, rl: 1e3 }, /lower than the supply/);
  await refused("divider", { vs: 12, vo: 5, rl: 10e3, vary: 0.1 }, /passes every change/);
  await refused("divider", { vs: 12, vo: 5, rl: 200 }, /load alone takes/);
  await refused("led", { vs: 5, vary: 0.2, tol: 0.1 }, /current moves/);
  await refused("zener", { vs: 12, vo: 7, i: 5e-3 }, /5\.1 V and 10 V/);
  await refused("zener", { vs: 6, vo: 5.1, i: 5e-3 }, /lowest the supply/);
  await refused("half", { ac: "18", i: 10e-3 }, /twice the peak/);
  await refused("half", { i: 50e-3, rip: 0.1 }, /three of the largest/);
  await refused("bridge", { i: 10e-3, vo: 25 }, /less than/);
  await refused("switch", { vs: 9, von: 6 }, /one adjustable supply/);
  await refused("lowpass", { fc: 200, rl: 4.7e3 }, /must stay below/);
});

test("an incomplete or impossible form names each field", () => {
  const f = (k: DesignKind, raw: Record<string, unknown>) => readSpec(k, raw).faults.map((x) => `${x.field}:${x.why}`);
  assert.deepEqual(f("divider", {}), ["vs:missing", "vo:missing", "rl:missing"]);
  assert.deepEqual(f("divider", { vs: 40, vo: "5", rl: NaN }), ["vs:high", "vo:number", "rl:number"]);
  assert.deepEqual(f("led", { vs: 1, led: "BLUE" }), ["vs:low", "led:choice"]);
  assert.deepEqual(f("switch", { vs: 12, q: "__proto__" }), ["q:choice"]);
  // what is not asked for is not taken over
  const s = readSpec("led", { vs: 12, evil: "x", constructor: 1 }).spec;
  assert.deepEqual(Object.keys(s.v).sort(), fieldsOf("led").map((x) => x.id).sort());
  assert.deepEqual(s.given, ["vs"]);
});

test("picking: singles before pairs within the margin, the nearest beyond it, power shared", () => {
  assert.deepEqual(pickR(1010, R_E12, true, { good: 0.05 })!.parts, [1000]);
  const p = pickR(1010, R_E12, true)!;
  assert.ok(p.parts.length === 2 && Math.abs(p.value / 1010 - 1) < 0.002);
  assert.ok(pickR(3300, R_BASIC, false)!.value === 2200 || pickR(3300, R_BASIC, false)!.value === 4700);
  const hot = pickR(100, R_E12, true, { power: () => 0.8, each: 0.25, many: 4 })!;
  assert.ok(hot.parts.length === 4 && Math.abs(hot.value / 100 - 1) < 0.05);
  assert.equal(pickR(100, R_E12, true, { power: () => 5, each: 0.25, many: 4 }), null);
  assert.equal(pickR(1000, R_E12, true, { side: "below", good: 0.1 })!.value <= 1000, true);
  assert.equal(pickC(150e-6, C_POLAR)!.value, 220e-6);
  assert.deepEqual(pickC(2.5e-3, C_POLAR, 3)!.parts.length, 3);
  assert.equal(pickC(4e-3, C_POLAR, 3), null);
  assert.equal(R_E12.length, 61);
  assert.ok(R_BASIC.every((r) => R_E12.includes(r)), "the old eleven values are among the new ones");
});

/* the check itself: it must not pass a circuit that is wrong */
const recheck = async (k: DesignKind, change: (s: Snapshot) => Snapshot, by: Solve = solve) => {
  const d = await usual(k);
  return checkDesign(change(d.snap), d.spec, d.at, by);
};
const part = (id: string, fn: (p: Snapshot["customParts"][number]) => object | null) => (s: Snapshot): Snapshot => ({ ...s, customParts: s.customParts.flatMap((p) => (p.id === id ? ((x) => (x ? [{ ...p, ...x }] : []))(fn(p)) : [p])) });
const says = (r: Awaited<ReturnType<typeof checkDesign>>, x: RegExp) => assert.ok(!r.ok && r.issues.some((i) => i.bad && x.test(i.text.en)), JSON.stringify(r.issues));

test("check: a changed value is measured, not assumed", async () => {
  const r = await recheck("divider", part("R1", () => ({ value: 4700 })));
  assert.equal(r.ok, false);
  assert.ok(r.goals[0].got![0] < 3 && !r.goals[0].ok);
  // a harmless change still passes
  assert.ok((await recheck("led", part("R1", () => ({ value: 910 })))).goals[0].ok);
  assert.ok((await recheck("led", part("R1", () => ({ value: 910 })))).issues.some((i) => !i.bad && /not in the drawer/.test(i.text.en)));
});
test("check: parts the wrong way round, missing, burnt, or dead", async () => {
  const turn = (p: { gpins: string[] }) => ({ gpins: [...p.gpins].reverse(), pins: [...p.gpins].reverse() });
  says(await recheck("half", part("C1", turn)), /wrong way round/);
  const led = await recheck("led", part("D1", turn));
  assert.ok(!led.ok && led.goals[0].got![0] < 1e-6);
  says(led, /reverse voltage/);
  assert.equal((await recheck("zener", part("D1", turn))).ok, false);
  const gone = await recheck("led", part("D1", () => null));
  assert.ok(!gone.ok && gone.goals[0].got === null, "a missing part is not measured as zero");
  says(await recheck("ce", (s) => ({ ...s, damaged: ["u.Q1"] })), /burnt out/);
  says(await recheck("divider", (s) => ({ ...s, power: false })), /switched off/);
  says(await recheck("led", (s) => ({ ...s, wires: s.wires.filter((w) => w.a !== "tr:ps.gnd") })), /No supply voltage/);
});
test("check: shorts, joined supplies, dead cords, a missing control cord", async () => {
  const cord = (a: string, b: string) => (s: Snapshot): Snapshot => ({ ...s, wires: [...s.wires, { id: "x", a, b, color: "red", kind: "wire" }] });
  says(await recheck("divider", cord("m:bb.tp30", "m:bb.tn1")), /ground/);
  says(await recheck("divider", cord("tr:ps.p5", "m:bb.tp30")), /joined to each other/);
  const idle = await recheck("divider", cord("m:bb.f1", "m:bb.f9"));
  assert.ok(idle.ok && idle.issues.some((i) => !i.bad && /nothing new/.test(i.text.en)));
  const d = await usual("switch");
  says(await recheck("switch", (s) => ({ ...s, wires: s.wires.filter((w) => w.color !== "yellow") })), /control cord/);
  assert.ok(d.report.goals.find((g) => g.id === "off")!.got![1] < 1e-5);
});
test("check: a part beyond its rating is named with its limit", async () => {
  const r = await recheck("led", part("R1", () => ({ value: 100 })));
  says(r, /takes .*W.*stands/);
  assert.ok(r.issues.some((i) => i.parts.includes("R1")));
});
test("check: a simulation without a solution, or one that has not settled, is never a success", async () => {
  const none = await recheck("divider", (s) => s, async () => null);
  assert.ok(!none.ok && !none.goals.length);
  says(none, /no solution/);
  const failed = await recheck("divider", (s) => s, async (k, b) => ((y) => y && { ...y, r: { ...y.r, ok: false } })(await solve(k, b)));
  assert.equal(failed.ok, false);
  says(await recheck("half", (s) => s, async (k, b) => ((y) => y && { ...y, r: { ...y.r, settled: false } })(await solve(k, b))), /not settled/);
});
test("a design no longer wanted stops, and a formula's miss is aimed at once more", async () => {
  const { spec } = readSpec("led", USUAL.led);
  assert.equal(await designCircuit(spec, solve, () => false), null);
  const tight = await design("switch", { vs: 5, i: 22e-3, tol: 0.006, q: "C1815" });
  assert.ok(tight.ok && tight.report.ok, "the simulator's answer corrects the estimate");
  // aiming elsewhere changes the parts
  const p = makePlan(readSpec("led", { vs: 12, i: 10e-3, aim: "close" }).spec, 1.2);
  assert.ok(p.ok && p.pieces[0].value! < 900);
});
test("real parts: the spread over builds with tolerances is wider than the ideal value", async () => {
  const d = await usual("divider");
  const t = (await tryBuilds(d.snap, d.spec, d.at, solve))!;
  assert.equal(t.n, 6);
  assert.ok(t.goal.got![1] - t.goal.got![0] > 0.02 && t.met <= 6);
  assert.ok(t.goal.got![0] > 4 && t.goal.got![1] < 6);
});

test("a record from a file: kept when sound, dropped when not, and never a signature without a name and a day", () => {
  const ok = { kind: "led", form: { vs: 12, i: 0.01 }, at: { a: "m:bb.a14", gnd: "m:bb.tn" }, checked: { version: "c1-x", ok: true } };
  assert.deepEqual(readDesign(ok), ok);
  assert.equal(readDesign({ ...ok, kind: "radio" }), null);
  assert.equal(readDesign(null), null);
  assert.deepEqual(readDesign({ ...ok, at: { a: "tr:ps.p5", b: 7 }, form: { vs: Infinity, led: {} } }), { ...ok, at: {}, form: {} });
  const built = { by: "طالب", on: "2026-12-01", got: { i: "9.8 mA" }, note: "", version: "c1-y" };
  assert.deepEqual(readDesign({ ...ok, built })!.built, built);
  assert.equal(readDesign({ ...ok, built: { ...built, by: "  " } })!.built, undefined);
  assert.equal(readDesign({ ...ok, built: { ...built, on: "yesterday" } })!.built, undefined);
});

test("the drawing of a design joins the same points as its circuit, for every design and variant", async () => {
  const { figureOf, namedParts } = await import("../src/ui/design/figures");
  const forms: [DesignKind, Record<string, unknown>][] = [
    ["divider", { vs: 12, vo: 5, rl: 10e3 }], ["divider", { vs: 12, vo: 3.3, rl: 0, aim: "close" }], ["led", { vs: 9 }], ["lowpass", { fc: 1000 }], ["lowpass", { fc: 1000, rl: 100e3 }], ["highpass", { fc: 300, rl: 10e3 }], ["highpass", { fc: 300 }],
    ["zener", { vs: 12, vo: 5.1, i: 10e-3 }], ["half", { i: 5e-3 }], ["bridge", { i: 20e-3 }], ["switch", { vs: 12 }],
    ["ce", { vs: 12, gain: 30, rl: 10e3 }], ["ce", { vs: 12, gain: 3, rl: 0 }], ["ce", { vs: 12, gain: 150, rl: 0, tol: 0.4 }], ["ce", { vs: 12, gain: 5, rl: 47e3 }],
  ];
  const seen = new Set<string>();
  for (const [kind, form] of forms) {
    const d = await design(kind, form);
    assert.ok(d.ok, `${kind} ${JSON.stringify(form)}`);
    const named = namedParts(d.plan, d.snap.customParts);
    seen.add(`${kind}:${Object.keys(named).join()}`);
    const { els } = figureOf(kind, named, "x");
    // the points of the drawing that are joined by lines; every ground sign is one point
    const boss = new Map<string, string>();
    const find = (k: string): string => (boss.has(k) && boss.get(k) !== k ? find(boss.get(k)!) : k);
    const join = (a: string, b: string) => void boss.set(find(a), find(b));
    const points = els.flatMap((e) => (e.t === "w" ? e.p : "a" in e ? [e.a, e.b] : e.t === "NPN" ? [[e.at[0] - 1.5, e.at[1]], [e.at[0] + 1, e.at[1] - 2], [e.at[0] + 1, e.at[1] + 2]] : "at" in e && e.t !== "txt" ? [e.at] : []));
    for (const e of els) {
      if (e.t === "gnd") join(e.at.join(), "gnd");
      if (e.t !== "w") continue;
      for (let k = 1; k < e.p.length; k++) {
        const [[x0, y0], [x1, y1]] = [e.p[k - 1], e.p[k]];
        for (const [x, y] of points) if (Math.abs((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) < 1e-9 && x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)) join([x, y].join(), e.p[k].join());
      }
    }
    const there = new Map<string, string>(),
      back = new Map<string, string>();
    const same = (point: string, net: string, what: string) => {
      const p = find(point);
      assert.equal(there.get(p) ?? net, net, `${kind} ${what}: this point is ${there.get(p)}, not ${net}`);
      assert.equal(back.get(net) ?? p, p, `${kind} ${what}: ${net} is drawn as two points`);
      there.set(p, net), back.set(net, p);
    };
    for (const r of d.plan.roles) {
      const e = els.find((x) => "l" in x && x.l === r.id) ?? els.find((x, i) => "a" in x && els[i + 1]?.t === "txt" && (els[i + 1] as { s: string }).s === r.id);
      assert.ok(e, `${kind}: ${r.id} is drawn`);
      const ps = d.plan.pieces.filter((x) => new RegExp(`^${r.id}[a-f]?$`).test(x.id));
      if (e.t === "NPN") [[e.at[0] + 1, e.at[1] - 2], [e.at[0] - 1.5, e.at[1]], [e.at[0] + 1, e.at[1] + 2]].forEach((q, i) => same(q.join(), ps[0].nets[i], r.id));
      else if ("a" in e) {
        const [a, b] = [ps[0].nets[0], ps.at(-1)!.nets[1]];
        // a resistor or a film capacitor may be drawn either way round
        const turned = (e.t === "R" || e.t === "C") && ((there.has(find(e.a.join())) && there.get(find(e.a.join())) !== a) || (back.has(a) && back.get(a) !== find(e.a.join())));
        same(e.a.join(), turned ? b : a, r.id);
        same(e.b.join(), turned ? a : b, r.id);
      }
    }
    assert.equal(els.filter((e) => "l" in e && e.l && e.t !== "AC").length + (kind === "bridge" ? 4 : 0), d.plan.roles.length, `${kind}: nothing else is drawn`);
  }
  assert.ok(seen.size >= 13, [...seen].join(" "));
});
