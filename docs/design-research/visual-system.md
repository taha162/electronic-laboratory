# Visual system

What is common to every direction, then Waterline, which waits for approval, then the four earlier directions, which were turned down and stay as a record (see design-decisions.md, D7).

## Fixed: the equipment

The trainer, the boards, the oscilloscope, the multimeters, cords, clips and probes keep their drawing, colours, lettering, proportions and behaviour. The interface around them takes nothing from their look: no knobs, no screws, no leather, no glowing displays. The near view of a display is the lab's own drawing, enlarged.

## Common to all directions

**Meaning of colour.** These are not free to use for decoration.

| Colour | Means | Light | Dark |
| --- | --- | --- | --- |
| Channel 1, input | yellow family | `#7b6a00` | `#e8cf4a` |
| Channel 2, output | blue family | `#0d6d94` | `#6cc6ec` |
| Positive lead | red | `#c81e1e` | `#ff7b70` |

The page and Case shift these two traces to fit their ground but keep them apart in lightness as well as in hue. The P and N sides of a junction and its holes and electrons have their own pairs in each direction, always with a letter or sign beside them.

**One accent.** Each direction has one colour for "here" and "do this".

**Size.**

| | |
| --- | --- |
| Running text | 16 to 20 px, never under 13 px |
| Line height | 1.5 to 1.6 in English, 1.75 to 1.95 in Arabic |
| Targets | 44 px |
| Digits | tabular, with a space before the unit |

**Shape.** Straight edges, no shadows, no cards inside cards. Space and one line separate things.

**Type in two scripts.** Each direction pairs one Latin and one Arabic face under a single family name. Both files must declare the same range of weights, or the browser ignores one of the scripts. Arabic gets no letter spacing, more line height and slightly larger text. No capitals are used for labels.

**Motion.** About a quarter of a second for a change of state. The bench moves with the lab's own camera. The AC period runs 300 times slower than 50 Hz, and only when asked. With "reduce motion" everything arrives at once.

**Report.** Black on white paper in all directions and both themes, because it is printed.

## Waterline

*Two fields and one line. The ground of the experiment above, the sea below.*

| | Light | Dark |
| --- | --- | --- |
| Sea | `#0c6577`, shallow `#48b9ba` | `#082b38`, shallow `#17697c` |
| Text on the sea | `#ffffff`, second `#cfecec` | `#ffffff`, second `#a5ccd1` |
| Text on the ground | `#0b2228` | `#fdf6e4` |
| Main button, "here" | `#ffce3d` | `#ffce3d` |

Ground, one for each experiment: diodes `#f2674b`, clippers `#b3bf3a`, rectifiers `#ebb02b`, transistor `#e8dcc3`, amplifiers `#e97f9b`, switch `#ef8b3e`, FET `#a893d8`, RC and RL `#8fc7e8`. In the dark they are mixed with a warm black.

Height colours: blue below the surface, cream at 0 V, then orange to deep red. The height says the same without the colour.

Type: Kufam for Arabic and Archivo, a little wide, for Latin headings; Readex Pro for text in both scripts.

Motion: one camera for everything, 1.2 to 2.7 seconds for a change of step, and each change can be interrupted. With "reduce motion" there are cuts and one still instant.

## Closer

*Realistic. The interface is written on the table.*

| | Light | Dark |
| --- | --- | --- |
| Ground (the table) | `#dedcd6` | `#22262b` |
| Text | `#1a1d1c` | `#eef0ee` |
| Accent | `#0a665b` | `#63d3c3` |

Type: Alexandria for both scripts, 400 to 700. Signature: the distance line at the side, from the shelf to the inside. Layout: bench full width, one line of text under it. No panels.

## The page

*Editorial. Print is black, the student's hand is blue.*

| | Light | Dark |
| --- | --- | --- |
| Paper | `#ffffff` | `#15171c` |
| Print | `#15171c` | `#efeee9` |
| Pen | `#1b3fc7` | `#a3b8ff` |
| The line now | `#eaeffd` | `#232b47` |

Type: Newsreader with Noto Naskh Arabic for print, Playpen Sans and Playpen Sans Arabic for the hand. Signature: values in blue handwriting inside printed sentences. Nothing else may be blue. Layout: text 46 %, bench 54 %; on a phone the bench is above.

## Tape

*Instrument. Chart paper and one red pen.*

| | Light | Dark |
| --- | --- | --- |
| Ground | `#dfe4de` | `#1b211d` |
| Paper | `#f7faf5` | `#161d19` |
| Ruling, fine and strong | `#dbe8d8`, `#b5cdb1` | `#223029`, `#35503f` |
| Pen | `#c0261c` | `#ff8274` |
| Main button | `#1d4d33` | `#93d6ab` |

Type: Archivo with Vazirmatn, slightly narrow. Signature: the paper that is pulled back. The pen's red marks "now" and what is asked for next, nothing else. Time runs from left to right in Arabic too. The ruling matches the scale: a strong line is a printed value.

## Case

*Bold. One flat colour, very large letters, one thick line.*

| | Light | Dark |
| --- | --- | --- |
| Ground | `#ff9c78` | `#2b0f1f` |
| Text | `#2b0f1f` | `#ffb79c` |
| Evidence card | `#fff6f1` | `#43202f` |

Type: Bricolage Grotesque with Cairo for text; Bricolage narrow and Lalezar for the question. Signature: the line that crosses an answer out. The bench keeps its own neutral ground, so the coral never touches the equipment.

## If parts are combined

One direction gives ground, type and accent. A part taken from another direction brings its *behaviour*, not its colours. Three combinations need care:

- **Tape's paper in another direction:** the red pen becomes that direction's accent, or there are two accents.
- **Case's crossing line in The page:** drawn with the blue pen, because the student does it.
- **Closer's distance line beside a text column:** needs the bench to be at least half as wide as the screen.
