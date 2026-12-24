"use client";
/** What the instruments show at this moment, as values that can go into a table cell. */
import { snapshotOf, useBench } from "@/store/bench";
import { getFrame } from "@/scope/scopeState";
import { wiringKey } from "./live";
import { SCOPE_LIMITS, scopeNoise } from "./realism";
import { num, type Dim, type LiveReading } from "./results";
import { fixed } from "./dmm";
import { sampleWave, type Setup, type Wave } from "./work";
import { readDvm, useSim, type DmmReading } from "./simController";

const DIM: Record<string, Dim> = { V: "V", mV: "V", A: "A", mA: "A", µA: "A", "μA": "A", Ω: "Ω", kΩ: "Ω", MΩ: "Ω" };
const K: Record<string, number> = { V: 1, mV: 1e-3, A: 1, mA: 1e-3, µA: 1e-6, Ω: 1, kΩ: 1e3, MΩ: 1e6 };

function meter(from: string, name: string, d: DmmReading, real: boolean): LiveReading | null {
  const unit = d.unit.replace("μ", "µ");
  if (d.mode === "off" || !(unit in DIM)) return null;
  const ol = d.value === null || d.text === "OL";
  return { from, name, dim: DIM[unit], unit, text: d.text, value: ol ? null : Number(d.text) * K[unit], volt: d.mode === "acv" ? "rms" : "", ...(real && !ol && d.limit ? { err: d.limit.abs * (DIM[unit] === "A" ? 1e-3 : 1) } : {}) };
}

/** `ready` false: the display still belongs to the circuit as it was before the last change */
export function instrumentReadings(): { ready: boolean; list: LiveReading[] } {
  const s = useSim.getState(),
    b = useBench.getState(),
    ar = b.lang === "ar";
  if (s.error !== null || !s.result) return { ready: false, list: [] };
  const list: LiveReading[] = [];
  const real = s.built?.mode === "real";
  const add = (x: LiveReading | null) => x && list.push(x);
  // a meter that is connected to nothing has nothing to offer
  const wired = (id: string) => b.wires.some((w) => w.a.startsWith(id) || w.b.startsWith(id));
  if (b.leads["dmm.v"] && b.leads["dmm.com"]) add(meter("dmm", ar ? "ملتيميتر 1" : "DMM 1", s.readings.dmm, real));
  if (b.leads["dmm2.v"] && b.leads["dmm2.com"]) add(meter("dmm2", ar ? "ملتيميتر 2" : "DMM 2", s.readings.dmm2, real));
  const d = readDvm(s.readings, b.knobs, b.power);
  if (d.text && wired("tr:dvm.")) add({ from: "dvm", name: ar ? "مقياس الفولتية الرقمي" : "DC VOLTAGE meter", dim: d.unit === "mA" ? "A" : "V", unit: d.unit, text: d.text, value: Number(d.text) * K[d.unit], volt: "", ...(real ? { err: ((d.unit === "mA" ? 0.01 : 0.005) * Math.abs(Number(d.text)) + 10 ** -(d.text.split(".")[1]?.length ?? 0)) * K[d.unit] } : {}) });
  // a needle against its stop is not a reading
  const m2 = s.readings.meters.m2;
  if (wired("tr:m2.") && m2 >= 0 && m2 <= 100) add({ from: "m2", name: ar ? "مقياس mA" : "mA meter", dim: "A", unit: "mA", text: m2.toFixed(1), value: +m2.toFixed(1) / 1e3, ...(real ? { err: (0.025 * m2 + 0.5) / 1e3 } : {}) });
  const f = getFrame();
  f.meas.forEach((m, i) => {
    if (!m || !b.scope.ch[i].on || !f.connected[i]) return;
    const ch = `CH${i + 1}`;
    // no finer than the screen can show: a hundredth of a division
    const vdiv = b.scope.ch[i].vdiv,
      dec = Math.max(0, 2 - Math.floor(Math.log10(vdiv) + 1e-9));
    // the noise's peaks and the 8-bit steps, both in proportion to the volts per division
    const noise = scopeNoise(vdiv),
      avg = ar ? "متوسط" : "avg";
    const v = (kind: string, name: string, x: number, volt: LiveReading["volt"] = "") => list.push({ from: `ch${i + 1}.${kind}`, name: `${ch} ${name}`, dim: "V", unit: "V", text: fixed(x, dec), value: +x.toFixed(dec), volt, ...(real ? { err: SCOPE_LIMITS.accuracy * Math.abs(x) + (volt === "pp" ? 2 : volt === "rms" || name === avg ? 0.5 : 1) * noise } : {}) });
    v("pp", "Vpp", m.vpp, "pp");
    v("max", ar ? "أعلى" : "max", m.max);
    v("min", ar ? "أدنى" : "min", m.min);
    v("avg", avg, m.mean);
    v("rms", "RMS~", m.acRms, "rms");
    if (m.freq > 0) list.push({ from: `ch${i + 1}.f`, name: `${ch} f`, dim: "Hz", unit: "Hz", text: num(m.freq, 4), value: m.freq });
  });
  // the phase the student set up with the time cursors: the scope only gives Δt
  const fr = f.meas[0]?.freq || f.meas[1]?.freq || 0;
  if (b.scope.cursors === "t" && fr > 0) {
    const dt = Math.abs(b.scope.cur.t2 - b.scope.cur.t1) * b.scope.tdiv;
    const ph = (360 * dt * fr) % 360;
    list.push({ from: "phase", name: ar ? "360°·f·Δt" : "360°·f·Δt", dim: "°", unit: "°", text: ph.toFixed(0), value: Math.round(ph) });
  }
  return { ready: !s.busy && !!s.built && s.built.snap.knobs === b.knobs && wiringKey(s.built.snap) === wiringKey(b), list };
}

/** what stands on the scope's screen, to be kept with the results; null when there is no waveform */
export function currentWave(at: number): Wave | null {
  const s = useSim.getState(),
    b = useBench.getState().scope,
    f = getFrame();
  if (!f.t || s.error !== null) return null;
  const v = [0, 1].map((i) => (b.ch[i].on && f.connected[i] ? f.v[i] : null)) as [ArrayLike<number> | null, ArrayLike<number> | null];
  const w = sampleWave(f.t, v);
  if (!w) return null;
  const meas = [0, 1].map((i) => ((m) => (m && w.ch[i] ? [m.max, m.min, m.mean, m.freq].map((x) => +x.toPrecision(5)) : null))(f.meas[i])) as Wave["meas"];
  return { at, mode: s.built?.mode === "real" ? "real" : "teach", ...w, tdiv: b.tdiv, vdiv: [b.ch[0].vdiv, b.ch[1].vdiv], coupling: [b.ch[0].coupling, b.ch[1].coupling], meas };
}
/** the bench as it stands, to be kept with a reading */
export const currentSetup = (step: number, at: number): Setup => ({ snap: snapshotOf(useBench.getState()), step, at });
