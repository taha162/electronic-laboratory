/** The reader of free text fills in the form, in both languages, and never more than was said. */
import test from "node:test";
import assert from "node:assert/strict";
import { readText } from "../src/design/understand";
import { fieldsOf, readSpec } from "../src/design/spec";

const cases: [string, string | null, Record<string, number | string>, string[]?][] = [
  ["Voltage divider from 12 V to 5 V for a 10 kΩ load", "divider", { vs: 12, vo: 5, rl: 10e3 }],
  ["مقسم جهد من ١٢ فولت إلى ٥ فولت لحمل ١٠ كيلو أوم", "divider", { vs: 12, vo: 5, rl: 10e3 }],
  ["divider 3.3V 5V no load, within 2 %", "divider", { vs: 5, vo: 3.3, rl: 0, tol: 0.02 }],
  ["red LED on 9 V at 15 mA", "led", { vs: 9, i: 15e-3, led: "LED_RED" }],
  ["ليد أخضر من 5 فولت بتيار 8 ملي أمبير", "led", { vs: 5, i: 8e-3, led: "LED_GRN" }],
  ["low-pass filter, 1.5 kHz", "lowpass", { fc: 1500 }],
  ["مرشح ترددات عالية تردد القطع 300 هرتز", "highpass", { fc: 300 }],
  ["Zener regulator, supply 12 V ± 10 %, output 5.1 V, load 10 mA", "zener", { vs: 12, vary: 0.1, vo: 5.1, i: 10e-3 }],
  ["مقوم جسري بتيار حمل 20 ملي أمبير وتموج 0.5 فولت", "bridge", { i: 20e-3, rip: 0.5 }],
  ["half-wave rectifier 9 V, 10 mA", "half", { ac: "9", i: 10e-3 }],
  ["amplifier with a gain of 50 on 12 V, load 10k, 2SC1815", "ce", { gain: 50, vs: 12, rl: 10e3, q: "C1815" }],
  ["مضخم كسب 20 تغذية 12 فولت حمل 47 كيلو", "ce", { gain: 20, vs: 12, rl: 47e3 }],
  ["transistor switch with a 2N3904 for a yellow LED, supply 12 V, control 5 V", "switch", { vs: 12, von: 5, led: "LED_YEL", q: "2N3904" }],
  ["radio for 100 MHz", null, {}, ["100"]],
  ["", null, {}],
  ["LED 9 V 15 mA 33 kHz", "led", { vs: 9, i: 15e-3 }, ["33 khz"]],
];
for (const [text, kind, form, left] of cases)
  test(`reads: ${text || "(nothing)"}`, () => {
    const r = readText(text);
    assert.equal(r.kind, kind);
    assert.deepEqual(r.form, form);
    assert.deepEqual(r.left, left ?? []);
  });

test("whatever is typed, the form it fills in is checked like any other", () => {
  for (const s of ["LED 9000 V 15 A", "divider -5 V", "zener 1e99 v", "'; drop table", "٪٪٪ 5", "led ".repeat(400), "gain gain 7 7 7 7 7"]) {
    const r = readText(s);
    if (!r.kind) continue;
    const known = new Set(fieldsOf(r.kind).map((f) => f.id));
    assert.ok(Object.keys(r.form).every((k) => known.has(k)));
    readSpec(r.kind, r.form);
  }
  assert.ok(readSpec("led", readText("LED 9000 V 15 A").form).faults.length === 2);
});
