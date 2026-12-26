"use client";
/**
 * The Inside View beside the bench: the drawing of the circuit that is really wired (or the same values as tables), one
 * switch that colours it and the bench by voltage or by current or lists the heat of the parts, which quantity of a
 * varying circuit, the legends, and the values of the part, point or cord that was tapped. Docked at the start side; on an upright phone above the bottom bar.
 */
import { useEffect, useState } from "react";
import { useBench } from "@/store/bench";
import type { Analysis } from "@/lab/analysis";
import { circuitVersion } from "@/lab/circuitVersion";
import { SLOW_PERIOD, scaleMax, sameTarget, useAnalysis, useLive, usePath } from "@/lab/live";
import { CURRENT_COLOR, FLOAT_COLOR, GROUND_COLOR, netColor, voltColor } from "@/lab/scale";
import { useSim } from "@/lab/simController";
import { reading } from "@/lab/units";
import { useRootMark } from "./rootMark";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";
import { useT } from "./i18n";
import { Icon } from "./icons";
import { Inspector, ltr } from "./Inspector";
import { SchematicView } from "./SchematicView";
import { Flow } from "./Flow";
import { Heat } from "./Heat";

/** "about 1500×": the slow-down factor in round figures */
export function slowDown(period: number): string {
  const f = SLOW_PERIOD / period;
  return `×${Math.round(+f.toPrecision(2)).toLocaleString("en-US")}`;
}

function Quantity({ an }: { an: Analysis | null }) {
  const { t } = useT();
  const q = useLive((s) => s.quantity),
    playing = useLive((s) => s.playing),
    phase = useLive((s) => (s.quantity === "inst" ? s.phase : 0));
  const L = useLive.getState();
  if (!an) return null;
  if (!an.period) return <span className="px-1 text-[.71875rem] text-[var(--color-mute)]">{t("dcOnly")}</span>;
  return (
    <>
      <div role="radiogroup" aria-label={t("quantity")} className="flex shrink-0 rounded-[0.7rem] bg-[var(--color-wash)] p-0.5">
        {(["rms", "mean", "inst"] as const).map((k) => (
          <button key={k} role="radio" aria-checked={q === k} className="btn slim" data-on={q === k} onClick={() => L.setQuantity(k)}>
            {t(`q_${k}`)}
          </button>
        ))}
      </div>
      {q === "inst" && (
        <div className="flex min-w-[11rem] flex-1 items-center gap-1.5" dir="ltr">
          <button className="btn icon-btn" aria-label={t("playPause")} title={t("playPause")} aria-pressed={playing} onClick={() => L.setPlaying(!playing)}>
            <Icon name={playing ? "pause" : "play"} size={16} />
          </button>
          <input
            type="range"
            min={0}
            max={0.999}
            step={0.001}
            value={phase}
            aria-label={t("phase")}
            aria-valuetext={`${reading(phase * an.period, "V").replace("V", "s")}`}
            className="min-w-0 flex-1 accent-[var(--color-accent)]"
            onChange={(e) => {
              L.setPlaying(false);
              L.setPhase(+e.target.value);
            }}
          />
          <span className="shrink-0 font-mono text-[.6875rem]" title={t("slower")}>
            {slowDown(an.period)}
          </span>
        </div>
      )}
    </>
  );
}

/** the colour scale and signs, one line; the notes below it when `notes`. `beside`: in what is left of the row of the quantities */
function Legends({ an, notes, beside }: { an: Analysis | null; notes: boolean; beside?: boolean }) {
  const { t } = useT();
  const xray = useUi((s) => s.insight),
    flow = useUi((s) => s.flow);
  const q = useLive((s) => s.quantity);
  if (!xray && !flow) return null;
  const max = scaleMax(an);
  const rms = !!an?.period && q === "rms";
  const stops = Array.from({ length: 13 }, (_, i) => (rms ? voltColor((i / 12) * max, max, false) : voltColor((i / 6 - 1) * max, max, true)));
  const sign = (color: string, text: React.ReactNode, dashed = false) => (
    <span className="flex items-center gap-1 whitespace-nowrap">
      <span className={`inline-block h-0 w-4 border-t-[3px] ${dashed ? "border-dashed" : ""}`} style={{ borderColor: color }} /> {text}
    </span>
  );
  return (
    <div className={`space-y-1 text-[.6875rem] leading-snug text-[var(--color-mute)] ${beside ? "min-w-[7rem] flex-1 ps-1" : "shrink-0 px-3 pb-1.5"}`} data-legend>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        {xray && (
          <>
            <span className="flex items-center gap-1.5 font-mono text-[.6875rem] text-[var(--color-ink)]" dir="ltr">
              {rms ? "0" : `−${max}`}
              <span className="inline-block h-2.5 w-20 rounded-full" style={{ background: `linear-gradient(90deg, ${stops.join(",")})` }} />
              {rms ? "" : "+"}
              {max} V
            </span>
            {sign(GROUND_COLOR, <bdi>⏚ 0 V</bdi>)}
            {sign(FLOAT_COLOR, t("floating"), true)}
          </>
        )}
        {flow && sign(CURRENT_COLOR, t("flowI"))}
      </div>
      {notes && xray && (
        <p>
          {t("vRef")}. {rms && t("rmsNoSign")}
        </p>
      )}
      {notes && flow && <p>{rms ? t("flowRms") : t("flowNote")}</p>}
    </div>
  );
}

/** the same readings as the drawing, for a keyboard, a screen reader, or simply to read down a list */
function Tables({ an }: { an: Analysis | null }) {
  const { t } = useT();
  const q = useLive((s) => s.quantity),
    sel = useLive((s) => s.sel);
  const phase = useLive((s) => (s.quantity === "inst" ? s.phase : 0));
  if (!an) return <p className="p-3 text-[.78125rem] text-[var(--color-mute)]">{t(useSim.getState().error ? "noValues" : "stale")}</p>;
  const wired = new Set<number>();
  const s = an.built.snap;
  for (const w of s.wires) wired.add(an.netOf(w.a)!.id);
  for (const j of Object.values(s.leads)) if (j) wired.add(an.netOf(j)!.id);
  for (const p of an.parts.values()) if (p.state === "active" || p.state === "idle" || p.id.startsWith("u.")) p.pins.forEach((x) => wired.add(x.net));
  const nets = [...an.nets.values()].filter((n) => wired.has(n.id)).sort((a, b) => a.id - b.id);
  const parts = [...an.parts.values()].filter((p) => p.id !== "osc.leak" && (p.state === "active" || p.state === "burnt" || p.pins.some((x) => x.net !== 0 && wired.has(x.net))));
  const max = scaleMax(an);
  const unit = an.period ? t(`q_${q}`) : "DC";
  const signed = !(an.period && q === "rms");
  const row = "cursor-pointer border-t border-[var(--color-edge)] hover:bg-[var(--color-wash)]";
  const cell = "w-full min-h-[2.1rem] text-start [@media(pointer:coarse)]:min-h-[44px]";
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto bg-card px-3 pb-14 text-[.78125rem]" data-analysis-table>
      <table className="w-full">
        <caption className="pb-1 pt-2 text-start text-[.75rem] font-bold">{t("nodes")}</caption>
        <thead className="text-[.6875rem] text-[var(--color-mute)]">
          <tr>
            <th className="text-start font-medium">{t("point")}</th>
            <th className="text-end font-medium">
              {t("voltage")} ({unit})
            </th>
          </tr>
        </thead>
        <tbody>
          {nets.map((n) => {
            const v = an.pickV(n, q, phase);
            const jack = n.jacks[0];
            const on = sel?.kind === "net" && an.netOf(sel.jack)?.id === n.id;
            return (
              <tr key={n.id} className={row} data-on={on} style={on ? { background: "var(--warn-wash)" } : undefined} onClick={() => useLive.getState().select({ kind: "net", jack })}>
                <td>
                  <button className={cell} aria-pressed={on}>
                    <span aria-hidden className="me-2 inline-block h-2.5 w-2.5 rounded-full align-[-1px]" style={v === null ? { border: `2px dashed ${FLOAT_COLOR}` } : { background: netColor(n, v, max, q, an.period > 0) }} />
                    <bdi>{n.name}</bdi>
                  </button>
                </td>
                <td className="whitespace-nowrap text-end font-mono">
                  <bdi dir={v === null && n.state !== "ground" ? undefined : "ltr"}>{n.state === "ground" ? "⏚ 0 V" : v === null ? t("floating") : reading(v, "V")}</bdi>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <table className="mt-2 w-full">
        <caption className="pb-1 pt-2 text-start text-[.75rem] font-bold">{t("branches")}</caption>
        <thead className="text-[.6875rem] text-[var(--color-mute)]">
          <tr>
            <th className="text-start font-medium">{t("part")}</th>
            <th className="text-start font-medium">{t("direction")}</th>
            <th className="text-end font-medium">
              {t("current")} ({unit})
            </th>
          </tr>
        </thead>
        <tbody>
          {parts.map((p) => {
            const tr3 = p.pins.length === 3 && p.kind !== "POT" && p.kind !== "VR";
            const source = p.kind === "FG" || p.kind === "DC" || p.kind === "AC";
            const i = (source && signed ? -1 : 1) * an.pickI(p.pins[0].into, q, phase);
            const on = sameTarget(sel, { kind: "part", id: p.id });
            const [a, b] = [an.nets.get(p.pins[0].net)!.name, an.nets.get(p.pins[p.pins.length - 1].net)!.name];
            const fwd = i >= 0 !== source;
            return (
              <tr key={p.id} className={row} style={on ? { background: "var(--warn-wash)" } : undefined} onClick={() => useLive.getState().select({ kind: "part", id: p.id })}>
                <td>
                  <button className={cell} aria-pressed={on}>
                    <bdi className="font-semibold">{p.label}</bdi> <bdi className="text-[.6875rem] text-[var(--color-mute)]">{p.value}</bdi>
                  </button>
                </td>
                <td className="text-[.6875rem]">{p.state === "active" && signed && Math.abs(i) >= 1e-7 ? ltr(fwd ? `${a} → ${b}` : `${b} → ${a}`) : ""}</td>
                <td className="whitespace-nowrap text-end font-mono">
                  {p.state === "active" || p.state === "idle" ? <bdi dir="ltr">{`${tr3 ? (p.kind === "NPN" || p.kind === "PNP" ? "Ic " : "Id ") : ""}${reading(tr3 ? i : Math.abs(i), "A")}`}</bdi> : <span className="font-sans text-[.6875rem]">{t(`st_${p.state}`)}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** the hint is not given again when the dock is opened once more */
let hintUsed = false;
export function AnalysisDock() {
  const { t, dir } = useT();
  const { phone, landscape, narrow } = usePhone();
  const caps = phone || narrow;
  const xray = useUi((s) => s.insight),
    flow = useUi((s) => s.flow),
    heat = useUi((s) => s.heat),
    open = useUi((s) => s.schematic),
    inspect = useUi((s) => s.inspect),
    view = useUi((s) => s.schematicView);
  const sel = useLive((s) => s.sel);
  const nothing = useBench((s) => !s.wires.length && !Object.values(s.leads).some(Boolean) && !s.customParts.length);
  const power = useBench((s) => s.power);
  const breadboard = useBench((s) => s.moduleId === "breadboard");
  const error = useSim((s) => s.error);
  const an = useAnalysis();
  const path = usePath(an);
  const [all, setAll] = useState(false);
  /** the notes of the legend; a wide sheet has room to show them always */
  const [notes, setNotes] = useState(false);
  const wide = open && !phone;
  /** the hint goes away once something has been read */
  const [used, setUsed] = useState(hintUsed);
  useEffect(() => {
    if (used) hintUsed = true;
  }, [used]);
  useEffect(() => {
    if (sel) setUsed(true);
    if (!open || nothing) return;
    const h = setTimeout(() => setUsed(true), 7000);
    return () => clearTimeout(h);
  }, [sel, open, nothing]);
  const on = xray || flow || open;
  useRootMark("otherCard", on ? "" : null);
  useRootMark("flowFull", open && !heat && view === "flow" && phone && !landscape ? "" : null);
  if (!on) return null;
  const U = useUi.getState();
  const upright = phone && !landscape;
  const words = !(phone && landscape);
  const tools = (
    [
      ["schematic", "schematic", open, () => U.setSchematic(!open), "schematicTip"],
      ["inspect", "inspect", inspect, () => U.setInspect(!inspect), "inspectTip"],
    ] as const
  ).map(([k, icon, active, run, tip]) => (
    <button key={k} data-tool={k} className={caps ? `btn key-cap shrink-0 ${words ? "" : "!min-w-[2.75rem]"}` : `btn ${active ? "" : "btn-ghost"} shrink-0 !px-2.5`} data-on={active} aria-pressed={active} aria-label={t(k)} title={t(tip)} onClick={run}>
      <Icon name={icon} size={17} />
      {words && <span>{t(k)}</span>}
    </button>
  ));
  const colours = (
    <div role="radiogroup" aria-label={t("colours")} data-colours className="flex shrink-0 rounded-[0.7rem] bg-[var(--color-wash)] p-0.5">
      {(
        [
          ["xrayV", "xray", xray, () => U.setInsight(true), "insightTip"],
          ["flowI", "flow", flow, () => U.setFlow(true), "flowTip"],
          ["heatT", "heat", heat, () => U.setHeat(true), "heatTip"],
        ] as const
      ).map(([k, icon, active, run, tip]) => (
        <button key={k} role="radio" aria-checked={active} data-on={active} data-colour={k} className="btn slim" aria-label={t(k)} title={t(tip)} onClick={run}>
          {(!words || !caps) && <Icon name={icon} size={17} />}
          {words && <span>{t(k)}</span>}
        </button>
      ))}
    </div>
  );
  const drawer = breadboard && (
    <button className={caps ? `btn key-cap shrink-0 ${words ? "" : "!min-w-[2.75rem]"}` : "btn btn-ghost shrink-0 !px-2.5"} aria-label={t("parts")} title={t("parts")} onClick={() => U.setPartsOpen(true)}>
      <Icon name="part" size={17} />
      {words && <span>{t("parts")}</span>}
    </button>
  );
  const close = () => {
    U.setInside(false);
    useLive.getState().select(null);
  };
  const end = (
    <span className="ms-auto flex shrink-0">
      {(xray || flow || heat) && !wide && (
        <button className="btn btn-ghost icon-btn !rounded-full" aria-label={t("legend")} title={t("legend")} aria-expanded={notes} data-on={notes} onClick={() => setNotes(!notes)}>
          <Icon name="help" size={17} />
        </button>
      )}
      <button className="btn btn-ghost icon-btn !rounded-full" aria-label={t("close")} onClick={close}>
        <Icon name="close" size={17} />
      </button>
    </span>
  );
  const values = !heat && (
    <>
      <Quantity an={an} />
      {!an && <span className="px-1 text-[.71875rem] text-[var(--color-mute)]">{t(error ? "noValues" : "stale")}</span>}
    </>
  );
  const page = view === "flow" && open && !heat;
  const place = upright && page
    ? "flow-full inset-0"
    : upright
    ? `inset-x-2 bottom-[calc(var(--dock-h)+0.4rem)] ${open ? (sel ? "h-[57dvh]" : "h-[46dvh]") : "max-h-[46dvh]"}`
    : phone
      ? open
        ? "start-2 top-2 bottom-2 w-[52vw]"
        : "start-2 top-[var(--top-h)] max-w-[60vw] max-h-[calc(100dvh-7.6rem)]"
      : `end-[var(--tools-w,0.75rem)] top-[calc(var(--top-h)+0.25rem)] ${open ? "bottom-[calc(var(--dock-h)+0.1rem)] w-[min(42rem,44vw)] min-w-[21rem]" : `max-h-[calc(100dvh-10rem)] ${sel ? "w-[26rem]" : "max-w-[min(48rem,calc(100vw-13.5rem))]"}`}`;
  const tab = "btn shrink-0 justify-center border border-[var(--color-edge)] !px-2.5 !text-[length:max(.75rem,11px)]";
  /** a word, or its sign alone where the drawing is narrow: beside an open card on a phone that lies */
  const brief = phone && landscape && !!sel && !page;
  /** an upright phone has the words for one of them, and the keys of the drawing beside */
  const signs = upright && !page && view === "drawing";
  const face = (icon: string, word: string, sign = brief || signs) => (sign ? <Icon name={icon} size={18} /> : word);
  const tabs = (
    <>
      {(["drawing", "table", "flow"] as const)
        .filter((k) => k !== view)
        .map((k) => {
          const word = t(k === "flow" ? "flowPage" : k);
          const sign = brief || (signs && (k !== "flow" || window.innerWidth < 360));
          return (
            <button key={k} className={`${tab} ${sign ? "icon-btn !min-w-[var(--tap)]" : ""}`} data-view-of={k} aria-label={sign ? word : undefined} title={word} style={{ background: "color-mix(in srgb, var(--raised) 94%, transparent)" }} onClick={() => useUi.setState({ schematicView: k })}>
              {face(k === "flow" ? "flow" : k === "table" ? "list" : "schematic", signs ? t("flowTab") : word, sign)}
            </button>
          );
        })}
      {!breadboard && view === "drawing" && (
        <button className={`${tab} ${brief || signs ? "icon-btn !min-w-[var(--tap)]" : ""}`} aria-label={brief || signs ? t("allBlocks") : undefined} style={all ? undefined : { background: "color-mix(in srgb, var(--raised) 94%, transparent)" }} aria-pressed={all} data-on={all} title={t("allBlocksTip")} onClick={() => setAll(!all)}>
          {face("board", t("allBlocks"))}
        </button>
      )}
    </>
  );
  /** an upright phone gives the drawing the line that the scale would take */
  const inRow = upright && !heat && !notes;
  const inspector = sel && !page && !heat && <Inspector an={an} path={path} />;
  return (
    <section data-analysis-dock data-circuit={an ? circuitVersion(an.built.snap) : ""} aria-label={t("inside")} dir={dir} className={`pointer-events-auto absolute flex flex-col overflow-hidden ${upright && page ? "z-[21]" : "glass sheet sheet-in z-[13] rounded-[2rem]"} ${place}`} data-page={page || undefined}>
      {upright && page ? null : upright || (open && !phone) ? (
        <>
          <div className="flex shrink-0 items-center p-1.5">
            <div className="no-bar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
              {colours}
              {tools}
              {drawer}
            </div>
            {end}
          </div>
          {!page && !heat && <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-2 pb-1.5">{values}{inRow && <Legends an={an} notes={false} beside />}</div>}
        </>
      ) : (
        <div className={`flex shrink-0 items-center gap-1 p-1.5 ${phone ? "no-bar overflow-x-auto" : "flex-wrap"}`}>
          {colours}
          {tools}
          {drawer}
          {values}
          {end}
        </div>
      )}
      {inspect && <p className="shrink-0 bg-inv px-3 py-1.5 text-[.71875rem] text-on-inv">{t("inspectOn")}</p>}
      {!page && !inRow && <Legends an={an} notes={notes || wide} />}
      {open && !page && !heat && (nothing || !power) && <p className="shrink-0 border-t border-[var(--color-edge)] px-3 py-1.5 text-[.71875rem] text-[var(--color-mute)]">{nothing ? t(breadboard ? "emptyBoard" : "nothingWired") : t("powerOff")}</p>}
      {heat ? (
        <Heat notes={notes || wide} />
      ) : open ? (
        <div className={`flex min-h-0 flex-1 ${phone && landscape ? "flex-row" : "flex-col"}`}>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="@container relative flex min-h-0 flex-1 flex-col">
              {view === "drawing" ? <SchematicView an={an} path={path} all={all} /> : view === "flow" ? <Flow an={an} /> : <Tables an={an} />}
              <div className={page ? "flow-tabs" : `absolute bottom-1.5 start-1.5 flex flex-wrap gap-1 ${brief ? "end-[3.4rem]" : ""}`}>{tabs}</div>
              {view === "drawing" && !used && !nothing && (
                <p className="pointer-events-none absolute inset-x-0 bottom-[3.4rem] mx-auto w-fit max-w-[90%] rounded-full bg-inv px-3 py-1 text-center text-[.6875rem] text-on-inv">{t("tapToInspect")}</p>
              )}
            </div>
          </div>
          {/* its height does not follow its contents: the drawing above would move under the finger */}
          {inspector && <div className={`flex min-h-0 shrink-0 flex-col bg-card ${phone && landscape ? "w-[46%] border-s border-[var(--color-edge)]" : "h-[44%]"}`}>{inspector}</div>}
        </div>
      ) : (
        inspector && <div className="flex min-h-0 flex-col">{inspector}</div>
      )}
    </section>
  );
}
