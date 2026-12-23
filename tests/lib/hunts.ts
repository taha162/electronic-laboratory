/**
 * Every challenge of the Fault Hunt, in both lab modes: the fault makes the symptom, the readings a
 * careful student takes rule out everything else, the true cause reproduces them, the repair brings
 * the circuit back, and starting again gives the same bench.
 */
import "./storage";
import test from "node:test";
import assert from "node:assert/strict";
import { buildCircuit, planTiming } from "../../src/lab/netlist";
import { runSimulation } from "../../src/sim/solver";
import { Analysis } from "../../src/lab/analysis";
import { HUNTS, HUNT_BY_ID, asFault, foundBench, healed, healthyBench, placesOf, sameClaim, whatsOf, type Hunt } from "../../src/lab/hunts";
import { assess, checkRepair, differs, informative, judge, markRight, NO_WORK, observe, pointValue, reference, ruledOut, showsSymptom, supposed, takeReading, type HuntReading, type HuntWork, type Inst, type Sim, type Solved } from "../../src/lab/hunt";
import type { DmmMode, Snapshot } from "../../src/store/bench";
import type { LabMode } from "../../src/lab/realism";
import { getModule } from "../../src/lab/modules";
import { TRAINER_JACKS } from "../../src/lab/trainer";

const cache = new Map<string, Solved | null>();
const sim: Sim = async (s) => {
  const b = buildCircuit(s);
  const tm = planTiming(b, s.scope.tdiv);
  const key = b.key + JSON.stringify([tm, s.scope, s.knobs, s.wires.map((w) => w.id)]);
  if (cache.has(key)) return cache.get(key)!;
  const r = runSimulation({ seq: 1, circuit: b.circuit, probes: b.probes, ...tm, maxPoints: 4000, detail: true });
  const y = r.ok ? { r, b } : null;
  cache.set(key, y);
  return y;
};

type Take = [inst: Inst, mode: string, red: string, com: string, power?: boolean];
const at = (s: Snapshot, [inst, mode, red, com, power = true]: Take): Snapshot => {
  if (inst === "dmm") return { ...s, power, dmmMode: mode as DmmMode, leads: { ...s.leads, "dmm.v": red, "dmm.com": com } };
  if (inst === "ch1" || inst === "ch2") {
    const k = inst === "ch1" ? 0 : 1;
    const ch = s.scope.ch.map((c, i) => (i === k ? { ...c, coupling: mode as "DC" | "AC" } : c)) as Snapshot["scope"]["ch"];
    return { ...s, power, scope: { ...s.scope, ch }, leads: { ...s.leads, [`osc.${inst}`]: red, [`osc.${inst}g`]: com } };
  }
  return s;
};
const G = "tr:ps.gnd";
/** what a careful student measures, and the repair */
const EXPERT: Record<string, { take: Take[]; repair: (s: Snapshot) => Snapshot }> = {
  negative: {
    take: [["dmm", "dcv", "m:c.tp3", "m:c.tp4"], ["ch1", "DC", "m:c.tp3", "m:c.tp4"], ["dmm", "diode", "m:c.tp3", "m:c.tp1", false]],
    repair: (s) => ({ ...s, hidden: [] }),
  },
  nocurrent: {
    take: [["m2", "dca", "", ""], ["dmm", "dcv", "m:a.q2c", "m:a.q2e"], ["dmm", "dcv", "tr:m2.n", G], ["dmm", "dcv", "tr:m2.p", "tr:m2.n"], ["dmm", "dcv", "m:p.v12", G]],
    // a new cord in place of the old one
    repair: (s) => ({ ...s, wires: s.wires.map((w) => (w.id === "H6" ? { ...w, id: "new" } : w)) }),
  },
  half: {
    take: [["ch1", "DC", "m:c.tp3", "m:c.tp4"], ["dmm", "acv", "m:c.tp2", "m:c.ct"], ["dmm", "acv", "m:c.tp1", "m:c.ct"], ["dmm", "dcv", "m:c.tp3", "m:c.tp4"]],
    repair: (s) => ({ ...s, wires: s.wires.map((w) => (w.a === "tr:ac.ct" && w.b === "m:c.tp2" ? { ...w, id: "new", a: "tr:ac.b" } : w)) }),
  },
  gain: {
    take: [["dmm", "dcv", "m:a.qc", "m:a.tp3"], ["ch2", "DC", "m:a.tp5", G], ["ch1", "AC", "m:a.qb", G], ["ch1", "AC", "m:a.tp3", G]],
    repair: (s) => ({ ...s, hidden: [] }),
  },
  flatbottom: {
    take: [["dmm", "dcv", "m:a.qc", "m:a.tp3"], ["ch2", "DC", "m:a.tp5", G], ["ch1", "DC", "m:a.tp1", G]],
    repair: (s) => ({ ...s, knobs: { ...s.knobs, vr4: 0.95 } }),
  },
  bothflat: {
    take: [["dmm", "dcv", "m:a.qc", "m:a.tp3"], ["ch2", "DC", "m:a.tp5", G], ["ch1", "DC", "m:a.tp1", G]],
    repair: (s) => ({ ...s, knobs: { ...s.knobs, "fg.amp": 0.03 } }),
  },
  neveron: {
    take: [["dmm", "dcv", "m:c.c1", "m:c.e1"], ["dmm", "dcv", "tr:ps.p5", G], ["dmm", "dcv", "m:c.p5", G]],
    repair: (s) => ({ ...s, wires: s.wires.map((w) => (w.id === "H1" ? { ...w, id: "new", b: "m:c.p5" } : w)) }),
  },
  burns: {
    take: [["dmm", "dcv", "m:e.A", "m:e.k4"], ["dmm", "ohm", "m:e.r2", "m:e.A", false], ["dmm", "dcv", "m:e.r2", "m:e.A"]],
    repair: (s) => ({ ...s, hidden: [], damaged: [] }),
  },
  nooutput: {
    take: [["dmm", "acv", "m:c.tp3", "m:c.tp4"], ["ch1", "DC", "m:c.tp3", "m:c.tp4"], ["dmm", "dcv", "m:c.tp3", "m:c.tp4"]],
    repair: (s) => at({ ...s, power: true }, ["dmm", "dcv", "m:c.tp3", "m:c.tp4"]),
  },
  cutoff: {
    take: [["dmm", "dcv", "m:a.tp4", "m:a.tp3"], ["dmm", "dcv", "m:a.tp4", "m:a.qc"], ["dmm", "dcv", "m:a.qb", "m:a.tp3"], ["dmm", "dcv", "m:a.qc", "m:a.tp3"]],
    repair: (s) => at({ ...s, power: true }, ["dmm", "dcv", "m:a.qc", "m:a.tp3"]),
  },
  noclamp: {
    take: [["ch2", "AC", "m:d.out", G], ["dmm", "dcv", "m:d.out", G], ["ch2", "DC", "m:d.out", G]],
    repair: (s) => at({ ...s, power: true }, ["ch2", "DC", "m:d.out", G]),
  },
};
const solve = async (s: Snapshot) => {
  const y = await sim(s);
  assert.ok(y, "the bench has a solution");
  return y;
};
async function measureAll(h: Hunt, mode: LabMode): Promise<HuntReading[]> {
  const found = { ...foundBench(h), labMode: mode };
  const rs: HuntReading[] = [];
  for (const t of EXPERT[h.id].take) {
    const r = await takeReading(h, await solve(at(found, t)), t[0], "", rs.length + 1, sim);
    assert.ok(r, `${h.id}: ${t.join(" ")} is connected`);
    r.mark = r.ref && differs(r.obs, r.ref) ? "n" : "y";
    rs.push(r);
  }
  return rs;
}

export function everyHunt(mode: LabMode) {
  for (const h of HUNTS)
    test(`${h.id} (${mode})`, async (t) => {
      const found = { ...foundBench(h), labMode: mode };
      const good = await reference(h, mode, sim);
      assert.ok(good);
      const now = await solve(found);
      const an = new Analysis(now.b, now.r);

      await t.test("the healthy bench works and the found one does not", async () => {
        assert.equal((await checkRepair(h, { ...healthyBench(h), labMode: mode }, good.points, sim)).ok, true);
        assert.equal((await checkRepair(h, found, good.points, sim)).ok, false);
        const off = h.points.filter((p, k) => Math.abs((pointValue(an, p) ?? 0) - good.points[k]) > 0.05 * Math.abs(good.points[k])).length;
        if (h.kind === "circuit") assert.ok(off > 0, "a circuit fault changes the circuit");
        else assert.equal(off, 0, "a measurement fault leaves the circuit alone");
      });

      const rs = await measureAll(h, mode);
      await t.test("the readings show it and rule out the rest", async () => {
        assert.ok(rs.every((r) => r.faulty));
        assert.equal(rs.some(showsSymptom), h.kind === "circuit");
        assert.deepEqual(ruledOut(h, rs), h.suspects.map(() => true), JSON.stringify(rs.map((r) => [r.inst, r.obs, r.ref, r.sus])));
        assert.ok(rs.filter((r) => informative(h, r)).length >= 3, `only ${rs.filter((r) => informative(h, r)).length} tell something`);
        assert.ok(rs.every((r) => markRight(r)));
      });

      await t.test("the true cause gives these readings, every other claim is answered", async () => {
        const f = asFault(h.truth);
        if (f)
          for (const r of rs) {
            const y = await solve({ ...healed(h, r.snap), damaged: r.snap.damaged, hidden: [f] });
            assert.equal(differs(observe(y, r.inst), r.obs), false, `${r.inst} ${r.red}`);
          }
        assert.equal((await judge(h, h.truth, [], sim)).kind, "right");
        for (const c of h.suspects) {
          const v = await judge(h, c, rs, sim);
          assert.ok(v.kind === "against" || v.kind === "look", `${c.where} ${c.what}: ${v.kind}`);
          if (asFault(c)) assert.equal((await judge(h, c, [], sim)).kind, "fits", "nothing is said without readings");
        }
        for (const p of h.partial ?? []) assert.equal((await judge(h, p.claim, rs, sim)).kind, "partial");
      });

      await t.test("the cause and the suspects can be chosen", () => {
        const p = placesOf(h, good.parts);
        const all = Object.values(p).flat();
        for (const c of [h.truth, ...h.suspects, ...(h.partial ?? []).map((x) => x.claim)]) {
          assert.ok(all.includes(c.where), `${c.where} among ${all}`);
          assert.ok(whatsOf(h, c.where).includes(c.what), `${c.where}: ${c.what}`);
        }
        assert.ok(all.length >= 8, "a list too long to guess from");
      });

      await t.test("the repair works, and the marks follow the work", async () => {
        const after = EXPERT[h.id].repair(found);
        const c = await checkRepair(h, after, good.points, sim);
        assert.equal(c.ok, true, JSON.stringify(c.points));
        const full: HuntWork = { ...NO_WORK, readings: rs, claims: [{ claim: h.truth, verdict: "right" }], repaired: true, answers: [h.ask.right] };
        assert.equal(assess(h, full).total, 100);
        assert.ok(assess(h, { ...full, readings: [] }).total <= 45, "the right answer alone is not enough");
        assert.equal(assess(h, { ...full, hints: 3 }).total, 90);
        assert.equal(assess(h, { ...full, swaps: 1 }).repair, 10);
        assert.equal(assess(h, { ...full, revealed: true }).total, 0);
        const guess = h.suspects.map((s) => ({ claim: s, verdict: "fits" as const }));
        assert.ok(assess(h, { ...full, claims: [...guess, ...full.claims] }).diagnosis <= 8);
      });
    });
}

export function theRest() {
test("there are at least four circuit faults and two measurement faults, each complete in both languages", () => {
  assert.ok(HUNTS.filter((h) => h.kind === "circuit").length >= 4);
  assert.ok(HUNTS.filter((h) => h.kind === "measure").length >= 2);
  assert.equal(new Set(HUNTS.map((h) => h.id)).size, HUNTS.length);
  for (const h of HUNTS) {
    const texts = [h.title, h.brief, h.cause, h.ask.q, h.ask.why, ...h.hints, ...h.ask.options, ...h.points.map((p) => p.name), ...(h.partial ?? []).map((p) => p.say)];
    for (const x of texts) assert.ok(x.en.trim() && x.ar.trim() && /[\u0600-\u06ff]|^\W*[\dA-Z]/.test(x.ar), `${h.id}: ${x.en}`);
    assert.ok(h.hints.length >= 3 && h.ask.options.length === 3 && h.ask.right < 3);
    assert.ok(EXPERT[h.id], `${h.id} has an expert`);
  }
});

test("starting a challenge again gives exactly the same bench, on sockets that exist", () => {
  for (const h of HUNTS) {
    assert.deepEqual(foundBench(h), foundBench(h));
    const s = foundBench(h);
    const mod = new Set(getModule(s.moduleId).jacks.filter((j) => !j.hidden).map((j) => `m:${j.id}`));
    const tr = new Set(TRAINER_JACKS.map((j) => `tr:${j.id}`));
    for (const j of [...s.wires.flatMap((w) => [w.a, w.b]), ...Object.values(s.leads), ...h.points.flatMap((p) => [p.red, p.com])]) if (j) assert.ok(mod.has(j) || tr.has(j), `${h.id}: ${j}`);
  }
});

test("a reading taken after the repair is no evidence, and the found bench is not touched by judging", async () => {
  const h = HUNT_BY_ID.gain;
  const before = JSON.stringify(foundBench(h));
  const fixed = { ...foundBench(h), hidden: [] };
  const r = await takeReading(h, await solve(at(fixed, ["ch2", "DC", "m:a.tp5", G])), "ch2", "", 1, sim);
  assert.equal(r!.faulty, false);
  assert.equal(informative(h, r!), false);
  assert.equal(JSON.stringify(foundBench(h)), before);
  assert.equal(supposed(h, foundBench(h), { where: "i.dmm", what: "leads" }), null);
  assert.ok(!sameClaim(h.truth, h.suspects[0]));
});
}
