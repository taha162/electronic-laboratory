/** What every instrument of the bench shows for a solved circuit. Plain calculation: the page and the server use the same. */
import { measure, type Measurement } from "@/sim/measure";
import type { SimResult } from "@/sim/types";
import type { DmmMode, Snapshot } from "@/store/saved";
import { AC_BAND, fixed, formatDmm, limitOf, withError } from "./dmm";
import { getModule } from "./modules";
import { SOURCE_LIMITS, type BuiltCircuit } from "./netlist";
import { scatter } from "./realism";
import { heatOf, NO_LOADS, type Load, type Loads } from "./thermal";
import type { PartDef } from "./types";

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

export const EMPTY_READINGS: Readings = {
  dmm: { text: "0.000", unit: "V", value: 0, mode: "dcv" },
  dmm2: { text: "0.00", unit: "mA", value: 0, mode: "dca" },
  dvm: { v: 0, a: 0 },
  meters: { m1: 0, m2: 0, m3: 0, m4: 0 },
  led: {},
  overload: [],
  stress: [],
  loads: NO_LOADS,
};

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

