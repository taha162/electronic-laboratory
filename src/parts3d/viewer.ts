/**
 * Shows one part at a time and lets it be turned and opened. A picture is drawn only while something
 * moves: at rest it costs nothing.
 */
import { CatmullRomCurve3, Color, DirectionalLight, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry, Vector3, WebGLRenderer } from "three";
import { drop, type Model } from "./models";
import { vec } from "./shapes";

/** soft boxes around the part: what its surfaces mirror */
export function studio(r: WebGLRenderer) {
  const s = new Scene();
  s.background = new Color(0.62, 0.62, 0.64);
  const card = (w: number, h: number, p: [number, number, number], k: number, c = 0xffffff) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), side: DoubleSide }));
    m.position.set(...p);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  card(9, 5, [0, 9, 2], 5);
  card(3, 9, [-9, 2, 4], 5.5);
  card(2, 8, [9, 3, 3], 3.2);
  card(10, 3, [0, 2, 11], 1);
  card(12, 6, [0, -8, 0], 0.55, 0xfff0e0);
  const g = new PMREMGenerator(r),
    t = g.fromScene(s, 0.02, 0.1, 100, { size: 128 }).texture;
  g.dispose();
  drop(s);
  return t;
}

/** "back": it passes the other way round, as through a Zener diode at its voltage */
export type Way = "forward" | "reverse" | "back" | null;
const DOTS = 11,
  FOV = 24,
  /** the current is shown for this long after a change, then the picture rests */
  RUN = 5200,
  /** a device that needs longer than this for a picture is spared, ms */
  LATE = 45;
const ease = (k: number) => 1 - (1 - k) ** 3;

export class Viewer {
  private r: WebGLRenderer;
  private scene = new Scene();
  private eye = new PerspectiveCamera(FOV, 1, 0.1, 100);
  private hold = new Group();
  private model: Model | null = null;
  private dots: InstancedMesh | null = null;
  private way: Way = null;
  private curve: CatmullRomCurve3 | null = null;
  /** where it is turned to, and how fast it is still turning */
  private yaw = 0;
  private pitch = 0;
  private spin = [0, 0];
  private aim: [number, number] | null = null;
  private k = 0;
  private wide = false;
  private lit = 0;
  private along = 0;
  private until = 0;
  private born = 0;
  private last = 0;
  private asked = 0;
  private gone = false;
  /** the surfaces of this part have been prepared by the graphics card */
  private set = false;
  /** pictures that came late, one after the other, and how much has been left out because of it: fine edges, then the running points */
  private late = 0;
  private spared = 0;
  held = false;

  constructor(
    canvas: HTMLCanvasElement,
    private still: boolean,
    /** after every picture: where a label's place is now, in parts of the picture */
    private drawn: (open: number, at: (i: number) => [number, number]) => void,
  ) {
    this.r = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    // asking for errors makes the page wait for every surface
    this.r.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    this.r.toneMapping = NeutralToneMapping;
    this.r.toneMappingExposure = 1.04;
    this.scene.environment = studio(this.r);
    this.scene.environmentIntensity = 0.62;
    const sun = new DirectionalLight(0xfffaf2, 2.1),
      fill = new DirectionalLight(0xdfe8ff, 0.5);
    sun.position.set(3, 7, 6);
    fill.position.set(-5, 1, 4);
    this.scene.add(sun, fill, this.hold);
  }

  show(m: Model) {
    this.clear();
    this.model = m;
    this.hold.add(m.root);
    m.root.rotation.set(...m.pose);
    this.k = this.still && this.wide ? 1 : 0;
    this.lit = 0;
    m.open(this.k);
    m.light?.(0);
    if (m.path) {
      this.curve = new CatmullRomCurve3(m.path.pts.map(vec), false, "centripetal");
      this.dots = new InstancedMesh(new SphereGeometry(0.11, 14, 10), new MeshBasicMaterial({ color: 0xffa32b, toneMapped: false }), DOTS);
      this.dots.frustumCulled = false;
      this.dots.renderOrder = 3;
      m.root.add(this.dots);
    }
    this.yaw = this.pitch = 0;
    this.spin = [0, 0];
    this.aim = null;
    this.place();
    const start = () => {
      if (this.gone || this.model !== m) return;
      this.set = true;
      this.born = this.still ? -1e4 : performance.now();
      this.run(this.way);
    };
    // where the graphics card can prepare the surfaces beside the page, the page goes on working meanwhile
    this.set = false;
    if (this.r.extensions.has("KHR_parallel_shader_compile")) this.r.compileAsync(this.scene, this.eye).then(start);
    else start();
  }

  /** the part may be opened and shut at any time */
  open(on: boolean) {
    this.wide = on;
    if (this.still) this.k = on ? 1 : 0;
    this.go();
  }
  run(way: Way) {
    this.way = way;
    this.along = 0;
    this.until = performance.now() + RUN;
    this.go();
  }
  /** by hand: a part of a turn for every pixel */
  turn(dx: number, dy: number) {
    this.aim = null;
    this.yaw += dx;
    this.pitch = Math.min(1.1, Math.max(-1.1, this.pitch + dy));
    this.spin = [dx, dy];
    this.go();
  }
  /** by the keyboard: to a new place */
  step(dx: number, dy: number) {
    const [y, p] = this.aim ?? [this.yaw, this.pitch];
    this.aim = [y + dx, Math.min(1.1, Math.max(-1.1, p + dy))];
    this.go();
  }
  grab(on: boolean) {
    this.held = on;
    if (on) this.spin = [0, 0];
    this.go();
  }

  size(w: number, h: number) {
    if (!w || !h) return;
    this.r.setPixelRatio(this.spared ? 1 : Math.min(2, devicePixelRatio || 1));
    this.r.setSize(w, h, false);
    this.eye.aspect = w / h;
    this.place();
    this.go();
  }
  /** the eye goes back a little for a part that is open */
  private place(k = this.k) {
    if (!this.model) return;
    const { size, wide = size } = this.model,
      h = size[0] + (wide[0] - size[0]) * k,
      w = size[1] + (wide[1] - size[1]) * k,
      t = Math.tan((FOV * Math.PI) / 360);
    this.eye.position.set(0, 0, Math.max(h / t, w / (t * this.eye.aspect)) + 1);
    this.eye.updateProjectionMatrix();
  }

  private go() {
    if (!this.asked && !this.gone && this.set) {
      this.last = 0;
      this.asked = requestAnimationFrame(this.frame);
    }
  }
  private frame = (now: number) => {
    this.asked = 0;
    const m = this.model;
    if (!m || this.gone || !this.set) return;
    this.late = this.last && now - this.last > LATE ? this.late + 1 : 0;
    if (this.late > 5 && this.spared < 2) {
      this.late = 0;
      this.spared++;
      if (this.spared === 1) this.r.setPixelRatio(1);
    }
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    let more = false;
    // it comes in turning, and goes on a little when it is let go
    const b = Math.min(1, Math.max(0, (now - this.born) / 1000));
    if (b < 1) more = true;
    if (this.aim) {
      const q = this.still ? 1 : 1 - Math.exp(-dt * 12);
      this.yaw += (this.aim[0] - this.yaw) * q;
      this.pitch += (this.aim[1] - this.pitch) * q;
      if (Math.abs(this.aim[0] - this.yaw) + Math.abs(this.aim[1] - this.pitch) < 0.002) this.aim = null;
      else more = true;
    } else if (!this.held && !this.still && Math.abs(this.spin[0]) + Math.abs(this.spin[1]) > 0.0008) {
      this.yaw += this.spin[0] * dt * 60;
      this.pitch = Math.min(1.1, Math.max(-1.1, this.pitch + this.spin[1] * dt * 60));
      const d = Math.exp(-dt * 5);
      this.spin = [this.spin[0] * d, this.spin[1] * d];
      more = true;
    }
    this.hold.rotation.set(this.pitch, this.yaw - 1.5 * (1 - ease(b)), 0);
    this.hold.scale.setScalar(0.72 + 0.28 * ease(Math.min(1, b * 1.6)));
    const to = this.wide ? 1 : 0;
    if (this.k !== to) {
      this.k += Math.sign(to - this.k) * Math.min(Math.abs(to - this.k), dt / 0.7);
      more = true;
    }
    const k = this.k * this.k * (3 - 2 * this.k);
    m.open(k);
    this.place(k);
    const light = this.way === "forward" || this.way === "back" ? 1 : 0;
    if (Math.abs(this.lit - light) > 0.004) {
      this.lit += (light - this.lit) * (this.still ? 1 : 1 - Math.exp(-dt * 7));
      more = true;
    } else this.lit = light;
    m.light?.(this.lit);
    if (this.flow(now, dt)) more = true;
    this.r.render(this.scene, this.eye);
    this.drawn(k, this.at);
    if (more) this.asked = requestAnimationFrame(this.frame);
  };

  /** the current as a row of points: they pass, or they stand before the junction */
  private flow(now: number, dt: number) {
    const { dots, curve, way, model } = this;
    if (!dots || !curve || !model?.path) return false;
    dots.visible = !!way;
    if (!way) return false;
    const { stop } = model.path,
      run = !this.still && this.spared < 2 && now < this.until,
      M = new Matrix4();
    if (run) this.along += dt * (way === "reverse" ? 0.5 : 0.16);
    else if (this.still || this.spared === 2) this.along = 1;
    for (let i = 0; i < DOTS; i++) {
      const go = (i / DOTS + this.along) % 1;
      const t = way === "forward" ? go : way === "back" ? 1 - go : Math.max(stop + 0.03 + i * 0.034, Math.min(1, 0.99 + i * 0.034 - this.along));
      const p = curve.getPoint(Math.min(1, t)),
        s = way === "reverse" && t >= 1 ? 0.001 : 1;
      dots.setMatrixAt(i, M.makeScale(s, s, s).setPosition(p));
    }
    dots.instanceMatrix.needsUpdate = true;
    return run;
  }
  private at = (i: number): [number, number] => {
    const n = this.model!.labels[i],
      v = n.on.localToWorld(new Vector3(...(n.at ?? [0, 0, 0]))).project(this.eye);
    return [(v.x + 1) / 2, (1 - v.y) / 2];
  };

  private clear() {
    if (this.model) {
      drop(this.model.root);
      this.hold.clear();
    }
    this.model = this.dots = this.curve = null;
  }
  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.asked);
    this.clear();
    this.scene.environment?.dispose();
    this.r.dispose();
    this.r.forceContextLoss();
  }
}
