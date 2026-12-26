"use client";
/**
 * The Physics Microscope: one component of the student's own circuit at three levels. It reads the
 * solution every other view reads and writes nothing to the bench; "what if" is solved beside it.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useBench } from "@/store/bench";
import type { Analysis, PartInfo } from "@/lab/analysis";
import { currentAnalysis, isFresh, reducedMotion, useAnalysis } from "@/lab/live";
import { inspectPart, levelOfPart, show, type Qty, type View } from "@/lab/microscope";
import { NOT_HERE, SIGNS, STATES, WORDS } from "@/lab/microWords";
import { circuitVersion } from "@/lab/circuitVersion";
import { heatOf } from "@/lab/thermal";
import { useHeat } from "@/lab/heat";
import { useSim } from "@/lab/simController";
import { dialsOf, type Dial } from "@/lab/whatIf";
import { Eq, Rich } from "../lab/Eq";
import { Icon } from "../icons";
import { KINDS } from "../kinds";
import { Panel } from "../Panel";
import { useT } from "../i18n";
import { useUi } from "../uiState";
import { closeMicro, lookAt, useMicro, type MicroLevel } from "./store";
import { Curve } from "./Curve";
import { Explore, HypoBar, useHypo } from "./Explore";
import { Inside, Key, pictureKey } from "./Inside";
import { Block } from "./Tags";
import { canStage, Solid, Stage } from "./Stage";
import { OpenKey, Shelf } from "../Part3D";
import { PICTURE, THE, W } from "./words";
import { usePhone } from "../usePhone";

const LEVELS: MicroLevel[] = ["edu", "eng", "phy"];
const NO_DIALS: Dial[] = [];
/** changes with every change of the bench, so that the page knows at once that its values are old */

/** parts worth opening: those of the board, and the potentiometers of the trainer that are in use */
function choices(an: Analysis): { mine: PartInfo[]; rest: PartInfo[] } {
  const parts = [...an.parts.values()].filter((p) => p.onBoard || (p.kind === "VR" && p.state !== "open" && p.state !== "unpowered"));
  const inUse = (p: PartInfo) => p.state === "active" || p.state === "idle" || p.state === "burnt";
  const rank = (p: PartInfo) => ["full", "two", "none"].indexOf(levelOfPart(p.kind));
  const order = (a: PartInfo, b: PartInfo) => rank(a) - rank(b);
  return { mine: parts.filter(inUse).sort(order), rest: parts.filter((p) => !inUse(p)).sort(order) };
}

/** the part at the head of its page, where there is no room for it beside the page */
function Hand({ v, def }: { v: View; def?: PartInfo["def"] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="micro-hand">
      <Solid v={v} def={def} open={open} setOpen={setOpen} />
      <OpenKey open={open} setOpen={setOpen} />
    </div>
  );
}

function List({ an }: { an: Analysis }) {
  const { t, lang } = useT();
  const { mine, rest } = choices(an);
  const rows = (ps: PartInfo[]) => (
    <ul className="space-y-1.5">
      {ps.map((p) => {
        const none = levelOfPart(p.kind) === "none";
        return (
          <li key={p.id}>
            <button className="flex min-h-11 w-full cursor-pointer flex-wrap items-center gap-x-2 rounded-lg bg-[var(--color-wash)] px-3 py-1.5 text-start text-[.8125rem] hover:bg-wash2" data-pick={p.id} onClick={() => lookAt(p.id)}>
              <bdi className="font-bold">{p.label}</bdi>
              {/* with large words the state goes under the name */}
              <span className="min-w-min flex-[1_1_6rem]">
                {KINDS[p.kind]?.[lang]} <bdi className="text-[var(--color-mute)]">{p.value}</bdi>
              </span>
              <span className="text-[.71875rem] text-[var(--color-mute)]">{none ? W.noLevel[lang] : t(`st_${p.state}`)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      <p className="mb-3 text-[.8125rem]">{W.pickNote[lang]}</p>
      <h3 className="sec">{W.inCircuit[lang]}</h3>
      {mine.length ? rows(mine) : <p className="text-[.78125rem] text-[var(--color-mute)]">{W.nothing[lang]}</p>}
      <div className="shelf-box mt-5">
        <h3 className="sec">{W.shelf[lang]}</h3>
        <Shelf />
      </div>
      {rest.length > 0 && (
        <details className="fold mt-5" open={!mine.length || undefined}>
          <summary className="text-[.8125rem]">{W.others[lang]}</summary>
          {rows(rest)}
        </details>
      )}
    </>
  );
}

function Values({ rows, eq }: { rows: Qty[]; eq?: boolean }) {
  const { lang } = useT();
  return (
    <dl>
      {rows.map((r) => (
        <div key={r.id} className="flex items-baseline gap-2 border-t border-[var(--color-edge)] py-1 first:border-0" data-qty={r.id}>
          <dt className="min-w-0 flex-1 text-[.75rem]">
            <span className="me-1.5">
              <Eq s={r.sym} className="text-[.8125rem] font-semibold" />
            </span>
            <span className="text-[var(--color-mute)]">
              <Rich s={r.name[lang]} />
            </span>
            {eq && r.eq && <Eq s={r.eq} className="block text-[.71875rem] text-[var(--color-mute)]" />}
          </dt>
          <dd className="shrink-0 text-[.875rem] font-semibold">
            <Eq s={show(r.value, r.unit)} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

const Lines = ({ xs }: { xs: { en: string; ar: string }[] }) => {
  const { lang } = useT();
  return (
    <ul className="space-y-1.5 text-[.8125rem] leading-relaxed">
      {xs.map((x) => (
        <li key={x.en}>
          <Rich s={x[lang]} />
        </li>
      ))}
    </ul>
  );
};

/** the state in words, and in a changing circuit the instant it is read at */
function Now({ v }: { v: View }) {
  const { t, lang } = useT();
  const state = v.state === "burnt" || v.state === "open" || v.state === "unpowered" || v.state === "short" ? STATES[v.state] : !v.known ? STATES.unknown : null;
  return (
    <div className="mb-3" data-state={v.region?.id ?? v.state}>
      <p className="text-[.75rem] text-[var(--color-mute)]">{W.now[lang]}</p>
      <p className="text-[1.0625rem] font-bold leading-snug">{v.region?.name[lang] ?? t(`st_${v.state}`)}</p>
      <p className="text-[.8125rem] leading-relaxed">
        <Rich s={(state && !v.region ? state : (v.region?.why ?? WORDS[v.kind]!.idea[0]))[lang]} />
      </p>
      {v.warn && (
        <p className="mt-1.5 rounded-lg bg-[var(--warn-wash)] px-2.5 py-1.5 text-[.78125rem] text-warn-ink">
          <Rich s={v.warn[lang]} />
        </p>
      )}
      {v.ac && v.known && (
        <div className="mt-2 rounded-lg bg-[var(--color-wash)] px-2.5 py-1.5">
          <div className="flex items-center gap-2 text-[.75rem]">
            <span className="flex-1">
              {W.instant[lang]} <Eq s={show(v.phase * v.period, "s")} className="font-semibold" />
            </span>
            <button className="btn slim" onClick={() => useMicro.setState({ phase: null })}>
              {W.peak[lang]}
            </button>
          </div>
          <div dir="ltr" className="flex items-center">
            <input type="range" min={0} max={0.996} step={0.004} value={v.phase} aria-label={W.instant[lang]} aria-valuetext={show(v.phase * v.period, "s")} className="w-full accent-[var(--color-accent)]" onChange={(e) => useMicro.setState({ phase: +e.target.value })} />
          </div>
          {v.shares.length > 0 && (
            <p className="text-[.75rem]">
              <span className="text-[var(--color-mute)]">{W.shares[lang]}:</span>{" "}
              {v.shares
                .filter((s) => s.share >= 0.01)
                .map((s, i) => (
                  <span key={s.id}>
                    {i > 0 && " · "}
                    {s.name[lang]} <bdi className="font-mono font-semibold">{Math.round(s.share * 100)} %</bdi>
                  </span>
                ))}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** one period of each quantity, one under the other, with the instant marked */
function Waves({ v }: { v: View }) {
  const { lang } = useT();
  if (!v.waves.length) return null;
  return (
    <Block kind="calc" title={W.waves[lang]}>
      {v.waves.map(({ sym, unit, w }) => {
        let lo = Infinity,
          hi = -Infinity;
        for (const y of w) (lo = Math.min(lo, y)), (hi = Math.max(hi, y));
        const Y = (y: number) => 40 - ((y - lo) / (hi - lo || 1)) * 36;
        const d = Array.from(w, (y, i) => `${i ? "L" : "M"}${((i / w.length) * 300).toFixed(1)} ${Y(y).toFixed(1)}`).join("");
        return (
          <div key={sym} className="flex items-center gap-2 py-0.5" dir="ltr">
            <Eq s={sym} className="w-9 shrink-0 text-[.75rem] font-semibold" />
            <svg viewBox="0 0 300 44" preserveAspectRatio="none" className="h-11 min-w-0 flex-1" aria-hidden>
              {lo < 0 && hi > 0 && <path d={`M0 ${Y(0)}H300`} stroke="var(--axis)" vectorEffect="non-scaling-stroke" />}
              <path d={d} fill="none" stroke="var(--s1)" strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
              <path d={`M${v.phase * 300} 0V44`} stroke="var(--color-ink)" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="w-[4.9rem] shrink-0 text-end font-mono text-[.6875rem] leading-tight">
              <Eq s={show(hi, unit)} className="block" />
              <Eq s={show(lo, unit)} className="block text-[var(--color-mute)]" />
            </span>
          </div>
        );
      })}
    </Block>
  );
}

function NotShown({ v }: { v: View }) {
  const { lang } = useT();
  return (
    <Block kind="absent" title={W.absent[lang]} note={false}>
      <ul className="space-y-1.5 text-[.78125rem] leading-snug">
        {WORDS[v.kind]!.absent.map((a) => (
          <li key={a.what.en}>
            <Rich s={a.what[lang]} />
            <span className="block text-[.71875rem] text-[var(--color-mute)]">
              {W.needs[lang]}: <Rich s={a.needs[lang]} />
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Model({ v }: { v: View }) {
  const { lang } = useT();
  const w = WORDS[v.kind]!;
  return (
    <section className="mb-3">
      <h4 className="sec">{W.model[lang]}</h4>
      <dl className="space-y-1 text-[.78125rem] leading-snug">
        {([[W.real, w.real], [W.sim, w.model], [W.origin, w.origin]] as const).map(([k, x]) => (
          <div key={k.en}>
            <dt className="inline font-semibold">{k[lang]}: </dt>
            <dd className="inline">
              <Rich s={x[lang]} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** what matters at a glance: which half of the cycle, the curve with the working point, the current and the power */
function Glance({ v, p, an, alt }: { v: View; p: PartInfo; an: Analysis; alt?: View | null }) {
  const { lang } = useT();
  const wave = v.waves.find((x) => x.sym === "V_{AK}")?.w;
  const across = v.rows.find((r) => r.sym === "V_{AK}")?.value ?? 0;
  const live = v.known && (v.state === "active" || v.state === "idle");
  const i = an.current(p.pins[0].into).mean,
    power = an.power(p);
  const ac = v.ac;
  return (
    <div className="mb-4 flex flex-col gap-3" data-glance>
      {ac && wave && (
        <div role="group" aria-label={W.half[lang]} className="glass pills pills-two">
          <button aria-pressed={across >= 0} data-half-cycle="+" onClick={() => useMicro.setState({ phase: null })}>
            {W.pos[lang]}
          </button>
          <button
            aria-pressed={across < 0}
            data-half-cycle="-"
            onClick={() => {
              let at = 0;
              wave.forEach((y, k) => y < wave[at] && (at = k));
              useMicro.setState({ phase: at / wave.length });
            }}
          >
            {W.neg[lang]}
          </button>
        </div>
      )}
      {v.curve && (
        <section className="tile p-4" data-kind="derived">
          <h3 className="mb-1 text-[1.0625rem] font-medium">{W.curve[lang]}</h3>
          <Curve c={v.curve} alt={alt?.curve} />
        </section>
      )}
      {live && (
        <dl className="grid grid-cols-2 gap-3">
          <div className="fig lit" style={{ backgroundColor: "var(--c-yellow)" }}>
            <dt>
              {(ac ? W.meanI : W.nowI)[lang]} {v.kind !== "D" && v.kind !== "Z" && v.kind !== "LED" && <Eq s={v.kind === "NPN" || v.kind === "PNP" ? "I_C" : "I_D"} />}
            </dt>
            <dd>
              <bdi dir="ltr">{show(i, "A")}</bdi>
            </dd>
          </div>
          {power !== null && (
            <div className="fig lit" style={{ backgroundColor: "var(--c-blue)" }}>
              <dt>{(ac ? W.meanP : W.nowP)[lang]}</dt>
              <dd>
                <bdi dir="ltr">{show(power, "W")}</bdi>
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

function Educational({ v }: { v: View }) {
  const { lang } = useT();
  const w = WORDS[v.kind]!;
  // the few numbers a beginner needs; the next level has them all
  const few = v.rows.filter((r) => r.basis === "calc" && !["V_{BC}", "I_E", "I_G"].includes(r.sym));
  return (
    <>
      <Now v={v} />
      {few.length > 0 && (
        <Block kind="calc">
          <Values rows={few} />
        </Block>
      )}
      <h4 className="sec">{W.idea[lang]}</h4>
      <Lines xs={w.idea} />
      <h4 className="sec">{W.acts[lang]}</h4>
      <Lines xs={w.acts} />
    </>
  );
}

function Engineering({ v, hypo }: { v: View; hypo: View | null }) {
  const { lang } = useT();
  const calc = v.rows.filter((r) => r.basis === "calc"),
    derived = v.rows.filter((r) => r.basis === "derived");
  return (
    <>
      <Now v={v} />
      {calc.length > 0 && (
        <Block kind="calc" title={W.values[lang]}>
          <Values rows={calc} />
          {SIGNS[v.kind] && (
            <p className="mt-1 text-[.71875rem] text-[var(--color-mute)]">
              {W.signs[lang]}: <Rich s={SIGNS[v.kind]![lang]} />
            </p>
          )}
        </Block>
      )}
      {v.eqs.length > 0 && (
        <Block kind="derived" title={W.eqs[lang]}>
          {v.eqs.map((e) => (
            <div key={e.id} className="border-t border-[var(--color-edge)] py-1.5 first:border-0" data-eq={e.id}>
              <p className="text-[.75rem] text-[var(--color-mute)]">{e.name[lang]}</p>
              <Eq s={e.eq} className="block text-[.8125rem] font-semibold" />
              {e.used && (
                <span dir="ltr" className="block text-[.75rem]">
                  <Eq s={`${e.gives ? "= " : ""}${e.used}`} />
                  {e.gives && <Eq s={` = ${e.gives}`} className="font-bold" />}
                </span>
              )}
            </div>
          ))}
          <p className="mt-1 text-[.71875rem] text-[var(--color-mute)]">
            <Rich s={W.symbols[lang]} />
            {(v.kind === "NPN" || v.kind === "PNP") && (
              <>
                {" "}
                <Eq s="V_{CB} = −V_{BC}" />
              </>
            )}
          </p>
        </Block>
      )}
      {derived.length > 0 && (
        <Block kind="derived" title={W.more[lang]}>
          <Values rows={derived} eq />
        </Block>
      )}
      {v.curve && (
        <Block kind="derived" title={W.curve[lang]}>
          <Curve c={v.curve} alt={hypo?.curve} />
        </Block>
      )}
      <Waves v={v} />
      {v.params.length > 0 && (
        <section className="mb-3">
          <h4 className="sec">{W.params[lang]}</h4>
          <Values rows={v.params.map((q) => ({ ...q, id: q.sym, basis: "calc" as const }))} />
        </section>
      )}
      <Model v={v} />
      <NotShown v={v} />
    </>
  );
}

function Internal({ v, hypo, model }: { v: View; hypo: View | null; model?: string }) {
  const { lang } = useT();
  const moving = useMicro((s) => s.moving);
  // what moves is the state being looked at: the hypothesis while there is one
  const seen = hypo?.region ? hypo : v;
  if (v.level !== "full")
    return (
      <>
        <p className="mb-3 text-[.8125rem]" data-no-inside>
          {W.noInside[lang]}
        </p>
        <NotShown v={v} />
      </>
    );
  if (!v.region)
    return (
      <>
        <Now v={v} />
        <NotShown v={v} />
      </>
    );
  const key = seen.rows.filter((r) => ["V_{AK}", "V_{BE}", "V_{CE}", "V_{GS}", "V_{DS}", "I", "I_C", "I_B", "I_D"].includes(r.sym));
  return (
    <>
      <Now v={v} />
      <Block kind="illus" title={W.inside[lang]}>
        {seen !== v && <p className="mb-1 inline-block rounded bg-[var(--warn-wash)] px-2 py-0.5 text-[.75rem] font-semibold text-warn-ink">◇ {W.hypo[lang]}: {seen.region!.name[lang]}</p>}
        <Inside v={seen} moving={moving} model={model} />
        <Key v={seen} />
        <p className="mt-2 text-[.8125rem] leading-relaxed" data-picture-text>
          <Rich s={PICTURE[pictureKey(seen)][lang]} />
        </p>
        <p className="mt-1.5 text-[.71875rem] text-[var(--color-mute)]">{W.carriers[lang]}</p>
        {!reducedMotion() && (
          <button className="btn slim mt-1.5" aria-pressed={!moving} onClick={() => useMicro.setState({ moving: !moving })}>
            <Icon name={moving ? "pause" : "play"} size={15} /> {(moving ? W.stop : W.play)[lang]}
          </button>
        )}
      </Block>
      <Block kind="calc" title={seen === v ? W.values[lang] : `◇ ${W.if[lang]}: ${W.values[lang]}`} note={seen === v}>
        <Values rows={key} />
      </Block>
      <NotShown v={v} />
    </>
  );
}

export function MicroPanel() {
  const { lang } = useT();
  const id = useMicro((s) => s.id),
    level = useMicro((s) => s.level),
    phase = useMicro((s) => s.phase);
  const veil = useUi((s) => s.veil);
  const seen = useAnalysis();
  const moduleId = useBench((s) => s.moduleId);
  const error = useSim((s) => s.error);
  // a page opened just after a change must not start from the solution before it
  // and `seen` follows a frame or more behind the bench: that of another board is never shown
  const now = (seen?.built.snap.moduleId === moduleId ? seen : null) ?? currentAnalysis();
  // a cord moved: until the answer comes the page stays where it was, marked as old
  const held = useRef<Analysis | null>(null);
  if (now) held.current = now;
  const an = now ?? (!error && held.current?.built.snap.moduleId === moduleId ? held.current : null);
  const p = (id && an?.parts.get(id)) || null;
  const warmth = useHeat((s) => (p?.def && heatOf(p.def) ? Math.round((s.h[p.id] ?? 0) * 100) / 100 : undefined));
  const real = useMemo(() => (an && p ? inspectPart(an, p.id, { phase, heat: warmth }) : null), [an, p, phase, warmth]);
  const dials = useMemo(() => (an && p && real && real.level !== "none" && real.state !== "burnt" ? dialsOf(an, p) : NO_DIALS), [an, p, real]);
  const hypo = useHypo(an, p, real, dials);
  // asked with the change itself, not after the next picture: values that are no longer true say so at once
  const same = useBench(() => !!an && isFresh(an));
  const fresh = same && !error;
  const tabs = useRef<HTMLDivElement>(null);
  // the part went with its board or was taken away: only the solution of the bench as it is now can tell
  useEffect(() => {
    if (an && same && id && !an.parts.has(id)) useMicro.setState({ id: null, phase: null });
  }, [an, same, id]);

  const { mine, rest } = an ? choices(an) : { mine: [], rest: [] };
  const option = (q: PartInfo) => (
    <option key={q.id} value={q.id}>
      {`${q.label} · ${KINDS[q.kind]?.[lang] ?? q.kind}${q.value ? ` · ${q.value}` : ""}`}
    </option>
  );
  const arrows = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const k = (LEVELS.indexOf(level) + (lang === "ar" ? -by : by) + 3) % 3;
    useMicro.setState({ level: LEVELS[k] });
    (tabs.current?.children[k] as HTMLElement).focus();
  };
  const open = p && real && real.level !== "none";
  const { phone, narrow } = usePhone();
  const stage = useMicro((s) => s.stage);
  const large = !veil && !phone && !narrow && !!an && !!p && canStage(real);
  const head = open && real.level === "full" ? W.part[lang].replace("{p}", `${THE[p.kind][lang]} \u2066${p.label}\u2069`) : null;
  const when = open && real.ac && real.known ? (phase === null ? W.atPeak : W.atTime)[lang].replace("{t}", `\u2066${show(real.phase * real.period, "s")}\u2069`) : undefined;
  const showIt = () => {
    if (!p) return;
    lookAt(p.id);
    useMicro.setState({ stage: false });
    const U = useUi.getState();
    // beside the page there is room for the drawing only on a wide screen
    if (U.schematic && window.innerWidth < 1180) useBench.getState().setPanel("none");
    U.setInside(true);
    useUi.setState({ schematicView: "drawing" });
  };
  return (
    <>
    {large && stage && <Stage v={hypo.view?.region ? hypo.view : real!} def={p!.def} />}
    <Panel
      open={!phone && !narrow}
      title={head ?? W.title[lang]}
      sub={when}
      onClose={closeMicro}
      scrollKey={`${id}|${level}`}
      bar={
        !veil && an && id ? (
          <>
            <div className="flex shrink-0 items-center gap-2 px-4 pt-2">
              <select className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--color-edge)] bg-card px-2 text-[.8125rem] font-semibold" aria-label={W.choose[lang]} value={id} onChange={(e) => lookAt(e.target.value || null)}>
                <option value="">{W.pick[lang]}…</option>
                {mine.length > 0 && <optgroup label={W.inCircuit[lang]}>{mine.map(option)}</optgroup>}
                {rest.length > 0 && <optgroup label={W.others[lang]}>{rest.map(option)}</optgroup>}
                {p && !mine.includes(p) && !rest.includes(p) && option(p)}
              </select>
              {large && !stage && (
                <button className="btn icon-btn min-h-11 shrink-0" aria-label={W.seePart[lang]} title={W.seePart[lang]} data-stage-on onClick={() => useMicro.setState({ stage: true })}>
                  <Icon name="micro" size={18} />
                </button>
              )}
              <button className="btn min-h-11 shrink-0" onClick={showIt} data-show-in-circuit>
                <Icon name="schematic" size={17} /> {W.show[lang]}
              </button>
            </div>
            {open && (
              <div ref={tabs} role="tablist" aria-label={W.levels[lang]} className="mx-4 my-2 grid shrink-0 grid-cols-3 gap-1 rounded-xl bg-[var(--color-wash)] p-1" onKeyDown={arrows}>
                {LEVELS.map((x) => (
                  <button key={x} role="tab" id={`micro-${x}`} aria-controls="micro-page" aria-selected={level === x} tabIndex={level === x ? 0 : -1} className="btn min-h-11 justify-center !px-1 !text-[length:max(.78125rem,11px)]" data-on={level === x} onClick={() => useMicro.setState({ level: x })}>
                    {W[x][lang]}
                  </button>
                ))}
              </div>
            )}
            {open && hypo.on && <HypoBar />}
          </>
        ) : undefined
      }
    >
      {veil ? (
        <Veiled />
      ) : !an ? (
        <p className="text-[.8125rem]" role="status" data-no-solution>
          {(error ? W.noSolution : W.busy)[lang]}
        </p>
      ) : !p || !real ? (
        <List an={an} />
      ) : real.level === "none" ? (
        <div data-unsupported>
          <p className="text-[.9375rem] font-bold">{W.noLevel[lang]}</p>
          <p className="mt-1 text-[.8125rem] leading-relaxed">{(NOT_HERE[p.kind] ?? NOT_HERE.other)[lang]}</p>
        </div>
      ) : (
        <div id="micro-page" role="tabpanel" aria-labelledby={`micro-${level}`} data-micro-part={p.id} data-fresh={fresh} data-circuit={circuitVersion(an.built.snap)}>
          {!fresh && (
            <p role="status" className="mb-2 rounded-lg bg-inv px-3 py-1.5 text-[.78125rem] text-on-inv">
              {W.stale[lang]}
            </p>
          )}
          <div style={fresh ? undefined : { opacity: 0.55 }}>
            {level === "edu" && !(large && stage) && canStage(real) && <Hand v={hypo.view?.region ? hypo.view : real} def={p.def} />}
            {level === "edu" && real.level === "full" && (
              <>
                <Glance v={real} p={p} an={an} alt={hypo.view} />
                <button className="cta mb-4 w-full" data-to-bench-back onClick={closeMicro}>
                  {W.toBench[lang]}
                </button>
              </>
            )}
            {level === "edu" ? <Educational v={real} /> : level === "eng" ? <Engineering v={real} hypo={hypo.view} /> : <Internal v={real} hypo={hypo.view} model={p.def?.model} />}
          </div>
          {real.known && <Explore an={an} p={p} real={real} hypo={hypo} dials={dials} />}
        </div>
      )}
    </Panel>
    </>
  );
}
function Veiled() {
  const { t } = useT();
  return <p className="text-[.8125rem]">{t("huntVeil")}</p>;
}
