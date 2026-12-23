/**
 * Serializable circuit description consumed by the MNA solver.
 * Node 0 is always the reference (earth / chassis ground).
 */

export type Waveform =
  | { kind: "dc"; v: number }
  | {
      kind: "sine" | "square" | "triangle";
      /** peak amplitude (V) */
      amp: number;
      freq: number;
      offset: number;
      /** phase in radians */
      phase?: number;
      /** duty for square (0..1) */
      duty?: number;
    };

export interface DiodeModel {
  /** saturation current (A) */
  is: number;
  /** emission coefficient */
  n: number;
  /** reverse breakdown voltage (V, positive). 0 / undefined = none */
  bv?: number;
  /** current at breakdown knee (A) */
  ibv?: number;
  /** behaviour with temperature (temperature.ts); absent = not modelled. The solver itself never reads it */
  heat?: { eg: number; xti: number; /** change of bv, 1/K */ tbv?: number };
}

export interface BjtModel {
  polarity: 1 | -1; // 1 = NPN, -1 = PNP
  is: number;
  bf: number;
  br: number;
  nf: number;
  nr: number;
  /** forward Early voltage (V) */
  vaf: number;
  /** behaviour with temperature (temperature.ts); absent = not modelled. The solver itself never reads it */
  heat?: { eg: number; xti: number; /** exponent of the gain */ xtb: number };
}

/** square-law field-effect transistor (Shichman–Hodges) */
export interface FetModel {
  polarity: 1 | -1; // 1 = N-channel, -1 = P-channel
  /** transconductance factor (A/V²): JFET beta = IDSS / VGS(off)², MOSFET K */
  beta: number;
  /** threshold / pinch-off voltage (V): negative for an N JFET or depletion MOSFET */
  vto: number;
  /** channel-length modulation (1/V) */
  lambda: number;
  /** junction gate (JFET): the netlist adds the gate diodes */
  jfet: boolean;
}

export interface OpAmpModel {
  /** open-loop DC gain */
  gain: number;
  rout: number;
  /** headroom from each rail (V) */
  headroom: number;
  /** gain-bandwidth product (Hz) */
  gbw: number;
  /** slew rate (V/s) */
  sr: number;
}

export type Element =
  | { t: "R"; id: string; a: number; b: number; r: number }
  | { t: "C"; id: string; a: number; b: number; c: number }
  | { t: "L"; id: string; a: number; b: number; l: number }
  /** voltage source, a = +, b = -, rs series resistance; ilim = current limit (A): above it the
   *  source holds that current and its voltage gives way (constant-current region) */
  | { t: "V"; id: string; a: number; b: number; w: Waveform; rs: number; ilim?: number }
  /** current source pushing current from a, through the source, out of b */
  | { t: "I"; id: string; a: number; b: number; w: Waveform }
  | { t: "D"; id: string; a: number; k: number; m: DiodeModel }
  | { t: "Q"; id: string; c: number; b: number; e: number; m: BjtModel }
  /** JFET / MOSFET channel (gate draws no current; JFET gate junctions are separate D elements) */
  | { t: "F"; id: string; d: number; g: number; s: number; m: FetModel }
  | {
      t: "OA";
      id: string;
      inp: number;
      inn: number;
      out: number;
      vcc: number | null;
      vee: number | null;
      /**
       * internal compensation node of the two-stage macromodel (the netlist adds
       * Rint and Cc to ground). null = single-stage ideal-ish model.
       */
      int: number | null;
      m: OpAmpModel;
    }
  /** ammeter: current measured flowing a -> b through the meter; r = shunt (burden) resistance */
  | { t: "AM"; id: string; a: number; b: number; r?: number };

export interface Circuit {
  nodeCount: number;
  elements: Element[];
}

export type ProbeSpec =
  | { id: string; kind: "v"; a: number; b: number }
  /** branch current of a V / AM / OA element (V: current it delivers out of +), or device current (D: anode->cathode, R, C, L: a->b, Q: into collector, F: into drain) */
  | { id: string; kind: "i"; el: string };

export interface SimRequest {
  seq: number;
  circuit: Circuit;
  probes: ProbeSpec[];
  /** total simulated time after the operating point (s); 0 = DC only */
  tStop: number;
  /** start of recorded window */
  tCapture: number;
  /** max internal step during the recorded window */
  dtMax: number;
  /** (optional) coarser step used before tCapture to reach steady state quickly */
  dtSettle?: number;
  /** (optional) the circuit's repetition period (s). When given, tCapture is only the longest
   *  allowed settling time: settling goes on period by period until the circuit repeats itself */
  period?: number;
  /** (optional) shortest settling time before looking for the steady state (s) */
  settleMin?: number;
  /** (optional) give up after this much computing time (ms) */
  maxMs?: number;
  /** max points recorded per probe */
  maxPoints: number;
  /** (optional) also return every branch current and one period of all waveforms (result.detail) */
  detail?: boolean;
  /** (optional) the period kept in result.detail (s): that of the slowest source */
  wavePeriod?: number;
}

/** why a simulation has no result: no DC operating point, a transient step that would not
 *  converge, Kirchhoff's current law violated by the solution, too long, or a crash */
export type SimFailure = "op" | "transient" | "kcl" | "timeout" | "crash";

export interface SimResult {
  seq: number;
  ok: boolean;
  /** technical detail of a failure (English, for logs) */
  message?: string;
  code?: SimFailure;
  /** false when the circuit had not reached its periodic steady state within the settling budget */
  settled?: boolean;
  /** recorded sample times (s), relative to tCapture */
  t: Float64Array;
  data: Record<string, Float64Array>;
  /** DC operating point values for each probe */
  op: Record<string, number>;
  /** solver statistics */
  stats: { steps: number; iterations: number; ms: number; nodes: number; unknowns: number; kcl?: KclReport };
  /** per node (index = node number): [mean, min, max, rms] over the recorded window */
  nodeStats: Float64Array;
  /** average power dissipated by resistors / semiconductors over the recorded window (W) */
  power: Record<string, number>;
  /** branch currents and waveforms, when the request asked for them */
  detail?: SimDetail;
}

/** what the X-ray, current-flow and schematic views need beyond the instruments' probes */
export interface SimDetail {
  /** branch names, see MnaSolver.flowIds() */
  ids: string[];
  /** per branch: [mean, min, max, rms] current over the recorded window (A) */
  stats: Float64Array;
  /** length of the recorded period (s); 0 = DC circuit, no waveforms */
  period: number;
  /** samples per waveform */
  points: number;
  /** branch waveforms: points values per branch */
  wave: Float32Array;
  /** node voltage waveforms: points values per node (node 0 first) */
  nodeWave: Float32Array;
}

/** Kirchhoff's current law checked on the solution with the devices' own equations */
export interface KclReport {
  /** largest net current at any node (A) */
  residual: number;
  /** largest branch current of the circuit at that moment (A) */
  branch: number;
  /** largest residual / allowed ratio; the law holds within tolerance when this is <= 1 */
  ratio: number;
}
