import { useBench } from "@/store/bench";
import { t } from "./i18n";

/** another board on the table; what was connected to the old one goes with it, and the student is told */
export function changeBoard(id: string) {
  const s = useBench.getState();
  if (s.moduleId === id) return;
  const on = (b: typeof s) => b.wires.length + b.customParts.length + Object.values(b.leads).filter(Boolean).length;
  s.setModule(id);
  const now = useBench.getState();
  const n = on(s) - on(now);
  if (now.moduleId === id && n > 0) now.notify(t(now.lang, "boardCleared").replace("{n}", String(n)));
}
