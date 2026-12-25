"use client";
/**
 * Every place in the lab has an address after the #, so that Back returns to the place before and a copied link
 * opens the same step: #/home, #/experiments, #/ex1/fwd/2 (second step of a circuit), #/ex1/fwd/analyze, #/help.
 * The links of the backend (#join=…, #bench=…) are read by the pages they belong to and never written here.
 */
import { CLOUD } from "@/cloud/config";
import { circuitsOf } from "@/lab/circuits";
import { EXPERIMENT_BY_ID } from "@/lab/experiments";
import { useBench, type PanelId } from "@/store/bench";
import { useTour } from "./tourStore";
import { useUi } from "./uiState";

const PAGES: Partial<Record<PanelId, string>> = { home: "home", saves: "saved", help: "help", hunt: "fault-hunt", micro: "microscope", design: "design", scope: "oscilloscope", account: "account", task: "assignment", share: "shared" };
const st = useBench.getState;

/** an experiment with the bench that belongs to it; a new one starts on its own board */
export function enterExperiment(id: string) {
  if (st().experimentId === id) return;
  const { module } = EXPERIMENT_BY_ID[id];
  st().setExperiment(id);
  // a borrowed table and an assignment's have one bench for everything
  if (st().owner !== id && st().moduleId !== module) st().setModule(module);
}

/** the address of what is open now; "" is the bench with nothing beside it */
export function here(): string {
  const s = st();
  if (s.panel !== "experiment") return PAGES[s.panel] ? `#/${PAGES[s.panel]}` : "";
  const e = s.experimentId ? EXPERIMENT_BY_ID[s.experimentId] : undefined;
  if (!e || useUi.getState().expList) return "#/experiments";
  const { stage = "prepare", circuit } = s.work[e.id] ?? {};
  const all = circuitsOf(e),
    c = all.find((x) => x.id === circuit);
  if (stage === "prepare") return c ? `#/${e.id}/${c.id}/prepare` : `#/${e.id}`;
  const at = c ?? all[0];
  return `#/${e.id}/${at.id}/${stage === "do" ? Math.max(0, at.idx.indexOf(s.step)) + 1 : stage}`;
}

/** opens the place of an address; false when there is no such place, or it cannot be opened now */
export function openAddress(hash: string): boolean {
  // Back out of the tour gives the student's own bench back first
  if (useTour.getState().on) {
    if (st().stash?.by === "tour") st().returnBench();
    useTour.setState({ on: false });
  }
  const [first, second, third] = hash.replace(/^#\/?/, "").split("/");
  const show = (panel: PanelId) => (useBench.setState({ panel }), true);
  // the page of the instruments is gone: they are on the bench
  if (!first || first === "instruments") return show("none");
  const page = (Object.keys(PAGES) as PanelId[]).find((k) => PAGES[k] === first);
  if (page) return ((page === "account" || page === "share") && !CLOUD) || (page === "task" && !st().task) ? false : show(page);
  // a challenge has the bench: no experiment can be opened beside it
  if (st().stash?.by === "hunt") return false;
  if (first === "experiments") return (useUi.setState({ expList: true }), show("experiment"));
  const e = Object.hasOwn(EXPERIMENT_BY_ID, first) ? EXPERIMENT_BY_ID[first] : undefined;
  const c = e && circuitsOf(e).find((x) => x.id === second);
  // links to the report the lab once had lead to the page that took its place
  const was = second === "report";
  const stage = was ? "analyze" : !second || third === "prepare" ? "prepare" : third === "analyze" ? third : "do";
  if (!e || (second && !was && !c)) return false;
  enterExperiment(e.id);
  st().setWork(e.id, (w) => ({ stage, circuit: c?.id ?? (was ? w.circuit : null) }));
  if (c) st().setStep(c.idx[Math.min(Math.max(1, parseInt(third) || 1), c.idx.length) - 1] ?? st().step);
  useUi.setState({ expList: false });
  return show("experiment");
}

/** a link of the backend is waiting to be read by its page */
const token = () => /^#(join|bench)=/.exec(location.hash)?.[1];

/** opens the address the page was opened with, then keeps address and place together */
export function followAddress() {
  const write = (how: "push" | "replace") => {
    // the tour has the bench to itself, whatever it opens
    const to = useTour.getState().on ? "" : here();
    if (token() || to === location.hash) return;
    try {
      // the browser's own function: Next's stand-in for it runs a navigation, whose late end can put an older address back
      History.prototype[`${how}State`].call(history, null, "", location.pathname + location.search + to);
    } catch {
      /* some browsers refuse too many entries in a short time: the lab goes on without this one */
    }
  };
  const read = () => {
    const link = token();
    if (link) return void (CLOUD && useBench.setState({ panel: link === "join" ? "account" : "share" }));
    if (here() === location.hash) return;
    openAddress(location.hash);
    // what could not be opened is not left standing in the address
    write("replace");
  };
  if (location.hash) read();
  else write("replace");
  // one press may change several things: they are one step back
  let due: ReturnType<typeof setTimeout> | undefined;
  const later = () => {
    clearTimeout(due);
    due = setTimeout(() => write("push"));
  };
  const ends = [useBench.subscribe(later), useUi.subscribe(later), useTour.subscribe(later)];
  addEventListener("popstate", read);
  addEventListener("hashchange", read);
  return () => {
    clearTimeout(due);
    ends.forEach((f) => f());
    removeEventListener("popstate", read);
    removeEventListener("hashchange", read);
  };
}
