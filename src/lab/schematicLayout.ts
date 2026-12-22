/**
 * The fixed schematic layout of every board. Each KL board is printed with its own hand-drawn
 * circuit; the schematic keeps that arrangement (so a student finds R4 where the board has it),
 * squared onto a drawing grid, with the blocks pulled apart to leave room for the student's cords
 * and with the hand corrections listed in FIX. Positions never depend on what is wired.
 */
import type { MarkDef, ModuleDef, PartDef } from "./types";

export type Pt = [number, number];

/**
 * Board millimetres per grid unit: neighbouring sockets (14 mm) are four units apart downwards and
 * six across, because the names and values stand beside the parts.
 */
const MM = 3.53,
  MM_X = 2.36;
/** extra room between the blocks (units) */
const GAP = 7;

export interface FixedPart {
  def: PartDef;
  block: string;
  /** two-terminal parts: the axis runs a -> b, the body sits at `pos` along it */
  a?: Pt;
  b?: Pt;
  pos: number;
  /** transistors: symbol centre, the way its base points, mirrored or not, and the three pin wires (C/D, B/G, E/S) */
  at?: Pt;
  face?: "w" | "e" | "n" | "s";
  flip?: boolean;
  leads?: Pt[][];
  /** wiper socket of a potentiometer placeholder */
  w?: Pt;
  /** where the name goes: which side of the body */
  side: 1 | -1;
}
export interface FixedLine {
  /** same names as the printed lines in the analysis ("trace:3:0") */
  id: string;
  a: string;
  b: string;
  pts: Pt[];
}
export interface FixedSocket {
  jack: string;
  at: Pt;
  hidden: boolean;
  label?: string;
  lp: "n" | "s" | "e" | "w";
}
/** a socket joined inside the board to the supply row or to earth */
export interface Rail {
  jack: string;
  at: Pt;
  dir: "n" | "s" | "e" | "w";
  text: string;
  gnd: boolean;
}
export interface FixedLayout {
  blocks: { id: string; label: string; x0: number; y0: number; x1: number; y1: number }[];
  sockets: Map<string, FixedSocket>;
  parts: FixedPart[];
  lines: FixedLine[];
  /** other joints inside the board: [id, socket, socket] */
  links: [string, string, string][];
  rails: Rail[];
}

/** sockets of the supply row and the rail each one feeds */
const RAIL_NAMES: Record<string, string> = { "p.v12": "+12V", "p.m12": "−12V", "p.v5": "+5V", "p.m5": "−5V", "p.vp": "V+", "p.vm": "V−" };

/** place of each block in the drawing: [columns, rows] of GAP it is shifted by */
const SHIFT: Record<string, Record<string, Pt>> = {
  kl23001: { a: [0, 0], b: [1, 0], c: [0, 1], d: [1, 1], e: [2, 1] },
  kl23002: { a: [0, 0], b: [1, 0], c: [0, 1], d: [1, 1] },
  kl23003: { a: [0, 0], b: [1, 0], c: [1, 1] },
  kl23004: { a: [0, 0], b: [1, 0], c: [0, 1], d: [1, 1] },
};

interface Fix {
  /** socket or internal node -> moved by [dx, dy] units */
  move?: Record<string, Pt>;
  /** transistor symbol centre, relative to where the board has it */
  at?: Record<string, Pt>;
  /** which side of the body the name goes on */
  side?: Record<string, 1 | -1>;
  pos?: Record<string, number>;
  /** the corners of a printed line ("socket>socket") moved by [dx, dy] units */
  line?: Record<string, Pt>;
}
export const FIX: Record<string, Fix> = {
  kl23001: {},
  // lines clear of the names of Q1 and Q3
  kl23002: { move: { "a.q1bR": [2, 0] }, side: { CR5: -1, CR5b: 1, CR5c: -1, CR5d: 1 } },
  // the relay coil stands clear of the diode across it
  kl23003: { move: { "c.kct": [6, 0], "c.kcb": [6, 0] }, side: { CRk: -1 } },
  // the line between the gates of Q3 and Q4 crosses the source lead of Q3 clear of its symbol
  kl23004: { move: { "a.kct": [7, 0], "a.kcb": [7, 0], "b.g4": [2, 0] }, side: { CRk: -1 }, line: { "b.g3>b.g4": [0, 1] } },
};

export const blockOf = (id: string) => id.split(".")[0];

/** where the pins of a transistor symbol are, relative to its centre */
export function transistorPins(face: "w" | "e" | "n" | "s", flip: boolean): { c: Pt; b: Pt; e: Pt } {
  const k = flip ? -1 : 1;
  // drawn with the base to the left, collector up
  const turn = ([x, y]: Pt): Pt => (face === "w" ? [x, y] : face === "e" ? [-x, -y] : face === "n" ? [-y, x] : [y, -x]);
  return { c: turn([1, -2 * k]), b: turn([-2, 0]), e: turn([1, 2 * k]) };
}

/** square a line: every slanted stretch becomes two straight ones */
export function square(pts: Pt[], vertFirst = false): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = out[out.length - 1],
      q = pts[i];
    if (p[0] !== q[0] && p[1] !== q[1]) out.push(vertFirst ? [p[0], q[1]] : [q[0], p[1]]);
    if (p[0] !== q[0] || p[1] !== q[1]) out.push(q);
  }
  return out;
}

/**
 * A printed line on the grid. A corner in line with its socket on the board (to one unit of rounding)
 * stays in line with it here, also when FIX moves the socket.
 */
function bend(pts: Pt[], first: Pt, last: Pt): Pt[] {
  const n = pts.length - 1;
  if (n > 1)
    for (const [i, j, raw] of [
      [1, 0, first],
      [n - 1, n, last],
    ] as const)
      for (const k of [0, 1] as const) if (Math.abs(pts[i][k] - raw[k]) <= 1) pts[i][k] = pts[j][k];
  return square(pts);
}

const cache = new Map<string, FixedLayout>();
export function fixedLayout(m: ModuleDef): FixedLayout {
  let l = cache.get(m.id);
  if (!l) cache.set(m.id, (l = build(m)));
  return l;
}

function build(m: ModuleDef): FixedLayout {
  const fix = FIX[m.id] ?? {},
    shift = SHIFT[m.id] ?? {};
  const grid = (x: number, y: number, block: string, id?: string): Pt => {
    const s = shift[block] ?? [0, 0],
      d = (id && fix.move?.[id]) || [0, 0];
    return [Math.round(x / MM_X) + s[0] * GAP + d[0], Math.round(y / MM) + s[1] * GAP + d[1]];
  };
  const sockets = new Map<string, FixedSocket>();
  for (const j of m.jacks) {
    const b = blockOf(j.id);
    const near = (m.texts ?? []).find((t) => /^(IN|OUT\d?|NO|NC|COM|TP\d)$/.test(t.text) && Math.hypot(t.x - j.x, t.y - j.y) < 12 && !m.jacks.some((o) => o !== j && !o.hidden && Math.hypot(t.x - o.x, t.y - o.y) < Math.hypot(t.x - j.x, t.y - j.y)));
    const label = j.label ?? near?.text;
    const lp = j.label ? (j.lp ?? "n") : near && Math.abs(near.y - j.y) > Math.abs(near.x - j.x) ? (near.y > j.y ? "s" : "n") : near && near.x < j.x ? "w" : "e";
    sockets.set(`m:${j.id}`, { jack: `m:${j.id}`, at: grid(j.x, j.y, b, j.id), hidden: !!j.hidden, label: j.hidden ? undefined : label, lp });
  }
  const at = (id: string) => sockets.get(`m:${id}`)!.at;
  const lines: FixedLine[] = [];
  m.traces.forEach((tr, t) => {
    let prev: string | null = null,
      mid: Pt[] = [],
      k = 0;
    for (const p of tr) {
      if (typeof p !== "string") {
        mid.push(p);
        continue;
      }
      if (prev && prev !== p) {
        const b = blockOf(prev);
        const by = fix.line?.[`${prev}>${p}`] ?? [0, 0];
        lines.push({ id: `trace:${t}:${k++}`, a: `m:${prev}`, b: `m:${p}`, pts: bend([at(prev), ...mid.map((q): Pt => ((g) => [g[0] + by[0], g[1] + by[1]])(grid(q[0], q[1], b))), at(p)], grid(...jackAt(m, prev), b), grid(...jackAt(m, p), b)) });
      }
      prev = p;
      mid = [];
    }
  });
  const parts: FixedPart[] = [];
  for (const p of m.parts) {
    if (p.deco) continue;
    const block = blockOf(p.pins.find(Boolean) ?? "");
    const base = { def: p, block, pos: fix.pos?.[p.id] ?? p.pos ?? 0.5 };
    if (p.kind === "NPN" || p.kind === "PNP" || p.kind === "NJF" || p.kind === "NMOS") {
      const d = fix.at?.[p.id] ?? [0, 0];
      const g = grid(p.at![0], p.at![1], block);
      const face = p.face ?? "w";
      const pins = transistorPins(face, !!p.flip);
      // stand in line with the sockets its leads run to, so that the leads are straight
      const line = (k: 0 | 1, near: number, ends: [Pt, string][]) => {
        for (const [q, id] of ends) if (Math.abs(at(id)[k] - q[k] - near) <= 3) return at(id)[k] - q[k];
        return near;
      };
      const main: [Pt, string][] = [
          [pins.c, p.pins[0]],
          [pins.e, p.pins[2]],
        ],
        base1: [Pt, string][] = [[pins.b, p.pins[1]]];
      const wide = face === "w" || face === "e";
      const c: Pt = [line(0, g[0], wide ? main : base1) + d[0], line(1, g[1], wide ? base1 : main) + d[1]];
      const abs = (q: Pt): Pt => [c[0] + q[0], c[1] + q[1]];
      const vertical = face === "w" || face === "e";
      parts.push({
        ...base,
        at: c,
        face,
        flip: !!p.flip,
        leads: [square([abs(pins.c), at(p.pins[0])], vertical), square([abs(pins.b), at(p.pins[1])], !vertical), square([abs(pins.e), at(p.pins[2])], vertical)],
        side: fix.side?.[p.id] ?? 1,
      });
      continue;
    }
    const a = at(p.pins[0]),
      b = at(p.pins[p.kind === "EXT" && p.pins.length === 3 ? 2 : 1]);
    // the name goes on the side where the board prints it
    let side: 1 | -1 = 1;
    if (p.lp) {
      const ja = m.jacks.find((j) => j.id === p.pins[0])!,
        jb = m.jacks.find((j) => j.id === p.pins[p.pins.length - 1])!;
      const vert = Math.abs(jb.y - ja.y) > Math.abs(jb.x - ja.x);
      side = vert ? (p.lp[0] < (ja.x + jb.x) / 2 ? -1 : 1) : p.lp[1] < (ja.y + jb.y) / 2 ? 1 : -1;
    }
    // the name of a pot goes on the side its wiper does not
    if (p.kind === "EXT" && p.pins.length === 3) {
      const w = at(p.pins[1]);
      side = a[0] === b[0] ? (w[0] > a[0] ? -1 : 1) : w[1] > a[1] ? 1 : -1;
    }
    parts.push({ ...base, a, b, w: p.kind === "EXT" && p.pins.length === 3 ? at(p.pins[1]) : undefined, side: fix.side?.[p.id] ?? side });
  }
  // supply arrows and earth symbols printed at the sockets that are joined inside the board
  const rails: Rail[] = [];
  const arrowAt = (id: string) => {
    const [x, y] = jackAt(m, id);
    return (m.marks ?? []).find((k): k is Extract<MarkDef, { kind: "arrow" }> => k.kind === "arrow" && Math.hypot(k.x - x, k.y - y) < 4);
  };
  const links: [string, string, string][] = [];
  (m.links ?? []).forEach(([x, y], i) => {
    const text = RAIL_NAMES[x];
    if (!text) return links.push([`link:${i}`, `m:${x}`, `m:${y}`]);
    rails.push({ jack: `m:${y}`, at: at(y), dir: arrowAt(y)?.dir ?? "n", text, gnd: false });
    if (!rails.some((r) => r.jack === `m:${x}`)) rails.push({ jack: `m:${x}`, at: at(x), dir: "s", text, gnd: false });
  });
  for (const e of m.earth ?? []) rails.push({ jack: `m:${e}`, at: at(e), dir: "s", text: "", gnd: true });

  // places printed for parts these boards do not carry leave stubs that lead nowhere
  for (let again = true; again; ) {
    again = false;
    for (const s of sockets.values()) {
      const id = s.jack.slice(2);
      const on = lines.filter((l) => l.a === s.jack || l.b === s.jack);
      if (!s.hidden || on.length !== 1 || parts.some((p) => p.def.pins.includes(id)) || links.some((l) => l.includes(s.jack))) continue;
      lines.splice(lines.indexOf(on[0]), 1);
      again = true;
    }
  }
  for (const s of [...sockets.values()]) if (s.hidden && !lines.some((l) => l.a === s.jack || l.b === s.jack) && !parts.some((p) => p.def.pins.includes(s.jack.slice(2))) && !links.some((l) => l.includes(s.jack))) sockets.delete(s.jack);

  // which ways out of a socket are taken by lines and parts: its name and symbols go another way
  type Dir = "n" | "s" | "e" | "w";
  const taken = new Map<string, Set<Dir>>();
  const leave = (p: Pt, q: Pt) => {
    const k = p.join();
    const d: Dir = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? (q[0] > p[0] ? "e" : "w") : q[1] > p[1] ? "s" : "n";
    (taken.get(k) ?? (taken.set(k, new Set()), taken.get(k)!)).add(d);
  };
  for (const l of lines) for (let i = 1; i < l.pts.length; i++) leave(l.pts[i - 1], l.pts[i]), leave(l.pts[i], l.pts[i - 1]);
  for (const p of parts) {
    if (p.a && p.b) leave(p.a, p.b), leave(p.b, p.a);
    if (p.w) leave(p.w, [(p.a![0] + p.b![0]) / 2, (p.a![1] + p.b![1]) / 2]);
    for (const l of p.leads ?? []) if (l.length > 1) leave(l[l.length - 1], l[l.length - 2]);
  }
  const free = (p: Pt, want: Dir, order: Dir[]) => {
    const t = taken.get(p.join()) ?? new Set<Dir>();
    const d = [want, ...order].find((x) => !t.has(x)) ?? want;
    t.add(d);
    taken.set(p.join(), t);
    return d;
  };
  for (const r of rails) r.dir = free(r.at, r.dir, ["s", "e", "w", "n"]);
  for (const s of sockets.values()) if (s.label) s.lp = free(s.at, s.lp, ["n", "s", "e", "w"]);

  const blocks = [...new Set(m.jacks.map((j) => blockOf(j.id)))].map((id) => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    const see = ([x, y]: Pt) => ((x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y)));
    for (const s of sockets.values()) if (blockOf(s.jack.slice(2)) === id) see(s.at);
    for (const l of lines) if (blockOf(l.a.slice(2)) === id) l.pts.forEach(see);
    return { id, label: m.blocks.find((b) => b.id === id)?.label ?? "", x0, y0, x1, y1 };
  });
  return { blocks, sockets, parts, lines, links, rails };
}

function jackAt(m: ModuleDef, id: string): Pt {
  const j = m.jacks.find((q) => q.id === id)!;
  return [j.x, j.y];
}
