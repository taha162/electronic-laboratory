/** The parts in three dimensions: each has its names, its layers, and a place for every word; none leaves anything broken. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Vector3, type Material, type Mesh } from "three";
import { bands, FORM, PARTS3D } from "../src/parts3d/names";
import { build, drop } from "../src/parts3d/models";
import { EXPERIMENTS } from "../src/lab/experiments";
import { MODULES } from "../src/lab/modules";

// lettering is drawn on a canvas, which only a browser has
const ink = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 100 }) : () => {}), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => ink }), body: {} }, getComputedStyle: () => ({ fontFamily: "Arial" }) });

const AR = /[\u0600-\u06ff]/;

test("3D parts: every one is named in both languages, once", () => {
  assert.equal(new Set(PARTS3D.map((p) => p.id)).size, PARTS3D.length);
  for (const p of PARTS3D) assert.ok(p.name.en.trim() && !AR.test(p.name.en) && AR.test(p.name.ar), p.id);
});

test("3D parts: every kind of the boards that has an inside has a form", () => {
  const ids = new Set(PARTS3D.map((p) => p.id));
  for (const [kind, id] of Object.entries(FORM)) assert.ok(ids.has(id), kind);
  const kinds = new Set([...Object.values(MODULES).flatMap((m) => m.parts), ...EXPERIMENTS.flatMap((e) => e.steps.flatMap((s) => s.parts ?? []))].map((p) => p.kind));
  // the loudspeaker and the switch, and a pair of sockets for a part of one's own
  const without = [...kinds].filter((k) => !FORM[k] && !["SPK", "SW", "EXT"].includes(k));
  assert.deepEqual(without, []);
});

test("3D parts: a resistor carries the bands of its value", () => {
  // the colour code: 0 black, 1 brown, 2 red, 3 orange, 4 yellow, 5 green, 6 blue, 7 violet, 8 grey, 9 white; then a power of ten
  for (const [ohms, want] of [[1000, [1, 0, 2]], [4700, [4, 7, 2]], [220, [2, 2, 1]], [10, [1, 0, 0]], [1e6, [1, 0, 5]], [33000, [3, 3, 3]], [99.9, [1, 0, 1]], [0.47, [4, 7, -2]]] as [number, number[]][]) assert.deepEqual(bands(ohms), want, String(ohms));
  for (const x of [0, -5, NaN, Infinity]) assert.equal(bands(x), null, String(x));
});

test("3D parts: each opens and closes to where it was, with finite sizes and words inside the picture", () => {
  const where = (o: ReturnType<typeof build>["root"]) => {
    o.updateMatrixWorld(true);
    const all: number[] = [];
    o.traverse((x) => all.push(...x.matrixWorld.elements, +x.visible, ((x as Mesh).material as Material | undefined)?.opacity ?? 1));
    const b = new Box3().setFromObject(o);
    return [...b.min.toArray(), ...b.max.toArray(), ...all];
  };
  for (const p of PARTS3D) {
    const m = build(p.id, p.id === "resistor" ? { ohms: 4700 } : {});
    m.open(0);
    const shut = where(m.root);
    assert.ok(shut.every(Number.isFinite), `${p.id}: closed`);
    m.open(1);
    m.light?.(1);
    const wide = where(m.root);
    assert.ok(wide.every(Number.isFinite), `${p.id}: open`);
    assert.ok(wide.some((x, i) => Math.abs(x - shut[i]) > 0.05), `${p.id}: opening it moves something`);
    m.open(0);
    where(m.root).forEach((x, i) => assert.ok(Math.abs(x - shut[i]) < 1e-6, `${p.id}: closed again as before`));
    assert.ok(m.labels.filter((n) => n.open !== false).length >= 2, `${p.id}: what is inside is named`);
    for (const n of m.labels) {
      assert.ok(n.to.every((x) => x >= 0 && x <= 100), `${p.id}: ${n.name.en} stands in the picture`);
      for (const t of [n.name, n.what]) assert.ok(t.en.trim() && !AR.test(t.en) && AR.test(t.ar), `${p.id}: ${n.name.en}`);
      assert.ok(n.on.localToWorld(new Vector3(...(n.at ?? [0, 0, 0]))).toArray().every(Number.isFinite));
    }
    // where the way of the voltage can be turned round, there is a current to be seen, and a place where it is stopped
    if (p.way) assert.ok(m.path && m.path.pts.length > 1 && m.path.stop > 0 && m.path.stop < 1, `${p.id}: its way`);
    const kept = new Set<unknown>();
    m.root.traverse((o) => {
      const g = (o as Mesh).geometry;
      if (g && !kept.has(g)) (kept.add(g), g.addEventListener("dispose", () => kept.delete(g)));
    });
    assert.ok(kept.size > 3, p.id);
    drop(m.root);
    assert.equal(kept.size, 0, `${p.id}: gives its memory back`);
  }
});
