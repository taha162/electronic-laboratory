# مختبر الدوائر الإلكترونية الافتراضي · Virtual Electronic Circuits Laboratory

An interactive, photo-referenced 2D replica of an **electronic circuits laboratory** bench: the KL-21001 Linear Circuit Lab trainer with its KL-23001/23002/23003/23004 experiment modules, the FNIRSI-1013D tablet oscilloscope and two Pro'sKit MT-1232 multimeters, seen from the front as one flat, zoomable drawing. The bench holds only what an experiment uses: the trainer with its module, the oscilloscope, the multimeters and the cords and probes.

The three instruments are modelled from the lab's own photographs:

* **KL-21001** – panel layout measured in millimetres from a perspective-rectified photo (homography of the panel's black border): KL-DVM-6005A digital meter with its two yellow range switches, four moving-coil meters (+20 V, 100 mA/1 A, 15 V~, 100 mA~/1 A~), function generator (GND / OUTPUT 50 Ω, 10 Hz–100 kHz in 4 ranges), speaker, 9-0-9 V AC, fixed ±5 V/±12 V with the GND bus, ±3–18 V adjustable supply, VR1–VR4 (VR3's knob is missing on this bench, so its bare knurled shaft is shown), coloured socket collars as fitted.
* **FNIRSI-1013D** – 184 × 124 × 25 mm body (white front frame, dark rear shell, edge-to-edge black glass), 7" 800 × 480 screen with the firmware layout of the photographed unit: 14 × 8 divisions, header bar, soft keys and measurement boxes.
* **Pro'sKit MT-1232** (two of them, numbered 1 and 2, so an experiment can read two currents at once) – 74 × 145 mm in its teal holster, 4000-count LCD with tall digits, SELECT / HOLD / backlight keys, rotary selector and 10A · COM · VΩmA inputs.

All instrument readings come from a **real numerical circuit simulation** of what is wired on the bench — there are no pre-recorded waveforms.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start

npx tsc --noEmit         # type check
npm test                 # all regression suites (about two minutes)
npm run test:sim         # quick solver checks against textbook results
npm run test:boards      # printed traces against the module data
npm run test:browser     # the production build in Chromium, desktop and phone (needs Playwright);
                         # ONLY=hunt,guide,tour runs those parts alone; the parts are independent and
                         # may run side by side, except `visit`, which measures time
npm run baseline         # record new accepted step results, after explaining a change in PROGRESS.md
```

Accounts and courses need a backend, which is optional: [docs/BACKEND.md](docs/BACKEND.md) says how to set it up, what is stored, and how its own tests (`test:cloud`, `test:cloud:browser`, `test:cloud:restore`) run on a local copy. Without it the lab has no account button and is otherwise the same.

[docs/SIMULATOR.md](docs/SIMULATOR.md) lists the models, tolerances, assumed values and simplifications; [PROGRESS.md](PROGRESS.md) the state of the work.

## The 2D bench

* Every printed face — the KL-21001 panel, the module boards, the meter scales, the instrument fronts — is drawn once with the canvas API and replayed into **SVG** (`src/draw/svgctx.ts`), so the print stays sharp at any zoom and costs no GPU. There is no 3D engine to download: the page loads in about a second.
* Drag to move around (a flick keeps it gliding), pinch or wheel to zoom, **double-tap** the bench to zoom to that spot (again to zoom out), or double-tap and drag down / up to zoom with one finger. On a trackpad two fingers move the bench and a pinch zooms. A pinch works anywhere, even when a finger lands on a knob. *Instruments* among the tools frames a part of the bench (meters, board, generator, supplies, VR1–VR4, oscilloscope, multimeters) in portrait or landscape; the page itself never zooms. On a wide screen a small map shows where one is while the bench is close.
* On phones, wiring an experiment shows a strip with the connection of the moment: the bench goes to its socket, and Expand opens the whole page. The interface shrinks to one row at the top (the way back, six round tools, the rest under ⋯) and the four places (Home, Experiments, Bench, My work) in one floating bar at the foot.

## Variable resistors

The KL-23001, KL-23002 and KL-23003 boards are laid out from photographs of the real K&H modules: every socket, symbol, label and dashed block border sits where it is on the board (src/lab/modules, mapped through the corner screws in photo.ts), with the DIP-switch cap, relay K1, push button S1 and the LEDs standing on top. The variable resistors are the KL-21001's VR1 (1KΩ), VR2 (10KΩ), VR3 (100KΩ) and VR4 (1MΩ): a board prints the VR symbol with its A / B / C sockets and you patch the trainer's VR into them with cords — e.g. Exp. 1 uses VR2 in block a of the KL-23001. The only on-board trimmer is R6 of the KL-23002 voltage multiplier.

## What you can do

* **Move around the bench** – drag to pan (flick to glide), wheel / pinch to zoom, double-tap a spot to zoom to it, double-tap and drag for one-finger zoom. *Whole* and *Go to* among the tools lead back to all of it or to one instrument. While you are being led the whole trainer stays in view and the bench only leans a little towards the place that is meant.
* **Wire circuits** – drag from a socket to another (the cord follows your finger, snaps into the nearest socket and the bench scrolls when you reach the edge), or tap a socket, then another socket. Sockets are magnetic: a tap near one, or on a plug already in it, lands in it, so several cords stack on one socket (e.g. three on a GND) like stackable banana plugs. When a finger lands between two sockets, a short list asks which one is meant. Neighbouring sockets on a module get a short-circuit clip, everything else a banana-plug patch cord in the selected colour. Tap a cord to select it; its red ✕ (or Delete) removes it.
* **Use the instruments** – tap a scope probe, ground clip or multimeter pen to pick it up, then tap a socket to clip it on (a scope's ground clip hangs from its probe). Turn knobs by dragging up/down or with the wheel, or tap one for a large control with the exact value. Each multimeter has its own function dial. Power switch on the right side of the KL-21001.
* **Teaching and Real Lab modes** – Teaching uses printed values and explains the readings. Real Lab adds tolerances, meter errors and the oscilloscope's limits, so you see why a measurement differs from theory. *More → Lab mode* switches at once. Wiring and recorded results stay when you switch; each result keeps the mode it was taken in. The full table is in [docs/SIMULATOR.md](docs/SIMULATOR.md).
* **FNIRSI oscilloscope** – the screen is a touch screen: RUN/STOP, AUTO SET, T/V cursors, MEASURE, SAVE PIC (PNG), SAVE WAVE (CSV); CTRL (or clicking the screen) opens the full control panel (V/div, coupling AC/DC/GND, position, time/div, trigger source/edge/level/mode auto-normal-single). Measurements: Vpp, Vmax, Vmin, Vavg, Vrms, frequency, period.
* **Experiments** – Exp. 1–7 of the 2026-2027 manual (diode test & characteristics, clippers & clampers, rectifiers, BJT characteristics, CE amplifiers, CB / switch / cascade, FET characteristics; 54 steps) plus 4 steps of RC / RL integrator and differentiator circuits on block d of the KL-23002. Four tabs lead through each circuit: **Predict** (goal and prediction), **Wire** (one connection at a time beside a list that ticks itself), **Measure** (the instruments' readings large, where the current goes, and the tables; a reading that belongs in exactly one empty cell is saved with one button; it opens by itself when the last cord is in), **Analyze** (theory beside measurement, calculations, plots, your explanation). Every experiment keeps its own bench, and free work has one too.
* **Finish** – *Analyze* shows what is still open and hands out the data as CSV. A finished circuit or experiment ends with its own page and a seal that carries the date on which it was stamped.
* **Custom circuits** – insert the universal breadboard module and place resistors, capacitors, inductors, diodes, Zeners, LEDs and transistors from the parts tray.
* **Save** – the bench, settings, results, predictions, waveforms and writing persist in the browser. Named saves say what they restore and can be exported and imported; files of older versions are migrated.
* **Real consequences** – an overloaded supply goes into constant current and its voltage collapses; an ammeter across a supply blows its 400 mA fuse; a part heats up with the power calculated for it, cools when the power goes, and far above its rating burns out (open circuit, scorch mark) until you press *Replace*. Thermal time runs 5 times faster in Teaching mode, and the screen says so. When the simulator has no valid solution it says so and every instrument goes blank.
* **Hear it** – wire a signal to the trainer's SPEAKER sockets and you hear the simulated voltage (clipping, rectification… all audible). Plugs, clips, knobs, switches and the scope have synthesised foley.
* **Inside View** – the circuit that is *really wired*, drawn beside the bench: a fixed layout per board with your cords on it. It follows every cord, part and board change. One switch colours the drawing and the bench together, by voltage, by current or by heat. Tap a point, component or cord in the drawing, or a part on the board, to read it; it is marked in both. With *Inspect* on, sockets and cords of the bench are read instead of wired. *Path to…* shows how two places are joined electrically, or that they are not.
  * *Voltage* – every point coloured by its voltage against ground, with its number and a legend. Ground is green, a floating point is grey and dashed and has no value.
  * *Heat* – how hot each part is against its rating, with its power, and what has burnt out.
  * *Current* – conventional current in every cord, printed line and component, with direction, size and number; open parts are named as open. For AC circuits choose RMS, DC mean or a slowed-down instant. *Table* lists the same values.
* **Physics Microscope** – one tap from the values of a part: opens it at three levels: the idea in plain words; the equations with this circuit's numbers, its characteristic and operating point; and a drawing of the inside that follows the state. Calculated values, derived values, illustrations and what the simulator does not represent look different from each other. *What if…* solves the same circuit with another supply, value, gain or temperature beside the bench and never changes it.
* **Parts in three dimensions** – eleven parts of the drawer to take in the hand, on the first page and in the Physics Microscope: turn one with a finger, the mouse or the arrow keys, open it to see its layers named, and turn the voltage round to see it conduct or block. They are illustrations, not to scale; the numbers of the wired part stand beside it. Drawn with [three.js](https://threejs.org), which is fetched only when a part is shown; a browser that cannot draw in 3D shows a picture.
* **Design a circuit** – nine circuits (voltage divider, LED resistor, RC low-pass and high-pass, Zener regulator, half-wave and bridge rectifier, common-emitter amplifier, transistor switch) from what you need: fill in a form, or write a sentence that fills it in. The parts come from the drawer, the result is simulated before it is shown, and the reasons, equations, assumptions and limits are written beside it. It goes onto the breadboard as ordinary parts and cords, and is checked again after every change. The lab says *proposed* or *passed simulation*; only a person who built and measured the circuit can mark it as verified in practice. Everything runs on the device, without a language model.
* **Fault Hunt** (under *Experiments*, as is the design page) – 11 benches with one hidden fault each: 8 in the circuit, 3 in the way it is measured. Measure freely, record evidence, name the cause, repair it. The marks count the whole way, not only the answer. Your own bench waits aside.
* **Help with this step** – one button: a hint, what you should see, why the instrument shows this, and *Wire it for me*, which lays a whole step, asks before it touches your own cords, and marks the ones it laid with dashes. Ctrl+Z / Ctrl+Y undo / redo the wiring.
* **Guide me** (hint, or under *Help* at any time) – looks at the circuit that is really wired, says what is wrong, missing or worth reading, and shows more each time you ask: a thought, the place, then the way of the cord.
* **The story of the mark** – on the first page: the jar found near Baghdad opens in three dimensions, works as a cell, is doubted, and becomes the mark of the lab. About forty seconds, in five scenes; told by itself once, and whenever its key is pressed.
* **Tour** – about two minutes on a practice circuit, offered on the first page and in the list of experiments on the first visit and always there under Help.
* **Without a connection** – after the first visit the lab is stored on the device and opens offline, with your work. Nothing is uploaded by itself; to move work to another device, export it as a file or keep it in an account. Help shows the state and offers to install the app.
* **Account and courses** (if the lab has a backend) – never needed for the bench. Sign up with the code from an e-mail, join a course with your instructor's code, keep chosen experiments in the account and open them on another device, download your data or have the account deleted. Instructors create courses, see who has joined and in which group; administrators name instructors, and every change is logged.
* **Assignments** (if the lab has a backend) – an instructor writes one from the circuit on the bench, from an experiment of the manual or from nothing: aims, instructions, a prepared circuit, what may be changed, which aids are allowed, tasks with points, a deadline and a number of attempts. The student works on it at the bench, also without a connection, and hands it in. Values, readings and wiring are calculated again on the server and marked by rules; explanations are always judged by the instructor, who can change any mark, with a record of it. The overview shows who handed in, what is late, results by task, and who may need help, each with the rule it follows.
* **Shared bench** (if the lab has a backend) – up to six people work on one circuit, each on their own device. Send an invitation link, give each person the right to edit or only to watch, see who is there and what they changed, comment on a part, and read the history. Changes to different things are merged; when two people change the same thing, both values are shown and one chooses. Without a connection the work goes on and is sent later. A designed circuit brings its goal along, so everybody checks against the same one. An assignment may be worked on by a group at such a bench: the circuit is common, readings, answers and marks are each student's own.
* **Every place has an address** – Back returns to the page before, and a copied link (`#/ex1/fwd/2`) opens the same step.
* **Text size** – 100 to 150 % for panels and bars, under *More*; the device remembers it. On a phone everything is drawn at seven eighths of that, never under 11 px.
* **Light or dark** – or as the device, under *More*. The equipment keeps its real colours.
* **Keyboard** – Tab to the bench, arrows from socket to socket, Enter to plug in or turn, Delete to remove a cord, + − 0 to zoom, Esc to leave.

## Architecture

```
src/sim/            MNA circuit solver (pure TypeScript, runs in a Web Worker)
  solver.ts         Newton-Raphson + SPICE-style junction limiting, trapezoidal/BE companion
                    models, DC operating point with gmin/source stepping, two-stage op-amp
                    macromodel (GBW 1 MHz, slew 0.5 V/µs), per-node and per-part power statistics
  devices.ts        the device equations, shared by the solver and the microscope
  temperature.ts    diodes and transistors at another temperature, for hypothetical runs only
  models.ts         1N4001/1N4148/1N34A/Zener/LED, 2N3904/C1815/2N2904/2N3906, 2SK30A/N-MOSFET, uA741
  measure.ts        DSO-style measurements
src/lab/
  trainer.ts        KL-21001 panel layout (mm): jacks, knobs, meters, sources
  modules/          experiment boards as data (sockets, printed traces, parts)
  netlist.ts        bench → circuit (union-find of traces / cords / leads), partitioning into
                    independent sub-circuits so only what you wired is solved
  analysis.ts       reads a solution: nets, currents of parts and cords, floating circuits, paths
  schematicLayout.ts, liveSchematic.ts   fixed layout per board; the student's wiring drawn on it
  circuitVersion.ts one name per electrical circuit; tells current values from old ones
  microscope.ts, microWords.ts   operating state, equations and characteristic of one component; its texts
  whatIf.ts, simOnce.ts   a hypothetical circuit, solved in a second worker beside the bench
  stock.ts          the values and types in the drawer of loose parts, one list for the drawer and the designs
  live.ts           what the views share: selection, quantity, clock of the slowed-down view
  simController.ts  schedules simulations, derives meter readings
  realism.ts        Teaching / Real Lab: the table of effects, tolerances, scope limits
  dmm.ts, advice.ts multimeter ranges and accuracy; explanations of a reading
  thermal.ts, heat.ts   heat of parts and fuses, failure, replacement
  experiments.ts    experiment steps, reference wiring, result tables
  study.ts          purpose, theory texts, predictions, guided questions of each experiment
  theory.ts, evaluate.ts   formula, tolerance and verdict for every cell; derived quantities; progress
  hunts.ts, hunt.ts, huntStore.ts   the challenges, how they are judged, the one in progress
  guide.ts, adviseScope.ts, guideStore.ts   the next useful remark about the bench
  charts.ts, report.ts     plot data; an experiment with everything recorded for it, for Analyze and the CSV
  results.ts, work.ts      units and origin of a value; predictions, wirings, waveforms, answers
src/design/         designs a circuit from a specification, without any interface:
  understand.ts     a sentence → the form (rules, no model); it fills in fields and nothing else
  spec.ts           the fields of the nine circuits, their limits, what is missing, impossible or assumed
  make.ts, pick.ts  parts from the drawer, equations with numbers, reasons, assumptions
  layout.ts, place.ts   holes and cords on the breadboard as an ordinary bench
  check.ts          simulates a bench and compares it with the specification; the same check for a
                    proposal and for the circuit on the bench, whoever changed it
  record.ts         what is saved with the bench: the wishes, the last result, who built it
src/cloud/          talks to the backend; src/app/api/session keeps the sign-in in a cookie no script can read
src/ui/cloud/       the account page, fetched only when it is opened
src/assign/         assignments without any interface: what one consists of (spec.ts), the student's record (record.ts),
                    what was handed in (handed.ts), limits, the marking (grade.ts, the same in browser and
                    server), the figures of a course (board.ts)
src/app/api/grade   marks a hand-in on the server with the lab's own solver
src/ui/task/        the assignment beside the bench, and the outbox for work handed in without a connection
src/ui/studio/      the instructor's pages, fetched only by instructors
src/share/          the shared bench without any interface: a bench as named values, changes, conflicts, own undo
                    (core.ts); the live line that says when there is something new (live.ts)
src/ui/share/       its page, its bar on the bench, the marks and comments over it; group.ts, Group.tsx: the group of an assignment
supabase/           the database: tables, who may do what, retention; mail texts; settings of the local copy
src/scope/          FNIRSI screen renderer, trigger/acquisition, AUTO SET
src/draw/           printed faces as canvas-API drawings (panel, boards, meter scales, instrument
                    fronts, 7-segment digits) and svgctx.ts, which records them as SVG
src/bench2d/        the 2D bench: layout in mm, pan / pinch / double-tap viewport, trainer
                    sockets / knobs / meters, module board, scope, two multimeters, cords, guide, overlay of voltages and currents
scripts/offline.mjs, sw.template.js   write public/sw.js after each build: the list of files kept on the device
public/art/         the pictures of the pages: the robot, the jar of the mark, one part per experiment, the bench of the first page
src/parts3d/        the parts in three dimensions: shapes, models, viewer (three.js, fetched when a part is shown);
                    jar.ts and story.ts: the jar of the mark and the scenes of its story
src/app/glass.css   the glass of the cards; src/ui/glass.ts gives it its light and, where a browser can, its bent edge
src/audio/          Web Audio foley, ambience and the simulated loudspeaker
src/ui/             floating UI (Arabic RTL / English); lab/ holds the stages and charts,
                    micro/ the Physics Microscope, design/ the design page
```

**One bench, one version.** `src/store/bench.ts` is the only place where the circuit stands. The design page writes a circuit into it together with its goal (`design`), an assignment stands beside it with its rules and the student's record (`task`), and a shared bench, a challenge or a hand-in being reviewed *borrows* it (`borrowBench`) while one's own waits in `stash`. `circuitVersion` gives each electrical circuit one name. Every solution, design verdict, microscope page and comment carries the name of the circuit it belongs to, and is shown as current only while the bench still has that name. So a page never has to be told what another page did.


Adding a module or experiment only needs data: describe the board in `src/lab/modules/` (socket coordinates, printed traces, parts with models) — the printed artwork, sockets and netlist are generated from it — and add steps to `src/lab/experiments.ts`.
