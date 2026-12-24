"use client";
/** The Fault Hunt beside the bench: choose a challenge, gather evidence, diagnose, repair, assessment. */
import { useEffect, useMemo, useState } from "react";
import { useBench } from "@/store/bench";
import { circuitsOf } from "@/lab/circuits";
import { formatDmm } from "@/lab/dmm";
import { EXPERIMENT_BY_ID, type L10n } from "@/lab/experiments";
import { jackLabel } from "@/lab/experimentActions";
import { assess, MAX, ruledOut, markRight, showsSymptom, type HuntReading, type Inst, type Obs, type Score } from "@/lab/hunt";
import { BRIDGE, CONTROLS, foundBench, HUNTS, METERS, placesOf, SUPPLIES, whatsOf, type Hunt, type Places, type What } from "@/lab/hunts";
import { useLive } from "@/lab/live";
import type { LeadId } from "@/lab/types";
import { answer, benchAsFound, checkNow, diagnose, dropReading, finish, healthy, HUNT_TABS, huntInstruments, leaveHunt, markReading, moreHints, recordReading, settled, startHunt, swap, useHunt, type HuntTab } from "@/lab/huntStore";
import { useSim } from "@/lab/simController";
import type { DmmMode } from "@/store/bench";
import { fmtEng } from "@/sim/measure";
import { Icon } from "./icons";
import { iso } from "./iso";
import { Panel } from "./Panel";
import { Schematic } from "./Schematic";
import { useUi } from "./uiState";
import { usePhone } from "./usePhone";
import { Rich } from "./lab/Eq";
import { useH, type HKey } from "./lab/huntWords";

const st = () => useBench.getState();
const card = "rounded-xl border border-[var(--color-edge)] bg-card p-3";

/** after the end: the cause itself, ringed on the bench or picked out in the schematic */
function pointAt(hunt: Hunt) {
  const at = hunt.truth.where.slice(2),
    u = useUi.getState();
  st().setPanel("none");
  const rings = (sels: string[], view: string) => (useUi.setState({ mark: { sels, pair: null, ghost: false } }), u.view(view));
  if (hunt.truth.where.startsWith("m.")) {
    u.setInside(true);
    useLive.getState().select(null);
    useLive.getState().select({ kind: "part", id: hunt.truth.where });
  } else if (hunt.truth.where.startsWith("w.")) {
    const c = foundBench(hunt).wires.find((x) => x.id === at);
    if (c) rings([c.a, c.b].map((j) => `[data-jack="${j}"]`), `@${c.a},${c.b}`);
  } else if (hunt.truth.where.startsWith("k.")) rings([`[data-knob="${at}"]`], at.startsWith("vr") ? "pots" : "generator");
  else if (at === "ch1" || at === "ch2") rings(["[data-scope-screen]"], "scope");
  else if (hunt.truth.what === "leads") {
    const pins = Object.keys(foundBench(hunt).leads).filter((l) => l.startsWith(`${at}.`) && st().leads[l as LeadId]);
    rings(pins.map((l) => `[data-lead="${l}"]`), pins.length ? `@${pins.join()}` : "dmm");
  } else rings([`[data-dial="${at}"]`], "dmm");
}

export function HuntPanel() {
  const id = useHunt((s) => s.id);
  const hunt = HUNTS.find((x) => x.id === id);
  return hunt ? <Challenge key={hunt.id} hunt={hunt} /> : <Challenges />;
}

/* ---------- the list ---------- */
function Challenges() {
  const { h, lang } = useH();
  const best = useHunt((s) => s.best);
  return (
    <Panel title={h("title")} onClose={() => st().setPanel("none")}>
      <p className="text-[.8125rem] leading-relaxed">{h("intro")}</p>
      <p className="mt-1 text-[.75rem] text-[var(--color-mute)]">{h("kept")}</p>
      {(["circuit", "measure"] as const).map((k) => (
        <section key={k} className="mt-4" data-hunts={k}>
          <h3 className="text-[.875rem] font-semibold">{h(`k_${k}`)}</h3>
          <p className="mb-2 text-[.75rem] leading-relaxed text-[var(--color-mute)]">{h(`k_${k}Note`)}</p>
          <div className="flex flex-col gap-2">
            {HUNTS.filter((x) => x.kind === k).map((x) => (
              <button key={x.id} data-hunt={x.id} className="flex min-h-[52px] items-center gap-3 rounded-xl border border-[var(--color-edge)] bg-card px-3 py-2 text-start hover:bg-[var(--color-wash)]" onClick={() => startHunt(x.id)}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[.84375rem] font-medium">{iso(x.title[lang])}</span>
                  <span className="block text-[.71875rem] text-[var(--color-mute)]">
                    {h(`l${x.level}`)} · {EXPERIMENT_BY_ID[x.exp].title[lang]}
                  </span>
                </span>
                {best[x.id] !== undefined && (
                  <span className="shrink-0 text-center text-[.6875rem] text-[var(--color-mute)]">
                    <bdi className="block font-mono text-[.9375rem] font-semibold text-[var(--color-ink)]">{best[x.id]}</bdi> {h("best")}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      ))}
    </Panel>
  );
}

/* ---------- names ---------- */
const BRIEF: Record<Inst, HKey> = { dmm: "i_dmm", dmm2: "i_dmm2", dvm: "i_dvm", m2: "i_m2", ch1: "i_ch1", ch2: "i_ch2" };
const SIGN: Record<string, string> = { dcv: "V ⎓", acv: "V ~", dca: "mA ⎓", aca: "mA ~", ohm: "Ω", diode: "▶|", DC: "DC", AC: "AC", GND: "GND" };
export function obsText(o: Obs, mode: string): string {
  if (o.mean !== undefined) return `${fmtEng(o.v ?? 0, "Vpp")} · avg ${fmtEng(o.mean, "V")}`;
  if (mode in SIGN && mode !== "DC" && mode !== "AC") {
    const f = formatDmm(mode as DmmMode, o.v);
    return `${f.text} ${f.unit}`;
  }
  return `${o.v?.toFixed(2)} ${o.u}`;
}
/** names of the places a diagnosis can point at */
function usePlaceName() {
  const { lang, ar } = useH();
  const mod = useBench((s) => s.moduleId);
  const wires = useBench((s) => s.wires);
  return (where: string): string => {
    const own = where.slice(2);
    if (where.startsWith("w.")) {
      const w = wires.find((x) => x.id === own);
      return w ? iso(`${jackLabel(w.a, mod)} ↔ ${jackLabel(w.b, mod)}`.replace(/block (\w) · /g, "$1: ")) : ar ? "سلك أزيل" : "a cord that was removed";
    }
    if (where.startsWith("m.")) {
      const label = own.replace(/^(CR\d+)[b-d]$/, "$1");
      const spot = BRIDGE[own];
      return iso(spot && mod === "kl23002" ? (ar ? `دايود ${spot.replace("→", "إلى")}` : `diode ${spot}`) : label);
    }
    return iso((CONTROLS[where] ?? SUPPLIES[where] ?? METERS[where])?.[lang] ?? where);
  };
}

/* ---------- one challenge ---------- */
function Challenge({ hunt }: { hunt: Hunt }) {
  const { h, lang } = useH();
  const tab = useHunt((s) => s.tab),
    over = useHunt((s) => s.over),
    n = useHunt((s) => s.work.readings.length);
  const low = useUi((s) => s.sheet === "half");
  const { phone, landscape } = usePhone();
  const [ask, setAsk] = useState(false);
  // rings of an earlier look at the cause
  useEffect(() => useUi.setState({ mark: null }), []);
  // measuring and repairing need the bench in view
  useEffect(() => useUi.setState({ sheet: tab === "evidence" || tab === "repair" ? "half" : "full" }), [tab]);
  const upright = phone && !landscape;
  const bar = (
    <nav aria-label={h("tabs")} className="flex shrink-0 border-b border-[var(--color-edge)] px-1">
      {HUNT_TABS.map((x) => (
        <button key={x} className="stage" data-hunt-tab={x} aria-current={x === tab ? "step" : undefined} onClick={() => useHunt.getState().setTab(x)}>
          {h(`t_${x}`)}
          {x === "evidence" && n > 0 ? ` (${n})` : ""}
        </button>
      ))}
    </nav>
  );
  return (
    <Panel
      title={iso(hunt.title[lang])}
      onClose={() => st().setPanel("none")}
      scrollKey={`${hunt.id}/${tab}`}
      bar={bar}
      low={upright && low}
      actions={
        <>
          <button className="btn btn-ghost" data-hunt-leave onClick={() => (over ? leaveHunt() : setAsk(true))}>
            {h("leave")}
          </button>
          {upright && (
            <button className="btn btn-ghost icon-btn !rounded-full" aria-label={h(low ? "expand" : "shrink")} aria-pressed={low} onClick={() => useUi.setState({ sheet: low ? "full" : "half" })}>
              <Icon name={low ? "up" : "down"} />
            </button>
          )}
        </>
      }
    >
      {ask && (
        <div role="alertdialog" aria-label={h("leave")} className="mb-3 rounded-xl border border-[var(--color-bad)]/40 bg-[var(--color-bad)]/5 p-3 text-[.8125rem]">
          <p>{h("leaveAsk")}</p>
          <div className="mt-2 flex gap-2">
            <button className="btn btn-primary" onClick={leaveHunt}>
              {h("yesLeave")}
            </button>
            <button className="btn" onClick={() => setAsk(false)}>
              {h("stay")}
            </button>
          </div>
        </div>
      )}
      <div data-hunt-page={tab}>
        {tab === "brief" && <Brief hunt={hunt} />}
        {tab === "evidence" && <Evidence hunt={hunt} />}
        {tab === "diagnose" && <Diagnose hunt={hunt} />}
        {tab === "repair" && <Repair hunt={hunt} />}
        {tab === "result" && <Result hunt={hunt} />}
      </div>
    </Panel>
  );
}

function Hints({ hunt }: { hunt: Hunt }) {
  const { h, lang } = useH();
  const n = useHunt((s) => s.work.hints),
    over = useHunt((s) => s.over);
  return (
    <section className="mt-4" data-hints={n}>
      <h3 className="mb-1.5 text-[.84375rem] font-semibold">{h("hints")}</h3>
      <ol className="flex flex-col gap-1.5">
        {hunt.hints.slice(0, over ? undefined : n).map((x) => (
          <li key={x.en} className="rounded-lg bg-warn-wash px-3 py-2 text-[.8125rem] leading-relaxed">
            <Rich s={x[lang]} />
          </li>
        ))}
      </ol>
      {!over && n < hunt.hints.length && (
        <button className="btn mt-2" onClick={moreHints}>
          {h(n ? "hintN" : "hint1")}
        </button>
      )}
    </section>
  );
}

function Brief({ hunt }: { hunt: Hunt }) {
  const { h, lang } = useH();
  const exp = EXPERIMENT_BY_ID[hunt.exp];
  const circuit = circuitsOf(exp).find((c) => c.idx.includes(hunt.step))!;
  return (
    <div>
      <p className="mb-1 text-[.71875rem] font-medium text-[var(--color-mute)]">
        {h(`k_${hunt.kind}`)} · {h(`l${hunt.level}`)}
      </p>
      <p className="text-[.875rem] leading-relaxed">
        <Rich s={hunt.brief[lang]} />
      </p>
      <p className="mt-2 text-[.8125rem] leading-relaxed text-[var(--color-mute)]">{h("how")}</p>
      <button className="btn btn-primary mt-3" onClick={() => useHunt.getState().setTab("evidence")}>
        {h("toEvidence")}
      </button>
      <h3 className="mb-1.5 mt-4 text-[.84375rem] font-semibold">{h("should")}</h3>
      <div className="rounded-xl border border-[var(--color-edge)] bg-card p-2">
        <Schematic fig={circuit.draw} className="mx-auto max-h-64 w-full" title={circuit.title[lang]} />
      </div>
      <p className="mt-1 text-[.71875rem] leading-relaxed text-[var(--color-mute)]">{h("shouldNote")}</p>
      <Hints hunt={hunt} />
    </div>
  );
}

/* ---------- evidence ---------- */
function Place({ red, com }: { red: string; com: string }) {
  const mod = useBench((s) => s.moduleId);
  const name = (j: string) => iso(jackLabel(j, mod).replace(/block (\w) · /, "$1: "));
  return (
    <span className="text-[.75rem] leading-snug text-[var(--color-mute)]">
      <span className="text-lead">●</span> {name(red)} &nbsp;<span className="text-[var(--color-ink)]">●</span> {name(com)}
    </span>
  );
}
function ReadingLine({ r }: { r: HuntReading }) {
  const { h } = useH();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[.78125rem] font-medium">
          {h(BRIEF[r.inst])} <bdi dir="ltr" className="font-mono text-[.71875rem] text-[var(--color-mute)]">{SIGN[r.mode]}</bdi>
        </span>
        <bdi dir="ltr" className="font-mono text-[.84375rem] font-semibold">{r.text}</bdi>
      </div>
      <Place red={r.red} com={r.com} />
      {(!r.power || !r.faulty) && <span className="ms-2 text-[.6875rem] text-[var(--color-mute)]">({h(r.power ? "afterFix" : "off")})</span>}
    </div>
  );
}

function Evidence({ hunt }: { hunt: Hunt }) {
  const { h } = useH();
  const readings = useHunt((s) => s.work.readings),
    over = useHunt((s) => s.over);
  useSim((s) => s.version + (s.busy ? 0.5 : 0));
  useBench((s) => s.leads);
  useBench((s) => s.wires);
  useBench((s) => s.scope);
  useBench((s) => s.knobs);
  useBench((s) => `${s.dmmMode}${s.dmm2Mode}${s.power}`);
  const [note, setNote] = useState<HKey | null>(null);
  const list = huntInstruments(),
    ready = settled();
  return (
    <div>
      {!over && (
        <section aria-label={h("now")}>
          <h3 className="mb-1.5 text-[.84375rem] font-semibold">{h("now")}</h3>
          {!list.length && <p className="text-[.8125rem] leading-relaxed text-[var(--color-mute)]">{h("noInst")}</p>}
          <ul className="flex flex-col gap-1.5">
            {list.map((x) => (
              <li key={x.inst} data-now={x.inst} className="flex items-center gap-2 rounded-xl bg-[var(--color-wash)] py-1 pe-1 ps-3">
                <span className="min-w-0 flex-1 text-[.78125rem]">
                  {h(BRIEF[x.inst])}
                  <bdi dir="ltr" className="block truncate font-mono text-[.84375rem] font-semibold">{ready && x.text ? x.text : "…"}</bdi>
                </span>
                <button
                  className="btn btn-primary shrink-0"
                  disabled={!ready || !x.text}
                  onClick={() => {
                    const r = recordReading(x.inst);
                    setNote(r === "ok" ? null : `r_${r}`);
                  }}
                >
                  {h("record")}
                </button>
              </li>
            ))}
          </ul>
          {note && <p role="status" className="mt-1.5 text-[.78125rem] text-bad-ink">{h(note)}</p>}
        </section>
      )}
      <h3 className="mb-1.5 mt-4 text-[.84375rem] font-semibold">{h("recorded")}</h3>
      {!readings.length && <p className="text-[.8125rem] text-[var(--color-mute)]">{h("none")}</p>}
      <ol className="flex flex-col gap-2">
        {[...readings].reverse().map((r) => (
          <li key={r.id} data-reading={r.id} className={card}>
            <ReadingLine r={r} />
            {over ? (
              <p className="mt-1.5 text-[.78125rem]">
                {r.ref && showsSymptom(r) && (
                  <>
                    {h("healthyV")}: <bdi dir="ltr" className="font-mono">{obsText(r.ref, r.mode)}</bdi> ·{" "}
                  </>
                )}
                {r.mark && r.ref && (
                  <span style={{ color: markRight(r) ? "var(--color-ok)" : "var(--color-bad)" }}>
                    {markRight(r) ? "✓" : "✗"} {h(r.mark === "y" ? "yes" : "no")}
                  </span>
                )}
              </p>
            ) : (
              <div className="mt-2 flex items-center gap-1.5">
                <span className="min-w-0 flex-1 text-[.75rem] leading-snug">{h("askMark")}</span>
                {(["y", "n"] as const).map((m) => (
                  <button key={m} className="btn justify-center" data-on={r.mark === m} aria-pressed={r.mark === m} onClick={() => markReading(r.id, m)}>
                    {h(m === "y" ? "yes" : "no")}
                  </button>
                ))}
                <button className="btn btn-ghost icon-btn" aria-label={h("del")} onClick={() => dropReading(r.id)}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {!over && <Hints hunt={hunt} />}
    </div>
  );
}

/* ---------- diagnosis ---------- */
function usePlaces(hunt: Hunt): Places | null {
  const [p, setP] = useState<Places | null>(null);
  const mode = useBench((s) => s.labMode);
  useEffect(() => {
    let on = true;
    healthy().then((x) => on && x && setP(placesOf(hunt, x.parts)));
    return () => void (on = false);
  }, [hunt, mode]);
  return p;
}
const GROUPS = ["parts", "cords", "controls", "supplies", "meters"] as const;
function PlaceSelect({ places, value, onChange, groups, id }: { places: Places; value: string; onChange: (v: string) => void; groups: readonly (keyof Places)[]; id: string }) {
  const { h } = useH();
  const name = usePlaceName();
  return (
    <select id={id} className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{h("choose")}</option>
      {groups.map(
        (g) =>
          places[g].length > 0 && (
            <optgroup key={g} label={h(`g_${g}`)}>
              {places[g].map((x) => (
                <option key={x} value={x}>
                  {name(x)}
                </option>
              ))}
            </optgroup>
          ),
      )}
    </select>
  );
}

function Diagnose({ hunt }: { hunt: Hunt }) {
  const { h, lang } = useH();
  const places = usePlaces(hunt);
  const name = usePlaceName();
  const { claims, readings } = useHunt((s) => s.work);
  const verdict = useHunt((s) => s.verdict),
    busy = useHunt((s) => s.busy),
    over = useHunt((s) => s.over);
  const [where, setWhere] = useState(verdict?.claim.where ?? ""),
    [what, setWhat] = useState<What | "">(verdict?.claim.what ?? "");
  const right = claims.some((c) => c.verdict === "right");
  const whats = where ? whatsOf(hunt, where) : [];
  if (!places) return <p className="text-[.8125rem] text-[var(--color-mute)]">{h("wait")}</p>;
  const v = verdict?.v;
  const hit = v?.kind === "against" ? readings.find((r) => r.id === v.reading) : undefined;
  return (
    <div>
      {!right && !over && (
        <>
          <label htmlFor="hunt-where" className="mb-1 block text-[.84375rem] font-semibold">
            {h("where")}
          </label>
          <PlaceSelect id="hunt-where" places={places} groups={GROUPS} value={where} onChange={(x) => (setWhere(x), setWhat(x && whatsOf(hunt, x).length === 1 ? whatsOf(hunt, x)[0] : ""))} />
          {where && (
            <fieldset className="mt-3">
              <legend className="mb-1 text-[.84375rem] font-semibold">{h("what")}</legend>
              <div className="grid gap-1">
                {whats.map((x) => (
                  <label key={x} className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-[.8125rem] ${what === x ? "border-[var(--color-accent)] bg-[var(--color-accent)]/5" : "border-[var(--color-edge)]"}`}>
                    <input type="radio" name="hunt-what" value={x} checked={what === x} onChange={() => setWhat(x)} />
                    {h(`w_${x}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <button className="btn btn-primary mt-3" disabled={!where || !what || !!busy} onClick={() => void diagnose({ where, what: what as What })}>
            {h("propose")}
          </button>
        </>
      )}
      <div role="status" aria-live="polite" data-verdict-kind={v?.kind}>
        {busy === "diagnose" && <p className="mt-3 text-[.8125rem] text-[var(--color-mute)]">{h("working")}</p>}
        {(right || v) && !busy && (
          <div className={`mt-3 rounded-xl p-3 text-[.8125rem] leading-relaxed ${right ? "bg-[var(--color-ok)]/10" : v!.kind === "against" ? "bg-[var(--color-bad)]/10" : "bg-warn-wash"}`}>
            {right ? (
              h("v_right")
            ) : v!.kind === "partial" ? (
              <>
                <b>{h("v_partial")}</b> <Rich s={(v as { say: L10n }).say[lang]} />
              </>
            ) : v!.kind === "look" ? (
              <Rich s={(v as { say: L10n }).say[lang]} />
            ) : v!.kind === "against" && hit ? (
              <>
                <b>{h("v_against")}</b>
                <div className="my-1.5 rounded-lg bg-card p-2">
                  <ReadingLine r={hit} />
                </div>
                {h("v_would")} <bdi dir="ltr" className="font-mono font-semibold">{obsText((v as { would: Obs }).would, hit.mode)}</bdi>.
              </>
            ) : (
              h("v_fits")
            )}
          </div>
        )}
      </div>
      {right && !over && (
        <button className="btn btn-primary mt-3" onClick={() => useHunt.getState().setTab("repair")}>
          {h("t_repair")}
        </button>
      )}
      {claims.length > 0 && (
        <>
          <h3 className="mb-1 mt-4 text-[.84375rem] font-semibold">{h("before")}</h3>
          <ul className="flex flex-col gap-1 text-[.78125rem]">
            {claims.map((c) => (
              <li key={c.claim.where + c.claim.what}>
                {c.verdict === "right" ? "✓" : c.verdict === "partial" ? "~" : "✗"} {name(c.claim.where)}: {h(`w_${c.claim.what}`)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ---------- repair ---------- */
function Repair({ hunt }: { hunt: Hunt }) {
  const { h, lang } = useH();
  const places = usePlaces(hunt);
  const check = useHunt((s) => s.check),
    busy = useHunt((s) => s.busy),
    over = useHunt((s) => s.over),
    repaired = useHunt((s) => s.work.repaired);
  const power = useBench((s) => s.power),
    burnt = useBench((s) => (s.damaged ?? []).length > 0),
    wires = useBench((s) => s.wires);
  const [el, setEl] = useState(""),
    [done, setDone] = useState(false);
  // the cords as they are now, new ones included
  const list = useMemo(() => places && { ...places, cords: wires.map((w) => `w.${w.id}`) }, [places, wires]);
  const unit = (as: "dc" | "pp") => (as === "pp" ? "Vpp" : "V");
  return (
    <div>
      <p className="text-[.8125rem] leading-relaxed">{h("repairIntro")}</p>
      {!over && list && (
        <div className={`mt-3 ${card}`}>
          <label htmlFor="hunt-swap" className="mb-1 block text-[.8125rem] font-semibold">
            {h("swapWhat")}
          </label>
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <PlaceSelect id="hunt-swap" places={list} groups={["parts", "cords"]} value={el} onChange={(x) => (setEl(x), setDone(false))} />
            </div>
            <button className="btn shrink-0" disabled={!el} onClick={() => (swap(el), setDone(true))}>
              {h("swapDo")}
            </button>
          </div>
          <p role="status" className="mt-1.5 text-[.75rem] text-[var(--color-mute)]">{h(done ? "swapped" : "swapNote")}</p>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={!!busy} onClick={() => void checkNow()}>
          <Icon name="check" size={16} /> {h("checkIt")}
        </button>
        {!over && (
          <button className="btn" title={h("asFoundNote")} onClick={benchAsFound}>
            <Icon name="undo" size={16} /> {h("asFound")}
          </button>
        )}
      </div>
      <div role="status" aria-live="polite" data-repair={check ? String(check.ok) : undefined}>
        {busy === "check" && <p className="mt-3 text-[.8125rem] text-[var(--color-mute)]">{h("working")}</p>}
        {check && (
          <div className={`mt-3 rounded-xl p-3 text-[.8125rem] ${check.ok ? "bg-[var(--color-ok)]/10" : "bg-[var(--color-bad)]/10"}`}>
            <b>{h(check.ok ? (hunt.kind === "measure" ? "c_okM" : "c_ok") : "c_no")}</b> {!check.ok && (!power ? h("c_power") : burnt ? h("c_burnt") : hunt.kind === "measure" ? h("c_noM") : "")}
            {(hunt.kind === "circuit" || check.ok) && (
              <table className="mt-2 w-full text-[.78125rem]">
                <thead className="text-[.6875rem] text-[var(--color-mute)]">
                  <tr>
                    <th className="text-start font-medium">{h("p_point")}</th>
                    <th className="px-2 text-end font-medium">{h("p_want")}</th>
                    <th className="text-end font-medium">{h("p_got")}</th>
                  </tr>
                </thead>
                <tbody>
                  {hunt.points.map((p, k) => (
                    <tr key={p.name.en} className="border-t border-[var(--color-edge)]">
                      <td className="py-1.5"><Rich s={p.name[lang]} /></td>
                      <td className="whitespace-nowrap px-2 text-end font-mono"><bdi dir="ltr">{fmtEng(check.points[k].want, unit(p.as))}</bdi></td>
                      <td className="whitespace-nowrap text-end font-mono"><bdi dir="ltr">{check.points[k].got === null ? "—" : fmtEng(check.points[k].got!, unit(p.as))}</bdi></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
      {repaired && !over && (
        <button className="btn btn-primary mt-3" onClick={() => useHunt.getState().setTab("result")}>
          {h("toResult")}
        </button>
      )}
    </div>
  );
}

/* ---------- result ---------- */
function Question({ hunt }: { hunt: Hunt }) {
  const { h, lang } = useH();
  const answers = useHunt((s) => s.work.answers),
    over = useHunt((s) => s.over);
  const last = answers[answers.length - 1],
    solved = answers.includes(hunt.ask.right);
  return (
    <fieldset className={card}>
      <legend className="sr-only">{h("question")}</legend>
      <p className="mb-2 text-[.84375rem] font-medium leading-relaxed"><Rich s={hunt.ask.q[lang]} /></p>
      <div className="grid gap-1">
        {hunt.ask.options.map((o, k) => (
          <button key={o.en} data-answer={k} disabled={solved || over || answers.includes(k)} aria-pressed={last === k} className={`min-h-[44px] rounded-lg border px-3 py-1.5 text-start text-[.8125rem] ${solved && k === hunt.ask.right ? "border-[var(--color-ok)] bg-[var(--color-ok)]/10" : answers.includes(k) ? "border-[var(--color-bad)]/50 bg-[var(--color-bad)]/5" : "border-[var(--color-edge)] bg-card"}`} onClick={() => answer(k)}>
            <Rich s={o[lang]} />
          </button>
        ))}
      </div>
      {(last !== undefined || over) && (
        <p role="status" className="mt-2 text-[.8125rem] leading-relaxed">
          {last !== undefined && <b>{h(solved ? "q_ok" : "q_no")}</b>} {(solved || over) && <Rich s={hunt.ask.why[lang]} />}
        </p>
      )}
    </fieldset>
  );
}

function Result({ hunt }: { hunt: Hunt }) {
  const { h, lang } = useH();
  const work = useHunt((s) => s.work),
    over = useHunt((s) => s.over),
    busy = useHunt((s) => s.busy);
  const name = usePlaceName();
  const [ask, setAsk] = useState(false);
  const right = work.claims.some((c) => c.verdict === "right");
  const reveal = (
    <div className="mt-4 border-t border-[var(--color-edge)] pt-3">
      {ask ? (
        <div role="alertdialog" aria-label={h("reveal")}>
          <p className="text-[.8125rem]">{h("revealAsk")}</p>
          <div className="mt-2 flex gap-2">
            <button className="btn btn-primary" data-reveal onClick={() => void finish(true)}>
              {h("yesReveal")}
            </button>
            <button className="btn" onClick={() => setAsk(false)}>
              {h("stay")}
            </button>
          </div>
        </div>
      ) : (
        <button className="btn" onClick={() => setAsk(true)}>
          {h("reveal")}
        </button>
      )}
    </div>
  );
  if (!over) {
    const open: HKey[] = [];
    if (!right) open.push("m_diag");
    if (!work.repaired) open.push("m_repair");
    if (right && !work.answers.length) open.push("m_q");
    if (work.readings.some((r) => r.mark === null)) open.push("m_marks");
    return (
      <div>
        <h3 className="mb-1.5 text-[.84375rem] font-semibold">{h("question")}</h3>
        {right ? <Question hunt={hunt} /> : <p className="text-[.8125rem] text-[var(--color-mute)]">{h("qLater")}</p>}
        {open.length > 0 && (
          <p className="mt-3 text-[.78125rem] leading-relaxed text-[var(--color-mute)]">
            {h("missing")} {open.map((k) => h(k)).join(lang === "ar" ? "، " : ", ")}. {h("finishNote")}
          </p>
        )}
        <button className="btn btn-primary mt-3" data-finish disabled={!!busy} onClick={() => void finish(false)}>
          {h(busy === "finish" ? "wait" : "finish")}
        </button>
        {!right && reveal}
      </div>
    );
  }
  const s = assess(hunt, work),
    out = ruledOut(hunt, work.readings);
  return (
    <div>
      {work.revealed ? (
        <p className="text-[.8125rem]">{h("noScore")}</p>
      ) : (
        <section className={card} data-score={s.total}>
          <div className="flex items-baseline justify-between">
            <h3 className="text-[.875rem] font-semibold">{h("score")}</h3>
            <bdi dir="ltr" className="font-mono text-2xl font-semibold">{s.total}/100</bdi>
          </div>
          <table className="mt-2 w-full text-[.8125rem]">
            <tbody>
              {(Object.keys(MAX) as (keyof typeof MAX)[]).map((k) => (
                <tr key={k} className="border-t border-[var(--color-edge)]">
                  <td className="py-1.5">{h(`s_${k}`)}</td>
                  <td className="text-end font-mono"><bdi dir="ltr">{s[k as keyof Score]}/{MAX[k]}</bdi></td>
                </tr>
              ))}
              {s.hints < 0 && (
                <tr className="border-t border-[var(--color-edge)]">
                  <td className="py-1.5">{h("s_hints")}</td>
                  <td className="text-end font-mono"><bdi dir="ltr">−{-s.hints}</bdi></td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}
      <h3 className="mb-1 mt-4 text-[.84375rem] font-semibold">{h("cause")}</h3>
      <p className="text-[.84375rem] leading-relaxed" data-cause>
        <b>{name(hunt.truth.where)}: {h(`w_${hunt.truth.what}`)}.</b> <Rich s={hunt.cause[lang]} />
      </p>
      <button className="btn mt-2" data-point onClick={() => pointAt(hunt)}>
        <Icon name="target" size={16} /> {h("pointAt")}
      </button>
      <h3 className="mb-1 mt-4 text-[.84375rem] font-semibold">{h("others")}</h3>
      <ul className="flex flex-col gap-1.5 text-[.8125rem]">
        {hunt.suspects.map((c, k) => (
          <li key={c.where + c.what} className="flex gap-2">
            <span aria-hidden style={{ color: out[k] ? "var(--color-ok)" : "var(--color-mute)" }}>{out[k] ? "✓" : "–"}</span>
            <span>
              {name(c.where)}: {h(`w_${c.what}`)} <span className="text-[.75rem] text-[var(--color-mute)]">({h(out[k] ? "outBy" : "notOut")}{out[k] ? ` ${lang === "ar" ? "قراءاتك" : "your readings"}` : ""})</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 rounded-lg bg-[var(--color-wash)] px-3 py-2 text-[.78125rem] leading-relaxed">{h("unlocked")}</p>
      <h3 className="mb-1.5 mt-4 text-[.84375rem] font-semibold">{h("question")}</h3>
      <Question hunt={hunt} />
      <Hints hunt={hunt} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => startHunt(hunt.id)}>{h("again")}</button>
        <button
          className="btn"
          onClick={() => {
            leaveHunt();
            if (st().panel !== "hunt") st().setPanel("hunt");
          }}
        >
          {h("other")}
        </button>
      </div>
    </div>
  );
}
