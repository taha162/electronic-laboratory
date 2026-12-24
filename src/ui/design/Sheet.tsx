"use client";
/** The parts both a proposal and a circuit on the bench are shown with: state, result, circuit, parts. */
import { useMemo } from "react";
import type { Goal, Issue, Report } from "@/design/check";
import type { Plan } from "@/design/make";
import type { L10n } from "@/lab/experiments";
import { num } from "@/lab/results";
import { reading, si } from "@/lab/units";
import type { Snapshot } from "@/store/bench";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { Rich } from "../lab/Eq";
import { bounds, Schematic } from "../Schematic";
import { figureOf, namedParts } from "./figures";
import { W, type Word } from "./words";

export function useW() {
  const { t, lang } = useT();
  const w = (k: Word, v?: Record<string, string | number>) => Object.entries(v ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), W[k][lang]);
  return { t, lang, w, l: (x: L10n) => x[lang] };
}
export const Ltr = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <bdi dir="ltr" className={className}>
    {children}
  </bdi>
);

/** a value of a goal with its unit */
export function goalText(g: Pick<Goal, "unit">, x: number): string {
  if (g.unit === "%") return `${num(x)} %`;
  if (g.unit === "×") return `×${num(x)}`;
  if (g.unit === "Hz") return si(x, " Hz").replace(/([kM]) Hz/, " $1Hz");
  return reading(x, g.unit as "V" | "A");
}
export function askedText(g: Goal, w: (k: Word) => string): string {
  const iso = (x: number) => `\u2066${goalText(g, x)}\u2069`;
  if (g.min !== undefined && g.max !== undefined) return `${iso(g.min)} ${w("to")} ${iso(g.max)}`;
  return g.min !== undefined ? `${w("atLeast")} ${iso(g.min)}` : `${w("atMost")} ${iso(g.max!)}`;
}

/** where the result lies in the band that was asked for */
function Band({ g }: { g: Goal }) {
  const { min, max, got } = g;
  if (!got) return null;
  let a: number, b: number;
  if (min !== undefined && max !== undefined) {
    const half = Math.max((max - min) / 2, 1e-12);
    [a, b] = [min - half * 1.5, max + half * 1.5];
  } else if (max !== undefined) [a, b] = [0, Math.max(max * 1.6, Math.min(got[1] * 1.1, max * 4))];
  else [a, b] = [0, Math.max(min! * 2, Math.min(got[1] * 1.15, min! * 6))];
  const at = (x: number) => Math.min(Math.max((x - a) / (b - a), 0.01), 0.99) * 100;
  const [lo, hi] = [at(got[0]), at(got[1])];
  const from = min !== undefined ? at(min) : 0,
    to = max !== undefined ? at(max) : 100;
  const edge = "absolute top-1/2 h-3.5 w-px -translate-y-1/2 bg-[var(--color-mute)]";
  return (
    <div dir="ltr" aria-hidden className="relative my-1.5 h-4">
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[var(--wash2)]" />
      <div className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-[var(--color-ok)]/45" style={{ left: `${from}%`, width: `${to - from}%` }} />
      {min !== undefined && <div className={edge} style={{ left: `${from}%` }} />}
      {max !== undefined && <div className={edge} style={{ left: `${to}%` }} />}
      <div className={`absolute top-1/2 h-3 min-w-3 -translate-x-1.5 -translate-y-1/2 rounded-full border-2 border-card ${g.ok ? "bg-[var(--ok-ink)]" : "bg-[var(--bad-ink)]"}`} style={{ left: `${lo}%`, width: `calc(${hi - lo}% + 12px)` }} />
    </div>
  );
}
export function GoalRow({ g }: { g: Goal }) {
  const { w, l } = useW();
  const [a, b] = g.got ? g.got.map((x) => goalText(g, x)) : [];
  return (
    <li data-goal={g.id} data-ok={g.ok} className="border-b border-[var(--color-edge)] py-2 last:border-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-[.8125rem] font-medium">{l(g.name)}</span>
        <Ltr className="shrink-0 font-mono text-[.875rem] font-semibold">{!g.got ? "—" : a === b ? a : `${a} … ${b}`}</Ltr>
      </div>
      <Band g={g} />
      <div className="flex items-baseline justify-between gap-3 text-[.75rem] text-[var(--color-mute)]">
        <span>
          {w("askedFor")}: {askedText(g, w)}
        </span>
        <span className={`flex shrink-0 items-center gap-1 font-semibold ${g.ok ? "text-ok-ink" : "text-bad-ink"}`}>
          <Icon name={g.ok ? "check" : "close"} size={14} /> {w(!g.got ? "unknown" : g.ok ? "met" : "unmet")}
        </span>
      </div>
    </li>
  );
}

export function Issues({ issues }: { issues: Issue[] }) {
  const { w, l } = useW();
  if (!issues.length) return null;
  return (
    <section data-issues>
      <h3 className="sec">{w("warn")}</h3>
      <ul className="flex flex-col gap-1.5 text-[.8125rem] leading-relaxed">
        {issues.map((x) => (
          <li key={x.id} data-issue={x.id} data-bad={x.bad} className={`rounded-lg border-s-4 px-3 py-1.5 ${x.bad ? "border-[var(--bad-ink)] bg-[var(--color-wash)]" : "border-[var(--color-warn)] bg-[var(--warn-wash)]"}`}>
            <b className={x.bad ? "text-bad-ink" : "text-warn-ink"}>{w(x.bad ? "fault" : "warning")}: </b>
            <Rich s={l(x.text)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** the result of a check; `old`: the circuit has changed since */
export function Result({ r, old }: { r: Report; old?: boolean }) {
  const { w } = useW();
  return (
    <div style={old ? { opacity: 0.55 } : undefined}>
      {r.goals.length > 0 && (
        <>
          <h3 className="sec">{w("goals")}</h3>
          <ul className="rounded-xl bg-card px-3">
            {r.goals.map((g) => (
              <GoalRow key={g.id} g={g} />
            ))}
          </ul>
        </>
      )}
      <Issues issues={r.issues} />
    </div>
  );
}
export const verdict = (r: Report): Word => (r.ok ? "sayPass" : r.goals.length ? "sayFail" : "sayNoSol");

export type SimState = "yes" | "no" | "open";
/**
 * The three states a design can have, in their order. The lab gives the first two; the last one
 * is given by a person, and stands apart until then.
 */
export function Track({ sim, real }: { sim: SimState; real: boolean }) {
  const { w } = useW();
  const step = (name: string, st: SimState, text: string, last?: boolean) => (
    <li data-state={st} className="relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      {!last && <span aria-hidden className={`absolute start-1/2 top-[13px] h-0.5 w-full ${st === "yes" ? "bg-[var(--ok-ink)]" : "bg-[var(--color-edge)]"}`} />}
      <span
        aria-hidden
        className={`relative grid h-7 w-7 place-items-center rounded-full border-2 ${st === "yes" ? "border-[var(--ok-ink)] bg-[var(--ok-ink)] text-[var(--color-panel)]" : st === "no" ? "border-[var(--bad-ink)] bg-[var(--bad-ink)] text-[var(--color-panel)]" : `${last ? "border-dashed" : ""} border-[var(--color-mute)] bg-[var(--color-panel)] text-[var(--color-mute)]`}`}
      >
        {st !== "open" && <Icon name={st === "yes" ? "check" : "close"} size={15} />}
      </span>
      <span className="text-[.75rem] font-semibold leading-tight">{name}</span>
      <span className="text-[.6875rem] leading-tight text-[var(--color-mute)]">{text}</span>
    </li>
  );
  return (
    <ol data-track={real ? "real" : sim === "yes" ? "sim" : "proposed"} aria-label={w("stState")} className="my-1 flex py-1">
      {step(w("proposed"), "yes", w("done"))}
      {step(w(sim === "yes" ? "sim" : "simNot"), sim, w(sim === "yes" ? "done" : sim === "no" ? "failed" : "notYet"))}
      {step(w("real"), real ? "yes" : "open", w(real ? "done" : "notYet"), true)}
    </ol>
  );
}

/** the design as a textbook draws it, with the parts it has now */
export function Drawing({ snap, plan, supply }: { snap: Snapshot; plan: Plan; supply: string }) {
  const { w } = useW();
  const fig = useMemo(() => figureOf(plan.kind, namedParts(plan, snap.customParts), supply), [snap, plan, supply]);
  return (
    <div className="rounded-xl border border-[var(--color-edge)] bg-[var(--paper)] px-2 py-1" data-drawing>
      <div className="mx-auto" style={{ maxWidth: bounds(fig).w * 1.35 }}>
        <Schematic fig={fig} title={w("circuit")} className="block w-full" />
      </div>
    </div>
  );
}
