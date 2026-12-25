# Design decisions

State: **25 December 2026. The four directions below (D7) and Waterline after them (D8) were turned down by the owner. The present proposal is the Workbench (D8). It waits for his decision. The production interface has not been changed.**

The four prototypes live outside this repository, on the owner's private review page "ElecLab: four ways around your bench". They were built from commit `9008c30`.

## Decisions

### D1. The equipment stays exactly as it is
**Decided by the owner on 24 December 2026.** The oscilloscope, the multimeters, the bench, the kits and the boards are not redesigned. An earlier round had redrawn them and is not continued.
*Consequence:* every concept mounts the lab's real bench component. Design work is limited to what stands around it: the way in, guidance, camera, feedback, missions, analysis, report.
*Check:* the drawing of the bench was compared with the live site: 2,640 elements and nine printed fronts, the same in all four.

### D2. One engine
All numbers come from the lab's solver, its verdict on the wiring, its Fault Hunt, its "what if" and its report. A concept may show them differently but may not calculate anything of its own.

### D3. Four directions that differ in how one moves
Four colour schemes for one layout would not have been a choice. Each direction therefore answers the question "what do I move through?" in its own way.

| Direction | One moves through | Look | Prediction | Progress |
| --- | --- | --- | --- | --- |
| Closer | distance | realistic | a number | a row of ticks |
| The page | a text | editorial | a blank in a sentence | what is blue |
| Tape | time | instrument | a line on the chart | left of the pen |
| Case | evidence | bold | a bet on one of four | answers still standing |

### D4. Help follows the work done by hand
See the table in [interaction-patterns.md](interaction-patterns.md). It can always be overruled by the student.

### D5. Interest comes from the subject
Predictions, looking inside, what if, faults. No points, streaks, mascots or timers. Reason: decoration costs attention (see [reference-library.md](reference-library.md)), and the aim is that students come back for the lab, not for a counter.

### D6. The approval comes before the production work
Nothing of this enters `src/` until the owner names a direction or a combination.

### D7. Two worlds, one line: Waterline
**Asked for by the owner on 24 December 2026**, who judged the four directions of D3 a failure: merge *Bench* (the coloured ground, large letters, things one can touch) and *Sea Level* (the sea is 0 V, voltages are heights) of the first round, with the equipment unchanged (D1), and with a new look, experience and transitions.

One rule carries the whole design: **above the line is dry, below it is water.**

| Step | Picture | What the line does |
| --- | --- | --- |
| Choose | a sea with eight coloured islands, on each one real component | everything is sea |
| Predict | the horizon; the student sets a flag on a pole that stands in the water | it is 0 V of the pole |
| Wire | the real bench on the ground colour of the experiment | the edge of the text, and the measure of progress |
| Measure | the water rises over the bench, the bench tilts, the voltages rise as columns out of its own sockets | it is the surface, 0 V |
| Understand | the camera sinks to the horizon and the landscape is the graph | it is the axis of the graph |
| Report | the sheet comes up out of the water | |

*The bench in the relief is the bench itself*, not a picture of it: the same live drawing is tilted by the camera, and the columns are drawn over it. The displays go on working. The board's print shows through clear shallow water where the circuit is; the rest lies in deep water, so attention goes where it is needed.
*Moving between dry and flooded* is one gesture: pull the edge of the water up or down. It can be stopped half way and let go.
*Checked:* the source of the lab in the prototype is identical to `9008c30`, and the nine printed fronts are the same. The half-wave, full-wave and bridge-with-capacitor circuits were wired, measured and reported by hand by scripts, on phone and computer, in Arabic and English; three fault missions were solved in it; no automatic accessibility finding at 1440, 820 and 390 px.
*Open:* tried in Chrome only and without a graphics card, so how smooth it is on students' phones is not known. A device without WebGL gets the same steps, flat. Only Experiment 3 is complete, and Experiment 1 has its diode test.

### D8. A tool, not a game: the Workbench
**Asked for by the owner on 25 December 2026.** He turned Waterline down: it distracted, and it looked like a cartoon game. He wants something professional, restful for the eye and smooth to use. The equipment stays unchanged (D1).

| What was wrong in Waterline | What the Workbench does |
| --- | --- |
| Large coloured grounds and a sea | Neutral surfaces and one accent. The equipment is the only thing with colour. |
| Every step moved the camera and the layout | Two places that never move: the task at the side (below, on a phone) and the bench. Measured: no box changes its place between the steps. |
| Waves, flags and rings that moved by themselves | Nothing moves unless it is touched. Measured: no running animation, and two pictures of the screen 1.3 seconds apart are the same. |
| Islands instead of a list | A plain list of experiments with a piece of the real board beside each name |
| Metaphors to learn | Five steps by name: Predict, Wire, Measure, Analyse, Report |

*One thing at a time.* The panel gives one instruction with one action in it, and one filled button. A connection is written as "from" and "to" with the colour of its cord, and the next cord is taken in that colour.
*The multimeter's display is repeated beside the button that saves the reading*, so on a phone nobody looks for it on a small bench.
*Voltages as heights are kept, because they explain,* but only as a view that is asked for: the real bench tilts once in less than a second, the rest of it fades, and the circuit's own lines stand up in one quiet colour scale. It stands still; the student moves the moment with a slider, or presses play.
*The camera:* on a computer one view for the cords and one for the instruments. On a phone it goes to the two sockets of the present step, because a finger needs them large.
*Checked by scripts, in Chrome:* five of the six rectifier circuits from the prediction to the report by touching sockets (half wave on phone, on phone held sideways and on computer, the others on one of them; both languages), the diode test, three fault missions, quick jumps between the steps, no WebGL. No automatic accessibility finding at 1440, 820 and 390 px. The lab's source in the prototype is identical to `9008c30`.
*Open:* no student has used it, no real phone, no Safari. The half wave with a capacitor was not run by hand. On a phone held sideways the diagram's letters are 10.5 px high. The large control panels of the instruments, named saves, accounts, print and the Teaching and Real Lab switch have no place in it yet.

## How the known problems are answered

Most important first. "Today" is the live site on 24 December 2026, after pull request 34.

| Problem | Today | In the concepts |
| --- | --- | --- |
| Readings: lost minus sign, wrong digits | Solved. Sign and digits are right; 92 selected tests on readings, wiring and reports pass | Same engine and same displays |
| Report claims more than was done | Solved. Open items are listed | Same report; it also says whether the wiring was done by hand or by the app |
| Instructions cover the sockets | Solved on a computer. On a phone, bars and a strip still lie over the bench | Text has its own ground; nothing lies on the bench while wiring |
| Wiring lost | Solved for each experiment | Kept, also after closing the browser and after a mission |
| Several signs of progress | A list "Done: 2 of 10" and four stages above it | One sign in each direction |
| Too many controls | 35 visible while wiring on a computer, 18 on a phone | 12 to 24 and 10 to 12 |
| Hard to use on a phone | Bench cropped by bars | Camera goes from socket to socket; undo beside the sentence |

Measured at the same step, before the first cord:

| | Controls, computer | Controls, phone | Bench, computer | Bench, phone |
| --- | --- | --- | --- | --- |
| Live lab | 35 | 18 | 70 % | 71 % |
| Closer | 16 | 12 | 65 % | 50 % |
| The page | 24 | 11 | 54 % | 42 % |
| Tape | 12 | 10 | 63 % | 55 % |
| Case | 15 | 10 | 45 % | 36 % |

The live lab shows more bench because its bars float over it. The concepts give up some of that area so that nothing covers a socket.

## Trade-offs, without a ranking

| Direction | Strongest at | Pays with |
| --- | --- | --- |
| Closer | the least to learn; the bench is the interface | long explanations have little room; the camera moves often |
| The page | explaining; the report writes itself | asks for reading; needs a well-written page for every experiment |
| Tape | AC, going back, seeing how a result was reached | the densest; long sessions need a way to fold the paper |
| Case | a reason to go on; teaches how to conclude | the smallest bench; needs good wrong answers for every circuit |

## What was tested

In Chrome only, by scripts that touch the screen as a finger would, and by looking at the pictures they took. No person other than the designer has used the prototypes.

- The full-wave experiment by touching sockets, from prediction to report (14 acts; 9.00 V AC, 3.714 V DC, 4.61 V ripple), on a computer and on a phone, in Arabic and in English. Tape was run on a phone in Arabic only.
- Three fault missions (negative output, no output, half the output), each in at least two directions, from the first reading to the repair. The student's own bench came back each time.
- The six rectifier circuits and the diode test: same readings in all four.
- Work kept after closing the browser and after changing experiment.
- Looking inside, one instant of the period, what if, rewinding the tape.
- Automatic accessibility check, overflow, text size and targets at 1440, 820 and 390 px and on a phone held sideways. One exception: the strip printed in Tape's report is 12 px on a phone.

## What is simulated or missing in the prototypes

- Experiment 3 is complete and Experiment 1 has its diode test. The others are listed and say that they are not in the prototype.
- The drawing inside the diode follows the calculated state but is not to scale.
- Not included: the large control panels of the oscilloscope and the instruments, named saves, accounts, print, the Teaching and Real Lab switch. The chosen direction must give each of them a place.
- The four answers in Case were written by the designer, not collected from students.
- Tape keeps the last 90 marks.

## What only students and teachers can tell

1. Can someone who has never seen the lab make the first connection without help? Two or three students per direction, ten minutes each, are enough to see it.
2. Does help recede too early or too late? (thresholds 1 and 3)
3. Which wrong answers do students of this course really give?
4. Do they come back without being told to?
5. Does it work on the phones they own, in Safari, in sunlight, and with a screen reader? None of this has been tried.

## Next step

The owner approves the Workbench, or says what to change in it. Then, in this order: a list of every function of the present lab with its place in the new interface; Experiment 3 in production behind a switch; a trial with students; the other experiments.
