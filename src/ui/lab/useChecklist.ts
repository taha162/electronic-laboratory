"use client";
/** The checklist of the open step as it stands on the bench, and the place on the bench that belongs to its present line. */
import { useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { useBench } from "@/store/bench";
import { checklist, startsReached, type Task } from "@/lab/checklist";
import { circuitsOf } from "@/lab/circuits";
import { checkStep } from "@/lab/experimentActions";
import { effectiveStep, EXPERIMENT_BY_ID } from "@/lab/experiments";
import { seen } from "@/lab/record";
import { useSim } from "@/lab/simController";
import { useUi } from "../uiState";
import { usePhone } from "../usePhone";

interface Follow {
  /** the step this belongs to */
  key: string;
  /** the line the student chose; null = the first open one */
  picked: string | null;
  /** the student is being led from line to line on the bench */
  on: boolean;
  reached: Set<string>;
  /** how many lines of the open step are not in place yet */
  left: number | null;
}
export const useFollow = create<Follow>(() => ({ key: "", picked: null, on: false, reached: new Set(), left: null }));

export interface List {
  tasks: Task[];
  /** the present line, -1 when everything is in place */
  at: number;
  left: number;
  go(i: number): void;
}

export function useChecklist(id: string, step: number): List {
  const exp = EXPERIMENT_BY_ID[id];
  const key = `${id}/${step}`;
  const eff = useMemo(() => effectiveStep(exp, step), [exp, step]);
  const s = useBench(useShallow((b) => ({ wires: b.wires, leads: b.leads, parts: b.customParts, module: b.moduleId, m1: b.dmmMode, m2: b.dmm2Mode, burnt: b.damaged, fuses: b.fuses, knobs: b.knobs, lang: b.lang })));
  const beyond = useSim((x) => Math.abs(x.readings.dvm.v) >= 9.995);
  const f = useFollow();
  const mine = f.key === key;
  // the wiring is compared only when it changes, not while a knob is turned
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const found = useMemo(() => checkStep(eff.module ?? exp.module, eff), [eff, s.wires, s.leads, s.parts, s.module, s.m1, s.m2, s.burnt, s.fuses, s.lang]);
  const circuit = useMemo(() => circuitsOf(exp).find((c) => c.idx.includes(step)), [exp, step]);
  // once something has been measured the controls are where the table sent them
  const read = useBench((b) => (b.results, b.work, !!circuit && seen(id, circuit.id)));
  const tasks = useMemo(
    () => checklist(exp, step, eff, useBench.getState(), beyond ? 10 : 0, read ? new Set(Object.keys(eff.knobs ?? {})) : mine ? f.reached : new Set(), found),
    [exp, step, eff, found, s.knobs, beyond, mine, f.reached, read],
  );
  useEffect(() => {
    const now = startsReached(eff, s.knobs);
    const g = useFollow.getState();
    const old = g.key === key ? g.reached : new Set<string>();
    if (g.key !== key) useFollow.setState({ key, picked: null, on: false, reached: new Set(now) });
    else if (now.some((k) => !old.has(k))) useFollow.setState({ reached: new Set([...old, ...now]) });
  }, [key, eff, s.knobs]);
  const chosen = mine && f.picked ? tasks.findIndex((t) => t.id === f.picked) : -1;
  const at = chosen >= 0 ? chosen : tasks.findIndex((t) => !t.done);
  const left = tasks.filter((t) => !t.done).length;
  useEffect(() => useFollow.setState({ left }), [left]);
  return { tasks, at, left, go: (i) => useFollow.setState({ key, picked: tasks[i]?.id ?? null, on: true }) };
}

/** marks on the place of the present line; while connecting (`lead`) and on a phone the bench comes to it, large enough for a finger */
export function useFollowBench({ tasks, at }: List, lead: boolean) {
  const { phone } = usePhone();
  const zoom = phone || lead;
  const guide = useUi((s) => s.guide);
  const on = useFollow((s) => s.on) || lead;
  const pending = useBench((s) => s.pending);
  const held = useBench((s) => s.heldLead);
  const legs = useBench((s) => s.placing?.pins.length ?? 0);
  const t = on && !guide ? tasks[at] : undefined;
  // the end that the hand goes to next
  const focus = !t ? 0 : t.kind === "wire" ? (pending === t.pair![0] ? 1 : 0) : t.kind === "lead" ? (held === t.pair![0] ? 1 : 0) : t.kind === "part" ? Math.min(legs, t.at.length - 1) : 0;
  // a line that has just been done lets the next open one come up; one looked at again stays
  const was = useRef<{ id: string; done: boolean } | null>(null);
  useEffect(() => {
    const w = was.current;
    was.current = t ? { id: t.id, done: t.done } : null;
    if (w && !w.done && t?.id === w.id && t.done) useFollow.setState({ picked: null });
    // everything is in place: the whole bench is what is needed now
    if (w && at < 0 && zoom && !guide) useUi.getState().view("seat");
  }, [t?.id, t?.done, at, zoom, guide]);
  // beside a wide page the bench comes close only while connecting: after it the whole of it is back
  useEffect(() => {
    if (!lead || phone) return;
    return () => void (useUi.getState().guide || useUi.getState().view("seat"));
  }, [lead, phone]);
  const where = t?.at.join("|") ?? "";
  useEffect(() => {
    if (guide) return;
    useUi.setState({ mark: t && where ? { sels: t.pair ? [] : where.split("|"), pair: t.pair ?? null, ghost: false } : null });
    if (t && where) useUi.setState({ follow: { at: where.split("|"), focus, zoom, t: Date.now() } });
  }, [where, focus, guide, zoom]);
  useEffect(() => () => void (useUi.getState().guide || useUi.setState({ mark: null })), []);
}
