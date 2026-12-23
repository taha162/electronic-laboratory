"use client";
/** What the pages of the shared bench are made of. */
import { useT } from "../i18n";
import { nameOf, useShare, type Info, type LinkState } from "./store";
import { W, type Word } from "./words";

export const card = "rounded-xl border border-[var(--color-edge)] bg-card p-3";
export function useShareWords() {
  const { lang } = useT();
  const w = (k: Word, v: Record<string, string | number> = {}) => W[k][lang].replace(/\{(\w+)\}/g, (m, x) => (x in v ? `\u2068${v[x]}\u2069` : m));
  const loc = lang === "ar" ? "ar-IQ-u-nu-latn" : "en-GB";
  const time = (d: string) => new Date(d).toLocaleString(loc, { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  return { lang, w, time };
}
/** six people, six colours a white letter can be read on; each keeps theirs as long as they are members */
const COLORS = ["#1d4ed8", "#b42318", "#137a3b", "#7e22ce", "#a04a00", "#0e7490"];
export const colorOf = (id: string | null, now: Info | null) => COLORS[Math.max(0, now?.people.findIndex((p) => p.id === id) ?? 0)] ?? "#4b5563";
export function Face({ id, size = 30, here }: { id: string | null; size?: number; here?: boolean }) {
  const now = useShare((s) => s.now);
  const known = !!now?.people.some((p) => p.id === id);
  return (
    <span aria-hidden className="relative inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.46, background: known ? colorOf(id, now) : "#4b5563", opacity: here === false ? 0.45 : 1 }}>
      {[...nameOf(id, now).trim()][0]?.toUpperCase()}
    </span>
  );
}
/** the state of the connection: a sign and a word, never a colour alone */
export const stateOf = (link: LinkState, now: Info | null): { k: Word; tone: "ok" | "warn" | "bad" | "mute" } =>
  link === "gone" ? { k: "c_gone", tone: "bad" } : now?.ended_at ? { k: "c_ended", tone: "mute" } : link === "live" ? { k: "c_live", tone: "ok" } : link === "asking" ? { k: "c_asking", tone: "ok" } : link === "joining" ? { k: "c_joining", tone: "mute" } : { k: `c_${link}`, tone: "bad" };
const TONE = { ok: "text-ok-ink", warn: "text-warn-ink", bad: "text-bad-ink", mute: "text-[var(--color-mute)]" };
export function LinkSign({ short }: { short?: boolean }) {
  const { w } = useShareWords();
  const link = useShare((s) => s.link),
    now = useShare((s) => s.now);
  const { k, tone } = stateOf(link, now);
  return (
    <span data-link={now?.ended_at && link !== "gone" ? "ended" : link} className={`inline-flex items-center gap-1.5 whitespace-nowrap ${TONE[tone]}`}>
      <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden>
        {tone === "ok" ? <circle cx="5" cy="5" r="4.5" fill="currentColor" /> : tone === "bad" ? <path d="M1.5 1.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /> : <circle cx="5" cy="5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" />}
      </svg>
      <span className={short && tone === "ok" ? "sr-only" : ""}>{w(k)}</span>
    </span>
  );
}
