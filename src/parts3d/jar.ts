/**
 * The jar of the lab's mark as the thing it comes from: clay that opens along its cracks, with the copper
 * tube, the iron rod, the bitumen and what is poured into it. Its outline is the mark's own (Logo.tsx).
 */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Path,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  RepeatWrapping,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { box, group, mesh, outline, sheet, slab, turned, type V3 } from "./shapes";

/** the mark is drawn in hundredths; this many of them make one unit here, and its middle is the origin */
const U = 16.4;
const at = (x: number, y: number): [number, number] => [(x - 50) / U, (54 - y) / U];
/** half of the opening in the front of the jar, and how thick the clay is */
const GAP = 1.22,
  WALL = 0.15;

/** the same accidents in every visit */
const seeded = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const wrap = (k: number) => Math.min(1, Math.max(0, k));

/** a turned skin: `s` runs along the profile, `phi` round the axis from the front */
class Skin {
  private pts: Vector2[];
  private out: Vector2[];
  constructor(
    path: Path,
    private wall: number,
    n = 120,
  ) {
    this.pts = path.getSpacedPoints(n);
    this.out = this.pts.map((_, i) => {
      const t = this.pts[Math.min(n, i + 1)].clone().sub(this.pts[Math.max(0, i - 1)]);
      return new Vector2(t.y, -t.x).normalize();
    });
  }
  private get(list: Vector2[], s: number) {
    const f = wrap(s) * (list.length - 1),
      i = Math.min(list.length - 2, Math.floor(f));
    return list[i].clone().lerp(list[i + 1], f - i);
  }
  point(phi: number, s: number, inner: boolean) {
    const p = this.get(this.pts, s),
      n = this.get(this.out, s).normalize(),
      d = inner ? this.wall : 0,
      r = Math.max(0, p.x - n.x * d);
    return { p: new Vector3(r * Math.sin(phi), p.y - n.y * d, r * Math.cos(phi)), n: new Vector3(n.x * Math.sin(phi), n.y, n.x * Math.cos(phi)) };
  }
  /** both faces over a net of places, and the broken edge around it */
  build(net: [number, number][][], edge: [number, number][], about = new Vector3()) {
    const pos: number[] = [],
      nor: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    const add = (p: Vector3, n: Vector3, u: number, v: number) => {
      pos.push(p.x - about.x, p.y - about.y, p.z - about.z);
      nor.push(n.x, n.y, n.z);
      uv.push(u, v);
      return pos.length / 3 - 1;
    };
    const V = (i: number, a: number[]) => new Vector3(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
    // whichever way round its corners come, a face looks where its surface looks
    const tri = (a: number, b: number, c: number) => {
      const A = V(a, pos),
        f = V(b, pos).sub(A).cross(V(c, pos).sub(A));
      if (f.dot(V(a, nor).add(V(b, nor)).add(V(c, nor))) < 0) idx.push(a, c, b);
      else idx.push(a, b, c);
    };
    for (const inner of [false, true]) {
      const id = net.map((row) =>
        row.map(([phi, s]) => {
          const { p, n } = this.point(phi, s, inner);
          return add(p, inner ? n.negate() : n, (phi / Math.PI) * 1.5, s * 1.6);
        }),
      );
      for (let i = 1; i < id.length; i++)
        for (let j = 1; j < id[i].length; j++) {
          tri(id[i - 1][j - 1], id[i][j - 1], id[i][j]);
          tri(id[i - 1][j - 1], id[i][j], id[i - 1][j]);
        }
    }
    const mid = edge.reduce((v, [f, s]) => v.add(this.point(f, s, false).p), new Vector3()).divideScalar(edge.length);
    edge.forEach((a, i) => {
      const b = edge[(i + 1) % edge.length],
        q = [this.point(...a, false).p, this.point(...b, false).p, this.point(...b, true).p, this.point(...a, true).p],
        n = q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0]));
      if (n.lengthSq() < 1e-10) return;
      n.normalize();
      if (n.dot(q[0].clone().sub(mid)) < 0) n.negate();
      const k = q.map((p, j) => add(p, n, (a[0] / Math.PI) * 1.5 + (j > 1 ? 0.05 : 0), a[1] * 1.6));
      tri(k[0], k[1], k[2]);
      tri(k[0], k[2], k[3]);
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    return g;
  }
  /** a part between two angles and two places of the profile */
  span(a: number, b: number, from: number, to: number, nf: number, ns: number) {
    const net = Array.from({ length: nf + 1 }, (_, i) => Array.from({ length: ns + 1 }, (_, j): [number, number] => [mix(a, b, i / nf), mix(from, to, j / ns)]));
    const edge: [number, number][] = [...net[0], ...net.slice(1).map((r) => r[ns]), ...net[nf].slice(0, -1).reverse(), ...net.slice(1, -1).reverse().map((r) => r[0])];
    return this.build(net, edge);
  }
}

type P2 = [number, number];
/** what is left of a cell on this side of the line halfway to its neighbour */
const cut = (cell: P2[], me: P2, other: P2) => {
  const mx = (me[0] + other[0]) / 2,
    my = (me[1] + other[1]) / 2,
    side = ([x, y]: P2) => (x - mx) * (other[0] - me[0]) + (y - my) * (other[1] - me[1]);
  const out: P2[] = [];
  cell.forEach((p, i) => {
    const q = cell[(i + 1) % cell.length],
      a = side(p),
      b = side(q);
    if (a <= 0) out.push(p);
    if (a < 0 !== b < 0 && a !== b) out.push([mix(p[0], q[0], a / (a - b)), mix(p[1], q[1], a / (a - b))]);
  });
  return out;
};

/** fired clay: the rings of the wheel, sand that stuck, and stains */
function clay() {
  const N = 512,
    c = document.createElement("canvas"),
    h = document.createElement("canvas"),
    r = seeded(7);
  c.width = c.height = h.width = h.height = N;
  const x = c.getContext("2d")!,
    y = h.getContext("2d")!;
  x.fillStyle = "#cf9a68";
  y.fillStyle = "#808080";
  for (const k of [x, y]) k.fillRect(0, 0, N, N);
  for (let i = 0; i < 70; i++) {
    const [px, py, R] = [r() * N, r() * N, 30 + r() * 90],
      g = x.createRadialGradient(px, py, 0, px, py, R),
      col = ["232,196,150", "172,108,66", "220,148,98", "140,92,60"][i % 4];
    g.addColorStop(0, `rgba(${col},${0.12 + r() * 0.2})`);
    g.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = g;
    // the picture goes on past its edges
    for (const dx of [0, -N, N]) x.setTransform(1, 0, 0, 0.55, dx, py * 0.45), x.fillRect(px - R, py - R, R * 2, R * 2);
    x.setTransform(1, 0, 0, 1, 0, 0);
  }
  for (let i = 0; i < 26; i++) {
    const py = r() * N,
      w = 6 + r() * 16,
      g = y.createLinearGradient(0, py, 0, py + w);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.5, r() > 0.5 ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.24)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    y.fillStyle = g;
    y.fillRect(0, py, N, w);
  }
  for (let i = 0; i < 9000; i++) {
    const px = r() * N,
      py = r() * N,
      w = 0.6 + r() * r() * 3.4,
      up = r() > 0.55;
    x.fillStyle = up ? `rgba(246,220,180,${r() * 0.5})` : `rgba(80,44,24,${r() * 0.5})`;
    y.fillStyle = up ? `rgba(255,255,255,${r() * 0.6})` : `rgba(0,0,0,${r() * 0.7})`;
    x.fillRect(px, py, w, w);
    y.fillRect(px, py, w, w);
  }
  const tex = (e: HTMLCanvasElement) => {
    const t = new CanvasTexture(e);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  const map = tex(c);
  map.colorSpace = SRGBColorSpace;
  return { map, bump: tex(h) };
}
/** lines of writing, in strokes that say nothing */
function script(r: () => number) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d")!;
  x.strokeStyle = "rgba(62,34,16,.78)";
  x.lineCap = "round";
  for (let row = 0; row < 11; row++)
    for (let px = 14; px < 240; px += 7 + r() * 9) {
      const py = 16 + row * 22;
      x.lineWidth = 1.4 + r() * 1.6;
      x.beginPath();
      x.moveTo(px, py + (r() - 0.5) * 6);
      x.quadraticCurveTo(px + 2 + r() * 5, py - 5 + r() * 9, px + (r() - 0.3) * 8, py + 3 + r() * 6);
      x.stroke();
    }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** a round soft light */
function soft(stops: [number, string][]) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!,
    g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach((s) => g.addColorStop(...s));
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** everything that can change, each from 0 to 1 unless it is an angle */
export interface Pose {
  /** 0: where the tile of the picture hangs; 1: in the middle of its stage */
  home: number;
  /** the orange tile behind the jar */
  tile: number;
  /** the jar as a relief on it */
  flat: number;
  /** 0 the white of the mark, 1 clay */
  clay: number;
  open: number;
  tube: number;
  plug: number;
  rod: number;
  /** 0 the gold of the mark, 1 iron */
  iron: number;
  wine: number;
  cords: number;
  flow: number;
  /** the spark: there or not, on the jar or beside it, lit */
  spark: number;
  aside: number;
  lit: number;
  roll: number;
  dust: number;
  /** nearer to the eye */
  near: number;
  yaw: number;
  tip: number;
  tilt: number;
}
const DOTS = 18,
  FIZZ = 22,
  DUST = 70;

export function jar() {
  const root = new Group(),
    body = new Group(),
    r = seeded(41);
  const { map, bump } = clay();
  const blend = { value: 1 };
  const skin = new MeshPhysicalMaterial({ color: 0xffffff, map, bumpMap: bump, bumpScale: 2, roughness: 0.92, clearcoat: 0, clearcoatRoughness: 0.2, emissive: 0xff8a1c, emissiveIntensity: 0 });
  // the colour of the clay comes and goes over the white of the mark
  skin.onBeforeCompile = (s) => {
    s.uniforms.uClay = blend;
    s.fragmentShader = `uniform float uClay;\n${s.fragmentShader.replace("#include <map_fragment>", "diffuseColor.rgb *= mix(vec3(0.94), texture2D(map, vMapUv).rgb, uClay);")}`;
  };

  /* the jar: what stays, and the shards of its front */
  const line = new Path();
  line.moveTo(...at(50, 90));
  line.lineTo(...at(59, 90));
  line.bezierCurveTo(...at(61.6, 90), ...at(63.4, 88.9), ...at(64.4, 86.4));
  line.bezierCurveTo(...at(69, 75), ...at(80, 69), ...at(80, 57));
  line.bezierCurveTo(...at(80, 47.5), ...at(74, 40), ...at(65, 34.8));
  line.bezierCurveTo(...at(62, 33), ...at(60, 31), ...at(60.5, 27));
  line.bezierCurveTo(...at(63, 27), ...at(64, 25.6), ...at(64, 23.6));
  line.lineTo(...at(64, 21.4));
  line.bezierCurveTo(...at(64, 19.4), ...at(62.6, 18), ...at(60.6, 18));
  const wall = new Skin(line, WALL);
  const FOOT = 0.13;
  body.add(mesh(wall.span(GAP, Math.PI * 2 - GAP, 0, 1, 64, 90), skin), mesh(wall.span(-GAP, GAP, 0, FOOT, 24, 12), skin));

  const A = 1.5,
    B = 5.9,
    [x0, x1, y0, y1] = [-GAP * A, GAP * A, FOOT * B, B];
  // the cracks run as cracks do; at the border they meet what stays
  const bend = ([x, y]: P2): P2 => {
    const k = Math.min(1, Math.min(x - x0, x1 - x, y - y0, y1 - y) / 0.35);
    return [(x + k * 0.09 * (Math.sin(y * 5.1 + 1) + 0.6 * Math.sin(y * 11.7 + x * 3))) / A, (y + k * 0.09 * (Math.sin(x * 5.7 + 2) + 0.6 * Math.sin(x * 12.3 + y * 4))) / B];
  };
  const seeds: P2[] = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) seeds.push([mix(x0, x1, (i + 0.5 + (r() - 0.5) * 0.75) / 3), mix(y0, y1, (j + 0.5 + (r() - 0.5) * 0.7) / 4)]);
  const shards = seeds.flatMap((me) => {
    let cell: P2[] = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    for (const o of seeds) if (o !== me) cell = cut(cell, me, o);
    if (cell.length < 3) return [];
    const mid = cell.reduce<P2>((a, p) => [a[0] + p[0] / cell.length, a[1] + p[1] / cell.length], [0, 0]);
    const rim = cell.flatMap((p, i) => {
      const q = cell[(i + 1) % cell.length],
        n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.09));
      return Array.from({ length: n }, (_, k): P2 => [mix(p[0], q[0], k / n), mix(p[1], q[1], k / n)]);
    });
    const RINGS = 9,
      net = Array.from({ length: RINGS + 1 }, (_, i) => [...rim, rim[0]].map((p) => bend([mix(mid[0], p[0], i / RINGS), mix(mid[1], p[1], i / RINGS)])));
    const m = bend(mid),
      about = wall.point(m[0], m[1], false).p,
      o = mesh(wall.build(net, rim.map(bend), about), skin, about.toArray() as V3);
    // it goes round to the side it is nearer to, and hangs there
    const side = Math.sign(m[0] || r() - 0.5),
      away = side * (1.75 + r() * 0.75),
      R = 2.75 + r() * 0.55;
    body.add(o);
    return [{ o, from: about, phi: m[0], away, R, y: about.y * 1.12 + (r() - 0.5) * 0.5, turn: [(r() - 0.5) * 1.6, side * r() * 0.9, (r() - 0.5) * 1.8], late: r() * 0.35 }];
  });

  /* what is in it */
  const metal = (color: number, o = {}) => new MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.38, envMapIntensity: 1.3, ...o });
  const pipe = new Path();
  pipe.moveTo(0, -1.45);
  pipe.lineTo(0.43, -1.45);
  pipe.lineTo(0.43, 1.42);
  const copper = metal(0xb9602f, { roughness: 0.46, bumpMap: bump, bumpScale: 0.6 });
  const shell = new Skin(pipe, 0.045, 60);
  const tube = group(mesh(shell.span(GAP, Math.PI * 2 - GAP, 0, 1, 40, 24), copper), mesh(shell.span(-GAP, GAP, 0, 0.125, 16, 3), copper));
  const pitch = new MeshPhysicalMaterial({ color: 0x17130f, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.5, bumpMap: bump, bumpScale: 1.4 });
  const plug = group(turned([[0.02, 1.42], [0.47, 1.42], [0.5, 1.95], [0.3, 2.06], [0.02, 2.08]], pitch, 0.09));
  const ore = metal(0xffd98f),
    bar = group(turned([[0, -1.1], [0.15, -1.1], [0.15, 3.02], [0, 3.02]], ore, 0.13));
  const sour = new MeshPhysicalMaterial({ color: 0xc2481f, transparent: true, opacity: 0.62, roughness: 0.04, clearcoat: 1, depthWrite: false, emissive: 0xff7a1f, emissiveIntensity: 0 });
  const pool = mesh(new CylinderGeometry(0.385, 0.385, 1, 40), sour);
  pool.renderOrder = 2;
  // a scroll: its end stands a little off, a cord holds it, and something is written on it
  const reed = new MeshPhysicalMaterial({ color: 0xf0dcae, roughness: 0.85, side: 2, bumpMap: bump, bumpScale: 0.8 });
  const scroll = group(sheet(0.05, 0.042, 6.4, 0.016, 4.2, 0.1, reed), mesh(new CylinderGeometry(0.352, 0.352, 1.7, 40, 1, true, -0.95, 1.9), new MeshPhysicalMaterial({ map: script(r), transparent: true, roughness: 0.9 }), [0, 0.95, 0]), turned([[0.34, 1.98], [0.385, 1.98], [0.385, 2.07], [0.34, 2.07]], new MeshPhysicalMaterial({ color: 0x8d2f22, roughness: 0.8 }), 0.03));
  scroll.children[0].rotation.y = 2.2;
  body.add(tube, plug, bar, pool, scroll);

  /* the spark, and the two cords that lead to it */
  const bolt = new MeshPhysicalMaterial({ color: 0xff6a1c, roughness: 0.3, clearcoat: 0.8, emissive: 0xffb51e, emissiveIntensity: 0 });
  const spark = group(slab(outline([at(55, 40), at(36, 62), at(48.5, 62), at(45, 81), at(64.5, 57), at(52, 57)], 0.07), 0.3, 0.07, bolt));
  spark.children[0].position.set(0, 0.36, 0);
  const halo = new Sprite(new SpriteMaterial({ map: soft([[0, "rgba(255,236,170,.95)"], [0.25, "rgba(255,196,84,.6)"], [0.6, "rgba(255,150,40,.18)"], [1, "rgba(255,140,30,0)"]]), transparent: true, depthWrite: false, opacity: 0 }));
  halo.scale.setScalar(5.4);
  halo.renderOrder = -1;
  const lamp = new PointLight(0xffa040, 0, 14, 1.6);
  const SIDE = new Vector3(2.55, 1.25, 0.5);
  const minus: V3[] = [[0, 2.95, 0], [0.22, 3.25, 0.05], [1.15, 3.35, 0.3], [2.25, 2.85, 0.5], [2.52, 2.05, 0.5]],
    plus: V3[] = [[2.48, 0.35, 0.5], [2.2, -0.75, 0.9], [1.35, -1.05, 1.2], [0.75, -0.15, 0.95], [0.4, 0.62, 0.3]];
  const cord = (pts: V3[], color: number) => {
    const c = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)), false, "centripetal"),
      m = mesh(new TubeGeometry(c, 64, 0.075, 12), new MeshPhysicalMaterial({ color, roughness: 0.38, clearcoat: 0.6 }));
    return { c, m, n: m.geometry.index!.count };
  };
  const black = cord(minus, 0x1c1d22),
    red = cord(plus, 0xd8231c);
  body.add(black.m, red.m);
  const dot = new MeshBasicMaterial({ color: 0xffe27a, toneMapped: false, transparent: true }),
    dots = new InstancedMesh(new SphereGeometry(0.1, 12, 8), dot, DOTS),
    foam = new MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, roughness: 0.05 }),
    fizz = new InstancedMesh(new SphereGeometry(0.045, 8, 6), foam, FIZZ);
  dots.frustumCulled = fizz.frustumCulled = false;
  dots.renderOrder = 3;
  fizz.renderOrder = 3;
  body.add(dots, fizz, spark, halo, lamp);

  /* the tile of the mark, the shadow under the jar, and dust */
  const orange = new MeshPhysicalMaterial({ color: 0xff5f1a, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.12, transparent: true });
  const tile = box(6.6, 6.6, 1.5, 0.7, orange, [0, 0.12, 0]);
  const shade = mesh(new PlaneGeometry(7.4, 3.1), new MeshBasicMaterial({ map: soft([[0, "rgba(40,22,10,.62)"], [0.45, "rgba(40,22,10,.26)"], [1, "rgba(40,22,10,0)"]]), transparent: true, depthWrite: false }), [0.25, -2.2, 0.1], [-Math.PI / 2, 0, 0]);
  shade.renderOrder = -2;
  const grains = new Float32Array(DUST * 3),
    seed = Array.from({ length: DUST }, () => [r() * Math.PI * 2, r(), r(), r()]);
  const motes = new BufferGeometry();
  motes.setAttribute("position", new BufferAttribute(grains, 3));
  const sand = new PointsMaterial({ color: 0xc99a68, size: 0.13, map: soft([[0, "rgba(255,255,255,1)"], [0.4, "rgba(255,255,255,.7)"], [1, "rgba(255,255,255,0)"]]), transparent: true, depthWrite: false, opacity: 0 });
  const dust = new Points(motes, sand);
  dust.frustumCulled = false;
  root.add(tile, body, shade, dust);

  const gold = new Color(0xffd98f),
    rust = new Color(0x6d645f),
    glow = new Color(0xffd766),
    ember = new Color(0xff6a1c);
  const M = new Mesh();
  const put = (list: InstancedMesh, i: number, p: Vector3, s: number) => {
    M.position.copy(p);
    M.scale.setScalar(Math.max(0.0001, s));
    M.updateMatrix();
    list.setMatrixAt(i, M.matrix);
  };

  return {
    root,
    body,
    /** places that a word can point at */
    marks: { rod: [bar, [0.05, 2.5, 0.14]], plug: [plug, [-0.3, 1.8, 0.4]], tube: [tube, [-0.36, -0.55, 0.22]], roll: [scroll, [-0.2, 0.7, 0.3]], iron: [bar, [-0.08, 0.35, 0.12]], fizz: [tube, [-0.36, -0.75, 0.22]] } as const,
    set(p: Pose, t: number) {
      const { flat, open, lit } = p;
      blend.value = p.clay;
      skin.bumpScale = mix(0.02, 2.2, p.clay);
      skin.roughness = mix(0.34, 0.92, p.clay);
      skin.clearcoat = mix(0.7, 0, p.clay);
      tile.visible = p.tile > 0.002;
      orange.opacity = wrap(p.tile * 1.6);
      tile.position.z = mix(-5, -0.92, p.tile);
      tile.scale.setScalar(mix(0.7, 1, p.tile));
      body.scale.z = mix(1, 0.17, flat);
      for (const s of shards) {
        const k = wrap((open * 1.35 - s.late) / 1),
          e = k * k * (3 - 2 * k),
          a = mix(s.phi, s.away, e),
          R = mix(Math.hypot(s.from.x, s.from.z), s.R, e),
          bob = Math.sin(t * 0.9 + s.phi * 5) * 0.07 * e;
        s.o.position.set(R * Math.sin(a), mix(s.from.y, s.y, e) + bob, R * Math.cos(a));
        s.o.rotation.set(s.turn[0] * e, a - s.phi + s.turn[1] * e, s.turn[2] * e + bob * 0.6);
        s.o.scale.setScalar(mix(mix(1, 0.985, p.clay), 0.82, e));
      }
      const drop = (o: Group, k: number, h: number) => {
        o.visible = k > 0.002;
        o.position.y = (1 - k) * h;
      };
      drop(tube, p.tube, 6.4);
      drop(plug, p.plug, 4.6);
      drop(bar, p.rod, 4.2);
      drop(scroll, p.roll, 6);
      scroll.position.y += 0.55;
      ore.color.copy(gold).lerp(rust, p.iron);
      ore.roughness = mix(0.3, 0.56, p.iron);
      const h = 2.55 * p.wine;
      pool.visible = p.wine > 0.004;
      pool.scale.y = Math.max(0.01, h);
      pool.position.y = -1.4 + h / 2;
      sour.emissiveIntensity = 0.35 * lit;
      black.m.visible = red.m.visible = p.cords > 0.004;
      black.m.geometry.setDrawRange(0, Math.floor((black.n * wrap(p.cords * 1.6)) / 6) * 6);
      red.m.geometry.setDrawRange(0, Math.floor((red.n * wrap(p.cords * 1.6)) / 6) * 6);
      // what the iron gives goes through the cords to the copper
      dots.visible = p.flow > 0.01;
      dot.opacity = wrap(p.flow * 1.4);
      if (dots.visible)
        for (let i = 0; i < DOTS; i++) {
          const k = (i / DOTS + t * 0.16) % 1,
            half = k * 2,
            c = half < 1 ? black.c.getPoint(half) : red.c.getPoint(half - 1);
          put(dots, i, c, p.flow);
        }
      dots.instanceMatrix.needsUpdate = true;
      fizz.visible = p.flow > 0.01 && p.wine > 0.5;
      if (fizz.visible)
        for (let i = 0; i < FIZZ; i++) {
          const k = (seed[i][1] + t * (0.18 + seed[i][2] * 0.2)) % 1,
            a = seed[i][0];
          put(fizz, i, new Vector3(Math.sin(a) * 0.33, -1.3 + k * (h - 0.15), Math.cos(a) * 0.33), p.flow * (0.5 + seed[i][3]) * (0.6 + k * 0.6));
        }
      fizz.instanceMatrix.needsUpdate = true;
      spark.visible = p.spark > 0.004;
      const free = p.aside;
      spark.position.set(SIDE.x * free, SIDE.y * free, mix(1.86, SIDE.z, free) + (1 - free) * flat * 0.4);
      spark.scale.setScalar(p.spark * mix(1, 0.92, free));
      spark.rotation.y = free * Math.sin(t * 1.1) * 0.35;
      bolt.emissiveIntensity = lit * (0.78 + 0.07 * Math.sin(t * 7));
      bolt.color.copy(ember).lerp(glow, lit);
      halo.position.copy(spark.position);
      halo.position.y -= 0.2 * (1 - free);
      halo.position.z -= 0.3;
      halo.visible = lit * p.spark > 0.01 && flat < 0.99;
      halo.material.opacity = lit * p.spark * mix(0.9, 0.35, flat) * (0.92 + 0.08 * Math.sin(t * 7));
      lamp.position.copy(spark.position);
      lamp.position.z += mix(2.6, 1.2, free);
      lamp.intensity = lit * p.spark * mix(9, 7, free) * (1 - flat);
      // the white jar is filled with light, the one of clay only stands in it
      skin.emissiveIntensity = lit * (1 - p.clay) * (1 - flat) * 0.42;
      shade.visible = p.tile < 0.95 && p.home > 0.3;
      shade.material.opacity = (1 - p.tile) * wrap(p.home * 2 - 1);
      // it bursts from the jar as it grows old, and goes on floating
      const d = p.dust;
      dust.visible = p.clay > 0.02;
      sand.opacity = p.clay * (0.3 + 0.7 * Math.sin(Math.PI * wrap(d * 1.05)));
      if (dust.visible)
        seed.forEach(([a, b, c, e], i) => {
          const R = 1.4 + d * (0.6 + c * 2.2),
            turn = a + t * 0.07 * (0.4 + e);
          grains[i * 3] = Math.sin(turn) * R;
          grains[i * 3 + 1] = -1.9 + ((b * 4.6 + t * 0.07 * (0.5 + c)) % 4.6) * mix(0.8, 1.1, d);
          grains[i * 3 + 2] = Math.cos(turn) * R;
        });
      motes.attributes.position.needsUpdate = true;
    },
  };
}
export type Jar = ReturnType<typeof jar>;
