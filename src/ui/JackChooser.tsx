"use client";
/** After a tap that could have meant several sockets: their names, the nearest first. */
import { useEffect, useRef } from "react";
import { sfx } from "@/audio/audio";
import { jackLabel } from "@/lab/experimentActions";
import { useBench } from "@/store/bench";
import { useT } from "./i18n";
import { iso } from "./iso";
import { useUi } from "./uiState";

export function JackChooser() {
  const c = useUi((s) => s.choose);
  const module = useBench((s) => s.moduleId);
  const { t, lang } = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!c) return;
    box.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    const h = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [c]);
  if (!c) return null;
  const close = () => useUi.setState({ choose: null });
  const width = Math.min(256, window.innerWidth - 16);
  const height = Math.min(46 * (c.ids.length + 1) + 34, window.innerHeight * 0.6);
  const left = Math.min(window.innerWidth - width - 8, Math.max(8, c.x - width / 2));
  // beside the finger, not under it
  const top = c.y + 26 + height < window.innerHeight - 8 ? c.y + 26 : Math.max(8, c.y - 26 - height);
  return (
    <>
      <div className="fixed inset-0 z-[48]" onClick={() => (close(), c.again?.())} />
      <div ref={box} role="dialog" aria-label={t("whichJack")} data-choose className="glass scroll-thin fixed z-[49] flex flex-col gap-0.5 overflow-y-auto rounded-2xl p-1.5" style={{ left, top, width, maxHeight: height }}>
        <p className="px-2 py-1 text-[.75rem] text-[var(--color-mute)]">{t("whichJack")}</p>
        {c.ids.map((id) => (
          <button
            key={id}
            className="btn min-h-11 w-full justify-start text-start"
            data-choice={id}
            onClick={() => {
              close();
              useBench.getState().clickJack(id);
              sfx("plug");
            }}
          >
            <span dir="auto">{lang === "ar" ? iso(jackLabel(id, module)) : jackLabel(id, module)}</span>
          </button>
        ))}
        <button className="btn btn-ghost min-h-11 w-full justify-center" onClick={close}>
          {t("cancel")}
        </button>
      </div>
    </>
  );
}
