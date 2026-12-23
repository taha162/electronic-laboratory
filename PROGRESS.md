# Progress

Current phase: **P4 – experiment workflow, theory, charts, reports, workspace, saving.** Implemented and tested locally; waiting for approval. P1, P2 and P3 are merged. Phases P5 and P6 are not started.

| Phase | State |
| --- | --- |
| P1 simulator audit | done, merged, checked on the live site |
| P2 schematic, X-ray, current | done, merged, checked on the live site |
| P3 thermal, instruments, sources, modes | done, merged, checked on the live site |
| P4 experiment workflow, charts, reports, workspace | done on the feature branch, not merged |
| P5 fault hunt, guide, onboarding | not started |
| P6 offline, visual pass, final accessibility | not started |

## P4: completed

**Workflow and workspace (sections 13, 19)**
- Each of the 8 experiments has one panel with seven stages: Goal, Predict, Build, Measure, Analyze, Explain, Report. Stage, circuit and step are kept per experiment and survive a reload.
- Goal: purpose, theory, equations, what to look for, safety, and the circuits with their progress.
- Predict is optional. Predictions are stored apart from results. Theory of a circuit stays hidden until they are kept or skipped; one made after a result is marked late.
- Build: wrong wirings are possible. The wiring shown by *Show me* is noted and appears in the report. What to expect is hidden until asked for.
- Measure: a tapped cell offers the readings that fit its unit, a calculation, or the theoretical value in rows meant for it. Each value keeps its origin: instrument, typed, calculated, theory. The wiring is stored with the reading. Waveforms can be recorded.
- An experiment is complete only when the student says so. Until everything is there, it says that items are open. One without any result cannot be finished.
- On an upright phone the panel stands low while measuring, so the bench stays in view.

**Theory beside measurement (section 14)**
- Every comparable cell and 56 derived quantities: equation, values used, ideal value, tolerance, uncertainty, difference, reasons. Rules: [docs/SIMULATOR.md](docs/SIMULATOR.md#theory-beside-the-measurements).

**Charts (section 15)**
- Characteristics, load lines, output families, gain and phase, waveforms, output against input, and comparisons across circuits. Each experiment has its own.
- Points are read by touch, mouse or arrow keys. Every chart has a table of its values and a CSV export.

**Report (section 16)**
- University layout in Arabic or English with diagrams, the wiring as it was, settings, tables, comparisons, plots, error analysis, answers, discussion, conclusion and a list of what is open. It prints on A4 and saves as PDF through the browser; the data export as CSV.
- Name, group, partners and date appear only if written. The report says that the readings come from a simulated bench.

**Saving (section 20)**
- Save format 2 with migration of format 1. A file exported by P3 and the browser storage of P3 are part of the tests.
- The panel shows whether the present work is saved and what each save restores. Opening a save first keeps a copy of unsaved work. Success is reported only after the browser has stored it.
- A damaged, empty or newer file is refused with a reason and changes nothing. Deleting and starting again ask first.

### Behaviour that changed in P4

The solver, the boards and the 58 steps are unchanged, and so are their accepted readings.

| Before | Now | Why |
| --- | --- | --- |
| Circuit cards led to one page with steps, tables and a small plot | seven stages | section 13 |
| The expected result stood under every step | hidden until asked for | section 13, no answers too early |
| One general plot of two columns | plots made for each experiment | section 15 |
| A reading was entered without regard to the column | converted to the column's unit, or not offered | a voltage cannot land in a current column |
| Sweep tables were headed 0.5, 1, 1.5 … | V_DS = 0.5 V … | the header had no quantity |
| Loading a save discarded unsaved work | an automatic copy is kept (the last four) | section 20 |
| All panels were part of the first load | the experiment and saves panels load after the bench | speed |

### Test results of P4

| Check | Result |
| --- | --- |
| Type check, production build | pass |
| `npm test` | 392 / 392, none skipped (P3: 352) |
| `npm run test:sim`, `npm run test:boards`, `scripts/exp-test.ts` | pass |
| `npm run test:browser` | 324 / 324 (P3: 205) |

- `tests/labs-*.test.ts`: a scripted student does all 8 experiments in both modes on the simulated bench and fills every table. No comparison with theory comes out as different; those too small for the instrument say so.
- `tests/study.test.ts`: texts in both languages, a prediction with an answer for every circuit, zero and missing values, late predictions, completion, empty reports, charts, CSV.
- `tests/work.test.ts`: units, origins, migration of P3 files and storage, refused files, automatic copies, full storage.
- `npm run test:browser`: a whole experiment from goal to report, in English on a desktop and in both languages on a phone, with reload, PDF, saves and files.
- CPU slowed 4×, 90th percentile to the next painted frame: knob / cord 30 / 43 ms with the views off, 50 / 69 ms with all of them on; a typed value and another stage 43 and 59 ms. A direct comparison with the P3 build showed no difference for knobs and cords. An emulation, not a phone.
- First load of the page: 247 kB (P3: 254 kB).

---

## P3: completed

**Heat (section 6)**
- Each part warms up with its calculated power, settles, and cools when the power goes. Four levels: normal, elevated, excessive, failed. No power, no heat.
- A failed part is open until it is replaced; the new one is cold. The heat page gives power, rating, time to failure and the reason.
- An estimated temperature appears only for parts with a published thermal figure. The acceleration factor is on the screen.

**Multimeters (section 8)**
- Ranges, accuracy and fuse from the MT-1232 manual. A short through the ammeter blows the 400 mA fuse; the meter then reads zero and says why.
- *Instruments → Meters* explains a reading from the solved circuit: missing or reversed leads, voltmeter in series, ammeter across a part or a source, resistance in a live circuit, parallel paths, OL, AC on a DC range. It also gives what an ideal meter would read (DC).

**Oscilloscope (section 9)**
- Without a probe or a trigger there is no trace and no measurement, instead of 0 V. The screen and a note give the reason.
- 1X and 10X probes load the circuit as they should. A signal beyond the screen is reported. Voltage cursors read both channels.

**Sources (section 10)**
- A page lists each source: set value, value at its sockets, current, and off / open / normal / current limit. The state is the solver's own.
- The generator can also be set in numbers.

**Modes (section 11)**
- One table of 16 effects, in the app and in [docs/SIMULATOR.md](docs/SIMULATOR.md#teaching-and-real-lab-modes).
- Switching keeps wiring, settings and results. Each result stores its mode; those from Real Lab are marked *R*.

### Results and behaviour that changed in P3

All 58 steps keep their accepted readings in Teaching mode, the default.

| Before | Now | Why |
| --- | --- | --- |
| A part burned after 2.5 s above 2.5 × its rating | when its heat reaches 2.5 × the rated rise | heat builds up and cools |
| Ratings of 1N4148, 2N3904, 2SK30A: 0.5 W, 0.6 W, 0.4 W | 0.43 W, 0.625 W, 0.1 W | data sheets |
| AC voltage had a 400 mV range; up to 1000 V | lowest range 4 V; up to 600 V | manual |
| An ammeter across a supply showed OL and nothing happened | the fuse blows | manual |
| Normal trigger without a crossing drew a free-running trace | no trace, "waiting for trigger" | as on the instrument |
| A channel without a probe showed 0.00 Vpp | `----`, "no probe" | not a measurement |
| Decorative noise on every trace | none in Teaching; modelled and measured in Real Lab | trace and measurement agree |
| On tablets panels covered the top bar's second row | they start below it | layout |

### Test results of P3

| Check | Result |
| --- | --- |
| Type check, production build | pass |
| `npm test` | 352 / 352, none skipped (P2: 317) |
| `npm run test:sim`, `npm run test:boards`, `scripts/exp-test.ts` | pass |
| `npm run test:browser` | 205 / 205 (P2: 145) |

- `tests/thermal.test.ts`: build-up, cooling, zero power, levels, both speeds, failure at the predicted time, replacement, fuse, and no overload in any of the 58 steps.
- `tests/modes.test.ts`: tolerances and meter limits, all 58 steps solved in Real Lab, results and wiring kept across modes, old and new saves, explanations of right and wrong wirings and no false complaint in the 58 steps, generator loading, current limit, probes, trigger, clipping, noise.
- `npm run test:browser`: the four pages in English on a desktop and in Arabic on a phone, with fuse, short circuit, mode change, trigger, overheating and replacement.
- Knob or cord to the next painted frame, 90th percentile, CPU slowed 4×: 29 / 50 ms with the views off, 58 / 46 ms with all of them on. An emulation, not a phone.
- First load of the page: 254 kB (P2: 237 kB). The instruments panel is fetched after the bench.

---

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

https://eleclab.vercel.app runs P3. `npm run test:browser` of P3 against it passed completely on 2026-12-23 (Chromium, desktop and emulated iPhone 13). It does **not** contain P4.

## Not verified

- The deployed site with P4: it is not merged or deployed.
- Printing from a real iPhone. The PDF was made and looked at in Chromium.
- A real iPhone or Safari/WebKit, and a screen reader.
- Agreement with the physical bench: no measurements of the real boards were available. Real Lab mode is an example of a real bench, not a copy of this one.

## Known limitations

- One of the 400 random test networks of the solver has no solution found; it is reported as such, not as a reading.
- How two parallel cords share a current is assumed (0.05 Ω per cord); the screen says so.
- The relay's contacts are not simulated. Parts that are only printed on the boards are left out of the schematic.
- With very many cords a line that finds no free way is drawn straight and dashed across the others.
- Numbers on the bench are small until it is zoomed in. The schematic, the table and the card show them larger.
- Thermal time constants, the failure point, tolerances and the scope's noise are assumed.
- Theory uses typical values where the fitted part is unknown (β, 2SK30A). Its ranges are therefore wide and are listed as assumed.
- A waveform is stored with at most 281 points per channel, with the screen's extremes kept.
- One wiring is stored per step: the last one a reading was taken on.
- Guided questions were written for this app. They are marked as such beside the questions of the sheet.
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
- Loading and burden stay on in Teaching mode: switching them off would hide why a wrong connection reads wrong.
- Deviations in Real Lab are fixed by the part's name, so a measurement can be repeated.
- Formulas for the comparison are separate from the simulator, so that one can show an error in the other.
- A prediction within 25 % counts as matching; the table's own values are judged by tolerance.
- Theory is hidden per circuit, not per experiment: a finished circuit can be analysed while others are open.
- The student's name is not part of an exported save, so files can be passed on.
- The mode does not take part in undo. A saved experiment restores its own.
- The scope's GND coupling stays as a teaching aid although the FNIRSI has only AC and DC.
- Schematic, X-ray, current and tables share one analysis of the last solution. Nothing is simulated twice.
- RMS means the whole signal, DC included. The multimeters' AC ranges read the AC part only; the card shows both.
- The slowed-down instant and the arrows run on one clock with at most 12 steps per second, fewer on a slow device.
- After a knob or cord change the bench is painted first and the drawings just after it.

## Requirements skipped or reduced

| Requirement | Reason | Needed to implement |
| --- | --- | --- |
| Verify P4 on the live site (28) | not deployed without approval | after deployment: `LAB_URL=https://eleclab.vercel.app/ npm run test:browser` |
| A PDF file without the print dialog (16) | Arabic shaping and vector plots in a PDF need a large library; the browser's own *Save as PDF* does both | a PDF library with an embedded Arabic font, or a server |
| Editing or annotating the report itself (16) | the report shows the recorded work; it is changed in the stages | – |
| Discussion text for ordinary results (16) | only the student may write it; the app lists possible reasons for differences | – |
| Tables of words, such as "type" and "condition" (14) | not comparable with a formula | – |
| Real current shares of parallel cords (5) | the solver joins cords without resistance | contact and cord resistances measured on the bench |
| Published supply limits and part ratings (reference material) | not found | K&H service data, or measuring the bench |
| Reverse breakdown of ordinary diodes and junctions (7) | outside the experiments' normal range | breakdown parameters per part |
| Junction capacitance; heat changing a part's behaviour (6, 7) | no experiment in the manual depends on them | charge model, temperature coefficients per part |
| Aliasing of the oscilloscope (9) | the record is computed, not sampled | resampling at the instrument's rate per time base |
| Ideal-meter comparison for AC (8) | needs a second transient run per reading | a second run in the worker, on request |
| 40 MΩ of the meter's 400 mV range, separate 10 A socket (8) | range-dependent loading; the socket is not used in the manual | range feedback into the netlist; a third meter lead position |
| Generator offset (10) | the trainer has no offset control | – |
| Current limit of the generator beyond its 50 Ω, heat of the supplies (10) | no figures found | K&H service data |
| Published data of LED, Zener, C1815, KL-23002 loads (6) | not found | data sheets of the fitted parts |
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
