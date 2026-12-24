/** A live reading that belongs in exactly one empty cell is offered as one Save button; checked against the careful student of tests/lib/student.ts. */
import "./lib/storage";
import test from "node:test";
import assert from "node:assert/strict";
import { useBench } from "../src/store/bench";
import { checklist } from "../src/lab/checklist";
import { effectiveStep, EXPERIMENT_BY_ID } from "../src/lab/experiments";
import { offers } from "../src/lab/offers";
import { instrumentReadings } from "../src/lab/readings";
import { LABS, watchWrites } from "./lib/student";

const st = () => useBench.getState();
const empty = () => "";
function now(ex: string, raw: (t: string, r: number, c: number) => string = empty) {
  const e = EXPERIMENT_BY_ID[ex],
    i = st().step,
    eff = effectiveStep(e, i);
  const { list } = instrumentReadings();
  const dvm = list.find((q) => q.from === "dvm");
  // a control has been turned on from its starting position on purpose
  return offers(ex, i, st(), checklist(e, i, eff, st(), Math.abs(dvm?.value ?? 0), new Set(Object.keys(eff.knobs ?? {}))), list, raw);
}

/**
 * cells of which the bench does not say the row, or which another way of connecting fills: they are chosen by hand.
 * The cascade's input and output each stand in two rows of Table 3.
 */
const BY_HAND = /^(t40|t41\/\d\/[346]|t41\/[05]|t42pnp\/\d\/[346]|t42pnp\/[05]|t51\/[24]|t51\/\d\/4|t61\/0\/1|t62\/\d\/0|t63\/[012])/;

for (const ex of Object.keys(LABS))
  test(`${ex}: every offer is the cell a careful student writes in, and none is missing where the bench says it`, () => {
    st().setLang("en");
    st().clearWork(ex, "");
    const wrong: string[] = [],
      missing: string[] = [];
    let ok = 0;
    watchWrites((e, table, r, c, x) => {
      const id = `${table}/${r}/${c}`;
      // the student sets the meter back before writing: what it shows now is another reading
      if (instrumentReadings().list.find((q) => q.from === x.from)?.text !== x.text || /^t4(1|2pnp)\/\d\/[346]$/.test(id)) return;
      const o = now(e).find((q) => q.q.from === x.from);
      // I_DSS is also the last value of the curve at V_GS = 0
      if (id === "t72/0/0" && st().step === 1) return void assert.deepEqual([o?.table, o?.r, o?.c], ["t71", 0, 9]);
      // two digits cannot show 0.175 V: the display says 0.18, which is the next row
      if (id.startsWith("t12g/2/")) return void assert.equal(o?.r, 3);
      if (o && `${o.table}/${o.r}/${o.c}` !== id) wrong.push(`${id} was offered as ${o.table}/${o.r}/${o.c}`);
      else if (o) ok++;
      else if (!BY_HAND.test(id)) missing.push(id);
    });
    LABS[ex]("teach");
    watchWrites(null);
    assert.deepEqual({ wrong, missing }, { wrong: [], missing: [] });
    if (Object.keys(EXPERIMENT_BY_ID[ex].tables).length) assert.ok(ok > 0, "nothing was offered at all");
  });
