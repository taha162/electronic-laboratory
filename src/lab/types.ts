/** Board / panel description types (all coordinates in millimetres on the board surface). */

export type JackStyle = "red" | "black" | "yellow" | "blue" | "green" | "white" | "pin" | "pink" | "cyan" | "brass";

export interface JackDef {
  id: string; // local id (unique within the board)
  x: number;
  y: number;
  label?: string;
  /** where the printed label goes */
  lp?: "n" | "s" | "e" | "w";
  style?: JackStyle;
  /** internal node (not drawn, not clickable) */
  hidden?: boolean;
}

export type PartKind =
  | "R"
  | "C"
  | "CP" // polarised (electrolytic) capacitor, pin0 = +
  | "L"
  | "D"
  | "Z"
  | "LED"
  | "NPN"
  | "PNP"
  | "NJF" // N-channel JFET, pins: [D, G, S]
  | "NMOS" // N-channel MOSFET, pins: [D, G, S]
  | "POT" // pins: [A, wiper, C]
  | "RV" // rheostat on the module: value = min + knob * value
  | "OA" // pins: [in-, in+, out, V+, V-]
  | "EXT" // printed placeholder: the student connects a KL-21001 part here (not simulated)
  | "SW"; // push button (normally open, printed only)

export interface PartDef {
  id: string;
  kind: PartKind;
  /** ohm / farad / henry ; for POT total resistance */
  value?: number;
  /** semiconductor model key */
  model?: string;
  /** jack ids (local) */
  pins: string[];
  /** designator printed on the board (e.g. "R1") */
  label?: string;
  /** value text printed (e.g. "10K") */
  text?: string;
  /** symbol anchor for 3+ pin parts (mm) */
  at?: [number, number];
  /** LED colour */
  color?: string;
  /** printed symbol position along the pin segment (0..1, default 0.5) */
  pos?: number;
  /** RV: minimum (fixed) resistance */
  min?: number;
  /** RV / POT on module: knob id (global knob state key) */
  knob?: string;
  /** EXT: how it is drawn (pot = 3 pins A/wiper/C, rheostat = 2 pins) */
  ext?: "pot" | "rheostat";
  /** don't draw lead lines (used for custom/breadboard parts) */
  noLeads?: boolean;
  /** printed designator position (mm, left/centre of the text) when it is not beside the body */
  lp?: [number, number];
  /** transistors: symbol orientation — the base lead points this way (default "w") */
  face?: "w" | "e" | "n" | "s";
  /** transistors: mirror the symbol (collector and emitter swap sides) */
  flip?: boolean;
  /** symbol body length along the leads (mm) */
  len?: number;
  /** 3D: LEDs mounted away from their printed symbol (mm) */
  mount?: [number, number];
  /** printed only, left out of the simulation (e.g. a phototransistor nothing lights) */
  deco?: boolean;
  /** power rating (W) when it differs from the default for its kind (e.g. a load resistor) */
  watts?: number;
}

/** printed graphics that are not parts or traces */
export type MarkDef =
  | { kind: "gnd"; x: number; y: number } // earth symbol hanging below (x, y)
  | { kind: "ac"; x: number; y: number } // signal-input symbol: sine in a circle with an arrow to the left
  | { kind: "arrow"; x: number; y: number; dir: "e" | "w" | "n" | "s" } // supply arrow (tail at x, y)
  | { kind: "dot"; x: number; y: number } // junction
  | { kind: "line"; pts: [number, number][]; dash?: boolean } // printed line with no electrical meaning
  | { kind: "light"; x: number; y: number; out?: boolean }; // two light arrows (into or out of a part)

/** physical parts standing on the board */
export interface PropDef {
  kind: "dip" | "relay" | "button" | "photo" | "led" | "buzzer";
  x: number;
  y: number;
  w?: number;
  h?: number;
  color?: string;
}

/** polyline of jack ids and/or raw points; every jack on a trace is the same electrical node */
export type TraceDef = (string | [number, number])[];

export interface BlockDef {
  id: string;
  label: string;
  rect: [number, number, number, number];
  /** label position (right end of the text) when the frame is not a rectangle */
  at?: [number, number];
}

export interface TextDef {
  x: number;
  y: number;
  text: string;
  size?: number;
  align?: CanvasTextAlign;
  bold?: boolean;
  color?: string;
}

export interface ModuleDef {
  id: string;
  code: string;
  title: string;
  name: { en: string; ar: string };
  size: [number, number];
  blocks: BlockDef[];
  jacks: JackDef[];
  parts: PartDef[];
  traces: TraceDef[];
  texts?: TextDef[];
  /** local jack ids that are hard-wired to the trainer earth through the module connector */
  earth?: string[];
  /** connections made inside the module (not printed), e.g. the supply row to the blocks */
  links?: [string, string][];
  /** dashed block borders as polylines; when given, the block rectangles are not drawn */
  dashes?: [number, number][][];
  marks?: MarkDef[];
  props?: PropDef[];
  /** breadboard style module (accepts custom parts) */
  breadboard?: boolean;
}

export type WireColor = "red" | "black" | "blue" | "yellow" | "green" | "white" | "greenyellow";

export interface Wire {
  id: string;
  a: string; // global jack id
  b: string;
  color: WireColor;
  kind: "wire" | "clip";
  /** laid by the app ("Show me", or the guide), not by the student */
  by?: "app";
}

/**
 * A fault that nothing on the bench shows (Fault Hunt). `el` is a part ("m.R1") or a cord ("w.<id>");
 * a cord can only be broken inside. The simulator treats it as what it is; the views do not name it.
 */
export interface HiddenFault {
  el: string;
  what: "open" | "short" | "reversed";
}

/** instrument lead terminals that can be attached to a jack */
export type LeadId = "osc.ch1" | "osc.ch1g" | "osc.ch2" | "osc.ch2g" | "dmm.v" | "dmm.com" | "dmm2.v" | "dmm2.com";
/** the two multimeters on the bench */
export type DmmId = "dmm" | "dmm2";

export interface CustomPart extends PartDef {
  /** global jack ids */
  gpins: string[];
}
