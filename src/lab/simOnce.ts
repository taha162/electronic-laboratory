"use client";
/**
 * Answers "what would this bench do?" beside the running simulation: one question at a time, in a
 * worker of its own that is let go when it has had nothing to do for a while.
 */
import type { SimResult } from "@/sim/types";
import type { Snapshot } from "@/store/bench";
import type { Solved } from "./hunt";
import { buildCircuit, planTiming, type BuiltCircuit } from "./netlist";

const MAX_MS = 12_000,
  IDLE_MS = 20_000,
  KEEP = 8;
type Job = { key: string; s: Snapshot; done: ((y: Solved | null) => void)[] };
const jobs: Job[] = [];
const kept = new Map<string, Solved | null>();
let worker: Worker | null = null;
let now: { job: Job; b: BuiltCircuit; late: ReturnType<typeof setTimeout> } | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

function finish(r: SimResult | null) {
  if (!now) return;
  const { job, b, late } = now;
  clearTimeout(late);
  now = null;
  const y = r?.ok ? { r, b } : null;
  kept.set(job.key, y);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  for (const f of job.done) f(y);
  next();
}
function drop() {
  worker?.terminate();
  worker = null;
}
function next() {
  if (now) return;
  const job = jobs.shift();
  clearTimeout(idle);
  if (!job) return void (idle = setTimeout(drop, IDLE_MS));
  const b = buildCircuit(job.s);
  const id = ++seq;
  // a worker that does not answer is replaced; the question counts as unanswered
  now = { job, b, late: setTimeout(() => (drop(), finish(null)), MAX_MS + 3000) };
  if (!worker) {
    worker = new Worker(new URL("../sim/sim.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<SimResult>) => e.data.seq === seq && finish(e.data);
    worker.onerror = () => (drop(), finish(null));
  }
  worker.postMessage({ seq: id, circuit: b.circuit, probes: b.probes, ...planTiming(b, job.s.scope.tdiv), maxPoints: 8000, maxMs: MAX_MS, detail: true });
}
export function simOnce(s: Snapshot): Promise<Solved | null> {
  const key = JSON.stringify(s);
  const old = kept.get(key);
  if (old !== undefined) return Promise.resolve(old);
  return new Promise((done) => {
    const same = now?.job.key === key ? now.job : jobs.find((j) => j.key === key);
    if (same) same.done.push(done);
    else jobs.push({ key, s, done: [done] });
    next();
  });
}
