# Interaction patterns

How ElecLab behaves, whatever it looks like. Each pattern names the problem it answers, what it does, and where it was tried. "All" means the four concepts described in [design-decisions.md](design-decisions.md). Principles are numbered as in [design-principles.md](design-principles.md).

## The path of one circuit

Choose → understand the question → predict → build → measure → analyse → explain → report. The steps are the lab's own four stages (prepare, do, analyse, report) seen from the student's side. A student may go back at any time. Nothing is locked except the theoretical value, which waits for a prediction or a deliberate skip.

## Building

**One connection at a time.** (principle 3) The sentence names both ends of the next cord. The two sockets wear a ring on the bench, and the bench moves to the first end, then to the second. Touching the name of an end in the sentence also goes there. When the cord is in, the next sentence comes by itself.

- The ring belongs to help level "Show me each step". At "Name the steps" there is only the sentence. At "Only the goal" there are the diagram and the count of what is joined.
- Any order is accepted. The lab checks the circuit, not the sequence.
- "Wire it for me" stays available and is recorded in the report as done by the app.

**Undo is always within reach.** On a phone it stands beside the sentence, not in a menu. In Tape the recording is the undo.

**Work is kept.** Each experiment has its own bench, readings and predictions. They survive a change of experiment, a mission and a closed browser. Clearing is a separate, named act.

## Moving around the bench

**The camera follows the act.** (principle 2) It frames what the sentence speaks about: the socket while wiring, the instrument while reading, the part while explaining. A drag or a pinch by the student always wins, and the camera does not move again until the act changes.

**Text has its own ground.** Instructions stand below or beside the bench, never on it. If space runs out the text scrolls, not the bench.

**The display comes to the reader.** The multimeter or oscilloscope in use is shown near the text as well. It is the same drawing with the same digits, not a second display with its own rounding.

## Predicting

**Bet, line, blank or number.** (principle 5) Four forms of the same act: choose one of four answers (Case), drag a line on the chart (Tape), fill a blank in a sentence (The page), type a number (Closer). The prediction is kept and shown again beside the reading and the theory.

- Skipping is possible. The report lists only predictions that were made.
- A wrong prediction gets no mark and no colour. The distance between it and the reading is the thing to explain.

## Measuring

**Offered, not automatic.** When a display shows the value that a cell needs, one button saves it, named after the value ("Save"). Nothing is saved without that touch.

**A number keeps its origin.** (principle 6) Value, unit, sign, instrument, setting, circuit and moment are stored together. The sign and the digits are those of the display.

**Only a real reading is offered.** The meters show what the real ones would show, also when nothing is connected. The button to save appears only when instrument, setting and leads fit the value that is asked for; until then the sentence says what to move.

## Understanding

**Look inside the same thing.** (principle 4) From the diode on the board to its junction in one movement and back by the same one. The drawing follows the calculated voltage and current of that diode at that instant. Its widths and speeds are not to scale, and it says so.

**One instant everywhere.** Input, output, current and junction all show the same moment of the 20 ms period. Dragging any one of them moves the others.

**What if.** The lab solves a copy of the circuit with one value changed. The bench does not change, and the changed values are shown beside the present ones.

## Finding faults

**Suspect, reading, repair.** (principle 8) A mission opens with a symptom and up to five suspects. A suspect can be crossed out only when a saved reading speaks against it; without one the lab answers "No evidence yet. Take a reading first." After the diagnosis the student repairs the circuit and measures again.

- The mission borrows the bench and gives the student's own circuit back.
- There is no time limit and no penalty. The score kept is the lab's own.

## Help

**Three levels that recede.** (principle 7)

| Finished by hand so far | Help shown | What the student sees |
| --- | --- | --- |
| no circuit | Show me each step | sentence, ring, moving bench |
| one or two circuits | Name the steps | sentence |
| three or more | Only the goal | diagram and goal, hints on request |

The student can fix any level, and the choice then stays. The numbers 1 and 3 are a first guess and need to be checked with students.

## Progress

**One measure.** Each concept has a single sign of progress. It counts what is done, not what was opened.

**Skills, not points.** Six statements such as "Tell ripple from DC" or "Find a fault by evidence" become true through work really done. No points, ranks, streaks or reminders.

## Patterns tried and rejected

| Pattern | Why not |
| --- | --- |
| A panel floating over the bench | Covers sockets sooner or later, above all on a phone |
| A tour of the screen at first start | Names before use; the first sentence teaches the same by doing |
| The near instrument appears only when needed | The bench jumped each time it came and went |
| Prediction starting again after a reload | Punishes a break; it now continues at the first open question |
| Red marks and sounds for "wrong" | A reading is never wrong, only unexplained |
| Redrawn, simplified equipment | Tried in the first round and turned down: see D1 |

## Every control, in every pattern

- works with a finger, a mouse and the keyboard; the target is at least 44 px, except names inside a running sentence;
- keeps the name of the act: the button "Save" saves;
- in Arabic the page mirrors; instruments, formulas, sockets, diagrams and time axes do not;
- holds still when the system asks for less motion.
