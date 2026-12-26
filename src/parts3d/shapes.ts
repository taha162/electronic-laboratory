/** The few forms every part is made of: turned profiles, wires, rounded blocks, and the two kinds of surface. */
import { BufferGeometry, CanvasTexture, CatmullRomCurve3, Curve, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Material, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, type MeshPhysicalMaterialParameters, Object3D, Path, PlaneGeometry, Shape, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector2, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type V3 = [number, number, number];
export const vec = (a: V3) => new Vector3(...a);
export const gloss = (color: number, o: MeshPhysicalMaterialParameters = {}) => new MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.85, clearcoatRoughness: 0.16, ...o });
export const metal = (color: number, o: MeshPhysicalMaterialParameters = {}) => new MeshPhysicalMaterial({ color, roughness: 0.27, metalness: 1, envMapIntensity: 1.4, ...o });
export const clear = (color: number, opacity: number, o: MeshPhysicalMaterialParameters = {}) => new MeshPhysicalMaterial({ color, opacity, transparent: true, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.03, side: DoubleSide, forceSinglePass: true, depthWrite: false, envMapIntensity: 2.2, ...o });

export const mesh = (g: BufferGeometry, m: Material, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0]) => {
  const o = new Mesh(g, m);
  o.position.set(...p);
  o.rotation.set(...r);
  return o;
};
export const group = (...c: Object3D[]) => {
  const g = new Group();
  if (c.length) g.add(...c);
  return g;
};
export const box = (w: number, h: number, d: number, r: number, m: Material, p?: V3, rot?: V3) => mesh(new RoundedBoxGeometry(w, h, d, 6, r), m, p, rot);
export const ball = (r: number, m: Material, p?: V3) => mesh(new SphereGeometry(r, 24, 16), m, p);

/** a wire along points, with round ends */
export const wire = (pts: V3[], r: number, m: Material, seg = 48, closed = true) => {
  const c = new CatmullRomCurve3(pts.map(vec), false, "centripetal");
  const g = group(mesh(new TubeGeometry(c, seg, r, 16), m));
  if (closed) for (const t of [0, 1]) g.add(ball(r, m, c.getPoint(t).toArray() as V3));
  return g;
};
class Helix extends Curve<Vector3> {
  constructor(
    private r: number,
    private from: number,
    private to: number,
    private turns: number,
  ) {
    super();
  }
  override getPoint(t: number, v = new Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return v.set(this.from + (this.to - this.from) * t, this.r * Math.cos(a), this.r * Math.sin(a));
  }
}
/** a winding along x */
export const helix = (R: number, from: number, to: number, turns: number, r: number, m: Material) => mesh(new TubeGeometry(new Helix(R, from, to, turns), Math.round(turns * 40), r, 12), m);

/** a turned profile [radius, height]… with softened corners, standing on y */
export const turned = (pts: [number, number][], m: Material, bevel = 0.03) => {
  const s = new Path();
  s.moveTo(...pts[0]);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = new Vector2(...pts[i - 1]),
      b = new Vector2(...pts[i]),
      c = new Vector2(...pts[i + 1]);
    const p = b.clone().add(a.sub(b).setLength(Math.min(bevel, a.length() / 2))),
      q = b.clone().add(c.sub(b).setLength(Math.min(bevel, c.length() / 2)));
    s.lineTo(p.x, p.y);
    s.quadraticCurveTo(b.x, b.y, q.x, q.y);
  }
  s.lineTo(...pts[pts.length - 1]);
  return mesh(new LatheGeometry(s.getPoints(6), 56), m);
};
/** the same lying along x */
export const along = (pts: [number, number][], m: Material, bevel?: number) => {
  const o = turned(pts, m, bevel);
  o.rotation.z = -Math.PI / 2;
  return o;
};
/** a solid piece of a rod along x */
export const rod = (r: number, a: number, b: number, m: Material, bevel = 0.02) => along([[0, a], [r, a], [r, b], [0, b]], m, bevel);
/** a painted ring around x */
export const ring = (r: number, at: number, w: number, m: Material) => mesh(new CylinderGeometry(r, r, w, 56, 1, true), m, [at, 0, 0], [0, 0, -Math.PI / 2]);

/** a closed outline with rounded corners */
export const outline = (pts: [number, number][], r: number | number[]) => {
  const s = new Shape(),
    n = pts.length;
  pts.forEach((p, i) => {
    const b = new Vector2(...p),
      k = Array.isArray(r) ? r[i] : r,
      P = b.clone().add(new Vector2(...pts[(i + n - 1) % n]).sub(b).setLength(k)),
      Q = b.clone().add(new Vector2(...pts[(i + 1) % n]).sub(b).setLength(k));
    if (i) s.lineTo(P.x, P.y);
    else s.moveTo(P.x, P.y);
    s.quadraticCurveTo(b.x, b.y, Q.x, Q.y);
  });
  s.closePath();
  return s;
};
export const slab = (s: Shape, depth: number, bevel: number, m: Material, p?: V3, r?: V3) => {
  const g = new ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 6, curveSegments: 24 });
  g.translate(0, 0, -(depth - 2 * bevel) / 2);
  return mesh(g, m, p, r);
};
/** the case of a small transistor: flat in front, round behind */
export const caseD = (w: number, h: number, d: number, m: Material) => {
  const s = new Shape(),
    a = w / 2,
    z = -d / 2,
    r = 0.12,
    bev = 0.1;
  s.moveTo(-a + r, z);
  s.lineTo(a - r, z);
  s.quadraticCurveTo(a, z, a, z + r);
  s.lineTo(a, z + d * 0.42);
  s.bezierCurveTo(a, z + d * 0.86, a * 0.62, z + d, 0, z + d);
  s.bezierCurveTo(-a * 0.62, z + d, -a, z + d * 0.86, -a, z + d * 0.42);
  s.lineTo(-a, z + r);
  s.quadraticCurveTo(-a, z, -a + r, z);
  const g = new ExtrudeGeometry(s, { depth: h - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 8, curveSegments: 32 });
  g.translate(0, 0, -(h - 2 * bev) / 2);
  g.rotateX(-Math.PI / 2);
  return mesh(g, m);
};
/** one sheet of a roll standing on y: wound from r0 outwards, its end let loose */
export const sheet = (r0: number, pitch: number, turns: number, thick: number, h: number, loose: number, m: Material) => {
  const inner: Vector2[] = [],
    outer: Vector2[] = [],
    N = Math.round(turns * 40);
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * turns,
      a = t * Math.PI * 2,
      free = Math.max(0, t - (turns - 0.22)) / 0.22,
      r = r0 + pitch * t + loose * free * free;
    inner.push(new Vector2(r * Math.cos(a), r * Math.sin(a)));
    outer.push(new Vector2((r + thick) * Math.cos(a), (r + thick) * Math.sin(a)));
  }
  const g = new ExtrudeGeometry(new Shape([...inner, ...outer.reverse()]), { depth: h, bevelEnabled: false });
  g.translate(0, 0, -h / 2);
  g.rotateX(-Math.PI / 2);
  return mesh(g, m);
};
/** lettering on a clear plate */
export const print = (text: string, w: number, h: number, px = 200, color = "#fff") => {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const x = c.getContext("2d")!;
  x.fillStyle = color;
  x.font = `600 ${px}px ${getComputedStyle(document.body).fontFamily}`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text, 256, c.height / 2, 490);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
};
