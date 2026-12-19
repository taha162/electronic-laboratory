"use client";
/**
 * Vector prints of the bench, made once from the canvas drawings: the KL-21001 panel,
 * every module board, the analog meter scales and the instrument fronts.
 */
import { drawToSvg, svgUrl } from "@/draw/svgctx";
import { drawMeterFace, drawModulePrint, drawTrainerPanel, METER_FACE_PX } from "@/draw/panel";
import { drawDmmFace, drawScopeGlass, DMM_FACE, SCOPE_GLASS } from "@/draw/instruments";
import { TRAINER_H, TRAINER_METERS, TRAINER_W } from "@/lab/trainer";
import { MODULES } from "@/lab/modules";
import type { ModuleDef } from "@/lab/types";
import { useLoad } from "@/ui/loadProgress";

export const panelUrl = () => svgUrl("panel", () => drawToSvg(TRAINER_W, TRAINER_H, drawTrainerPanel));
export const moduleUrl = (m: ModuleDef) => svgUrl(`module-${m.id}`, () => drawToSvg(m.size[0], m.size[1], (c) => drawModulePrint(c, m)));
export const meterUrl = (full: number, unit: string, ac: boolean) =>
  svgUrl(`meter-${full}-${unit}-${ac}`, () => drawToSvg(METER_FACE_PX[0], METER_FACE_PX[1], (c) => drawMeterFace(c, full, unit, ac)));
export const dmmFaceUrl = () => svgUrl("dmm-face", () => drawToSvg(DMM_FACE.w, DMM_FACE.h, drawDmmFace));
export const scopeGlassUrl = () => svgUrl("scope-glass", () => drawToSvg(SCOPE_GLASS.w, SCOPE_GLASS.h, drawScopeGlass));

/**
 * Draw the prints the first screen needs (the trainer, the board on the bench, the meters),
 * a little per frame so the progress bar keeps moving. The other boards are drawn later,
 * when the phone is idle, so switching to them is still instant.
 */
export async function preparePrints(currentModule: string) {
  const cur = MODULES.find((m) => m.id === currentModule) ?? MODULES[0];
  const jobs: [string, () => unknown][] = [
    ["KL-21001", panelUrl],
    [cur.code, () => moduleUrl(cur)],
    ...TRAINER_METERS.map((m) => [m.title, () => meterUrl(m.full, m.unit, m.kind.startsWith("ac"))] as [string, () => unknown]),
    ["MT-1232", dmmFaceUrl],
    ["FNIRSI-1013D", scopeGlassUrl],
  ];
  for (let i = 0; i < jobs.length; i++) {
    useLoad.getState().reach("prints", 35 + (55 * i) / jobs.length, jobs[i][0]);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    jobs[i][1]();
  }
  useLoad.getState().reach("prints", 90);
  // the remaining boards, one per idle moment
  const rest = MODULES.filter((m) => m.id !== cur.id);
  const idle = (f: () => void) => {
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 4000 });
    else setTimeout(f, 400);
  };
  const next = () => {
    const m = rest.shift();
    if (!m) return;
    moduleUrl(m);
    idle(next);
  };
  setTimeout(() => idle(next), 1500);
}
