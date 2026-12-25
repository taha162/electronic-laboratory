"use client";
/** The part itself, large, beside its page on a wide screen: to be turned and opened, or the picture of its crystal; and the voltage across it on a scale. */
import { useState, type CSSProperties } from "react";
import type { View } from "@/lab/microscope";
import { show } from "@/lab/microscope";
import type { PartDef } from "@/lab/types";
import { FORM } from "@/parts3d/names";
import type { Way } from "@/parts3d/viewer";
import { Eq } from "../lab/Eq";
import { useT } from "../i18n";
import { OpenKey, Part3D } from "../Part3D";
import { useMicro } from "./store";
import { Inside, Key } from "./Inside";
import { KIND } from "./Tags";
import { W } from "./words";

/** which way the current goes through it now */
const wayOf = (v: View): Way => ({ forward: "forward", reverse: "reverse", breakdown: "back" } as Record<string, Way>)[v.region?.id ?? ""] ?? null;

/** the part in three dimensions, in the state it is in now; it opens when the page does */
export function Solid({ v, def, open, setOpen }: { v: View; def?: PartDef; open: boolean; setOpen: (on: boolean) => void }) {
  return <Part3D id={FORM[v.kind]} look={{ kind: v.kind, text: def?.model && /^[\w-]{3,9}$/.test(def.model) ? def.model : undefined, ohms: def?.value }} way={isDiode(v) ? wayOf(v) : null} open={open} setOpen={setOpen} />;
}

const nice = (x: number) => {
  const e = 10 ** Math.floor(Math.log10(x || 1));
  return [1, 2, 5, 10].map((k) => k * e).find((s) => s >= x * 0.999)!;
};
/** a rule with the voltage across the part marked on it */
function Rule({ v }: { v: View }) {
  const { lang } = useT();
  const row = v.rows.find((r) => ["V_{AK}", "V_{CE}", "V_{EC}", "V_{DS}"].includes(r.sym));
  const x = v.known && row && row.value !== null ? row.value : null;
  if (!row) return null;
  const end = Math.max(1, nice(Math.abs(x ?? 0)));
  const [lo, hi] = (x ?? 0) < -0.02 ? [-end, 0] : [0, end];
  const at = x === null ? 0 : (hi - x) / (hi - lo);
  return (
    <div className="v-rule" dir="ltr" data-rule>
      <span className="v-rule-name" dir={lang === "ar" ? "rtl" : "ltr"}>
        <Eq s={row.sym} />
      </span>
      <span className="v-rule-bar">
        {Array.from({ length: 11 }, (_, k) => (
          <span key={k} data-tick={k % 5 === 0 || undefined}>
            {k % 5 === 0 && <bdi>{show(hi - ((hi - lo) * k) / 10, "V").replace(/^(−?\d+)\.0+ /, "$1 ")}</bdi>}
          </span>
        ))}
        {x !== null && (
          <span className="v-rule-mark" style={{ top: `${Math.min(1, Math.max(0, at)) * 100}%` }}>
            <bdi>{show(x, "V")}</bdi>
          </span>
        )}
      </span>
    </div>
  );
}

const isDiode = (v: View) => v.kind === "D" || v.kind === "Z" || v.kind === "LED";
export const canStage = (v: View | null): v is View => !!v && !!FORM[v.kind] && v.state !== "burnt";

export function Stage({ v, def }: { v: View; def?: PartDef }) {
  const { lang } = useT();
  const moving = useMicro((s) => s.moving),
    crystal = useMicro((s) => s.crystal);
  const [open, setOpen] = useState(true);
  const picture = crystal && v.level === "full";
  return (
    <section className="micro-stage" aria-label={W.inside[lang]} data-micro-stage data-moving={moving || undefined}>
      <Rule v={v} />
      {!picture ? (
        <Solid v={v} def={def} open={open} setOpen={setOpen} />
      ) : (
        <div className="tile crystal rise" style={{ "--i": 0 } as CSSProperties}>
          {v.region ? (
            <>
              <Inside v={v} moving={moving} model={def?.model} />
              <Key v={v} />
            </>
          ) : (
            <p className="p-8 text-center">{W.nothing[lang]}</p>
          )}
        </div>
      )}
      <div className="stage-foot">
        <span className="stage-note">
          {KIND.illus.name[lang]}: {KIND.illus.what[lang]}
        </span>
        {v.level === "full" && (
          <div role="group" aria-label={W.face[lang]} className="glass pills">
            <button aria-pressed={!picture} data-face="part" onClick={() => useMicro.setState({ crystal: false })}>
              {W.solid[lang]}
            </button>
            <button aria-pressed={picture} data-face="crystal" onClick={() => useMicro.setState({ crystal: true })}>
              {W.crystal[lang]}
            </button>
          </div>
        )}
        {!picture && <OpenKey open={open} setOpen={setOpen} />}
        <button className="btn" data-stage-off onClick={() => useMicro.setState({ stage: false })}>
          {W.seeBench[lang]}
        </button>
      </div>
    </section>
  );
}
