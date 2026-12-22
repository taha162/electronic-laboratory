# Progress

Current phase: **P2 – live schematic, voltage X-ray, current flow.** Implemented and tested locally; waiting for approval. P1 is merged. Phases P3–P6 are not started.

| Phase | State |
| --- | --- |
| P1 simulator audit | done, merged, checked on the live site |
| P2 schematic, X-ray, current | done on the feature branch, not merged |
| P3 thermal, instruments, sources, modes | not started |
| P4 experiment workflow, charts, reports, workspace | not started |
| P5 fault hunt, guide, onboarding | not started |
| P6 offline, visual pass, final accessibility | not started |

## P2: completed

**Schematic (section 3)**
- A schematic beside the bench shows the circuit that is really wired. Each board has a fixed layout made by hand; the student's cords are drawn on it from the netlist.
- Moving a cord, part, probe, generator setting or board updates it. Values of the old wiring are hidden until the new solution is there.
- A selection is shared: tap a component, point or cord in one view and it is marked in both. A card gives its voltages, currents, power and state.
- *Inspect* makes a tap on the bench read instead of wire. *Path to…* shows how two places are joined, or says that they are not.
- Open parts, unconnected pins, shorted parts, polarity, ground and floating points are drawn and named as such.

**Voltage X-ray (section 4)**
- Every point is coloured by its voltage against the trainer's ground, with number, unit and legend. Ground is green; a floating point is grey, dashed and has no value.
- RMS is the default for varying circuits, with the DC mean or a slowed-down instant as options. The quantity and the slow-down factor are on the screen.

**Current (section 5)**
- Conventional current in cords, printed lines and components, from the branch currents of the solution. Direction appears only for the mean and the instant.
- Line width and arrow speed suggest more or less; the number is the value, and the notes say so. Electron drift is explained.
- Open branches show no current and are labelled as open.

**All three**
- A table lists the same values for people who cannot use the colours. With reduced motion nothing runs by itself.
- Arabic and English; desktop, tablet, phone upright and on its side.

### Errors corrected in P2

| Before | Now |
| --- | --- |
| Averages covered a window that was not whole periods: the X-ray showed 3.87 V in Exp. 3.1 where the multimeter reads 3.71 V | averages over whole periods; X-ray and multimeter agree |
| Circuits without a ground showed arbitrary voltages (up to ±297 mV in Exp. 1.1 and 4.1) | "floating", no value |
| In Arabic the readings stayed on the right, over the panel | they stand on the free side |
| On tablets the generator's label covered the wire colours | it stands above the bar |

The accepted readings of the 58 steps did not change in P2.

### Test results of P2

| Check | Result |
| --- | --- |
| Type check, production build | pass |
| `npm test` | 317 / 317, none skipped (P1: 181) |
| `npm run test:sim`, `npm run test:boards`, `scripts/exp-test.ts` | pass |
| `npm run test:browser` | 145 / 145 (P1: 110) |

- `tests/analysis.test.ts`: current law at every point with the currents that are shown, agreement with the instruments, floating circuits, paths, in all 58 steps.
- `tests/schematic.test.ts`: the drawing is read back as geometry and compared with the netlist, for all 58 steps and for random wirings on every board. A separate run over 1600 random wirings found no false joint and no missing one.
- `npm run test:browser`: selection in both views, path, Inspect, RMS / mean / instant, currents equal to the two multimeters, no leftovers after a removed cord or another board, a third of the steps per language checked for size, names and overflow, reduced motion, phone on its side.
- Knob or cord to the next painted frame, 90th percentile, CPU slowed 4×: 33 / 47 ms with the views off, 40 / 69 ms with all of them on. An emulation, not a phone.

## Live site

https://eleclab.vercel.app runs P1. `npm run test:browser` against it passed completely on 2026-12-22 (Chromium, desktop and emulated iPhone 13). It does **not** contain P2.

## Not verified

- The deployed site with P2: it is not merged or deployed.
- A real iPhone or Safari/WebKit, and a screen reader.
- Agreement with the physical bench: no measurements of the real boards were available.

## Known limitations

- One of the 400 random test networks of the solver has no solution found; it is reported as such, not as a reading.
- How two parallel cords share a current is assumed (0.05 Ω per cord); the screen says so.
- The relay's contacts are not simulated. Parts that are only printed on the boards are left out of the schematic.
- With very many cords a line that finds no free way is drawn straight and dashed across the others.
- Numbers on the bench are small until it is zoomed in. The schematic, the table and the card show them larger.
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
- Schematic, X-ray, current and tables share one analysis of the last solution. Nothing is simulated twice.
- RMS means the whole signal, DC included. The multimeters' AC ranges read the AC part only; the card shows both.
- The slowed-down instant and the arrows run on one clock with at most 12 steps per second, fewer on a slow device.
- After a knob or cord change the bench is painted first and the drawings just after it.

## Requirements skipped or reduced

| Requirement | Reason | Needed to implement |
| --- | --- | --- |
| Verify P2 on the live site (28) | not deployed without approval | after deployment: `LAB_URL=https://eleclab.vercel.app/ npm run test:browser` |
| Real current shares of parallel cords (5) | the solver joins cords without resistance | contact and cord resistances measured on the bench |
| Published supply limits and part ratings (reference material) | not found | K&H service data, or measuring the bench |
| Reverse breakdown of ordinary diodes and junctions (7) | outside the experiments' normal range | breakdown parameters per part |
| Junction capacitance and temperature (7) | no experiment in the manual depends on them | charge model, thermal model (P3) |
| 44 px bench sockets at every zoom | the whole bench would not fit | nearest-socket picking is used instead; a chooser for close sockets |

---

## P1: completed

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

### Results that changed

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

### Test results of P1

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
