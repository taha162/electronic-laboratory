/**
 * The live schematic, read back as a drawing: what touches on paper must be connected on the bench and
 * the other way round; every cord is there once; nothing that carries current is drawn as unused.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "../src/lab/modules";
import { TRAINER_JACKS } from "../src/lab/trainer";
import { buildCircuit } from "../src/lab/netlist";
import { fixedLayout } from "../src/lab/schematicLayout";
import { drawSchematic, type Drawing } from "../src/lab/liveSchematic";
import { flowLook, FLOAT_COLOR, GROUND_COLOR, netColor, niceMax } from "../src/lab/scale";
import { hit, partLeads } from "../src/ui/LiveSchematic";
import type { Net } from "../src/lab/analysis";
import type { Snapshot } from "../src/store/bench";
import type { CustomPart, LeadId, WireColor } from "../src/lab/types";
import { allSteps, analyse, emptyBench, stepBench } from "./lib/bench";

type Pt = [number, number];
const near = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02;
const on = (p: Pt, a: Pt, b: Pt) => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 0.02) return near(p, a);
  const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L / L;
  return t > -0.001 && t < 1.001 && near(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
};
/** two stretches running along each other, not merely crossing */
const overlap = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const ends = [c, d].filter((p) => on(p, a, b)).concat([a, b].filter((p) => on(p, c, d)));
  return ends.some((p) => ends.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05));
};

/** reads the drawing: conductors that touch by an end, a joint or a shared stretch are one */
function check(g: Drawing, snap: Snapshot, what: string) {
  const net = buildCircuit(snap).nodeOf;
  assert.deepEqual(g.lost, [], `${what}: every cord is drawn`);
  const cond: { net: number; pts: Pt[]; name: string }[] = [];
  for (const l of g.lines) if (l.pts.length && !l.crossing) cond.push({ net: net(l.jack), pts: l.pts as Pt[], name: l.id ?? `print ${l.jack}` });
  for (const p of g.parts) {
    if (!p.def || p.sym === "EXT" || p.sym === "SW" || p.sym === "POT" || p.sym === "RHEO" || snap.moduleId === "breadboard") continue;
    // which end is which: the one that stands on its own socket
    const jacks = p.def.pins.map((x) => `m:${x}`);
    partLeads(p).forEach((l, k) => cond.push({ net: net(jacks[k]), pts: l as Pt[], name: `${p.id} pin ${k}` }));
  }
  for (const s of g.sockets) cond.push({ net: net(s.jack), pts: [s.at as Pt], name: s.jack });
  const up = cond.map((_, i) => i);
  const root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i])));
  for (let i = 0; i < cond.length; i++)
    for (let j = i + 1; j < cond.length; j++) {
      const [A, B] = [cond[i], cond[j]];
      const segs = (c: Pt[]) => (c.length > 1 ? c.slice(1).map((q, k) => [c[k], q] as const) : [[c[0], c[0]] as const]);
      let touch = false;
      for (const [a, b] of segs(A.pts)) for (const [c, d] of segs(B.pts)) touch ||= overlap(a, b, c, d);
      // corners too: a line turning on another looks joined to it
      for (const e of A.pts) for (const [c, d] of segs(B.pts)) touch ||= on(e, c, d);
      for (const e of B.pts) for (const [a, b] of segs(A.pts)) touch ||= on(e, a, b);
      if (!touch) continue;
      assert.equal(A.net, B.net, `${what}: ${A.name} touches ${B.name} on paper but not on the bench`);
      up[root(i)] = root(j);
    }
  // and what is one point on the bench is one on paper; symbols of the same name (ground, a supply) join their pieces
  const pieces = new Map<number, Set<number>>();
  cond.forEach((c, i) => (pieces.get(c.net) ?? pieces.set(c.net, new Set()).get(c.net)!).add(root(i)));
  for (const [n, set] of pieces) {
    if (set.size === 1 || n === 0) continue;
    const symbols = g.ports.filter((p) => net(p.jack) === n && (p.kind === "rail" || p.kind === "supply"));
    const joined = [...set].filter((r) => cond.some((c, i) => root(i) === r && symbols.some((p) => [c.pts[0], c.pts[c.pts.length - 1]].some((e) => near(e, p.at as Pt)) || (c.pts.length > 1 && c.pts.some((e, k) => k > 0 && on(p.at as Pt, c.pts[k - 1], e))))));
    assert.ok(joined.length === set.size || g.lines.some((l) => l.crossing), `${what}: node ${n} is in ${set.size} pieces: ${[...set].map((r) => cond.filter((_, i) => root(i) === r).map((c) => c.name).slice(0, 4).join("+")).join(" | ")}`);
  }
  for (const w of snap.wires) if (w.a !== w.b) assert.equal(g.lines.filter((l) => l.id === w.id).length, 1, `${what}: cord ${w.a}–${w.b} is drawn once`);
}

test("every socket and every component of each board has its place", () => {
  for (const m of MODULES) {
    if (m.breadboard) continue;
    const f = fixedLayout(m);
    const socks = new Set([...f.sockets.values()].map((s) => s.jack));
    // relay and switch contacts and printed-only parts are decoration on the real board model (docs/SIMULATOR.md)
    for (const p of m.parts) if (!p.deco && p.kind !== "SW") assert.ok(f.parts.some((q) => q.def.id === p.id), `${m.id}: ${p.label ?? p.id}`);
    for (const p of m.parts) if (!p.deco) for (const x of p.pins) assert.ok(socks.has(`m:${x}`), `${m.id}: ${x}`);
    check(drawSchematic(emptyBench(m.id), true), emptyBench(m.id), m.id);
  }
});

for (const { ex, i } of allSteps())
  test(`${ex}.${i + 1}: the schematic is the circuit on the bench`, () => {
    const { snap, tdiv } = stepBench(ex, i);
    const g = drawSchematic(snap);
    check(g, snap, `${ex}.${i + 1}`);
    assert.ok(!g.lines.some((l) => l.crossing), "every line found a free way");
    const { an } = analyse(snap, tdiv);
    const drawn = new Set(g.parts.map((p) => p.id));
    for (const p of an.parts.values()) if (p.onBoard && p.pins.some((x) => an.current(x.into).rms > 1e-7)) assert.ok(drawn.has(p.id), `${p.label} carries current and is not drawn`);
    for (const p of g.parts) if (p.faint && p.id) assert.ok(!an.parts.get(p.id)?.pins.some((x) => an.current(x.into).rms > 1e-7), `${p.label} carries current but is drawn as unused`);
    for (const l of g.lines) if (l.faint && l.id && an.cords.has(l.id)) assert.ok(an.current(an.cords.get(l.id)!.i).rms < 1e-7, `${l.jack} carries current but is drawn as unused`);
  });

/* ---- wirings nobody planned ---- */
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
function randomBench(seed: number): Snapshot {
  const r = rng(seed);
  const m = MODULES[seed % MODULES.length];
  const s = emptyBench(m.id);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const board = m.jacks.filter((j) => !j.hidden).map((j) => `m:${j.id}`),
    trainer = TRAINER_JACKS.map((j) => `tr:${j.id}`);
  const colors: WireColor[] = ["red", "black", "yellow", "blue", "green", "white"];
  if (m.breadboard) {
    const kinds = [["R", 2], ["C", 2], ["D", 2], ["Z", 2], ["NPN", 3], ["NJF", 3]] as const;
    s.customParts = Array.from({ length: 2 + Math.floor(r() * 5) }, (_, k) => {
      const [kind, n] = pick([...kinds]);
      const c = 1 + Math.floor(r() * 20);
      const pins = Array.from({ length: n }, (_, q) => `${pick(["a", "b", "c", "d", "e"])}${c + q * (1 + Math.floor(r() * 4))}`).filter((x) => m.jacks.some((j) => j.id === x));
      return { id: `P${k}`, kind, value: kind === "R" ? 1000 : kind === "C" ? 1e-7 : undefined, pins, gpins: pins, label: `P${k}` } as CustomPart;
    }).filter((p) => p.pins.length > 1 && new Set(p.pins).size === p.pins.length);
  }
  const n = 2 + Math.floor(r() * 9);
  for (let k = 0; k < n; k++) {
    const a = pick(board),
      b = r() < 0.5 ? pick(board) : pick(trainer);
    if (a !== b && !s.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) s.wires.push({ id: `w${k}`, a, b, color: pick(colors), kind: "wire" });
  }
  s.leads = { ...s.leads };
  for (const l of ["osc.ch1", "osc.ch2", "dmm.v", "dmm.com"] as LeadId[]) if (r() < 0.5) s.leads[l] = pick(board);
  return s;
}
for (let part = 0; part < 5; part++)
  test(`random wirings ${part + 1}/5: the drawing never shows a connection that is not there, nor hides one`, () => {
    let straight = 0,
      lines = 0;
    for (let k = 0; k < 40; k++) {
      const seed = 1 + part * 40 + k;
      const s = randomBench(seed);
      const g = drawSchematic(s);
      check(g, s, `random ${seed} (${s.moduleId})`);
      straight += g.lines.filter((l) => l.crossing).length;
      lines += s.wires.length;
    }
    // a line drawn straight across (dashed) is right but ugly: it stays rare
    assert.ok(straight <= lines * 0.05, `${straight} of ${lines} cords had no free way`);
  });

test("a cord moved, a board changed: nothing of the old drawing stays", () => {
  const { snap } = stepBench("ex2", 2);
  const before = drawSchematic(snap);
  const without = { ...snap, wires: snap.wires.slice(1) };
  const g = drawSchematic(without);
  assert.ok(before.lines.some((l) => l.id === "w0") && !g.lines.some((l) => l.id === "w0"));
  check(g, without, "one cord less");
  const other = drawSchematic(emptyBench("kl23003"));
  assert.ok(!other.lines.some((l) => l.id) || other.lines.every((l) => l.kind === "print"));
  assert.ok(!other.parts.some((p) => before.parts.some((q) => q === p)));
});

test("a tap finds the socket, the component or the cord under it, and nothing in the open", () => {
  const { snap } = stepBench("ex2", 2);
  const g = drawSchematic(snap);
  for (const s of g.sockets) assert.deepEqual(hit(g, s.at, 1.5), { kind: "net", jack: s.jack });
  const cord = g.lines.find((l) => l.kind === "cord")!;
  const k = cord.pts.findIndex((p, i) => i > 0 && Math.hypot(p[0] - cord.pts[i - 1][0], p[1] - cord.pts[i - 1][1]) > 3);
  if (k > 0) assert.equal(hit(g, [(cord.pts[k][0] + cord.pts[k - 1][0]) / 2, (cord.pts[k][1] + cord.pts[k - 1][1]) / 2], 1)?.kind, "wire");
  assert.equal(hit(g, [-500, -500], 3), null);
});

test("colours: ground, floating, plus and minus are told apart; RMS has no sign; no current, no arrows", () => {
  const n = (state: Net["state"]) => ({ state }) as Net;
  const c = (v: number | null, q: "rms" | "mean" = "mean", st: Net["state"] = "live") => netColor(n(st), v, 15, q, true);
  assert.equal(c(0, "mean", "ground"), GROUND_COLOR);
  assert.equal(c(null, "mean", "floating"), FLOAT_COLOR);
  assert.equal(new Set([c(10), c(-10), c(0), c(10, "rms"), GROUND_COLOR, FLOAT_COLOR]).size, 6);
  assert.equal(niceMax(12) >= 12, true);
  assert.equal(flowLook(0).on, false);
  assert.equal(flowLook(5e-8).on, false);
  assert.ok(flowLook(1e-3).on && flowLook(1e-1).k > flowLook(1e-3).k && flowLook(-1e-3).k === flowLook(1e-3).k);
});
