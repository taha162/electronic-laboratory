/**
 * The parts themselves. Each is built from its real layers, so that it can be opened: the case moves
 * away and what is inside keeps its place. Sizes and colours are chosen to be seen, not to scale.
 */
import { CylinderGeometry, Group, MeshBasicMaterial, MeshPhysicalMaterial, Object3D, TorusGeometry, Vector3 } from "three";
import type { L10n } from "@/lab/experiments";
import { bands, type PartId } from "./names";
import { along, ball, box, caseD, clear, gloss, group, helix, mesh, metal, outline, print, ring, rod, sheet, slab, turned, wire, type V3 } from "./shapes";

export interface Label {
  /** the place meant: a point of an object that may move */
  on: Object3D;
  at?: V3;
  /** where its name stands, in hundredths of the picture */
  to: [number, number];
  name: L10n;
  what: L10n;
  /** seen only with the case open (true), only closed (false), or always */
  open?: boolean;
}
export interface Model {
  root: Group;
  /** half of its height and width, for the distance of the eye: shut, and open */
  size: [number, number];
  wide?: [number, number];
  pose: V3;
  /** 0 closed … 1 open */
  open: (k: number) => void;
  /** 0 dark … 1: a current crosses it */
  light?: (k: number) => void;
  /** the way of a current through it, from plus to minus, and where it is stopped the other way round */
  path?: { pts: V3[]; stop: number };
  labels: Label[];
}
export interface Look {
  text?: string;
  ohms?: number;
  /** what the transistor's three leads are called */
  kind?: string;
}

const l = (en: string, ar: string): L10n => ({ en, ar });
const gold = () => metal(0xf7c765, { roughness: 0.32 }),
  silver = () => metal(0xdfe2e9);
const P = 0xff5f0f,
  N = 0x1766ff;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** a glass diode: two studs, and the crystal's two layers between them */
function glass(zener: boolean): Model {
  const ag = silver(),
    stud = metal(0xd9a63a, { roughness: 0.42 }),
    p = gloss(P, { emissive: P, emissiveIntensity: 0 }),
    n = gloss(N, { emissive: 0x2f7bff, emissiveIntensity: 0 }),
    skin = zener ? clear(0xff7a1f, 0.62, { envMapIntensity: 1.2 }) : clear(0xcfe0f5, 0.22),
    dark = gloss(0x24262c),
    smoke = clear(zener ? 0xe8590c : 0x1a1c22, zener ? 0.5 : 0.72);
  const left = group(rod(0.66, -1.5, -0.2, stud, 0.08), rod(0.14, -2.35, -1.45, ag), rod(0.17, -9.5, -2.24, ag)),
    right = group(rod(0.66, 0.38, 1.6, stud, 0.08), rod(0.14, 1.55, 2.35, ag), rod(0.17, 2.24, 9.5, ag)),
    pl = group(rod(0.8, -0.18, 0.08, p, 0.03)),
    nl = group(rod(0.8, 0.095, 0.355, n, 0.03));
  const half = (s: 1 | -1) => along(s < 0 ? [[0.12, -2.25], [0.7, -2.25], [1.02, -1.85], [1.02, 0.09]] : [[1.02, 0.09], [1.02, 1.85], [0.7, 2.25], [0.12, 2.25]], skin, 0.3);
  const shellL = half(-1),
    shellR = group(half(1), along([[1.0, 0.98], [1.045, 0.98], [1.045, 1.42], [1.0, 1.42]], dark, 0.02), along([[1.03, 1.42], [1.03, 1.86], [0.72, 2.27], [0.2, 2.27]], smoke, 0.3));
  for (const s of [shellL, ...shellR.children]) s.renderOrder = 2;
  return {
    root: group(left, right, pl, nl, shellL, shellR),
    size: [1.55, 2.75],
    wide: [1.9, 4.7],
    pose: [0.12, -0.5, 0.27],
    open: (k) => {
      left.position.x = -0.95 * k;
      right.position.x = 0.95 * k;
      pl.position.x = -0.2 * k;
      nl.position.x = 0.2 * k;
      shellL.position.x = -1.85 * k;
      shellR.position.x = 1.85 * k;
      pl.scale.setScalar(1 + 0.25 * k);
      nl.scale.setScalar(1 + 0.25 * k);
    },
    light: (k) => {
      p.emissiveIntensity = 0.75 * k;
      n.emissiveIntensity = 0.55 * k;
    },
    path: { pts: [[-6, 0, 0], [6, 0, 0]], stop: 0.53 },
    labels: [
      { on: pl, at: [-0.05, 0.74, 0.25], to: [22, 12], name: l("P layer", "طبقة P"), what: l("the anode", "الأنود") },
      { on: nl, at: [0.22, 0.74, 0.25], to: [56, 9], name: l("N layer", "طبقة N"), what: l("the cathode", "الكاثود") },
      { on: shellR, at: [1.2, -0.75, 0.72], to: [74, 90], name: l("The band", "الحلقة"), what: l("marks the cathode", "تدل على الكاثود") },
    ],
  };
}

function led(): Model {
  const ag = silver(),
    au = gold(),
    red = clear(0xe8200f, 0.8, { emissive: 0xff1e08, emissiveIntensity: 0.05, envMapIntensity: 0.9 }),
    chip = gloss(0xffb39a, { emissive: 0xff4a2a, emissiveIntensity: 0.1 });
  const dome: [number, number][] = [];
  for (let i = 0; i <= 12; i++) dome.push([0.8 * Math.cos(((i / 12) * Math.PI) / 2), 0.55 + 0.8 * Math.sin(((i / 12) * Math.PI) / 2)]);
  const cap = turned([[0, -0.95], [0.98, -0.95], [0.98, -0.68], [0.8, -0.68], ...dome], red, 0.02);
  cap.renderOrder = 2;
  const cup = turned([[0, 0.02], [0.26, 0.02], [0.3, 0.3], [0.24, 0.3], [0.14, 0.12], [0, 0.12]], ag, 0.02);
  cup.position.x = -0.2;
  const die = box(0.17, 0.11, 0.17, 0.02, chip, [-0.2, 0.18, 0]);
  const legs = group(box(0.13, 1.2, 0.13, 0.02, ag, [-0.24, -0.42, 0]), cup, box(0.11, 1.3, 0.13, 0.02, ag, [0.3, -0.36, 0]), wire([[-0.24, -0.95, 0], [-0.24, -2.4, 0]], 0.065, au), wire([[0.3, -0.95, 0], [0.3, -2.95, 0]], 0.065, au), wire([[-0.2, 0.24, 0], [-0.06, 0.5, 0], [0.16, 0.48, 0], [0.3, 0.28, 0]], 0.018, au));
  const o = group(cap, legs, die);
  o.position.y = 0.75;
  return {
    root: group(o),
    size: [2.4, 1.35],
    wide: [2.95, 1.5],
    pose: [0.2, -0.4, -0.2],
    open: (k) => {
      cap.position.y = 1.5 * k;
      o.position.y = mix(0.75, 0.1, k);
    },
    light: (k) => {
      red.emissiveIntensity = mix(0.02, 0.85, k);
      chip.emissiveIntensity = mix(0.1, 2.4, k);
    },
    path: { pts: [[0.3, -2.95, 0], [0.3, -0.4, 0], [0.3, 0.28, 0], [0.16, 0.48, 0], [-0.06, 0.5, 0], [-0.2, 0.24, 0], [-0.24, -0.4, 0], [-0.24, -2.4, 0]].map(([x, y, z]) => [x, y, z] as V3), stop: 0.62 },
    labels: [
      { on: legs, at: [0.3, -2.5, 0], to: [78, 80], name: l("Anode +", "الأنود +"), what: l("the longer lead", "الطرف الأطول") },
      { on: legs, at: [-0.24, -2.0, 0], to: [20, 74], name: l("Cathode −", "الكاثود −"), what: l("beside the flat edge", "جهة الحافة المستوية"), open: false },
      { on: die, to: [18, 42], name: l("The crystal", "البلورة"), what: l("light starts here", "منها يخرج الضوء"), open: true },
      { on: legs, at: [0.05, 0.49, 0], to: [82, 42], name: l("Gold wire", "سلك ذهبي"), what: l("joins the anode", "يصلها بالأنود"), open: true },
    ],
  };
}

/** a transistor in a small case: the crystal on the middle strip, two thin wires to the others */
function to92(color: number, look: Look): Model {
  const fet = look.kind === "NJF" || look.kind === "NMOS",
    mos = look.kind === "NMOS",
    // the outer layer of the crystal: its back
    [back, mid] = look.kind === "NJF" || look.kind === "PNP" ? [P, N] : [N, P],
    ag = silver(),
    au = gold(),
    cover = group(caseD(1.9, 1.75, 1.35, gloss(color))),
    text = print(look.text || (mos ? "MOSFET" : fet ? "JFET" : (look.kind ?? "NPN")), 1.5, 0.6, 190);
  text.position.set(0, 0.14, 0.685);
  cover.add(text);
  const die = group(box(0.42, 0.42, 0.08, 0.02, gloss(back)), box(0.3, 0.3, 0.05, 0.02, gloss(mid), [0, 0, 0.04]), box(0.12, 0.12, 0.05, 0.015, gloss(back), [0.05, -0.04, 0.07]));
  die.position.set(0, 0.24, 0.09);
  die.scale.setScalar(1.45);
  const strip = box(0.8, 0.98, 0.07, 0.03, ag, [0, 0.2, 0]);
  const legs = group(strip, ...[-0.5, 0, 0.5].map((x) => box(0.13, 2.1, 0.1, 0.02, ag, [x, -1.8, 0])), box(0.13, 0.7, 0.07, 0.02, ag, [0, -0.45, 0]), ...[-0.5, 0.5].map((x) => box(0.13, 0.75, 0.07, 0.02, ag, [x, -0.5, 0])), ...[-0.5, 0.5].map((x) => box(0.26, 0.24, 0.07, 0.03, ag, [x * 1.04, -0.1, 0])));
  const w1 = wire([[0.07, 0.18, 0.22], [0.26, 0.28, 0.5], [0.45, 0.12, 0.38], [0.55, -0.08, 0.05]], 0.028, au),
    w2 = wire([[-0.14, 0.36, 0.17], [-0.3, 0.42, 0.46], [-0.47, 0.18, 0.36], [-0.55, -0.08, 0.05]], 0.028, au);
  const o = group(cover, legs, die, w1, w2);
  o.position.y = 0.85;
  const pins = mos ? [l("Drain D", "المصرف D"), l("Source S", "المصدر S"), l("Gate G", "البوابة G")] : fet ? [l("Gate G", "البوابة G"), l("Source S", "المصدر S"), l("Drain D", "المصرف D")] : [l("Collector C", "الجامع C"), l("Emitter E", "الباعث E"), l("Base B", "القاعدة B")];
  return {
    root: group(o),
    size: [2.3, 1.5],
    wide: [2.85, 1.9],
    pose: [0.26, -0.34, -0.1],
    open: (k) => {
      cover.position.y = 1.8 * k;
      o.position.y = mix(0.85, 0.05, k);
    },
    labels: [
      { on: cover, at: [0.3, 0.6, 0.68], to: [80, 14], name: l("The case", "الغلاف"), what: l("flat in front", "وجهه مستوٍ"), open: false },
      { on: legs, at: [0.5, -2.3, 0], to: [80, 80], name: l("Three leads", "ثلاثة أطراف"), what: l("their order is in the data sheet", "ترتيبها في ورقة البيانات"), open: false },
      { on: strip, at: [-0.22, -0.2, 0.04], to: [22, 78], name: pins[0], what: l("the back of the crystal", "ظهر البلورة"), open: true },
      { on: w1, at: [0.34, 0.2, 0.37], to: [82, 44], name: pins[1], what: l("through a gold wire", "عبر سلك ذهبي"), open: true },
      { on: w2, at: [-0.38, 0.27, 0.36], to: [18, 42], name: pins[2], what: l("through a gold wire", "عبر سلك ذهبي"), open: true },
    ],
  };
}

const COLORS = [0x202024, 0x8a4a22, 0xe04028, 0xf08a2a, 0xf5d23a, 0x35a85a, 0x2f6fe0, 0x7b46c9, 0x8c8f97, 0xf6f6f6];
function resistor(look: Look): Model {
  const [a, b, c] = bands(look.ohms ?? 1000) ?? [1, 0, 2],
    ag = silver(),
    au = gold(),
    skin = gloss(0xf0c48a);
  const mult = c < 0 ? (c === -1 ? au : ag) : gloss(COLORS[c]);
  const half = (s: 1 | -1) => along((s < 0 ? [[0.13, -0.95], [0.4, -0.95], [0.46, -0.82], [0.46, -0.6], [0.36, -0.46], [0.36, 0]] : [[0.36, 0], [0.36, 0.46], [0.46, 0.6], [0.46, 0.82], [0.4, 0.95], [0.13, 0.95]]) as [number, number][], skin, 0.06);
  skin.side = 2;
  const left = group(half(-1), ring(0.466, -0.71, 0.13, gloss(COLORS[a])), ring(0.366, -0.26, 0.12, gloss(COLORS[b]))),
    right = group(half(1), ring(0.366, 0.1, 0.12, mult), ring(0.466, 0.71, 0.13, au));
  const film = rod(0.29, -0.72, 0.72, gloss(0x3a3d46, { roughness: 0.6, clearcoat: 0.2 })),
    cut = helix(0.292, -0.55, 0.55, 5, 0.03, gloss(0xf4efe6)),
    ends = group(...[-1, 1].map((s) => rod(0.34, s < 0 ? -0.86 : 0.62, s < 0 ? -0.62 : 0.86, ag, 0.04)), rod(0.055, -4.5, -0.8, ag), rod(0.055, 0.8, 4.5, ag));
  const o = group(left, right, film, cut, ends);
  o.scale.setScalar(1.75);
  return {
    root: group(o),
    size: [1.35, 2.5],
    wide: [1.6, 4.2],
    pose: [0.12, -0.5, 0.3],
    open: (k) => {
      left.position.x = -1.05 * k;
      right.position.x = 1.05 * k;
    },
    labels: [
      { on: left, at: [-0.71, 0.4, 0.2], to: [22, 13], name: l("The bands", "الحلقات اللونية"), what: l("give its value", "تدل على قيمتها") },
      { on: film, at: [-0.2, 0.2, 0.2], to: [72, 11], name: l("Carbon film", "غشاء كربوني"), what: l("the current passes here", "يمر فيه التيار"), open: true },
      { on: cut, at: [0.22, -0.22, 0.18], to: [70, 89], name: l("Spiral cut", "شق حلزوني"), what: l("longer path, more ohms", "مسار أطول، مقاومة أكبر"), open: true },
    ],
  };
}

function pot(): Model {
  const ag = silver(),
    au = gold(),
    blue = gloss(0x3f7be8),
    carbon = gloss(0x2b2d34, { roughness: 0.55, clearcoat: 0.3 });
  const base = group(mesh(new CylinderGeometry(1.32, 1.32, 0.3, 64), gloss(0xd99a5a, { roughness: 0.6, clearcoat: 0.2 }), [0, 0, -0.35], [Math.PI / 2, 0, 0]));
  const track = mesh(new TorusGeometry(0.95, 0.13, 12, 80, (Math.PI * 3) / 2), carbon, [0, 0, -0.19], [0, 0, -Math.PI / 4]);
  track.scale.z = 0.45;
  const lugs = group(...[-0.75, 0, 0.75].map((x) => box(0.28, 1.25, 0.08, 0.03, ag, [x, -1.5, -0.35])), ...[-0.68, 0.68].map((x) => ball(0.15, ag, [x, -0.68, -0.17])));
  const wiper = group(box(0.26, 1.12, 0.07, 0.03, au, [0, 0.5, -0.05]), ball(0.11, au, [0, 0.95, -0.1]), turned([[0, 0], [0.3, 0], [0.3, 0.16], [0, 0.16]], au));
  wiper.children[2].rotation.x = Math.PI / 2;
  wiper.children[2].position.z = -0.12;
  wiper.rotation.z = -0.55;
  const shaft = group(turned([[0, 0], [0.26, 0], [0.26, 1.75], [0.2, 1.82], [0, 1.82]], ag));
  shaft.rotation.x = Math.PI / 2;
  const cover = group(turned([[0.36, 0.62], [1.36, 0.62], [1.42, 0.5], [1.42, -0.18], [1.36, -0.18]], blue, 0.12), turned([[0.36, 0.6], [0.5, 0.6], [0.5, 1.1], [0.36, 1.1]], ag, 0.03));
  blue.side = 2;
  cover.rotation.x = Math.PI / 2;
  const o = group(base, track, lugs, wiper, shaft, cover);
  o.position.y = 0.35;
  return {
    root: group(o),
    size: [2.05, 1.9],
    wide: [3.0, 2.2],
    pose: [0.25, -0.62, 0],
    open: (k) => {
      // off the shaft first, then up
      cover.position.z = 1.9 * Math.min(1, 2 * k);
      cover.position.y = 2.5 * Math.max(0, 2 * k - 1);
      o.position.y = mix(0.35, -0.75, k);
    },
    labels: [
      { on: shaft, at: [0, 1.7, 0], to: [22, 14], name: l("The shaft", "المحور"), what: l("turns the wiper", "يدير الزالق"), open: false },
      { on: lugs, at: [0, -1.9, -0.3], to: [78, 88], name: l("Three terminals", "ثلاثة أطراف"), what: l("the middle one is the wiper", "أوسطها الزالق") },
      { on: track, at: [0.95, 0.1, 0.05], to: [83, 50], name: l("Resistive track", "مسار المقاومة"), what: l("between the two outer terminals", "بين الطرفين الخارجيين"), open: true },
      { on: wiper, at: [0, 0.8, 0], to: [18, 46], name: l("The wiper", "الزالق"), what: l("divides the track", "يقسم المسار"), open: true },
    ],
  };
}

function electro(): Model {
  const ag = silver(),
    au = gold(),
    blue = gloss(0x2c62e0);
  blue.side = 2;
  const can = group(turned([[0.3, -1.35], [0.92, -1.35], [0.98, -1.28], [0.98, -1.05], [0.92, -0.98], [0.98, -0.9], [0.98, 1.25], [0.9, 1.35]], blue, 0.05), mesh(new CylinderGeometry(0.88, 0.88, 0.05, 48), ag, [0, 1.34, 0]), mesh(new CylinderGeometry(0.99, 0.99, 2.05, 24, 1, true, 5.35, 0.66), gloss(0xffffff), [0, 0.18, 0]));
  for (const y of [0.78, 0.18, -0.42]) can.add(mesh(new CylinderGeometry(0.998, 0.998, 0.09, 16, 1, true, 5.53, 0.3), gloss(0x2c62e0), [0, y, 0]));
  const roll = group(sheet(0.16, 0.17, 3.7, 0.035, 2.1, 0.3, metal(0xb9a66a, { roughness: 0.45 })), sheet(0.21, 0.17, 3.7, 0.03, 2.25, 0.42, gloss(0xf3e6c4, { roughness: 0.7, clearcoat: 0 })), sheet(0.255, 0.17, 3.7, 0.035, 2.1, 0.56, metal(0xd5d9e0, { roughness: 0.35 })));
  const legs = group(turned([[0, -1.36], [0.78, -1.36], [0.78, -1.12], [0, -1.12]], gloss(0x2a2c33)), wire([[-0.4, -1.1, 0], [-0.4, -2.3, 0]], 0.065, au), wire([[0.4, -1.1, 0], [0.4, -2.75, 0]], 0.065, au));
  const o = group(can, roll, legs);
  o.position.y = 0.6;
  return {
    root: group(o),
    size: [2.4, 1.6],
    wide: [3.4, 2.7],
    pose: [0.34, -0.2, -0.16],
    open: (k) => {
      // up, and then aside, so that one looks into the roll
      const up = Math.min(1, 1.6 * k),
        by = Math.max(0, 1.6 * k - 0.6);
      can.position.set(-1.9 * by, 2.75 * up - 0.5 * by, 0);
      can.rotation.z = 0.5 * by;
      roll.scale.set(mix(0.76, 1, k), 1, mix(0.76, 1, k));
      o.position.y = mix(0.6, -0.55, k);
      o.position.x = 0.45 * k;
      o.rotation.x = 0.22 * k;
    },
    labels: [
      { on: can, at: [-0.62, 0.4, 0.78], to: [16, 30], name: l("The stripe", "الشريط"), what: l("marks the minus", "يدل على السالب"), open: false },
      { on: legs, at: [0.4, -2.4, 0], to: [82, 82], name: l("Plus lead", "الطرف الموجب"), what: l("the longer one", "الأطول") },
      { on: roll, at: [0.35, 1.05, 0.2], to: [83, 26], name: l("Two foils", "صفيحتان"), what: l("aluminium, rolled up", "ألمنيوم ملفوف"), open: true },
      { on: roll, at: [-0.5, 0.3, 0.72], to: [17, 54], name: l("Paper between", "ورق بينهما"), what: l("soaked with electrolyte", "مشبع بالمحلول"), open: true },
    ],
  };
}

function film(): Model {
  const ag = silver(),
    green = gloss(0x1fa287),
    white = gloss(0xffffff);
  const shell = group(box(2.5, 1.7, 1.1, 0.24, green), box(0.9, 0.09, 0.02, 0.008, white, [-0.3, 0.2, 0.555]), box(0.55, 0.09, 0.02, 0.008, white, [-0.475, -0.12, 0.555]));
  const plates: Group[] = [],
    M = [metal(0xe9b04a, { roughness: 0.35 }), metal(0xd5d9e0, { roughness: 0.3 })],
    F = clear(0xbfe9ff, 0.2, { envMapIntensity: 1.1 });
  for (let i = 0; i < 6; i++) plates.push(group(box(1.7, 1.2, 0.03, 0.012, M[i % 2], [i % 2 ? 0.14 : -0.14, 0, 0]), box(1.86, 1.32, 0.05, 0.02, F, [0, 0, 0.07])));
  const legs = group(...[-1, 1].map((s) => box(0.12, 1.26, 0.86, 0.04, ag, [s * 1.02, 0, 0])), wire([[-1.02, -0.6, 0], [-1.02, -2.15, 0]], 0.065, ag), wire([[1.02, -0.6, 0], [1.02, -2.45, 0]], 0.065, ag));
  const o = group(shell, ...plates, legs);
  o.position.y = 0.5;
  const set = (k: number) => {
    const up = Math.min(1, 1.6 * k),
      by = Math.max(0, 1.6 * k - 0.6);
    shell.position.set(-1.7 * by, 2.2 * up, 0);
    shell.rotation.z = 0.35 * by;
    o.position.set(0.5 * k, mix(0.5, -0.5, k), 0);
    o.rotation.x = 0.25 * k;
    plates.forEach((p, i) => (p.position.z = (i - 2.5) * mix(0.14, 0.34, k)));
    legs.children[0].scale.z = legs.children[1].scale.z = mix(1, 2.1, k);
  };
  set(0);
  return {
    root: group(o),
    size: [2.2, 1.75],
    wide: [2.95, 2.7],
    pose: [0.3, -0.55, -0.06],
    open: set,
    labels: [
      { on: shell, at: [0.7, 0.4, 0.55], to: [80, 16], name: l("The case", "الغلاف"), what: l("keeps moisture out", "يمنع الرطوبة"), open: false },
      { on: legs, at: [1.02, -2.1, 0], to: [80, 86], name: l("Two leads", "طرفان"), what: l("either way round", "بلا قطبية") },
      { on: plates[5], at: [-0.5, 0.4, 0], to: [17, 66], name: l("Metal plates", "صفائح معدنية"), what: l("every other one to the same lead", "تتناوب بين الطرفين"), open: true },
      { on: plates[4], at: [0.75, 0.55, 0.07], to: [83, 30], name: l("Plastic film", "غشاء بلاستيكي"), what: l("the insulator", "العازل"), open: true },
    ],
  };
}

function coil(): Model {
  const cu = metal(0xf08a52, { roughness: 0.24 }),
    core = group(rod(0.52, -1.75, 1.75, gloss(0x3b3e48, { roughness: 0.55, clearcoat: 0.35 }), 0.06));
  const turns = 15,
    w = group(helix(0.66, -1.35, 1.35, turns, 0.075, cu), wire([[-1.35, 0.66, 0], [-1.55, 0.3, 0.45], [-1.6, -0.5, 0.35], [-1.6, -1.9, 0]], 0.075, cu), wire([[1.35, 0.66, 0], [1.55, 0.3, 0.45], [1.6, -0.5, 0.35], [1.6, -2.1, 0]], 0.075, cu));
  const o = group(core, w);
  o.position.y = 0.45;
  return {
    root: group(o),
    size: [1.75, 2.3],
    wide: [1.9, 4],
    pose: [0.28, -0.55, 0.06],
    open: (k) => {
      core.position.x = 2.5 * k;
      o.position.x = -0.75 * k;
    },
    labels: [
      { on: w, at: [-0.4, 0.68, 0.2], to: [24, 14], name: l("The winding", "اللفات"), what: l("more turns, more henries", "كلما زادت زاد الحث") },
      { on: core, at: [1.4, 0.4, 0.3], to: [78, 16], name: l("Ferrite core", "قلب من الفرايت"), what: l("strengthens the field", "يقوي المجال") },
    ],
  };
}

/** four diodes in one case */
function bridge(): Model {
  const au = gold(),
    W = new MeshBasicMaterial({ color: 0xfff3da, toneMapped: false }),
    S = outline([[-1.45, -1.45], [1.45, -1.45], [1.45, 0.72], [0.74, 1.45], [-1.45, 1.45]], [0.22, 0.22, 0.12, 0.12, 0.22]);
  const wave = (x: number, y: number) => wire(Array.from({ length: 13 }, (_, i): V3 => [x - 0.2 + (0.4 * i) / 12, y + Math.sin((i / 12) * Math.PI * 2) * 0.075, 0.47]), 0.036, W, 40);
  const lid = group(slab(S, 0.62, 0.12, gloss(0xffb52e), [0, 0, 0.14]), box(0.4, 0.075, 0.03, 0.012, W, [0.55, 0.78, 0.46]), box(0.075, 0.4, 0.03, 0.012, W, [0.55, 0.78, 0.46]), box(0.36, 0.075, 0.03, 0.012, W, [-0.8, -0.8, 0.46]), wave(-0.8, 0.8), wave(0.8, -0.8));
  const tray = slab(S, 0.24, 0.08, gloss(0xe8940f), [0, 0, -0.3]);
  // the corners: plus top right, minus bottom left, the two alternating ones between them
  const at: Record<string, V3> = { plus: [0.85, 0.72, -0.1], minus: [-0.85, -0.85, -0.1], a: [-0.85, 0.85, -0.1], b: [0.85, -0.85, -0.1] };
  const inside = group(tray);
  const p = gloss(P),
    n = gloss(N);
  const chips: Group[] = [];
  for (const [from, to] of [["a", "plus"], ["b", "plus"], ["minus", "a"], ["minus", "b"]]) {
    const A = new Vector3(...at[from]),
      B = new Vector3(...at[to]);
    inside.add(wire([at[from], at[to]], 0.06, au, 4));
    const chip = group(rod(0.17, -0.2, 0, p, 0.02), rod(0.17, 0.01, 0.2, n, 0.02));
    chip.position.copy(A).lerp(B, 0.5);
    chip.rotation.z = Math.atan2(B.y - A.y, B.x - A.x);
    chips.push(chip);
    inside.add(chip);
  }
  const legs = group(...Object.values(at).map(([x, y]) => wire([[x, y, -0.2], [x, y, -1.75]], 0.075, au)), ...Object.values(at).map((q) => ball(0.12, au, q)));
  const o = group(lid, inside, legs);
  return {
    root: group(o),
    size: [2.05, 2.05],
    wide: [3.4, 2.5],
    pose: [0.3, -0.46, -0.02],
    open: (k) => {
      // forward first, then up
      lid.position.z = 0.9 * Math.min(1, 2 * k);
      lid.position.y = 3.1 * Math.max(0, 2 * k - 1);
      o.position.y = -1.5 * k;
    },
    labels: [
      { on: legs, at: at.plus, to: [82, 48], name: l("Plus", "الموجب +"), what: l("both diodes point to it", "إليه يتجه دايودان") },
      { on: legs, at: at.minus, to: [18, 86], name: l("Minus", "السالب −"), what: l("both diodes start from it", "منه يبدأ دايودان"), open: true },
      { on: legs, at: at.b, to: [82, 84], name: l("Alternating ~", "المتناوب ~"), what: l("two corners across", "زاويتان متقابلتان"), open: true },
      { on: chips[0], at: [0, 0.15, 0.1], to: [18, 52], name: l("Four diodes", "أربعة دايودات"), what: l("two conduct in each half cycle", "يمرّر اثنان في كل نصف دورة"), open: true },
    ],
  };
}

const MAKE: Record<PartId, (look: Look) => Model> = {
  diode: () => glass(false),
  zener: () => glass(true),
  led,
  bridge,
  bjt: (o) => to92(0x4a7bf0, o),
  jfet: (o) => to92(0x9470ea, { ...o, kind: o.kind ?? "NJF" }),
  resistor,
  pot,
  electro,
  film,
  coil,
};
export const build = (id: PartId, look: Look = {}) => MAKE[id](look);

/** gives everything back to the graphics memory */
export function drop(o: Object3D) {
  o.traverse((x) => {
    const m = x as { geometry?: { dispose(): void }; material?: MeshPhysicalMaterial | MeshBasicMaterial };
    m.geometry?.dispose();
    m.material?.map?.dispose();
    m.material?.dispose();
  });
}
