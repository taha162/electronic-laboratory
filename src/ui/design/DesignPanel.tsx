"use client";
/** From a wish to a circuit on the bench: choose, fill in, look at the simulated result, place, check again. */
import { useEffect, useMemo, useRef, useState } from "react";
import { roleParts, type Goal } from "@/design/check";
import { designVersion } from "@/design/record";
import { ABOUT, assumedFields, fieldsOf, fieldText, specOf, type Spec } from "@/design/spec";
import { circuitVersion } from "@/lab/circuitVersion";
import { useAfterPaint } from "@/lab/live";
import { parseNum } from "@/lab/results";
import { CLOUD } from "@/cloud/config";
import type { L10n } from "@/lab/experiments";
import { useBench } from "@/store/bench";
import { HuntBusy } from "../HuntBusy";
import { Icon } from "../icons";
import { KINDS } from "../kinds";
import { Law as LawEq, Rich, Used } from "../lab/Eq";
import { openMicro } from "../micro/store";
import { Panel } from "../Panel";
import { useUi } from "../uiState";
import { ValueSelect } from "../ValueSelect";
import { Choose, Form } from "./Form";
import { closeDesign } from "./open";
import { askedText, Drawing, goalText, Ltr, Result, Track, useW, verdict } from "./Sheet";
import { checkBench, exchange, openSheet, place, recheck, sixBuilds, stop, useDesign } from "./store";

function Busy({ text }: { text: string }) {
  const { w } = useW();
  const runs = useDesign((s) => s.runs);
  return (
    <div role="status" data-busy className="rounded-xl bg-[var(--color-wash)] px-3 py-3 text-[.84375rem]">
      <p>{text}</p>
      <span aria-hidden className="my-2.5 block h-1 overflow-hidden rounded-full bg-[var(--wash2)]">
        <span className="loadbar block h-full w-1/3 rounded-full bg-[var(--color-accent)]" />
      </span>
      <div className="flex items-center justify-between gap-2">
        <span aria-live="off" className="text-[.75rem] text-[var(--color-mute)]">
          {w("solved", { n: runs })}
        </span>
        <button className="btn" onClick={stop}>
          {w("cancel")}
        </button>
      </div>
    </div>
  );
}
/** what happened, in a sentence, read out when it changes */
function Verdict({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <p role="status" data-verdict={ok ? "pass" : "fail"} className={`rounded-xl px-3 py-2 text-[.84375rem] leading-relaxed ${ok ? "bg-[var(--color-ok)]/10 text-ok-ink" : "bg-[var(--color-wash)] text-bad-ink"}`}>
      {children}
    </p>
  );
}
const List = ({ xs }: { xs: L10n[] }) => {
  const { l } = useW();
  return (
    <ul className="list-disc space-y-1.5 ps-5 text-[.8125rem] leading-relaxed">
      {xs.map((x, i) => (
        <li key={i}>
          <Rich s={l(x)} />
        </li>
      ))}
    </ul>
  );
};
const Fold = ({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) => (
  <details className="fold mt-2 rounded-xl bg-[var(--color-wash)] px-3" open={open}>
    <summary className="text-[.84375rem]">{title}</summary>
    <div className="pb-3">{children}</div>
  </details>
);
/** what was asked, in a line: the reader need not go back to the form */
function Wishes({ spec }: { spec: Spec }) {
  const { l } = useW();
  return (
    <p className="mt-1 text-[.78125rem] leading-relaxed text-[var(--color-mute)]" data-wishes>
      {fieldsOf(spec.kind)
        .filter((f) => spec.given.includes(f.id))
        .map((f) => `${l(f.name)}: ${l(fieldText(f, spec.v[f.id]))}`)
        .join(" · ")}
    </p>
  );
}

function Review() {
  const { w, l } = useW();
  const { out, busy, was, builds } = useDesign();
  const toForm = () => (stop(), useDesign.setState({ page: "form", sent: false }));
  if (!out)
    return (
      <>
        {busy ? <Busy text={w("working")} /> : null}
        <button className="btn mt-3 min-h-11" onClick={toForm}>
          {w("backForm")}
        </button>
      </>
    );
  if (!out.ok)
    return (
      <div data-refused role="alert">
        <p className="text-[.9375rem] font-bold">{w("refused")}</p>
        <h3 className="sec">{w("because")}</h3>
        <List xs={out.why} />
        <h3 className="sec">{w("ways")}</h3>
        <List xs={out.fix} />
        <button className="btn btn-primary mt-4 min-h-12 w-full justify-center" onClick={toForm}>
          {w("backForm")}
        </button>
      </div>
    );
  const { spec, plan, snap, report } = out;
  const fresh = report.version === circuitVersion(snap);
  const assumed = assumedFields(spec);
  return (
    <div data-review data-fresh={fresh} data-ok={report.ok}>
      <Wishes spec={spec} />
      <Track sim={!fresh ? "open" : report.ok ? "yes" : "no"} real={false} />
      {busy === "check" ? (
        <Busy text={w("checking")} />
      ) : fresh ? (
        <Verdict ok={report.ok}>{w(verdict(report))}</Verdict>
      ) : (
        <div role="status" className="rounded-xl bg-inv px-3 py-2.5 text-[.8125rem] text-on-inv">
          <p>{w("changed")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn btn-primary min-h-11" data-recheck onClick={recheck}>
              {w("recheck")}
            </button>
          </div>
        </div>
      )}
      <Result r={report} old={!fresh} />

      <h3 className="sec">{w("circuit")}</h3>
      <Drawing snap={snap} plan={plan} supply={"ac" in spec.v ? `${spec.v.ac} V~` : `${spec.v.vs} V`} />

      <h3 className="sec">
        {w("parts")} <span className="font-normal text-[var(--color-mute)]">· {w("nParts", { n: snap.customParts.length })}</span>
      </h3>
      <ul className="rounded-xl bg-card px-3">
        {plan.roles.map((r) => {
          const ps = roleParts(snap.customParts, r.id);
          return (
            <li key={r.id} data-role={r.id} className="border-b border-[var(--color-edge)] py-2 last:border-0">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="text-[.8125rem]">
                  <Ltr className="font-mono font-semibold">{r.id}</Ltr> {l(r.name)}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  {ps.map((p) => (
                    <ValueSelect key={p.id} p={p} put={exchange} className="min-h-11 min-w-[6rem]" />
                  ))}
                  {!ps.some((p) => p.kind !== "LED" || p.model) && <Ltr className="font-mono text-[.8125rem]">{r.got}</Ltr>}
                </span>
              </div>
              <p className="mt-1 text-[.75rem] leading-relaxed text-[var(--color-mute)]">
                {r.want && <span className="font-medium text-[var(--color-ink)]">{w("want", { v: `\u2066${r.want}\u2069` })} · </span>}
                <Rich s={l(r.why)} />
              </p>
              {ps
                .filter((p) => was[p.id])
                .map((p) => (
                  <p key={p.id} className="mt-1 text-[.75rem] font-medium text-warn-ink">
                    {w("was", { v: `\u2066${ps.length > 1 ? `${p.id} = ` : ""}${was[p.id]}\u2069` })}
                  </p>
                ))}
            </li>
          );
        })}
      </ul>

      <Fold title={w("why")} open>
        <List xs={plan.why} />
        {out.again > 0 && <p className="mt-2 text-[.78125rem] text-[var(--color-mute)]">{w("close", { n: out.again })}</p>}
      </Fold>
      <Fold title={w("calc")}>
        <dl className="space-y-3">
          {plan.laws.map((x) => (
            <div key={x.id}>
              <dt className="text-[.78125rem] font-medium">{l(x.name)}</dt>
              <dd className="mt-0.5 overflow-x-auto text-[.875rem]">
                <LawEq s={x.eq} />
              </dd>
              <dd className="overflow-x-auto text-[.8125rem] text-[var(--color-mute)]" dir="ltr">
                <Used s={x.used} className="font-mono" /> → <Ltr className="whitespace-nowrap font-mono font-semibold text-[var(--color-ink)]">{x.gives}</Ltr>
              </dd>
            </div>
          ))}
        </dl>
      </Fold>
      <Fold title={w("assume")}>
        {assumed.length > 0 && <p className="mb-2 text-[.8125rem] leading-relaxed">{assumed.map((f) => `${l(f.name)}: ${l(fieldText(f, spec.v[f.id]))}`).join(" · ")}</p>}
        <List xs={plan.assume} />
      </Fold>
      <Fold title={w("runs")}>
        <List xs={report.runs} />
      </Fold>
      <Fold title={w("unsure")}>
        <List xs={plan.unsure} />
        <p className="mt-2 text-[.8125rem]">{w("onlySim")}</p>
      </Fold>
      <Fold title={w("better")}>
        <List xs={plan.better} />
      </Fold>

      <h3 className="sec">{w("builds")}</h3>
      <p className="mb-2 text-[.78125rem] leading-relaxed text-[var(--color-mute)]">{w("buildsNote")}</p>
      {busy === "builds" ? (
        <Busy text={w("checking")} />
      ) : builds === "none" ? (
        <p role="status" className="text-[.8125rem] text-bad-ink">
          {w("buildsNo")}
        </p>
      ) : builds ? (
        <div role="status" data-builds={builds.met} className="rounded-xl bg-card px-3 py-2 text-[.8125rem]">
          {w("buildsGot", { m: builds.met, n: builds.n })} {l(builds.goal.name)} <Ltr className="font-mono font-semibold">{`${goalText(builds.goal, builds.goal.got![0])} … ${goalText(builds.goal, builds.goal.got![1])}`}</Ltr>
          <span className="block text-[.75rem] text-[var(--color-mute)]">
            {w("askedFor")}: {askedText(builds.goal, w)}
          </span>
        </div>
      ) : (
        <button className="btn min-h-11" data-six disabled={!fresh || busy !== null || !report.goals[0]?.got} onClick={sixBuilds}>
          {w("buildsGo")}
        </button>
      )}

      <p className="mt-4 text-[.75rem] leading-relaxed text-[var(--color-mute)]">{w("placeNote")}</p>
      <div className="sticky -bottom-3 -mx-4 -mb-3 mt-3 rounded-b-[1.2rem] border-t border-[var(--color-edge)] bg-[var(--color-panel)] px-4 pb-3 pt-2.5">
        <div className="flex gap-2">
          <button className="btn min-h-12 justify-center" onClick={toForm}>
            {w("backForm")}
          </button>
          <button className={`btn min-h-12 flex-1 justify-center !text-[.875rem] ${fresh && report.ok ? "btn-primary" : "border border-[var(--color-edge)]"}`} data-place disabled={busy === "check"} onClick={place}>
            {w(fresh && report.ok ? "place" : "placeAnyway")}
          </button>
        </div>
      </div>
    </div>
  );
}

const unitOf = (g: Goal): [string, number] => {
  const x = Math.abs(g.want ?? g.max ?? g.min ?? 1);
  if (g.unit === "A") return x < 1e-3 * 0.9995 ? ["µA", 1e-6] : x < 1 ? ["mA", 1e-3] : ["A", 1];
  if (g.unit === "V") return x < 0.1 ? ["mV", 1e-3] : ["V", 1];
  if (g.unit === "Hz") return x < 1000 ? ["Hz", 1] : ["kHz", 1e3];
  return [g.unit, 1];
};
/** only a person can say that the circuit works in practice: who, when, and what the instruments showed */
function BuiltForm({ goals }: { goals: Goal[] }) {
  const { w, l } = useW();
  const [by, setBy] = useState(""),
    [on, setOn] = useState(""),
    [note, setNote] = useState(""),
    [sure, setSure] = useState(false),
    [sent, setSent] = useState(false),
    [got, setGot] = useState<Record<string, string>>({});
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const fault = (g: Goal, first: boolean): string | null => {
    const s = got[g.id]?.trim() ?? "";
    if (!s) return first ? w("needGot") : null;
    const x = parseNum(s);
    if (x === null) return w("number");
    const v = x * unitOf(g)[1];
    return (g.min !== undefined && v < g.min) || (g.max !== undefined && v > g.max) ? w("outside", { r: askedText(g, w) }) : null;
  };
  const wrong = { by: !by.trim() && w("needBy"), on: (!/^\d{4}-\d\d-\d\d$/.test(on) || on > today) && w("needOn"), sure: !sure && w("needSure") };
  const Say = ({ x }: { x: string | null | false }) => (sent && x ? <span className="mt-1 block text-[.78125rem] font-medium text-bad-ink">{x}</span> : null);
  const field = "mt-1 min-h-11 w-full";
  return (
    <form
      noValidate
      data-built-form
      className="space-y-3 text-[.8125rem]"
      onSubmit={(e) => {
        e.preventDefault();
        setSent(true);
        if (wrong.by || wrong.on || wrong.sure || goals.some((g, i) => fault(g, !i))) return;
        const st = useBench.getState();
        const values = Object.fromEntries(goals.filter((g) => got[g.id]?.trim()).map((g) => [g.id, `${got[g.id].trim()} ${unitOf(g)[0]}`]));
        st.setDesign((d) => ({ ...d, built: { by: by.trim(), on, note: note.trim(), got: values, version: designVersion(st) } }));
      }}
    >
      <label className="block">
        {w("by")}
        <input type="text" maxLength={80} autoComplete="off" className={field} aria-invalid={sent && !!wrong.by} value={by} onChange={(e) => setBy(e.target.value)} />
        <Say x={wrong.by} />
      </label>
      <label className="block">
        {w("on")}
        <input type="date" max={today} className={`${field} rounded-[0.55rem] border border-[var(--color-edge)] bg-[var(--color-wash)] px-2`} aria-invalid={sent && !!wrong.on} value={on} onChange={(e) => setOn(e.target.value)} />
        <Say x={wrong.on} />
      </label>
      <fieldset>
        <legend className="font-semibold">{w("measured")}</legend>
        {goals.map((g, i) => (
          <label key={g.id} className="mt-2 block">
            {l(g.name)} {i > 0 && <span className="text-[.75rem] text-[var(--color-mute)]">({w("optional")})</span>}
            <span className="flex items-center gap-2">
              <input type="text" inputMode="decimal" dir="ltr" autoComplete="off" data-got={g.id} className={`${field} font-mono`} aria-invalid={sent && !!fault(g, !i)} value={got[g.id] ?? ""} onChange={(e) => setGot({ ...got, [g.id]: e.target.value })} />
              <span className="min-w-9 font-mono" dir="ltr">
                {unitOf(g)[0]}
              </span>
            </span>
            <Say x={fault(g, !i)} />
          </label>
        ))}
      </fieldset>
      <label className="block">
        {w("note")} <span className="text-[.75rem] text-[var(--color-mute)]">({w("optional")})</span>
        <input type="text" maxLength={300} className={field} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <label className="flex min-h-11 cursor-pointer items-start gap-2 pt-1">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        <span>
          {w("sure")}
          <Say x={wrong.sure} />
        </span>
      </label>
      <button className="btn btn-primary min-h-11 w-full justify-center" data-sign>
        {w("sign")}
      </button>
    </form>
  );
}

const versionNow = () => circuitVersion(useBench.getState());
function OnBench() {
  const { lang, w, l } = useW();
  const d = useBench((s) => s.design)!;
  const parts = useBench((s) => s.customParts);
  const real = useBench((s) => s.labMode === "real");
  const by = useBench((s) => s.stash?.by);
  const live = useDesign((s) => s.live),
    busy = useDesign((s) => s.busy);
  const version = useAfterPaint(versionNow);
  const spec = useMemo(() => specOf(d), [d]);
  // in the same picture as the change itself: the old verdict never stands beside a new value
  const same = useBench((s) => live?.version === circuitVersion(s));
  const fresh = !!live && same;
  // simulated again when the bench has been left alone for a moment, and only while this page is open
  useEffect(() => {
    if (fresh) return;
    const h = setTimeout(checkBench, 400);
    return () => clearTimeout(h);
  }, [version, fresh, spec]);
  // leaving the page ends its own check, not the work of the page that follows
  useEffect(() => () => void (useDesign.getState().busy === "bench" && stop()), []);
  if (!spec) return <p className="text-[.84375rem] leading-relaxed">{w("gone")}</p>;
  const mine = d.built && d.built.version === designVersion(useBench.getState());
  const passed = fresh && live.ok;
  const day = d.built && `\u2066${d.built.on}\u2069`;
  return (
    <div data-on-bench data-fresh={fresh} data-ok={live?.ok}>
      <Wishes spec={spec} />
      <Track sim={!fresh ? "open" : live.ok ? "yes" : "no"} real={!!mine && passed} />
      {fresh ? (
        <Verdict ok={live.ok}>{w(verdict(live))}</Verdict>
      ) : (
        <p role="status" className="rounded-xl bg-inv px-3 py-2 text-[.8125rem] text-on-inv">
          {live ? w("changed") : ""} {busy === "bench" || !live ? w("checking") : ""}
        </p>
      )}
      <p className="mt-1.5 text-[.75rem] text-[var(--color-mute)]">{w(real ? "realMode" : "benchNote")}</p>
      {live && <Result r={live} old={!fresh} />}

      <h3 className="sec">{w("parts")}</h3>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,12.5rem),1fr))] gap-x-4 rounded-xl bg-card px-3 py-1">
        {parts.map((p) => (
          <li key={p.id} data-bench-part={p.id} className="flex min-h-12 items-center justify-between gap-2 text-[.8125rem]">
            <span className="min-w-0 truncate">
              <Ltr className="font-mono font-semibold">{p.label ?? p.id}</Ltr> <span className="text-[.75rem] text-[var(--color-mute)]">{KINDS[p.kind]?.[lang]}</span>
            </span>
            <ValueSelect p={p} className="min-h-11 min-w-[6rem]" />
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn min-h-11" onClick={() => useUi.getState().setInside(true)}>
          <Icon name="schematic" size={17} /> {w("schematic")}
        </button>
        <button className="btn min-h-11" onClick={() => openMicro(parts.some((p) => p.id === "Q1") ? "u.Q1" : `u.${parts[0]?.id}`)} disabled={!parts.length}>
          <Icon name="micro" size={17} /> {w("micro")}
        </button>
        {!by && (
          <button className="btn min-h-11" data-sheet onClick={openSheet} title={w("sheetNote")}>
            <Icon name="help" size={17} /> {w("sheet")}
          </button>
        )}
        {CLOUD && !by && (
          <button className="btn min-h-11" data-together onClick={() => useBench.setState({ panel: "share" })} title={w("togetherNote")}>
            <Icon name="share" size={17} /> {w("together")}
          </button>
        )}
      </div>

      {/* what somebody built with their hands belongs to their own bench */}
      {!by && <h3 className="sec">{w("real")}</h3>}
      <div hidden={!!by} className={`rounded-xl border-2 p-3 ${mine ? "border-[var(--ok-ink)]" : "border-dashed border-[var(--color-edge)]"}`} data-built={mine ? "yes" : d.built ? "old" : "no"}>
        {d.built ? (
          <>
            <p className={`text-[.84375rem] ${mine ? "font-semibold" : "text-warn-ink"}`}>{w(mine ? "builtBy" : "builtOld", { who: d.built.by, day: day! })}</p>
            <ul className="mt-1 text-[.8125rem]">
              {Object.entries(d.built.got).map(([id, v]) => {
                const g = live?.goals.find((x) => x.id === id);
                return (
                  <li key={id}>
                    {g ? l(g.name) : id}: <Ltr className="font-mono">{v}</Ltr>
                  </li>
                );
              })}
            </ul>
            {d.built.note && <p className="mt-1 text-[.8125rem]">{d.built.note}</p>}
            <p className="mt-1 text-[.75rem] text-[var(--color-mute)]">{w("self")}</p>
            <button className="btn mt-2 min-h-11" onClick={() => useBench.getState().setDesign(({ built: _, ...q }) => q)}>
              {w("unsign")}
            </button>
          </>
        ) : (
          <>
            <p className="text-[.78125rem] leading-relaxed text-[var(--color-mute)]">{w("builtNote")}</p>
            {passed ? (
              <details className="fold mt-1">
                <summary className="text-[.84375rem]" data-built-open>
                  {w("builtTitle")}
                </summary>
                <BuiltForm goals={live.goals} />
              </details>
            ) : (
              <p className="mt-2 text-[.8125rem]">{w("builtSim")}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function DesignPanel() {
  const { t, w, l } = useW();
  const page = useDesign((s) => s.page),
    kind = useDesign((s) => s.kind);
  const own = useBench((s) => s.design?.kind);
  const by = useBench((s) => s.stash?.by);
  const narrow = useNarrow();
  // a bench that is not one's own shows the design that stands on it, nothing else
  const at = by && own ? "bench" : page === "bench" && !own ? "choose" : page;
  // work that nobody waits for stops with the panel
  useEffect(() => stop, []);
  // a new page starts at its title, for the screen reader and the keyboard too
  const head = useRef<HTMLButtonElement>(null);
  const before = useRef(at);
  useEffect(() => {
    if (before.current !== at) head.current?.focus();
    before.current = at;
  }, [at]);
  if (by === "hunt") return <HuntBusy title={w("title")} />;
  if (by && !own)
    return (
      <Panel title={w("title")} onClose={closeDesign}>
        <p className="text-[.84375rem] leading-relaxed">{t("tourSaves")}</p>
      </Panel>
    );
  if (at === "choose")
    return (
      <div data-design-page="choose" className="contents">
        <Choose />
      </div>
    );
  const about = at === "bench" ? own! : kind;
  return (
    <Panel
      title={l(ABOUT[about].name)}
      onClose={closeDesign}
      scrollKey={`${at}|${about}`}
      low={at === "bench" && narrow}
      actions={
        !by && (
          <button ref={head} className="btn slim shrink-0" data-other onClick={() => (stop(), useDesign.setState({ page: "choose", reading: null }))}>
            {w(at === "bench" ? "newOne" : "other")}
          </button>
        )
      }
    >
      <div data-design-page={at}>{at === "form" ? <Form /> : at === "review" ? <Review /> : <OnBench />}</div>
    </Panel>
  );
}
/** an upright phone: the panel of the bench page leaves the board above it in view */
function useNarrow() {
  const [n, set] = useState(false);
  useEffect(() => {
    const q = matchMedia("(max-width: 519px) and (min-height: 520px)");
    const f = () => set(q.matches);
    f();
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  return n;
}
