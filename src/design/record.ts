/**
 * The design that stands on the bench: what was asked, where its points are, what the simulation
 * said, and who built it for real. The circuit itself is not here: it is the bench's own cords and
 * parts, like any other circuit. This file is part of the first page, so it holds no texts.
 */
import { circuitVersion } from "@/lab/circuitVersion";
import type { Snapshot } from "@/store/saved";

export const KINDS = ["divider", "led", "lowpass", "highpass", "zener", "half", "bridge", "ce", "switch"] as const;
export type DesignKind = (typeof KINDS)[number];

/** a person built this circuit from real parts and measured it */
export interface Built {
  by: string;
  /** the day it was measured, YYYY-MM-DD */
  on: string;
  /** what was measured, by goal */
  got: Record<string, string>;
  note: string;
  /** the circuit it was (see `designVersion`) */
  version: string;
}
export interface DesignRecord {
  kind: DesignKind;
  /** the form as it was filled in; read again through readSpec before it is used */
  form: Record<string, number | string>;
  /** the fields the person gave; the rest of the form was assumed */
  given?: string[];
  /** a hole of every named point of the circuit */
  at: Record<string, string>;
  /** the last check on the bench: the circuit it was made for and its result */
  checked?: { version: string; ok: boolean };
  built?: Built;
}

/** the circuit without the instruments standing around it: moving a meter does not make another design */
export const designVersion = (s: Snapshot): string =>
  circuitVersion({ ...s, wires: [...s.wires], leads: { "osc.ch1": null, "osc.ch1g": null, "osc.ch2": null, "osc.ch2g": null, "dmm.v": null, "dmm.com": null, "dmm2.v": null, "dmm2.com": null }, dmmMode: "off", dmm2Mode: "off", fuses: [], labMode: "teach" });

/** the same design, whatever was since recorded about it */
export const sameDesign = (a: DesignRecord | null, b: DesignRecord | null) => !!a && !!b && a.kind === b.kind && JSON.stringify([a.form, a.at]) === JSON.stringify([b.form, b.at]);

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const text = (x: unknown, n: number) => (typeof x === "string" ? x.slice(0, n) : "");
/** a record read from outside (a file, browser storage): null unless it is usable */
export function readDesign(x: unknown): DesignRecord | null {
  if (!isObj(x) || !KINDS.includes(x.kind as DesignKind) || !isObj(x.form) || !isObj(x.at)) return null;
  const form = Object.fromEntries(Object.entries(x.form).filter((e): e is [string, number | string] => (typeof e[1] === "number" && Number.isFinite(e[1])) || (typeof e[1] === "string" && e[1].length < 40)).slice(0, 30));
  const at = Object.fromEntries(Object.entries(x.at).filter((e): e is [string, string] => typeof e[1] === "string" && /^m:bb\.[a-z]{1,2}\d{0,2}$/.test(e[1])).slice(0, 30));
  const c = x.checked,
    b = x.built;
  return {
    kind: x.kind as DesignKind,
    form,
    ...(Array.isArray(x.given) ? { given: x.given.filter((g): g is string => typeof g === "string" && g in form) } : {}),
    at,
    ...(isObj(c) && typeof c.version === "string" ? { checked: { version: text(c.version, 40), ok: c.ok === true } } : {}),
    // without a name and a day it is no record of anybody's measurement
    ...(isObj(b) && text(b.by, 80).trim() && /^\d{4}-\d{2}-\d{2}$/.test(text(b.on, 10)) && typeof b.version === "string"
      ? { built: { by: text(b.by, 80), on: text(b.on, 10), note: text(b.note, 1000), version: text(b.version, 40), got: isObj(b.got) ? Object.fromEntries(Object.entries(b.got).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, text(v, 40)]).slice(0, 20)) : {} } }
      : {}),
  };
}
