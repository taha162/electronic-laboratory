"use client";
/** "What if": the present circuit solved again with other values, beside the bench and never on it. */
import { useEffect, useRef, useState } from "react";
import type { Analysis, PartInfo } from "@/lab/analysis";
import { inspectPart, show, type View } from "@/lab/microscope";
import { analyseWhatIf, dialsOf, liveChanges, nudge, type Changes, type Dial } from "@/lab/whatIf";
import { Eq } from "../lab/Eq";
import { Icon } from "../icons";
import { useT } from "../i18n";
import { useMicro } from "./store";
import { W } from "./words";

export interface Hypo {
  /** what it was calculated for: the solution of the bench and the changes */
  an: Analysis;
  key: string;
  view: View | null;
}
const keyOf = (c: Changes) => JSON.stringify(Object.entries(c).sort());

/** the hypothetical state of the part, solved a moment after the last change; null = none asked, or not there yet */
export function useHypo(an: Analysis | null, p: PartInfo | null, real: View | null, dials: Dial[]): { on: boolean; view: View | null; failed: boolean; changes: Changes } {
  const all = useMicro((s) => s.changes);
  const [got, setGot] = useState<Hypo | null>(null);
  const changes = liveChanges(dials, all);
  const key = `${p?.id}|${keyOf(changes)}|${real?.phase}`;
  const on = !!an && !!p && Object.keys(changes).length > 0;
  const last = useRef(changes);
  last.current = changes;
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const h = setTimeout(async () => {
      const c = last.current;
      const y = await analyseWhatIf(an.built.snap, c);
      if (alive) setGot({ an, key, view: y && inspectPart(y, p.id, { phase: real?.ac ? real.phase : null, temp: c.temp }) });
    }, 120);
    return () => {
      alive = false;
      clearTimeout(h);
    };
    // `key` stands for the part, the changes and the instant
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [an, key, on]);
  const mine = on && got && got.an === an && got.key === key ? got : null;
  return { on, view: mine?.view ?? null, failed: !!mine && !mine.view, changes };
}

const text = (d: Dial, v: number) => (d.unit === "%" ? `${Math.round(v * 100)} %` : show(v, d.unit));
/** slider position 0..1 <-> value */
const pos = (d: Dial, v: number) => (d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min));
const val = (d: Dial, x: number) => {
  // the bench's own value is always one of the stops, whatever the steps of the slider are
  if (Math.abs(x - pos(d, d.now)) < (d.log ? 0.0026 : (0.51 * d.step!) / (d.max - d.min))) return d.now;
  const v = d.log ? d.min * (d.max / d.min) ** x : d.min + x * (d.max - d.min);
  return d.log ? +v.toPrecision(3) : +(Math.round(v / d.step!) * d.step!).toPrecision(6);
};

function Slider({ d, value }: { d: Dial; value: number }) {
  const { lang } = useT();
  const changed = value !== d.now;
  const set = (v: number) =>
    useMicro.setState((s) => {
      const { [d.key]: _old, ...rest } = s.changes;
      return { changes: v === d.now ? rest : { ...rest, [d.key]: v } };
    });
  const name = `${d.name.replace(/[_{}]/g, "")}${d.what ? ` (${d.what[lang]})` : ""}`;
  return (
    <div className="py-0.5" data-vary={d.key}>
      <div className="flex items-baseline justify-between gap-2 text-[.78125rem]">
        <span>
          <Eq s={d.name} className="font-semibold" /> {d.what && <span className="text-[.71875rem] text-[var(--color-mute)]">{d.what[lang]}</span>}
        </span>
        <span className="flex items-baseline gap-2">
          {changed && (
            <s className="text-[.71875rem] text-[var(--color-mute)]">
              <Eq s={text(d, d.now)} />
            </s>
          )}
          <b className={changed ? "text-[var(--accent-ink)]" : ""}>
            <Eq s={text(d, value)} />
          </b>
        </span>
      </div>
      <div dir="ltr" className="flex items-center">
        <input type="range" min={0} max={1} step={d.log ? 0.005 : d.step! / (d.max - d.min)} value={pos(d, value)} aria-label={name} aria-valuetext={text(d, value).replace(/[\^{}]/g, "")} className="w-full accent-[var(--color-accent)]" onChange={(e) => set(val(d, +e.target.value))} />
      </div>
    </div>
  );
}

const percent = (a: number, b: number) => {
  const d = b - a;
  if (Math.abs(d) <= Math.max(Math.abs(a), Math.abs(b)) * 1e-3 || (Math.abs(a) < 1e-9 && Math.abs(b) < 1e-9)) return "=";
  if (Math.abs(a) < 1e-9) return "";
  const p = (d / Math.abs(a)) * 100;
  return Math.abs(p) > 999 ? (p > 0 ? "≫" : "≪") : `${p > 0 ? "+" : "−"}${Math.abs(p) < 9.95 ? Math.abs(p).toFixed(1) : Math.round(Math.abs(p))} %`;
};

function Compare({ real, hypo }: { real: View; hypo: View }) {
  const { lang } = useT();
  const cell = "border-t border-[var(--color-edge)] py-1 text-end";
  const rows = real.rows.filter((r) => r.id !== "T");
  for (const r of hypo.rows) if (r.id !== "T" && !rows.some((q) => q.id === r.id)) rows.push({ ...r, value: null });
  return (
    <table className="w-full text-[.78125rem]" data-compare>
      <thead className="text-[.71875rem] text-[var(--color-mute)]">
        <tr>
          <th className="text-start font-medium">{W.quantity[lang]}</th>
          <th className="text-end font-medium">{W.real2[lang]}</th>
          <th className="text-end font-medium">◇ {W.if[lang]}</th>
          <th className="text-end font-medium">{W.diff[lang]}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row" className="border-t border-[var(--color-edge)] py-1 text-start font-medium">{W.state[lang]}</th>
          <td className={cell}>{real.region?.name[lang] ?? "—"}</td>
          <td className={`${cell} font-semibold`} data-hypo-region={hypo.region?.id}>{hypo.region?.name[lang] ?? "—"}</td>
          <td className={cell}>{real.region && real.region.id === hypo.region?.id ? "=" : "≠"}</td>
        </tr>
        {rows.map((r) => {
          const h = hypo.rows.find((q) => q.id === r.id)?.value ?? null;
          return (
            <tr key={r.id} data-row={r.id}>
              <th scope="row" className="border-t border-[var(--color-edge)] py-1 text-start font-medium" title={r.name[lang]}>
                <Eq s={r.sym} />
              </th>
              <td className={cell}>
                <Eq s={show(r.value, r.unit)} />
              </td>
              <td className={`${cell} font-semibold`}>
                <Eq s={show(h, r.unit)} />
              </td>
              <td className={cell}>
                <bdi dir="ltr" className="font-mono text-[.71875rem]">
                  {r.value !== null && h !== null ? percent(r.value, h) : ""}
                </bdi>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** the circuit solved once for every value, each raised a little: what the part answers to most */
function Sensitivity({ an, p, real, dials }: { an: Analysis; p: PartInfo; real: View; dials: Dial[] }) {
  const { lang } = useT();
  const [rows, setRows] = useState<{ d: Dial; by: [string, string][] }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  useEffect(() => {
    run.current++;
    setRows(null);
    setBusy(false);
  }, [an, p.id]);
  useEffect(() => () => void run.current++, []);
  // the part's main voltage and current
  const syms = real.rows.filter((r) => r.basis === "calc" && ["V_{AK}", "V_{CE}", "V_{DS}", "V", "V_{BC}", "I", "I_C", "I_D"].includes(r.sym)).filter((r) => r.sym !== "V_{BC}" || p.pins.length === 3 && !["NPN", "PNP"].includes(p.kind));
  const go = async () => {
    const mine = ++run.current;
    setBusy(true);
    const out: { d: Dial; by: [string, string][]; size: number }[] = [];
    for (const d of dials) {
      const v = nudge(d);
      const y = await analyseWhatIf(an.built.snap, { [d.key]: v });
      if (run.current !== mine) return;
      const h = y && inspectPart(y, p.id, { phase: real.ac ? real.phase : null });
      const val = (id: string) => h?.rows.find((q) => q.id === id)?.value;
      const by = syms.map((r): [string, string] => [r.sym, r.value !== null && val(r.id) != null ? percent(r.value, val(r.id)!) : "—"]);
      const size = Math.max(...syms.map((r) => (r.value && val(r.id) != null ? Math.abs((val(r.id)! - r.value) / r.value) : 0)));
      out.push({ d, by, size });
    }
    setRows(out.sort((a, b) => b.size - a.size));
    setBusy(false);
  };
  return (
    <details className="fold mt-2 border-t border-[var(--color-edge)]" data-sens>
      <summary className="text-[.78125rem]">{W.sens[lang]}</summary>
      <p className="mb-2 text-[.75rem] text-[var(--color-mute)]">{W.sensNote[lang]}</p>
      {rows ? (
        <table className="w-full text-[.78125rem]">
          <thead className="text-[.71875rem] text-[var(--color-mute)]">
            <tr>
              <th className="text-start font-medium">+10 %</th>
              {syms.map((r) => (
                <th key={r.sym} className="text-end font-medium">
                  <Eq s={r.sym} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ d, by }) => (
              <tr key={d.key}>
                <th scope="row" className="border-t border-[var(--color-edge)] py-1 text-start font-medium">
                  <Eq s={d.name} /> {d.key === "temp" && <bdi className="text-[.71875rem]">(+10 °C)</bdi>}
                </th>
                {by.map(([s, x]) => (
                  <td key={s} className="border-t border-[var(--color-edge)] py-1 text-end">
                    <bdi dir="ltr" className="font-mono">{x}</bdi>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <button className="btn" disabled={busy} onClick={() => void go()}>
          {busy ? W.busy[lang] : W.sensRun[lang]}
        </button>
      )}
    </details>
  );
}

export function Explore({ an, p, real, hypo, dials }: { an: Analysis; p: PartInfo; real: View; hypo: ReturnType<typeof useHypo>; dials: Dial[] }) {
  const { lang } = useT();
  if (!dials.length) return null;
  const at = (d: Dial) => hypo.changes[d.key] ?? d.now;
  const list = (g: Dial["group"][]) => dials.filter((d) => g.includes(d.group)).map((d) => <Slider key={d.key} d={d} value={at(d)} />);
  const others = dials.filter((d) => d.group === "other");
  const full = real.level === "full";
  const temp = dials.some((d) => d.key === "temp");
  return (
    <section className="mt-4 rounded-xl border-2 border-dashed border-[var(--s2)] px-3 pb-2" data-explore data-hypo={hypo.on || undefined}>
      <h4 className="mt-2 text-[.875rem] font-bold">{W.whatIf[lang]}</h4>
      <p className="mb-1.5 text-[.75rem] text-[var(--color-mute)]">{W.whatIfNote[lang]}</p>
      {list(["own", "temp"])}
      {temp && <p className="mb-1 text-[.71875rem] text-[var(--color-mute)]">{W.tempWhat[lang]}</p>}
      {full && !temp && <p className="mb-1 text-[.71875rem] text-[var(--color-mute)]">{W.noTemp[lang]}</p>}
      {list(["source"])}
      {others.length > 0 && others.length <= 2 && list(["other"])}
      {others.length > 2 && (
        <details className="fold" open={others.some((d) => d.key in hypo.changes) || undefined}>
          <summary className="text-[.78125rem]">{W.around[lang]}</summary>
          {list(["other"])}
        </details>
      )}
      {hypo.on && (
        <div className="mt-2" aria-live="polite">
          {hypo.failed ? <p className="rounded-lg bg-[var(--warn-wash)] px-2.5 py-2 text-[.78125rem] text-warn-ink">{W.failed[lang]}</p> : hypo.view ? <Compare real={real} hypo={hypo.view} /> : <p className="text-[.78125rem] text-[var(--color-mute)]">{W.busy[lang]}</p>}
        </div>
      )}
      <Sensitivity an={an} p={p} real={real} dials={dials} />
    </section>
  );
}

/** always on screen while a hypothesis is open */
export function HypoBar() {
  const { lang } = useT();
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-dashed border-[var(--s2)] bg-[var(--warn-wash)] px-4 py-1.5 text-[.78125rem] text-warn-ink" data-hypo-bar>
      <b className="flex-1">◇ {W.hypo[lang]}</b>
      <button className="btn slim" data-hypo-reset onClick={() => useMicro.setState({ changes: {} })}>
        <Icon name="undo" size={15} /> {W.reset[lang]}
      </button>
    </div>
  );
}
