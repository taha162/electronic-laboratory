# Progress

Current work: [the story of the mark and the glass](#the-story-of-the-mark-and-the-glass-december-2026). Before it: [four points on the phone](#four-points-on-the-phone-december-2026), merged as PR #37, [ten points after the redesign](#ten-points-after-the-redesign-december-2026), merged as PR #36, [the redesign](#redesign-december-2026), merged as PR #35, and [the interface audit](#interface-audit-december-2026), merged as PR #34, and **V2 Stage 6 – Integration and quality.** All six stages are implemented and tested against a real Supabase on this computer; **not yet connected to a hosted project**, which only the owner can create ([docs/BACKEND.md](docs/BACKEND.md)). Until then the live site has no account button and no shared bench, and works as before. The owner allowed merging and going on from stage to stage on 2026-12-23.

The first mission (P1 to P6) is finished, merged and on the live site. Its history follows below the V2 part.

| V2 stage | State |
| --- | --- |
| V2 Stage 1 audit, foundation, Physics Microscope | merged on 2026-12-23 (PR #28) |
| V2 Stage 2 Circuit Design Intelligence | merged on 2026-12-23 (PR #29), checked on the live site |
| V2 Stage 3 server: identity, roles, storage | merged on 2026-12-23 (PR #30); tested locally, the hosted project is still to be created by the owner |
| V2 Stage 4 Instructor Studio | merged on 2026-12-23 (PR #31); needs the same hosted project |
| V2 Stage 5 Collaborative Lab | merged on 2026-12-23 (PR #32), the lab without accounts checked on the live site; needs the same hosted project |
| V2 Stage 6 integration and quality | done and tested locally; needs the same hosted project |

| Phase of the first mission | State |
| --- | --- |
| P1 simulator audit | done, merged, checked on the live site |
| P2 schematic, X-ray, current | done, merged, checked on the live site |
| P3 thermal, instruments, sources, modes | done, merged, checked on the live site |
| P4 experiment workflow, charts, reports, workspace | done, merged, checked on the live site |
| P5 fault hunt, guide, onboarding | done, merged, checked on the live site |
| P6 offline, visual pass, final accessibility | done, merged (PR #27, 2026-12-23), checked on the live site |

The conditions of section 33 of the first mission are reviewed one by one under [Acceptance criteria](#acceptance-criteria-section-33).

# The story of the mark and the glass (December 2026)

The owner asked for two things: an explanation of the mark and of the Baghdad Battery with a fine animation in the hero, and cards made of Apple's liquid glass. The solver, the circuits, the tables and the accepted readings are untouched.

**The story.** The tile that hangs in the picture of the first page has a key under it, *Our mark's story*. It grows into a clay jar in three dimensions and tells five scenes in about 42 seconds:

| Scene | What is seen | What is said |
| --- | --- | --- |
| 1 | the jar, cracked, turning in dust | about 14 cm of clay, some 2,000 years old, found near Baghdad in 1936 |
| 2 | its front breaks open; copper tube, bitumen and iron rod are named | what is inside, and that the two metals do not touch |
| 3 | vinegar is poured in, cords are laid, electrons run, the bolt lights | the iron dissolves and its electrons cross to the copper; copies gave from half a volt to a little over one |
| 4 | a scroll rises out of the tube | nothing proves it was a battery: it is König's hypothesis, and most archaeologists reject it |
| 5 | jar, rod and spark become the mark | the jar is the bench, the rod the first cord, the spark the first reading |

It can be held, moved on, ended (also with Escape) and turned by hand; *Enter the lab* stays where it is all the time. Once on a device it begins by itself, 2.6 s after the bench is ready and only if nothing has been touched. With less motion it neither begins nor goes on by itself. Without 3D the words come with the picture of the jar. It is fetched only when it is told, so the first load has not grown (242 kB, limit 286 kB). The jar has the outline of the mark itself (`src/parts3d/jar.ts`), and what it shows is an illustration, not a simulation: its numbers come from what has been written about the find, not from the solver.

**The glass** (`src/app/glass.css`, `src/ui/glass.ts`). A card is a clear slab: it takes the colour of what lies behind it, carries light round its edge, lights up under the finger and swings back when it is let go. So that there is something to see through it, a cord of the lab runs behind the cards of Home, Experiments and the first page.

| Decision | Why |
| --- | --- |
| nothing blurs over the bench; the cards there are clear but not blurred | a blur is drawn again with every picture of what lies behind it, and the bench moves |
| the edge that really bends what passes under it only in Chromium with a mouse | Safari, and so every browser of an iPhone, takes the declaration and draws nothing (WebKit bug 245510) |
| a card that leans has no bend | the bend is drawn upright and showed a second edge |
| solid cards with *Reduce transparency* and *Increase contrast*, and nearly solid ones where a browser has no blur | nobody has to read through glass |
| the light lies under the words | over them it made them paler than 4.5:1 |

### Tests that were changed on purpose

| Test | Change |
| --- | --- |
| `desk`, `touch`, `wide` (contrast) | every text on a page, on the cards of the first page, on a circuit and on a gauge is now measured by the pixels behind it, not by a colour in the style sheet, because something may lie behind it. Text that runs out of a sheet is judged when it is in view. Four more surfaces: three scenes of the story and the cards of the first page |
| `clarity` | it turned a knob before the page had seen the circuit complete, and measured a switch while the bench was still moving; under load it stopped in one run of three. It now waits for the table and reads the measures in one go: 9 of 9 under the same load. What it asks for is the same |
| `views` | one check more: the board stays in view when the schematic opens |
| all | the story does not begin by itself in the other parts: they say that it has been told |
| new: `story`, `glass` (`tests/browser/first.mjs`) | the five scenes by hand on a phone, a phone on its side and a wide screen; the names in the picture lie on the screen and on nothing else; hold, turn, Escape, the drawing place given back; by itself once and never again, not after a touch, not with less motion; without 3D. Cards seen through on both pages, no blur over the bench, no bend on a phone or on a leaning card, light under finger and pointer, solid when that is asked for |

Found by them and mended: the thin words of the headings and the numbers under the fan were too pale over the cord; the name under the parts of the first page had been too pale in the dark since the redesign (2.6:1); a scene that was held at once never showed its names, so a held scene now comes to its end first and then rests; with the largest letters the key of the tour ran off a phone's first page, so the two keys now wrap.

**One older fault of the bench, on the live site too.** On a phone, opening the schematic could push the board out of the screen: the bench made room for the sheet but remembered the room it had before, so the next change of a bar moved it for the same sheet once more. It showed when the schematic was opened within half a second of choosing a circuit, and `views` found it on this computer in every run of that day, on `main` as well. The bench now remembers the room a view was made for, and reads the place of the schematic from the layout, not from the screen where it is still easing in (`src/bench2d/Viewport.tsx`). `views` has a new check for it.

**What the glass costs.** The first version of it made a page on a phone open in 120 ms instead of 80 (median, processor slowed four times, no graphics card). Two causes were found by measuring and taken away: `border-radius: inherit` on the edge of a card made the browser work out all that lies in the card again with every picture of its entrance, so a card now says its corner in `--round`; and the cord behind the cards was blurred by a filter that was drawn again with every page, so its shadow is now made of clear lines laid over each other.

| Opening a page, processor slowed four times, 30 presses, `main` and this version in turn | `main` | now |
| --- | --- | --- |
| phone, median | 72 ms | 88 ms |
| phone, 90th percentile | 96 ms | 112 ms |
| 1440 × 900, median (8 presses) | 88 ms | 144 ms |

What is left is the drawing of the glass itself, which this computer does by its processor and a phone or a laptop by its graphics card. The limit of 100 ms for a knob, a cord, a typed value and another stage is held (`visit`).

**Where it is too slow.** A device without a graphics card draws glass by its processor. If more than half of the pictures of a page come later than 40 ms, twice, the cards are plain for the rest of the visit (`watchPace` in `src/ui/glass.ts`).

### Checks at the end

Run on 2026-12-26 on the last state of the program.

| Suite | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm test` | 765 of 765 |
| `npm run test:sim`, `test:boards` | all pass, four boards |
| `npm run test:browser`, its 31 parts | 1419 checks, all pass (`clarity` after the change named above). `bars` and `tour` failed once while the unit tests ran beside them and passed in the two full runs after it |
| `visit`: knob, cord, typed value, another stage, processor slowed four times | under 100 ms |
| `npm run test:cloud` (local database) | 43 of 43 |
| `test:cloud:browser`: accounts, assignments, whole path, shared bench | 82, 112, 87, 153; none failed |
| `test:cloud:restore` | all pass |

First load 242 kB, limit 286 kB. `tests/baseline/accepted.json`, `src/sim` and the wiring of the 58 steps are the same files as on `main`. **Not tested on a real iPhone**; the phone was Chromium with the measures of one, without a graphics card. The pages about the Baghdad Battery could not be opened from here; what the story says is taken from what a search showed of them.

# Four points on the phone (December 2026)

The owner used the merged version on an iPhone (page area 393 × 663) and sent three pictures. The solver, the circuits, the tables and the accepted readings are untouched, and so are the sizes of a tablet and of a wide screen.

| Point | Now |
| --- | --- |
| 1 *Where does the current go?* without a load | the input takes the whole width with its wave beside the value, lines are drawn to values that exist and to nothing else, and a line of text says why there is no output |
| 2 the name over the bench | gone from the bench, the sheets and the current page of a phone. The tools stand in its place, in one row with the way back and the menu, so nothing lies over the trainer. The name stays on the first page and, small, on Home, Experiments and the design page. The notes that stood under it (Fault Hunt, shared bench, assignment) are the first line of the menu |
| 3 smaller | a phone writes at 87.5 % of a wide screen (14 px to the rem): letters, cards, sheets, the strip while wiring, the gauges, the menus. Two floors stay: 44 px for whatever is pressed and 11 px for letters. *Text size* counts from there: 115 % is about the size it was |
| 4 the menu | a card of 16 rem (224 px) with one line for each setting, seen whole without scrolling, never sideways |

On the way: while led on an upright phone the trainer stands right under the bar and the instruments show below it; with a part chosen, the schematic of a phone is drawn half as large again (the scale stands beside the quantities), and its keys no longer lie on one another; the orange keys are a little deeper on a phone, because smaller words need more contrast (4.5:1).

### Tests that were changed on purpose

| Test | Change |
| --- | --- |
| `bars` | expected the name between the way back and More; now it asks that there is none, with the same six tools |
| `text` | measured the letters of the name on a phone; now those of a line of the menu |
| `touch`, `wide` (contrast) | a word half under a bar is judged when it is brought into view. That rule looked at the four corners only and judged a number whose edge was under the round end of the bar at the foot; the whole bar counts now, and the end of the list of experiments is one more page to look at, so every card is judged (55 pages on a phone instead of 54) |
| `workspace` and others that choose an experiment | wait until the list is there before they ask whether it is the fan of a wide screen; on a busy machine they pressed the wrong thing |
| new: `pocket`, `menu`, `current` (`tests/browser/phone.mjs`) | on 393 × 663, iPhone 13, 320 × 560 and a phone on its side: one row, every key 44 px, none over another, no socket or knob covered, no name, no letter under 11 px; the menu whole and never sideways; both ends of every line of the current page at something that is there |

Found by the suites before anything was sent: the line of text in the strip lay over its three keys, so they did not answer; the handle of a sheet did the same; five answers of a prediction, the parts key and the face on Home had fallen under 44 px; some words in the schematic were 10.5 px; the bar of a phone carried the same mark (`data-hand`) as the list of what students handed in.

Two older faults came to light and are mended: after another board was laid in, the Physics Microscope went on listing the parts of the board before for about two seconds (now under a quarter of a second, and never the old parts); and the drawing stood one frame at its old size, under its own keys, when the card of a part opened beside it.

### Checks at the end of the four points

Run on 2026-12-26 on the last state of the program; the helper that chooses an experiment was mended after it, and the parts that use it were run again.

| Suite | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm test` | 765 of 765 |
| `npm run test:sim`, `test:boards` | all pass, four boards |
| `npm run test:browser`, its 28 parts | 1328 checks, all pass. `workspace` stopped once for the reason in the table above and passed twice after it |
| `visit`: another stage of a circuit, processor slowed four times, 90th percentile | 62 and 68 ms in two runs, limit 100 ms (up to 131 ms was seen on `main` at busier moments) |
| `npm run test:cloud` (local database) | 43 of 43 |
| `test:cloud:browser`: accounts, assignments, whole path, shared bench | 82, 112, 87, 153; none failed |
| `test:cloud:restore` | all pass |

First load 240 kB as before. `tests/baseline/accepted.json`, `src/sim` and the wiring of the 58 steps are the same files as on `main`. **Not tested on a real iPhone**; the phone was Chromium with the measures of one.

# Ten points after the redesign (December 2026)

The owner's list after using the redesign, with four pictures. The solver, the circuits, the tables and the accepted readings are untouched.

| Point | Now |
| --- | --- |
| 1 the bar of readings | gone. The readings are on the instruments and in *Measure* |
| 2 fewer words in the experiments | a step shows one line; the reason, the checklist, the settings, the circuits of an experiment and the notes are folded behind their own line |
| 3 no close zoom while led | the whole trainer stays in view; the camera leans a little (at most 1.3 times nearer) towards the place that is meant. A finger beside the place takes it, because its sockets are smaller now |
| first page | drawn after the owner's picture, for phone and wide screens, light and dark. The lab's own mark instead of the picture's wave, no university, no report |
| 4 parts in three dimensions | eleven parts to turn, open and connect either way, on the first page and in the microscope, where the wired part itself can be turned too (`src/parts3d`, `src/ui/Part3D.tsx`) |
| 5 *Instruments* | the page is deleted. Generator and meter functions are set on the bench or in the sheet of their knob; a blown fuse says so by itself and is replaced there |
| 6 the tools | under the top bar on a phone and an upright tablet; a wide screen keeps them at the side, where they cover nothing |
| 7 the places at the foot | a lower bar, keys still 44 px |
| 8 *Help* | the last entry of *More* |
| 9 heat | the third view beside voltage and current |
| 10 lab mode | a switch of two under *More*; the comparison of the two is gone from the app and stays in [docs/SIMULATOR.md](docs/SIMULATOR.md) |

**One dependency was added:** `three` 0.188, for point 4. It is no part of the first load (`/` stays at 240 kB, limit 286) and is fetched when a part is shown. It draws only while something moves, gives its memory back when the page closes, and a browser without WebGL shows a picture instead. The offline copy grew from 1.5 to 2.2 MB.

### Tests that were changed on purpose

| Test | Change |
| --- | --- |
| `clarity`, 58 steps | it asked for a socket at least 24 px wide while led, which needs the close zoom of point 3. Now: the whole trainer and the socket in view and uncovered, the connection readable, **and a finger 12 px beside the socket still takes it** |
| `instruments`, `address`, `text` | the deleted page and the bar of readings are no longer looked for; the sheets of generator, meters and fuse are checked in their place |
| `surfaces` (contrast, sizes, dark) | visits the sheets and the heat view instead of the deleted page |
| `visit` | presses the entry by its own mark; the key of the same name at the foot of the first page opens the half-wave rectifier, as the words beside it say, and has a check of its own |
| `workspace` | waits until the page inside the panel has slid into its place, not the panel alone |
| `tour`, `keys`, `hands`, `clarity` | wait until the bench has stopped moving before they press; the camera moves with every step now |
| new: `solid` (`tests/browser/parts3d.mjs`), `tests/parts3d.test.ts` | turning, opening, both ways of the voltage, all eleven, keyboard, less motion, no WebGL, memory given back |

Found by the suites and corrected on the way: a part chosen right after a change on the bench was dropped again; a dial on a phone needed two presses; the thin word of the lab's name was too pale over the picture; a student who had zoomed in could be shown one end of a connection only; every tap in a led view slid the bench by some 60 px, so a double tap could miss; a phone turned on its side kept a bench a fifth of its size; the writing fields of the studio and of the shared bench had shrunk to 39 px; a pressed stage first built the other half of the page that was being left; at 150 % text the key of a part ran off a phone, and the state of an unwired part lay over its name.

### Checks at the end of the ten points

Run on 2026-12-25. After the last small edits (rows that wrap at large text) the parts they touch were run again: `text`, `solid`, `design`, `micro`, `bars`, `offline`, and the unit tests.

| Suite | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm test` | 765 of 765 |
| `npm run test:sim`, `test:boards` | all pass, four boards |
| `npm run test:browser`, its 25 parts | 1247 checks. All pass, except that one limit in `visit` is crossed in some runs, see below |
| `npm run test:cloud` (local database) | 43 of 43 |
| `test:cloud:browser`: accounts, assignments, whole path | 82, 112, 87; none failed |
| `test:cloud:browser`: shared bench | 153 of 153 in one run, 152 in others: the last of 120 arrivals within a second, see below |
| `test:cloud:restore` | all pass |

**Two limits of time that this computer holds only some of the time.** Both were compared with `main` (c6ba766) on the same machine, the two versions in turn:

| | limit | `main` | now |
| --- | --- | --- | --- |
| `visit`: another stage of a circuit, processor slowed four times, 90th percentile of ten | 100 ms | 94 to 131 ms | 94 and 127 ms |
| `share`: six benches in one computer, each lays cords at once, the last arrival | 1000 ms | 680 to 1001 ms, half within 361 ms; up to 1441 ms at busier moments | 697 to 947 ms, half within 348 ms; up to 1950 ms at busier moments |

Neither limit was changed. Of a pressed stage the program's own part went down from up to 65 ms to 22 to 30 ms, at a processor slowed four times; the rest is the browser's drawing.

`tests/baseline/accepted.json`, `src/sim` and the wiring of the 58 steps are the same files as on `main`. **Not tested on a real iPhone**; the phone was Chromium with the measures of an iPhone 13, without a graphics card.

# Redesign (December 2026)

The whole interface was drawn anew after 16 reference screens of the owner, on the branch `claude/redesign`. **Only the design changed.** The solver, the circuits, the boards, every table, every text of an experiment and the accepted readings of the 58 steps are the same; no dependency was added.

**What a student meets**

| Place | Now |
| --- | --- |
| First page | the bench in a lit room, the robot, the lab's mark; a slide (phone) or a button (wide) leads in, and *Tour in two minutes* starts the tour at once |
| Home | the card that goes on where one stopped, the progress, the experiments, Fault Hunt, designing a circuit |
| Experiments | a list of cards on a phone, a fan of cards on a wide screen: one at the side comes forward first, the one in front opens |
| A circuit | four tabs: Predict, Wire, Measure, Analyze. Wire shows one connection at a time and the bench comes close to it; a small map shows where. When the last cord is in, Measure opens by itself |
| Where the current goes, inside a part | pages of their own, from the same solution as before |
| Design a circuit | a sentence or a form under a night sky, the ready circuits below |
| The end | a page with the seal of the day |

**Places and tools.** The rule of the audit stays: *a new feature goes into one of the places, never onto a bar of its own.* The places are Home, Experiments, Bench and My work (at the foot of a phone, in the top bar elsewhere), then Help and More. The tools of the bench are a column at the side of a wide screen, a bar under an upright tablet, and six round keys in the top bar of a phone. `bars` in `tests/browser/clarity.mjs` counts them.

**The report is gone**, as the owner asked: the page, its print view, the discussion and the conclusion. Questions, tables, comparison with theory, calculations, plots, the list of what is still open and the CSV are in *Analyze*. Texts of a discussion or a conclusion written earlier stay in the saved work and in exported files, unread. An old link `#/ex1/report` leads to *Analyze*.

**Mark and seal.** The mark is the clay jar of the Baghdad battery with a bolt. When something is powered or finished the rod goes in, the jar glows, then the bolt. The seal carries the lab's name and **the date on which it was stamped**: for an experiment the moment it was finished, for a circuit the moment of its last reading. The university is no longer named anywhere, because it has not approved the lab yet. Only the internal names `mosul-elab-*` of the browser's storage and the tag of exported files keep the word: with other names all saved work would be lost.

**Motion.** One curve and three durations for everything (`--ease`, `--quick`, `--std`, `--slow` in `globals.css`). Motion belongs to the paper around the bench: pages, cards, keys, the robot, the mark. The board, the sockets and the readings never move for an effect, no value waits for an animation, and with *reduced motion* all of it stands still.

**Pictures.** The robot, the jar, one part per experiment and the room were modelled and rendered for this project (`public/art`, 654 kB). They are part of the offline copy, which grew to 1.5 MB.

### Tests that were changed on purpose

No check was dropped to get a green result. These describe something else now:

| Test | Change |
| --- | --- |
| report, discussion, conclusion (unit and browser) | removed with the feature; in their place: nothing asks for them, old saves and files still open with these texts in them, the CSV, the end page with the seal of the day |
| `path`, `walk`, `workspace`, `hands`, `instruments` | four tabs; after the last cord the readings open by themselves, the list is one press back |
| `bars`, `views`, `tour`, `address`, `door` | the new places and tools, counted anew |
| `room` | while wiring the bench is close to the present connection: its first socket must be in sight and free, for all 58 steps; then, with the whole bench in view, everything a step needs must be free, as before. The whole bench beside the page may be 70 % of its size alone (was 80 %), because the tools now stand beside it |
| `text` | a card that lies askew is measured by its own width; sheets are compared with the bar they could really touch |
| `touch`, `wide`, `desk` | **stricter:** text over a gradient or a picture is measured by the pixels behind it, not by the colour named in the style |

### Checks at the end of the redesign

Run on 2026-12-25 on the final code of the branch, every suite on a build of that code.

| Suite | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm test` | 760 of 760 |
| `npm run test:sim`, `test:boards` | all pass, four boards |
| `npm run test:browser`, its 24 parts | 1196 checks, none failed |
| `npm run test:cloud` (local database) | 43 of 43 |
| `test:cloud:browser`: accounts, assignments, shared bench, whole path | 82, 112, 153, 87; none failed |
| `test:cloud:restore` | all pass |

`tests/baseline/accepted.json`, `src/sim` and the wiring of the 58 steps are the same files as on `main`. First load of `/` 252 kB (limit 286); offline copy 110 files, 1.5 MB.

**Speed**, 90th percentile to the next painted frame, processor slowed four times, the same machine:

| | `main` before | redesign |
| --- | --- | --- |
| a cord | about 50 ms | 24 ms |
| another tab of a circuit | 71 to 76 ms | 63 ms |
| a knob | not compared | 18 ms |
| a typed reading | not compared | 28 ms |

The first version of the redesign was slower than `main` (cord up to 171 ms, tab 187 ms), and `visit` caught it. Three rules came out of that:

- No `main:has(...)`. Such a rule is asked again after every change on the bench and cost 27 ms per cord. What stands open is written on the root by `useRootMark` (`src/ui/rootMark.ts`) instead, and styles read it there.
- Never `> *` behind a mark on the root: it restyles the whole page.
- A pressed tab is painted first, its page is built in the next frame (`useAfterPaint`).

Found by the suites and corrected on the way: the chosen tab went pale after a touch (new check in `offline`); a double tap over a socket took up and dropped a cord instead of zooming; a part chosen before the microscope had loaded was not opened (new code split); the lab's name could not be read over a dark instrument.

# Interface audit (December 2026)

An independent usability audit of commit `14f7bfc` listed 26 faults of the interface. They are corrected on the branch `claude/interface-clarity`, phase by phase; the solver, the circuits and the accepted readings are not touched. Each fault was reproduced first, and each correction has a test that fails without it (`tests/clarity.test.ts`, `tests/browser/clarity.mjs`).

| Item | State |
| --- | --- |
| 1 displays keep the minus sign | done |
| 2 range of the red meter, a verdict that says "not precise enough", a question before a reading goes into another row | done |
| 3 Check wiring in Arabic | done |
| 4 "wired by Show me" in the report | done |
| 5 one Undo after Show me | done |
| 6 the panel leaves the bench in view | done |
| 7 the readouts stay beside the panel | done |
| 8 wiring on a phone | done |
| 9 the panel on a phone | done |
| 10 steps as checklists | done |
| 11 one bench per experiment | done |
| 12 four stages | done |
| 13 finding the way | done |
| 14 the first reading in nine clicks | done |
| 15 the top bar | done |
| 16 the bottom bar | done |
| 17 one button for help | done |
| 18 one name for one thing | done |
| 19 every socket has its own name | done |
| 20 solver details leave the bench | done |
| 21 addresses | done |
| 22 text size | done |
| 23 the first screen as a dialog | done |
| 24 the tour answers a wrong connection | done |
| 25 labels in the circuit diagrams | done |
| 26 FUNCTION and RANGE on the panel | done |

### Phase 1: wrong information

- **Displays.** `draw7seg` dropped the leading character when every cell was full; a minus now stands in the left margin, as on the real glass.
- **Red meter.** The 19 steps that connect it set `dvm.rng`: x.xx, and xx.x for the Zener in reverse, which reaches 10 V. Only the display changes. The step text, Guide me and Check wiring name the switch, and its whole plate answers a click. The theory carries the part of its tolerance that comes from the reading's digits (`Ref.blur`): when that is half the value or more, the verdict is "not precise enough to tell" and the range to use is named; a value that no reading of that voltage allows is still called different.
- **Rows.** `src/lab/rowFit.ts` knows what the rows (and in Tables 4.2 and 7.1 the columns) stand for. A reading further from the row than half the way to its neighbour is asked about; sizes are compared, because the sheets write the voltages of a PNP and of a gate either way round. A table whose rows stand for nothing asks nothing.
- **Report.** `work.shown` is gone; the cords kept with a reading say who laid them: all, some or none by Show me. Older files keep opening, their list of steps is ignored.
- **Undo.** A change that sets dials, controls or the scope as well keeps them in its history entry. Undoing a cord still leaves the controls as they stand.

### Phase 2: the bench stays visible

- **Room beside a page.** `insets()` in `Viewport.tsx` measures whatever stands at the side, above and below, and the bench is framed again when one of them opens, closes or changes size (`Surroundings` in `Bench2D.tsx`). A whole bench stays whole; a bench that was zoomed keeps its scale and its middle. While wiring and measuring the page is 360 px wide.
- **Readouts.** They become a line beside the page. The browser check asks for all 58 steps at 1280×720, 1366×768, 1440×900 and 1920×1080 whether a page or readout lies over a needed socket or lead.
- **Phone, wiring.** The page is a strip with the connection of the moment, Back, Next and Expand, made from the step's own data (`src/lab/checklist.ts`). It moves to the next open line by itself, and the bench goes to its first socket, at least 24 px wide. The half sheet shows the step before the diagram; held sideways, the strip leaves all of the bench in view.
- **Phone, taps.** When a finger comes down almost equally near to two sockets a list asks which one is meant; sockets that the board itself joins count as one. The picked socket is named, with Cancel. A second tap at once still zooms in. Hints speak of Esc only where there is a keyboard.

### Phase 3: a shorter path

- **Checklist.** Each step is a list made from its own data; `checkStep()` says what is open and every line ticks itself. A pressed line rings its sockets; on a phone the page folds to the strip. The full text is folded below, and Check wiring is gone because the list is the check. Where the screen is low the list stands before the drawing.
- **One bench per experiment.** The store (version 9) keeps `benches` beside the one on the table, by `owner`: an experiment, free work, or an assignment. A bench comes back with its cords, dials, design and undo history; the history alone is not stored. A new bench starts with its experiment's board. Opening a save or a design puts the present bench aside, and one Undo goes back. Changing the board on one bench still empties it; a message says what went and that Undo brings it back.
- **Four stages.** Prepare, Do, Analyze, Report. The names of the seven old ones are read as the four new ones (`WAS` in `work.ts`), so older files open at the right page; saves are format 5.
- **Finding the way.** A circuit opens at its first unfinished stage (`firstStage`). One line says *Circuit 2 of 5 · Step 1 of 2*; the counters of the top bar and of the step buttons are gone. *Experiments* stands in the head of every stage. The circuits of Experiment 2 stand in four groups.
- **First reading.** Entering opens the list, with *Continue where you stopped* and, on the first visit, the tour. A new experiment opens at its first circuit. `offers.ts` knows which reading belongs in which cell; when exactly one empty cell fits, one button saves it, and the values of a row together. In the browser check the first reading of Experiment 1 takes 9 presses wired by hand (five of them lab work) and 7 with *Wire it for me*. `tests/offers.test.ts` compares every offer with what a careful student writes, in all tables.

### Phase 4: fewer, clearer controls

**Rule for later stages: a new feature goes into one of the six places of the top bar (Experiments, Inside View, Saved work, Help, More, or the panel of the step), never onto a bar of its own. The top bar stays at 6 buttons and the bottom bar at 8; `bars` in `tests/browser/clarity.mjs` counts them.** (The redesign renamed the places and tools; the rule stays.)

- **Top bar.** Experiments, Inside View, Saved work, Help, More, language; each has a word at every size. Fault Hunt, the design page and the free bench with its board list stand at the end of the list of experiments. More holds the lab mode, the instruments, the account, the shared bench, the appearance and the sound.
- **Inside View.** Schematic, X-ray and current were three buttons and could disagree. It is one view with one switch, voltage or current, for the drawing and the bench. A tapped part of the board shows its values, and from there the Physics Microscope opens; sockets still take cords. *Inspect* stays for reading sockets and cords.
- **Bottom bar.** Undo, Redo, Clear, wire colour, Power, Whole bench, Board, Instruments. The seven views are the menu of Instruments.
- **Help with this step.** A hint, what you should see, explain this reading, wire it for me, in that order. An entry that has nothing to say in a step (29 of the 58 have an expected picture) is left out. *Guide me* without a step is on the Help page.
- **Names.** The red meter is the *DC VOLTAGE meter* (مقياس الفولتية الرقمي) everywhere, as its panel and the step texts have it. The button and the page it opens are both *Lab mode*.
- **Sockets.** Sockets that would share a name are numbered in reading order: *socket 2 near CR1*. `tests/access.test.ts` compares all names of every board with the trainer, in both languages. The name shows under the mouse and when a socket is picked.
- **Solver.** Equations, steps and time stand at the foot of the Instruments page; the bench speaks only when something is wrong or takes long.

### Phase 5: addresses, access and small faults

- **Addresses.** `src/ui/address.ts` writes the open place after the `#` and reads it back: `#/experiments`, `#/ex1/fwd/2` (second step of a circuit), `#/ex1/fwd/prepare`, `#/ex1/fwd/analyze`, `#/ex1/report`, `#/help`, `#/instruments` and so on; nothing after the `#` is the bench. Back returns to the place before and never changes a cord. A link opens its step on the board it needs, with the reader's own bench of that experiment. `#join=` and `#bench=` are left to the pages that read them. The tour and a challenge have no address of their own: Back ends the tour and gives the bench back; an experiment cannot be opened over a challenge. A new experiment, circuit or page gets its address from its data; a new page of its own needs one line in `PAGES`.
- **No such page.** `src/app/not-found.tsx` says so in both languages, with a button to the lab.
- **Text size.** *More → Text size*: 100, 115, 130 or 150 %, kept on the device and applied before the first paint. All sizes of the interface are in `rem`, so one size on the root enlarges words, icons, buttons and spaces together; new text must be in `rem` too. The bench keeps its own zoom, the report its print size. With larger text the bars of a phone take another row (`--top-x`, `--dock-x`), and on a laptop their words stand under the icons.
- **First page.** A dialog with the focus on *Enter the lab* and everything behind it inert (39 presses of Tab before). The keyboard then goes on at the top bar.
- **Tour.** A cord or lead in the wrong socket is answered with the socket used, the one that is meant and the way to take it out. Found on the way: a tour started in the first second and a half after opening the lab ended by itself, because the part for challenges, which arrives then, took its bench for one left behind.
- **Drawings.** `bounds()` in `Schematic.tsx` measures the labels; the browser check compares every label of every circuit with the frame of its drawing.
- **Panel.** The titles FUNCTION and RANGE stand above the marks of their switches.

### Checks at the end of the audit work

Type check and build (first load 273 kB); `npm test` 700 / 700, the accepted readings unchanged; `test:sim`, `test:boards`; every part of `test:browser`, the new ones being `clarity`, `room`, `finger`, `path`, `bars`, `address`, `text` and `door`; the suites of the backend on a local copy. Not checked here: Safari on a real iPhone, and a screen reader.


# V2

## V2 Stage 1: audit

**What exists**

| Area | State found |
| --- | --- |
| Framework | Next.js 15, React 19, TypeScript, zustand, Tailwind 4. One static page, no routes besides it, no server code |
| Engine | own nodal analysis (DC, transient, periodic steady state) in a web worker; KCL checked on every solution |
| Models | R, C, L, diode, Zener, LED, NPN, PNP, JFET, N-MOSFET, op-amp, sources with limits. Fixed 27 °C |
| Circuit | `Snapshot` in `src/store/bench.ts`: cords between named sockets, parts, leads, knobs. The netlist and the schematic are derived from it |
| State | one persisted store for the bench and the work; separate, unsaved stores for the interface and the views |
| Storage | the browser only; files of format `mosul-elab/2`, format 1 is migrated |
| Accounts, database, server, API | none |
| Tests | 556 unit tests, solver and board checks, 575 browser checks. No linter is set up; `tsc` is the static check |
| Languages, layout | Arabic and English, RTL and LTR, light and dark, phone to desktop, offline |

**What each feature lacks, and where it joins**

| Feature | Present before V2 | Missing | Joins at |
| --- | --- | --- | --- |
| Physics Microscope | solution per part (`analysis.ts`), inspector, selection shared by all views | operating states, equations, inside view, exploration, temperature | selection, analysis |
| Design Intelligence | parts tray, breadboard, solver, theory formulas | specification, calculators, checks, a schematic as the starting point | snapshot, `whatIf.ts`, `simOnce.ts` |
| Collaborative Lab | snapshot of a bench, undo | server, identity, synchronisation, permissions | snapshot, circuit version |
| Instructor Studio | experiments as data, report, checked saves | server, roles, assignments, submissions | save format, report |

**Order.** The order of the document fits: Stages 1 and 2 need no server, Stages 4 and 5 both need Stage 3. No change is proposed.

**Risks:** the page must stay fast and small, so new parts are loaded separately; solutions must never be shown for another circuit, so they now carry a version; the accepted readings must not move, so temperature exists only in hypothetical runs.

### State before any change (commit `32e35e8`)

| Check | Result |
| --- | --- |
| Type check, build | clean; first load 256 kB |
| `npm test` | 556 / 556 |
| `test:sim`, `test:boards` | all pass, four boards OK |
| Browser | 574 / 575. One check of `views` failed when run beside other parts and passed alone (34 / 34): an existing fault of the test, see below |

## V2 Stage 1: completed

**Shared foundation**
- **One name per electrical circuit** (`circuitVersion.ts`). Every solution knows the circuit it belongs to, so a view can tell current values from old ones. Later stages use the same name for designs, submissions and shared sessions.
- **One place for the device equations** (`devices.ts`), used by the solver and by everything that explains it.
- **Hypothetical runs** (`whatIf.ts`, `simOnce.ts`) in a second worker, on a copy of the bench.
- **Checks at the border:** a file with an unknown part or model or an impossible value is refused with a reason; missing or repeated ids are repaired.
- The save format did not change (`mosul-elab/2`). Presentation state of the microscope is never saved.

**Physics Microscope**
- Opened from the top bar or from any component's card. Three levels: the idea; the equations with this circuit's own numbers, the characteristic and the operating point; a drawing of the inside.
- Diode, Zener, LED, NPN, PNP, N-channel JFET and N-channel MOSFET at three levels; resistor, potentiometer, capacitor and inductor at two. Op-amp, loudspeaker, sources and instruments say why they are not opened.
- Calculated, derived, illustrated and not represented are told apart by a word and by a frame, not by colour alone.
- For every kind of part it lists what the simulator does not calculate and what that would need, and how the real part differs from the model.
- In a circuit that changes with time the instant can be moved through the period; the share of each operating state is shown.
- *What if…*: supply, knobs, values of the same circuit, gain, threshold or breakdown voltage, and temperature. Beside the student's values, marked, never written to the bench, gone with one press. *What matters most?* ranks the influences by solving each.
- *Show in the circuit* goes to the component in the schematic, its card leads back. Closing and opening keeps component, level, instant and hypothesis.
- Not available during a Fault Hunt, because it would name the fault.

### Behaviour that changed in V2 Stage 1

The accepted readings of the 58 steps are unchanged.

| Before | Now | Why |
| --- | --- | --- |
| A file with an unknown model or a negative value was accepted and could stop the simulator | refused with a reason | validation at the border |
| Tray parts that got new names without any other change left the views at "Calculating…" | solved again | correction, found in this stage |

### Test results of V2 Stage 1

| Check | Result |
| --- | --- |
| Type check, build | clean |
| `npm test` | 571 / 571 (15 new) |
| `test:sim`, `test:boards`, `exp-test` | all pass |
| Browser, production build | 635 / 635 (60 new: part `micro`, speed with the microscope open; the surfaces of the microscope are in `desk`, `touch` and `wide`) |
| First load | 258 kB (+2 kB; limit +30 kB). The microscope itself is a separate file |
| CPU slowed 4×, 90th percentile, microscope open | knob 25–62 ms, cord 44–59 ms, its own slider 46–62 ms (limit 100 ms) |

Problems found and corrected:
- **The unstable `views` check.** The first explanation, a slow computer, was wrong: a longer wait did not help. The test read the drawing of the circuit before, just ahead of its repaint. Views now carry the version of the circuit they draw, and the tests wait for that. It passed four times in parallel afterwards.
- Formulas with braces inside braces were drawn wrongly (Zener); a test now forbids them.

### Not verified in V2 Stage 1

- A real iPhone, Safari, a real screen reader. Only Chromium with emulated devices was available.
- Whether students understand the explanations and drawings: nobody has tried them yet. A lecturer should read the texts.
- Values against real parts of the university's boards.

### Requirements of Stage 1 skipped or reduced

| Requirement | Reason | Needed to implement |
| --- | --- | --- |
| Temperature of LED and FET (3.4) | no published data for the fitted parts; shown as not represented | data sheet of the parts and coefficients in the model |
| Temperature per part (3.4) | one temperature for all junctions of the circuit | a thermal model that feeds back into the solver |
| Zener temperature coefficients (3.4) | no published figure found; typical ones, marked assumed | data sheets of 1N4740A and 1N4733A |
| Recombination as numbers (3.3) | the model has no carrier numbers; shown as an explained drawing | doping, lifetimes, geometry |
| Op-amp in the microscope (3.1) | its model describes the whole, not the inside | a transistor-level model |
| Resistor, capacitor, inductor inside (3.3) | the document asks for two levels only | – |
| Editing values of printed parts from the microscope (3.4) | a printed board has fixed parts; the hypothesis shows the effect | – |
| Linting (12) | the project has no linter; the type check is strict | a lint configuration, if wanted |

## V2 Stage 6: completed

**State before any change** (commit of the merged Stage 5): `npm test` 666 / 666, browser 719 / 719, `test:cloud` 39 / 39, `test:cloud:browser` 82 / 82, 112 / 112 and 153 / 153, first load 268 kB.

**What was found**
- Design, simulation, microscope and assignment already worked on the same bench. Two connections were missing: a shared bench knew neither the goal of a designed circuit nor an assignment.
- Whose work a hand-in is must not be told by the page. The database has its own list of members and changes, so it writes down the group itself.
- For one or two pictures after a change the old verdict of the design page, and the old values of the microscope, stood beside the new part. Nothing had looked at every single picture before.

**What was built**
- **Assignments for groups.** The instructor allows up to 2 to 6 students. A student opens the bench of the group from the assignment and invites the others; only students of the course get in, each is in one group, and working alone stays possible. The circuit is common. Readings, answers, aids used, attempts and marks are each student's own and are not seen by the others. The rules of the assignment hold on the common bench too.
- **For the instructor:** beside each hand-in who was at the bench, in which role, and how many changes each made, counted by the database at that moment.
- **A designed circuit takes its goal along.** On a shared bench everybody checks it against the same specification, and so does an instructor who puts a hand-in on the bench. The design page leads to the shared bench.
- **No old result, not for one picture.** The design page and the microscope ask in the same step as the change whether what they show still belongs to the circuit.
- One's own record goes on when one changes between the own bench and that of the group, and survives a reload.

**How the four parts are connected:** one bench in one store, one name for each circuit (`circuitVersion`), described in the README under *One bench, one version*.

**Main files:** `supabase/migrations/20261226090000_groups.sql`, `src/ui/share/{group.ts,Group.tsx,store.ts}`, `src/cloud/task.ts`, `src/assign/{spec,rules}.ts`, `src/ui/design/`, `src/ui/studio/`, `tests/group.test.ts`, `tests/cloud/group.test.ts`, `tests/browser/whole.ts`. One migration, run on the local copy only. No new environment variable.

### Behaviour that changed in V2 Stage 6

The accepted readings of the 58 steps are unchanged. Nothing changes for somebody without an account except the faster mark on old values.

| Before | Now | Why |
| --- | --- | --- |
| The design page was shut on a shared bench and while a hand-in is reviewed | it checks the circuit there if it came with a goal; new designs still need one's own bench | everybody works towards the same goal |
| Help and *My data* named what is stored | they also name the group of a hand-in | it is now stored |

### Test results of V2 Stage 6

| Check | Result |
| --- | --- |
| Type check, build with and without the backend | clean. The project has no linter; none was added |
| `npm test` | 670 / 670 (4 new) |
| `test:sim`, `test:boards` | all pass |
| Browser, build without a backend | 719 / 719 |
| `test:cloud` | 43 / 43 (4 new): strangers, a second group, four requests at once, a full group, the group written down by the server |
| `test:cloud:browser` | accounts 82 / 82, assignments 112 / 112, shared bench 153 / 153, the whole workflow 87 / 87 |
| Backup and restore | every row equal |
| First load | 268 kB (+0; +12 kB since V2 began, limit +30 kB) |
| CPU slowed 4×, 90th percentile | knob 27–43 ms, cord 42–51 ms (limit 100 ms) |
| Shared bench, on this computer | two people 57 ms; six at once: nine in ten within 0.57 s, the last after 0.67 s (limit 1 s) |

**The whole workflow** (`tests/browser/whole.ts`), with an instructor and two students, each with a browser and an account of their own, in English and Arabic, phone and desktop: a goal in words → the circuit, checked by the simulator → on the bench, read from the multimeter → a part in the microscope → shared with the group → the classmate changes a resistor, the other sees the circuit, the new voltage and which goal is no longer met → put right → copy saved, page reloaded, copy restored → both hand in → the instructor reads with whom, checks the circuit against its goal, marks, writes → the student reads it.

Problems found by these tests and corrected:
- The old verdict for one or two pictures after a change, described above.
- What a student had written at the bench of the group was missing when the bench was opened again from the course.
- On a shared bench the page said "go back to your own bench" where it should have said that the assignment does not allow the aid.

### Definition of completion (section 15)

| Criterion | State |
| --- | --- |
| The microscope is linked to the simulation | met |
| Designs are editable and validated by simulation | met, for nine kinds of circuit |
| Collaboration with real users, synchronization, enforced permissions | met on a local copy of the real service; **not on the hosted service**, which does not exist yet |
| The life of an assignment from creation to review | met on the same local copy |
| All four parts work together without needless copies of data | met; the end-to-end test above |
| No fabricated data or results | met: a value is calculated or it is not shown; assumed properties of parts are named as assumed |
| Existing functions not damaged without a documented reason | met; every change is in the tables *Behaviour that changed* |
| Data, changes and access are protected | met in the tests that call the API directly; no outside security review was made |
| Works on supported devices and sizes | met in Chromium with the sizes of phone, tablet and desktop; **not on a real iPhone or in Safari** |
| Core functions are tested, the untested is named | met; see below |
| Another developer can go on | README, docs/BACKEND.md, this file; tried by nobody else yet |

The lab without accounts is on the live site and has been tested there. **The part with accounts is not ready for a course** before the hosted project exists, the check in docs/BACKEND.md has been done on it, and a small trial with real students was held.

### Not verified in V2 Stage 6

- The four migrations, the mail with the codes, the live line and the limits on the hosted service; times over the real network from Iraq.
- A real iPhone and Safari; real students and instructors.

### Requirements of Stage 6 skipped or reduced

| Requirement | Reason | Needed to implement |
| --- | --- | --- |
| One hand-in and one mark for the whole group | "work ownership" is asked for: each student hands in and is marked alone, and the instructor sees the partners | a decision of the department on group marks, then one step that copies marks to the members |
| Groups put together by the instructor | students form them with an invitation; the instructor sees who was in which | lists of groups in the course page |
| Group work outside the group's bench is not detected | a circuit can be copied by hand or shown on another screen | nothing in software |
| Aids used by a partner beside one's own hand-in | each hand-in lists the aids of its own author, as that browser reports them | the same record for each member of the bench |

## V2 Stage 5: completed

**State before any change** (commit of the merged Stage 4): `npm test` 657 / 657, browser 719 / 719, `test:cloud` 30 / 30, `test:cloud:browser` 82 / 82 and 112 / 112, first load 267 kB.

**What was found**
- Stage 3 had prepared sessions, invitations and members, but no content. Sending whole benches to and fro would overwrite the change of the other person, so the bench is now a set of named values (each cord, part, lead, knob, setting) and a change names the values it sets.
- The simulator needs no server: the same bench gives the same solution, and a solution already carries the version of its circuit (Stage 1). Each device calculates for itself, and an old result cannot pass for a current one.
- The live service may carry anything a client sends. So nothing about the circuit travels on it: it only says "there is something new", and the content is fetched from the database, where membership is checked each time.

**What was built**
- **A shared bench for up to six people.** It begins with what stands on one's own bench or with an empty board. One's own bench waits aside and comes back. It is reopened from the list, with everything on it.
- **Order and conflicts on the server** (`bench_push`): a change says which version it was based on. Changes to different things are merged. A change to a value that somebody else has changed since is refused with what stands there now; the person sees both values and the name, and chooses. The same change sent twice counts once.
- **Undo** takes back one's own last change only, and says so when somebody has built on it since.
- **Roles** owner, editor, viewer; checked in the database for every call. A viewer's bench does not move and says why. The owner changes roles, removes people, renames, ends and deletes. After somebody has left, the live channel gets a new name.
- **Invitations**: a link for 1, 24, 72 or 168 hours (24 at first), as viewer unless chosen otherwise, which can be withdrawn. It says whether it has expired, was withdrawn or never existed, and that a bench is full.
- **Who is there, what they did:** a bar on the bench with the state of the connection, the people present and the last change in words; a coloured mark with the name where it happened; comments on the whole circuit or on one part, cord, socket or instrument, with a reading that says whether it still fits the circuit; the history of all changes in the server's order.
- **Without a connection** the bench goes on. Changes wait on the device, also over a reload, the bar counts them, and they are sent once the connection is back. Where a network lets no live line through, the page asks every 2.5 s.
- **Privacy:** members see names, never e-mail addresses. Help, *My data*, the download of one's data, deletion and retention name the shared bench.

**Main files:** `src/share/{core,live}.ts`, `src/ui/share/`, `src/store/bench.ts` (a lent bench, own undo), `supabase/migrations/20261225090000_shared_bench.sql`, `tests/share.test.ts`, `tests/cloud/share.test.ts`, `tests/browser/share.ts`. One migration, run on the local copy only. No new environment variable.

### Behaviour that changed in V2 Stage 5

The accepted readings of the 58 steps are unchanged. Nothing changes for somebody without an account.

| Before | Now | Why |
| --- | --- | --- |
| `create_session` could be called by a page | only `create_bench`, which creates the content with it | a session without a bench is of no use |
| Designs, challenges and the tour began on any bench | on a shared bench they ask for one's own first | they would rebuild what others are working on |

### Test results of V2 Stage 5

| Check | Result |
| --- | --- |
| Type check, build with and without the backend | clean |
| `npm test` | 666 / 666 (9 new) |
| `test:sim`, `test:boards` | all pass |
| Browser, build without a backend | 719 / 719 |
| `test:cloud`: roles by direct calls, conflicts, repeats, strangers, the live line | 39 / 39 (9 new) |
| `test:cloud:browser` | accounts 82 / 82, assignments 112 / 112, shared bench 153 / 153 |
| Two people, each with a browser, account and connection of their own | a resistor changed by one stands on the other's bench after about 60 ms, on this computer |
| Six people changing things in the same moment | 120 arrivals: half within 0.31 s, nine in ten within 0.52 s, the last after 0.71 s (limit 1 s); six equal benches |
| Backup and restore with the new tables | every row equal |
| First load | 268 kB (+1 kB; +12 kB since V2 began, limit +30 kB) |
| CPU slowed 4×, 90th percentile | knob 27–47 ms, cord 42–80 ms (limit 100 ms) |

Problems found by these tests and corrected:
- Where the live line could not be opened at all, a page stayed on "joining" and heard nothing.
- A page reloaded without a connection sent its changes later, but did not open the live line again.
- On a phone the open tray of parts covered the question about a conflict.

### Not verified in V2 Stage 5

- **The real service**: the migration, its live messages and their limits, times through the real network from Iraq. The figures above are from one computer.
- A real iPhone and Safari, two real students.

### Requirements of Stage 5 skipped or reduced

| Requirement | Reason | Needed to implement |
| --- | --- | --- |
| Cursors of the others ("temporary presence") | a phone has no cursor, and each movement would cost messages of the free plan; the mark with the name shows where somebody has changed something | cursor messages on the live line, sent sparingly |
| Presence as a proof | a member's own page says that it is there; the server does not check more than membership | nothing in this service |
| Sharing the tables and texts of an experiment | they are each student's own work; readings are shared through comments | a decision how shared work is attributed |
| Heat of the parts, burnt parts cooling | each device counts its own heat; that a part is burnt is shared | a clock of the server |

## V2 Stage 4: completed

**State before any change** (commit `14f7bfc`, the merged Stage 3): `npm test` 630 / 630, browser 719 / 719, `test:cloud` 19 / 19, `test:cloud:browser` 82 / 82, first load 262 kB.

**What was found**
- A mark that a browser calculates can be forged, so marking had to move to a server. The solver has no interface in it and runs there unchanged.
- A reading alone proves nothing: it must belong to a circuit. Each reading therefore carries the bench it was taken on, and the server calculates that bench.
- The student's own work must not be lost to an assignment. Opening one keeps the bench as a saved experiment first.

**What was built**
- **Assignments as data** (`src/assign`): title, description, aims, instructions, prepared circuit, freedom (free, from a prepared circuit, complete it, reach a goal), ranges for R and C, a limit for added parts, fixed sources, aids allowed or not (design, microscope, *Show me*, theory), mode, and tasks of seven kinds. Five are marked by rules: a value of the circuit, also at another frequency or supply; a reading; the wiring compared with a reference circuit; the number of parts; nothing overloaded. Two, an answer in words and anything the instructor wants to judge, are never marked by themselves.
- **Marking on the server** (`/api/grade`): every value again from the circuit that was handed in, 5 % tolerance unless the instructor chose another, with the reason for every mark and the version of the solver.
- **Student:** the assignment beside the bench, what is missing, what is not allowed, readings taken from the instruments, handing in with a receipt; without a connection the work waits on the device and is sent later, late if it arrives late. Results and words when the instructor shows them.
- **Instructor:** a builder that keeps the draft by itself, measures the wanted value on the instructor's own bench and tries the marking before publishing; versions; deadline in Baghdad time; hand-ins with their circuit on the bench, points, comments, a log of changes; an overview with the rule beside every list.
- Two instructors at one draft or one mark do not overwrite each other.

**Main files:** `src/assign/`, `src/app/api/grade/route.ts`, `src/ui/task/`, `src/ui/studio/`, `src/ui/cloud/`, `supabase/migrations/20261224090000_assignments.sql`, `tests/{assign,board,task-store}.test.ts`, `tests/cloud/{assign,many}.test.ts`, `tests/browser/assign.ts`. New environment variable: `LAB_GRADER_KEY`, secret, read by the server only. One migration, run on the local copy only.

### Behaviour that changed in V2 Stage 4

The accepted readings of the 58 steps are unchanged.

| Before | Now | Why |
| --- | --- | --- |
| Save format 3, browser storage 7 | format 4, storage 8; older files and storage are migrated (tested with files made by the released version) | a saved experiment may belong to an assignment |
| The first key of the top bar is *Experiments* | *Assignment* while one is on the bench; *Experiments* moves under *More* | the work at hand comes first |
| Help and *My data* named what leaves the device | they also name what is handed in and the marks | it is now stored |

### Test results of V2 Stage 4

| Check | Result |
| --- | --- |
| Type check, build with and without the backend | clean |
| `npm test` | 657 / 657 (27 new) |
| `test:sim`, `test:boards` | all pass |
| Browser, build without a backend | 719 / 719 |
| `test:cloud`: rights, limits, forged and repeated hand-ins, late work, retention | 30 / 30 (11 new) |
| `test:cloud:browser`: accounts | 82 / 82; the course of an assignment on phone and desktop, two instructors at one draft, 176 views checked for contrast, size, names and language: 112 / 112 |
| Sixty students handing in in the same moment, each sent twice | all taken once and marked; half within 0.65 s, the last after 0.7 s, on this computer |
| First load | 267 kB (+5 kB; +11 kB since V2 began, limit +30 kB). The instructor's pages are a separate file |
| CPU slowed 4×, 90th percentile | knob 32–57 ms, cord 45–91 ms (limit 100 ms) |

Problems found by these tests and corrected:
- After a published assignment was edited, the page still said that nothing had changed and offered no publishing.
- The deadline field had no frame, and two fields had no name for a screen reader.
- A check of the workspace measured a panel that was still growing when the machine was busy; it now waits until the panel stands.

### Not verified in V2 Stage 4

- **The real service**: the migration, the marking route with its key on Vercel, its time limit and first start, 60 people through the real network. The local figures say nothing about the free plan.
- A real iPhone and Safari; a real instructor using the builder.

### Requirements of Stage 4 skipped or reduced

| Requirement | Reason | Needed to implement |
| --- | --- | --- |
| Which aids were used, as a proof | the browser reports it and can be deceived; the instructor's page says so | nothing can prove it without supervised computers |
| Group assignments linked to a shared bench | done in Stage 6 | |
| Later deadlines for single students | not asked for; late work is accepted and marked as late, and an instructor may count it fully | a table of exceptions |
| Marking the tables of an experiment by rules | the values in them come from the browser without the circuit they belong to; they are shown to the instructor as unchecked | a bench kept with every cell |
| Messages when something was published or marked | needs mail or push messages, which leave the lab | the owner's mail service and a choice for students |
| Export of the marks as a table | not asked for | a small addition to the overview |

## V2 Stage 3: completed

**State before any change** (commit `500135f`, the merged Stage 2): type check and build clean, first load 261 kB; `npm test` 624 / 624; `test:sim` and `test:boards` pass; browser 719 / 719.

**What was found**
- There was no server part at all. Every promise of the lab ("everything stays on the device") rested on that, so the text in Help had to change together with the code.
- Supabase's own mail sender serves only members of the project and a few mails an hour. A course needs an SMTP service of the owner.
- The free plan pauses a project after seven unused days and makes no backups (figures from other sites, not confirmed on Supabase's page).
- A class sits behind one network address, so the default limits per address would lock it out. Browsers therefore sign in at Supabase directly, and the setup lists the limits to raise.

**What was built**
- **Database** (`supabase/migrations`): people, roles and their log, courses with codes and groups, kept experiments, shared benches with invitations and roles (used from Stage 5 on), limits, retention, export, deletion. Each table refuses what no policy allows.
- **Identity:** e-mail and password, confirmed by a code of six digits, which also works in the lab on the Home Screen. A new account is a student; the first administrator is set on the server.
- **Sign-in kept safely:** the long-lived token stands in a cookie no script can read, the short one in memory; nothing in the browser's storage.
- **Account page** (button *Account*, only if the backend is configured): signing up and in, a new password, kept experiments, courses for students and instructors, own data with download and deletion, roles for administrators. Arabic and English, phone and desktop, light and dark.
- **Backup and restore** (`npm run backup`), tried on test data.
- **Headers** for the whole site: no framing by other sites, no guessing of file types, short referrer.

**Main files:** `supabase/`, `src/cloud/`, `src/app/api/session/route.ts`, `src/ui/cloud/`, `scripts/backup.ts`, `tests/cloud/`, `tests/browser/cloud.ts`, `docs/BACKEND.md`. Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, both public. One migration, run on the local copy only.

### Behaviour that changed in V2 Stage 3

The readings of the 58 steps, the save format (3) and everything on the bench are unchanged. Without the two variables only the headers are new.

### Test results of V2 Stage 3

| Check | Result |
| --- | --- |
| Type check, build with and without the backend | clean |
| `npm test` | 630 / 630 (6 new: the client when the network misbehaves) |
| `test:sim`, `test:boards` | all pass |
| Browser, build without a backend | 719 / 719 |
| `test:cloud`: permissions and data by calling the API of a real local Supabase | 19 / 19 |
| `test:cloud:browser`: accounts, courses, roles, session route, surfaces | 82 / 82 |
| `test:cloud:restore` | every row as before; people sign in and go on |
| First load | 262 kB (+1 kB; +6 kB since V2 began, limit +30 kB). The account page is a separate file |
| CPU slowed 4×, 90th percentile | knob 17–59 ms, cord 28–62 ms (limit 100 ms) |

Problems found by these tests and corrected:
- Keeping an experiment under an id that belongs to somebody else could have overwritten it in a race.
- After a refused new password the code from the mail was used up; it now serves another try.
- A student put into another group disappeared from under the instructor's hand; the list keeps the open row.

### Not verified in V2 Stage 3

- **The real service.** No hosted project exists yet. Not tested there: the migration, mail through SMTP, the limits per address, `pg_cron`, the pause after seven days, speed from Iraq.
- The cookie over real https; checked with the header that Vercel sets.
- A real iPhone and Safari.
- 60 people at once. The local copy says nothing about the free plan.

### Requirements of Stage 3 skipped or reduced

| Requirement | Reason | Needed to implement |
| --- | --- | --- |
| Saving in the account by itself | what leaves the device is the student's decision, and two devices would need merging | a rule for conflicts, and a clear switch |
| Sign-in with the university's or a Google account | needs an agreement with the university or keys | the university's identity provider |
| Address must belong to the university | its mail domain is not known here; instructors see the address of everybody who joins | the domain, one line in the database |
| Interface for shared benches | belongs to Stage 5; tables and rights are there and tested | Stage 5 |
| Automatic backups | the free plan has none, and a schedule would need the database password on some server | a paid plan, or a place for the password |

## V2 Stage 2: completed

**State before any change** (commit `729f2b1`, the merged Stage 1): type check and build clean, first load 258 kB; `npm test` 571 / 571; `test:sim` and `test:boards` pass; browser 635 / 635.

**What was found**
- The solver, the netlist and the breadboard could carry designed circuits as they are; no second circuit format was needed.
- The drawer held eleven resistors. With those alone few wishes can be met, so the E12 series was added.
- A placed part could not get another value: it had to be removed and placed again.
- The document was not in conflict with the code. One wish of it cannot be met by a program at all: proof that a circuit works in practice. It is left to a person, see below.

**What was built**
- **Nine designs:** voltage divider, LED resistor, RC low-pass, RC high-pass, Zener regulator, half-wave rectifier, bridge rectifier, common-emitter amplifier, transistor switch. The page names them and says that there are no others.
- **Specification:** a form per circuit. Only what the circuit cannot be designed without is required. Everything else has an assumption, marked and editable. Impossible and contradictory wishes are refused with the reason and a way out.
- **A sentence instead of the form:** read on the device by rules, Arabic or English, Arabic digits included. It only fills in the form, shows what it read and what it left out.
- **Calculation with existing parts:** one series, one part or two in series or parallel. The deviation is shown.
- **Validation before anything is called good:** known parts, open legs, shorts, joined sources, supply limits, power, voltage and current limits, and simulation at every working point that matters, compared with each wish.
- **Explanation:** why this circuit, why these values, equations with numbers, assumptions, what was simulated, what could not be verified, what would improve it.
- **Three states:** proposed, passed simulation, verified in practice. The program gives the first two. The third needs a person's name, the day and measured values within the wishes; it belongs to that circuit only and lapses when the circuit changes.
- **On the bench:** ordinary parts and cords on the breadboard, meter and scope connected. The bench before it is kept in Saved work, undo brings it back. While the page is open the circuit is checked again after every change, by hand or by undo.
- **Values of placed parts** can be exchanged in the inspector and on the design page, for any circuit on the breadboard.

**Main files:** `src/design/` (engine, no interface), `src/ui/design/` (page), `src/lab/stock.ts` (drawer), `src/ui/ValueSelect.tsx`, `src/store/bench.ts` (placing, exchanging, format 3). No server, no database, no environment variable.

### Behaviour that changed in V2 Stage 2

The accepted readings of the 58 steps are unchanged; `tests/baseline` was not touched.

| Before | Now | Why |
| --- | --- | --- |
| Save files `mosul-elab/2`, browser storage version 6 | `mosul-elab/3`, version 7. Formats 1 and 2 load; files written by the previous release are in the tests | the design is saved with its circuit. A release before this one refuses format 3 with a reason |
| Eleven resistors in the drawer | the same eleven, and the whole E12 series (10 Ω to 1 MΩ) in a list | designs need them |

### Test results of V2 Stage 2

| Check | Result |
| --- | --- |
| Type check, build | clean |
| `npm test` | 624 / 624 (53 new: designs that work, incomplete, impossible, damaged; the text reader; store and migration) |
| `test:sim`, `test:boards` | all pass |
| Browser, production build | 719 / 719 (84 new: part `design` and the speed of the page; its surfaces are in `desk`, `touch` and `wide`) |
| Random specifications (not part of the suite) | about 8300 of divider, filters and amplifier in the last run: 4170 designed and passed, the rest refused with a reason, 2 dividers with a tolerance near 1.1 % honestly shown as not passed |
| First load | 261 kB (+3 kB; +5 kB since V2 began, limit +30 kB). The design page is a separate file, part of the offline copy (51 files, 696 kB) |
| CPU slowed 4×, 90th percentile, design page open | knob 53–58 ms, cord 52–73 ms, a typed wish 16 ms (limit 100 ms); an amplifier is designed and simulated in 1.0 s |

Problems found by these tests and corrected:
- Opening the design sheet from the bench stopped its own simulation and left an empty page.
- "12 V ± 10 %" in a sentence was taken as the tolerance of the output instead of the range of the supply.
- Two low-pass designs in ninety missed their tolerance because of the load; the load is now part of the calculation.
- On an upright phone the page covered the board.

The speed test failed once (a cord 162 ms) while three other parts ran beside it, and passed alone twice. It measures time and has to run by itself, as the README says.

### Not verified in V2 Stage 2

- **No design was built from real parts.** That is the reason for the third state.
- A real iPhone, Safari, a real screen reader. Only Chromium with emulated devices was available.
- A lecturer has not read the explanations.
- A statement *verified in practice* is what a person typed. Without accounts (Stage 3) the program cannot check who it was, and an imported file can contain any name.

### Requirements of Stage 2 skipped or reduced

| Requirement | Reason | Needed to implement |
| --- | --- | --- |
| AI provider for free text (4.4) | optional in the document; needs a server. The rules on the device fill in the same form | Stage 3 server, a key, a limit per user |
| Educational level (4.1) | one text for all; equations and details are folded away | texts for two levels, read by a lecturer |
| Cost (4.1) | no prices known; "fewest parts" can be chosen | a price list of the university's store |
| Voltage rating of capacitors (4.3) | not printed in the drawer; the design says it was not checked | the ratings of the lab's capacitors |
| Upper frequency limit of the amplifier (4.3) | the transistor model has no capacitance | junction capacitances in the model |
| 2SC1815 V_EBO, 1N34A and LED reverse voltage (4.3) | no published figure confirmed; typical ones, marked assumed | data sheets of the fitted parts |
| Other circuits than the nine (4.4) | each needs its own calculation and checks | one entry per circuit in `src/design/` |
| Inductors in designs | none of the nine needs one | – |

# First mission

## P6: completed

**Offline (section 21)**
- After the first visit the browser keeps a complete copy of the lab: 48 files, 610 kB to download. The bench, the simulator, all experiments, tables, charts, hunts and the report then work without a connection, also after closing the tab.
- One copy belongs to one build. Files of two versions are never mixed. A new version takes over when no tab uses the old one any more, so an open bench never loses its files.
- With a connection the newest page is asked for first; after four seconds without an answer the stored one opens.
- Help says which state this device is in (being stored, ready, failed, not possible) and that everything stays on this device: there is no account, no upload and no sync. It offers to install the app where the browser can.
- A part of the interface that does not load says so and can be tried again. Loading and failure look different.

**Visual direction and dark mode (sections 22, 23)**
- One set of colour tokens for all surfaces, with fixed meanings: active, warning, error, loading, success, disabled.
- Light, dark, or as the device. It is chosen before the first paint, so nothing flashes. Changing it touches nothing of the bench: wiring, readings, results and undo are the same before and after.
- Dark is its own set, not an inversion. Charts, schematic, X-ray and measurement colours have their own dark steps. The bench keeps the colours of the real equipment and is only dimmed. The report stays paper white, as it is printed.
- No text below 11 px. Titles wrap instead of being cut.

**Mobile, tablet, desktop (section 24)**
- Every surface was gone through on desktop, phone, small phone, landscape phone and tablet, in both languages and both appearances, by a program and by eye.
- Controls are at least 44 px on touch screens. On a tablet the seven cord colours became one button, so the dock keeps one row. No name label stays behind after a touch.
- Scrolling a panel does not move the bench.

**Languages (section 25)**
- Colour names, sockets of the supply row and the breadboard, LED colours and all button names exist in both languages.
- Numbers, units and words keep their order inside Arabic lines. The oscilloscope's keys stay English, as on the instrument.

**Accessibility (section 26)**
- The bench can be used from the keyboard: one Tab stop, arrows go from socket to socket, knob to knob and lead to lead, Enter does what a click does, Delete removes a cord, + and − zoom, Esc leaves. What the ring stands on is written beside it and announced.
- Every control has a name and a visible focus. Knob sheets and panels take and give back the focus.
- Text contrast is measured on every surface, at least 4.5 : 1 (3 : 1 for large text).
- With *reduced motion* set, moving parts stand still.

### Behaviour that changed in P6

The solver, the boards and the accepted readings of the 58 steps are unchanged.

| Before | Now | Why |
| --- | --- | --- |
| Panels were light only | light, dark or as the device | section 23 |
| Seven colour buttons on a tablet | one button that opens them | section 24, the dock needed two rows |
| The intro said 7 experiments | 8, counted from the catalogue | section 31 |
| The sound button looked active all the time | it shows its state by its icon and name | section 22 |
| "RUN/STOP" on the scope read "/RUN STOP" in Arabic; the solver's line mixed its numbers | both in the right order | correction |
| Unused parts in the schematic were very pale (contrast 1.9) | readable grey | section 26 |

### Test results of P6

| Check | Result |
| --- | --- |
| Type check, production build | pass |
| `npm test` | 556 / 556, none skipped (P5: 553) |
| `npm run test:sim`, `npm run test:boards`, `scripts/exp-test.ts` | pass |
| `npm run test:browser` 575 / 575 (P5: 434) |

- `tests/access.test.ts`: from any socket the arrows reach any other, on every board in both layouts; every socket has a name in both languages.
- Browser, new parts: `desk`, `touch`, `wide` (contrast, tap sizes, names, cut or overflowing text, foreign words on every surface), `keys` (a cord laid, coloured by name and removed without a mouse), `offline` (first visit, then no network, a reload, work still there; missing files; appearance).
- **Speed is close to the limit when everything is on.** CPU slowed 4×, 90th percentile over 5 runs: views off, knob 26–37 ms and cord 37–54 ms. Schematic, voltages and currents all on, knob 46–148 ms and cord 75–105 ms. One of the five runs was over the limit of 100 ms, and the test failed in that run. P5, measured on the same machine right after, gave 91 and 155 ms for the same knob, so this is not new in P6. A trace shows our own code taking 5 ms per change and the page 40–60 ms; the rest is waiting for the browser to draw, which this machine does without a graphics chip. The limit of the test was not changed. Not measured on a real phone.
- The parts ran side by side. Under that load four checks failed at first because they looked after a fixed short time; they now wait up to two seconds for the same condition, and the parts were run again.
- Memory: the same work (14 experiments, all panels, undo) six times over took the heap from 10.3 to 11.8 MB, with smaller steps each time.
- First load of the page: 256 kB (P5: 253 kB).

## P5: completed

**Fault Hunt (section 12)**
- 11 challenges in two labelled groups: 8 circuit faults and 3 measurement faults. They cover every example of the section: reversed diode, broken cord, wrong socket, open part, wrong bias, supply at its limit, clipping, part beyond its rating; unsuitable meter function, wrong lead placement, wrong scope coupling.
- The fault is part of the simulated bench. All meters, the scope, every socket and every cord can be used freely. Views that would show the fault (schematic of the wiring, X-ray, current, heat by name) stay shut until the end.
- The student records readings as evidence and marks each as normal or a symptom. A diagnosis names a place and a fault. It is simulated with that fault, compared with the student's own readings, and answered from them: agrees, contradicted by reading n, or true but not the cause.
- Repair is done on the bench and checked by simulation at the points of the challenge.
- Marks out of 100: choice of measurements 25, symptoms 10, evidence that rules out other causes 20, diagnosis 20, repair 15, physics 10. Each hint after the first costs 5. The right answer alone, without readings, is worth little. Asking for the solution gives no marks for the diagnosis.
- Hints go from a thought to a place to measure. After the end: cause, what was ruled out, a question, and *Show it on the bench*.
- The student's own bench is kept aside, survives a reload, and comes back on leaving. Nothing of a challenge can enter a save or a result table.

**Contextual guide (section 17)**
- *Guide me* reads the real bench: experiment, step, wiring, solution, instruments, table. Order: no valid solution, wrong board, wrong cord, overloaded supply, burnt part or fuse, missing part, missing cord, leads, meter function, generator, power, starting knobs, what the meter or scope shows, next empty cell, next circuit, analysis.
- Points are compared electrically: another socket on the same line is right too. A wrong cord and a missing one are told apart.
- Each remark has up to three levels, given only when asked for: a thought; the place, with rings and the points in the schematic; the way of the cord and an offer to do this one thing.
- It explains OL, zero current, clipping, a trace that is too small or squeezed, and a coupling that hides the mean. Causes that the circuit does not prove are worded as likely.
- The same remark is not repeated while nothing changes; optional ones can be left.
- *Show me* asks before it touches the student's own cords or parts: keep them and add what is missing, or replace. It then says what changed and offers one Undo. Cords laid by the app have a dashed line along them, also after saving.

**Onboarding (section 18)**
- 11 short steps on a practice circuit. Ten are done by hand, and the card notices the action itself: move and zoom, lay a cord, remove one, measure, turn a knob, open the scope, read a trace, experiments and tables, analysis views, saving.
- Offered once after the first intro, beside the bench. Every step can be skipped, the tour ended at any time. It starts again from Help. The student's bench is kept aside and comes back, also after a reload.

### Behaviour that changed in P5

The solver, the boards and the accepted readings of the 58 steps are unchanged.

| Before | Now | Why |
| --- | --- | --- |
| Rings on the next sockets were always on | the guide is off until asked for, and points only from the second level on | section 17, hints on request |
| *Show me* replaced everything on the bench at once | it asks if there is work of the student's own | section 17, never overwrite silently |
| All cords looked alike | cords laid by the app are dashed | section 17 |
| Exp. 3, bridge rectifier (Fig. 3.9): CH1 at 5 V/div | 10 V/div | correction: the tops left the screen at 5 V/div |
| Sounds were requested before the first touch | only after it | browsers refuse them and logged warnings |

### Test results of P5

| Check | Result |
| --- | --- |
| Type check, production build | pass |
| `npm test` | 553 / 553, none skipped (P4: 392) |
| `npm run test:sim`, `npm run test:boards`, `scripts/exp-test.ts` | pass |
| `npm run test:browser` | 434 / 434 (P4: 324) |

- `tests/hunt-teach.test.ts`, `hunt-real.test.ts`: every challenge in both modes. The healthy bench works and the found one does not; the readings of a model solution show the symptom and rule out the other suspects; the true cause gives the readings; the repair works; starting again gives the same bench.
- `tests/guide.test.ts`: each kind of remark on real benches, its order, its levels, and silence when nothing changed.
- `tests/store.test.ts`: a borrowed bench and its return, also over a reload; *Show me* with the student's own cords.
- Browser: one hunt, the guide and the tour from start to end, on a desktop and a phone, in both languages. 44 px buttons, cards on the screen, marked sockets not covered. All 11 challenges show their solution and its place.
- One run of the time measurement gave 109 ms for a knob with all views on (limit 100 ms), directly after other suites had loaded the machine. Five further runs gave 38 to 56 ms; the P4 build measured beside it gave 33 and 41 ms. It is taken as noise of the machine.
- CPU slowed 4×, 90th percentile: knob / cord 25–32 / 37–50 ms with the views off, 38–56 / 65–70 ms with all on; a typed value 36–45 ms, another stage 50–63 ms. An emulation, not a phone.
- First load of the page: 253 kB (P4: 247 kB). Hunt, guide and tour load after the bench.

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

https://eleclab.vercel.app runs P6 (commit `32e35e8`). The browser suite of P6 against it passed on 2026-12-23, 575 / 575 (Chromium, desktop, emulated phones and tablet), storing the offline copy included. The part `tour` timed out once while five parts ran against the site at the same time, and passed when run again. After V2 Stage 2 was merged (`500135f`) the part `walk` passed there; the other parts ran on the local production build only.

## Not verified

- A real iPhone or any Safari/WebKit. Everything was checked in Chromium, with emulated phones and tablets.
- A real screen reader (VoiceOver, TalkBack, NVDA). Names, roles and announcements were checked in the page, not by ear.
- Installing on a real Home Screen.
- Printing from a real iPhone. The PDF was made and looked at in Chromium.
- How well hints, tour and marks work for real students: nobody has tried them yet.
- Agreement with the physical bench: no measurements of the real boards were available. Real Lab mode is an example of a real bench, not a copy of this one.

## Known limitations

- The first visit needs a connection. Afterwards the browser may still delete the copy and the saved work, for example when space is short or, in Safari, after a week without a visit. Help says so.
- An app added to an iPhone's Home Screen has its own storage: work done in the browser does not appear there. It can be moved with export and import.
- With all views on, a knob can take longer than 100 ms on a slow device (see the test results of P6).
- One of the 400 random test networks of the solver has no solution found; it is reported as such, not as a reading.
- How two parallel cords share a current is assumed (0.05 Ω per cord); the screen says so.
- The relay's contacts are not simulated. Parts that are only printed on the boards are left out of the schematic.
- With very many cords a line that finds no free way is drawn straight and dashed across the others.
- A challenge has one fixed fault. Its values do not change from one attempt to the next, so a student can remember the answer.
- The guide judges the wiring by the step that is chosen. On a free circuit it only comments on supplies, burnt parts and instruments.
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

- The appearance is a setting of the device, not of an experiment: it is in no save and no undo.
- The bench is dimmed in the dark, not recoloured: cords, sockets and displays are recognised by their real colours.
- The report is always light, because it is a sheet of paper.
- The offline copy never replaces a running version by itself.
- Names printed on the equipment (AMPLITUDE, block a, RUN/STOP) stay in English in both languages.
- Work stays on a feature branch and goes through a pull request. Merging and going on to the next stage were approved in general on 2026-12-23.
- The browser signs in at Supabase itself, without its library (it would add more than the whole account page): a small client of our own does the few calls.
- The account button is left out, not greyed out, when no backend is configured.
- Reference checks use independent code with the same part parameters; parameters are not tuned to make a test pass.
- The multimeter's random last digit was removed: a display must equal the captured reading.
- Loading and burden stay on in Teaching mode: switching them off would hide why a wrong connection reads wrong.
- Deviations in Real Lab are fixed by the part's name, so a measurement can be repeated.
- Formulas for the comparison are separate from the simulator, so that one can show an error in the other.
- A challenge uses the first reading of an instrument as it stood; the comparison is simulated for that very bench, not looked up.
- Weights of the marks and the cost of a hint are the app's own; the document names the criteria but no numbers.
- The fault is hidden from the interface, not from someone who reads the browser's storage. It is a learning tool, not an exam.
- The tour uses its own bench instead of the student's, so that nothing has to be undone afterwards.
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
| Zooming the page with the browser (24, 26) | a pinch belongs to the bench, and the document asks for no accidental browser zoom; the bench has its own zoom, and the text of panels and bars its own size (*More → Text size*, 100 to 150 %) | nothing more |
| The schematic from the keyboard (24, 26) | its values are in the *Table* view, which can be reached | the bench's arrow keys for the schematic |
| Moving an oscilloscope or a multimeter panel without a pointer (26) | they open in a place where they can be used | arrow keys on the title bar |
| Check with Safari and screen readers (24, 26) | not available here | a real iPhone with VoiceOver |
| Random or changing faults (12) | every challenge must be proven solvable; fixed ones are | proof of a solution for each variant, for example by the test suite |
| Showing the ring on a printed part after a hunt (12) | parts printed on a board have no outline of their own; they are picked out in the schematic | outlines of the parts in the board data |
| Tour offered again after a new version (18) | it is not to be forced on anyone; Help has it | – |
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

## Acceptance criteria (section 33)

**Met** means tested here. **Met, with a limit** names what is missing. **Open** is not claimed.

| Criterion | State | Basis |
| --- | --- | --- |
| **Scientific** | | |
| Existing simulation behaviour preserved and validated | met | accepted readings of all 58 steps, independent solver, formulas |
| Wiring and schematic synchronized | met | `schematic.test.ts`, browser part `views` |
| X-ray reflects the solution | met | same nodes as the meters, `analysis.test.ts` |
| Current view reflects branch currents | met, with a limit | the share of parallel cords is assumed, and the screen says so |
| Thermal behaviour follows the model | met, with a limit | power is calculated; time constants and failure point are assumed |
| Instruments respond to settings, connections, limits | met | `instruments.test.ts`, browser part `instruments` |
| Scope waveforms and measurements agree with the signal | met, with a limit | no aliasing |
| Hunts give real, reproducible conditions | met | all 11 in both modes |
| Comparisons and charts use traceable values and formulas | met, with a limit | several part data are assumed ranges and marked |
| No fabricated or contradictory readings | met | no solution means blank instruments; all views share one analysis |
| **Educational** | | |
| Predict, build, measure, analyze, explain | met | browser part `workspace` |
| Useful theory-versus-measurement comparison | met | every table with a formula |
| Tables and charts consistent | met | `work.test.ts`, `workspace` |
| Reports reproduce state and measurements | met | same |
| Guidance reacts to experiment and circuit | met, with a limit | on free circuits it only comments on supplies, parts and instruments |
| Onboarding useful, optional, repeatable | met, with a limit | optional and repeatable are tested; no student has tried it |
| Nothing silently removed | met | 8 experiments, 58 steps as before |
| **UI and usability** | | |
| Looks like a professional engineering product | open | a judgement for the lab's staff; screenshots were reviewed |
| New panels integrate with the design | met | one set of tokens and controls |
| Light and dark legible and consistent | met | contrast measured on every surface |
| Arabic and English complete and correctly directed | met, with a limit | searched by program and by eye; not proofread by a second person |
| Mobile, tablet, desktop usable | met, with a limit | emulated devices, no real iPhone or Safari |
| No dependence on hover | met | touch tests |
| Animations show states | met | none hides a delay; reduced motion respected |
| Failures give feedback and recovery | met | missing files, no solution, broken save file |
| **Reliability** | | |
| Build, type check, regression tests | met | table above |
| All step configurations validated | met | 58 of 58 |
| No known serious regression | met, with a limit | a knob with all views on can pass 100 ms on a slow device, as in P5 |
| Production verified as far as possible | met | P6 fully on the live site, see [Live site](#live-site) |
| Remaining limitations documented | met | this file and `docs/SIMULATOR.md` |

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
