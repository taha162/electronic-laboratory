"use client";
/** The first two pages: which circuit, and what is wanted of it. */
import { useId } from "react";
import { ABOUT, bestUnit, DESIGNS, fieldsOf, fieldText, type Fault, type Field } from "@/design/spec";
import { useBench } from "@/store/bench";
import { Icon } from "../icons";
import { Schematic } from "../Schematic";
import { FIGURES } from "./figures";
import { choose, formFaults, readSentence, send, typed, useDesign } from "./store";
import { useW } from "./Sheet";

function Sentence() {
  const { w } = useW();
  const text = useDesign((s) => s.text),
    reading = useDesign((s) => s.reading);
  const id = useId();
  return (
    <form
      className="mt-4 rounded-xl bg-[var(--color-wash)] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        readSentence();
      }}
    >
      <label htmlFor={id} className="text-[.8125rem] font-semibold">
        {w("say")}
      </label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <input id={id} type="text" maxLength={300} className="min-w-0 flex-[1_1_14rem] !bg-card" placeholder={w("sayEx")} value={text} onChange={(e) => useDesign.setState({ text: e.target.value, reading: null })} />
        <button className="btn min-h-11 border border-[var(--color-edge)] !bg-card" disabled={!text.trim()}>
          {w("fill")}
        </button>
      </div>
      <p className="mt-1.5 text-[.75rem] leading-relaxed text-[var(--color-mute)]">{w("sayNote")}</p>
      {reading && !reading.kind && (
        <p role="alert" className="mt-1.5 text-[.8125rem] text-bad-ink">
          {w("sayNone")}
        </p>
      )}
    </form>
  );
}

export function Choose() {
  const { w, l } = useW();
  const own = useBench((s) => s.design);
  return (
    <>
      <p className="text-[.84375rem] leading-relaxed">{w("intro")}</p>
      {own && (
        <button className="btn mt-3 min-h-12 w-full justify-between" data-open-own onClick={() => useDesign.setState({ page: "bench" })}>
          <span className="truncate">
            {w("onBench")}: <b>{l(ABOUT[own.kind].name)}</b>
          </span>
          <span className="flex items-center gap-1 text-[var(--accent-ink)]">
            {w("open")} <Icon name="next" size={16} className="rtl:-scale-x-100" />
          </span>
        </button>
      )}
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {DESIGNS.map((d) => (
          <li key={d.kind} className="min-w-0 last:col-span-2">
            <button data-choose={d.kind} className="group flex h-full w-full flex-col rounded-xl border border-[var(--color-edge)] bg-card text-start hover:border-[var(--color-accent)]" onClick={() => choose(d.kind)}>
              <span aria-hidden className="grid h-20 w-full place-items-center rounded-t-xl bg-[var(--paper)] text-[var(--draw)]">
                <Schematic fig={FIGURES[d.kind]} className="h-[4.4rem] max-w-[90%]" />
              </span>
              <span className="block border-t border-[var(--color-edge)] px-2.5 py-2">
                <span className="block text-[.8125rem] font-semibold leading-snug">{l(d.name)}</span>
                <span className="mt-0.5 block text-[.75rem] leading-snug text-[var(--color-mute)]">{l(d.does)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[.75rem] text-[var(--color-mute)]">{w("scope")}</p>
      <Sentence />
    </>
  );
}

function Entry({ f, fault }: { f: Field; fault?: Fault }) {
  const { w, l } = useW();
  const id = useId();
  const own = useDesign((s) => s.raw[f.id]);
  const has = f.def !== undefined;
  const r = own ?? (has ? typed(f, f.def!) : { t: "", k: f.units ? bestUnit(f, f.min!)[1] : 1 });
  const put = (x: Partial<typeof r> | null) =>
    useDesign.setState((s) => {
      const { [f.id]: _, ...rest } = s.raw;
      return { raw: x ? { ...rest, [f.id]: { ...r, ...x } } : rest };
    });
  const none = r.t === "none";
  const said = fault && (fault.why === "missing" ? w("missing") : fault.why === "low" || fault.why === "high" ? w("range", { a: l(fieldText(f, f.min!)), b: l(fieldText(f, f.max!)) }) : w("number"));
  return (
    <div data-field={f.id} className="py-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[.8125rem] font-medium leading-snug">
          {l(f.name)}
        </label>
        {has &&
          (own ? (
            <button type="button" className="tap shrink-0 text-[.75rem] text-[var(--accent-ink)] underline" onClick={() => put(null)}>
              {w("again")}
            </button>
          ) : (
            <span className="shrink-0 rounded border border-dashed border-[var(--color-mute)] px-1.5 text-[.6875rem] text-[var(--color-mute)]">{w("assumedTag")}</span>
          ))}
      </div>
      {f.type === "choice" ? (
        <select id={id} className="min-h-11 w-full" value={r.t} onChange={(e) => put({ t: e.target.value })}>
          {f.choices!.map(([k, n]) => (
            <option key={k} value={k}>
              {l(n)}
            </option>
          ))}
        </select>
      ) : (
        <div className="flex items-stretch gap-2">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            dir="ltr"
            autoComplete="off"
            className="min-h-11 min-w-0 flex-1 font-mono !text-[.9375rem] disabled:opacity-50"
            disabled={none}
            aria-invalid={!!fault}
            aria-describedby={said ? `${id}-f` : f.hint ? `${id}-h` : undefined}
            value={none ? "" : r.t}
            onChange={(e) => put({ t: e.target.value })}
            onBlur={() => own && !own.t.trim() && put(null)}
          />
          {f.units!.length > 1 ? (
            <select className="min-h-11 shrink-0 font-mono" dir="ltr" aria-label={`${l(f.name)}: ${w("unit")}`} disabled={none} value={r.k} onChange={(e) => put({ k: +e.target.value })}>
              {f.units!.map(([u, k]) => (
                <option key={u} value={k}>
                  {u}
                </option>
              ))}
            </select>
          ) : (
            <span dir="ltr" className="grid min-w-9 shrink-0 place-items-center font-mono text-[.8125rem] text-[var(--color-mute)]">
              {f.units![0][0]}
            </span>
          )}
          {f.none && (
            <label className="tap flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 text-[.8125rem]">
              <input type="checkbox" className="h-5 w-5" checked={none} onChange={(e) => put(e.target.checked ? { t: "none" } : { t: "", k: f.units![0][1] })} />
              {l(f.none)}
            </label>
          )}
        </div>
      )}
      {said && (
        <p id={`${id}-f`} className="mt-1 text-[.78125rem] font-medium text-bad-ink">
          {said}
        </p>
      )}
      {f.hint && (
        <p id={`${id}-h`} className="mt-1 text-[.75rem] leading-snug text-[var(--color-mute)]">
          {l(f.hint)}
        </p>
      )}
    </div>
  );
}

export function Form() {
  const { w, l } = useW();
  const kind = useDesign((s) => s.kind),
    raw = useDesign((s) => s.raw),
    sent = useDesign((s) => s.sent),
    reading = useDesign((s) => s.reading);
  const faults = sent ? formFaults({ kind, raw }) : [];
  const fields = fieldsOf(kind);
  const read = reading?.kind === kind ? fields.filter((f) => f.id in reading.form) : [];
  const list = (fs: Field[]) => fs.map((f) => <Entry key={`${kind}.${f.id}`} f={f} fault={faults.find((x) => x.field === f.id)} />);
  return (
    <form
      noValidate
      data-form={kind}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (!send()) requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      }}
    >
      <p className="text-[.8125rem] text-[var(--color-mute)]">{l(ABOUT[kind].does)}</p>
      {reading?.kind === kind && (
        <p role="status" data-read className="mt-2 rounded-lg bg-[var(--color-wash)] px-3 py-2 text-[.8125rem] leading-relaxed">
          <b>{w("sayRead")}: </b>
          {read.length ? read.map((f) => `${l(f.name)} ${l(fieldText(f, reading.form[f.id]))}`).join(" · ") : w("sayBare")}
          {reading.left.length > 0 && (
            <span className="block text-warn-ink">
              {w("sayLeft")}: <bdi>{reading.left.join(" · ")}</bdi>
            </span>
          )}
        </p>
      )}
      <h3 className="sec">{w("asked")}</h3>
      <div className="divide-y divide-[var(--color-edge)] rounded-xl bg-card px-3">{list(fields.filter((f) => f.def === undefined))}</div>
      <h3 className="sec">{w("assumed")}</h3>
      <p className="mb-1.5 text-[.75rem] text-[var(--color-mute)]">{w("assumedNote")}</p>
      <div className="divide-y divide-[var(--color-edge)] rounded-xl bg-card px-3">{list(fields.filter((f) => f.def !== undefined))}</div>
      {faults.length > 0 && (
        <p role="alert" className="mt-3 text-[.8125rem] font-medium text-bad-ink">
          {w("fix", { n: faults.length })}
        </p>
      )}
      <button className="btn btn-primary mt-3 min-h-12 w-full justify-center !text-[.875rem]" data-go>
        {w("go")}
      </button>
    </form>
  );
}
