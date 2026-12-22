# Progress

Current phase: **P1 – simulator audit, baseline, regression tests, bug fixes.** Implemented and tested locally; waiting for approval. Phases P2–P6 are not started.

## Completed in P1

Baseline of all 58 steps recorded before any change (`tests/baseline/p1-before.json`, commit 572d6b1).

**Simulator**
- A solution is accepted only if Kirchhoff's current law holds at every node. Before, 10 of 400 random networks were accepted with errors up to 11 µA.
- Supplies in overload are true constant-current sources. Before, the limit was a resistor and some overloads gave the wrong voltage.
- Waveforms run until they really repeat; if they do not within the budget, the screen says so.
- The jump and the first peak after a square-wave edge are resolved.
- Failed runs return no data, with a reason; a time budget stops runaway circuits.

**Instruments**
- A meter with one lead in the air reads 0. Before, it read 11.999 V.
- Diode test with open leads shows OL. Before, it showed 0.000, like a short.
- No "-0.0"; the multimeter shows the computed value without a random last digit.
- After a failure every instrument goes blank, with a card and *Try again*. Before, old readings stayed and phones showed nothing; a stopped worker blocked the app.
- Multimeter digits are no longer cut off in Arabic.

**Bench and saves**
- Undo across a board change restores the board with its own wiring. Before, cords landed on the wrong board.
- Loading a save, resetting and changing the board can be undone. A save keeps its step.
- Damaged save files are refused. Before, one could disable the saves panel for good. Full storage no longer breaks actions.
- "Show me" uses working parts; the wiring check names burnt ones.
- A recovery screen replaces a blank page after an unexpected error.

**Interface**
- On phones the scope's control panel opened half off the screen: fixed, and it scrolls.
- The knob sheet is centred in Arabic; messages no longer cover it; supply names keep their order in Arabic text.
- Controls are at least 44 px on touch screens; unnamed buttons have names; remaining English texts of the scope panel are translated.
- The scope and multimeter repaint only when something changes.

## Results that changed

All other values of the 58 steps are within 0.2 % of the original baseline. The new values are in `tests/baseline/accepted.json`.

| Step | Value | Before → after | Why |
| --- | --- | --- | --- |
| ex2.16 | CH2 / DMM mean | 2.749 → 2.757 V | capacitor was not fully charged |
| ex2.18 | CH2 / DMM max | 5.822 → 5.838 V | peak after the edge resolved |
| ex2.19 | CH2 / DMM min | −5.856 → −5.838 V | settled, edge resolved |
| ex5.1 | CH2 min | 3.864 → 3.883 V | bias was not fully settled |
| rc.0 | CH2 mean, max | 0.0041 → 0.0000 V, 0.626 → 0.609 V | edge timing |
| rc.1 | CH2 peak | 4.82 → 4.94 V | first peak was missed |
| rc.2 | CH2 peak | 4.31 → 4.43 V | first peak was missed |

Each new value agrees within 1 % of the peak with a run at a quarter of the time step after a longer settling time.

## Test results

| Check | Before | After |
| --- | --- | --- |
| Type check | 0 errors | 0 errors |
| Production build | passes, 94.2 kB / 197 kB first load | passes, 97.4 kB / 200 kB |
| `npm run test:sim` | 19 / 19 | 19 / 19 |
| `scripts/exp-test.ts`, `npm run test:boards` | pass | pass |
| `npm test` | – | 181 / 181, none skipped |
| `npm run test:browser` | – | 110 / 110 |

- `npm test`: formulas, an independent reference solver, all 58 steps, every step with each cord or lead removed, extra shorts, knobs at their ends and power off, instruments, bench state, saves, texts.
- `npm run test:browser`: the local production build in Chromium, 1440 × 900 and an emulated iPhone 13. All steps are done with *Show me* and *Check my wiring* on both.
- Response to a knob or cord (90th percentile, CPU slowed 4×): 110 / 103 ms before, 30 / 35 ms after. An emulation, not a phone.

## Live site

https://eleclab.vercel.app was tested on 2026-12-22 in Chromium (desktop and emulated iPhone 13). It runs the version **before** these changes.
- All 58 steps: *Show me* and the wiring check work, 145 signals agree within 1 % with `p1-before.json`, no console errors.
- It has two of the defects fixed here: a multimeter with one lead reads 12.00 V, and the scope panel runs off the screen.

## Not verified

- The deployed site **with** these changes: they are not merged or deployed.
- A real iPhone or Safari/WebKit, and a screen reader.
- Agreement with the physical bench: no measurements of the real boards were available.

## Known limitations

- One of the 400 random test networks has no solution found; it is reported as such, not as a reading.
- Model simplifications and assumed values: [docs/SIMULATOR.md](docs/SIMULATOR.md).
- Sockets are smaller than 44 px when the whole bench is in view. A tap picks the nearest socket, and zooming enlarges them.

## Differences found in the lab sheets

- Exp. 1: a 10 V Zener on a 12 V supply cannot show the table's 11–14 V rows; the LED rows 2.0–4.0 V are not reachable either; reverse currents are mostly the voltmeter's own current.
- Exp. 3: the text says "block c of KL-23001", the equipment list says KL-23002, which is correct.
- Exp. 6: the sheet's C3 47 µF is C2 22 µF on the board.

## Decisions

- Work stays on a feature branch. Merging, deploying and the next phase need approval.
- Reference checks use independent code with the same part parameters; parameters are not tuned to make a test pass.
- The multimeter's random last digit was removed: a display must equal the captured reading.
- The scope's trace noise stays as decoration, but no longer repaints by itself.

## Requirements skipped or reduced

| Requirement | Reason | Needed to implement |
| --- | --- | --- |
| Verify the new version on the live site (28) | not deployed without approval | after deployment: `LAB_URL=https://eleclab.vercel.app/ npm run test:browser` |
| Published supply limits and part ratings (reference material) | not found | K&H service data, or measuring the bench |
| Reverse breakdown of ordinary diodes and junctions (7) | outside the experiments' normal range | breakdown parameters per part |
| Junction capacitance and temperature (7) | no experiment in the manual depends on them | charge model, thermal model (P3) |
| 44 px bench sockets at every zoom | the whole bench would not fit | nearest-socket picking is used instead; a chooser for close sockets |
