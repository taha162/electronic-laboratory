/** Texts, drawings and step definitions are complete and refer to things that exist. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EXPERIMENTS } from "../src/lab/experiments";
import { circuitsOf } from "../src/lab/circuits";
import { t, type TKey } from "../src/ui/i18n";

const AR = /[\u0600-\u06ff]/;
const both = (x: { en: string; ar: string } | undefined, where: string) => {
  assert.ok(x && x.en?.trim() && x.ar?.trim(), `${where}: both languages`);
  assert.ok(!AR.test(x!.en), `${where}: English text contains Arabic`);
};

test("experiments: every title, text, expectation and question in both languages", () => {
  for (const e of EXPERIMENTS) {
    both(e.title, e.id);
    both(e.objective, `${e.id} objective`);
    e.questions?.forEach((q, i) => both(q, `${e.id} question ${i}`));
    e.steps.forEach((s, i) => {
      both(s.title, `${e.id}.${i} title`);
      both(s.text, `${e.id}.${i} text`);
      assert.ok(AR.test(s.text.ar), `${e.id}.${i}: Arabic text is Arabic`);
      if (s.expect) both(s.expect, `${e.id}.${i} expect`);
    });
    for (const tb of e.tables) {
      both(tb.title, `${e.id}/${tb.id}`);
      if (tb.colsAr) assert.equal(tb.colsAr.length, tb.cols.length, `${tb.id} columns`);
      if (tb.rowsAr) assert.equal(tb.rowsAr.length, tb.rows.length, `${tb.id} rows`);
    }
  }
});

test("circuit cards cover every step and name existing tables", () => {
  for (const e of EXPERIMENTS) {
    const cards = circuitsOf(e);
    if (!cards.length) continue;
    const seen = new Set(cards.flatMap((c) => c.idx));
    e.steps.forEach((s, i) => assert.ok(seen.has(i), `${e.id}.${i} ${s.title.en} is on no card`));
    for (const c of cards) for (const id of c.tables ?? []) assert.ok(e.tables.some((x) => x.id === id), `${e.id}: table ${id}`);
    for (const x of e.tables) assert.ok(cards.some((c) => c.tables?.includes(x.id)), `${e.id}: table ${x.id} is on no card`);
  }
});

test("interface texts exist in both languages", () => {
  const src = readFileSync(new URL("../src/ui/i18n.ts", import.meta.url), "utf8");
  const keys = [...src.matchAll(/^ {2}(\w+): \{/gm)].map((m) => m[1]);
  assert.ok(keys.length > 80);
  for (const k of keys) for (const l of ["en", "ar"] as const) assert.ok(t(l, k as TKey)?.trim(), `${k} ${l}`);
  for (const c of ["op", "transient", "kcl", "timeout", "crash"]) assert.ok(AR.test(t("ar", `simFail_${c}` as TKey)));
});

test("the first page: its numbers are those of the lab", () => {
  const src = readFileSync(new URL("../src/ui/IntroScreen.tsx", import.meta.url), "utf8");
  const said = Number(/CIRCUITS = (\d+)/.exec(src)?.[1]);
  assert.equal(said, EXPERIMENTS.reduce((n, e) => n + circuitsOf(e).length, 0));
  // "only four connections" of the circuit it begins with
  const ex3 = EXPERIMENTS.find((e) => e.id === "ex3")!;
  const hw = ex3.steps[circuitsOf(ex3).find((c) => c.id === "hw")!.idx[0]];
  assert.equal(hw.wires!.length, 4);
});
