"use client";
import { useBench } from "@/store/bench";
import { circuitsOf } from "@/lab/circuits";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { firstStage } from "@/lab/record";
import type { Stage } from "@/lab/work";
import { enterExperiment } from "./address";
import type { Circuit } from "./lab/stages";
import { useUi } from "./uiState";

const st = () => useBench.getState();

/** a circuit is taken up at its first unfinished stage */
export function openCircuit(id: string, c: Circuit, to: Stage = firstStage(id, c.id)) {
  st().setWork(id, () => ({ circuit: c.id, stage: to }));
  if (!c.idx.includes(st().step) && c.idx.length) st().setStep(c.idx[0]);
}
export function openExperiment(id: string) {
  enterExperiment(id);
  // taken up for the first time, it opens at its first circuit
  if (!st().work[id]?.circuit) openCircuit(id, circuitsOf(EXPERIMENT_BY_ID[id])[0]);
  if (st().panel !== "experiment") st().setPanel("experiment");
  useUi.setState({ expList: false });
}
/** the circuit the first page ends with */
export function openHalfWave() {
  openExperiment("ex3");
  openCircuit("ex3", circuitsOf(EXPERIMENT_BY_ID.ex3)[0]);
}
