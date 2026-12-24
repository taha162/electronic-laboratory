"use client";
/** What every page of the account is made of. */
import { useId, useState } from "react";
import { useT } from "../i18n";
import { useCloud } from "./store";
import { W, type Word } from "./words";

export function useW() {
  const { lang } = useT();
  // a value may hold a brace of its own: each place is filled once
  const w = (k: Word, v: Record<string, string | number> = {}) => W[k][lang].replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m));
  const day = (d: string) => new Date(d).toLocaleDateString(lang === "ar" ? "ar-IQ-u-nu-latn" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Baghdad" });
  return { lang, w, day };
}

/** a labelled field; `fault` is said under it and marks it */
export function Text({ label, hint, fault, value, onChange, type = "text", ltr, ...rest }: { label: string; hint?: string; fault?: string | false; value: string; onChange: (v: string) => void; type?: "text" | "email" | "password"; ltr?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const id = useId();
  const { w } = useW();
  const [seen, setSeen] = useState(false);
  return (
    <div className="mt-3">
      <label htmlFor={id} className="mb-1 block text-[.8125rem] font-medium">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          {...rest}
          id={id}
          type={seen ? "text" : type}
          dir={ltr ? "ltr" : "auto"}
          className="min-h-11 min-w-0 flex-1 !text-[.9375rem]"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!fault}
          aria-describedby={fault ? `${id}-f` : hint ? `${id}-h` : undefined}
        />
        {type === "password" && (
          <button type="button" className="btn shrink-0" aria-pressed={seen} onClick={() => setSeen(!seen)}>
            {w(seen ? "hide" : "show")}
          </button>
        )}
      </div>
      {fault && (
        <p id={`${id}-f`} className="mt-1 text-[.78125rem] font-medium text-bad-ink">
          {fault}
        </p>
      )}
      {hint && (
        <p id={`${id}-h`} className="mt-1 text-[.75rem] leading-snug text-[var(--color-mute)]">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Check({ label, hint, on, set, ...rest }: { label: string; hint?: string; on: boolean; set: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="mt-3">
      <label className="tap flex min-h-11 cursor-pointer items-center gap-2 text-[.8125rem]">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={on} onChange={(e) => set(e.target.checked)} aria-describedby={hint ? id : undefined} {...rest} />
        {label}
      </label>
      {hint && (
        <p id={id} className="text-[.75rem] leading-snug text-[var(--color-mute)]">
          {hint}
        </p>
      )}
    </div>
  );
}

/** a button that says when its work is under way */
export function Go({ on, children, primary, wide, danger, ...rest }: { on: string; children: React.ReactNode; primary?: boolean; wide?: boolean; danger?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { w } = useW();
  const busy = useCloud((s) => s.busy);
  return (
    <button {...rest} data-do={on} disabled={!!busy || rest.disabled} aria-busy={busy === on} className={`btn min-h-11 justify-center ${primary ? "btn-primary" : ""} ${danger ? "!bg-danger !text-white" : ""} ${wide ? "mt-4 min-h-12 w-full !text-[.875rem]" : ""}`}>
      {busy === on ? w("working") : children}
    </button>
  );
}

/** asks before something that cannot be taken back; `open` is the button that leads here */
export function Sure({ open, text, yes, on, go, danger = true }: { open: React.ReactNode; text: React.ReactNode; yes: string; on: string; go: () => void; danger?: boolean }) {
  const { w } = useW();
  const [ask, setAsk] = useState(false);
  if (!ask) return <span onClick={() => setAsk(true)}>{open}</span>;
  return (
    <div role="alertdialog" aria-label={yes} className="mt-2 rounded-lg border border-[var(--color-edge)] bg-card p-3 text-[.8125rem] leading-relaxed">
      {text}
      <div className="mt-2 flex flex-wrap gap-2">
        <Go
          on={on}
          danger={danger}
          onClick={() => {
            setAsk(false);
            go();
          }}
        >
          {yes}
        </Go>
        <button className="btn min-h-11" autoFocus onClick={() => setAsk(false)}>
          {w("cancel")}
        </button>
      </div>
    </div>
  );
}

/** submits without the browser's own bubbles; the first fault gets the cursor */
export const sending = (ok: () => boolean) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!ok()) requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
};
export const isMail = (x: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x.trim());
/** digits typed on an Arabic keyboard */
export const latin = (x: string) => x.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
export const Loading = () => {
  const { w } = useW();
  return (
    <p role="status" className="mt-3 text-[.8125rem] text-[var(--color-mute)]">
      {w("asking")}
    </p>
  );
};
