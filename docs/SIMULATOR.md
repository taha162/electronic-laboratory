# The simulator: models, tolerances, assumptions

Every reading on the bench comes from solving the circuit that is wired on it. This file says how, how closely it is checked, and what it leaves out.

## Method

* `src/lab/netlist.ts` turns sockets, cords, clips, leads, printed traces and parts into nodes and elements. Only parts connected to what is measured or powered are solved.
* `src/sim/devices.ts` holds the equations of diodes, transistors and FETs. The solver and the Physics Microscope use the same functions.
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
* **One name per circuit.** `src/lab/circuitVersion.ts` turns everything electrical on the bench (cords, parts, leads, knobs, switches, damage, mode) into a short version such as `c1-3f…`. Order, colours and ids of cords do not count. A solution is current only while the bench still has the version it was computed for.
* **Values belong to the wiring they were computed for.** After a change they are hidden until the new solution is there.
* **The schematic** (`src/lab/schematicLayout.ts`, `liveSchematic.ts`) has a fixed layout per board, taken from the board's own print. The student's cords are drawn on it from the netlist.

## Teaching and Real Lab modes

The circuit's physics is the same in both. Real Lab adds what makes one real bench differ from the nominal one. This table is `EFFECTS` in `src/lab/realism.ts`. The mode is switched under *More → Lab mode*.

| Effect | Teaching | Real Lab | Figures |
| --- | --- | --- | --- |
| Meter loading | on: 10 MΩ multimeter, 1 MΩ scope (10 MΩ at 10X) | as in Teaching | published |
| Ammeter burden voltage | on: 4.7 Ω in the mA range | as in Teaching | assumed |
| Multimeter fuse, 400 mA | on: it can blow | as in Teaching | partly published |
| Source output impedance and current limit | on: generator 50 Ω, supplies limit their current | as in Teaching | partly published |
| Meter accuracy | exact value | a fixed error inside each meter's limits | partly published |
| Meter resolution | on: 4000 counts, automatic range | as in Teaching | published |
| What the AC ranges measure | true RMS of the AC part | rectified average × 1.11: right for a sine only | assumed |
| Component tolerances | off: printed values | on: R ±5 %, C ±10 % (electrolytic ±20 %), transistors ±30 % gain… | assumed |
| Source and dial accuracy | off: exactly as set | on: supplies ±2 %, generator and mains ±3 % | assumed |
| Oscilloscope noise | off | on: about 0.13 division peak to peak | assumed |
| Oscilloscope resolution and range | unlimited; a signal beyond the screen is reported | 8 bits over the screen's 8 divisions; beyond it the signal is cut off | assumed |
| Oscilloscope voltage accuracy | exact | a fixed error within ±2 % | published |
| Bandwidth and probe capacitance | off | 5 MHz and 100 pF at 1X, 100 MHz and 15 pF at 10X | partly published |
| Sampling rate | not limiting: up to 8000 computed points per record | the same: aliasing is not modelled | model |
| Thermal time | 5 times faster than real | real speed (×1) | assumed |
| Explanations of the readings | shown, with what an ideal meter would read | hidden until asked for; the reading's uncertainty is shown | model |

* Every deviation is fixed by the part's name, not drawn anew: the same part is off by the same amount every time, by at most 0.8 of its tolerance. It is an example of a real bench, not a measurement of the university's.
* Changing the mode changes live readings only. Wiring, settings and recorded results stay. Every recorded value keeps the mode it was taken in; those from Real Lab are marked *R*. Results from before the modes existed have no mark.
* A saved experiment restores its own mode.
* The accepted readings of the 58 steps (`tests/baseline/accepted.json`) are Teaching values.

## Instruments

**Multimeters** (`src/lab/dmm.ts`)

* Ranges, 3999 counts, accuracy of DC voltage, AC voltage and DC current, more than 10 MΩ and the 400 mA fast fuse are from the [MT-1232 manual](https://www.manualslib.com/manual/1199781/Pro-S-Kit-Mt-1232.html?page=8). Accuracy of AC current, resistance and diode test is assumed.
* The fuse carries 400 mA for ever and opens above 640 mA, sooner the larger the current. This curve is assumed. Voltage, resistance and diode test do not need the fuse.
* The explanations (`src/lab/advice.ts`) are derived from the solved circuit: what the meter is connected to, what flows through it, whether the circuit is live. *An ideal meter would read* is a second solution without the meter's own resistance; it is given for DC only.

**Oscilloscope** (`src/scope/renderScope.ts`)

* Bandwidth, 1 MΩ, ±2 % and the probe figures are from [FNIRSI](https://www.fnirsi.com/products/1013d). Independent reviews found [less bandwidth](https://www.cnx-software.com/2022/11/16/fnirsi-1013d-teardown-and-mini-review-a-portable-oscilloscope-based-on-allwinner-cpu-anlogic-fgpa/). At the generator's 100 kHz neither figure matters.
* The trigger looks at the signal before the noise is added.
* In normal and single mode nothing is shown until the signal crosses the level. A channel without a probe has no measurement (`----`), which is not 0 V.
* The real instrument has AC and DC coupling. GND is kept as a teaching aid.

**Sources**

* The generator's 50 Ω is printed on the panel. Its offset is always zero: the trainer has no offset control.
* *Current limit* is shown only while the solver has the source in current limit.

## The Physics Microscope

`src/lab/microscope.ts` reads one component out of the last solution. The interface marks four kinds of statement, by a word and by the frame around it:

| Kind | What it is | Examples |
| --- | --- | --- |
| Calculated | read from the solution | terminal voltages, currents, power, waveforms |
| Derived | an equation applied to calculated values | r_d, g_m, r_π, r_o, V_ov, charge, reactance, the characteristic, the estimated temperature |
| Illustration | a drawing whose widths and speeds follow the state, not to scale | depletion regions, barrier, channel, moving carriers, photons |
| Not represented | what the simulator does not calculate, with what it would need | doping, carrier densities, capacitances, breakdown of ordinary diodes |

* **Coverage.** Three levels for the diode, Zener, LED, NPN, PNP, N-channel JFET and N-channel MOSFET. Two levels for resistors, potentiometers, capacitors and inductors. The op-amp, the loudspeaker, sources and instruments are not opened; the page says why.
* **Operating states** come from the solver's own equations:

| Part | State | Condition |
| --- | --- | --- |
| Diode, Zener, LED | forward / below the knee / reverse / breakdown | sign of the voltage; the knee is 0.1 µA; breakdown is a reverse current of at least 0.1 µA in a Zener |
| BJT | cut-off | less than 0.1 µA through both junctions |
| BJT | saturation, forward-active, reverse-active | saturation when I_C is below 0.9 of β·I_B (Early effect included); reverse-active when only the collector junction conducts. The 0.9 is this app's choice: the border is gradual |
| JFET, MOSFET | cut-off, ohmic, pinch-off | V_GS against the cut-off or threshold voltage; V_DS against V_GS − V_GS(off) or V_GS − V_th |

* **Signs.** The convention is written on the page: I from anode to cathode; I_C and I_B into the transistor, I_E out of it; I_D and I_G into the FET.
* **A changing circuit** is shown at one instant of its period, by default where the component carries its largest current. Power is the average of the period.
* **What if.** `src/lab/whatIf.ts` copies the bench's snapshot, changes the copy, and has it solved in a second worker. Supply voltages, knobs, R, C and L of the same circuit, β, V_Z, V_GS(off) or V_th and the temperature can be varied. It never writes to the bench, and its results are marked with ◇ and a dashed frame. *What matters most?* solves the circuit once for each value, raised by 10 % (a knob by a tenth of its way, the temperature by 10 °C).

### Temperature

The bench always works at 27 °C, and its readings do not depend on what follows. Only a hypothetical run of the microscope can ask for another junction temperature, from 0 to 100 °C (`src/sim/temperature.ts`):

* I_S(T) = I_S · (T/T₀)^(XTI/n) · exp((T/T₀ − 1) · EG / (n·kT/q)), V_T = kT/q, β(T) = β · (T/T₀)^XTB, V_Z(T) = V_Z · (1 + tc·(T − T₀)).
* The solver's thermal voltage stays fixed. The junction is given to it as an equivalent model with n·T/T₀, which has exactly the same current for every voltage.
* One temperature holds for all diodes and bipolar transistors of the circuit. LEDs, FETs and op-amps stay at 27 °C, and the page says so.

| Parameter | Value | Source |
| --- | --- | --- |
| Silicon EG, XTI | 1.11 eV, 3 | SPICE defaults ([Altair](https://help.altair.com/activate/help/en_us/block_reference_guide/_mo/_lib/Spice/HTML/bjt_t.html)) |
| Germanium EG | 0.67 eV | [All About Circuits](https://www.allaboutcircuits.com/textbook/designing-analog-chips/simulation/the-diode-spice-model/) |
| XTB | 1.5 | 2N3904 model ([Altium](https://techdocs.altium.com/display/AMSE/Bipolar+Junction+Transistor+(BJT)+Model)); **assumed** for the other transistors |
| Zener tc | +0.07 %/K (1N4740A), +0.02 %/K (1N4733A) | **assumed**: no published figure was found |

`tests/microscope.test.ts` checks the result against typical published behaviour: a silicon junction loses about 2 mV per kelvin at constant current. For comparison, the 2N3904 data sheet plots 0 to −2.0 mV/°C depending on the current ([onsemi](https://pages.hmc.edu/mspencer/e151/datasheets/2N3904.pdf)), and TI measures −1.6 mV/°C on a small diode at 10 mA ([SSZTCX8](https://ti.com/lit/pdf/SSZTCX8)).

## Heat

`src/lab/thermal.ts` gives each part one number, its temperature rise as a share of the rise at rated power: `h' = (P / Prated − h) / τ`. P is the mean power from the solution.

| Level | h | Meaning |
| --- | --- | --- |
| normal | below 0.7 | – |
| elevated | 0.7 to 1 | near its rating |
| excessive | above 1 | above its rating |
| failed | 2.5 | the part opens until it is replaced |

* A part under 2.5 times its rating therefore never fails in this model. A real one would age.
* **Assumed:** every time constant (8 to 40 s), the failure threshold and the ratings without a source in `heatOf`.
* **Published:** 1N4001 ([Vishay](https://www.vishay.com/docs/88503/1n4001.pdf)), 1N4148 ([Vishay](https://www.vishay.com/docs/81857/1n4148.pdf)), 2N3904 ([onsemi](https://www.onsemi.com/pdf/datasheet/2n3904-d.pdf)), ¼ W resistor ([Yageo CFR-25](https://yageogroup.com/content/datasheet/asset/file/YAGEO-CFR_DATASHEET)). Only parts with a published figure get an estimated temperature.
* Thermal time runs 5 times faster in Teaching mode. The factor is on the screen.
* Heat does not change the electrical behaviour until the part fails.

## Theory beside the measurements

The *Analyze* page and the report set each recorded value beside a formula (`src/lab/theory.ts`). The formulas are written for this purpose; they do not ask the simulator. A recorded value is never replaced or corrected.

* **Inputs.** A formula uses the values printed on the board, the target of the sheet, typical values of the part, or the student's own readings (for example I_C = β·I_B with the measured I_B). Each comparison says which.
* **Allowed difference.** The tolerance of the parts and of the formula itself, plus the uncertainty of the reading. For a typed value that is half of its last digit; for a Real Lab reading, the meter's error limit; for a calculated cell, what its inputs contribute.
* **Verdicts.** *Within tolerance*, *outside tolerance*, or *too small for the instrument* when the instrument's own error is half of the expected value or more.
* **No percentage** where theory gives zero or nearly zero, for angles, and for ranges. A value that cannot be calculated (missing input, division by zero) is named as such.
* **Ideal value** (for example a diode without a drop) is listed where it differs from the realistic one.
* A numeric **prediction** counts as matching within 25 % of theory: it is an estimate made before the calculation.
* **Charts** plot recorded values only. Theory is a separate dashed line or a hollow marker. Points are joined only if they come from neighbouring rows of the table. Logarithmic axes leave out zero and negative values and say how many.

## Fault Hunt

Faults are changes of the bench that the solver knows already; none is a script.

| Fault | In the circuit |
| --- | --- |
| part open | the part is left out, as a burnt one is |
| part short | 0.05 Ω in its place (assumed) |
| diode reversed | anode and cathode exchanged |
| cord broken inside | the cord joins nothing |
| cord in a wrong socket, wrong knob, wrong meter function, leads or coupling | the bench itself, as a student could set it |

A reading taken in a challenge is compared with the same bench without the fault. Two readings count as different when they are more than 8 % apart, and at least 0.03 V or mA or 2 Ω (4 mV peak to peak on the scope); these limits are the app's own. A reading like the healthy one is *normal*, any other a *symptom*. A diagnosis is judged by simulating the bench of each reading with the claimed fault: if one reading disagrees, the claim is contradicted by it. A repair is right when the points of the challenge are within 5 % of the healthy bench and the fault itself is gone.

## Designing a circuit

`src/design/` turns a specification into a circuit in four separate steps: reading (`understand.ts`, a sentence fills in the form), calculating (`make.ts`), checking (`check.ts`, with the bench's own solver) and placing (`place.ts`). No step trusts the one before: the form is validated again whoever filled it in, and the check knows a circuit only by its parts, cords and named points. No text is ever executed.

**States.** *Proposed* – calculated or changed, not simulated since. *Passed simulation* – every requirement met at every working point and no fault. *Verified in practice* – never given by the program: a person enters a name, a day and the measured values, which must lie within the requirements. It holds for that circuit only; any change of it makes the statement old. It is a statement, not a proof: the program cannot see who wrote it.

**What is simulated**

| Circuit | Working points | Compared with the wishes |
| --- | --- | --- |
| Voltage divider, LED | nominal, supply at both ends of its range | output voltage, current from the supply; LED current |
| RC filters | the cut-off is searched with several frequencies | −3 dB frequency, share in the pass band and in the stop band |
| Zener regulator | full load at the lowest and highest supply, no load at the highest | output voltage, least Zener current, load current |
| Rectifiers | 50 Hz steady state | mean output, ripple, load current |
| CE amplifier | 1 kHz and the lowest frequency wished | gain, gain at the low end, output swing, least V_CE |
| Transistor switch | control on and off | current on, voltage across the transistor, current off |

In every run: solution found and settled, supplies below their current limits, power below the rating used under *Heat*, and the limits below. A value above 80 % of a limit is a warning, above it a fault. Unknown parts, open legs, short-circuited parts and separate circuits are faults too.

| Limit | Value | Source |
| --- | --- | --- |
| 1N4001 reverse voltage | 50 V | [Vishay 88503](https://www.vishay.com/product/88503) |
| 1N4148 repetitive peak reverse voltage | 100 V | [Vishay 1N4148](https://embedded.fel.cvut.cz/sites/default/files/kurzy/ETC/Literatura/1n4148___Vishay.pdf) |
| 2N3904 V_CEO, I_C, V_EBO | 40 V, 200 mA, 6 V | [onsemi 2N3903-D](https://www.montana.edu/aolson/ee503/2N3903-D_onsemi.pdf) |
| 2SC1815 V_CEO, I_C | 50 V, 150 mA | [Toshiba 2SC1815](https://www.ibe.kagoshima-u.ac.jp/static/www1/edu/expII/theme08/2sc1815.pdf) |
| 2SC1815 V_EBO | 5 V | **assumed** |
| 1N34A reverse voltage | 60 V | **assumed** |
| LED reverse voltage | 5 V | **assumed** |
| Voltage of the capacitors | not known | not checked; the design says so |

**The drawer** holds the lab's short series of eleven resistors and the whole E12 series from 10 Ω to 1 MΩ, capacitors 1 n, 10 n, 100 n, 1 µ and electrolytics 10 µ to 1000 µ. A design uses one series, as chosen in the form, alone or two resistors in series or parallel; it never invents a value. When no combination comes close enough it says so. The calculation keeps a part at 70 % of its power rating where it can.

**Six builds** repeats the first requirement with six sets of parts, each off its print within the tolerance of Real Lab mode. Six are an impression, not a yield.

**Not covered:** transistor capacitance, so no upper frequency limit of the amplifier; noise; warm-up of neighbouring parts; ageing; cost (only the number of parts is counted).

## Saved work

Format 5 (`mosul-elab/5`). A save holds wiring, parts, probes, knobs, instrument settings, power, damage, fuses and mode; the experiment, its stage, circuit and step; all results with their mode and origin; predictions, wirings at the time of a reading, waveforms (at most 281 points per channel) and written answers; and the design standing on the bench: its wishes, its named points, the last result, and who built it, if somebody said so. The student's name and group of the report stay in the browser and in the printed report; they are not part of a save. The name in a statement *verified in practice* is part of it, and of an exported file; the form says so.

Files of older formats are migrated on import, and the browser's storage at start. Values of format 1 have no recorded origin and are shown without a mark; files of format 2 have no design; the seven stages of format 4 and before are read as the four of today.

The browser keeps one bench for each experiment and one for free work, with its own cords, parts, probes, dials and design. The bench on the table is put aside when another one is opened and comes back as it was, also after a reload; its undo history lasts as long as the page is open. Work stored before that has one bench: it belongs to the experiment that was open. A save holds the bench of its own experiment only. A file of a newer format is refused with a reason.

On import, a file is checked before anything is taken from it: a part of a type or model the simulator does not know, and a value that is not positive or is above 10¹², are refused with a reason. Missing or repeated ids are replaced, unknown cord colours become black. The Physics Microscope stores nothing: what it looks at and what it supposes is part of no save.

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
| Ratings without a source, thermal time constants, failure at 2.5 × the rated rise | see *Heat* | `src/lab/thermal.ts` |
| Tolerances of parts and sources | see the mode table | `src/lab/realism.ts` |
| Scope noise, 8 bits, probe capacitance | 0.018 div RMS, 256 levels, 100 pF / 15 pF | same |
| β of the types, for the comparison with theory | C1815 120–400, 2N2904 40–160, 2N3904 70–300 | `HFE`, `src/lab/theory.ts` |
| JFET 2SK30A, for the comparison | I_DSS 0.3–6.5 mA, V_GS(off) −0.4…−5 V | `src/lab/theory.ts` |
| Junction voltages, for the comparison | V_BE 0.58–0.85 V by circuit; diode test Si 0.5–0.7, Ge 0.15–0.35, LED 1.6–2.2 V | same |
| Allowed differences of the formulas | 5–35 % by quantity, listed beside each comparison | same |
| Fuse curve | holds 400 mA, opens above 640 mA | `src/lab/thermal.ts` |

## Deliberate simplifications

* The device equations use a fixed 27 °C. Heat decides when a part fails, not how it conducts. A hypothetical run of the Physics Microscope can use another temperature (see there); the bench cannot.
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
* The scope's sampling rate is not modelled: no aliasing.
* The meter's 400 mV range has more than 40 MΩ in reality; the model uses 10 MΩ. The 10 A socket is not modelled separately.
* The supplies themselves do not heat up.
