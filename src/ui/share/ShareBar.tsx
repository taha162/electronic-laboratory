"use client";
/** On the bench while it is shared: who is there, whether the line stands, and questions that need an answer. */
import { useEffect, useRef } from "react";
import { useBench } from "@/store/bench";
import { Icon } from "../icons";
import { usePhone } from "../usePhone";
import { sum } from "./names";
import { Face, LinkSign, useShareWords } from "./parts";
import { insist, isMe, letBe, mayEdit, nameOf, unseen, useShare } from "./store";

/** one change that was refused: what stands there, what one wanted, and the choice. Over every sheet: nothing else says that a change is not there. */
export function Question() {
  const { lang, w } = useShareWords();
  const list = useShare((s) => s.clashes),
    now = useShare((s) => s.now);
  const mod = useBench((s) => s.moduleId);
  const c = list[0];
  if (!c) return null;
  const mine = new Map(c.op.set);
  const theirs = c.keys.filter((x) => mine.has(x.k));
  const swapped = c.why === "conflict" && c.keys.some((x) => x.k === "module" && !mine.has("module"));
  const again = c.why === "conflict" && !swapped && mayEdit(now);
  const what = sum(theirs.length ? theirs.map((x) => [x.k, mine.get(x.k)]) : c.op.set, mod, lang);
  return (
    <div role="alertdialog" aria-label={w("clash")} data-clash={c.why} className="mt-1.5 rounded-xl border border-[var(--color-edge)] bg-card p-2.5 text-[.8125rem] leading-relaxed">
      {c.why !== "conflict" ? (
        <p>{w(c.why === "full_bench" ? "r_full_bench" : "r_bad_change", { x: what })}</p>
      ) : swapped ? (
        <p>{w("clashBoard", { x: what })}</p>
      ) : (
        <>
          <p className="font-semibold">{w("clash")}</p>
          <p>{w("clashNow", { n: nameOf(c.keys[0].by, now), x: sum(c.keys.map((x) => [x.k, x.v]), mod, lang, (k) => mine.get(k)) })}</p>
          <p>{w("clashMine", { x: what })}</p>
        </>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <button className="btn min-h-11" data-clash-leave onClick={() => letBe(c)}>
          {w(again ? "keepTheirs" : "ok")}
        </button>
        {again && (
          <button className="btn btn-primary min-h-11" data-clash-mine onClick={() => insist(c)}>
            {w("useMine")}
          </button>
        )}
        {list.length > 1 && <span className="text-[.75rem] text-[var(--color-mute)]">{w("more", { n: list.length - 1 })}</span>}
      </div>
    </div>
  );
}

/** the last thing somebody else did, in words; it goes after a few seconds */
function Last() {
  const { lang, w } = useShareWords();
  const marks = useShare((s) => s.marks);
  const mod = useBench((s) => s.moduleId);
  const parts = useBench((s) => s.customParts);
  const m = marks.filter((x) => x.by && !isMe(x.by)).at(-1);
  const same = marks.filter((x) => m && x.by === m.by && m.at - x.at < 200);
  const e = useBench.getState();
  const value = (k: string): unknown => {
    const [h, n] = k.split(/\/(.*)/s);
    if (h === "wire") return e.wires.some((x) => [x.a, x.b].sort().join("--") === n) ? {} : null;
    if (h === "part") return parts.find((p) => p.id === n) ?? null;
    if (h === "lead") return e.leads[n as "dmm.v"] ?? null;
    if (h === "knob") return e.knobs[n] ?? 0;
    if (h === "module") return e.moduleId;
    if (h === "power") return e.power;
    if (h === "mode") return e.labMode ?? "teach";
    if (h === "dmm") return e.dmmMode;
    if (h === "dmm2") return e.dmm2Mode ?? "dca";
    if (h === "damaged") return e.damaged?.includes(n) ? true : null;
    if (h === "scope") return n === "tdiv" ? e.scope.tdiv : true;
    return true;
  };
  return (
    <span role="status" data-last className="block truncate text-[.75rem] text-[var(--color-mute)]">
      {m && w("changed", { n: nameOf(m.by), x: sum(same.map((x) => [x.k, value(x.k)]), mod, lang) })}
    </span>
  );
}

export function ShareBar() {
  const { w } = useShareWords();
  const now = useShare((s) => s.now),
    here = useShare((s) => s.here),
    unsent = useShare((s) => s.unsent),
    link = useShare((s) => s.link),
    news = useShare(unseen),
    asks = useShare((s) => s.clashes.length > 0);
  const panel = useBench((s) => s.panel);
  const { phone, landscape } = usePhone();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => root.setProperty("--share-h", `${el.offsetHeight + 6}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.removeProperty("--share-h");
    };
  }, [!!now]);
  if (!now) return null;
  const others = now.people.filter((p) => here.includes(p.id) && !isMe(p.id));
  return (
    <div ref={box} data-share-bar data-waiting={unsent} className={`glass sheet-in absolute rounded-2xl ${asks && panel !== "share" ? "z-[25]" : "z-10"} px-2 py-1 ${phone ? (landscape ? "end-2 top-[5.9rem] w-[min(21rem,48vw)]" : "inset-x-2 top-[calc(6.2rem+var(--top-x,0px))]") : "inset-x-3 top-[calc(var(--top-h,4.4rem)+var(--read-h,0px)+0.2rem)] mx-auto max-w-md"} ${panel !== "none" && !phone ? "md:end-[var(--side-w,0rem)] md:max-xl:hidden" : ""}`}>
      <button className="tap flex min-h-11 w-full items-center gap-2 text-start" data-share-open aria-label={w("openPanel")} onClick={() => useBench.getState().setPanel("share")}>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-[.78125rem]">
            <b className="min-w-0 truncate">
              <bdi>{now.title}</bdi>
            </b>
            <LinkSign short />
            {unsent > 0 && link !== "live" && <span className="whitespace-nowrap text-warn-ink">{w("unsent", { n: unsent })}</span>}
            {now.role === "viewer" && !now.ended_at && link !== "gone" && <span className="whitespace-nowrap text-[var(--color-mute)]">{w("viewing")}</span>}
          </span>
          <Last />
        </span>
        <span className="flex -space-x-1.5 rtl:space-x-reverse" data-here={others.length}>
          {others.map((p) => (
            <span key={p.id} title={p.name} className="rounded-full ring-2 ring-[var(--color-panel)]">
              <Face id={p.id} size={26} />
            </span>
          ))}
        </span>
        <span className="relative flex items-center">
          <Icon name="note" size={18} />
          {news > 0 && (
            <span data-news={news} className="absolute -end-1.5 -top-2 min-w-4 rounded-full bg-danger px-1 text-center text-[.6875rem] font-bold leading-4 text-white">
              {news}
            </span>
          )}
        </span>
      </button>
      {panel !== "share" && <Question />}
    </div>
  );
}
