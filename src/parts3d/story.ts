/**
 * The first page's stage: the tile that hangs in the picture comes forward, turns into the jar it stands for,
 * opens, works, is doubted, and becomes the tile again. Each beat is a state to reach and how it gets there.
 */
import { DirectionalLight, NeutralToneMapping, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Object3D } from "three";
import { jar, type Jar, type Pose } from "./jar";
import { drop } from "./models";
import { studio } from "./viewer";

/** as it hangs in the picture, lit */
const MARK: Pose = { home: 0, tile: 1, flat: 1, clay: 0, open: 0, tube: 0, plug: 0, rod: 1, iron: 0, wine: 0, cords: 0, flow: 0, spark: 1, aside: 0, lit: 1, roll: 0, dust: 0, near: 0, yaw: -0.12, tip: 0.1, tilt: 0.235 };
const T = Math.PI * 2;
const out = (k: number) => 1 - (1 - k) ** 3,
  both = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2),
  /** it goes a little too far and comes back */
  back = (k: number) => 1 + 2.1 * (k - 1) ** 3 + 1.1 * (k - 1) ** 2,
  fall = (k: number) => k * k * (2.2 - 1.2 * k);
type Ease = (k: number) => number;
/** [what, from second, for seconds, how] */
type Move = [keyof Pose, number, number, Ease?];
interface Beat {
  to: Partial<Pose>;
  moves: Move[];
  /** whole turns on the way */
  spin?: number;
}
export const BEATS: Beat[] = [
  {
    // from the mark back to the thing
    to: { home: 1, tile: 0, flat: 0, clay: 1, rod: 0, iron: 1, spark: 0, lit: 0, dust: 1, yaw: 0.35, tip: 0.13, tilt: 0 },
    spin: 1,
    moves: [["home", 0, 1.25, both], ["tilt", 0, 1.25, both], ["tip", 0, 1.2], ["lit", 0.5, 0.7], ["tile", 0.85, 0.8, both], ["flat", 0.95, 0.9, back], ["yaw", 0.95, 2.9, both], ["spark", 1.1, 0.5, both], ["rod", 1.15, 0.8, fall], ["clay", 1.45, 1.5, both], ["dust", 1.6, 3.2, out], ["iron", 2.4, 0.1]],
  },
  {
    to: { open: 1, tube: 1, plug: 1, rod: 1, yaw: -0.3, near: 1, tip: 0.2 },
    moves: [["open", 0.1, 1.5, both], ["yaw", 0, 1.7, both], ["near", 0.2, 1.7, both], ["tip", 0.2, 1.7, both], ["tube", 1.15, 0.85, back], ["plug", 2.05, 0.7, back], ["rod", 2.7, 0.75, back]],
  },
  {
    to: { wine: 1, cords: 1, flow: 1, spark: 1, aside: 1, lit: 1, near: 0.35, yaw: -0.12, tip: 0.16 },
    moves: [["wine", 0.1, 1.5, both], ["near", 0, 1.4, both], ["yaw", 0, 1.6, both], ["tip", 0, 1.6, both], ["cords", 1.2, 1.1, both], ["aside", 0, 0.01], ["spark", 1.75, 0.6, back], ["flow", 2.2, 0.5], ["lit", 2.3, 0.8]],
  },
  {
    to: { wine: 0, cords: 0, flow: 0, spark: 0, lit: 0, rod: 0, plug: 0, roll: 1, near: 0.7, yaw: 0.28, tip: 0.18 },
    moves: [["lit", 0, 0.6], ["flow", 0, 0.4], ["spark", 0.4, 0.45, both], ["cords", 0.45, 0.8, both], ["wine", 0.4, 0.9, both], ["rod", 1.0, 0.65, fall], ["plug", 1.2, 0.6, fall], ["near", 0.4, 2, both], ["yaw", 0.6, 3.6, both], ["tip", 0.6, 2], ["roll", 1.75, 1.05, back]],
  },
  {
    to: { roll: 0, tube: 0, open: 0, clay: 0, iron: 0, aside: 0, spark: 1, rod: 1, lit: 1, near: 0, yaw: 0, tip: 0.12 },
    spin: 1,
    moves: [["roll", 0, 0.6, fall], ["tube", 0.25, 0.65, fall], ["open", 0.6, 1.2, both], ["near", 0.3, 1.6, both], ["tip", 0.3, 1.6, both], ["aside", 0, 0.01], ["yaw", 1.5, 2.2, both], ["clay", 1.7, 1.2, both], ["iron", 1.7, 0.1], ["spark", 3.0, 0.6, back], ["rod", 3.4, 0.7, back], ["lit", 4.0, 0.8]],
  },
];
/** back to where it hangs in the picture */
const LEAVE: Beat = {
  to: MARK,
  moves: [["flat", 0, 0.7, both], ["tile", 0.05, 0.6, out], ["home", 0.3, 0.95, both], ["tilt", 0.35, 0.9, both], ["yaw", 0, 0.8, both], ["tip", 0.3, 0.9, both], ["aside", 0, 0.01], ["iron", 0, 0.3]],
};
/** where each beat ends, whatever way led to it */
const ENDS = BEATS.reduce<Pose[]>((l, b) => [...l, { ...(l[l.length - 1] ?? MARK), ...b.to }], []);

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** a word beside the jar: what it points at, and where its near end stands, in the jar's own measure from its middle */
export interface Tag {
  on: keyof Jar["marks"];
  to: [number, number];
  beat: number;
}
export const TAGS: Tag[] = [
  { beat: 1, on: "rod", to: [0.55, 2.75] },
  { beat: 1, on: "plug", to: [-1.0, 2.35] },
  { beat: 1, on: "tube", to: [-1.95, -0.95] },
  { beat: 2, on: "iron", to: [-1.2, 2.45] },
  { beat: 2, on: "fizz", to: [-1.95, -0.95] },
  { beat: 3, on: "roll", to: [-1.2, 2.3] },
];
const FOV = 24,
  FAR = 20,
  /** the jar and its rod are this high */
  HIGH = 6.1,
  LATE = 45;

export class Stage {
  private r: WebGLRenderer;
  private scene = new Scene();
  private eye = new PerspectiveCamera(FOV, 1, 1, 60);
  private jar = jar();
  private now: Pose = { ...MARK };
  private from: Pose = { ...MARK };
  private goal: Pose = { ...MARK };
  private moves = new Map<keyof Pose, Move>();
  private beat = -1;
  private at = 0;
  /** when this beat has said all it has to say */
  private full = 0;
  private time = 0;
  private last = 0;
  private asked = 0;
  private gone = false;
  private paused = false;
  private late = 0;
  private w = 1;
  private h = 1;
  /** by hand */
  private spin = 0;
  private lean = 0;
  private held = false;
  private ended: (() => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private still: boolean,
    /** where the tile hangs, and where the jar is to stand */
    private place: () => { tile: Rect; aim: Rect },
    /** after every picture: how far the words of this beat are in, and where each points */
    private drawn: (k: number, beat: number, at: (t: Tag) => { mark: [number, number]; tag: [number, number] }) => void,
  ) {
    this.r = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.r.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    this.r.toneMapping = NeutralToneMapping;
    this.r.toneMappingExposure = 1.02;
    this.scene.environment = studio(this.r);
    this.scene.environmentIntensity = 0.6;
    const sun = new DirectionalLight(0xfff1dc, 2.3),
      rim = new DirectionalLight(0xffc48a, 0.9);
    sun.position.set(3.4, 7, 7);
    rim.position.set(-6, 2, -3);
    this.scene.add(sun, rim, this.jar.root);
    this.eye.position.z = FAR;
  }
  /** the surfaces are prepared beside the page, where the graphics card can do that */
  async prepare() {
    this.size();
    // all of them, also what is not to be seen yet
    this.jar.root.traverse((o) => (o.visible = true));
    if (this.r.extensions.has("KHR_parallel_shader_compile")) await this.r.compileAsync(this.scene, this.eye);
    if (!this.gone) this.draw();
  }

  /** to a beat, from wherever it is */
  go(i: number) {
    this.beat = i;
    this.start(BEATS[i], ENDS[i]);
  }
  /** back into the picture */
  leave() {
    this.beat = -1;
    this.paused = false;
    this.start(LEAVE, MARK);
    return new Promise<void>((done) => (this.ended = done));
  }
  private start(b: Beat, end: Pose) {
    this.now.yaw += this.spin;
    this.spin = 0;
    // the shortest way round, and the whole turns that are asked for
    this.now.yaw -= Math.round((this.now.yaw - end.yaw) / T) * T;
    this.from = { ...this.now };
    this.goal = { ...end, yaw: end.yaw + (b.spin ?? 0) * T };
    if (this.still) this.now = { ...end };
    this.moves = new Map(b.moves.map((m) => [m[0], m]));
    this.at = 0;
    this.full = Math.max(this.tagsAt() + 0.45, 0.7, ...b.moves.map((m) => m[1] + m[2]));
    this.wake();
  }
  /** the words come in when the thing they name stands still */
  private tagsAt() {
    return this.beat === 1 ? 3.1 : this.beat === 2 ? 2.4 : 2.5;
  }
  /** the scene stands as it is meant to: only now may the next one come */
  get stands() {
    return this.still || this.at >= this.full;
  }
  /** held, it goes on until the scene stands, and is still from then on */
  pause(on: boolean) {
    this.paused = on;
    this.wake();
  }
  grab(on: boolean) {
    this.held = on;
    this.wake();
  }
  turn(dx: number, dy: number) {
    this.spin += dx;
    this.lean = Math.min(0.5, Math.max(-0.5, this.lean + dy));
    this.wake();
  }
  size() {
    const c = this.r.domElement;
    this.w = c.clientWidth || 1;
    this.h = c.clientHeight || 1;
    // sharp, but never more than three million points a picture
    this.r.setPixelRatio(this.late < 0 ? 1 : Math.min(2, devicePixelRatio || 1, Math.sqrt(3e6 / (this.w * this.h))));
    this.r.setSize(this.w, this.h, false);
    this.eye.aspect = this.w / this.h;
    this.eye.updateProjectionMatrix();
    this.wake();
  }

  private wake() {
    if (this.asked || this.gone) return;
    this.last = 0;
    this.asked = requestAnimationFrame(this.frame);
  }
  private frame = (t: number) => {
    this.asked = 0;
    if (this.gone) return;
    const gap = this.last ? t - this.last : 0;
    // six pictures late, one after the other: the edges may be coarser
    if (this.late >= 0 && (this.late = gap > LATE ? this.late + 1 : 0) > 5) {
      this.late = -1;
      this.size();
    }
    this.last = t;
    const dt = this.paused && this.stands ? 0 : Math.min(0.12, gap / 1000);
    this.at += dt;
    this.time += dt;
    let more = false;
    if (!this.still) {
      for (const k of Object.keys(this.goal) as (keyof Pose)[]) {
        const [, a, d, ease = out] = this.moves.get(k) ?? [k, 0, 0.7, both as Ease],
          x = Math.min(1, Math.max(0, (this.at - a) / d));
        if (x < 1) more = true;
        this.now[k] = x >= 1 ? this.goal[k] : this.from[k] + (this.goal[k] - this.from[k]) * ease(x);
      }
      if (!this.held) this.lean *= Math.exp(-dt * 3);
    }
    this.draw();
    if (!more && this.ended) {
      this.ended();
      this.ended = null;
    }
    // over its whole length something is alive in it, unless it is stopped or asked to be still
    if (!(this.paused && this.stands) && !this.still) this.asked = requestAnimationFrame(this.frame);
  };

  private s = 1;
  private draw() {
    const p = this.now,
      { root } = this.jar,
      { tile, aim } = this.place(),
      px = this.h / (2 * FAR * Math.tan((FOV * Math.PI) / 360)),
      small = tile.w * 0.0976,
      large = (aim.h / HIGH) * (1 + 0.17 * p.near),
      k = p.home;
    // it grows evenly to the eye, and comes in on a bow
    this.s = small * (large / small) ** k;
    const x = tile.x + tile.w * 0.4 + (aim.x + aim.w / 2 - tile.x - tile.w * 0.4) * k,
      y = tile.y + tile.h * 0.4 + (aim.y + aim.h * 0.565 - tile.y - tile.h * 0.4) * k - Math.sin(Math.PI * k) * aim.h * 0.06 + p.near * aim.h * 0.05;
    const idle = this.still ? 0 : k * (1 - p.flat);
    root.scale.setScalar(this.s / px);
    root.position.set((x - this.w / 2) / px, (this.h / 2 - y) / px, 0);
    root.rotation.set(p.tip + this.lean, p.yaw + this.spin + Math.sin(this.time * 0.55) * 0.13 * idle, p.tilt, "ZXY");
    this.jar.set(p, this.time);
    this.r.render(this.scene, this.eye);
    this.drawn(this.still ? 1 : Math.min(1, Math.max(0, (this.at - this.tagsAt()) / 0.45)), this.beat, (t) => {
      const [o, v] = this.jar.marks[t.on] as readonly [Object3D, readonly number[]],
        q = new Vector3(v[0], v[1], v[2]);
      o.localToWorld(q).project(this.eye);
      return { mark: [((q.x + 1) / 2) * this.w, ((1 - q.y) / 2) * this.h], tag: [x + t.to[0] * this.s, y - t.to[1] * this.s] };
    });
  }
  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.asked);
    drop(this.jar.root);
    this.scene.environment?.dispose();
    this.r.dispose();
    this.r.forceContextLoss();
  }
}
