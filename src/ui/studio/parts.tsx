"use client";
/** What the instructor's pages are made of. */
import { useId, useState } from "react";
import { getModule } from "@/lab/modules";
import { parseNum } from "@/lab/results";
import type { Lang } from "@/store/bench";
import { useT } from "../i18n";
import { iso } from "../task/say";
import { S, type SWord } from "./words";

export const card = "rounded-xl border border-[var(--color-edge)] bg-card p-3";
export function useS() {
  const { lang } = useT();
  const s = (k: SWord, v: Record<string, string | number> = {}) => S[k][lang].replace(/\{(\w+)\}/g, (m, x) => (x in v ? iso(v[x]) : m));
  return { lang, s };
}
export const Tag = ({ tone, children }: { tone: "ok" | "warn" | "mute"; children: React.ReactNode }) => (
  <span className={`rounded-md border px-1.5 py-0.5 text-[.71875rem] font-medium ${tone === "ok" ? "border-current text-ok-ink" : tone === "warn" ? "border-current text-warn-ink" : "border-[var(--color-edge)] text-[var(--color-mute)]"}`}>{children}</span>
);
export const Section = ({ title, id, open, children }: { title: string; id: string; open?: boolean; children: React.ReactNode }) => (
  <details className="fold border-b border-[var(--color-edge)]" open={open} data-section={id}>
    <summary className="text-[.875rem]">{title}</summary>
    <div className="pb-4">{children}</div>
  </details>
);
export function Area({ label, hint, value, set, rows = 3, max }: { label: string; hint?: string; value: string; set: (v: string) => void; rows?: number; max: number }) {
  const id = useId();
  return (
    <div className="mt-3">
      <label htmlFor={id} className="mb-1 block text-[.8125rem] font-medium">
        {label}
      </label>
      <textarea id={id} dir="auto" rows={rows} maxLength={max} className="w-full !min-h-0 !text-[.875rem]" value={value} onChange={(e) => set(e.target.value)} aria-describedby={hint ? `${id}-h` : undefined} />
      {hint && (
        <p id={`${id}-h`} className="text-[.75rem] text-[var(--color-mute)]">
          {hint}
        </p>
      )}
    </div>
  );
}
/** a number or nothing; "4.7k" and "٤٫٧" are numbers. `k` = size of the written unit */
export function Num({ label, hint, value, set, k = 1, int }: { label: string; hint?: string; value: number | null; set: (v: number | null) => void; k?: number; int?: boolean }) {
  const id = useId();
  const text = (v: number | null) => (v === null ? "" : String(+(v / k).toPrecision(6)));
  const [own, setOwn] = useState<{ t: string; v: number | null } | null>(null);
  // what is typed stays as typed while it means the value that is kept
  const shown = own && own.v === value ? own.t : text(value);
  const bad = !!shown.trim() && parseNum(shown) === null;
  return (
    <div className="mt-2 min-w-0 flex-1">
      <label htmlFor={id} className="mb-1 block text-[.78125rem] font-medium">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        dir="ltr"
        autoComplete="off"
        className="min-h-11 w-full min-w-0 !text-[.90625rem]"
        value={shown}
        aria-invalid={bad}
        aria-describedby={hint ? `${id}-h` : undefined}
        onChange={(e) => {
          const n = parseNum(e.target.value);
          const v = n === null ? null : int ? Math.max(0, Math.round(n)) : n * k;
          setOwn({ t: e.target.value, v });
          set(v);
        }}
      />
      {hint && (
        <p id={`${id}-h`} className="mt-0.5 text-[.75rem] leading-snug text-[var(--color-mute)]">
          {hint}
        </p>
      )}
    </div>
  );
}
export function Pick<T extends string>({ label, value, set, of, hint }: { label: string; value: T; set: (v: T) => void; of: (readonly [T, string])[]; hint?: string }) {
  const id = useId();
  return (
    <div className="mt-3 min-w-0">
      <label htmlFor={id} className="mb-1 block text-[.8125rem] font-medium">
        {label}
      </label>
      <select id={id} className="min-h-11 w-full min-w-0" value={value} onChange={(e) => set(e.target.value as T)}>
        {of.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
      {hint && <p className="mt-0.5 text-[.75rem] leading-snug text-[var(--color-mute)]">{hint}</p>}
    </div>
  );
}
export function Radios<T extends string>({ label, value, set, of, name }: { label: string; value: T; set: (v: T) => void; of: (readonly [T, string])[]; name: string }) {
  return (
    <fieldset className="mt-3" data-radio={name}>
      <legend className="text-[.8125rem] font-medium">{label}</legend>
      {of.map(([v, t]) => (
        <label key={v} className="tap flex min-h-11 cursor-pointer items-center gap-2 text-[.84375rem]">
          <input type="radio" name={name} className="h-5 w-5 shrink-0" value={v} checked={v === value} onChange={() => set(v)} />
          {t}
        </label>
      ))}
    </fieldset>
  );
}
/** a board by the name printed on it; the free one has no number of its own */
export const boardName = (id: string, lang: Lang) => ((m) => (id === "breadboard" ? m.name[lang] : m.code))(getModule(id));
export const percent = (x: number) => `\u2066${+(x * 100).toFixed(x > 0 && x < 0.1 ? 1 : 0)} %\u2069`;
/** a share as a bar; the figure always stands beside it in words */
export const Bar = ({ x }: { x: number }) => (
  <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-[var(--color-wash)]">
    <span className="block h-full rounded-full bg-[var(--color-accent)]" style={{ width: `${Math.min(100, Math.max(0, x * 100))}%` }} />
  </span>
);
