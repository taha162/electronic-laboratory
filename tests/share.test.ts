/** The shared bench as plain data: a bench as keys, the order of changes, conflicts, one's own undo. */
import assert from "node:assert/strict";
import test from "node:test";
import { benchOf, diff, enqueue, entriesOf, fits, newReplica, same, stepOf, takeBack, takeOps, takeState, takeVerdicts, viewOf, wireKey, type Done, type Entries, type Op, type Pair, type Replica, type State, type Verdict } from "@/share/core";
import { EXPERIMENTS } from "@/lab/experiments";
import { circuitVersion } from "@/lab/circuitVersion";
import { applyStep } from "@/lab/experimentActions";
import { snapshotOf, useBench } from "@/store/bench";

const bench = () => useBench.getState();
const here = () => entriesOf(snapshotOf(bench()));

/** the rules of bench_push, in the same words (supabase/migrations/…_shared_bench.sql); tests/cloud/share.test.ts asks the real one */
class Server {
  seq = 0;
  state = new Map<string, { v: unknown; seq: number; client: string }>();
  log: Done[] = [];
  constructor(start: Entries) {
    this.put({ id: "start", client: "server", base: 0, kind: "start", set: [...start] });
  }
  put(op: Op) {
    this.seq++;
    for (const [k, v] of op.set) this.state.set(k, { v, seq: this.seq, client: op.client });
    this.log.push({ seq: this.seq, id: op.id, by: op.client, client: op.client, kind: op.kind, set: op.set });
  }
  push(ops: Op[], from: number): { ops: Done[]; res: Verdict[] } {
    const res = ops.map((op): Verdict => {
      if (this.log.some((l) => l.id === op.id)) return { id: op.id, ok: true };
      const set = new Map(op.set);
      const onBoard = (v: unknown) => !!v && JSON.stringify(v).includes('"m:');
      const swap = set.has("module"),
        board = [...set].some(([k, v]) => /^(wire|part|lead)\//.test(k) && onBoard(v));
      const keys = [...this.state].filter(([k, c]) => c.seq > op.base && c.client !== op.client && ((set.has(k) && !same(set.get(k), c.v)) || (board && k === "module") || (swap && !set.has(k) && c.v !== null && /^(wire|part|lead)\//.test(k) && onBoard(c.v))));
      if (keys.length) return { id: op.id, ok: false, why: "conflict", keys: keys.map(([k, c]) => ({ k, v: c.v, by: c.client })) };
      this.put(op);
      return { id: op.id, ok: true };
    });
    return { ops: this.log.filter((l) => l.seq > from), res };
  }
  view(): Entries {
    return new Map([...this.state].filter(([, c]) => c.v !== null).map(([k, c]) => [k, c.v]));
  }
}
let n = 0;
const op = (r: Replica, client: string, set: Pair[], kind: Op["kind"] = "edit"): Op => ({ id: `op${n++}`, client, base: r.seq, kind, set });
const joined = (s: Server): Replica => takeState(newReplica(), s.seq, [...s.state].map(([k, c]) => [k, c.v, c.seq, c.client, c.client]) as State);
const sync = (r: Replica, s: Server) => {
  const { ops, res } = s.push(r.queue, r.seq);
  return takeVerdicts(takeOps(r, ops).r, res);
};
const cord = (a: string, b: string, color = "red"): Pair => [wireKey(a, b), { a, b, color, kind: "wire" }];

test("a bench read back from its keys is the same circuit, for every step of every experiment", () => {
  for (const e of EXPERIMENTS)
    for (const [k, st] of e.steps.entries()) {
      bench().resetBench();
      applyStep(st.module ?? e.module, st);
      const s = snapshotOf(bench());
      const wire = JSON.parse(JSON.stringify([...entriesOf(s)])) as Pair[];
      for (const [k, v] of wire) assert.ok(fits(k, v, s.moduleId) && /^(module|power|mode|dmm|dmm2|(wire|part|lead|knob|scope|damaged|fuse)\/[A-Za-z0-9_.:-]{1,64})$/.test(k), `${k} ${JSON.stringify(v)}`);
      // on a table that had something else
      bench().resetBench();
      const back = benchOf(new Map(wire), snapshotOf(bench()));
      assert.equal(circuitVersion(back), circuitVersion(s), `${e.id} ${k}`);
      assert.deepEqual(back.scope, s.scope);
      assert.equal(diff(entriesOf(s), entriesOf(back)).length, 0);
    }
});

test("what did not change stays the same object: nothing is drawn or solved again", () => {
  applyStep(EXPERIMENTS[0].module, EXPERIMENTS[0].steps[1]);
  const s = snapshotOf(bench());
  const e = entriesOf(s);
  const b = benchOf(e, s);
  for (const k of ["wires", "customParts", "leads", "knobs", "scope"] as const) assert.equal(b[k], s[k], k);
  e.set("knob/fg.freq", 1234);
  const c = benchOf(e, s);
  assert.equal(c.wires, s.wires);
  assert.equal(c.knobs["fg.freq"], 1234);
});

test("keys and values that cannot be drawn or simulated are left out", () => {
  const e = new Map(here());
  const good = viewOf({ ...newReplica(), queue: [op(newReplica(), "a", [...e])] });
  const bad: Pair[] = [
    ["wire/m:nowhere--tr:x", { a: "m:nowhere", b: "tr:x", color: "red", kind: "wire" }],
    cord("tr:gnd1", "tr:gnd1"),
    ["part/U1", { kind: "R", value: -5, gpins: ["tr:a", "tr:b"] }],
    ["part/U2", { kind: "BOMB", gpins: [] }],
    ["part/U3", { kind: "R", value: 1000, gpins: ["tr:a"] }],
    ["part/U4", { kind: "NPN", model: "toString", gpins: ["tr:a", "tr:b", "tr:c"] }],
    ["knob/fg.freq", "fast"],
    ["scope/tdiv", 0],
    ["scope/__proto__.x", 1],
    ["lead/osc.ch9", "tr:a"],
    ["module", "kl99999"],
    ["fuse/toaster", true],
    ["hidden/x", 1],
  ];
  const s = benchOf(new Map([...good, ...bad]), snapshotOf(bench()));
  assert.equal(diff(here(), entriesOf(s)).filter(([k]) => k !== "knob/fg.freq").length, 0);
  assert.equal(typeof s.knobs["fg.freq"], "number");
  assert.equal(Object.keys(Object.prototype).length, 0);
});

test("changes to different things merge; the same thing changed twice is a conflict and nothing is overwritten", () => {
  const s = new Server(here());
  let [a, b] = [joined(s), joined(s)];
  a = enqueue(a, op(a, "a", [["knob/fg.freq", 100], cord("tr:x1", "tr:x2")]), 0);
  b = enqueue(b, op(b, "b", [["knob/fg.amp", 3]]), 0);
  a = sync(a, s).r;
  let y = sync(b, s);
  b = y.r;
  a = sync(a, s).r;
  assert.equal(y.clashes.length, 0);
  assert.equal(diff(viewOf(a), viewOf(b)).length, 0);
  assert.equal(viewOf(a).get("knob/fg.amp"), 3);
  // the same value
  a = sync(enqueue(a, op(a, "a", [["knob/fg.freq", 200]]), 0), s).r;
  y = sync(enqueue(b, op(b, "b", [["knob/fg.freq", 300]]), 0), s);
  assert.deepEqual(y.clashes[0].keys, [{ k: "knob/fg.freq", v: 200, by: "a" }]);
  assert.equal(viewOf(y.r).get("knob/fg.freq"), 200, "what was there first stays");
  assert.equal(y.r.queue.length, 0);
  // seen and decided: the second try passes
  b = sync(enqueue(y.r, op(y.r, "b", y.clashes[0].op.set), 0), s).r;
  assert.equal(s.view().get("knob/fg.freq"), 300);
  // both had wanted the same
  a = joined(s);
  b = sync(enqueue(b, op(b, "b", [["power", false]]), 0), s).r;
  assert.equal(sync(enqueue(a, op(a, "a", [["power", false]]), 0), s).clashes.length, 0);
});

test("a cord into a board that was changed meanwhile is refused, and so is a board change over new cords", () => {
  const s = new Server(here());
  const [a, b] = [joined(s), joined(s)];
  sync(enqueue(a, op(a, "a", [["module", "breadboard"]]), 0), s);
  const y = sync(enqueue(b, op(b, "b", [cord("m:q1", "tr:x")]), 0), s);
  assert.deepEqual(y.clashes[0].keys.map((k) => k.k), ["module"]);
  // a cord between two sockets of the trainer does not care about the board
  assert.equal(sync(enqueue(b, op(b, "b", [cord("tr:x", "tr:y")]), 0), s).clashes.length, 0);
  const c = joined(s),
    d = joined(s);
  sync(enqueue(c, op(c, "c", [cord("m:a1", "tr:x")]), 0), s);
  assert.deepEqual(sync(enqueue(d, op(d, "d", [["module", "kl23001"]]), 0), s).clashes[0].keys.map((k) => k.k), [wireKey("m:a1", "tr:x")]);
});

test("an answer that is lost, comes twice or comes late changes nothing", () => {
  const s = new Server(here());
  let a = joined(s);
  const b = joined(s);
  a = enqueue(a, op(a, "a", [cord("tr:x1", "tr:x2")]), 0);
  s.push(a.queue, a.seq); // the answer is lost
  const after = s.seq;
  const { ops, res } = s.push(a.queue, a.seq);
  assert.equal(s.seq, after, "not done twice");
  a = takeVerdicts(takeOps(a, ops).r, res).r;
  assert.equal(a.queue.length, 0);
  assert.equal(takeOps(a, ops).fresh.length, 0);
  assert.ok(takeOps(b, [{ ...ops[0], seq: 9 }]).gap, "a hole in the order is noticed");
});

test("a knob that is turned gives one change; what is on its way is not touched", () => {
  let r = { ...newReplica(), seq: 5 };
  for (let i = 1; i <= 50; i++) r = enqueue(r, op(r, "a", [["knob/fg.freq", i]]), 0);
  assert.deepEqual(r.queue.map((q) => q.set), [[["knob/fg.freq", 50]]]);
  r = enqueue(r, op(r, "a", [["knob/fg.freq", 51]]), 1);
  assert.equal(r.queue.length, 2);
  // a key decided upon at an older state keeps that state
  r = enqueue({ ...r, seq: 9 }, op({ ...r, seq: 9 }, "a", [["knob/fg.amp", 1]]), 1);
  assert.deepEqual(r.queue.map((q) => q.base), [5, 5, 9]);
  r = enqueue(r, op(r, "a", [cord("tr:x1", "tr:x2")]), 0);
  assert.equal(r.queue.length, 4, "wiring is never folded together");
});

test("undo takes back one's own change only while nobody has built on it", () => {
  bench().resetBench();
  const s = new Server(here());
  const a = joined(s);
  const set: Pair[] = [cord("tr:x1", "tr:x2"), ["knob/fg.freq", 7]];
  const st = stepOf("1", set, viewOf(a))!;
  assert.deepEqual(st.was, [[wireKey("tr:x1", "tr:x2"), null]], "the knob stays");
  const v = viewOf(sync(enqueue(a, op(a, "a", set), 0), s).r);
  assert.deepEqual(takeBack(st, v), st.was);
  assert.equal(takeBack(st, new Map([...v, cord("tr:x1", "tr:x2", "blue")])), null, "somebody painted it");
  assert.ok(takeBack(st, new Map([...v, cord("tr:x3", "tr:x4")])), "another cord does not matter");
  assert.equal(stepOf("2", [["knob/fg.freq", 7]], v), null);
  // a change of board
  const swap = stepOf("3", [["module", "breadboard"]], v)!;
  const on = new Map([...v, ["module", "breadboard"] as Pair]);
  assert.ok(takeBack(swap, on));
  assert.equal(takeBack(swap, new Map([...on, cord("m:a1", "tr:x")])), null, "somebody has built on the new board");
  // a cord of a board that is gone does not come back
  assert.equal(takeBack({ id: "4", set: [[wireKey("m:zz9", "tr:x"), null]], was: [cord("m:zz9", "tr:x")] }, on), null);
});

test("six people, a thousand changes in any order, lost and late answers: everybody ends with the server's bench", () => {
  let seed = 7;
  const rnd = (k: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) % k;
  const s = new Server(here());
  const people = Array.from({ length: 6 }, (_, i) => ({ c: `p${i}`, r: joined(s), sent: 0 }));
  let clashes = 0,
    accepted = 0;
  for (let i = 0; i < 1000; i++) {
    const p = people[rnd(6)];
    const k = rnd(12);
    const set: Pair[] = k < 6 ? [[`knob/k${rnd(8)}`, rnd(100)]] : k < 11 ? [((w) => (viewOf(p.r).has(w[0]) ? [w[0], null] : w) as Pair)(cord(`tr:j${rnd(6)}`, `tr:q${rnd(6)}`))] : [["module", ["kl23001", "kl23002", "breadboard"][rnd(3)]]];
    p.r = enqueue(p.r, op(p.r, p.c, set), p.sent);
    const q = people[rnd(6)];
    const before = s.seq;
    const { ops, res } = s.push(q.r.queue, q.r.seq);
    accepted += s.seq - before;
    if (rnd(5) === 0) continue; // lost
    const got = takeOps(q.r, ops);
    assert.ok(!got.gap);
    const y = takeVerdicts(got.r, res);
    clashes += y.clashes.length;
    q.r = y.r;
  }
  for (const p of people) p.r = sync(p.r, s).r;
  for (const p of people) {
    p.r = sync(p.r, s).r;
    assert.equal(p.r.queue.length, 0);
    assert.equal(diff(s.view(), viewOf(p.r)).length, 0, p.c);
  }
  assert.ok(clashes > 20 && accepted > 200, `${clashes} conflicts, ${accepted} taken`);
});
