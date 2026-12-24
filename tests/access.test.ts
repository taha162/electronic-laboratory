/**
 * Reaching and reading the bench without a mouse: the arrows lead from any socket to any other, and
 * every socket has a name of its own language that no socket far from it shares.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ahead, DIR } from "../src/bench2d/arrow";
import { jackWorld, makeLayout, type P } from "../src/bench2d/geometry";
import { jackLabel } from "../src/lab/experimentActions";
import { MODULES } from "../src/lab/modules";
import { TRAINER_JACKS, TRAINER_KNOBS } from "../src/lab/trainer";
import { useBench } from "../src/store/bench";

for (const portrait of [false, true])
  test(`arrows: every socket and knob can be reached from every other (${portrait ? "upright" : "wide"} bench)`, () => {
    const L = makeLayout(portrait);
    for (const m of MODULES) {
      const ids = [...TRAINER_JACKS.map((j) => `tr:${j.id}`), ...m.jacks.filter((j) => !j.hidden).map((j) => `m:${j.id}`)];
      for (const carrying of [true, false]) {
        const all: { id: string; p: P }[] = ids.map((id) => ({ id, p: jackWorld(id, m, L)! }));
        if (!carrying) all.push(...TRAINER_KNOBS.map((k) => ({ id: k.id, p: [L.panel[0] + k.x, L.panel[1] + k.y] as P })));
        const next = new Map(all.map((s) => [s.id, Object.values(DIR).flatMap((d) => ahead(s.p, d, all)?.id ?? [])]));
        const back = new Map<string, string[]>(all.map((s) => [s.id, []]));
        for (const [a, to] of next) for (const b of to) back.get(b)!.push(a);
        const spread = (g: Map<string, string[]>) => {
          const seen = new Set([all[0].id]);
          for (const x of seen) for (const y of g.get(x)!) seen.add(y);
          return seen;
        };
        // reached from the first one, and the first one reached from it: so any from any
        const out = spread(next),
          home = spread(back);
        assert.deepEqual(all.filter((s) => !out.has(s.id) || !home.has(s.id)).map((s) => s.id), [], `${m.id}${carrying ? ", a cord in hand" : ""}`);
      }
    }
  });

test("sockets: a name in each language, without the app's own shorthand", () => {
  for (const lang of ["en", "ar"] as const) {
    useBench.setState({ lang });
    for (const m of MODULES)
      for (const j of m.jacks.filter((x) => !x.hidden)) {
        const n = jackLabel(`m:${j.id}`, m.id);
        assert.ok(n && !/undefined|block (p|bb)\b/.test(n), `${m.id} ${j.id}: ${n}`);
        if (lang === "en") assert.ok(!/[\u0600-\u06ff]/.test(n), n);
      }
  }
  assert.equal(jackLabel("m:p.v12", "kl23001"), "صف التغذية · +12V");
  assert.equal(jackLabel("m:bb.b5", "breadboard"), "العمود 5 · الثقب b");
  useBench.setState({ lang: "en" });
  assert.equal(jackLabel("m:p.gnd", "kl23004"), "supply row · GND");
  assert.equal(jackLabel("m:bb.tp3", "breadboard"), "top + rail · 3");
  // no two sockets on the table share a name, on any board, in any language
  for (const lang of ["en", "ar"] as const) {
    useBench.setState({ lang });
    for (const m of MODULES) {
      const all = [...m.jacks.filter((j) => !j.hidden).map((j) => `m:${j.id}`), ...TRAINER_JACKS.map((j) => `tr:${j.id}`)].map((j) => jackLabel(j, m.id));
      assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], `${m.id} ${lang}`);
    }
  }
});
