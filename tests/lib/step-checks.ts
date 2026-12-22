/** Checks that run on the reference wiring of every experiment step. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCircuit, planTiming } from "../../src/lab/netlist";
import { getModule } from "../../src/lab/modules";
import { TRAINER_JACKS } from "../../src/lab/trainer";
import { runSimulation } from "../../src/sim/solver";
import { allSteps, simulate, stats, stepBench } from "./bench";
import { fundamental, near } from "./check";
import { referenceAC, referenceDC } from "./reference";

const METERS = ["ch1", "ch2", "dmm", "dmm2", "dvm.v", "dvm.a", "m1", "m2", "m2.1a", "m3", "m4", "m4.1a"];

export function checkSteps(experiments: string[]) {
  for (const { ex, i, title } of allSteps().filter((s) => experiments.includes(s.ex)))
    test(`${ex}.${i} ${title}`, () => {
      const { snap, tdiv } = stepBench(ex, i);

      // the wiring exists: every cord, clip, lead and leg is on a socket of this bench
      const mod = getModule(snap.moduleId);
      assert.equal(mod.id, snap.moduleId, "board exists");
      const sockets = new Set([...TRAINER_JACKS.map((j) => `tr:${j.id}`), ...mod.jacks.filter((j) => !j.hidden).map((j) => `m:${j.id}`)]);
      for (const id of [...snap.wires.flatMap((w) => [w.a, w.b]), ...Object.values(snap.leads), ...snap.customParts.flatMap((p) => p.gpins)]) if (id) assert.ok(sockets.has(id), `socket ${id}`);
      for (const k of Object.values(snap.knobs)) assert.ok(Number.isFinite(k), "knob values");

      // it solves, repeats itself, obeys Kirchhoff and overloads nothing
      const { r, b } = simulate(snap, tdiv);
      assert.ok(r.ok, r.message);
      assert.equal(r.settled, true, "reached steady state");
      assert.ok(r.stats.kcl!.ratio <= 1, `KCL ratio ${r.stats.kcl!.ratio}`);
      for (const p of b.probes) if (p.id.startsWith("src:")) assert.ok(Math.max(...r.data[p.id].map(Math.abs)) < 1, `${p.id} within its limit`);
      for (const id in r.data) for (const x of r.data[id]) if (!Number.isFinite(x)) assert.fail(`${id} is not finite`);

      const op = referenceDC(b.circuit);
      const at = (id: string) => {
        const p = b.probes.find((q) => q.id === id)!;
        if (p.kind === "v") return op![p.a] - op![p.b];
        const e = b.circuit.elements.find((q) => q.id === p.el)!;
        assert.equal(e.t, "AM");
        return e.t === "AM" ? (op![e.a] - op![e.b]) / e.r! : NaN;
      };
      const tm = planTiming(b, tdiv);
      if (!tm.tStop) {
        // DC: every instrument against the independent reference
        assert.ok(op, "the reference method finds the operating point");
        for (const id of METERS) if (r.data[id]) near(stats(r, id)!.mean, at(id), 0.02, id, 1e-8);
        return;
      }

      // waveforms: four times finer steps after a much longer settling time must not change them
      const T = 1 / Math.min(...b.activeFreqs);
      const settle = Math.ceil(Math.max(Math.min(tm.tCapture, 3), 0.3, 40 * T) / T) * T;
      const window = tm.tStop - tm.tCapture;
      const fine = runSimulation({ seq: 2, circuit: b.circuit, probes: b.probes, tCapture: settle, tStop: settle + window, dtMax: tm.dtMax / 4, dtSettle: tm.dtSettle, maxPoints: 32000 });
      assert.ok(fine.ok, fine.message);
      for (const id of METERS) {
        const x = stats(r, id),
          y = stats(fine, id);
        if (!x || !y) continue;
        const scale = Math.max(Math.abs(y.max), Math.abs(y.min), 1e-6);
        for (const f of ["mean", "max", "min", "acRms"] as const) near(x[f], y[f], 0, `${id} ${f}`, 0.01 * scale);
        if (y.vpp > 0.02 * scale && y.freq) near(x.freq, y.freq, 0.005, `${id} frequency`);
      }

      // linear circuits and small-signal amplifiers: independent AC analysis about the reference bias
      const fg = b.circuit.elements.find((e) => e.id === "src.fg");
      const linear = !b.circuit.elements.some((e) => "DQF".includes(e.t));
      const small = fg?.t === "V" && fg.w.kind === "sine" && fg.w.amp <= 0.11;
      if (fg?.t === "V" && fg.w.kind === "sine" && (linear || small) && b.activeFreqs.length === 1) {
        assert.ok(op, "reference bias");
        const ph = referenceAC(b.circuit, op, fg.w.freq);
        for (const id of ["ch1", "ch2"]) {
          const p = b.probes.find((q) => q.id === id)!;
          if (p.kind !== "v" || b.open.has(id)) continue;
          const want = Math.hypot(ph[p.a][0] - ph[p.b][0], ph[p.a][1] - ph[p.b][1]);
          const got = fundamental(r.t, r.data[id], fg.w.freq);
          console.log(`   ${ex}.${i} ${id}: ${got.amp.toPrecision(4)} V, small-signal reference ${want.toPrecision(4)} V (${((got.amp / want - 1) * 100).toFixed(1)} %)`);
          near(got.amp, want, 0.05, `${id} amplitude`, 1e-5);
        }
      }
    });
}
