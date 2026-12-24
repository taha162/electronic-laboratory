# Reference library

What was looked at on 24 December 2026 before any new interface was drawn, what makes each thing work, and what ElecLab can take from it.

Every note is an observation of ours, written after opening the source. Nothing is copied: no assets, no layouts, no brand marks. Third-party screenshots are not kept in the repository. **How seen** says how deep the look went:

- **used**: operated on the live site (dragged, built, scrubbed, scrolled);
- **seen**: the live page was opened and read, not operated in depth;
- **page only**: only the maker's presentation page was open to us, not the product.

## Learning by handling

| Source | How seen | What makes it work | Principle | Problem it solves | In ElecLab |
| --- | --- | --- | --- | --- | --- |
| [PhET Circuit Construction Kit: AC Virtual Lab](https://phet.colorado.edu/en/simulations/circuit-construction-kit-ac-virtual-lab) | used: dragged a battery and a wire out, joined them, opened the panels | The play area takes most of the screen and starts empty. Parts sit in one narrow tray, four switches on the other side, everything rare behind one "Advanced" line. Every end that is still free wears a dashed ring, and the ring goes when the end is joined. | Implicit scaffolding: the screen itself makes the next sensible act obvious | "What do I do first?" without a tutorial | Yes. The bench must be the first and largest thing. Rare controls go behind one door. A ring marks only what is still open. |
| [Falstad CircuitJS](https://www.falstad.com/circuit/circuitjs.html?startCircuit=rectify.txt) | used: its half-wave rectifier, running | Current is moving dots, voltage is colour, and the traces of source and load stand side by side under the circuit | Cause and effect in one glance | The invisible is visible without asking | Yes, for input beside output. Not its toolbars: the text is tiny and the controls are dense. |
| [Ciechanowski, Mechanical Watch](https://ciechanow.ski/mechanical-watch/) | used: dragged the first slider through its range | One slider takes the *same* watch apart, layer by layer, and closes it again. The object never leaves the page and never changes its angle. | Going deeper without going elsewhere | Losing the thread when an explanation opens on another page | Yes. It is the strongest single idea found: from the bench to the board to the inside of the diode as one movement. |
| [Ableton Learning Synths](https://learningsynths.ableton.com/) | used: closed the notice, dragged in the first box | One empty box, the word "Drag" on it, a sound at the first touch. Names come afterwards. | One control, one consequence, then the word for it | Vocabulary before experience | Yes. Let a student turn VR4 and see the ripple change before the word "ripple". |
| [Up and Down the Ladder of Abstraction](https://worrydream.com/LadderOfAbstraction/) | seen: read, scrolled through the figures | The same case is shown as one moment, then as its whole path, then for all values of one parameter, and always leads back down | Step between a concrete moment and the whole | A graph that no longer means anything | Yes. One instant of the wave, one period, the whole session. |
| [Parable of the Polygons](https://ncase.me/polygons/) | seen | A small puzzle comes before the explanation, and the last page is a free sandbox | Ask first, explain second, then let go | Passive reading | Yes, as the order inside a circuit: question, bench, reason, free try. |
| [Chrome Music Lab, Oscillators](https://musiclab.chromeexperiments.com/Oscillators/) | seen | One figure per page; it can be dragged anywhere | One idea per screen | Overload on phones | Partly. Good for the inside of one component, too thin for a whole experiment. |
| [Scan of the Month](https://www.scanofthemonth.com/) (Lumafield) | seen: the page, not a full scan story | Everyday objects seen through their own walls, keeping their outline | The inside inside its outline | Schematic views that no longer look like the thing | Yes: the diode's inside stays framed by the diode. |
| [SQL Murder Mystery](https://mystery.knightlab.com/) | seen: the opening page | A dry tool is taught by one question worth answering | A question gives every step a reason | "Why am I doing this?" | Yes: faults as questions. Without the detective costume. |
| [Return of the Obra Dinn](https://obradinn.com/) | page only | Known for confirming conclusions in groups, not singly, so that guessing does not pay | Reward reasoning, not trying | Clicking through all answers | Yes: a diagnosis is accepted only when the readings rule the other suspects out. The lab's Fault Hunt engine already works so. |
| [Virtual Oscilloscope, Academo](https://academo.org/demos/virtual-oscilloscope/) | seen | A graticule large enough to read, and next to it the few controls that matter | Large instrument, few knobs | Unreadable scopes | Confirms the need for a near view of the instrument in use. |
| [Brilliant, topics](https://brilliant.org/courses/) | seen: catalogue only | Tidy and predictable | | | Mostly a warning: a grid of equal cards says nothing about what one will do. |
| [Labster, simulations](https://www.labster.com/simulations) | seen: catalogue only | | | | A warning: marketing stands between the student and the lab. |

## Instruments and engineering tools

| Source | How seen | What makes it work | In ElecLab |
| --- | --- | --- | --- |
| [Tektronix 545](https://w140.com/tekwiki/wiki/545) (TekWiki) | seen: photographs | The screen is at the top left, where reading begins. Knobs are grouped by the quantity they change, each group is framed and named once, and colour marks what belongs together. | Group by quantity, name a group once, colour only what belongs together. |
| Our own KL-21001, FNIRSI-1013D and MT-1232 | used, in ElecLab itself | They are drawn from photographs of the real lab. A student who knows this bench knows the real one. | **They stay as they are.** See design-decisions.md, D1. |
| [Wokwi](https://wokwi.com/) | seen: a new project | The board is a true drawing on an empty grey ground; run and stop are the only buttons near it | A true drawing on an empty ground needs no frame. |
| [Tinkercad Circuits](https://www.tinkercad.com/circuits) | page only (needs an account) | | Not judged. |
| [EveryCircuit](https://everycircuit.com/app) | blocked by its own sign-up panel | | Not judged. The panel itself is a lesson: nothing may stand between a student and the first touch. |
| [NI Multisim](https://www.ni.com/en/shop/electronic-test-instrumentation/application-software-for-electronic-test-and-instrumentation-category/what-is-multisim.html) | page only | | Not judged. |
| [Rerun viewer](https://rerun.io/viewer) | seen: its welcome page | A recording is an object of its own: views above, one time line below all of them | One time line under everything, as in concept Tape. |
| [NASA Eyes on the Solar System](https://eyes.nasa.gov/apps/solar-system/#/sc_europa_clipper) | used: opened a spacecraft; read the time control | The subject fills the screen. Time is one control at the lower edge that says what it is doing ("real rate", "live"). Details stand in a panel that can be folded away. | Subject first, time as one control, state in words. |
| [earth.nullschool.net](https://earth.nullschool.net/) | seen | The whole screen is the data; one word opens every setting | The fewest possible words around the bench. |

## Craft, type and tone

| Source | How seen | What was noted |
| --- | --- | --- |
| [teenage engineering](https://teenage.engineering/) | seen | Objects on plain ground, small exact captions, no effects. Precision reads as quality. |
| [The Pudding](https://pudding.cool/) | seen: front page | Every story has its own colour and lettering, and still one can tell who made them. |
| [Ableton Live](https://www.ableton.com/en/live/) | page only | Loud lettering beside a dense tool: the two can live together if the tool itself stays quiet. |
| [Design Museum](https://designmuseum.org/) on Dieter Rams | partly: a cookie dialog covered most of the page | Nothing is quoted from it here. |
| [Dribbble, "oscilloscope"](https://dribbble.com/search/oscilloscope) | seen: the first results | Illustrations of oscilloscopes, no working interface among those visible. |
| [Webflow showcase, education](https://webflow.com/made-in-webflow/education) | seen: the first results | Course and agency sites: a slogan, a photo, a grid. The look this project should not have. |
| [Awwwards, education](https://www.awwwards.com/websites/education/) | seen: the list | Names and thumbnails only; no single site was studied. |
| [Behance, "oscilloscope interface"](https://www.behance.net/search/projects/oscilloscope%20interface) | seen: the first results | Mostly presentation boards of phone apps. |

**What the galleries taught.** They show pictures of finished screens, not how a thing behaves. For a lab the behaviour is the design, so the useful evidence came from products that could be operated.

## Research on learning

Read as abstracts. Each entry says what it supports here.

| Finding | Source | Used for |
| --- | --- | --- |
| Groups in a large class explored on average 18 of 23 features of a simulation without instructions, with little frustration, when the simulation guided them implicitly | [Moore et al., 2013](https://consensus.app/papers/details/w:bb950e1f-6669-4200-a6be-1f5501186d04/?utm_source=claude_desktop) | Fewer instructions, better affordances |
| Affordances, constraints, cues and feedback can carry the guidance and leave the student in charge | [Podolefsky et al., 2013](https://consensus.app/papers/details/w:13f5d231-c9ed-484a-8e2d-82be3ff61015/?utm_source=claude_desktop) | Rings on sockets, offered readings |
| Heavy guidance does not bring out deep thinking, and pure discovery does not work either | [Adams, 2010](https://consensus.app/papers/details/w:137ae433-cf20-4a98-8fe3-be91ed459020/?utm_source=claude_desktop) | Help in levels that recede |
| No single design of guidance is best; it depends on learner, teaching and technology (28 studies) | [Sun et al., 2022](https://consensus.app/papers/details/w:5831a3c7-cd86-4f12-abf5-838469f2c087/?utm_source=claude_desktop) | The student can always change the level of help |
| Students who only watch a demonstration understand no more than those who did not see it; those who predict first understand significantly more | [Crouch et al., 2004](https://consensus.app/papers/details/w:39aa8fa6-c853-4089-a332-525df86f51ba/?utm_source=claude_desktop) | A prediction before every circuit |
| A prediction makes a correct observation roughly 20 % more likely, whether the prediction was right or wrong | [Miller et al., 2013](https://consensus.app/papers/details/w:42c73e33-fd05-42fd-a2c2-c183ec20deb7/?utm_source=claude_desktop) | A wrong prediction is never punished |
| A simulation before the real experiment improved predictions and explanations | [Zacharia & Anderson, 2003](https://consensus.app/papers/details/w:6862bd19-153b-4f79-89dc-2ccdca5913b9/?utm_source=claude_desktop) | The bench must resemble the real one |
| Being told first can hide the structure of a problem | [Schwartz et al., 2011](https://consensus.app/papers/details/w:f5439fc7-c287-4215-a8a3-f6d92f4b3687/?utm_source=claude_desktop) | Theory after the first reading |
| Of 53 students given a faulty circuit 42 % finished; 38 % used random tinkering | [Kinsel et al., 2024](https://consensus.app/papers/details/w:36361109-23d5-46fc-9f23-b946eedd59bf/?utm_source=claude_desktop) | Missions ask for a suspect before a repair |
| Beginners start testing and repairing at once and skip naming causes and planning | [Herbert et al., 2024](https://consensus.app/papers/details/w:323600bb-ac68-46e6-8fb0-e88479c94503/?utm_source=claude_desktop) | Suspects stand in view during a mission |
| Instructors of electronics labs expect that "nothing works the first time" | [Dounas-Frazer & Lewandowski, 2016](https://consensus.app/papers/details/w:61a1c3a1-0e9c-4596-9da0-03816cea8af8/?utm_source=claude_desktop) | A fault is a normal part of the lab, not a failure |
| Interesting but irrelevant additions lower learning (50 studies, g = −0.16) by loading working memory | [Wu et al., 2026](https://consensus.app/papers/details/w:9c84ef74-6a8a-4aea-8c38-b12cf68edfad/?utm_source=claude_desktop) | No decoration on or around the bench |
| Decorative animation lowers recall compared with a still picture | [Pink & Newton, 2020](https://consensus.app/papers/details/w:dee20a98-3dd9-4d99-b4fb-3634025b2ab0/?utm_source=claude_desktop) | Motion only for physics or for a change of place |

## What could not be examined

| Source | What happened |
| --- | --- |
| Google Images | asked for a check that the visitor is human; left alone |
| Pinterest | opens, but shows no search results without an account |
| Mobbin | only its front page is open without an account |
| Land-book, Siteinspire, Figma Community, neal.fun | refused automated visits (403 or 429) or showed a security check; not bypassed |
| Godly | did not open |
| r2d3.us, de:volt | their servers did not answer that day |
| Stripe Press, bruno-simon.com | open, but too heavy for the test browser to draw; not judged |

These are gaps. Someone with accounts there may well find more, above all on Mobbin.
