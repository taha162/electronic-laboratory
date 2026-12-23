"use client";
/** One task of an assignment being written. */
import { useState } from "react";
import { QUANTITIES, readMeasure, type Measure, type Task } from "@/assign/spec";
import type { Inst } from "@/lab/hunt";
import { modeOf, placeOf } from "@/lab/hunt";
import { getModule } from "@/lab/modules";
import type { PartKind } from "@/lab/types";
import { reading } from "@/lab/units";
import { snapshotOf, useBench } from "@/store/bench";
import { Icon } from "../icons";
import { measureText, partLabel, say, typed } from "../task/say";
import { card, Num, Pick, Area, useS } from "./parts";
import { benchNow, edit, measureNow, useStudio } from "./store";

const INSTS: Inst[] = ["dmm", "dmm2", "dvm", "m2", "ch1", "ch2"];
const KINDS: [PartKind, string, string][] = [
  ["R", "resistors", "مقاومات"],
  ["C", "capacitors", "متسعات"],
  ["CP", "electrolytic capacitors", "متسعات كيميائية"],
  ["L", "inductors", "ملفات"],
  ["D", "diodes", "دايودات"],
  ["Z", "Zener diodes", "دايودات زينر"],
  ["LED", "LEDs", "ثنائيات ضوئية"],
  ["NPN", "NPN transistors", "ترانزستورات NPN"],
  ["PNP", "PNP transistors", "ترانزستورات PNP"],
  ["NJF", "JFETs", "ترانزستورات JFET"],
  ["NMOS", "MOSFETs", "ترانزستورات MOSFET"],
];
type Measured = Extract<Task, { m: Measure }>;
/** changes of a task by its id: the list may have moved while something was worked out */
const put = (id: string, p: Record<string, unknown>) => {
  const d = useStudio.getState().draft;
  if (d) edit({ spec: { tasks: d.spec.tasks.map((t) => (t.id === id ? ({ ...t, ...p } as Task) : t)) } });
};

function MeasureForm({ t }: { t: Measured }) {
  const { lang, s } = useS();
  const w = say(lang);
  const bench = useBench();
  const start = useStudio((x) => x.draft!.spec.start);
  const m = t.m;
  const [got, setGot] = useState<{ v: number | null; m: Measure } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Measure>) => put(t.id, { m: { ...m, ...p } });
  const by = m.where.by;
  const parts = [...getModule(bench.moduleId).parts.filter((p) => p.pins.length > 1 && p.label).map((p) => [`m.${p.id}`, p.label!] as const), ...bench.customParts.map((p) => [`u.${p.id}`, partLabel(`u.${p.id}`, bench)] as const)];
  const places = INSTS.flatMap((i) => ((at) => (at ? [{ i, at }] : []))(placeOf(bench, i)));
  const unit = typed(m);
  const measure = async () => {
    setBusy(true);
    const v = await measureNow(m);
    setBusy(false);
    setGot({ v, m });
  };
  const shown = got && got.m === m ? got : null;
  return (
    <div data-measure={by}>
      <Pick
        label={s("where")}
        value={by === "inst" ? `inst.${(m.where as { inst: Inst }).inst}` : by}
        set={(v: string) => {
          if (v === "points") return set({ where: { by: "points", a: "tr:ps.gnd", b: "tr:ps.gnd" }, unit: "V" });
          if (v === "part") return set({ where: { by: "part", id: parts[0]?.[0] ?? "m.none" }, unit: "A", q: m.q });
          const inst = v.slice(5) as Inst;
          const amps = /^dca|^aca/.test(modeOf(snapshotOf(bench), inst));
          set({ where: { by: "inst", inst }, unit: inst === "m2" || (inst.startsWith("dmm") && amps) ? "A" : inst.startsWith("ch") ? "V" : m.unit });
        }}
        of={[...INSTS.map((i) => [`inst.${i}`, s("at_inst", { i: w(`i_${i}`) })] as [string, string]), ["points", s("at_points")], ["part", s("at_part")]]}
      />
      {m.where.by === "points" && (
        <div className="mt-2 text-[12.5px] leading-relaxed">
          <p className="font-medium" data-points-are>
            {m.where.a === m.where.b ? s("noPoints") : measureText(lang, { ...m, when: undefined }, start ?? bench)}
          </p>
          <p className="mt-1 text-[var(--color-mute)]">{places.length ? s("pointsFrom") : s("noPlace")}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {places.map(({ i, at }) => (
              <button key={i} type="button" className="btn min-h-11" data-place={i} onClick={() => set({ where: { by: "points", a: at[0], b: at[1] } })}>
                {w(`i_${i}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {m.where.by === "part" && <Pick label={s("part")} value={m.where.id} set={(id: string) => set({ where: { by: "part", id } })} of={parts.some(([id]) => id === (m.where as { id: string }).id) ? parts : [[m.where.id, partLabel(m.where.id, start ?? bench)], ...parts]} />}
      <div className="flex gap-2 [&>div]:flex-1">
        {m.where.by === "inst" && !m.where.inst.startsWith("ch") && <Pick label={s("quantity")} value={m.unit} set={(u) => set({ unit: u })} of={[["V", s("volts")], ["A", s("amps")]]} />}
        <Pick label={m.where.by === "inst" && !m.where.inst.startsWith("ch") ? "\u00a0" : s("quantity")} value={m.q} set={(q) => set({ q })} of={QUANTITIES.map((q) => [q, w(`q_${q}`)] as const)} />
      </div>
      {t.kind === "value" && (
        <>
          <div className="flex gap-2">
            <Num label={s("least", { u: unit })} value={t.min} k={m.unit === "A" ? 1e-3 : 1} set={(v) => put(t.id, { min: v })} />
            <Num label={s("most", { u: unit })} value={t.max} k={m.unit === "A" ? 1e-3 : 1} set={(v) => put(t.id, { max: v })} />
          </div>
          <div className="flex gap-2">
            <Num label={s("whenF")} hint={s("whenNote")} value={m.when?.f ?? null} set={(f) => set({ when: when({ ...m.when, f }) })} />
            <Num label={s("whenVp")} value={m.when?.vp ?? null} set={(vp) => set({ when: when({ ...m.when, vp }) })} />
          </div>
        </>
      )}
      {t.kind === "reading" && <Num label={s("tol")} hint={s("tolNote")} value={t.tol} k={0.01} set={(v) => put(t.id, { tol: v === null ? 0.05 : Math.min(0.5, Math.max(0.001, v)) })} />}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className="btn min-h-11" data-measure-now disabled={busy} aria-busy={busy} onClick={() => void measure()}>
          <Icon name="gauge" size={16} /> {s("measure")}
        </button>
        {t.kind === "value" && shown?.v !== null && shown && (
          <button type="button" className="btn min-h-11" data-around onClick={() => put(t.id, { min: +Math.min(shown.v! * 0.95, shown.v! * 1.05).toPrecision(4), max: +Math.max(shown.v! * 0.95, shown.v! * 1.05).toPrecision(4) })}>
            {s("around", { v: reading(shown.v, m.unit) })}
          </button>
        )}
      </div>
      <p role="status" className="mt-1 text-[12.5px]" data-measured={shown ? (shown.v ?? "none") : undefined}>
        {shown && (shown.v === null ? s("noValue") : s("measured", { v: `\u2066${reading(shown.v, m.unit)}\u2069` }))}
      </p>
    </div>
  );
}
const when = (x: { f?: number | null; vp?: number | null }) => {
  const o = { ...(x.f ? { f: x.f } : {}), ...(x.vp ? { vp: x.vp } : {}) };
  return Object.keys(o).length ? o : undefined;
};

function Reference({ id }: { id: string }) {
  const { s } = useS();
  const key = useStudio((x) => x.draft!.key);
  const ref = key.wiring[id];
  return (
    <div className="mt-3 text-[12.5px] leading-relaxed" data-reference={ref ? "set" : "none"}>
      <b className="text-[13px]">{s("refCircuit")}</b>
      <p>{ref ? s("startIs", { b: getModule(ref.moduleId).code, c: ref.wires.length, p: ref.customParts.length }) : s("refNone")}</p>
      <p className="text-[var(--color-mute)]">{s("refNote")}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <button type="button" className="btn min-h-11" data-take-reference onClick={() => edit({ key: { wiring: { ...key.wiring, [id]: benchNow() } } })}>
          {s("takeBench")}
        </button>
        {ref && (
          <button type="button" className="btn min-h-11" onClick={() => useBench.getState().applySnapshot(ref)}>
            {s("putBench")}
          </button>
        )}
      </div>
    </div>
  );
}

export function TaskForm({ t, k, last }: { t: Task; k: number; last: boolean }) {
  const { lang, s } = useS();
  const draft = useStudio((x) => x.draft!);
  const tasks = draft.spec.tasks;
  const move = (by: 1 | -1) => {
    const l = [...tasks];
    [l[k], l[k + by]] = [l[k + by], l[k]];
    edit({ spec: { tasks: l } });
  };
  const drop = () => {
    const { [t.id]: _w, ...wiring } = draft.key.wiring;
    const { [t.id]: _n, ...notes } = draft.key.notes;
    edit({ spec: { tasks: tasks.filter((x) => x.id !== t.id) }, key: { wiring, notes } });
  };
  const person = t.kind === "answer" || t.kind === "review";
  return (
    <li className={card} data-edit-task={t.kind} data-id={t.id}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-[13.5px] font-semibold">
            {k + 1}. {s(`k_${t.kind}`)}
          </h4>
          <p className="text-[12px] text-[var(--color-mute)]">{s(person ? "byYou" : "byRules")}</p>
        </div>
        <div className="flex shrink-0">
          <button type="button" className="btn btn-ghost icon-btn" aria-label={s("up")} title={s("up")} disabled={k === 0} onClick={() => move(-1)}>
            <Icon name="up" size={16} />
          </button>
          <button type="button" className="btn btn-ghost icon-btn" aria-label={s("down")} title={s("down")} disabled={last} onClick={() => move(1)}>
            <Icon name="down" size={16} />
          </button>
          <button type="button" className="btn btn-ghost icon-btn" aria-label={s("drop")} title={s("drop")} onClick={drop}>
            <Icon name="trash" size={16} />
          </button>
        </div>
      </div>
      <Area label={s("taskText")} value={t.text} set={(text) => put(t.id, { text })} rows={2} max={1000} />
      <div className="max-w-32">
        <Num label={s("pts")} value={t.points} set={(v) => put(t.id, { points: Math.min(1000, Math.max(0, +(v ?? 0).toFixed(2))) })} />
      </div>
      {(t.kind === "value" || t.kind === "reading") && <MeasureForm t={t} />}
      {t.kind === "wiring" && <Reference id={t.id} />}
      {t.kind === "parts" && (
        <>
          <Pick label={s("kind")} value={t.part} set={(part) => put(t.id, { part })} of={KINDS.map(([p, en, ar]) => [p, lang === "ar" ? ar : en] as const)} />
          <div className="flex gap-2">
            <Num int label={s("least", { u: "n" })} value={t.min} set={(v) => put(t.id, { min: v })} />
            <Num int label={s("most", { u: "n" })} value={t.max} set={(v) => put(t.id, { max: v })} />
          </div>
        </>
      )}
      <Area label={s("note")} value={draft.key.notes[t.id] ?? ""} set={(n) => edit({ key: { notes: { ...draft.key.notes, [t.id]: n } } })} rows={2} max={4000} />
    </li>
  );
}

/** a new task; one that measures begins with an instrument that is connected on the instructor's bench */
export function newTask(kind: Task["kind"]): Task {
  const b = useBench.getState();
  const base = { id: `t${crypto.randomUUID().slice(0, 8)}`, text: "", points: 1 };
  const inst = INSTS.find((i) => placeOf(b, i)) ?? "dmm";
  const mode = modeOf(b, inst);
  const m: Measure = { where: { by: "inst", inst }, unit: /^dca|^aca/.test(mode) ? "A" : "V", q: inst.startsWith("ch") ? "pp" : /^ac/.test(mode) ? "ac" : "mean" };
  switch (kind) {
    case "value":
      return { ...base, kind, m: readMeasure(m)!, min: null, max: null };
    case "reading":
      return { ...base, kind, m: readMeasure(m)!, tol: 0.05 };
    case "parts":
      return { ...base, kind, part: "R", min: null, max: null };
    default:
      return { ...base, kind };
  }
}
