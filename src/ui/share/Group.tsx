"use client";
/** In the assignment's panel: working on it with a group, at one shared bench. */
import { useBench } from "@/store/bench";
import type { TaskRecord } from "@/assign/record";
import { Go } from "../cloud/parts";
import { useShareWords } from "./parts";
import { close, makeBench, useShare } from "./store";

export function Group({ t }: { t: TaskRecord }) {
  const { w } = useShareWords();
  const now = useShare((s) => s.now),
    said = useShare((s) => s.said);
  const here = now?.assignment === t.id;
  const away = useBench((s) => !!s.stash) && !here;
  const people = () => useBench.setState({ panel: "share" });
  return (
    <section data-group={here ? "here" : "alone"}>
      <h3 className="sec">{w("g_title")}</h3>
      <p className="text-[.8125rem] leading-relaxed">{w(here ? "g_here" : "g_may", { n: here ? now.people.length : t.spec.group, m: t.spec.group })}</p>
      <p className="mt-1 text-[.78125rem] leading-relaxed text-[var(--color-mute)]">{w("g_own")}</p>
      {said && !said.ok && (
        <p role="alert" data-said={said.k} className="mt-2 rounded-lg bg-[var(--color-bad)]/10 p-2.5 text-[.8125rem] leading-relaxed text-bad-ink">
          {w(said.k, said.v)}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {here ? (
          <>
            <button className="btn min-h-11" onClick={people}>
              {w("g_people")}
            </button>
            <button className="btn min-h-11" data-back onClick={close}>
              {w("back")}
            </button>
          </>
        ) : (
          <Go on="make" disabled={away} data-group-make onClick={() => void makeBench(t.spec.title.slice(0, 120), true, t.id).then((ok) => ok && people())}>
            {w("g_make")}
          </Go>
        )}
      </div>
      {!here && <p className="mt-1.5 text-[.78125rem] leading-relaxed text-[var(--color-mute)]">{w("g_link")}</p>}
    </section>
  );
}
