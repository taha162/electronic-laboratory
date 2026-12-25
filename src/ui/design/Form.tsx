"use client";
/** The first two pages: which circuit, and what is wanted of it. */
import { useEffect, useId, type CSSProperties } from "react";
import type { L10n } from "@/lab/experiments";
import type { DesignKind } from "@/design/record";
import { ABOUT, bestUnit, DESIGNS, fieldsOf, fieldText, type Fault, type Field } from "@/design/spec";
import { useBench } from "@/store/bench";
import { On } from "../kit";
import { Page } from "../Page";
import { useUi } from "../uiState";
import { Schematic } from "../Schematic";
import { FIGURES } from "./figures";
import { choose, formFaults, readSentence, send, typed, useDesign } from "./store";
import { useW } from "./Sheet";

/** sentences the reader understands, for a start */
const EXAMPLES: L10n[] = [
  { en: "red LED on 9 V at 15 mA", ar: "ليد أحمر من 9 فولت بتيار 15 ملي أمبير" },
  { en: "divider from 12 V to 5 V for a 10 kohm load", ar: "مقسم جهد من 12 إلى 5 فولت لحمل 10 كيلو أوم" },
  { en: "bridge rectifier 12 V at 5 mA", ar: "مقوم جسري 12 فولت بتيار 5 ملي أمبير" },
];
function Sentence() {
  const { w, l } = useW();
  const text = useDesign((s) => s.text),
    reading = useDesign((s) => s.reading);
  const id = useId();
  return (
    <form
      className="wish rise"
      style={{ "--i": 1 } as CSSProperties}
      onSubmit={(e) => {
        e.preventDefault();
        readSentence();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {w("say")}
      </label>
      <input id={id} type="text" maxLength={300} className="wish-line" placeholder={w("sayEx")} value={text} onChange={(e) => useDesign.setState({ text: e.target.value, reading: null })} />
      {reading && !reading.kind && (
        <p role="alert" className="text-[.875rem] font-medium text-bad-ink">
          {w("sayNone")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={w("try")} className="no-bar flex min-w-0 flex-[1_1_16rem] gap-2 overflow-x-auto">
          {EXAMPLES.map((x) => (
            <button key={x.en} type="button" className="wish-chip" data-example onClick={() => useDesign.setState({ text: l(x), reading: null })}>
              {l(x)}
            </button>
          ))}
        </div>
        <button className="cta wish-go" disabled={!text.trim()}>
          {w("fill")} <On />
        </button>
      </div>
      <p className="text-[.8125rem] leading-relaxed text-[var(--color-mute)]">{w("sayNote")}</p>
    </form>
  );
}

/** the part that stands for each circuit */
const PICTURE: Record<DesignKind, string> = { divider: "res", led: "led", lowpass: "film", highpass: "disc", zener: "zener", half: "ex1", bridge: "ex3", switch: "ex4", ce: "ex5" };
export function Choose() {
  const { w, l } = useW();
  const own = useBench((s) => s.design);
  useEffect(() => {
    useUi.setState({ sky: true });
    return () => useUi.setState({ sky: false });
  }, []);
  const [bold, thin] = w("head").split(/(?<=[،,]) /);
  return (
    <Page id="design" label={w("title")} className="sky-page">
      <h1 className="sky-head rise">
        <b>{bold}</b> <span>{thin}</span>
      </h1>
      <Sentence />
      <div className="sky-list">
        {own && (
          <button className="tile lit mb-5 flex min-h-14 w-full items-center justify-between gap-3 px-5 text-start" data-open-own onClick={() => useDesign.setState({ page: "bench" })}>
            <span className="truncate">
              {w("onBench")}: <b>{l(ABOUT[own.kind].name)}</b>
            </span>
            <span className="flex items-center gap-1 font-semibold text-[var(--accent-ink)]">
              {w("open")} <On size={16} />
            </span>
          </button>
        )}
        <h2 className="mb-3 text-[1.15rem]">{w("ready")}</h2>
        <ul className="ready">
          {DESIGNS.map((d, i) => (
            <li key={d.kind} className="rise" style={{ "--i": Math.min(i, 6) } as CSSProperties}>
              <button data-choose={d.kind} className="ready-card lit" onClick={() => choose(d.kind)}>
                <img aria-hidden src={`/art/part-${PICTURE[d.kind]}.webp`} alt="" draggable={false} loading="lazy" />
                <span className="ready-name">{l(d.name)}</span>
                <span className="text-[.8125rem] leading-snug text-[var(--color-mute)]">{l(d.does)}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-[62ch] text-[.875rem] leading-relaxed text-[var(--color-mute)]">
          {w("intro")} {w("scope")}
        </p>
      </div>
    </Page>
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
      <p className="text-[.875rem] text-[var(--color-mute)]">{l(ABOUT[kind].does)}</p>
      <div className="tile mt-3 grid place-items-center p-4 text-[var(--draw)]">
        <Schematic fig={FIGURES[kind]} className="h-28 max-w-full" />
      </div>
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
      <div className="divide-y divide-[var(--color-edge)] rounded-[1.5rem] bg-card px-4">{list(fields.filter((f) => f.def === undefined))}</div>
      <h3 className="sec">{w("assumed")}</h3>
      <p className="mb-1.5 text-[.75rem] text-[var(--color-mute)]">{w("assumedNote")}</p>
      <div className="divide-y divide-[var(--color-edge)] rounded-[1.5rem] bg-card px-4">{list(fields.filter((f) => f.def !== undefined))}</div>
      {faults.length > 0 && (
        <p role="alert" className="mt-3 text-[.8125rem] font-medium text-bad-ink">
          {w("fix", { n: faults.length })}
        </p>
      )}
      <button className="cta mt-4 w-full" data-go>
        {w("go")}
      </button>
    </form>
  );
}
