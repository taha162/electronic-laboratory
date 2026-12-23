/**
 * Hand-ins on their way. Each is written down on the device before it is sent and crossed out only
 * when the server has answered, so nothing is lost with the connection, the tab or the battery. Its
 * id is made here: sent twice, it is still one hand-in.
 */
import { create } from "zustand";
import * as api from "@/cloud/api";
import { whyOf } from "@/cloud/api";
import type { Submission } from "@/assign/handed";
import { useBench } from "@/store/bench";
import { t } from "../i18n";

const KEY = "mosul-elab-outbox";
export interface Item {
  id: string;
  /** whose it is: sent only with this account */
  user: string;
  assignment: string;
  course: string;
  n: number;
  title: string;
  /** when "hand in" was pressed, by this device's clock */
  at: number;
  data: Submission;
  /** the server refused it for good */
  why?: string;
}
export interface Receipt {
  id: string;
  attempt: number;
  sent_at: string;
  late: boolean;
  /** null = no limit */
  left: number | null;
}
interface Outbox {
  items: Item[];
  sending: boolean;
  /** why nothing goes out just now */
  hold: "away" | "out" | "other" | null;
  /** answers of this visit, by assignment */
  done: Record<string, Receipt>;
}
const isItem = (x: any): x is Item => !!x && [x.id, x.user, x.assignment, x.course, x.title].every((s) => typeof s === "string") && Number.isInteger(x.n) && typeof x.at === "number" && !!x.data;
function stored(): Item[] {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(x) ? x.filter(isItem) : [];
  } catch {
    return [];
  }
}
export const useOutbox = create<Outbox>()(() => ({ items: typeof window === "undefined" ? [] : stored(), sending: false, hold: null, done: {} }));
const set = useOutbox.setState;

/** what found no room in the browser: it lives as long as the page does, and the student is told */
let loose: Item[] = [];
/** a change to what is written down, on top of what another tab may have written meanwhile */
function write(f: (items: Item[]) => Item[]): boolean {
  const old = stored();
  const items = f([...old, ...loose.filter((x) => !old.some((y) => y.id === x.id))]);
  let ok = true;
  try {
    if (items.length) localStorage.setItem(KEY, JSON.stringify(items));
    else localStorage.removeItem(KEY);
    loose = [];
  } catch {
    loose = items.filter((x) => !old.some((y) => y.id === x.id));
    ok = false;
  }
  set({ items });
  return ok;
}

/** false = the browser could not write it down */
export function handIn(x: Omit<Item, "id" | "at">): boolean {
  const item: Item = { ...x, id: crypto.randomUUID(), at: Date.now() };
  set((s) => ({ done: Object.fromEntries(Object.entries(s.done).filter(([k]) => k !== x.assignment)) }));
  const ok = write((l) => [...l, item]);
  void flush();
  return ok;
}
export const forget = (id: string) => void write((l) => l.filter((i) => i.id !== id));

const AGAIN_MS = 60_000;
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
/** sends what waits; several callers share one round */
export const flush = () => (running ??= round().finally(() => (running = null)));

async function round() {
  clearTimeout(timer);
  const waiting = () => useOutbox.getState().items.filter((i) => !i.why);
  if (!waiting().length) return set({ hold: null });
  set({ sending: true, hold: null });
  let hold: Outbox["hold"] = null;
  let sent = 0;
  try {
    const me = await api.whoIs();
    for (const i of waiting()) {
      if (i.user !== me) {
        hold = "other";
        continue;
      }
      try {
        const r = await api.rpc<{ ok: boolean; why?: string } & Receipt>("submit_work", { p_id: i.id, p_assignment: i.assignment, p_n: i.n, p_data: i.data, p_device_at: new Date(i.at).toISOString() });
        if (r.ok) {
          sent++;
          write((l) => l.filter((x) => x.id !== i.id));
          set((s) => ({ done: { ...s.done, [i.assignment]: { id: r.id, attempt: r.attempt, sent_at: r.sent_at, late: r.late, left: r.left } } }));
          // its marks need nobody to wait
          void api.mark(i.id);
        } else refuse(i.id, r.why ?? "other");
      } catch (e) {
        const why = whyOf(e);
        if (why === "away" || why === "wait" || why === "out") throw e;
        refuse(i.id, why === "denied" ? why : "other");
      }
    }
  } catch (e) {
    hold = whyOf(e) === "out" ? "out" : "away";
  }
  set({ sending: false, hold });
  const st = useBench.getState();
  if (sent && st.panel !== "task") st.notify(t(st.lang, "sentLater"));
  // "online" says there is a network, not that the server answers
  if (hold === "away") timer = setTimeout(() => void flush(), AGAIN_MS);
}
const refuse = (id: string, why: string) => void write((l) => l.map((x) => (x.id === id ? { ...x, why } : x)));
if (typeof window !== "undefined") addEventListener("online", () => void flush());
