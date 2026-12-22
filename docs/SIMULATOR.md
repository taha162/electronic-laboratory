# The simulator: models, tolerances, assumptions

Every reading on the bench comes from solving the circuit that is wired on it. This file says how, how closely it is checked, and what it leaves out.

## Method

* `src/lab/netlist.ts` turns sockets, cords, clips, leads, printed traces and parts into nodes and elements. Only parts connected to what is measured or powered are solved.
* `src/sim/solver.ts` is a modified nodal analysis solver. Nonlinear parts are solved with Newton-Raphson and junction limiting. The operating point falls back to gmin stepping, then source stepping.
* Transients use the trapezoidal rule, with backward Euler after every square-wave edge. A step that starts on an edge is split just after it, so the jump and its peak are resolved. The step divides each half period exactly.
* A periodic circuit runs until two windows agree (0.1 % of the signal or 20 µV) or a step budget runs out. In the second case the screen says that the circuit has not settled.
* **A solution counts only if Kirchhoff's current law holds.** The current of every element is computed from its own equation, separately from the matrix, and summed at each node. The residual must stay below 1 nA or one millionth of the largest branch current, whichever is larger.
* A run without a valid solution returns no data: the instruments go blank and a card gives the reason and a *Try again* button.

## The views built on the solution

The schematic, the X-ray, the current view, the tables and the inspector do not calculate a circuit of their own. They read the last solution through `src/lab/analysis.ts`.

* **Branch currents** come from the same element equations as the KCL check. A cord carries what the parts beyond it draw.
* **Averages** (RMS, mean, minimum, maximum) cover whole periods. The instantaneous view shows one stored period of 256 points, stretched to 4 s; the factor is on the screen.
* **RMS** is that of the whole signal, DC included. The AC ranges of the multimeters read only the AC part; the inspector shows both.
* **Reference:** all voltages are against the trainer's ground. A point that no component joins to ground is *floating*: it has no value, and is never shown as 0 V. A voltage between two points of the same floating circuit is still defined, and is shown.
* **Signs:** a current is positive in the direction written beside it. Conventional current is shown. RMS has no direction.
* **No current:** below 0.1 µA nothing is drawn as flowing. The inspector still gives the number.
* **Assumed: cords in parallel.** The simulator joins cords without resistance, so it cannot know how two parallel cords share a current. The views assume 0.05 Ω per cord and 0.01 Ω per printed line, and say so on the screen. All other currents do not depend on this.
* **Values belong to the wiring they were computed for.** After a change they are hidden until the new solution is there.
* **The schematic** (`src/lab/schematicLayout.ts`, `liveSchematic.ts`) has a fixed layout per board, taken from the board's own print. The student's cords are drawn on it from the netlist.

## Tolerances checked by the tests

| What | Reference | Limit |
| --- | --- | --- |
| Linear DC | formula | 0.1 % |
| Nonlinear DC, all DC steps | independent solver with the same parameters (`tests/lib/reference.ts`) | 2 % |
| Transients, filters, resonance | formula | 5 % |
| Linear AC and small-signal amplifier steps | independent AC analysis | 5 % |
| Every waveform step | the same circuit with ¼ of the time step and a longer settling time | 1 % of the peak |
| KCL at every node | – | 1 nA or 10⁻⁶ of the largest branch current |

The independent reference shares the parameters and the device equations, not the code, the linearisation or the solution method. It therefore checks the *solution*, not whether the parameters match one particular real part.

## Part models

| Part | Model | Parameters from |
| --- | --- | --- |
| Diode, LED | exponential junction | fitted to typical data-sheet voltages |
| Zener (1N4740A, 1N4733A) | junction plus exponential breakdown | nominal voltage at 1 mA (assumed test current) |
| BJT | Ebers-Moll with Early effect | typical gain; assumed within the data-sheet range |
| JFET 2SK30A | square law, gate junctions | IDSS 4 mA, VGS(off) −3.5 V: assumed, inside the data-sheet spread |
| MOSFET of the KL-23004 | square law, threshold 2 V | assumed: the board does not name the part |
| uA741 | two-stage macromodel | data sheet (gain, GBW, slew rate) |

## Assumed values

No published figure was found for these. They are plausible values, not specifications.

| Value | Assumed | Where |
| --- | --- | --- |
| Current limit, fixed DC supplies and 9 V AC | 1 A | `SOURCE_LIMITS`, `src/lab/netlist.ts` |
| Current limit, adjustable supply | 0.5 A | same |
| Output resistances of the supplies | 0.05 Ω DC, 0.8 Ω per AC half | `src/lab/netlist.ts` |
| Resistances of the panel ammeters | 2.2 Ω (0.22 Ω on 1 A) | same |
| Multimeter mA shunt | 4.7 Ω | same |
| Ohm and diode test sources | 0.6 V / 1 kΩ and 3 V / 2.2 kΩ | same |
| Leak from the scope's common to earth | 1 MΩ | same |
| Load ratings of the KL-23002 | R7 1 W, R8 5 W | `src/lab/modules/others.ts` |
| Ratings of the other parts | by kind (resistor ¼ W, 1N4001 1.5 W, …) | `ratingOf`, `src/lab/simController.ts` |
| Burn-out | after 2.5 s above 2.5 × the rating | same |

## Deliberate simplifications

* Temperature is fixed at 27 °C. Parts heat up only for the purpose of the overload warning.
* No junction capacitance, charge storage or series resistance. High-frequency roll-off of transistors is therefore missing; only the circuit's own capacitors shape the response.
* Ordinary diodes and the base-emitter junction do not break down in reverse. In the voltage multiplier the diodes come close to the 1N4001's 50 V limit.
* The Zeners' dynamic resistance is about 1 Ω where a real 1N4740A has about 7 Ω, so regulation looks slightly better than on the bench.
* The 1N34A leaks less in reverse than a real one.
* Supplies can also sink current. Switching the power is instantaneous.
* A DC circuit shows its final state; the charging of its capacitors is not shown.
* Each unconnected node has a 10 GΩ path to ground. A real 10 MΩ meter hides this.
* A meter with a lead in the air reads zero (Ω and diode test: OL). Real high-impedance meters may drift.
* The oscilloscope's AC coupling is ideal: it removes exactly the mean.
* The contacts of relay K1 (NO, COM, NC) are not modelled: they appear in the schematic as unconnected sockets. Q1 of the KL-23001 and Q4, R18 and S1 of the KL-23003 are printed only and are left out of it.
* The noise on the scope's trace is decoration. Measurements use the computed signal.
