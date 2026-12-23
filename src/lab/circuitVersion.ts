/**
 * One name for one electrical circuit. Two benches that behave alike get the same name, whatever the
 * order in which their cords were laid, their colours or their ids; any change that can move a
 * reading gives another one. A solution carries the version it was computed for, and is shown as
 * current only while the bench still has that version.
 */
import type { Snapshot } from "@/store/bench";

/** knobs that only change what a display shows */
const DISPLAY = new Set(["dvm.sel", "dvm.rng"]);
const num = (x: unknown) => (typeof x === "number" ? +x.toPrecision(9) : null);

/** 64 bits of FNV-1a, as two halves: short enough to show, and a chance clash is out of reach */
function hash(s: string): string {
  let a = 0x811c9dc5,
    b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 13);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

/** the electrical content of a bench, in a fixed order */
export function circuitContent(s: Snapshot): string {
  const damaged = new Set(s.damaged ?? []);
  const fault = new Map((s.hidden ?? []).map((h) => [h.el, h.what]));
  const cords = s.wires.map((w) => [[w.a, w.b].sort().join("~"), fault.get(`w.${w.id}`) ?? ""].join("!")).sort();
  const parts = s.customParts.map((p) => JSON.stringify([p.kind, num(p.value), p.model ?? "", p.gpins, damaged.has(`u.${p.id}`), fault.get(`u.${p.id}`) ?? "", s.labMode === "real" ? p.id : ""])).sort();
  return JSON.stringify([
    s.moduleId,
    cords,
    parts,
    [...damaged].filter((d) => !d.startsWith("u.")).sort(),
    [...fault].filter(([k]) => k.startsWith("m.")).sort(),
    Object.entries(s.leads).filter(([, j]) => j).sort(),
    Object.entries(s.knobs).filter(([k]) => !DISPLAY.has(k)).map(([k, v]) => [k, num(v)]).sort(),
    s.power,
    s.dmmMode,
    s.dmm2Mode ?? "dca",
    [...(s.fuses ?? [])].sort(),
    s.labMode ?? "teach",
    s.scope?.ch.map((c) => c.probe),
  ]);
}

const kept = new WeakMap<Snapshot["wires"], { s: Snapshot; v: string }>();
const FIELDS = ["moduleId", "wires", "leads", "knobs", "power", "dmmMode", "dmm2Mode", "customParts", "damaged", "fuses", "labMode", "hidden"] as const;
export function circuitVersion(s: Snapshot): string {
  // the same state is asked for many times between two changes
  const old = kept.get(s.wires);
  if (old && FIELDS.every((f) => old.s[f] === s[f]) && old.s.scope?.ch[0].probe === s.scope?.ch[0].probe && old.s.scope?.ch[1].probe === s.scope?.ch[1].probe) return old.v;
  const v = `c1-${hash(circuitContent(s))}`;
  kept.set(s.wires, { s: { ...s }, v });
  return v;
}
