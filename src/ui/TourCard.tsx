"use client";
/**
 * A short introduction in which the student does each thing once on a small practice circuit.
 * The student's own bench is kept aside and comes back at the end, wherever the tour is left.
 */
import { useEffect, useRef, useState } from "react";
import { DEFAULT_LEADS, DEFAULT_SCOPE, defaultKnobs, snapshotOf, useBench, type BenchState, type Snapshot } from "@/store/bench";
import type { L10n } from "@/lab/experiments";
import { buildCircuit } from "@/lab/netlist";
import { CoachCard } from "./Coach";
import { Icon } from "./icons";
import { setWelcomed, startTour, useTour } from "./tourStore";
import { isPhoneScreen } from "./usePhone";
import { useUi } from "./uiState";

/** VR1 as a divider still without its supply, the generator on the scope, and one cord too many; no lead covers a socket that a step needs */
const practice = (labMode: Snapshot["labMode"]): Snapshot => ({
  moduleId: "kl23001",
  wires: [
    { id: "T1", a: "tr:vr1.c", b: "tr:ps.gnd4", color: "black", kind: "wire" },
    { id: "T2", a: "tr:vr3.a", b: "tr:spk.p", color: "yellow", kind: "wire" },
  ],
  leads: { ...DEFAULT_LEADS, "osc.ch1": "tr:fg.out", "osc.ch1g": "tr:fg.gnd", "dmm.com": "tr:vr1.c" },
  knobs: { ...defaultKnobs(), vr1: 0.5 },
  power: true,
  scope: { ...DEFAULT_SCOPE, tdiv: 2e-3 },
  dmmMode: "dcv",
  dmm2Mode: "dca",
  customParts: [],
  damaged: [],
  fuses: [],
  labMode,
});

interface Step {
  id: string;
  title: L10n;
  say: L10n;
  /** the same with a finger, where it differs */
  touch?: L10n;
  marks?: string[];
  pair?: [string, string];
  view?: string;
  /** has the student done it? `was`: the bench when the step began */
  done?: (s: BenchState, was: BenchState) => boolean;
  /** what was seen by doing it */
  seen?: L10n;
  leave?: () => void;
}
const closePanel = () => useBench.setState({ panel: "none" });
const joined = (s: BenchState, a: string, b: string) => {
  const { nodeOf } = buildCircuit(snapshotOf(s));
  return nodeOf(a) === nodeOf(b);
};
/** where the bench stands on the screen: a drag or a zoom changes it */
const place = () => {
  const r = document.querySelector('[data-jack="tr:ps.gnd"]')?.getBoundingClientRect();
  return r ? { x: r.left, y: r.top, w: r.width } : null;
};

const STEPS: Step[] = [
  {
    id: "move",
    title: { en: "Move and zoom", ar: "التحريك والتكبير" },
    say: { en: "Drag the bench to move it and turn the mouse wheel to zoom. A double-click goes in, and another comes back out. Try it.", ar: "اسحب الطاولة لتحريكها، وأدر عجلة الفأرة للتكبير. النقر المزدوج يقرّبك، ومرة أخرى يبعدك. جرّب." },
    touch: { en: "Drag the bench with one finger and zoom with two. A double-tap goes in, and another comes back out. Try it.", ar: "اسحب الطاولة بإصبع وكبّر بإصبعين. النقر المزدوج يقرّبك، ومرة أخرى يبعدك. جرّب." },
    view: "seat",
    seen: { en: "The buttons in the bar below jump to a part of the bench: meters, board, oscilloscope…", ar: "أزرار الشريط السفلي تنقلك مباشرة إلى جزء من الطاولة: العدادات، اللوحة، الراسم…" },
  },
  {
    id: "cord",
    title: { en: "Lay a cord", ar: "وضع سلك" },
    say: { en: "Click the +5 V socket, then socket A of VR1. You can also drag from one to the other. This gives the potentiometer its supply.", ar: "انقر مقبس \u2066+5 V\u2069 ثم المقبس \u2066A\u2069 في \u2066VR1\u2069. ويمكنك أيضًا السحب من أحدهما إلى الآخر. هكذا تأخذ المقاومة المتغيرة تغذيتها." },
    touch: { en: "Tap the +5 V socket, then socket A of VR1. You can also drag from one to the other. This gives the potentiometer its supply.", ar: "المس مقبس \u2066+5 V\u2069 ثم المقبس \u2066A\u2069 في \u2066VR1\u2069. ويمكنك أيضًا السحب من أحدهما إلى الآخر. هكذا تأخذ المقاومة المتغيرة تغذيتها." },
    pair: ["tr:ps.p5", "tr:vr1.a"],
    done: (s) => joined(s, "tr:ps.p5", "tr:vr1.a"),
    seen: { en: "Several cords may share one socket. Their colour is chosen in the bar below.", ar: "يمكن لعدة أسلاك أن تشترك في مقبس واحد. ولونها يُختار من الشريط السفلي." },
  },
  {
    id: "remove",
    title: { en: "Take a cord out", ar: "إزالة سلك" },
    say: { en: "The yellow cord does nothing here. Click it: colours and a red ✕ appear above it. Press the ✕.", ar: "السلك الأصفر لا فائدة منه هنا. انقره: تظهر فوقه ألوان وعلامة ✕ حمراء. اضغط ✕." },
    touch: { en: "The yellow cord does nothing here. Tap it: colours and a red ✕ appear above it. Press the ✕.", ar: "السلك الأصفر لا فائدة منه هنا. المسه: تظهر فوقه ألوان وعلامة ✕ حمراء. اضغط ✕." },
    marks: ['[data-jack="tr:vr3.a"]', '[data-jack="tr:spk.p"]'],
    view: "@tr:vr3.a,tr:spk.p",
    done: (s) => !s.wires.some((w) => w.id === "T2"),
    seen: { en: "Undo brings a cord back, also one taken out by mistake.", ar: "زر التراجع يعيد السلك، حتى الذي أُزيل بالخطأ." },
  },
  {
    id: "meter",
    title: { en: "Measure a voltage", ar: "قياس فولتية" },
    say: { en: "The black lead of multimeter 1 is on the ground already. Click its red lead, then socket B of VR1, the moving contact.", ar: "الطرف الأسود للملتيميتر \u20661\u2069 على الأرضي من قبل. انقر طرفه الأحمر ثم المقبس \u2066B\u2069 في \u2066VR1\u2069، وهو الطرف المتحرك." },
    touch: { en: "The black lead of multimeter 1 is on the ground already. Tap its red lead, then socket B of VR1, the moving contact.", ar: "الطرف الأسود للملتيميتر \u20661\u2069 على الأرضي من قبل. المس طرفه الأحمر ثم المقبس \u2066B\u2069 في \u2066VR1\u2069، وهو الطرف المتحرك." },
    pair: ["dmm.v", "tr:vr1.b"],
    done: (s) => !!s.leads["dmm.v"] && joined(s, "dmm.v", "tr:vr1.b"),
    seen: { en: "The reading is computed from your circuit. Without the cord to +5 V it would be zero.", ar: "القراءة محسوبة من دائرتك أنت. من دون سلك \u2066+5 V\u2069 لكانت صفرًا." },
  },
  {
    id: "knob",
    title: { en: "Turn a control", ar: "إدارة مقبض" },
    say: { en: "Drag the knob of VR1 up or down, or click it for a large slider with the exact value. Watch multimeter 1 while you turn.", ar: "اسحب مقبض \u2066VR1\u2069 إلى الأعلى أو الأسفل، أو انقره ليظهر شريط كبير بالقيمة الدقيقة. راقب الملتيميتر \u20661\u2069 وأنت تديره." },
    touch: { en: "Drag the knob of VR1 up or down, or tap it for a large slider with the exact value. Watch the reading ① at the top while you turn.", ar: "اسحب مقبض \u2066VR1\u2069 إلى الأعلى أو الأسفل، أو المسه ليظهر شريط كبير بالقيمة الدقيقة. راقب القراءة ① في الأعلى وأنت تديره." },
    marks: ['[data-knob="vr1"]'],
    view: "pots",
    done: (s, was) => Math.abs((s.knobs.vr1 ?? 0) - (was.knobs.vr1 ?? 0)) > 0.08,
    seen: { en: "The dial of the multimeter works the same way: click V, mA, Ω or the diode sign.", ar: "وقرص الملتيميتر يعمل بالطريقة نفسها: انقر \u2066V\u2069 أو \u2066mA\u2069 أو \u2066Ω\u2069 أو رمز الدايود." },
    leave: () => useUi.getState().setCtrl(null),
  },
  {
    id: "scope",
    title: { en: "Open the oscilloscope", ar: "فتح الراسم" },
    say: { en: "Probe CH1 is on the generator. Click the screen of the oscilloscope to open its large panel.", ar: "المجس \u2066CH1\u2069 على المولد. انقر شاشة الراسم لفتح لوحته الكبيرة." },
    touch: { en: "Probe CH1 is on the generator. Tap the screen of the oscilloscope to open its large panel.", ar: "المجس \u2066CH1\u2069 على المولد. المس شاشة الراسم لفتح لوحته الكبيرة." },
    marks: ["[data-scope-screen]"],
    view: "scope",
    done: (s) => s.panel === "scope",
  },
  {
    id: "trace",
    title: { en: "Read the trace", ar: "قراءة الموجة" },
    say: { en: "One square up is V/div, one square along is time/div. Now the waves are squeezed together: make time/div smaller with −, or press Auto.", ar: "المربع الواحد عموديًا هو \u2066V/div\u2069 وأفقيًا هو \u2066time/div\u2069. الموجات الآن متلاصقة: صغّر \u2066time/div\u2069 بزر − أو اضغط \u2066Auto\u2069." },
    marks: ["[data-tdiv]"],
    done: (s, was) => s.scope.tdiv !== was.scope.tdiv || s.scope.ch[0].vdiv !== was.scope.ch[0].vdiv,
    seen: { en: "Peak to peak = squares × V/div. The screen also prints it, with the frequency.", ar: "من القمة إلى القمة = عدد المربعات × \u2066V/div\u2069. والشاشة تكتبها أيضًا مع التردد." },
    leave: closePanel,
  },
  {
    id: "experiments",
    title: { en: "Experiments and tables", ar: "التجارب والجداول" },
    say: { en: "Open Experiments. Each one goes from the goal to the report. In its Measure stage a click on a cell of the table offers the live readings.", ar: "افتح «التجارب». كل تجربة تمضي من الهدف إلى التقرير. وفي مرحلة «قِس» يعرض عليك النقر على خانة الجدول القراءات الحية." },
    marks: ['[data-tour="experiments"]'],
    view: "seat",
    done: (s) => s.panel === "experiment",
    seen: { en: "The list ends with the Fault Hunt: benches with one hidden fault for you to find.", ar: "وفي نهاية القائمة «تحدّي الأعطال»: طاولات فيها عطل خفي واحد عليك اكتشافه." },
    leave: closePanel,
  },
  {
    id: "views",
    title: { en: "Look inside the circuit", ar: "النظر داخل الدائرة" },
    say: { en: "Press X-ray: every point takes a colour by its voltage. Schematic draws the circuit that you have really wired. Guide me looks at your circuit and helps as far as you ask.", ar: "اضغط «الرؤية السينية»: تأخذ كل نقطة لونًا بحسب جهدها. و«المخطط» يرسم الدائرة التي وصّلتها فعلًا. و«أرشدني» ينظر إلى دائرتك ويساعدك بقدر ما تطلب." },
    touch: { en: "Press X-ray: every point takes a colour by its voltage. Circuit draws what you have really wired. Guide me, under More, looks at your circuit and helps as far as you ask.", ar: "اضغط «سينية»: تأخذ كل نقطة لونًا بحسب جهدها. و«المخطط» يرسم ما وصّلته فعلًا. و«أرشدني» في «المزيد» ينظر إلى دائرتك ويساعدك بقدر ما تطلب." },
    marks: ['[data-tour="xray"]'],
    done: () => useUi.getState().insight || useUi.getState().schematic,
    leave: () => (useUi.getState().setInsight(false), useUi.getState().setSchematic(false)),
  },
  {
    id: "saves",
    title: { en: "Keep your work", ar: "حفظ عملك" },
    say: { en: "What you do stays in this browser by itself. Open Saved work to keep separate copies, or a file to carry to another device.", ar: "ما تفعله يبقى في هذا المتصفح من تلقاء نفسه. افتح «الأعمال المحفوظة» لحفظ نسخ مستقلة، أو ملف تنقله إلى جهاز آخر." },
    touch: { en: "What you do stays in this browser by itself. Open Saves to keep separate copies, or a file to carry to another device.", ar: "ما تفعله يبقى في هذا المتصفح من تلقاء نفسه. افتح «الحفظ» لحفظ نسخ مستقلة، أو ملف تنقله إلى جهاز آخر." },
    marks: ['[data-tour="saves"]'],
    done: (s) => s.panel === "saves",
    leave: closePanel,
  },
  {
    id: "end",
    title: { en: "That is all", ar: "هذا كل شيء" },
    say: { en: "Your own bench comes back now. This tour is always there under Help (?).", ar: "ستعود الآن طاولتك أنت. وهذه الجولة متاحة دائمًا في المساعدة (؟)." },
    view: "seat",
  },
];
export const TOUR_LENGTH = STEPS.length;

const W = {
  title: { en: "Tour", ar: "جولة تعريفية" },
  next: { en: "Next", ar: "التالي" },
  skip: { en: "Skip this", ar: "تخطَّ هذه" },
  back: { en: "Back", ar: "السابق" },
  end: { en: "End the tour", ar: "إنهاء الجولة" },
  done: { en: "Well done.", ar: "أحسنت." },
  finish: { en: "To my bench", ar: "إلى طاولتي" },
  first: { en: "Start with an experiment", ar: "ابدأ بتجربة" },
  offer: { en: "New here?", ar: "أول مرة هنا؟" },
  offerSay: { en: "A tour of about two minutes shows you the bench: you do each thing once yourself. It is optional.", ar: "جولة من نحو دقيقتين تعرّفك على الطاولة: تجرّب كل شيء مرة بنفسك. وهي اختيارية." },
  start: { en: "Start the tour", ar: "ابدأ الجولة" },
  later: { en: "Not now", ar: "ليس الآن" },
  laterNote: { en: "You find it again under Help (?).", ar: "تجدها لاحقًا في المساعدة (؟)." },
} as const;

/** asked once, over the bench, without covering it */
export function TourOffer() {
  const lang = useBench((s) => s.lang);
  const w = (k: keyof typeof W) => W[k][lang];
  return (
    <CoachCard name="offer" title={w("offer")} onClose={setWelcomed} closeLabel={w("later")}>
      <p className="text-[13.5px] leading-relaxed">{w("offerSay")}</p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <button className="btn btn-primary" data-tour-start onClick={startTour}>
          {w("start")}
        </button>
        <button className="btn" data-tour-later onClick={setWelcomed}>
          {w("later")}
        </button>
      </div>
      <p className="mt-2 text-[11.5px] text-[var(--color-mute)]">{w("laterNote")}</p>
    </CoachCard>
  );
}

export function TourCard() {
  const lang = useBench((s) => s.lang);
  const w = (k: keyof typeof W) => W[k][lang];
  const [k, setK] = useState(0);
  const [done, setDone] = useState(false);
  const ctrl = useUi((s) => s.ctrl !== null);
  const step = STEPS[k];
  const touch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  const ended = useRef(false);

  const end = () => {
    if (ended.current) return;
    ended.current = true;
    STEPS[k].leave?.();
    const s = useBench.getState();
    if (s.stash?.by === "tour") s.returnBench();
    useUi.setState({ mark: null });
    useBench.setState({ panel: "none" });
    useUi.getState().view("seat");
    useTour.setState({ on: false });
  };
  useEffect(() => {
    const u = useUi.getState();
    useUi.setState({ guide: false, mark: null });
    if (u.insight) u.setInsight(false);
    if (u.flow) u.setFlow(false);
    if (u.schematic) u.setSchematic(false);
    closePanel();
    useBench.getState().borrowBench("tour", practice(useBench.getState().labMode));
    // another borrower (a challenge) took the table
    const off = useBench.subscribe((s) => {
      if (s.stash?.by === "tour" || ended.current) return;
      ended.current = true;
      useUi.setState({ mark: null });
      useTour.setState({ on: false });
    });
    return off;
  }, []);
  // each step: bring its place into view, point at it, and watch for the action itself
  useEffect(() => {
    const was = useBench.getState();
    setDone(!!step.done?.(was, was));
    let from: ReturnType<typeof place> = null;
    const show = requestAnimationFrame(() => {
      const v = step.view ?? (step.pair ? `@${step.pair.join()}` : null);
      if (v) useUi.getState().view(v);
      useUi.setState({ mark: step.marks || step.pair ? { sels: step.marks ?? [], pair: step.pair ?? null, ghost: !!step.pair } : null });
    });
    const look = () => {
      if (step.done) {
        if (step.done(useBench.getState(), was)) setDone(true);
      } else if (step.id === "move") {
        const at = place();
        if (at && from && (Math.hypot(at.x - from.x, at.y - from.y) > 40 || Math.abs(at.w / from.w - 1) > 0.15)) setDone(true);
      }
    };
    const a = useBench.subscribe(look),
      b = useUi.subscribe(look);
    // inside a panel the place may be further down
    const scroll = step.id === "trace" ? setTimeout(() => document.querySelector("[data-tdiv]")?.scrollIntoView({ block: "center" }), 350) : undefined;
    // the bench settles in its new view first
    const settle = setTimeout(() => (from = place()), 700);
    const poll = step.id === "move" ? setInterval(look, 300) : undefined;
    return () => (cancelAnimationFrame(show), clearTimeout(settle), clearTimeout(scroll), clearInterval(poll), a(), b());
  }, [step]);
  // the screen of the oscilloscope is back in view when the setting has changed
  useEffect(() => {
    if (done && step.id === "trace") document.querySelector("[data-tdiv]")?.closest(".overflow-y-auto")?.scrollTo({ top: 0, behavior: "smooth" });
  }, [done, step]);
  const go = (to: number) => {
    step.leave?.();
    setDone(false);
    setK(to);
  };
  const last = k === STEPS.length - 1;
  const lift = ctrl && isPhoneScreen();
  return (
    <CoachCard name="tour" title={step.title[lang]} sub={`${w("title")} · ${k + 1} / ${STEPS.length}`} onClose={end} closeLabel={w("end")} stay lift={lift}>
      <div aria-hidden className="mb-2 flex gap-1">
        {STEPS.map((s, i) => (
          <span key={s.id} className="h-1 flex-1 rounded-full" style={{ background: i <= k ? "var(--color-accent)" : "var(--color-edge)" }} />
        ))}
      </div>
      <div role="status" aria-live="polite" data-tour-step={step.id} data-done={done}>
        {(!done || !step.seen) && <p className="text-[13.5px] leading-relaxed">{((touch && step.touch) || step.say)[lang]}</p>}
        {done && (
          <p className="mt-1 flex gap-1.5 text-[13.5px] leading-relaxed text-[#0d6b39]">
            <Icon name="check" size={17} className="mt-0.5 shrink-0" />
            <span>
              <b>{w("done")}</b> {step.seen?.[lang]}
            </span>
          </p>
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {last ? (
          <>
            <button className="btn btn-primary" data-tour-end onClick={end}>
              {w("finish")}
            </button>
            <button className="btn" onClick={() => (end(), useBench.setState({ panel: "experiment" }))}>
              {w("first")}
            </button>
          </>
        ) : (
          <>
            <button className={`btn ${done ? "btn-primary" : ""}`} data-tour-next onClick={() => go(k + 1)}>
              {w(done ? "next" : "skip")}
            </button>
            {k > 0 && (
              <button className="btn btn-ghost" data-tour-back onClick={() => go(k - 1)}>
                {w("back")}
              </button>
            )}
            <button className="btn btn-ghost ms-auto" data-tour-quit onClick={end}>
              {w("end")}
            </button>
          </>
        )}
      </div>
    </CoachCard>
  );
}
