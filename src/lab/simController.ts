"use client";
import { create } from "zustand";
import { useEffect } from "react";
import type { SimFailure, SimRequest, SimResult } from "@/sim/types";
import { measure, type Measurement } from "@/sim/measure";
import { buildCircuit, planTiming, SOURCE_LIMITS, type BuiltCircuit } from "./netlist";
import { useBench, snapshotOf, type DmmMode, type Snapshot } from "@/store/bench";
import { getModule } from "./modules";
import type { PartDef } from "./types";
import { updateSpeaker } from "@/audio/audio";
import { AC_BAND, fixed, formatDmm, limitOf, withError } from "./dmm";
import { scatter } from "./realism";
import { heatOf } from "./thermal";
import { useUi } from "@/ui/uiState";
import { NO_LOADS, runHeat, type Load, type Loads } from "./heat";

export { fixed, formatDmm };

export interface Stress {
  id: string; // global element id (m.R1 / u.U123)
  label: string;
  power: number;
  rating: number;
}

export interface DmmReading {
  text: string;
  unit: string;
  /** the value behind the display: with the meter's own error in Real Lab mode */
  value: number | null;
  mode: DmmMode;
  /** what the circuit really gives the meter, without its error */
  exact?: number | null;
  /** accuracy limit of this reading (V, mA, Ω); null when the maker gives none for it */
  limit?: { abs: number; pct: number; digits: number; spec: boolean } | null;
  /** frequency of an AC reading (Hz) */
  freq?: number;
  /** true RMS of the AC part (V or A), beside what an average-responding meter makes of it */
  trueAc?: number;
  /** a lead reaches no part of the live circuit */
  open?: boolean;
}

export interface Readings {
  dmm: DmmReading;
  dmm2: DmmReading;
  dvm: { v: number; a: number };
  meters: Record<"m1" | "m2" | "m3" | "m4", number>;
  led: Record<string, number>;
  /** supplies currently in current limit */
  overload: string[];
  /** parts dissipating more than their rating */
  stress: Stress[];
  /** what every part and fuse has to carry now */
  loads: Loads;
}

interface SimState {
  result: SimResult | null;
  built: BuiltCircuit | null;
  ch: [Measurement | null, Measurement | null];
  readings: Readings;
  busy: boolean;
  /** the present wiring has no valid solution: nothing on the instruments may be read */
  error: SimFailure | null;
  /** the circuit was still drifting when the settling budget ran out */
  unsettled: boolean;
  version: number;
}

/** shown while there is no valid solution */
const NO_DMM: DmmReading = { text: "----", unit: "", value: null, mode: "off" };
export const NO_READINGS: Readings = {
  dmm: NO_DMM,
  dmm2: NO_DMM,
  dvm: { v: NaN, a: NaN },
  meters: { m1: 0, m2: 0, m3: 0, m4: 0 },
  led: {},
  overload: [],
  stress: [],
  loads: NO_LOADS,
};

const EMPTY_READINGS: Readings = {
  dmm: { text: "0.000", unit: "V", value: 0, mode: "dcv" },
  dmm2: { text: "0.00", unit: "mA", value: 0, mode: "dca" },
  dvm: { v: 0, a: 0 },
  meters: { m1: 0, m2: 0, m3: 0, m4: 0 },
  led: {},
  overload: [],
  stress: [],
  loads: NO_LOADS,
};

export const useSim = create<SimState>(() => ({
  result: null,
  built: null,
  ch: [null, null],
  readings: EMPTY_READINGS,
  busy: false,
  error: null,
  unsettled: false,
  version: 0,
}));

/* ---------------------------------------------------------------- */
/* Panel meter display (the multimeters are in dmm.ts)               */
/* ---------------------------------------------------------------- */
/**
 * What the KL-DVM-6005A shows with its FUNC (V / mA) and RANGE switches as they stand.
 * text is null beyond the range (the meter shows a lone 1), "" when the trainer is off.
 */
export function readDvm(r: Readings, knobs: Record<string, number>, power: boolean): { text: string | null; unit: string; value: number } {
  const amps = (knobs["dvm.sel"] ?? 0) > 0.5,
    fine = (knobs["dvm.rng"] ?? 0) > 0.5;
  const value = amps ? r.dvm.a : r.dvm.v;
  const unit = amps ? "mA" : "V";
  if (!power) return { text: "", unit, value };
  if (!Number.isFinite(value)) return { text: "--", unit, value };
  if (Math.abs(value) >= (fine ? 9.995 : 99.95)) return { text: null, unit, value };
  return { text: fixed(value, fine ? 2 : 1), unit, value };
}

/** parts of the inserted module + custom parts, by global element id */
function partIndex(st: Snapshot) {
  const mod = getModule(st.moduleId);
  const idx = new Map<string, PartDef>();
  for (const p of mod.parts) {
    idx.set(`m.${p.id}`, p);
    idx.set(`m.${p.id}.ab`, p);
    idx.set(`m.${p.id}.bc`, p);
    idx.set(`m.${p.id}.gs`, p);
    idx.set(`m.${p.id}.gd`, p);
  }
  for (const p of st.customParts) idx.set(`u.${p.id}`, p);
  return idx;
}

export function computeReadings(res: SimResult, b: BuiltCircuit): Readings {
  // the bench the solution belongs to, which may already differ from the one on the table
  const st = b.snap;
  const real = b.mode === "real";
  /** the fixed error of a panel meter in Real Lab mode (fraction, ASSUMED limits) */
  const off = (id: string, tol: number) => (real ? 1 + tol * scatter(`KL-21001/${id}`) : 1);
  const m = (id: string) => (res.data[id] ? measure(res.t, res.data[id]) : null);
  /** AC part of a signal: true RMS, or in Real Lab mode the rectified average scaled for a sine */
  const ac = (p: string, d: Measurement | null) => (!d ? 0 : real ? avgResp(p) : d.acRms);
  const dmmReading = (p: "dmm" | "dmm2", mode: DmmMode): DmmReading => {
    const d = m(p);
    let value: number | null = 0;
    switch (mode) {
      case "off":
        value = null;
        break;
      case "diode":
        // open leads: the test source's full voltage, beyond the 2 V range
        value = b.open.has(p) ? null : d?.mean ?? 0;
        break;
      case "dcv":
        value = d?.mean ?? 0;
        break;
      case "acv":
        value = ac(p, d);
        break;
      case "dca":
        value = (d?.mean ?? 0) * 1000;
        break;
      case "aca":
        value = ac(p, d) * 1000;
        break;
      case "ohm": {
        const v = d?.mean ?? 0;
        const i = m(`${p}.i`)?.mean ?? 0;
        const r = i > 1e-10 ? v / i : Infinity;
        value = Number.isFinite(r) && r >= 0 ? r : null;
        break;
      }
    }
    const open = b.open.has(p);
    const exact = value;
    if (real && !open && !(st.fuses ?? []).includes(p)) value = withError(p, mode, value);
    const isAc = mode === "acv" || mode === "aca";
    const freq = isAc ? (d?.freq ?? 0) : undefined;
    // the maker states the AC accuracy for 50 to 200 Hz only
    const covered = !isAc || !freq || (freq >= AC_BAND[0] * 0.95 && freq <= AC_BAND[1] * 1.05);
    return { ...formatDmm(mode, value), value, mode, exact, limit: covered ? limitOf(mode, value) : null, freq, open, ...(isAc ? { trueAc: d?.acRms ?? 0 } : {}) };
  };
  const led: Record<string, number> = {};
  for (const id of b.ledIds) led[id] = m(`led:${id}`)?.mean ?? 0;

  // moving-coil AC meters are average-responding, calibrated for sine (x1.111)
  const avgResp = (id: string) => 1.1107 * (m(id)?.acAvg ?? 0);

  // supplies in current limit
  const overload: string[] = [];
  for (const id of Object.keys(SOURCE_LIMITS)) {
    const pr = res.data[`src:${id}`];
    if (!pr) continue;
    let peak = 0;
    for (let i = 0; i < pr.length; i++) peak = Math.max(peak, Math.abs(pr[i]));
    if (peak >= SOURCE_LIMITS[id].lim) overload.push(id);
  }

  // overheating components
  const parts = partIndex(st);
  const agg = new Map<string, { p: PartDef; power: number }>();
  for (const [id, pw] of Object.entries(res.power)) {
    const part = parts.get(id);
    if (!part) continue;
    const key = id.replace(/\.(ab|bc|gs|gd)$/, "");
    const cur = agg.get(key);
    agg.set(key, { p: part, power: (cur?.power ?? 0) + pw });
  }
  const stress: Stress[] = [];
  const loads: Record<string, Load> = {};
  for (const [id, { p, power }] of agg) {
    const heat = heatOf(p);
    if (!heat) continue;
    loads[id] = { id, label: p.label ?? p.id, power: Math.max(power, 0), rating: heat.rating, tau: heat.tau };
    if (power > heat.rating) stress.push({ id, label: p.label ?? p.id, power, rating: heat.rating });
  }
  const amps = (p: "dmm" | "dmm2", mode: DmmMode) => (mode === "dca" || mode === "aca" ? (m(p)?.rms ?? 0) : 0);

  return {
    dmm: dmmReading("dmm", st.dmmMode),
    dmm2: dmmReading("dmm2", st.dmm2Mode ?? "dca"),
    // panel meters: ±0.5 % for the digital one and ±2.5 % for the moving coils in Real Lab mode, ASSUMED
    dvm: { v: (m("dvm.v")?.mean ?? 0) * off("dvm.v", 0.005), a: (m("dvm.a")?.mean ?? 0) * 1000 * off("dvm.a", 0.01) },
    // needle position in scale units: the 1 A sockets use the same 0..100 scale (x10 mA)
    meters: {
      m1: (m("m1")?.mean ?? 0) * off("m1", 0.025),
      m2: ((m("m2")?.mean ?? 0) * 1000 + (m("m2.1a")?.mean ?? 0) * 100) * off("m2", 0.025),
      m3: avgResp("m3") * off("m3", 0.025),
      m4: (avgResp("m4") * 1000 + avgResp("m4.1a") * 100) * off("m4", 0.025),
    },
    led,
    overload,
    stress,
    loads: { parts: loads, fuse: { dmm: amps("dmm", st.dmmMode), dmm2: amps("dmm2", st.dmm2Mode ?? "dca") } },
  };
}

let worker: Worker | null = null;
let seq = 0;
let lastKey = "";
const pendingBuilt: Map<number, BuiltCircuit> = new Map();
/** a computation longer than this is given up (ms) */
const MAX_MS = 12_000;
/** supplies in current limit at the last solution, to announce each overload once */
let limited = new Set<string>();
/** parts above their rating at the last solution, to announce each once */
let stressed = new Set<string>();

function request(force = false) {
  const st = useBench.getState();
  const built = buildCircuit(snapshotOf(st));
  const timing = planTiming(built, st.scope.tdiv);
  // the names of the cords too: the views find each cord's current by its name
  const key = built.key + "|" + st.wires.map((w) => w.id).join() + "|" + JSON.stringify(timing);
  if (key === lastKey && !force) return;
  lastKey = key;
  const req: SimRequest = {
    seq: ++seq,
    circuit: built.circuit,
    probes: built.probes,
    ...timing,
    maxPoints: 8000,
    maxMs: MAX_MS,
    detail: true,
  };
  pendingBuilt.set(req.seq, built);
  useSim.setState({ busy: true });
  worker?.postMessage(req);
}

/** say once that a part has gone above its rating; heat.ts decides whether and when it fails */
function announceStress(readings: Readings) {
  const st = useBench.getState();
  const fresh = readings.stress.filter((s) => !stressed.has(s.id));
  stressed = new Set(readings.stress.map((s) => s.id));
  // during a challenge the alert line only says that something is hot
  if (!fresh.length || useUi.getState().veil) return;
  const s = fresh.reduce((a, b) => (b.power / b.rating > a.power / a.rating ? b : a));
  st.notify(
    st.lang === "ar"
      ? `⚠ \u2066${s.label}\u2069 يسخن: قدرته \u2066${s.power.toFixed(2)} W\u2069 والمقررة \u2066${s.rating} W\u2069`
      : `⚠ ${s.label} is heating up: ${s.power.toFixed(2)} W in a ${s.rating} W part`,
  );
}

let retry: () => void = () => {};
/** compute the present bench again (after a failure) */
export const retrySimulation = () => retry();

/** Mount once: keeps the simulation in sync with the bench. */
export function useSimulationDriver() {
  useEffect(() => {
    let alive = true;
    // parts keep heating and cooling even if nothing changes on the bench
    const heat = runHeat(() => {
      const s = useSim.getState();
      return { loads: s.readings.loads, known: s.error === null };
    });
    /** no valid solution: every instrument goes blank instead of keeping its last reading */
    const failed = (code: SimFailure, detail: string | undefined, busy: boolean) => {
      console.warn("simulation failed:", code, detail);
      limited = new Set();
      stressed = new Set();
      updateSpeaker(null, null, 0);
      useSim.setState({ result: null, built: null, ch: [null, null], readings: NO_READINGS, busy, error: code, unsettled: false, version: useSim.getState().version + 1 });
    };
    const onMessage = (e: MessageEvent<SimResult>) => {
      const res = e.data;
      const built = pendingBuilt.get(res.seq);
      for (const k of pendingBuilt.keys()) if (k <= res.seq) pendingBuilt.delete(k);
      if (!built) return;
      if (!res.ok) return failed(res.code ?? "crash", res.message, res.seq !== seq);
      const readings = computeReadings(res, built);
      // announce a supply that has just gone into current limit
      const newly = readings.overload.filter((id) => !limited.has(id));
      limited = new Set(readings.overload);
      if (newly.length && !useUi.getState().veil) {
        const st = useBench.getState();
        const names = [...new Set(newly.map((id) => SOURCE_LIMITS[id].name))].join(", ");
        st.notify(st.lang === "ar" ? `⚡ قصر/حمل زائد على مصدر \u2066${names}\u2069 — دخل المصدر حالة تحديد التيار` : `⚡ Overload on the ${names} supply — current limit engaged`);
      }
      const ch: [Measurement | null, Measurement | null] = [
        res.data.ch1 ? measure(res.t, res.data.ch1) : null,
        res.data.ch2 ? measure(res.t, res.data.ch2) : null,
      ];
      useSim.setState({
        result: res,
        built,
        ch,
        readings,
        busy: res.seq !== seq,
        error: null,
        unsettled: res.settled === false,
        version: useSim.getState().version + 1,
      });
      announceStress(readings);
      heat.wake();
      // the trainer's loudspeaker plays the simulated voltage across its terminals
      const spk = res.data.spk;
      if (spk) {
        const ms = measure(res.t, spk);
        updateSpeaker(ms.vpp > 0.01 ? res.t : null, ms.vpp > 0.01 ? spk : null, ms.period);
      }
    };
    // a worker that will not load or dies is replaced, and says so instead of leaving old readings up
    let restarts = 0;
    const start = () => {
      worker = new Worker(new URL("../sim/sim.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<SimResult>) => {
        restarts = 0;
        onMessage(e);
      };
      worker.onerror = (e) => {
        if (!alive) return;
        e.preventDefault?.();
        worker?.terminate();
        worker = null;
        pendingBuilt.clear();
        lastKey = "";
        failed("crash", e.message || "worker error", false);
        if (restarts++ < 2) start();
      };
    };
    start();
    retry = () => {
      if (!worker) start();
      request(true);
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        request();
      }, 30);
    };
    lastKey = "";
    request();
    const unsub = useBench.subscribe(schedule);
    return () => {
      alive = false;
      retry = () => {};
      unsub();
      heat.stop();
      worker?.terminate();
      worker = null;
    };
  }, []);
}
