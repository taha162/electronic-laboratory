"use client";
import { create } from "zustand";
import { useEffect } from "react";
import type { SimFailure, SimResult } from "@/sim/types";
import { measure, type Measurement } from "@/sim/measure";
import { buildCircuit, planTiming, requestFor, SOURCE_LIMITS, type BuiltCircuit } from "./netlist";
import { useBench, snapshotOf } from "@/store/bench";
import { updateSpeaker } from "@/audio/audio";
import { computeReadings, EMPTY_READINGS, NO_READINGS, type Readings } from "./instrumentReadings";
import { useUi } from "@/ui/uiState";
import { runHeat } from "./heat";

export { fixed, formatDmm } from "./dmm";
export * from "./instrumentReadings";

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

let worker: Worker | null = null;
let seq = 0;
let lastKey = "";
const pendingBuilt: Map<number, BuiltCircuit> = new Map();
/** supplies in current limit at the last solution, to announce each overload once */
let limited = new Set<string>();
/** parts above their rating at the last solution, to announce each once */
let stressed = new Set<string>();

function request(force = false) {
  const st = useBench.getState();
  const built = buildCircuit(snapshotOf(st));
  const timing = planTiming(built, st.scope.tdiv);
  // the names of the cords and of the tray's parts too: the views find each one's current by its name
  const key = built.key + "|" + [...st.wires, ...st.customParts].map((x) => x.id).join() + "|" + JSON.stringify(timing);
  if (key === lastKey && !force) return;
  lastKey = key;
  const req = requestFor(built, st.scope.tdiv, ++seq);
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
