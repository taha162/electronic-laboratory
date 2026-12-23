"use client";
import { useBench } from "@/store/bench";
import { MODELS_OF, valuesOf, valueText } from "@/lab/stock";
import type { CustomPart } from "@/lab/types";
import { useT } from "./i18n";

const LED = { LED_RED: "c_red", LED_GRN: "c_green", LED_YEL: "c_yellow" } as const;
export type Exchange = { value: number } | { model: string };
type Set = (id: string, to: Exchange) => void;
/** puts another part of the drawer in the place of one on the breadboard, or of one in a proposal (`put`) */
export function ValueSelect({ p, className = "", put }: { p: CustomPart; className?: string; put?: Set }) {
  const { t } = useT();
  const values = valuesOf(p.kind),
    models = MODELS_OF[p.kind];
  const set: Set = put ?? useBench.getState().setPartValue;
  if (values) {
    // a value that is not from the drawer (an old file) stays in the list as it is
    const now = values.find((v) => Math.abs(v - (p.value ?? 0)) <= 1e-6 * v);
    return (
      <select className={`font-mono ${className}`} dir="ltr" data-value-of={p.id} aria-label={`${p.label ?? p.id}: ${t("newValue")}`} value={now ?? "own"} onChange={(e) => set(p.id, { value: +e.target.value })}>
        {now === undefined && <option value="own">{p.value === undefined ? "?" : valueText(p.kind, p.value)}</option>}
        {values.map((v) => (
          <option key={v} value={v}>
            {valueText(p.kind, v)}
          </option>
        ))}
      </select>
    );
  }
  if (!models || models.length < 2) return null;
  return (
    <select className={`font-mono ${className}`} data-value-of={p.id} aria-label={`${p.label ?? p.id}: ${t("newType")}`} value={p.model ?? models[0]} onChange={(e) => set(p.id, { model: e.target.value })}>
      {models.map((m) => (
        <option key={m} value={m}>
          {m in LED ? t(LED[m as keyof typeof LED]) : m}
        </option>
      ))}
    </select>
  );
}
