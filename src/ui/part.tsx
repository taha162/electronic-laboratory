"use client";
import { useEffect, useState, type ComponentType } from "react";
import { useBench } from "@/store/bench";
import { Panel } from "./Panel";
import { useT } from "./i18n";

/**
 * A part of the interface that is fetched on its own. While it comes, the place says so; if it cannot
 * be fetched, the bench keeps working and the part can be asked for again.
 */
export function part<P extends object = object>(load: () => Promise<ComponentType<P>>, place: "panel" | "quiet" = "quiet", tell?: (again: (() => void) | null) => void) {
  let got: ComponentType<P> | null = null;
  const get = () => load().then((C) => (got = C));
  function Part(props: P) {
    const [C, setC] = useState<ComponentType<P> | null>(() => got);
    const [bad, setBad] = useState(false);
    const [turn, setTurn] = useState(0);
    const { t } = useT();
    useEffect(() => {
      if (C) return;
      let here = true;
      setBad(false);
      get().then(
        (x) => here && (setC(() => x), tell?.(null)),
        () => {
          if (!here) return;
          setBad(true);
          if (tell) tell(() => (tell(null), setTurn((k) => k + 1)));
          else if (place === "quiet") useBench.getState().notify(t("partFailedWhy"));
        },
      );
      return () => {
        here = false;
      };
    }, [turn, C]);
    if (C) return <C {...props} />;
    return place === "panel" ? <Waiting bad={bad} again={() => setTurn(turn + 1)} /> : null;
  }
  return Object.assign(Part, { get });
}

function Waiting({ bad, again }: { bad: boolean; again: () => void }) {
  const { t } = useT();
  return (
    <Panel title={t(bad ? "partFailed" : "partLoading")} onClose={() => useBench.getState().setPanel("none")}>
      <div data-part={bad ? "failed" : "loading"} role={bad ? "alert" : "status"} className="text-[.84375rem] leading-relaxed">
        {bad ? (
          <>
            <p className="mb-3">{t("partFailedWhy")}</p>
            <button className="btn btn-primary" onClick={again}>
              {t("retry")}
            </button>
          </>
        ) : (
          <span aria-hidden className="block h-1 overflow-hidden rounded-full bg-[var(--color-wash)]">
            <span className="loadbar block h-full w-1/3 rounded-full bg-[var(--color-accent)]" />
          </span>
        )}
      </div>
    </Panel>
  );
}
