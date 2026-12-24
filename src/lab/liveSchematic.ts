/**
 * The schematic of what is really wired on the bench: the board's fixed drawing (schematicLayout.ts)
 * with the student's cords, clips and leads drawn on it from the live netlist, and the supplies,
 * meters and VR1–VR4 they reach. Pure data; src/ui/LiveSchematic.tsx draws it.
 *
 * The board never moves. Only what stands on the bench around it is placed here, next to what it is
 * wired to: supplies and grounds as ports, scope probes as flags, meters and pots as symbols.
 */
import { buildCircuit } from "./netlist";
import { getModule } from "./modules";
import { blockOf, fixedLayout, square, transistorPins, type Pt } from "./schematicLayout";
import { VR_LABELS } from "./trainer";
import { siValue } from "./units";
import type { CustomPart, LeadId, ModuleDef, PartDef, WireColor } from "./types";
import type { Snapshot } from "@/store/bench";

export interface DLine {
  /** the cord, clip, lead or printed line in the analysis; null for a breadboard strip */
  id: string | null;
  kind: "print" | "cord" | "clip" | "lead";
  /** a socket of its net */
  jack: string;
  pts: Pt[];
  color?: WireColor;
  /** nothing the student wired reaches it */
  faint: boolean;
  /** no free way was found: drawn straight across, dashed */
  crossing?: boolean;
}
export interface DPart {
  /** part in the analysis (null: a place printed for a part that is not there) */
  id: string | null;
  sym: string;
  def?: PartDef;
  a?: Pt;
  b?: Pt;
  pos: number;
  w?: Pt;
  /** a pot used with two terminals: this end of its track is free */
  free?: Pt;
  at?: Pt;
  face?: "w" | "e" | "n" | "s";
  flip?: boolean;
  leads?: Pt[][];
  /** AC transformer taps, top to bottom */
  taps?: { jack: string; at: Pt }[];
  label: string;
  value: string;
  side: 1 | -1;
  faint: boolean;
}
export interface DSocket {
  jack: string;
  at: Pt;
  label?: string;
  lp: "n" | "s" | "e" | "w";
  used: boolean;
  faint: boolean;
}
export interface DPort {
  kind: "gnd" | "supply" | "rail" | "probe";
  /** the socket this stands for */
  jack: string;
  /** part in the analysis (supplies and scope inputs) */
  part: string | null;
  at: Pt;
  dir: "n" | "s" | "e" | "w";
  text: string;
  faint: boolean;
}
export interface Drawing {
  lines: DLine[];
  parts: DPart[];
  sockets: DSocket[];
  ports: DPort[];
  /** three or more lines meet */
  dots: { jack: string; at: Pt; faint: boolean }[];
  /** where each net's voltage can be written without covering anything: [left, middle] */
  tags: { jack: string; at: Pt; faint: boolean }[];
  blocks: { label: string; at: Pt }[];
  box: { x0: number; y0: number; x1: number; y1: number };
  /** patched sockets of the board that could not be given a drawn line (must stay empty) */
  lost: string[];
}

const GROUNDS = new Set(["tr:fg.gnd", "tr:ps.gnd", "tr:ps.gnd2", "tr:ps.gnd3", "tr:ps.gnd4", "tr:adj.gnd"]);
const SUPPLIES: Record<string, { text: string; part: string; up: boolean }> = {
  "tr:ps.p5": { text: "+5V", part: "src.ps.p5", up: true },
  "tr:ps.m5": { text: "−5V", part: "src.ps.m5", up: false },
  "tr:ps.p12": { text: "+12V", part: "src.ps.p12", up: true },
  "tr:ps.m12": { text: "−12V", part: "src.ps.m12", up: false },
  "tr:adj.vp": { text: "V+", part: "src.adj.vp", up: true },
  "tr:adj.vm": { text: "V−", part: "src.adj.vm", up: false },
};
const PROBES: Record<string, { text: string; part: string | null }> = {
  "osc.ch1": { text: "CH1", part: "ch1" },
  "osc.ch2": { text: "CH2", part: "ch2" },
  "osc.ch1g": { text: "CH1⏚", part: null },
  "osc.ch2g": { text: "CH2⏚", part: null },
};
/** width of a text in units */
export const textW = (s: string, size = 0.85) => s.length * size * 0.6;

type Box = [number, number, number, number];
const N4: Pt[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/* ---------------------------------------------------------------- */
/* the drawing grid: what is where, and finding a way through         */
/* ---------------------------------------------------------------- */
class Grid {
  readonly W: number;
  readonly H: number;
  /** 1 = a symbol, a port or a name is there */
  hard: Uint8Array;
  soft: Uint8Array;
  /** net (+1) of the line along the edge to the right of / below each point */
  h: Int32Array;
  v: Int32Array;
  /** net (+1) of a socket, corner or joint at each point */
  node: Int32Array;
  constructor(
    readonly x0: number,
    readonly y0: number,
    x1: number,
    y1: number,
  ) {
    this.W = x1 - x0 + 1;
    this.H = y1 - y0 + 1;
    const n = this.W * this.H;
    this.hard = new Uint8Array(n);
    this.soft = new Uint8Array(n);
    this.h = new Int32Array(n);
    this.v = new Int32Array(n);
    this.node = new Int32Array(n);
  }
  ix(p: Pt) {
    return (Math.round(p[1]) - this.y0) * this.W + (Math.round(p[0]) - this.x0);
  }
  inside(x: number, y: number) {
    return x >= this.x0 && y >= this.y0 && x < this.x0 + this.W && y < this.y0 + this.H;
  }
  fill(b: Box, into: "hard" | "soft" = "hard") {
    for (let y = Math.ceil(b[1]); y <= Math.floor(b[3]); y++) for (let x = Math.ceil(b[0]); x <= Math.floor(b[2]); x++) if (this.inside(x, y)) this[into][this.ix([x, y])] = 1;
  }
  /** nothing at all in this area (the points in `but` may be occupied) */
  free(b: Box, but: Pt[] = []) {
    for (let y = Math.ceil(b[1]); y <= Math.floor(b[3]); y++)
      for (let x = Math.ceil(b[0]); x <= Math.floor(b[2]); x++) {
        if (!this.inside(x, y)) return false;
        if (but.some((q) => q[0] === x && q[1] === y)) continue;
        const i = this.ix([x, y]);
        if (this.hard[i] || this.soft[i] || this.node[i] || this.h[i] || this.v[i] || (x > this.x0 && this.h[i - 1]) || (y > this.y0 && this.v[i - this.W])) return false;
      }
    return true;
  }
  /** `free` for many areas of the grid as it is now, each answered from a table of sums */
  areas(): (b: Box) => boolean {
    const w = this.W + 1;
    const sum = new Int32Array(w * (this.H + 1));
    for (let y = 0, i = 0; y < this.H; y++)
      for (let x = 0, row = 0; x < this.W; x++, i++) {
        if (this.hard[i] || this.soft[i] || this.node[i] || this.h[i] || this.v[i] || (x && this.h[i - 1]) || (y && this.v[i - this.W])) row++;
        sum[(y + 1) * w + x + 1] = sum[y * w + x + 1] + row;
      }
    return (b) => {
      const ax = Math.ceil(b[0]) - this.x0,
        ay = Math.ceil(b[1]) - this.y0,
        bx = Math.floor(b[2]) - this.x0 + 1,
        by = Math.floor(b[3]) - this.y0 + 1;
      if (ax < 0 || ay < 0 || bx > this.W || by > this.H) return false;
      return sum[by * w + bx] - sum[ay * w + bx] - sum[by * w + ax] + sum[ay * w + ax] === 0;
    };
  }
  line(pts: Pt[], net: number) {
    const n = net + 1;
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1],
        [bx, by] = pts[k];
      if (ay === by) for (let x = Math.min(ax, bx); x < Math.max(ax, bx); x++) this.h[this.ix([x, ay])] = n;
      else if (ax === bx) for (let y = Math.min(ay, by); y < Math.max(ay, by); y++) this.v[this.ix([ax, y])] = n;
    }
    for (const p of pts) this.node[this.ix(p)] = n;
  }
  /** a line of another net runs through this point */
  foreign(i: number, n: number, along: "h" | "v" | "any") {
    const x = i % this.W;
    const f = (v: number) => v !== 0 && v !== n;
    const hz = f(this.h[i]) || (x > 0 && f(this.h[i - 1])),
      vt = f(this.v[i]) || (i >= this.W && f(this.v[i - this.W]));
    return along === "h" ? hz : along === "v" ? vt : hz || vt;
  }
  /**
   * The cheapest squared way from a point to the first point `done` accepts: short, few bends, few
   * crossings; never along or through another net's line end, socket or symbol.
   */
  route(from: Pt, net: number, done: (p: Pt, dir: number) => boolean, goal?: Pt): Pt[] | null {
    const n = net + 1,
      { W, H } = this;
    const dist = new Float32Array(W * H * 4).fill(Infinity);
    const prev = new Int32Array(W * H * 4).fill(-1);
    const heap = new Heap();
    const guess = (x: number, y: number) => (goal ? Math.abs(goal[0] - x) + Math.abs(goal[1] - y) : 0);
    const s = this.ix(from);
    for (let d = 0; d < 4; d++) {
      dist[s * 4 + d] = 0;
      heap.push(guess(from[0], from[1]), s * 4 + d);
    }
    while (heap.size) {
      const st = heap.pop();
      const i = st >> 2,
        d = st & 3;
      const x = (i % W) + this.x0,
        y = Math.floor(i / W) + this.y0;
      const g = dist[st];
      if (heap.key > g + guess(x, y) + 1e-3) continue;
      if (done([x, y], i === s ? -1 : d)) {
        const pts: Pt[] = [[x, y]];
        for (let q = st; prev[q] >= 0; q = prev[q]) {
          const j = prev[q] >> 2;
          pts.unshift([(j % W) + this.x0, Math.floor(j / W) + this.y0]);
        }
        return tidy(pts);
      }
      for (let e = 0; e < 4; e++) {
        if (i !== s && (e ^ 2) === d) continue;
        const nx = x + N4[e][0],
          ny = y + N4[e][1];
        if (!this.inside(nx, ny)) continue;
        const j = this.ix([nx, ny]);
        const horiz = N4[e][1] === 0;
        const edge = horiz ? this.h[e === 0 ? i : j] : this.v[e === 1 ? i : j];
        if (edge && edge !== n) continue;
        const target = goal ? nx === goal[0] && ny === goal[1] : false;
        if (this.hard[j] && !target) continue;
        if (this.node[j] && this.node[j] !== n) continue;
        // turning on top of another net's line would look like a joint
        const turn = i !== s && e !== d;
        if (turn && this.foreign(i, n, "any")) continue;
        const cost = 1 + (turn ? 2.2 : 0) + (edge === n ? 1.5 : 0) + (this.soft[j] ? 7 : 0) + (this.foreign(j, n, "any") ? 3 : 0);
        const t = j * 4 + e;
        if (g + cost < dist[t] - 1e-4) {
          dist[t] = g + cost;
          prev[t] = st;
          heap.push(g + cost + guess(nx, ny), t);
        }
      }
    }
    return null;
  }
  /** plain distance from a point to everywhere, for choosing where to stand a meter */
  field(from: Pt, net: number): Float32Array {
    const n = net + 1,
      { W, H } = this;
    const dist = new Float32Array(W * H).fill(Infinity);
    let ring = [this.ix(from)];
    dist[ring[0]] = 0;
    for (let g = 1; ring.length; g++) {
      const next: number[] = [];
      for (const i of ring) {
        const x = i % W,
          y = Math.floor(i / W);
        for (let e = 0; e < 4; e++) {
          const nx = x + N4[e][0],
            ny = y + N4[e][1];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (dist[j] !== Infinity || this.hard[j] || (this.node[j] && this.node[j] !== n)) continue;
          const edge = e % 2 === 0 ? this.h[e === 0 ? i : j] : this.v[e === 1 ? i : j];
          if (edge && edge !== n) continue;
          dist[j] = g;
          next.push(j);
        }
      }
      ring = next;
    }
    return dist;
  }
}

class Heap {
  private k: number[] = [];
  private v: number[] = [];
  key = 0;
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const { k, v } = this;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop() {
    const { k, v } = this;
    const out = v[0];
    this.key = k[0];
    const key = k.pop()!,
      val = v.pop()!;
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = key;
      v[i] = val;
    }
    return out;
  }
}

/** drop the points in the middle of straight stretches */
function tidy(pts: Pt[]): Pt[] {
  return pts.filter((p, i) => i === 0 || i === pts.length - 1 || (pts[i - 1][0] - p[0]) * (p[1] - pts[i + 1][1]) !== (pts[i - 1][1] - p[1]) * (p[0] - pts[i + 1][0]));
}

/* ---------------------------------------------------------------- */
/* instruments and pots standing beside the board                     */
/* ---------------------------------------------------------------- */
interface Stand {
  /** terminal socket -> where it is, relative to the centre */
  pins: Record<string, Pt>;
  /** space it needs, name included, and the part of it lines may not cross */
  room: Box;
  make: (at: (p: Pt) => Pt) => Omit<DPart, "label" | "value" | "faint">;
  bias?: number;
}

const turnings = (f: (r: (p: Pt) => Pt, vert: boolean) => Stand): Stand[] => [
  f((p) => p, true),
  f(([x, y]) => [x, -y], true),
  f(([x, y]) => [y, x], false),
  f(([x, y]) => [-y, x], false),
];
const roomOf = (pts: Pt[], pad = 0): Box => [Math.min(...pts.map((p) => p[0])) - pad, Math.min(...pts.map((p) => p[1])) - pad, Math.max(...pts.map((p) => p[0])) + pad, Math.max(...pts.map((p) => p[1])) + pad];

function stands(id: string): { label: string; value: string; list: Stand[]; id: string } | null {
  const two = (sym: string, p: string, n: string) =>
    turnings((r, vert) => {
      const a = r([0, -3]),
        b = r([0, 3]);
      return {
        pins: { [p]: a, [n]: b },
        // upright: the name to the right; lying: above
        room: vert ? [-1, -3, 6, 3] : [-3, -3, 3, 2],
        make: (at) => ({ id, sym, a: at(a), b: at(b), pos: 0.5, side: 1 }),
      };
    });
  if (/^vr[1-4]$/.test(id)) {
    const list = [1, -1].flatMap((k) =>
      turnings((r, vert) => {
        const a = r([0, -3]),
          c = r([0, 3]),
          w = r([3 * k, 0]);
        return {
          pins: { [`tr:${id}.a`]: a, [`tr:${id}.b`]: w, [`tr:${id}.c`]: c },
          room: vert ? roomOf([a, c, w, [-Math.sign(w[0]) * 5, 0]]) : roomOf([a, c, w, [0, -Math.sign(w[1]) * 3]]),
          make: (at) => ({ id, sym: "POT", a: at(a), b: at(c), w: at(w), pos: 0.5, side: (vert ? (w[0] > 0 ? -1 : 1) : w[1] > 0 ? 1 : -1) as 1 | -1 }),
        };
      }),
    );
    return { id, label: id.toUpperCase(), value: VR_LABELS[id].replace("K", "k"), list };
  }
  switch (id) {
    case "src.fg":
      // its other terminal is the trainer's ground, drawn with it
      return {
        id,
        label: "FG",
        value: "",
        list: [
          { pins: { "tr:fg.out": [0, -3] }, room: [-6, -3, 1, 4], make: (at) => ({ id, sym: "FG", a: at([0, -3]), b: at([0, 3]), pos: 0.5, side: -1 }) },
          { pins: { "tr:fg.out": [3, 0] }, room: [-3, -3, 3, 4], make: (at) => ({ id, sym: "FGR", a: at([3, 0]), b: at([0, 3]), at: at([0, 0]), pos: 0.5, side: 1 }) },
        ],
      };
    case "src.ac1":
      return {
        id,
        label: "9–0–9V~",
        value: "50Hz",
        list: [1, -1].flatMap((sx) =>
          [1, -1].map((sy): Stand => {
            const taps: [string, Pt][] = [
              ["tr:ac.a", [2 * sx, -4 * sy]],
              ["tr:ac.ct", [2 * sx, 0]],
              ["tr:ac.b", [2 * sx, 4 * sy]],
            ];
            return {
              pins: Object.fromEntries(taps),
              room: sx > 0 ? [-6, -5, 2, 5] : [-2, -5, 6, 5],
              make: (at) => ({ id, sym: "XFMR", at: at([0, 0]), flip: sx < 0, taps: taps.map(([jack, p]) => ({ jack, at: at(p) })).sort((a, b) => a.at[1] - b.at[1]), pos: 0.5, side: sx > 0 ? -1 : 1 }),
              bias: sx < 0 ? 12 : 0,
            };
          }),
        ),
      };
    case "spk":
      return { id, label: "SPK", value: "8Ω", list: two("SPK", "tr:spk.p", "tr:spk.n") };
    case "dmm":
    case "dmm2":
      return { id, label: id === "dmm" ? "DMM 1" : "DMM 2", value: "", list: two("M", `${id}.v`, `${id}.com`) };
    case "m1":
      return { id, label: "DC V", value: "", list: two("M", "tr:m1.p", "tr:m1.n") };
    case "m3":
      return { id, label: "AC V", value: "", list: two("M", "tr:m3.p", "tr:m3.n") };
    case "m2":
    case "m4":
      return { id, label: id === "m2" ? "DC mA" : "AC mA", value: "", list: two("M", `tr:${id}.p`, `tr:${id}.n`) };
    case "m2.1a":
    case "m4.1a":
      return { id, label: id === "m2.1a" ? "DC 1A" : "AC 1A", value: "", list: two("M", `tr:${id.slice(0, 2)}.p1a`, `tr:${id.slice(0, 2)}.n`) };
    case "dvm.v":
      return { id, label: "DC VOLTAGE", value: "", list: two("M", "tr:dvm.v", "tr:dvm.com") };
    case "dvm.a":
      return { id, label: "DC VOLTAGE", value: "", list: two("M", "tr:dvm.a", "tr:dvm.com") };
  }
  return null;
}

/** the instrument or part of the trainer a socket belongs to */
function standOf(jack: string, wired: Set<string>): string | null {
  if (jack.startsWith("dmm")) return jack.split(".")[0];
  if (!jack.startsWith("tr:")) return null;
  const [d, t] = jack.slice(3).split(".");
  if (/^vr/.test(d)) return d;
  if (d === "fg") return "src.fg";
  if (d === "ac") return "src.ac1";
  if (d === "spk") return "spk";
  if (d === "m2" || d === "m4") return t === "p1a" || (t === "n" && wired.has(`tr:${d}.p1a`) && !wired.has(`tr:${d}.p`)) ? `${d}.1a` : d;
  if (d === "dvm") return t === "a" || (t === "com" && wired.has("tr:dvm.a") && !wired.has("tr:dvm.v")) ? "dvm.a" : "dvm.v";
  return d;
}
/** what a meter measures, written inside its circle */
export function meterLetter(id: string, s: Pick<Snapshot, "dmmMode" | "dmm2Mode">): string {
  const m = id === "dmm" ? s.dmmMode : id === "dmm2" ? (s.dmm2Mode ?? "dca") : null;
  if (m) return m === "off" ? "–" : m === "ohm" ? "Ω" : m === "diode" ? "▷|" : m === "dca" || m === "aca" ? "mA" : "V";
  return /1a$/.test(id) ? "A" : id === "m1" || id === "m3" || id === "dvm.v" ? "V" : "mA";
}

/* ---------------------------------------------------------------- */
/* putting it together                                                 */
/* ---------------------------------------------------------------- */
interface Link {
  id: string;
  kind: "cord" | "clip" | "lead" | "print";
  a: string;
  b: string;
  color?: WireColor;
}

/**
 * Points the student plugged nothing into, but which lie on a way from one point in use to another
 * (or to ground) through the board's own parts, as an emitter with its printed resistor to ground.
 * They carry current like the rest. What only hangs from one point does not.
 */
function throughPrint(mod: ModuleDef, net: (j: string) => number, touched: Set<number>): Set<number> {
  const anchor = (n: number) => n === 0 || touched.has(n);
  let parts = mod.parts.filter((p) => !p.deco && p.kind !== "EXT" && p.kind !== "SW").map((p) => new Set(p.pins.map((x) => net(`m:${x}`))));
  for (let more = true; more; ) {
    more = false;
    const ends = new Map<number, number>();
    for (const p of parts) for (const n of p) ends.set(n, (ends.get(n) ?? 0) + 1);
    for (const p of parts) for (const n of p) if (!anchor(n) && ends.get(n) === 1) p.delete(n), (more = true);
    parts = parts.filter((p) => p.size > 1);
  }
  const out = new Set<number>();
  const seen = new Set<Set<number>>();
  for (const p0 of parts) {
    if (seen.has(p0)) continue;
    const inner = new Set<number>(),
      ends = new Set<number>(),
      todo = [p0];
    seen.add(p0);
    for (let p; (p = todo.pop()); )
      for (const n of p) {
        if (anchor(n)) ends.add(n);
        else if (!inner.has(n)) {
          inner.add(n);
          for (const q of parts) if (q.has(n) && !seen.has(q)) seen.add(q), todo.push(q);
        }
      }
    if (ends.size > 1) for (const n of inner) out.add(n);
  }
  return out;
}

export function drawSchematic(s: Snapshot, all = false): Drawing {
  const mod = getModule(s.moduleId);
  const net = buildCircuit(s).nodeOf;
  const links: Link[] = [
    ...s.wires.filter((w) => w.a !== w.b).map((w): Link => ({ id: w.id, kind: w.kind === "clip" ? "clip" : "cord", a: w.a, b: w.b, color: w.color })),
    ...(Object.entries(s.leads) as [LeadId, string | null][]).filter(([l, j]) => j && !((l === "dmm.v" || l === "dmm.com") && s.dmmMode === "off") && !((l === "dmm2.v" || l === "dmm2.com") && s.dmm2Mode === "off")).map(([l, j]): Link => ({ id: `lead:${l}`, kind: "lead", a: l, b: j! })),
  ];
  const wired = new Set(links.flatMap((l) => [l.a, l.b]));
  const touched = new Set([...wired].map(net));
  // ground is everywhere: a part hanging from it is only "reached" through its other end
  // points inside the board with no socket of their own are reached through the part that ends there
  const open = new Set(mod.jacks.filter((j) => !j.hidden).map((j) => net(`m:${j.id}`)));
  for (let more = true; more; ) {
    more = false;
    for (const p of mod.parts) {
      if (p.deco || p.kind === "EXT") continue;
      const ns = p.pins.map((x) => net(`m:${x}`));
      if (ns.some((n) => n !== 0 && touched.has(n))) for (const n of ns) if (n !== 0 && !open.has(n) && !touched.has(n)) touched.add(n), (more = true);
    }
  }
  for (const n of throughPrint(mod, net, touched)) touched.add(n);
  // ground is one net everywhere, so a printed ground line counts as reached only if something in use stands on it
  const groundRun = groundRuns(mod, wired, (j) => net(j) !== 0 && touched.has(net(j)));
  const reached = (jacks: string[]) => {
    if (jacks.length === 1 && net(jacks[0]) === 0) return groundRun.has(jacks[0]) || wired.has(jacks[0]);
    const others = jacks.filter((j) => j && net(j) !== 0);
    return others.length ? others.some((j) => touched.has(net(j))) : jacks.some((j) => wired.has(j));
  };
  const out: Drawing = { lines: [], parts: [], sockets: [], ports: [], dots: [], tags: [], blocks: [], box: { x0: 0, y0: 0, x1: 1, y1: 1 }, lost: [] };
  const pos = new Map<string, Pt>();
  /** a breadboard hole used by several legs and cords has a joint for each: "jack|owner" */
  const where = (jack: string, owner: string) => pos.get(`${jack}|${owner}`) ?? pos.get(jack);

  let g: Grid;
  const parts: { p: DPart; keep: Box[] }[] = [];
  const M = 13;
  if (mod.breadboard) g = breadboard(s, links, out, pos, parts, net, M);
  else g = board();

  /* ---- the board's own drawing ---- */
  function board(): Grid {
    const fx = fixedLayout(mod);
    const used = new Set([...wired].filter((j) => j.startsWith("m:")).map((j) => blockOf(j.slice(2))));
    const shown = fx.blocks.filter((b) => b.id !== "p" && (all || used.has(b.id)));
    if (!shown.length && !links.length) shown.push(...fx.blocks.filter((b) => b.id !== "p"));
    const show = new Set(shown.map((b) => b.id));
    const x0 = Math.min(...shown.map((b) => b.x0), ...(shown.length ? [] : [0])),
      y0 = Math.min(...shown.map((b) => b.y0), ...(shown.length ? [] : [0])),
      x1 = Math.max(...shown.map((b) => b.x1), ...(shown.length ? [] : [20])),
      y1 = Math.max(...shown.map((b) => b.y1), ...(shown.length ? [] : [10]));
    // the supply row stands above the blocks on show, its sockets five units apart
    const row = fx.blocks.find((b) => b.id === "p");
    const withRow = !!row && (all || used.has("p"));
    const rowAt = new Map<string, Pt>();
    if (withRow) {
      show.add("p");
      [...fx.sockets.values()]
        .filter((q) => blockOf(q.jack.slice(2)) === "p" && (all || wired.has(q.jack)))
        .sort((a, b) => a.at[0] - b.at[0])
        .forEach((q, i) => rowAt.set(q.jack, [x0 + 3 + i * 6, y0 - 9]));
    }
    const top = withRow ? y0 - 9 : y0;
    const g = new Grid(x0 - M, top - M + 4, x1 + M, y1 + M - 3);
    for (const b of shown) out.blocks.push({ label: b.label, at: [b.x0, b.y0 - 3] });
    for (const q of fx.sockets.values()) {
      if (!show.has(blockOf(q.jack.slice(2))) || (blockOf(q.jack.slice(2)) === "p" && !rowAt.has(q.jack))) continue;
      const at = rowAt.get(q.jack) ?? q.at;
      pos.set(q.jack, at);
      g.node[g.ix(at)] = net(q.jack) + 1;
      if (!q.hidden) out.sockets.push({ jack: q.jack, at, label: rowAt.has(q.jack) ? undefined : q.label, lp: q.lp, used: wired.has(q.jack), faint: !reached([q.jack]) });
      if (q.label && !q.hidden && !rowAt.has(q.jack)) {
        const w = textW(q.label, 0.75);
        g.fill(q.lp === "n" ? [at[0] - w / 2, at[1] - 1, at[0] + w / 2, at[1] - 1] : q.lp === "s" ? [at[0] - w / 2, at[1] + 1, at[0] + w / 2, at[1] + 1] : q.lp === "e" ? [at[0] + 1, at[1], at[0] + w + 0.6, at[1]] : [at[0] - w - 0.6, at[1], at[0] - 1, at[1]], "soft");
      }
    }
    for (const l of fx.lines) {
      if (!show.has(blockOf(l.a.slice(2)))) continue;
      out.lines.push({ id: l.id, kind: "print", jack: l.a, pts: l.pts, faint: !reached([l.a]) });
      g.line(l.pts, net(l.a));
    }
    // supply and earth symbols printed on the board
    for (const r of fx.rails) {
      const at = pos.get(r.jack);
      if (!at) continue;
      const [dx, dy] = r.dir === "n" ? [0, -1] : r.dir === "s" ? [0, 1] : r.dir === "e" ? [1, 0] : [-1, 0];
      const w = r.gnd ? 1 : textW(r.text) / 2;
      out.ports.push({ kind: r.gnd ? "gnd" : "rail", jack: r.jack, part: null, at, dir: r.dir, text: r.text, faint: r.gnd ? !reached([r.jack]) : !touched.has(net(r.jack)) });
      const box: Box = dy ? [at[0] - w, Math.min(at[1] + dy, at[1] + dy * 2), at[0] + w, Math.max(at[1] + dy, at[1] + dy * 2)] : [Math.min(at[0] + dx, at[0] + dx * (2 * w + 1)), at[1], Math.max(at[0] + dx, at[0] + dx * (2 * w + 1)), at[1]];
      g.fill(box);
    }
    // VR1–VR4 patched where the board prints a place for them stand in that place
    const absorbed = new Set<string>();
    for (const p of fx.parts) {
      if (!show.has(p.block)) continue;
      const jacks = p.def.pins.map((x) => `m:${x}`);
      const base = { def: p.def, pos: p.pos, label: p.def.label ?? "", side: p.side };
      if (p.def.kind === "EXT") {
        const vr = potIn(jacks, absorbed);
        const keep = bodyBoxes(p.a!, p.b!, p.pos);
        if (vr) {
          absorbed.add(vr.id);
          const [A, B] = [p.a!, p.b!];
          const mid: Pt = [A[0] + (B[0] - A[0]) * p.pos, A[1] + (B[1] - A[1]) * p.pos];
          const u: Pt = [Math.sign(B[0] - A[0]), Math.sign(B[1] - A[1])];
          const h = keep[0][3] - keep[0][1] > keep[0][2] - keep[0][0] ? (keep[0][3] - keep[0][1]) / 2 : (keep[0][2] - keep[0][0]) / 2;
          const text = { label: vr.id.toUpperCase(), value: VR_LABELS[vr.id].replace("K", "k"), faint: false };
          /** the cord to each printed socket is seen as the lead of the pot */
          const lead: Pt[][] = [];
          if (jacks.length === 3) {
            pos.set(`tr:${vr.id}.${vr.ends[0]}`, A);
            pos.set(`tr:${vr.id}.b`, p.w!);
            pos.set(`tr:${vr.id}.${vr.ends[1]}`, B);
            lead.push([A, [mid[0] - u[0] * h, mid[1] - u[1] * h]], wiperPath(p.w!, A, B, mid), [B, [mid[0] + u[0] * h, mid[1] + u[1] * h]]);
            parts.push({ p: { ...base, ...text, id: vr.id, sym: "POT", a: A, b: B, w: p.w }, keep });
          } else {
            // two terminals: the wiper goes to one socket, the used end of the track to the other
            const k = vr.wiper === 0 ? -1 : 1;
            const [E, W] = vr.wiper === 0 ? [B, A] : [A, B];
            const free: Pt = [mid[0] + u[0] * k * (h + 0.35), mid[1] + u[1] * k * (h + 0.35)];
            const q: Pt = u[1] ? [-p.side * 1.5, 0] : [0, p.side * 1.5];
            pos.set(`tr:${vr.id}.${vr.ends[0]}`, E);
            pos.set(`tr:${vr.id}.b`, W);
            lead[vr.wiper] = [W, [W[0] + q[0], W[1] + q[1]], [mid[0] + q[0], mid[1] + q[1]], [mid[0] + q[0] * 0.35, mid[1] + q[1] * 0.35]];
            lead[1 - vr.wiper] = [E, [mid[0] - u[0] * k * h, mid[1] - u[1] * k * h]];
            parts.push({ p: { ...base, ...text, id: vr.id, sym: "RHEO", a: E, b: W, free }, keep });
          }
          for (const [i, l] of vr.cords) {
            out.lines.push({ id: l.id, kind: "cord", jack: l.a, pts: jacks[i] === l.a ? lead[i] : [...lead[i]].reverse(), color: l.color, faint: false });
            links.splice(links.indexOf(l), 1);
          }
        } else parts.push({ p: { ...base, id: null, sym: "EXT", a: p.a, b: p.b, w: p.w, value: "", faint: true }, keep });
        continue;
      }
      const id = `m.${p.def.id}`;
      const faint = !reached(jacks) || (p.def.kind === "SW" || !!p.def.deco);
      const value = p.def.kind === "SW" ? "" : siValue(p.def);
      if (p.at) {
        const c = p.at;
        for (const l of p.leads!) g.line(l, net(jacks[p.leads!.indexOf(l)]));
        parts.push({ p: { ...base, id, sym: p.def.kind, at: c, face: p.face, flip: p.flip, leads: p.leads, value, faint }, keep: [[c[0] - 1, c[1] - 1, c[0] + 1, c[1] + 1]] });
      } else parts.push({ p: { ...base, id: p.def.kind === "SW" ? null : id, sym: p.def.kind, a: p.a, b: p.b, value, faint }, keep: bodyBoxes(p.a!, p.b!, p.pos) });
    }
    for (const { p, keep } of parts) {
      keep.forEach((b) => g.fill(b));
      // the leads of a part, from its body to its sockets
      if (p.a && p.b) {
        // (a pot in a two-terminal place may stand the other way round)
        const at = (q: Pt) => net(`m:${p.def!.pins.find((x) => pos.get(`m:${x}`) === q)}`);
        const nets = [at(p.a), at(p.b)];
        leadLine(g, p.a, keep[0], nets[0]);
        leadLine(g, p.b, keep[0], nets[1]);
      }
      if (p.w) g.line(square([p.w, [Math.round((p.a![0] + p.b![0]) / 2), Math.round((p.a![1] + p.b![1]) / 2)]], Math.abs(p.a![0] - p.b![0]) < 1), net(`m:${p.def!.pins[1]}`));
      nameRoom(g, p);
    }
    for (const [id, a, b] of fx.links) if (show.has(blockOf(a.slice(2)))) links.unshift({ id, kind: "print", a, b });
    return g;
  }

  /** the trainer's pot whose terminals are patched to a place printed for one */
  function potIn(jacks: string[], taken: Set<string>) {
    for (const n of [1, 2, 3, 4]) {
      const id = `vr${n}`;
      if (taken.has(id)) continue;
      const cords: [number, Link, string][] = [];
      for (const l of links)
        for (const [x, y] of [
          [l.a, l.b],
          [l.b, l.a],
        ]) {
          const i = jacks.indexOf(x);
          if (i >= 0 && y.startsWith(`tr:${id}.`)) cords.push([i, l, y.slice(-1)]);
        }
      const t = (i: number) => cords.filter((c) => c[0] === i).map((c) => c[2]);
      if (cords.length !== jacks.length || new Set(cords.map((c) => c[0])).size !== jacks.length || new Set(cords.map((c) => c[2])).size !== jacks.length) continue;
      if (jacks.length === 3) {
        if (t(1)[0] !== "b") continue;
        return { id, ends: [t(0)[0], t(2)[0]], wiper: 1, cords: cords.map((c): [number, Link] => [c[0], c[1]]) };
      }
      const wiper = [0, 1].find((i) => t(i)[0] === "b");
      if (wiper === undefined) continue;
      return { id, ends: [t(1 - wiper)[0]], wiper, cords: cords.map((c): [number, Link] => [c[0], c[1]]) };
    }
    return null;
  }

  /* ---- the student's wiring ---- */
  const draw = (l: Link, pts: Pt[] | null, a: Pt, b: Pt) => {
    const n = net(l.a);
    const p = pts ?? [a, b];
    out.lines.push({ id: l.id, kind: l.kind, jack: l.a, pts: p, color: l.color, faint: false, ...(pts ? {} : { crossing: true }) });
    if (pts) g.line(pts, n);
  };
  const join = (l: Link, a: Pt, b: Pt) => draw(l, a[0] === b[0] && a[1] === b[1] ? [a, b] : g.route(a, net(l.a), (p) => p[0] === b[0] && p[1] === b[1], b), a, b);

  const isPort = (j: string) => GROUNDS.has(j) || j in SUPPLIES || j in PROBES;
  let todo = [...links];
  const take = (f: (l: Link) => boolean) => {
    const got = todo.filter(f);
    todo = todo.filter((l) => !got.includes(l));
    return got;
  };
  const len = (l: Link) => {
    const a = where(l.a, l.id)!,
      b = where(l.b, l.id)!;
    return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  };
  const joinPlaced = () => {
    for (const l of take((l) => !!where(l.a, l.id) && !!where(l.b, l.id)).sort((x, y) => +(x.kind !== "print") - +(y.kind !== "print") || len(x) - len(y))) join(l, where(l.a, l.id)!, where(l.b, l.id)!);
  };

  /** a supply, ground or probe drawn at the end of a short line from its socket */
  const port = (l: Link) => {
    const [end, from] = isPort(l.a) && where(l.b, l.id) ? [l.a, where(l.b, l.id)!] : [l.b, where(l.a, l.id)!];
    const P = portShape(end);
    let dir: DPort["dir"] = "n";
    const n = net(end);
    const pts = g.route(from, n, (p, d) => {
      for (const k of P.dirs) {
        const b = portBox(p, k, P.w, P.kind);
        // the line may not arrive through the symbol itself
        const back = N4[(d + 2) & 3];
        if (d >= 0 && back && p[0] + back[0] >= b[0] && p[0] + back[0] <= b[2] && p[1] + back[1] >= b[1] && p[1] + back[1] <= b[3]) continue;
        if (d < 0) continue; // at least one unit of line, so the cord can be seen and tapped
        // ending on another net's line would look like a joint
        if (!g.free(b) || g.foreign(g.ix(p), n + 1, "any")) continue;
        dir = k;
        return true;
      }
      return false;
    });
    const at = pts ? pts[pts.length - 1] : from;
    out.ports.push({ kind: P.kind, jack: end, part: P.part, at, dir, text: P.text, faint: false });
    g.fill(portBox(at, dir, P.w, P.kind));
    draw(l, pts, from, at);
  };

  joinPlaced();
  const nearBoard = take((l) => (isPort(l.a) && !!where(l.b, l.id)) || (isPort(l.b) && !!where(l.a, l.id)));
  // grounds and supplies first: they sit closest to their sockets
  nearBoard.sort((x, y) => +(x.kind === "lead") - +(y.kind === "lead")).forEach(port);

  const standing = new Set<string>();
  for (let guard = 0; todo.length && guard < 60; guard++) {
    // the next instrument with a lead in something already drawn (or, failing that, any)
    const idOf = (j: string) => (isPort(j) && standOf(j, wired) !== "src.fg" ? null : j === "tr:fg.gnd" ? null : standOf(j, wired));
    const free = (j: string) => !where(j, "") && !isPort(j) && idOf(j);
    const next = todo.find((l) => (free(l.a) && where(l.b, l.id)) || (free(l.b) && where(l.a, l.id))) ?? todo.find((l) => free(l.a) || free(l.b));
    if (!next) break;
    const id = idOf(free(next.a) ? next.a : next.b)!;
    if (standing.has(id)) break;
    standing.add(id);
    place(id);
    joinPlaced();
    take((l) => (isPort(l.a) && !!where(l.b, l.id)) || (isPort(l.b) && !!where(l.a, l.id))).forEach(port);
  }
  // a cord between two supply sockets touches nothing else: it is drawn beside the board
  for (const l of todo.splice(0)) {
    const [A, B] = [portShape(l.a), portShape(l.b)];
    const spot = findSpot([-4, -4, 10, 4]);
    if (!spot) {
      out.lost.push(l.id);
      continue;
    }
    const a: Pt = [spot[0], spot[1]],
      b: Pt = [spot[0] + 6, spot[1]];
    for (const [P, at, j] of [
      [A, a, l.a],
      [B, b, l.b],
    ] as const) {
      const dir = P.dirs[0];
      out.ports.push({ kind: P.kind, jack: j, part: P.part, at, dir, text: P.text, faint: false });
      g.fill(portBox(at, dir, P.w, P.kind));
    }
    draw(l, [a, b], a, b);
  }

  function findSpot(room: Box): Pt | null {
    const free = g.areas();
    for (let y = g.y0 + g.H - 1; y >= g.y0; y--) for (let x = g.x0; x < g.x0 + g.W; x++) if (free([x + room[0], y + room[1], x + room[2], y + room[3]])) return [x, y];
    return null;
  }

  function place(id: string) {
    const S = stands(id);
    if (!S) return;
    const ends: { jack: string; f: Float32Array }[] = [];
    for (const l of todo)
      for (const [x, y] of [
        [l.a, l.b],
        [l.b, l.a],
      ]) {
        const p = where(y, l.id);
        if (S.list[0].pins[x] && p) ends.push({ jack: x, f: g.field(p, net(x)) });
      }
    let best = Infinity,
      at: Pt | null = null,
      how: Stand | null = null;
    const free = g.areas();
    if (ends.length)
      for (const st of S.list) {
        // where all its terminals are on the paper; each one's way is read at a fixed distance
        const q = ends.map((e) => st.pins[e.jack]);
        const xs = q.map((p) => p[0]),
          ys = q.map((p) => p[1]);
        const off = q.map((p) => p[1] * g.W + p[0]);
        for (let y = g.y0 - Math.min(0, ...ys); y < g.y0 + g.H - Math.max(0, ...ys); y++)
          for (let x = g.x0 - Math.min(0, ...xs); x < g.x0 + g.W - Math.max(0, ...xs); x++) {
            const i = (y - g.y0) * g.W + x - g.x0;
            let c = st.bias ?? 0;
            for (let k = 0; k < off.length && c < best; k++) c += ends[k].f[i + off[k]];
            if (!(c < best)) continue;
            // one unit of air around it
            if (!free([x + st.room[0] - 1, y + st.room[1] - 1, x + st.room[2] + 1, y + st.room[3] + 1])) continue;
            best = c;
            at = [x, y];
            how = st;
          }
      }
    if (!at) {
      how = S.list[0];
      at = findSpot([how.room[0] - 1, how.room[1] - 1, how.room[2] + 1, how.room[3] + 1]);
    }
    if (!at || !how) return;
    const c = at;
    const abs = (p: Pt): Pt => [c[0] + p[0], c[1] + p[1]];
    const p: DPart = { ...how.make(abs), label: S.label, value: S.value, faint: false };
    parts.push({ p, keep: [] });
    const pins = Object.entries(how.pins);
    // lines stay clear of the whole symbol and its name; its terminals are the way in
    g.fill([c[0] + how.room[0], c[1] + how.room[1], c[0] + how.room[2], c[1] + how.room[3]], "hard");
    for (const [j, q] of pins) {
      const a = abs(q);
      // the two ranges of a meter share its common terminal: joined inside the trainer
      const other = pos.get(j);
      pos.set(j, a);
      g.hard[g.ix(a)] = 0;
      g.node[g.ix(a)] = net(j) + 1;
      out.sockets.push({ jack: j, at: a, lp: "n", used: wired.has(j), faint: false });
      if (other) {
        const pts = g.route(a, net(j), (p) => p[0] === other[0] && p[1] === other[1], other);
        out.lines.push({ id: null, kind: "print", jack: j, pts: pts ?? [a, other], faint: false, ...(pts ? {} : { crossing: true }) });
        if (pts) g.line(pts, net(j));
      }
    }
  }

  out.lost.push(...todo.map((l) => l.id));
  out.parts = parts.map((x) => x.p);

  /* ---- joints ---- */
  const arms = new Map<string, { jack: string; at: Pt; dirs: Set<string> }>();
  const arm = (p: Pt, q: Pt, jack: string) => {
    const k = `${p[0]},${p[1]}`;
    let a = arms.get(k);
    if (!a) arms.set(k, (a = { jack, at: p, dirs: new Set() }));
    a.dirs.add(`${Math.sign(q[0] - p[0])},${Math.sign(q[1] - p[1])}`);
  };
  const ends = new Set<string>();
  for (const l of out.lines) {
    for (const p of [l.pts[0], l.pts[l.pts.length - 1]]) ends.add(`${p[0]},${p[1]}`);
  }
  for (const p of out.parts) for (const q of [p.a, p.b, p.w, ...(p.leads ?? []).flatMap((l) => [l[0], l[l.length - 1]])]) if (q) ends.add(`${q[0]},${q[1]}`);
  const lay = (pts: Pt[], jack: string) => {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      arm(a, b, jack);
      arm(b, a, jack);
      // an end of another line of the same net on this stretch is a joint too
      const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      for (let k = 1; k < n; k++) {
        const m: Pt = [a[0] + Math.sign(b[0] - a[0]) * k, a[1] + Math.sign(b[1] - a[1]) * k];
        const key = `${m[0]},${m[1]}`;
        if (ends.has(key) && g.inside(m[0], m[1]) && (g.node[g.ix(m)] === net(jack) + 1 || !g.node[g.ix(m)])) {
          arm(m, a, jack);
          arm(m, b, jack);
        }
      }
    }
  };
  for (const l of out.lines) if (!l.crossing) lay(l.pts, l.jack);
  for (const p of out.parts) {
    if (p.leads) p.leads.forEach((l, i) => lay(l, `m:${p.def!.pins[i]}`));
    else if (p.a && p.b && p.def && !mod.breadboard) {
      arm(p.a, p.b, `m:${p.def.pins[0]}`);
      arm(p.b, p.a, `m:${p.def.pins[p.def.pins.length - 1]}`);
    }
  }
  const sock = new Set(out.sockets.map((q) => `${q.at[0]},${q.at[1]}`));
  for (const [k, a] of arms) if (a.dirs.size >= 3 && !sock.has(k)) out.dots.push({ jack: a.jack, at: a.at, faint: !reached([a.jack]) });

  /* ---- a clear spot by each net for its voltage ---- */
  const done = new Set<number>();
  const TW = 5; // "−12.0 V" with some air
  const tag = (jack: string, near: Pt[], faint: boolean) => {
    const n = net(jack);
    if (done.has(n) || n === 0) return;
    for (const r of [0, 1, 2, 3])
      for (const p of near)
        for (const [dx, dy] of [
          [-TW / 2, -1 - r],
          [-TW / 2, 1 + r],
          [1 + r, -1],
          [1 + r, 1],
          [-1 - r - TW, -1],
          [-1 - r - TW, 1],
          [1 + r, 0],
          [-1 - r - TW, 0],
        ]) {
          const at: Pt = [p[0] + dx, p[1] + dy];
          const b: Box = [at[0], at[1], at[0] + TW, at[1]];
          if (!g.free(b)) continue;
          g.fill([b[0], b[1] - 1, b[2], b[3] + 1], "soft");
          done.add(n);
          out.tags.push({ jack, at, faint });
          return;
        }
  };
  const byNet = new Map<number, { jack: string; pts: Pt[]; faint: boolean }>();
  const note = (jack: string, p: Pt, faint: boolean) => {
    const n = net(jack);
    const e = byNet.get(n) ?? { jack, pts: [], faint };
    e.pts.push(p);
    e.faint &&= faint;
    byNet.set(n, e);
  };
  for (const q of out.sockets) note(q.jack, q.at, q.faint);
  for (const l of out.lines) if (l.pts.length > 1) for (let i = 1; i < l.pts.length; i++) note(l.jack, [Math.round((l.pts[i][0] + l.pts[i - 1][0]) / 2), Math.round((l.pts[i][1] + l.pts[i - 1][1]) / 2)], l.faint);
  for (const e of [...byNet.values()].sort((a, b) => +a.faint - +b.faint)) tag(e.jack, e.pts, e.faint);

  /* ---- the frame ---- */
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const see = (p: Pt, r = 0) => ((x0 = Math.min(x0, p[0] - r)), (y0 = Math.min(y0, p[1] - r)), (x1 = Math.max(x1, p[0] + r)), (y1 = Math.max(y1, p[1] + r)));
  for (const l of out.lines) l.pts.forEach((p) => see(p, 1));
  for (const q of out.sockets) see(q.at, 1.6);
  for (const p of out.ports) {
    const w = textW(p.text) + 1;
    see(p.at, 2.4);
    if (p.dir === "e") see([p.at[0] + w, p.at[1]]);
    if (p.dir === "w") see([p.at[0] - w, p.at[1]]);
  }
  for (const p of out.parts) {
    for (const q of [p.a, p.b, p.w, p.at]) if (q) see(q, 2);
    const c = p.at ?? (p.a && p.b ? ([(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2] as Pt) : null);
    if (c) see([c[0] + p.side * (p.sym === "XFMR" ? 7 : 5.5), c[1]]);
  }
  for (const t of out.tags) if (!t.faint) see(t.at, 0.6), see([t.at[0] + TW, t.at[1]], 0.6);
  for (const b of out.blocks) see([b.at[0], b.at[1] - 0.5]);
  out.box = { x0: x0 - 0.5, y0: y0 - 0.5, x1: x1 + 0.5, y1: y1 + 0.5 };
  return out;
}

/** sockets of the printed ground lines that carry something in use */
function groundRuns(mod: ModuleDef, wired: Set<string>, live: (jack: string) => boolean): Set<string> {
  const up = new Map<string, string>();
  const find = (x: string): string => {
    const u = up.get(x) ?? x;
    return u === x ? x : find(u);
  };
  for (const tr of mod.traces) {
    const ids = tr.filter((x): x is string => typeof x === "string");
    ids.slice(1).forEach((x) => up.set(find(x), find(ids[0])));
  }
  const use = new Set<string>();
  for (const j of mod.jacks) if (wired.has(`m:${j.id}`)) use.add(find(j.id));
  for (const p of mod.parts) if (!p.deco && p.kind !== "EXT" && p.pins.some((x) => live(`m:${x}`))) p.pins.forEach((x) => use.add(find(x)));
  return new Set(mod.jacks.filter((j) => use.has(find(j.id))).map((j) => `m:${j.id}`));
}

function portShape(j: string): { kind: DPort["kind"]; text: string; part: string | null; w: number; dirs: DPort["dir"][] } {
  if (j in SUPPLIES) {
    const x = SUPPLIES[j];
    return { kind: "supply", text: x.text, part: x.part, w: textW(x.text), dirs: x.up ? ["n", "e", "w", "s"] : ["s", "e", "w", "n"] };
  }
  if (j in PROBES) return { kind: "probe", ...PROBES[j], w: textW(PROBES[j].text) + 0.6, dirs: ["n", "e", "w", "s"] };
  return { kind: "gnd", text: "", part: null, w: 2, dirs: ["s"] };
}
function portBox(p: Pt, dir: DPort["dir"], w: number, kind: DPort["kind"]): Box {
  if (kind === "gnd") return [p[0] - 1, p[1] + 1, p[0] + 1, p[1] + 2];
  const hw = Math.ceil(w / 2);
  return dir === "n" ? [p[0] - hw, p[1] - 2, p[0] + hw, p[1] - 1] : dir === "s" ? [p[0] - hw, p[1] + 1, p[0] + hw, p[1] + 2] : dir === "e" ? [p[0] + 1, p[1] - 1, p[0] + 1 + Math.ceil(w), p[1] + 1] : [p[0] - 1 - Math.ceil(w), p[1] - 1, p[0] - 1, p[1] + 1];
}

/** from the wiper socket square onto the middle of the track */
export function wiperPath(w: Pt, a: Pt, b: Pt, mid: Pt): Pt[] {
  const vert = Math.abs(a[0] - b[0]) < Math.abs(a[1] - b[1]);
  const tip: Pt = vert ? [mid[0] + Math.sign(w[0] - mid[0]) * 0.55, mid[1]] : [mid[0], mid[1] + Math.sign(w[1] - mid[1]) * 0.55];
  const corner: Pt = vert ? [w[0], mid[1]] : [mid[0], w[1]];
  return corner[0] === w[0] && corner[1] === w[1] ? [w, tip] : [w, corner, tip];
}

/** the space a part's body takes: lines may not run over it */
function bodyBoxes(a: Pt, b: Pt, pos: number): Box[] {
  const c: Pt = [a[0] + (b[0] - a[0]) * pos, a[1] + (b[1] - a[1]) * pos];
  if (a[0] !== b[0] && a[1] !== b[1]) return [[c[0] - 1, c[1] - 1, c[0] + 1, c[1] + 1]];
  const L = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const h = Math.min(1.2, L / 2 - 1);
  return a[0] === b[0] ? [[c[0] - 0.4, c[1] - h, c[0] + 0.4, c[1] + h]] : [[c[0] - h, c[1] - 0.4, c[0] + h, c[1] + 0.4]];
}
/** the wire of a part from its socket to its body */
function leadLine(g: Grid, p: Pt, body: Box, net: number) {
  const cx = (body[0] + body[2]) / 2,
    cy = (body[1] + body[3]) / 2;
  if (Math.abs(p[0] - cx) > 0.6 && Math.abs(p[1] - cy) > 0.6) return;
  const q: Pt = Math.abs(p[0] - cx) <= 0.6 ? [p[0], p[1] < cy ? Math.ceil(body[1]) : Math.floor(body[3])] : [p[0] < cx ? Math.ceil(body[0]) : Math.floor(body[2]), p[1]];
  const n = g.node[g.ix(q)];
  g.line([p, q], net);
  g.node[g.ix(q)] = n;
}
/** keep the names of parts readable: lines prefer to go round them */
function nameRoom(g: Grid, p: DPart) {
  const c = p.at ?? ([p.a![0] + (p.b![0] - p.a![0]) * p.pos, p.a![1] + (p.b![1] - p.a![1]) * p.pos] as Pt);
  // the live current takes the place of the rating: leave room for "↓ 12.3 mA"
  const v = Math.max(textW(p.value, 0.75), 4.2);
  const vert = p.at ? true : p.a![0] === p.b![0];
  const off = p.at ? 2 : 1;
  const w = vert ? Math.max(textW(p.label), v) : textW(p.label) + v;
  if (vert) g.fill(p.side > 0 ? [c[0] + off, c[1] - 1, c[0] + off + w, c[1] + 1] : [c[0] - off - w, c[1] - 1, c[0] - off, c[1] + 1], "soft");
  else g.fill([c[0] - w / 2, p.side > 0 ? c[1] - 2 : c[1] + 1, c[0] + w / 2, p.side > 0 ? c[1] - 1 : c[1] + 2], "soft");
}

/* ---------------------------------------------------------------- */
/* the free breadboard                                                 */
/* ---------------------------------------------------------------- */
/**
 * A breadboard strip is one electrical point however long it is, so it is drawn as an upright line,
 * in the order the strips have on the board, and every part and cord is a rung between two of them.
 */
function breadboard(s: Snapshot, links: Link[], out: Drawing, pos: Map<string, Pt>, parts: { p: DPart; keep: Box[] }[], net: (j: string) => number, M: number): Grid {
  const mod = getModule(s.moduleId);
  const stripOf = new Map<string, number>();
  mod.traces.forEach((tr, t) => {
    // the rail's end socket is a trace of its own joined to the rail
    const ids = tr.filter((x): x is string => typeof x === "string");
    const known = ids.map((x) => stripOf.get(x)).find((x) => x !== undefined) ?? t;
    ids.forEach((x) => stripOf.set(x, known));
  });
  const holeX = new Map(mod.jacks.map((j) => [j.id, j.x]));
  const of = (j: string) => stripOf.get(j.slice(2))!;
  const isHole = (j: string) => j.startsWith("m:");
  const used = new Map<number, { x: number; name: string }>();
  const use = (j: string) => {
    if (!isHole(j)) return;
    const id = j.slice(3 + 2);
    const rail = /^(tp|tn|bp|bn)/.exec(id)?.[1];
    const col = +id.replace(/\D/g, "");
    if (!used.has(of(j))) used.set(of(j), { x: rail ? (rail[0] === "t" ? -1000 : 1000) + (rail[1] === "p" ? 0 : 1) : holeX.get(j.slice(2))! + (/^[a-e]/.test(id) ? 0 : 0.5), name: rail ? (rail[1] === "p" ? "+" : "−") : `${col}` });
  };
  const custom = s.customParts as CustomPart[];
  custom.forEach((p) => p.gpins.forEach(use));
  links.forEach((l) => (use(l.a), use(l.b)));
  const order = [...used.entries()].sort((a, b) => a[1].x - b[1].x);
  const X = new Map(order.map(([t], i) => [t, i * 8]));
  const rows: [number, number, number][] = []; // taken stretches: x0, x1, y
  const spanFree = (x0: number, x1: number, y: number) => !rows.some((r) => Math.abs(r[2] - y) < 4 && r[0] < x1 && r[1] > x0);
  const claim = (x0: number, x1: number, n: number) => {
    for (let y = 0; ; y++) {
      let ok = true;
      for (let k = 0; k < n; k++) ok &&= spanFree(x0, x1, y + k * 2);
      if (!ok) continue;
      for (let k = 0; k < n; k++) rows.push([x0, x1, y + k * 2]);
      return y;
    }
  };
  const at = new Map<number, number[]>(); // strip -> rows used on it
  const spot = (j: string, owner: string, y: number) => {
    const p: Pt = [X.get(of(j))!, y];
    pos.set(`${j}|${owner}`, p);
    (at.get(of(j)) ?? (at.set(of(j), []), at.get(of(j))!)).push(y);
    return p;
  };
  const made: DPart[] = [];
  for (const p of custom) {
    const id = `u.${p.id}`;
    const xs = p.gpins.map((j) => X.get(of(j))!);
    const base = { id, sym: p.kind, def: p, label: p.label ?? p.id, value: siValue(p), pos: 0.5, faint: false };
    if (p.gpins.length === 3) {
      const [c, b, e] = xs;
      const right = (c + e) / 2 >= b;
      const cx = b + (right ? 4 : -4);
      const y = claim(Math.min(...xs, cx - 2), Math.max(...xs, cx + 2), 3) + 2;
      const face = right ? "w" : "e";
      const pins = transistorPins(face, !right);
      const [C, B, E] = [spot(p.gpins[0], id, y - 2), spot(p.gpins[1], id, y), spot(p.gpins[2], id, y + 2)];
      const abs = (q: Pt): Pt => [cx + q[0], y + q[1]];
      made.push({ ...base, at: [cx, y], face, flip: !right, leads: [[abs(pins.c), C], [abs(pins.b), B], [abs(pins.e), E]], side: right ? 1 : -1 });
      continue;
    }
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    if (x0 === x1) {
      // both legs in one strip: shorted, drawn as a loop beside it
      const y = claim(x0, x0 + 6, 3);
      const a = spot(p.gpins[0], id, y),
        b = spot(p.gpins[1], id, y + 4);
      made.push({ ...base, a: [x0 + 3, y], b: [x0 + 3, y + 4], leads: [[a, [x0 + 3, y]], [b, [x0 + 3, y + 4]]], side: 1 });
      continue;
    }
    const y = claim(x0, x1, 1);
    const a = spot(p.gpins[0], id, y),
      b = spot(p.gpins[1], id, y);
    // the body stands in the first gap from its first leg
    const c = a[0] + Math.sign(b[0] - a[0]) * 4;
    made.push({ ...base, a, b, pos: (c - a[0]) / (b[0] - a[0]), side: 1 });
  }
  for (const l of links)
    if (isHole(l.a) && isHole(l.b)) {
      const xa = X.get(of(l.a))!,
        xb = X.get(of(l.b))!;
      if (xa === xb) {
        const y = claim(xa, xa + 3, 2);
        spot(l.a, l.id, y);
        spot(l.b, l.id, y + 2);
        continue;
      }
      const y = claim(Math.min(xa, xb), Math.max(xa, xb), 1);
      spot(l.a, l.id, y);
      spot(l.b, l.id, y);
    }
  // cords and leads that leave the board: grounds from the foot of the strip, the rest from its head
  for (const l of links) {
    if (isHole(l.a) === isHole(l.b)) continue;
    const [hole, far] = isHole(l.a) ? [l.a, l.b] : [l.b, l.a];
    const ys = at.get(of(hole)) ?? [0];
    const down = GROUNDS.has(far) || far.endsWith(".com") || far.endsWith("g");
    spot(hole, l.id, down ? Math.max(...ys) + 3 : Math.min(...ys) - 3);
  }
  const allY = [...at.values()].flat();
  const top = Math.min(0, ...allY),
    bot = Math.max(4, ...allY);
  const g = new Grid(-M, top - M, Math.max(8, (order.length - 1) * 8) + M, bot + M);
  for (const [t, ys] of at) {
    const x = X.get(t)!;
    const jack = `m:${[...stripOf].find(([, k]) => k === t)![0]}`;
    const s0 = Math.min(...ys),
      s1 = Math.max(...ys);
    if (s1 > s0) {
      const pts: Pt[] = [...new Set(ys)].sort((a, b) => a - b).map((y) => [x, y]);
      out.lines.push({ id: null, kind: "print", jack, pts: [pts[0], pts[pts.length - 1]], faint: false });
      g.line(pts, net(jack));
    }
  }
  const seen = new Set<string>();
  for (const [k, p] of pos) {
    const [jack, owner] = k.split("|");
    g.node[g.ix(p)] = net(jack) + 1;
    const outside = links.some((l) => l.id === owner && isHole(l.a) !== isHole(l.b));
    const key = p.join();
    if (seen.has(key)) continue;
    seen.add(key);
    out.sockets.push({ jack, at: p, label: jack.slice(5), lp: outside ? "e" : "n", used: true, faint: false });
    if (!outside) out.sockets[out.sockets.length - 1].label = undefined;
  }
  for (const [t, u] of order) {
    const ys = at.get(t);
    if (ys) out.blocks.push({ label: u.name, at: [X.get(t)! - 1.4, Math.min(...ys) - 0.4] });
  }
  for (const p of made) {
    const keep: Box[] = p.at ? [[p.at[0] - 1, p.at[1] - 1, p.at[0] + 1, p.at[1] + 1]] : bodyBoxes(p.a!, p.b!, p.pos);
    parts.push({ p, keep });
    keep.forEach((b) => g.fill(b));
    const nets = p.def!.pins && (p.def as CustomPart).gpins.map(net);
    if (p.leads) p.leads.forEach((l, i) => g.line(l, nets![i]));
    if (p.a && p.b) {
      leadLine(g, p.a, keep[0], nets![0]);
      leadLine(g, p.b, keep[0], nets![1]);
    }
    nameRoom(g, p);
  }
  return g;
}

/** the drawing with the letters inside its meters and generator */
export function drawingOf(s: Snapshot, all: boolean) {
  const g = drawSchematic(s, all);
  const letters: Record<string, string> = { "src.fg": ["", "TRI", "SQ"][Math.round(s.knobs["fg.func"] ?? 0)] ?? "" };
  for (const p of g.parts) if (p.sym === "M" && p.id) letters[p.id] = meterLetter(p.id, s);
  return { g, letters };
}
