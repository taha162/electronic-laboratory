import { useMemo, useState } from "react";
import { drawingOf } from "@/lab/liveSchematic";
import { settingsOf, shownIn } from "@/lab/report";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { useBench } from "@/store/bench";
import type { circuitsOf } from "@/lab/circuits";
import type { Setup, Work } from "@/lab/work";
import { Sheet, U } from "../LiveSchematic";
import { useW } from "./words";

/** the circuit exactly as it was wired when it was measured */
function Wiring({ setup, title }: { setup: Setup; title: string }) {
  const { g, letters } = useMemo(() => drawingOf(setup.snap, false), [setup]);
  const { x0, y0, x1, y1 } = g.box;
  const [w, h] = [(x1 - x0 + 2) * U, (y1 - y0 + 2) * U];
  return (
    <svg viewBox={`${(x0 - 1) * U} ${(y0 - 1) * U} ${w} ${h}`} role="img" aria-label={title} direction="ltr" style={{ width: Math.min(w * 1.6, 680), maxWidth: "100%", maxHeight: 420 }} className="mx-auto block">
      <Sheet g={g} letters={letters} plain />
    </svg>
  );
}

/** how the readings of a circuit were taken: its wiring at that moment, the settings, and who laid the cords */
export function Taken({ circuit, work }: { circuit: ReturnType<typeof circuitsOf>[number]; work: Work }) {
  const { lang, w } = useW();
  const [open, setOpen] = useState(false);
  const exp = useBench((s) => (s.experimentId ? EXPERIMENT_BY_ID[s.experimentId] : undefined));
  const list = circuit.idx.flatMap((i) => (work.setups[String(i)] ? [{ i, setup: work.setups[String(i)] }] : []));
  if (!list.length || !exp) return null;
  // one word for the whole circuit: every reading taken on the app's wiring, some of them, or none
  const each = list.map((x) => shownIn(x.setup.snap));
  const by = each.every((x) => x === "all") ? "all" : each.some(Boolean) ? "some" : null;
  return (
    <details className="fold mt-5 border-y border-[var(--color-edge)] text-[.8125rem]" data-taken onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>
          {w("taken")}
          {by && (
            <span className="ms-1.5 text-[.71875rem] font-normal text-[var(--color-mute)]" data-shown={by}>
              ({w(by === "all" ? "r_shown" : "r_shownSome")})
            </span>
          )}
        </span>
      </summary>
      {open &&
        list.map(({ i, setup }) => (
          <section key={i} className="pb-4">
            <h4 className="mb-1.5 text-[.78125rem] font-semibold">{exp.steps[i].title[lang]}</h4>
            <div className="rounded-2xl bg-[var(--paper)] p-2">
              <Wiring setup={setup} title={w("r_wiring")} />
            </div>
            <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[.71875rem]">
              {settingsOf(setup.snap).map((s) => (
                <div key={s.name.en} className="flex gap-1.5">
                  <dt className="text-[var(--color-mute)]">{s.name[lang]}</dt>
                  <dd>
                    <bdi>{s.value[lang]}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
    </details>
  );
}
