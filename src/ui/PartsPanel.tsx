"use client";
import { Icon } from "./icons";
import { useState } from "react";
import { useBench, type Placing } from "@/store/bench";
import type { PartKind } from "@/lab/types";
import { C_FILM, C_POLAR, L_VALUES, LED_COLOR, R_BASIC, R_E12, valueText } from "@/lab/stock";
import type { Fig } from "@/lab/schematicTypes";
import { LEG_NAMES, LEG_TAGS } from "@/lab/partGeometry";
import { Schematic } from "./Schematic";
import { openDesign } from "./design/open";
import { useT } from "./i18n";
import { Grip } from "./Panel";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";

interface Entry {
  kind: PartKind;
  name: { en: string; ar: string };
  /** values offered as chips; `all`: the whole series, in a list beside them */
  values?: number[];
  all?: number[];
  models?: { m: string; label: string; name?: "c_red" | "c_green" | "c_yellow"; color?: string }[];
  /** value shown first */
  pick?: number;
}
const ENTRIES: Entry[] = [
  {
    kind: "R",
    name: { en: "Resistor", ar: "مقاومة" },
    values: R_BASIC,
    all: R_E12,
    pick: 10e3,
  },
  { kind: "C", name: { en: "Capacitor", ar: "متسعة" }, values: C_FILM },
  { kind: "CP", name: { en: "Electrolytic", ar: "متسعة كيميائية" }, values: C_POLAR },
  { kind: "L", name: { en: "Inductor", ar: "ملف" }, values: L_VALUES },
  { kind: "D", name: { en: "Diode", ar: "دايود" }, models: [{ m: "1N4001", label: "1N4001" }, { m: "1N4148", label: "1N4148" }, { m: "1N34A", label: "1N34A Ge" }] },
  { kind: "Z", name: { en: "Zener", ar: "زينر" }, models: [{ m: "1N4733", label: "5.1V" }, { m: "1N4740", label: "10V" }] },
  { kind: "LED", name: { en: "LED", ar: "ثنائي ضوئي" }, models: [{ m: "LED_RED", label: "red", name: "c_red", color: LED_COLOR.LED_RED }, { m: "LED_GRN", label: "green", name: "c_green", color: LED_COLOR.LED_GRN }, { m: "LED_YEL", label: "yellow", name: "c_yellow", color: LED_COLOR.LED_YEL }] },
  { kind: "NPN", name: { en: "NPN", ar: "NPN" }, models: [{ m: "2N3904", label: "2N3904" }, { m: "C1815", label: "C1815" }] },
  { kind: "PNP", name: { en: "PNP", ar: "PNP" }, models: [{ m: "2N3906", label: "2N3906" }] },
  { kind: "NJF", name: { en: "N-JFET", ar: "JFET نوع N" }, models: [{ m: "2SK30", label: "2SK30" }] },
  { kind: "NMOS", name: { en: "N-MOSFET", ar: "MOSFET نوع N" }, models: [{ m: "NMOS", label: "NMOS" }] },
];

/** the part's symbol, small, for the tiles and the placing bar */
function symbolOf(kind: PartKind): Fig {
  if (kind === "NPN" || kind === "PNP") return { els: [{ t: kind, at: [0, 0] }] };
  if (kind === "NJF" || kind === "NMOS") return { els: [{ t: "NJF", at: [0, 0] }] };
  const t = kind === "R" || kind === "C" || kind === "CP" || kind === "L" || kind === "D" || kind === "Z" || kind === "LED" ? kind : "R";
  return { els: [{ t, a: [0, 0], b: [4.4, 0] }] };
}

const isTransistor = (k: PartKind) => k === "NPN" || k === "PNP" || k === "NJF" || k === "NMOS";

function PartTile({ e, on, onClick }: { e: Entry; on: boolean; onClick: () => void }) {
  const { lang } = useT();
  return (
    <button className="part-tile" data-on={on} onClick={onClick}>
      <span className="flex h-9 w-full items-center justify-center">
        <Schematic fig={symbolOf(e.kind)} className={isTransistor(e.kind) ? "h-9" : "h-6"} />
      </span>
      <span className="w-full text-balance text-center text-[.6875rem] font-medium leading-tight">{e.name[lang]}</span>
    </button>
  );
}

/** the free breadboard's drawer of loose parts */
export function PartsPanel() {
  const { t, lang } = useT();
  const placing = useBench((s) => s.placing);
  const moduleId = useBench((s) => s.moduleId);
  const designed = useBench((s) => !!s.design);
  const nParts = useBench((s) => s.customParts.length);
  const open = useUi((s) => s.partsOpen);
  // the dock has its own button for the parts
  const docked = useUi((s) => s.schematic || s.insight || s.flow);
  const setOpen = useUi.getState().setPartsOpen;
  const { phone } = usePhone();
  const [kind, setKind] = useState<PartKind>("R");
  /** the value (or the number of the type) chosen last, by kind */
  const [sel, setSel] = useState<Record<string, number>>({});
  if (moduleId !== "breadboard") return null;
  if (placing) return <PlacingBar placing={placing} />;

  if (!open && docked) return null;
  if (!open)
    return (
      <button
        className={`glass pointer-events-auto absolute z-20 flex min-h-11 items-center gap-2 rounded-full py-2 pe-4 ps-3 text-[.8125rem] font-semibold sheet-in ${
          phone ? "bottom-[calc(var(--dock-h)+0.5rem)] start-3" : "end-[calc(var(--tools-w,0px)+0.75rem)] top-[calc(var(--top-h)+var(--bar-h,0px)+0.4rem)]"
        }`}
        onClick={() => setOpen(true)}
      >
        <span className="grid h-7 w-7 place-items-center rounded-full bg-inv text-on-inv">
          <Icon name="part" size={17} />
        </span>
        {t("parts")}
        {nParts > 0 && <span className="rounded-full bg-[var(--color-wash)] px-2 py-0.5 text-[.6875rem] text-[var(--color-mute)]">{nParts}</span>}
      </button>
    );

  const e = ENTRIES.find((x) => x.kind === kind)!;
  const opts = e.values ? e.values.map((v) => ({ v, label: valueText(e.kind, v) })) : (e.models ?? []).map((m, k) => ({ v: k, label: m.name ? t(m.name) : m.label }));
  const i = sel[kind] ?? e.pick ?? opts[0].v;
  const pickIt = (v: number) => setSel({ ...sel, [kind]: v });
  const start = () => {
    const m = e.models?.[i];
    useBench.getState().startPlacing({ kind: e.kind, value: m ? undefined : i, model: m?.m, color: m?.color, text: m ? (m.name ? t(m.name) : m.label) : valueText(e.kind, i) });
  };

  return (
    <aside
      className={`pointer-events-auto absolute z-20 flex flex-col ${
        phone
          ? "sheet dip sheet-up inset-x-0 bottom-0 max-h-[62vh] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          : "glass sheet sheet-in end-[calc(var(--tools-w,0px)+0.75rem)] top-[calc(var(--top-h)+var(--bar-h,0px)+0.4rem)] max-h-[calc(100vh-11rem)] w-[19rem] rounded-[2rem]"
      }`}
    >
      {phone && <Grip down={() => setOpen(false)} />}
      <header className={`flex items-center justify-between gap-2 px-4 pb-2 ${phone ? "pt-7" : "pt-3"}`}>
        <div>
          <h2 className="silk">{t("parts")}</h2>
          <p className="mt-0.5 text-[.6875rem] text-[var(--color-mute)]">{t("partsHint")}</p>
        </div>
        <button className="btn btn-ghost icon-btn !rounded-full" onClick={() => setOpen(false)} aria-label={t("close")}>
          <Icon name="close" />
        </button>
      </header>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3">
        <div className={`grid gap-1.5 ${phone ? "grid-cols-4" : "grid-cols-3"}`}>
          {ENTRIES.map((x) => (
            <PartTile key={x.kind} e={x} on={x.kind === kind} onClick={() => setKind(x.kind)} />
          ))}
        </div>
      </div>
      {/* the chosen part: its value, then place it */}
      <div className="mx-3 mt-2 rounded-2xl border border-[var(--color-edge)] bg-[var(--color-wash)] p-2.5">
        <div className="mb-2 flex items-center justify-between text-[.75rem] font-semibold">
          <span>{e.name[lang]}</span>
          {LEG_TAGS[kind] && <span className="font-mono text-[.6875rem] text-[var(--color-mute)]">{LEG_TAGS[kind]!.join(" · ")}</span>}
        </div>
        {opts.length > 1 && (
          <div className="no-bar -mx-0.5 mb-2.5 flex gap-1 overflow-x-auto px-0.5">
            {opts.map((o) => (
              <button key={o.v} className="value-chip" data-on={o.v === i} onClick={() => pickIt(o.v)}>
                {o.label}
              </button>
            ))}
          </div>
        )}
        {e.all && (
          <label className="mb-2.5 flex items-center justify-between gap-2 text-[.75rem]">
            {t("allValues")}
            <select className="min-w-[6.5rem] bg-card font-mono" dir="ltr" data-all-values value={i} onChange={(x) => pickIt(+x.target.value)}>
              {e.all.map((v) => (
                <option key={v} value={v}>
                  {valueText(e.kind, v)}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="btn btn-primary w-full justify-center" onClick={start}>
          <Icon name="plus" size={16} /> {t("placeOnBoard")}
        </button>
      </div>
      <button className="btn mx-3 mt-2 justify-center" data-design-here onClick={openDesign}>
        <Icon name="design" size={17} /> {t(designed ? "designOnBench" : "design")}
      </button>
      <p className="px-4 pt-2 text-[.6875rem] leading-snug text-[var(--color-mute)]">
        {nParts > 0 && (
          <b className="text-[var(--color-ink)]">
            {nParts} {t("partsCount")} ·{" "}
          </b>
        )}
        {t("partsTapHint")}
      </p>
    </aside>
  );
}

/** while a part goes in: which leg the next tap places, turn it round, or stop */
function PlacingBar({ placing }: { placing: Placing }) {
  const { t, lang } = useT();
  const { phone } = usePhone();
  const st = useBench.getState();
  const n = isTransistor(placing.kind) ? 3 : 2;
  const order = placing.order ?? [...Array(n).keys()];
  const names = LEG_NAMES[placing.kind]?.[lang] ?? [];
  const tags = LEG_TAGS[placing.kind];
  const k = placing.pins.length;
  const leg = order[k] ?? 0;
  return (
    <div
      className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center px-2 top-[calc(var(--top-h)+var(--bar-h,0px)+0.3rem)]`}
    >
      <div className="glass pointer-events-auto flex max-w-full items-center gap-3 rounded-[1.6rem] py-2 pe-2 ps-3 sheet-in">
        <span className="grid h-10 w-12 shrink-0 place-items-center rounded-xl bg-[var(--color-wash)]">
          <Schematic fig={symbolOf(placing.kind)} className={isTransistor(placing.kind) ? "h-8" : "h-5"} />
        </span>
        <div className="min-w-0">
          <div className="truncate text-[.6875rem] text-[var(--color-mute)]">
            {placing.moving ? t("movingPart") : placing.text ?? ""} · {k + 1}/{n}
          </div>
          <div className="truncate text-[.8125rem] font-semibold">
            {t("tapHoleFor")} {names[leg] ?? `${leg + 1}`}
          </div>
          {tags && (
            <div className="mt-1 flex gap-1">
              {order.map((o, j) => (
                <span key={o} className="leg-dot" data-state={j < k ? "done" : j === k ? "now" : "next"}>
                  {tags[o]}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button className="btn" onClick={() => st.rotatePlacing()} title={t("turnLegs")}>
            <Icon name="rotate" size={16} /> {!phone && t("turnLegs")}
          </button>
          <button
            className="btn btn-ghost !px-2"
            onClick={() => {
              st.cancel();
              if (useBench.getState().placing) useBench.getState().cancel();
            }}
            aria-label={t("close")}
          >
            <Icon name="close" />
          </button>
        </div>
      </div>
    </div>
  );
}
