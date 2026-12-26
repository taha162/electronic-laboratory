/**
 * The production build in a real browser, on a desktop and an iPhone-sized touch screen.
 *   npm run build && npm run test:browser            starts the build itself on port 3123
 *   LAB_URL=https://… npm run test:browser           tests a deployed site instead
 * Needs Playwright with Chromium (not a dependency of the app).
 */
import { createRequire } from "node:module";
import { execSync, spawn } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { audit, overPaint, tour as everywhere, PRINTED } from "./surfaces.mjs";
import { clarity } from "./clarity.mjs";
import { phoneBar } from "./phone.mjs";
import { first } from "./first.mjs";
import { parts3d } from "./parts3d.mjs";
import { places } from "./places.mjs";

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  pw = require(`${execSync("npm root -g").toString().trim()}/playwright`);
}
const { chromium, devices } = pw;
const URL_ = process.env.LAB_URL ?? "http://localhost:3123/";
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let server;
if (!process.env.LAB_URL) {
  server = spawn("npx", ["next", "start", "-p", "3123"], { stdio: "ignore", detached: true });
  for (let k = 0; ; k++) {
    if (await fetch(URL_).then((r) => r.ok, () => false)) break;
    if (k > 100) throw new Error("the server did not start");
    await new Promise((r) => setTimeout(r, 200));
  }
}

let failed = 0;
const check = (ok, what, info) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${info !== undefined && !ok ? " " + JSON.stringify(info) : ""}`);
};

// a deployed site may only be reachable through the proxy of the environment
const browser = await chromium.launch(process.env.LAB_URL && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {});

/** an experiment from its list: on a wide screen the cards stand in a fan, and one at the side comes forward first */
const choose = async (page, id) => {
  // on a busy machine the list may still be on its way: whether it is the fan with its dots is asked once it is there
  await page.locator(`[data-experiment="${id}"]`).first().waitFor();
  const at = page.locator(`[data-pick="${id}"]`);
  if (await at.count()) await at.click();
  await page.locator(`[data-experiment="${id}"]`).first().click();
};
/** a folded part of a page, opened by its line as a finger does it */
const openFold = async (page, sel) => {
  const f = page.locator(sel).first();
  await f.waitFor();
  if (!(await f.evaluate((d) => d.open))) await f.locator("summary").first().click();
};
/** the circuits of an experiment: they fill its page until one is chosen, and are folded away then */
const showCards = async (page) => {
  await page.locator("[data-card], [data-fold=circuits]").first().waitFor();
  if (!(await page.locator("[data-card]").count())) await openFold(page, "[data-fold=circuits]");
};
/** the condition holds now or within two seconds (pages of the workspace follow the pressed button) */
const soon = async (f, tries = 40) => {
  for (let k = 0; k < tries; k++) {
    if (await f()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};

const SCREEN = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { ...devices["iPhone 13"] },
  side: { ...devices["iPhone 13 landscape"] },
  small: { ...devices["iPhone SE"] },
  tablet: { viewport: { width: 820, height: 1106 }, hasTouch: true, isMobile: true },
};
/** a page past the intro, with every console problem collected */
async function open(kind, { enter = true, untold = false, prepare, to = "" } = {}) {
  const ctx = await browser.newContext(SCREEN[kind]);
  const page = await ctx.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(`exception: ${e.message}`));
  // a browser without a graphics card remarks on its own speed when it draws the parts: that is not the page's fault
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GL Driver Message .*GPU stall due to ReadPixels/.test(m.text()) && problems.push(`${m.type()}: ${m.text()}`));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  // the story of the mark begins by itself once on a device; only its own part (first.mjs) waits for that
  if (!untold) await page.addInitScript(() => localStorage.setItem("mosul-elab-story", "1"));
  if (enter)
    await page.addInitScript(() => {
      localStorage.setItem("mosul-elab-welcomed", "1");
      sessionStorage.setItem("mosul-elab-entered", "1");
    });
  await prepare?.(page, ctx);
  await page.goto(URL_ + to, { waitUntil: "load" });
  return { ctx, page, problems };
}
const ready = (page) => page.waitForFunction(() => window.__lab?.ui.getState().ready && window.__lab.sim.getState().version > 0, null, { timeout: 60000 });
const settled = (page) => page.waitForTimeout(60).then(() => page.waitForFunction(() => !window.__lab.sim.getState().busy, null, { timeout: 30000 }));
const lab = (page, f, a) => page.evaluate(f, a);

/** every step through the experiment panel: "Wire it for me", the list of what is to do, and what the instruments then say */
async function walk(kind, ids) {
  const { ctx, page, problems } = await open(kind);
  await ready(page);
  const exps = (await lab(page, () => window.__lab.EXPERIMENTS.map((e) => ({ id: e.id, n: e.steps.length })))).filter((e) => ids.includes(e.id));
  await lab(page, () => window.__lab.bench.getState().setPanel("experiment"));
  for (const { id, n } of exps) {
    const bad = [];
    for (let i = 0; i < n; i++) {
      await lab(page, ([id, i]) => {
        const { bench } = window.__lab;
        bench.getState().setExperiment(id);
        bench.getState().setWork(id, () => ({ stage: "prepare", circuit: null }));
      }, [id, i]);
      // open the card that holds the step, as a student does
      await showCards(page);
      await page.locator(`[data-card][data-steps~="${i}"]`).first().click();
      await lab(page, (i) => window.__lab.bench.getState().setStep(i), i);
      await page.locator('[data-stage="do"]').click();
      const v = await lab(page, () => window.__lab.sim.getState().version);
      await unfold(page);
      await wireIt(page);
      await page.waitForFunction((v) => window.__lab.sim.getState().version > v, v, { timeout: 5000 }).catch(() => {});
      await settled(page);
      // the last cord leads on to the readings; the list is one press back
      const on = await soon(async () => (await page.locator('[data-half="measure"]').count()) === 1);
      await page.locator('[data-stage="do"]').click();
      const ok = on && (await soon(async () => (await page.locator("[data-checklist]").getAttribute("data-left")) === "0"));
      const s = await lab(page, () => {
        const x = window.__lab.sim.getState();
        return { error: x.error, unsettled: x.unsettled, overload: x.readings.overload, stress: x.readings.stress.map((q) => q.id), ms: x.result?.stats.ms, wide: document.documentElement.scrollWidth > innerWidth };
      });
      if (!ok || s.error || s.unsettled || s.overload.length || s.stress.length || s.wide) bad.push({ step: i, check: ok, ...s });
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${kind}-${id}-${i}.png` });
    }
    check(!bad.length, `${kind}: ${id}, ${n} steps wired by "Wire it for me", ticked off by the list and simulated`, bad);
  }
  check(!problems.length, `${kind}: no console errors in ${ids.join(", ")}`, problems.slice(0, 5));
  await ctx.close();
}

const LAST = { desktop: "click", phone: "tap" };
/** on a phone an experiment that is being wired is one strip: open its page */
const unfold = async (page) => {
  await page.locator("[data-strip], aside").first().waitFor();
  if (await page.locator("[data-strip]").count()) await page.locator("[data-strip] [data-expand]").click();
  await page.locator("aside").first().waitFor();
};
/** the half of the page at the bench where readings are written down */
const toTables = async (page) => {
  if (await page.locator("[data-strip]").count()) await unfold(page);
  await page.locator('[data-stage="measure"]').click();
  await page.locator('[data-half="measure"]').waitFor();
};
/** the page at the bench, from whichever page a circuit opened at */
const toDo = async (page) => {
  await page.locator('[data-strip], [data-stage="do"]').first().waitFor();
  if (!(await page.locator("[data-strip]").count())) await page.locator('[data-stage="do"]').click();
  await unfold(page);
};
/** the last of the ways to be helped with a step */
const wireIt = async (page, act = "click") => {
  await page.locator("aside [data-help]")[act]();
  await page.locator("aside [data-autowire]")[act]();
};
/** the middle of an element, wherever it is on the bench */
/** the bench has come to rest, counted in frames that were really drawn: a busy machine may draw none for a while */
const rest = (page) => page.evaluate(async () => {
  const lit = document.querySelector("[data-bench] > .lit");
  for (let same = 0, was = ""; lit && same < 9; same = lit.style.transform === was ? same + 1 : 0) (was = lit.style.transform), await new Promise((r) => requestAnimationFrame(r));
});
const press = async (page, kind, sel) => {
  await rest(page);
  const r = await page.locator(sel).last().boundingBox();
  const p = [r.x + r.width / 2, r.y + r.height / 2];
  await (kind === "phone" ? page.touchscreen.tap(...p) : page.mouse.click(...p));
  await page.waitForTimeout(150);
};
const fits = (page, sel) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; }, sel);
/** buttons of a card that a finger could miss */
const narrow = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(`${sel} button, ${sel} select`)].map((e) => [e.textContent.trim() || e.ariaLabel, e.getBoundingClientRect()]).filter(([, r]) => r.width && (r.width < 43.5 || r.height < 43.5)).map(([t, r]) => `${t} ${Math.round(r.width)}×${Math.round(r.height)}`), sel);

/** a Fault Hunt from the first reading to the marks, and the student's own bench afterwards */
async function hunt(kind, lang) {
  const { ctx, page, problems } = await open(kind);
  const tag = `${kind}/${lang} hunt`;
  await ready(page);
  await lab(page, (l) => { const b = window.__lab.bench.getState(); b.setLang(l); b.addWire("tr:ps.p5", "tr:dvm.v"); b.setPanel("experiment"); }, lang);
  await page.locator("[data-open-hunt]")[LAST[kind]]();
  await page.waitForSelector("[data-hunt]");
  check((await page.locator("[data-hunt]").count()) >= 6, `${tag}: at least six challenges are offered`);
  const go = (sel) => page.locator(sel).first()[LAST[kind]]();
  await go('[data-hunt="gain"]');
  await page.waitForSelector('[data-hunt-tab="evidence"]');
  const shown = await lab(page, () => [(() => { const c = document.querySelector("[data-hunt-page]").cloneNode(true); c.querySelectorAll("svg").forEach((x) => x.remove()); return c.textContent; })(), window.__lab.ui.getState().veil, window.__lab.ui.getState().guide, document.querySelector("[data-cause]")]);
  check(shown[1] && !shown[2] && !shown[3] && !/C2/.test(shown[0] ?? ""), `${tag}: the first page names the symptom and not the fault`, shown);
  await lab(page, () => (window.__lab.ui.getState().setInsight(true), window.__lab.ui.getState().setSchematic(true)));
  await page.waitForTimeout(150);
  check(await lab(page, () => !document.querySelector("[data-analysis-dock]")), `${tag}: X-ray and schematic stay shut while the fault is hidden`);
  await lab(page, () => (window.__lab.ui.getState().setInsight(false), window.__lab.ui.getState().setSchematic(false)));
  await go('[data-hunt-tab="evidence"]');
  const rec = async (inst) => { await page.waitForFunction((i) => { const x = document.querySelector(`[data-now="${i}"] button`); return x && !x.disabled; }, inst); await page.waitForTimeout(150); await go(`[data-now="${inst}"] button`); };
  const leads = async (x) => { await lab(page, (x) => window.__lab.bench.setState((s) => ({ leads: { ...s.leads, ...x } })), x); await page.waitForTimeout(80); await settled(page); };
  await rec("ch2");
  await leads({ "dmm.v": "m:a.qc", "dmm.com": "m:a.tp3" });
  await rec("dmm");
  await leads({ "osc.ch1": "m:a.tp3" });
  await rec("ch1");
  check(await soon(async () => (await page.locator("[data-reading]").count()) === 3), `${tag}: three readings are kept as evidence`);
  const claim = async (where, what) => { await go('[data-hunt-tab="diagnose"]'); await page.waitForSelector("#hunt-where"); await page.selectOption("#hunt-where", where); await page.locator(`input[value="${what}"]`).check({ force: true }); await go("[data-hunt-page] button.btn-primary"); };
  await claim("m.R7", "open");
  await page.waitForSelector("[data-verdict-kind]");
  check((await page.getAttribute("[data-verdict-kind]", "data-verdict-kind")) !== "right", `${tag}: a wrong diagnosis is answered from the readings`);
  await claim("m.C2", "open");
  check(await soon(async () => (await page.getAttribute("[data-verdict-kind]", "data-verdict-kind").catch(() => "")) === "right"), `${tag}: the right one is accepted`, await page.getAttribute("[data-verdict-kind]", "data-verdict-kind").catch(() => null));
  // reload in the middle: the challenge and its evidence go on
  await page.reload();
  await ready(page);
  await lab(page, () => window.__lab.bench.getState().panel !== "hunt" && window.__lab.bench.getState().setPanel("hunt"));
  await page.waitForSelector('[data-hunt-tab="evidence"]');
  await go('[data-hunt-tab="evidence"]');
  check(await soon(async () => (await page.locator("[data-reading]").count()) === 3), `${tag}: a reload keeps the readings`);
  await go('[data-hunt-tab="repair"]');
  await page.waitForSelector("#hunt-swap");
  await page.selectOption("#hunt-swap", "m.C2");
  await page.locator("#hunt-swap >> xpath=../../button")[LAST[kind]]();
  await page.waitForTimeout(200);
  await page.locator("[data-hunt-page] button").filter({ hasText: /افحص|Check/ }).first()[LAST[kind]]();
  await page.waitForSelector("[data-repair]");
  await go('[data-hunt-tab="result"]');
  await go('[data-answer="0"]');
  await go("[data-finish]");
  await page.waitForSelector("[data-score]");
  const score = Number(await page.getAttribute("[data-score]", "data-score"));
  check(score > 50 && score < 100, `${tag}: the marks count the whole work, not the click (unmarked readings cost)`, score);
  check(/C2/.test(await page.locator("[data-cause]").textContent()), `${tag}: the cause is explained at the end`);
  if (kind === "phone") check(!(await narrow(page, "[data-hunt-page]")).length, `${tag}: every button is 44 px or more`, await narrow(page, "[data-hunt-page]"));
  await go("[data-point]");
  check(await soon(() => lab(page, () => window.__lab.live.getState().sel?.id === "m.C2" && !!document.querySelector("[data-analysis-dock]"))), `${tag}: the broken part is then shown in the schematic`);
  await lab(page, () => (window.__lab.ui.getState().setSchematic(false), window.__lab.bench.getState().setPanel("hunt")));
  await page.waitForSelector("[data-hunt-leave]");
  await go("[data-hunt-leave]");
  const own = () => lab(page, () => { const s = window.__lab.bench.getState(); return [s.wires.length, s.stash, s.hidden ?? null, window.__lab.ui.getState().veil]; });
  check(await soon(async () => JSON.stringify(await own()) === "[1,null,null,false]"), `${tag}: the student's own bench is back`, await own());
  // the solution on request, for every challenge, and its place on the bench
  if (kind === "desktop") {
    const bad = [];
    await lab(page, () => window.__lab.bench.getState().panel !== "hunt" && window.__lab.bench.getState().setPanel("hunt"));
    await page.waitForSelector("[data-hunt]");
    const ids = await page.locator("[data-hunt]").evaluateAll((l) => l.map((e) => e.dataset.hunt));
    for (const id of ids) {
      await go(`[data-hunt="${id}"]`);
      await go('[data-hunt-tab="result"]');
      await page.locator("[data-hunt-page] button").filter({ hasText: /Show the solution|solution/ }).first().click();
      await go("[data-reveal]");
      await page.waitForSelector("[data-cause]");
      const total = await lab(page, () => Number(document.querySelector("[data-score]")?.dataset.score ?? 0));
      await go("[data-point]");
      const seen = await soon(() => lab(page, () => (!!document.querySelector("[data-analysis-dock]") && !!window.__lab.live.getState().sel) || [...document.querySelectorAll("[data-ring]")].some((e) => e.style.opacity === "1")));
      if (!seen || total > 20) bad.push([id, seen, total]);
      await lab(page, () => (window.__lab.ui.getState().setSchematic(false), window.__lab.bench.getState().panel !== "hunt" && window.__lab.bench.getState().setPanel("hunt")));
      await go("[data-hunt-leave]");
      await lab(page, () => window.__lab.bench.getState().panel !== "hunt" && window.__lab.bench.getState().setPanel("hunt"));
      await page.waitForSelector("[data-hunt]");
    }
    check(ids.length >= 6 && !bad.length, `${tag}: all ${ids.length} show their solution and its place on request, without marks`, bad);
  }
  check(!problems.length, `${tag}: no console errors`, problems.slice(0, 5));
  await ctx.close();
}

/** "Guide me": what it says follows the bench, and grows only on request */
async function guide(kind, lang) {
  const { ctx, page, problems } = await open(kind);
  const tag = `${kind}/${lang} guide`;
  await ready(page);
  await lab(page, (l) => { const b = window.__lab.bench.getState(); b.setLang(l); }, lang);
  // Help stands beside More, or in it on a phone
  if (kind === "phone") await page.locator("[data-more]").tap();
  await page.locator('[data-tour="help"]')[LAST[kind]]();
  await page.locator("[data-guide]")[LAST[kind]]();
  await lab(page, () => window.__lab.bench.getState().setPanel("none"));
  const key = () => page.getAttribute("[data-issue]", "data-issue");
  const go = (sel) => page.locator(sel).first()[LAST[kind]]();
  const is = async (start) => { const ok = await soon(async () => ((await key()) ?? "").startsWith(start)); check(ok, `${tag}: ${start}`, await key()); };
  await page.waitForSelector("[data-issue]");
  await is("none");
  // an experiment comes with its board; another one is noticed
  await lab(page, () => (window.__lab.bench.getState().setExperiment("ex3"), window.__lab.bench.getState().setModule("kl23001")));
  await is("board/");
  await go("[data-guide-act]");
  await is("wire/tr:ac.a");
  const said = () => page.locator("[data-issue] p").count();
  const marks = () => lab(page, () => [!!window.__lab.ui.getState().mark?.pair, !!window.__lab.ui.getState().mark?.ghost]);
  check((await said()) === 1 && !(await marks())[0], `${tag}: the first hint points at nothing yet`, [await said(), await marks()]);
  await go("[data-guide-more]");
  check((await said()) === 2 && (await marks()).join() === "true,false", `${tag}: the second shows the sockets`, [await said(), await marks()]);
  await go("[data-guide-more]");
  check((await marks()).join() === "true,true" && (await page.locator("[data-ghost]").count()) > 0, `${tag}: the third shows the cord's way`);
  await page.waitForTimeout(500);
  const clear = await lab(page, () => window.__lab.ui.getState().mark.pair.map((j) => { const r = document.querySelector(`[data-jack="${j}"]`).getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && !e.closest(".glass"); }));
  check(clear.every(Boolean), `${tag}: both sockets are in view and not under a card`, clear);
  check(await fits(page, "[data-coach]"), `${tag}: the card is on the screen`);
  if (kind === "phone") check(!(await narrow(page, "[data-coach]")).length, `${tag}: every button is 44 px or more`, await narrow(page, "[data-coach]"));
  await go("[data-guide-act]");
  await is("wire/tr:ac.ct");
  check(await lab(page, () => window.__lab.bench.getState().wires[0].by === "app") && (await page.locator("[data-by-app]").count()) > 0, `${tag}: a cord it laid is marked as the app's`);
  await lab(page, () => window.__lab.bench.getState().addWire("tr:ac.a", "m:c.tp4"));
  await is("wrong/");
  await go("[data-guide-more]");
  await go("[data-guide-schematic]");
  check(await soon(() => lab(page, () => !!document.querySelector("[data-analysis-dock]") && !!window.__lab.live.getState().sel)), `${tag}: the place is shown in the schematic`);
  await lab(page, () => (window.__lab.ui.getState().setSchematic(false), window.__lab.live.getState().select(null)));
  await go("[data-guide-more]");
  await go("[data-guide-act]");
  await is("wire/");
  // "Wire it for me" beside the student's own work
  await lab(page, () => { const b = window.__lab.bench.getState(); b.addWire("tr:ps.p5", "tr:vr1.a"); b.setPanel("experiment"); b.setWork("ex3", () => ({ stage: "do" })); });
  // on a phone the guide's card stands in the place of the experiment's strip: closed for the page
  if (kind === "phone") await lab(page, () => window.__lab.ui.setState({ sheet: "half" }));
  await wireIt(page, LAST[kind]);
  await page.waitForSelector("[data-own]");
  const n = () => lab(page, () => window.__lab.bench.getState().wires.map((w) => `${w.a}>${w.b}`));
  const before = await n();
  check(before.includes("tr:ps.p5>tr:vr1.a"), `${tag}: "Wire it for me" asks before it touches the student's cord`);
  await go("[data-keep]");
  await page.waitForSelector("[data-shown]");
  const after = await n();
  check(before.every((w) => after.includes(w)) && after.length > before.length, `${tag}: it adds what is missing and keeps the rest`, [before, after]);
  await go("[data-shown] button");
  check((await n()).join() === before.join(), `${tag}: one Undo takes it all back`, await n());
  await wireIt(page, LAST[kind]);
  await go("[data-replace]");
  check(await soon(async () => !(await n()).includes("tr:ps.p5>tr:vr1.a")), `${tag}: Replace leaves only the step's wiring`);
  if (kind === "phone") await lab(page, () => window.__lab.bench.setState({ panel: "none" }));
  await settled(page);
  await is("cell/");
  await lab(page, () => window.__lab.bench.getState().setPower(false));
  await is("power");
  await page.locator("[data-coach] header button").last()[LAST[kind]]();
  check(await soon(() => lab(page, () => !document.querySelector("[data-coach], [data-ring], [data-guide-pair]"))), `${tag}: closed, it leaves nothing behind`);
  check(!problems.length, `${tag}: no console errors`, problems.slice(0, 5));
  await ctx.close();
}

/** the design page, from the list of the experiments */
async function toDesign(page) {
  await lab(page, () => (window.__lab.ui.setState({ expList: true }), window.__lab.bench.setState({ panel: "experiment" })));
  await page.locator("[data-design]").click();
}
/** the introduction: offered once, done by hand, left at any time, taken again */
async function tour(kind, lang) {
  const { ctx, page, problems } = await open(kind, { enter: false });
  const tag = `${kind}/${lang} tour`;
  await ready(page);
  await lab(page, (l) => { const b = window.__lab.bench.getState(); b.setLang(l); b.addWire("tr:ps.p5", "tr:vr2.a"); }, lang);
  const go = (sel) => page.locator(sel).first()[LAST[kind]]();
  await page.getByRole("button", { name: /ادخل|Enter/ }).first()[LAST[kind]]();
  await page.waitForSelector("[data-page-full=home] [data-tour-start]");
  await page.waitForTimeout(900); // the first page has gone
  check((await fits(page, "[data-tour-start]")) && (await page.locator("[data-progress]").first().getAttribute("data-progress")) === `0/${await lab(page, () => window.__lab.EXPERIMENTS.reduce((n, e) => n + window.__lab.circuitsOf(e).length, 0))}`, `${tag}: entering opens the first page, with the tour offered there`);
  await go("[data-tour-start]");
  const done = [];
  const step = async (id, act) => {
    await page.waitForSelector(`[data-tour-step="${id}"][data-done="false"]`);
    await page.waitForTimeout(800); // the view moves to the place
    const ok = await fits(page, "[data-coach]");
    await act();
    const did = await page.waitForSelector(`[data-tour-step="${id}"][data-done="true"]`, { timeout: 4000 }).then(() => true, () => false);
    done.push([id, did, ok]);
    await go("[data-tour-next]");
  };
  await step("move", async () => {
    if (kind === "phone") return page.touchscreen.tap(195, 200).then(() => page.touchscreen.tap(195, 200));
    await page.mouse.move(500, 300);
    await page.mouse.wheel(0, -500);
  });
  await step("cord", async () => { await press(page, kind, '[data-jack="tr:ps.p5"]'); await press(page, kind, '[data-jack="tr:vr1.a"]'); });
  await step("remove", async () => { await lab(page, () => window.__lab.bench.setState({ selectedWire: "T2" })); await page.waitForTimeout(150); await press(page, kind, "[data-del]"); });
  await step("meter", async () => { await press(page, kind, '[data-lead="dmm.v"]'); await press(page, kind, '[data-jack="tr:vr1.b"]'); });
  await step("knob", async () => { await press(page, kind, '[data-knob="vr1"]'); for (let k = 0; k < 12; k++) await page.keyboard.press("Tab"); await lab(page, () => window.__lab.bench.getState().setKnob("vr1", 0.8)); });
  await settled(page);
  const v = await lab(page, () => window.__lab.sim.getState().readings.dmm.value);
  check(Math.abs(v - 1) < 0.05, `${tag}: the practice circuit is a real one (0.2 × 5 V)`, v);
  await step("scope", () => press(page, kind, "[data-scope-screen]"));
  await step("trace", () => go("[data-tdiv] button"));
  await step("experiments", () => go('[data-tour="experiments"]'));
  await step("views", () => go('[data-tour="inside"]'));
  await step("saves", () => go('[data-tour="saves"]'));
  check(done.length === 10 && done.every((x) => x[1] && x[2]), `${tag}: every step is done by hand and seen by the card`, done);
  await go("[data-tour-end]");
  const own = () => lab(page, () => { const s = window.__lab.bench.getState(); return [s.stash, s.wires.map((w) => w.b), s.panel, window.__lab.ui.getState().mark]; });
  check(await soon(async () => JSON.stringify(await own()) === '[null,["tr:vr2.a"],"none",null]'), `${tag}: the student's own bench is back`, await own());
  await lab(page, () => window.__lab.bench.getState().setPanel("help"));
  await go("[data-tour-again]");
  await page.waitForSelector('[data-tour-step="move"]');
  await page.waitForTimeout(500); // the card has come in
  if (kind === "phone") check(!(await narrow(page, "[data-coach]")).length, `${tag}: every button is 44 px or more`, await narrow(page, "[data-coach]"));
  await page.reload();
  await ready(page);
  await page.waitForTimeout(500);
  check(JSON.stringify(await own()) === '[null,["tr:vr2.a"],"none",null]' && !(await page.locator("[data-coach]").count()), `${tag}: a reload in the middle gives the bench back and does not ask again`, await own());
  check(!problems.length, `${tag}: no console errors`, problems.slice(0, 5));
  await ctx.close();
}

/** tapping: the way a finger wires, measures and undoes */
async function hands(kind) {
  const { ctx, page, problems } = await open(kind);
  await ready(page);
  await lab(page, () => {
    const b = window.__lab.bench.getState();
    b.clearWires();
    b.setModule("breadboard");
    window.__lab.ui.getState().setPartsOpen(false);
  });
  const view = async (n) => (await lab(page, (n) => window.__lab.ui.getState().view(n), n), page.waitForTimeout(700));
  const tap = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    const p = [b.x + b.width / 2, b.y + b.height / 2];
    await (kind === "phone" ? page.touchscreen.tap(...p) : page.mouse.click(...p));
    await page.waitForTimeout(120);
  };
  const wires = () => lab(page, () => window.__lab.bench.getState().wires.map((w) => [w.a, w.b].sort().join()));
  await view("supplies");
  await tap('[data-jack="tr:ps.p12"]');
  await tap('[data-jack="tr:ps.p5"]');
  let w = await wires();
  check(w.length === 1 && w[0] === "tr:ps.p12,tr:ps.p5", `${kind}: two taps lay a cord`, w);
  await settled(page);
  check(await page.getByText(/حالة تحديد التيار|current limit/).first().isVisible(), `${kind}: tying +12 V to +5 V shows the current limit`);
  await page.locator('button[aria-label="تراجع"], button[title*="تراجع"]').first().click();
  check((await wires()).length === 0, `${kind}: undo removes it`);
  await settled(page);
  check((await lab(page, () => window.__lab.sim.getState().readings.overload.length)) === 0, `${kind}: and the overload is gone`);

  if (kind === "desktop") {
    // the line speaks while a cord is in the hand
    await lab(page, () => window.__lab.bench.getState().clickJack("tr:vr1.a"));
    const line = page.locator("[data-picked]");
    await line.waitFor();
    const over = await line.evaluate((e) => {
      const s = e.getBoundingClientRect();
      return [...document.querySelectorAll("button, select")].filter((b) => !e.contains(b)).filter((b) => { const r = b.getBoundingClientRect(); return r.width && r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top; }).length;
    });
    check(!over, "desktop: the status line covers no control", over);
    await lab(page, () => window.__lab.bench.getState().cancel());
  }

  // the multimeter's red lead alone reads nothing; with COM it reads the supply
  const lcd = (n) => page.evaluate((n) => window.__lab.sim.getState().readings[n].text, n);
  await lab(page, () => {
    const b = window.__lab.bench.getState();
    b.addWire("tr:ps.p12", "tr:vr2.a");
    b.addWire("tr:vr2.c", "tr:ps.gnd");
    b.setDmmMode("dcv");
    b.attachLead("dmm.v", "tr:ps.p12");
  });
  await settled(page);
  check((await lcd("dmm")) === "0.0", `${kind}: one lead reads zero`, await lcd("dmm"));
  await lab(page, () => window.__lab.bench.getState().attachLead("dmm.com", "tr:ps.gnd"));
  await settled(page);
  check((await lcd("dmm")) === "12.00", `${kind}: both leads read 12.00 V`, await lcd("dmm"));

  // the displays are drawn whole in both languages
  await view("dmms");
  for (const lang of ["ar", "en"]) {
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    await page.waitForTimeout(500);
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll("[data-lcd]")].flatMap((g) => {
        const v = g.ownerSVGElement.viewBox.baseVal;
        return [...g.querySelectorAll("text")].filter((t) => {
          const b = t.getBBox();
          return b.x < v.x - 1 || b.x + b.width > v.x + v.width + 1;
        }).map((t) => t.textContent);
      }),
    );
    const n = await page.locator("[data-lcd] text").count();
    check(n > 0 && !cut.length, `${kind} ${lang}: multimeter displays are not cut off`, { n, cut });
    check((await page.evaluate(() => document.documentElement.dir)) === (lang === "ar" ? "rtl" : "ltr"), `${kind} ${lang}: page direction`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${kind}-dmm-${lang}.png` });
  }

  // reload: the bench is as it was
  const before = await wires();
  await page.reload();
  await ready(page);
  check(JSON.stringify(await wires()) === JSON.stringify(before), `${kind}: the wiring survives a reload`);
  await settled(page);
  check((await lcd("dmm")) === "12.00", `${kind}: and so does the reading`);

  // tables, chart and saves in the panel
  await lab(page, () => {
    const b = window.__lab.bench.getState();
    b.setLang("en");
    // the experiment has a bench of its own: the 12 V circuit is laid on it too
    const { wires, leads } = b;
    b.setExperiment("ex1");
    window.__lab.bench.setState({ wires, leads });
    if (b.panel !== "experiment") b.setPanel("experiment");
  });
  await page.waitForTimeout(300);
  await showCards(page);
  await page.locator("[data-card]").first().click();
  await toDo(page);
  await toTables(page);
  const cells = page.locator("table input");
  for (const [k, v] of [[0, "0.5"], [1, "0.6"], [2, "0.7"]]) await cells.nth(k).fill(v);
  await cells.nth(0).focus();
  const chip = page.locator("button.chip").filter({ hasText: "DMM 1" });
  await chip.first().click();
  check((await cells.nth(0).inputValue()) === "12.00", `${kind}: a live reading drops into the table cell`, await cells.nth(0).inputValue());
  // values typed into the forward table are plotted
  await page.locator("[data-circuit]").selectOption("fwd");
  await page.locator("[data-skip]").click(); // it opens at its prediction
  await toTables(page);
  for (const [k, v] of [["0,0", "0.1"], ["0,1", "0.001"], ["1,0", "0.2"], ["1,1", "0.002"], ["2,0", "0.3"], ["2,1", "0.004"]]) await page.locator(`[data-cell="${k}"]`).first().fill(v);
  await page.locator('[data-stage="analyze"]').click();
  check(await soon(async () => (await page.locator("aside [data-chart] circle[data-point]").count()) > 0), `${kind}: the chart plots the typed values`);
  await lab(page, () => {
    const b = window.__lab.bench.getState();
    b.setPanel("none");
    b.setPanel("saves");
  });
  await page.locator('aside input[type="text"]').fill("browser test");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await lab(page, () => window.__lab.bench.getState().clearWires());
  await page.locator("aside").getByRole("button", { name: /^(Load|Open)/ }).first().click();
  check((await wires()).length === before.length, `${kind}: a named save restores the wiring`);

  // every panel is on the screen, and its close button works
  for (const lang of ["ar", "en"])
    for (const p of ["experiment", "scope", "saves", "help"]) {
      await lab(page, ([l, p]) => {
        const b = window.__lab.bench.getState();
        b.setLang(l);
        b.setPanel("none");
        b.setPanel(p);
      }, [lang, p]);
      await page.locator("aside").first().waitFor();
      await lab(page, () => Promise.all(document.querySelector("aside").getAnimations().map((x) => x.finished.catch(() => {})))); // it has slid in
      const box = await page.locator("aside").first().boundingBox();
      const v = page.viewportSize();
      check(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= v.width + 1 && box.y + box.height <= v.height + 1, `${kind} ${lang}: the ${p} panel fits the screen`, box);
      await page.locator("aside").first().getByRole("button", { name: /^(إغلاق|Close)$/ }).first().click({ timeout: 3000 }).catch(() => {});
      check((await lab(page, () => window.__lab.bench.getState().panel)) === "none", `${kind} ${lang}: and closes`);
    }

  // a knob's sheet is centred, and a message does not cover it
  for (const lang of ["ar", "en"]) {
    await lab(page, (l) => {
      const b = window.__lab.bench.getState();
      b.setLang(l);
      b.setPanel("none");
      window.__lab.ui.getState().setCtrl("vr1");
      b.notify("A long message about something that has just happened on the bench");
    }, lang);
    await page.waitForTimeout(400);
    const a = await page.locator(".sheet-in").first().boundingBox(),
      m = await page.getByRole("status").last().boundingBox(),
      v = page.viewportSize();
    check(Math.abs(a.x + a.width / 2 - v.width / 2) < 3, `${kind} ${lang}: the knob sheet is centred`, a);
    check(m.y + m.height <= a.y && m.x >= 0 && m.x + m.width <= v.width, `${kind} ${lang}: a message stays clear of it`, { a, m });
    await lab(page, () => window.__lab.ui.getState().setCtrl(null));
  }

  // main controls are big enough for a finger
  if (kind === "phone") {
    for (const p of ["none", "experiment", "scope", "saves", "help"]) {
      await lab(page, (p) => {
        const b = window.__lab.bench.getState();
        b.setPanel("none");
        if (p !== "none") b.setPanel(p);
      }, p);
      await page.waitForTimeout(350);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll("button, input:not([type=file]), select, a[href]")].flatMap((e) => {
          const r = e.getBoundingClientRect();
          if (!r.width || getComputedStyle(e).visibility === "hidden") return [];
          // a larger invisible hit area counts
          const a = getComputedStyle(e, "::after");
          const grow = a.content !== "none" && a.position === "absolute" ? Math.max(0, -parseFloat(a.top) || 0) : 0;
          const growX = a.content !== "none" && a.position === "absolute" ? Math.max(0, -parseFloat(a.left) || 0) : 0;
          return r.width + 2 * growX < 43.5 || r.height + 2 * grow < 43.5 ? [`${(e.getAttribute("aria-label") || e.textContent || e.type).trim().slice(0, 18)} ${r.width.toFixed(0)}×${r.height.toFixed(0)}`] : [];
        }),
      );
      check(!small.length, `phone: controls at least 44 px (panel ${p})`, [...new Set(small)].slice(0, 12));
      const unnamed = await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.offsetParent && !(b.getAttribute("aria-label") || b.title || b.textContent.trim())).length);
      check(!unnamed, `phone: every button has a name (panel ${p})`, unnamed);
    }
  }
  check(!problems.length, `${kind}: no console errors while wiring by hand`, problems.slice(0, 5));
  await ctx.close();
}

/** what happens when something breaks */
async function trouble() {
  // the simulator cannot be loaded
  {
    const { ctx, page } = await open("phone", {
      prepare: (p) => p.addInitScript(() => {
        const W = window.Worker;
        window.Worker = class { constructor(...a) { if (!window.__heal) { setTimeout(() => this.onerror?.(new ErrorEvent("error", { message: "load failed" })), 20); this.postMessage = () => {}; this.terminate = () => {}; } else return new W(...a); } };
      }),
    });
    await page.waitForFunction(() => window.__lab?.sim.getState().error === "crash", null, { timeout: 30000 });
    await page.waitForFunction(() => window.__lab.ui.getState().ready, null, { timeout: 30000 });
    check(await page.getByRole("alert").first().isVisible(), "simulator not loading: explained on a phone");
    check((await lab(page, () => window.__lab.sim.getState().readings.dmm.text)) === "----", "simulator not loading: no readings");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/failure.png` });
    await lab(page, () => { window.__heal = true; });
    await page.getByRole("alert").getByRole("button").click();
    await page.waitForFunction(() => window.__lab.sim.getState().error === null && window.__lab.sim.getState().version > 0 && window.__lab.sim.getState().result, null, { timeout: 15000 }).then(() => check(true, "simulator not loading: Try again recovers"), () => check(false, "simulator not loading: Try again recovers"));
    await ctx.close();
  }
  // damaged browser storage
  for (const [name, value] of [["unreadable", "{oops"], ["wrong shapes", JSON.stringify({ version: 5, state: { moduleId: "gone", saves: [{ id: 1 }, null], knobs: null, leads: null } })], ["wrong work", JSON.stringify({ version: 6, state: { work: { ex1: { stage: "x", predictions: 5, waves: [1], setups: { a: null } }, ex2: 7 }, student: [], results: { ex1: 4 }, resultSources: "no" } })]]) {
    const { ctx, page, problems } = await open("desktop", { prepare: (p) => p.addInitScript((v) => { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.setItem("mosul-elab-bench-v2", v); } }, value) });
    const ok = await ready(page).then(() => true, () => false);
    await lab(page, () => window.__lab?.bench.getState().setPanel("saves")).catch(() => {});
    await page.waitForTimeout(300);
    check(ok && !problems.some((p) => p.startsWith("exception")), `browser storage ${name}: the lab still opens`, problems.slice(0, 3));
    await ctx.close();
  }
}

/** the schematic, the X-ray and the currents beside the bench: they follow the wiring and agree with the instruments */
async function views(kind, lang) {
  const { ctx, page, problems } = await open(kind);
  const say = `${kind}/${lang}`;
  await ready(page);
  await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
  const T = (en, ar) => (lang === "en" ? en : ar);
  const press = (en, ar) => page.locator("[data-analysis-dock]").getByRole("button", { name: T(en, ar), exact: true }).first().click();
  const step = async (id, i) => {
    const v = await lab(page, () => window.__lab.sim.getState().version);
    await lab(page, ([id, i]) => {
      const e = window.__lab.EXPERIMENTS.find((x) => x.id === id);
      window.__lab.bench.getState().clearWires();
      window.__lab.applyStep(e.steps[i].module ?? e.module, e.steps[i]);
    }, [id, i]);
    await page.waitForFunction((v) => window.__lab.sim.getState().version > v, v, { timeout: 5000 }).catch(() => {});
    await settled(page);
  };
  const tapAt = (p) => (kind === "phone" ? page.touchscreen.tap(...p) : page.mouse.click(...p));
  const label = (text) => lab(page, (t) => {
    const e = [...document.querySelectorAll("[data-schematic] text")].find((x) => x.textContent.startsWith(t));
    const r = e?.getBoundingClientRect();
    return r && [r.left, r.right, r.top + r.height / 2];
  }, text);
  const number = (s) => { const m = /(-|−)?([\d.]+)\s*(µ|m|k)?/.exec(s); return m && (m[1] ? -1 : 1) * +m[2] * ({ µ: 1e-6, m: 1e-3, k: 1e3 }[m[3]] ?? 1); };

  await step("ex2", 2);
  check((await page.locator("[data-live2d], [data-analysis-dock]").count()) === 0, `${say}: with the views off the bench looks as ever`);
  await page.locator("[data-inside]").click();
  await page.locator("[data-schematic] svg").waitFor();
  await page.waitForTimeout(500);
  // the bench has made room for it, once: a change of the bars afterwards does not move it for the same sheet again
  const stood = await page.locator('[data-jack="m:b.tp1"]').boundingBox();
  await page.evaluate(() => document.documentElement.style.setProperty("--nudge", "1px"));
  await page.waitForTimeout(500);
  const stands = await page.locator('[data-jack="m:b.tp1"]').boundingBox();
  check(stood.y > 0 && Math.abs(stands.y - stood.y) < 2 && Math.abs(stands.x - stood.x) < 2, `${say}: the board stays in view above or beside the schematic`, { stood, stands });

  // a component chosen in the schematic is chosen everywhere
  const r3 = await label("R3");
  await tapAt([r3[1] + 14, r3[2]]);
  await page.waitForTimeout(150);
  check((await lab(page, () => window.__lab.live.getState().sel?.id)) === "m.R3" && (await page.locator("[data-inspector]").textContent()).includes("R3") && (await page.locator("[data-live2d] circle").count()) > 0, `${say}: R3 tapped in the schematic is read, and marked on the bench`);
  await page.waitForTimeout(300);
  // and the way from it to another part
  await press("Path to…", "المسار إلى…");
  const fg = await label("FG");
  await tapAt([fg[1] + 12, fg[2]]);
  await page.waitForTimeout(150);
  const way = await page.locator("[data-inspector] [role=status]").textContent();
  check(way.includes("CR9"), `${say}: the path from R3 to the generator runs through CR9`, way);
  await lab(page, () => window.__lab.live.getState().select(null));

  // the same from the bench, with the Inspect tool: it reads and does not wire
  await press("Inspect", "فحص");
  const j = await page.locator('[data-jack="m:b.tp1"]').boundingBox();
  await tapAt([j.x + j.width / 2, j.y + j.height / 2]);
  await page.waitForTimeout(150);
  const after = await lab(page, () => ({ sel: window.__lab.live.getState().sel, pending: window.__lab.bench.getState().pending, n: window.__lab.bench.getState().wires.length }));
  check(after.sel?.jack === "m:b.tp1" && !after.pending && after.n === 3, `${say}: Inspect reads a socket of the bench without wiring it`, after);
  await press("Inspect", "فحص");
  await lab(page, () => window.__lab.bench.getState().selectWire(window.__lab.bench.getState().wires[0].id));
  check((await lab(page, () => window.__lab.live.getState().sel?.kind)) === "wire", `${say}: a cord selected on the bench is selected in the schematic`);
  await lab(page, () => window.__lab.live.getState().select(null));

  // one switch: voltages or currents, on the drawing and on the bench
  const by = () => lab(page, () => { const u = window.__lab.ui.getState(); return [u.insight, u.flow, document.querySelectorAll("[data-colours] [aria-checked=true]").length].join(); });
  check((await by()) === "true,false,1", `${say}: the view opens coloured by voltage`, await by());
  await page.getByRole("radio", { name: T("Current", "التيار"), exact: true }).click();
  check((await by()) === "false,true,1", `${say}: one press colours it by current instead`, await by());
  // currents: RMS first, without direction; then the mean, with it
  await page.waitForTimeout(200);
  check((await page.locator("[data-flow]").count()) === 0 && (await page.getByRole("radio", { name: "RMS" }).getAttribute("aria-checked")) === "true", `${say}: a varying circuit starts with RMS, which shows no direction`);
  await page.getByRole("radio", { name: T("DC mean", "المتوسط DC") }).click();
  await page.waitForTimeout(400);
  const o1 = await lab(page, () => document.querySelector("[data-flow]")?.style.strokeDashoffset);
  await page.waitForTimeout(400);
  check(!!o1 && o1 !== (await lab(page, () => document.querySelector("[data-flow]")?.style.strokeDashoffset)), `${say}: the mean has a direction, and its arrows run`);
  await page.getByRole("radio", { name: T("Instant", "لحظي") }).click();
  const p1 = await lab(page, () => window.__lab.live.getState().phase);
  await page.waitForTimeout(400);
  check(p1 !== (await lab(page, () => window.__lab.live.getState().phase)) && (await page.getByText("×4,000").count()) > 0, `${say}: the slowed-down instant runs, 4000 times slower than the 1 kHz circuit`);
  await page.getByRole("button", { name: T("Run or pause the slow motion", "تشغيل الحركة البطيئة أو إيقافها") }).click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/views-${kind}-${lang}.png` });

  // the numbers are the instruments' own
  await page.getByRole("radio", { name: T("DC mean", "المتوسط DC") }).click();
  await step("ex5", 1);
  await page.waitForTimeout(300);
  const said = await lab(page, () => {
    const texts = [...document.querySelectorAll("[data-schematic] text")].map((t) => t.textContent);
    const r = window.__lab.sim.getState().readings;
    return { texts, dmm1: `${r.dmm.text} ${r.dmm.unit}`, dmm2: `${r.dmm2.text} ${r.dmm2.unit}`, dvm: r.dvmV ?? null };
  });
  const amps = said.texts.filter((t) => /\dA?\s*[µm]?A$/.test(t.trim())).map(number).filter(Boolean).map(Math.abs);
  const same = (x) => amps.some((a) => Math.abs(a - Math.abs(x)) < Math.abs(x) * 0.02);
  check(same(number(said.dmm1)) && same(number(said.dmm2)), `${say}: the currents drawn are those the two multimeters show (${said.dmm1}, ${said.dmm2})`, said);

  // nothing old stays: a cord out, another board
  const cords = () => lab(page, () => ({ drawn: window.__lab.bench.getState().wires.length, txt: document.querySelector("[data-schematic]").textContent }));
  await lab(page, () => window.__lab.live.getState().select({ kind: "wire", id: window.__lab.bench.getState().wires[0].id }));
  await lab(page, () => window.__lab.bench.getState().removeWire(window.__lab.bench.getState().wires[0].id));
  await settled(page);
  check((await lab(page, () => window.__lab.live.getState().sel)) === null, `${say}: a removed cord is no longer selected`);
  await lab(page, () => window.__lab.bench.getState().setModule("kl23001"));
  await settled(page);
  await page.waitForTimeout(200);
  const t = await cords();
  check(!t.txt.includes("VR4") || !t.txt.includes("Q1"), `${say}: another board leaves nothing of the last circuit`, t);

  // every step: it opens, it fits, its buttons are named and large enough for a finger
  await page.getByRole("radio", { name: T("Voltage", "الجهد"), exact: true }).click();
  const bad = [];
  const steps = await lab(page, () => window.__lab.EXPERIMENTS.flatMap((e) => e.steps.map((_, i) => [e.id, i])));
  for (const [id, i] of steps.filter((_, k) => k % 3 === (lang === "en" ? 0 : 1))) {
    await step(id, i);
    // the drawing follows just after the solution: until it names the circuit now on the bench it is the one before
    await soon(() => lab(page, () => document.querySelector("[data-analysis-dock]").dataset.circuit === window.__lab.circuit()), 200);
    const s = await lab(page, (phone) => {
      const d = document.querySelector("[data-analysis-dock]"),
        r = d.getBoundingClientRect();
      const texts = [...d.querySelectorAll("[data-schematic] text")].map((t) => t.textContent);
      return {
        out: r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth,
        nan: texts.some((t) => /NaN|undefined|Infinity/.test(t)),
        volts: texts.some((t) => /\d m?V$/.test(t.trim())) || texts.some((t) => /float|عائم/.test(t)),
        names: [...d.querySelectorAll("button")].filter((b) => !(b.getAttribute("aria-label") || b.textContent.trim())).length,
        small: phone ? [...d.querySelectorAll("button:not([role=radio])")].filter((b) => b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5).map((b) => b.getAttribute("aria-label") || b.textContent) : [],
        hidden: /Calculating|جارٍ/.test(d.textContent),
      };
    }, kind === "phone");
    if (s.out || s.nan || !s.volts || s.names || s.small.length || s.hidden) bad.push({ id, i, ...s });
  }
  check(!bad.length, `${say}: a third of the steps drawn with their values, inside the screen, buttons named and large enough`, bad.slice(0, 4));

  // the same values as tables
  await press("Table", "الجدول");
  check((await page.locator("[data-analysis-table] tbody tr").count()) > 3, `${say}: the table lists the same points and components`);
  await press("Close", "إغلاق");
  await page.waitForTimeout(100);
  check((await page.locator("[data-live2d], [data-analysis-dock]").count()) === 0, `${say}: closing brings back the ordinary bench`);
  check(!problems.length, `${say}: no console errors with the views`, problems.slice(0, 5));
  await ctx.close();
}

/**
 * What the page of the instruments used to hold, where it is now: the meter's function and the generator's exact
 * values at the control on the bench, the fuse in its message, the lab mode in the menu, heat beside voltage and
 * current; and what the oscilloscope says when it has nothing to measure.
 */
async function instruments(kind, lang) {
  const { ctx, page, problems } = await open(kind);
  const say = `${kind}/${lang}`;
  const T = (en, ar) => (lang === "en" ? en : ar);
  await ready(page);
  const fresh = (mod) => lab(page, ([l, mod]) => {
    const b = window.__lab.bench.getState();
    b.setLang(l), b.setPanel("none"), b.clearWires(), b.setModule(mod), b.setLabMode("teach");
    for (const k of ["dmm.v", "dmm.com"]) b.attachLead(k, null);
    window.__lab.ui.getState().setPartsOpen(false);
  }, [lang, mod]);
  const until = (f, a) => page.waitForFunction(f, a, { timeout: 15000 }).then(() => true, () => false);
  /** the sheet of one control, as a tap on it opens it */
  const control = (id) => lab(page, (id) => window.__lab.ui.getState().setCtrl(id), id);

  // no page of the instruments, and no line of readings over the bench: the instruments themselves are read
  await fresh("kl23001");
  await settled(page);
  check((await page.locator("[data-readings], button.lcd, [data-instruments]").count()) === 0, `${say}: no line of readings and no key to a page of instruments`);
  await page.evaluate(() => (location.hash = "#/instruments"));
  await page.waitForTimeout(300);
  check((await lab(page, () => window.__lab.bench.getState().panel)) !== "dmm" && (await page.locator("#instruments, [data-meter]").count()) === 0, `${say}: an old address of that page leads to nothing broken`);
  await fresh("kl23001");

  // an ammeter across a supply: the supply limits, the fuse blows, the guide explains it, a new one is put in
  await control("dial:dmm");
  await page.locator("[data-knob-sheet] [data-function=dca]").click();
  check((await lab(page, () => window.__lab.bench.getState().dmmMode)) === "dca", `${say}: the function of the meter is set at its dial`);
  await control(null);
  await lab(page, () => {
    const b = window.__lab.bench.getState();
    b.attachLead("dmm.v", "tr:ps.p12"), b.attachLead("dmm.com", "tr:ps.gnd");
  });
  check(await until(() => window.__lab.bench.getState().fuses.includes("dmm")), `${say}: an ammeter across a supply blows its fuse`);
  await page.locator('[data-alert="fuse"]').waitFor({ timeout: 5000 }).catch(() => {});
  await settled(page);
  check((await lab(page, () => window.__lab.sim.getState().readings.dmm.text)) === "0.0" && (await page.locator('[data-alert="fuse"]').count()) === 1, `${say}: then it reads nothing, and a message says why`);
  await lab(page, () => window.__lab.ui.getState().setGuide(true));
  await page.locator('[data-guide-card="fuse/dmm"], [data-issue="fuse/dmm"], [data-guide-more], [data-guide-act]').first().waitFor({ timeout: 5000 }).catch(() => {});
  for (let k = 0; k < 4 && !(await page.locator("[data-guide-act=fuse]").count()) && (await page.locator("[data-guide-more]").count()); k++) await page.locator("[data-guide-more]").click();
  check((await page.locator("[data-guide-act=fuse]").count()) === 1, `${say}: the guide explains it and offers a new one`);
  await lab(page, () => (window.__lab.ui.getState().setGuide(false), window.__lab.bench.getState().attachLead("dmm.v", null)));
  await page.locator('[data-alert="fuse"]').getByRole("button", { name: T("Replace", "استبدال") }).click();
  check((await lab(page, () => window.__lab.bench.getState().fuses.length)) === 0 && (await soon(async () => (await page.locator('[data-alert="fuse"]').count()) === 0)), `${say}: the fuse is replaced from its message`);

  // a short circuit: the message names the source, and leads to the guide
  await lab(page, () => window.__lab.bench.getState().addWire("tr:ps.p5", "tr:ps.gnd"));
  await until(() => document.querySelector('[data-alert="overload"]'));
  check((await lab(page, () => window.__lab.sim.getState().readings.overload.join())) === "src.ps.p5" && /\+5V/.test(await page.locator("[data-alert=overload]").innerText()), `${say}: only the shorted supply is in current limit, and is named`, await page.locator('[data-alert="overload"]').innerText());
  await page.locator('[data-alert="overload"]').click();
  check(await soon(() => lab(page, () => window.__lab.ui.getState().guide === true)), `${say}: the message leads to the guide`);
  await lab(page, () => (window.__lab.ui.getState().setGuide(false), window.__lab.bench.getState().clearWires()));

  // the generator and the variable supply set in numbers, at their knobs
  for (const [id, x, off] of [["fg.freq", 2500, 5], ["fg.amp", 6, 0.05], ["adj.v", 9, 0.05]]) {
    await control(id);
    const field = page.locator(`[data-exact="${id}"]`);
    await field.fill(String(x));
    await page.locator("[data-knob-sheet]").getByRole("button", { name: T("Set exactly", "ضبط دقيق") }).click();
    await page.waitForTimeout(120);
    check(Math.abs(+(await field.inputValue()) - x) < off, `${say}: ${id} takes an exact value`, await field.inputValue());
  }
  await control(null);

  // Real Lab: the wiring and the recorded result stay, the reading gets its limit
  await lab(page, () => {
    const b = window.__lab.bench.getState();
    b.setExperiment("ex1"), b.setCell("ex1", window.__lab.EXPERIMENTS[0].tables[0].id, 0, 0, "0.5");
    b.setDmmMode("dcv"), b.attachLead("dmm.v", "tr:ps.p12"), b.attachLead("dmm.com", "tr:ps.gnd");
  });
  await settled(page);
  const kept = () => lab(page, () => { const b = window.__lab.bench.getState(); return JSON.stringify([b.wires, b.leads, b.knobs, b.results]); });
  const before = await kept();
  await page.locator("[data-more]").first().click();
  check((await page.locator("[data-lab-mode] [role=radio]").count()) === 2 && (await page.locator("[data-effects]").count()) === 0, `${say}: the menu holds the two lab modes, without a page about them`);
  await page.locator('[data-mode="real"]').click();
  await page.keyboard.press("Escape");
  await settled(page);
  check((await kept()) === before, `${say}: changing the mode leaves wiring, settings and results alone`);
  await until(() => window.__lab.sim.getState().readings.dmm.limit?.abs > 0 && window.__lab.sim.getState().readings.dmm.value !== 12);
  const real = await lab(page, () => { const r = window.__lab.sim.getState().readings.dmm; return { v: r.value, exact: r.exact, lim: r.limit.abs }; });
  check(real.v !== 12 && Math.abs(real.v - real.exact) <= real.lim && Math.abs(real.exact - 12) <= 0.24, `${say}: 12 V is read within the supply's and the meter's limits`, real);
  await lab(page, () => {
    const b = window.__lab.bench.getState();
    b.setCell("ex1", window.__lab.EXPERIMENTS[0].tables[0].id, 0, 1, "0.6");
    b.setPanel("experiment");
  });
  await showCards(page);
  await page.locator("[data-card]").first().click();
  await toDo(page);
  await toTables(page);
  check(await soon(async () => (await page.locator('[data-taken="real"]').count()) === 1), `${say}: of two results only the one taken in Real Lab mode is marked`, await page.locator('[data-taken="real"]').count());

  // the oscilloscope with nothing to measure, and with a level that is never reached
  await lab(page, () => {
    const b = window.__lab.bench.getState();
    b.setLabMode("teach"), b.setPanel("none");
    const e = window.__lab.EXPERIMENTS.find((x) => x.id === "ex2");
    window.__lab.applyStep(e.module, e.steps[2]);
    b.attachLead("osc.ch2", null);
    b.setPanel("scope");
  });
  await settled(page);
  const notes = () => page.locator("[data-scope-notes]").textContent({ timeout: 3000 }).catch(() => "");
  check(/CH2/.test(await notes()) && !/CH1/.test(await notes()), `${say}: the scope says that CH2 is not connected`, await notes());
  await lab(page, () => window.__lab.bench.getState().setScope((s) => ({ ...s, trig: { ...s.trig, src: 0, mode: "normal", level: 19 } })));
  await page.waitForTimeout(200);
  check(/trigger|القدح/.test(await notes()), `${say}: and that it waits for a trigger`, await notes());
  await page.getByRole("combobox", { name: /CH1: (Probe|المجس)/ }).selectOption("10");
  await settled(page);
  check(await soon(() => lab(page, () => window.__lab.sim.getState().built.circuit.elements.find((e) => e.id === "osc.r1").r === 1e7)), `${say}: a 10X probe is a 10 MΩ load`);

  // a part far above its rating: it warms up, is announced, fails, and is replaced
  await fresh("breadboard");
  await lab(page, () => {
    const L = window.__lab;
    L.bench.setState({ customParts: [{ id: "R9", kind: "R", value: 100, label: "R9", pins: ["bb.b5", "bb.b12"], gpins: ["m:bb.b5", "m:bb.b12"] }] });
    L.bench.getState().addWire("tr:ps.p12", "m:bb.a5"), L.bench.getState().addWire("m:bb.a12", "tr:ps.gnd");
  });
  check(await until(() => document.querySelector('[data-alert="hot"]')), `${say}: an overloaded resistor is announced`);
  check(/×5/.test(await page.locator('[data-alert="hot"]').textContent().catch(() => "")), `${say}: with the speed of the thermal time`);
  await page.locator('[data-alert="hot"]').click({ timeout: 3000 }).catch(() => {});
  check(await until(() => document.querySelector('[data-heat="u.R9"][data-level="failed"]')), `${say}: it fails, as the heat page shows`);
  await page.locator('[data-heat="u.R9"]').getByRole("button").click();
  await lab(page, () => window.__lab.bench.getState().setPower(false));
  await page.waitForTimeout(400);
  const now = await lab(page, () => ({ damaged: window.__lab.bench.getState().damaged, h: window.__lab.heat.getState().h["u.R9"] ?? 0 }));
  check(!now.damaged.length && now.h < 0.7, `${say}: a new part is whole and cool`, now);
  await lab(page, () => window.__lab.bench.getState().setPower(true));

  // heat stands beside voltage and current, and the sheets of the controls fit: names, large controls, real numbers
  await lab(page, () => window.__lab.ui.getState().setHeat(true));
  await page.locator("[data-heat-list]").waitFor({ timeout: 5000 }).catch(() => {});
  check((await page.locator('[data-colours] [data-colour="heat"], [data-colours] button').count()) >= 3, `${say}: heat is chosen beside voltage and current`);
  for (const [name, at, on] of [["heat", "[data-analysis-dock]", null], ["meter's dial", "[data-knob-sheet]", "dial:dmm"], ["frequency", "[data-knob-sheet]", "fg.freq"]]) {
    if (on) await lab(page, () => window.__lab.ui.getState().setHeat(false));
    await control(on);
    await page.waitForTimeout(450);
    const s = await lab(page, (at) => {
      const a = document.querySelector(at), r = a.getBoundingClientRect();
      const c = [...a.querySelectorAll("button, input, select")].filter((e) => e.offsetWidth);
      return {
        out: r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || a.scrollWidth > a.clientWidth + 1,
        nan: /NaN|undefined|Infinity/.test(a.textContent),
        unnamed: c.filter((e) => e.tagName === "BUTTON" && !(e.getAttribute("aria-label") || e.textContent.trim())).length,
        small: c.filter((e) => { const q = (e.closest("label") ?? e).getBoundingClientRect(); return e.type !== "range" && (q.height < 43.5 || q.width < 40); }).map((e) => e.getAttribute("aria-label") || e.textContent || e.type),
      };
    }, at);
    check(!s.out && !s.nan && !s.unnamed && (kind !== "phone" || !s.small.length), `${say}: the ${name} fits, with named controls`, s);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/inst-${name.split(" ")[0]}-${kind}-${lang}.png` });
  }
  check(!problems.length, `${say}: no console errors with the instruments`, problems.slice(0, 5));
  await ctx.close();
}

/** one experiment from its goal to its end, as a student does it, with a reload and the saves on the way */
async function workspace(kind, lang) {
  const ar = lang === "ar", say = `${kind} ${lang}`;
  const T = (en, a) => (ar ? a : en);
  const { ctx, page, problems } = await open(kind);
  await ready(page);
  await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
  const work = () => lab(page, () => window.__lab.bench.getState().work.ex2);
  const stage = async (s) => (await page.locator(`[data-stage="${s}"]`).click(), page.locator(`[data-page="${s}"]`).waitFor());
  const press = (en, a) => page.locator("aside").getByRole("button", { name: T(en, a) }).first().click();
  /** the panel stays on the screen, with named and large controls and real numbers */
  const sound = async (what) => {
    await page.locator("aside").first().waitFor();
    await page.waitForTimeout(250);
    // on a busy machine the panel, or the page in it, may still be moving into its place
    await lab(page, () => Promise.all(document.querySelector("aside").getAnimations({ subtree: true }).filter((x) => x.effect.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => {}))));
    await page.waitForFunction(() => { const r = document.querySelector("aside").getBoundingClientRect(), now = [r.left, r.right, r.bottom].join(); const same = window.__aside === now; window.__aside = now; return same; }, null, { polling: 90 });
    const s = await lab(page, () => {
      const a = document.querySelector("aside"), r = a.getBoundingClientRect(), body = a.querySelector(".overflow-y-auto");
      const stages = [...document.querySelectorAll("[data-stages] button")];
      const c = [...new Set([...a.querySelectorAll("button, input:not([type=file]), select, textarea, summary"), ...stages])].filter((e) => e.getClientRects().length);
      const name = (e) => (e.getAttribute("aria-label") || e.labels?.[0]?.textContent || e.textContent || "").trim();
      const tabs = stages.map((e) => { const q = document.createRange(); q.selectNodeContents(e); return q.getBoundingClientRect(); }).sort((x, y) => x.left - y.left);
      return {
        out: r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || body.scrollWidth > body.clientWidth + 1,
        at: [r.left, r.right, r.bottom, body.scrollWidth, body.clientWidth].map(Math.round),
        nan: /NaN|undefined|Infinity|\[object/.test(a.textContent),
        raw: /[A-Za-z]_\{?[A-Za-z]/.test(body.innerText) ? body.innerText.match(/.{0,20}[A-Za-z]_\{?[A-Za-z].{0,10}/)[0] : "",
        unnamed: c.filter((e) => !name(e)).map((e) => e.outerHTML.slice(0, 90)),
        small: c.filter((e) => { const q = (e.closest("label") ?? e).getBoundingClientRect(); return q.height < 43.5 || q.width < 43.5; }).map(name),
        tabs: tabs.some((q, i) => i && q.left < tabs[i - 1].right + 2),
      };
    });
    check(!s.out && !s.nan && !s.raw && !s.unnamed.length && !s.tabs && (kind !== "phone" || !s.small.length), `${say}: ${what} fits, with named controls`, s);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/work-${what}-${kind}-${lang}.png` });
  };

  // goal
  await lab(page, () => window.__lab.bench.getState().panel !== "experiment" && window.__lab.bench.getState().setPanel("experiment"));
  await choose(page, "ex2");
  await page.locator('[data-page="prepare"]').waitFor();
  await sound("prepare");
  await showCards(page);
  check(await soon(async () => (await page.locator("[data-card]").count()) === 19 && (await page.locator('[data-progress="none"]').count()) === 19), `${say}: 19 circuits, none begun`);
  await stage("analyze");
  check((await page.locator("[data-finish]").isDisabled()) && (await page.locator("[data-open-items] button").count()) > 19, `${say}: an experiment that was only opened cannot be finished`);

  // predict
  await stage("prepare");
  await showCards(page);
  await page.locator('[data-card="s-a"]').click();
  await page.locator("[data-predict-now]").waitFor();
  await sound("predict");
  check((await page.locator("aside [data-verdict], aside [data-guess]").count()) === 0, `${say}: the prediction page gives no answers`);
  await page.locator("aside input[type=radio]").nth(1).check();
  await press("Keep my predictions", "ثبّت توقعاتي");
  const p = await work();
  check(p.closed["s-a"] === "kept" && Object.values(p.predictions)[0].v === "1" && !Object.values(p.predictions)[0].late && p.stage === "do", `${say}: the prediction is kept and building begins`, p);

  // build: a wrong circuit is possible and is told as such
  await unfold(page);
  await sound("do");
  await lab(page, () => (window.__lab.bench.getState().clearWires(), window.__lab.bench.getState().setStep(1)));
  await page.waitForTimeout(150);
  await unfold(page);
  check((await page.locator("aside [data-task]:not([data-done])").count()) > 0, `${say}: missing connections are named`);
  const v0 = await lab(page, () => window.__lab.sim.getState().version);
  await wireIt(page);
  await page.waitForFunction((v) => window.__lab.sim.getState().version > v, v0, { timeout: 5000 }).catch(() => {});
  await settled(page);
  check(await lab(page, () => window.__lab.bench.getState().wires.every((x) => x.by === "app")), `${say}: the cords laid by the app are marked as its own`);

  // measure, on the same page
  await sound("readings");
  const bench = await page.evaluate(() => { const a = document.querySelector("aside").getBoundingClientRect(); return a.top / innerHeight; });
  check(kind !== "phone" || bench > 0.35, `${say}: the bench stays in view while measuring`, bench);
  const cell = (c) => page.locator(`[data-cell="0,${c}"]`);
  const drop = async (c, name) => {
    await cell(c).click();
    await page.locator("[data-tools] .chip").filter({ hasText: name }).first().click();
    return cell(c).inputValue();
  };
  const got = [await drop(0, "CH1 Vpp"), await drop(1, T("CH2 max", "CH2 أعلى")), await drop(2, T("CH2 min", "CH2 أدنى"))];
  const live = await lab(page, () => { const r = window.__lab.sim.getState().result; const d = r.data["osc.ch2"] ?? []; return { max: Math.max(...d), min: Math.min(...d) }; });
  check(+got[0] > 9 && +got[1] > 3.9 && +got[1] < 4.9 && Math.abs(+got[2]) < 0.2, `${say}: the scope's readings drop into the cells`, { got, live });
  const w1 = await work();
  check(Object.keys(w1.setups).join() === "1" && w1.setups[1].snap.wires.length > 0, `${say}: the wiring is kept with the readings`, Object.keys(w1.setups));
  await cell(3).fill(T("bottom removed", "أزيل الأسفل"));
  await page.locator("[data-record]").click();
  check(await soon(async () => (await page.locator('aside [data-chart="wave1"]').count()) === 1), `${say}: the waveform is recorded and drawn`);

  // analyze
  await stage("analyze");
  await sound("analyze");
  const verdicts = await page.locator("aside [data-verdict]").evaluateAll((e) => e.map((x) => x.dataset.verdict));
  check(verdicts.length >= 2 && verdicts.every((x) => x === "within"), `${say}: the measurements agree with theory`, verdicts);
  check((await page.locator('aside [data-guess="right"]').count()) === 1, `${say}: the prediction stands beside theory`);
  await page.locator("aside [data-compare] summary").first().click();
  check(/±/.test(await page.locator("aside [data-compare] dl").first().innerText()), `${say}: a comparison opens to its equation, values and tolerance`);
  const chart = page.locator('aside [data-chart="wave1"] svg[role=img]');
  await chart.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  check(/=/.test(await page.locator('aside [data-chart="wave1"] [data-readout]').innerText()), `${say}: a chart's points are read with the keys`);
  const dl = page.waitForEvent("download");
  await page.locator('aside [data-chart="wave1"]').getByRole("button", { name: "CSV" }).click();
  check((await dl).suggestedFilename() === "chart-wave1.csv", `${say}: chart data are exported`);
  // a value that is wrong is said to differ, and the cell keeps it
  const measure = async () => (await page.locator('[data-stage="measure"]').click(), page.locator('[data-half="measure"]').waitFor());
  await measure();
  await cell(1).fill("9");
  await stage("analyze");
  check((await soon(async () => (await page.locator('aside [data-verdict="differs"]').count()) >= 1)) && (await lab(page, () => window.__lab.bench.getState().results.ex2.t2[0][1])) === "9", `${say}: a wrong value is shown as different and is not replaced`);
  await measure();
  await drop(1, T("CH2 max", "CH2 أعلى"));

  // another circuit: its theory waits
  await page.locator("[data-circuit]").selectOption("s-b");
  await stage("analyze");
  check((await page.locator("[data-hidden-theory]").count()) === 1 && (await page.locator("aside [data-verdict]").count()) === 0, `${say}: the next circuit's theory is hidden until predicted or skipped`);

  // explain and finish, on the same page
  await page.locator("[data-explain]").scrollIntoViewIfNeeded();
  const words = "<b>x</b> & VD = 0.7V";
  await page.locator("[data-write]").first().fill(words);
  check(!(await page.locator('[data-write="discussion"], [data-write="conclusion"], [data-open-report], [data-stage="report"], [data-student]').count()), `${say}: no report, discussion or conclusion is asked for`);
  const file1 = page.waitForEvent("download");
  await page.locator("[data-csv]").click();
  const csv = readFileSync(await (await file1).path(), "utf8");
  // a line for every recorded value, under the title and the names of the columns
  const entered = await lab(page, () => Object.values(window.__lab.bench.getState().results.ex2).flat(2).filter((v) => v && v.trim()));
  check((await page.locator("[data-write]").first().inputValue()) === words && entered.length > 3 && entered.every((v) => csv.includes(v)) && csv.trim().split("\n").length >= entered.length + 2 && !/NaN|undefined|Infinity|\[object/.test(csv), `${say}: what is written stays as it was typed, and the readings are exported`, { entered, csv: csv.slice(0, 200) });
  await page.locator("[data-finish]").click();
  // the page of the end: its seal carries the day on which it was stamped
  await page.locator("[data-done-page]").waitFor();
  await page.waitForTimeout(kind === "phone" ? 900 : 600);
  const end = await lab(page, () => {
    const d = document.querySelector("[data-done-page]"), day = new Date(window.__lab.bench.getState().work.ex2.finishedAt), two = (n) => String(n).padStart(2, "0");
    return { modal: d.getAttribute("aria-modal"), name: document.getElementById(d.getAttribute("aria-labelledby"))?.textContent.trim(), seal: d.querySelector("[data-seal]")?.getAttribute("data-seal"), day: `${two(day.getDate())}.${two(day.getMonth() + 1)}.${day.getFullYear()}`, rows: d.querySelectorAll(".done-rows li").length, bad: /NaN|undefined|\[object/.test(d.textContent), wide: d.scrollWidth > d.clientWidth, keys: [...d.querySelectorAll("button")].filter((e) => e.getBoundingClientRect().height < 43.5).length };
  });
  check(end.modal === "true" && end.name && end.seal === end.day && end.rows === 19 && !end.bad && !end.wide && !end.keys, `${say}: finishing leads to a page with the seal of that day and the 19 circuits`, end);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/work-end-${kind}-${lang}.png` });
  await page.keyboard.press("Escape");
  check(await soon(async () => !(await page.locator("[data-done-page]").count())), `${say}: Escape closes it`);
  check((await page.locator('[data-finished="open"]').count()) === 1 && (await page.locator("[data-open-items] button").count()) > 18, `${say}: finishing says that items are open, and which`);
  // back to the first circuit: how its readings were taken is still there
  await page.locator("[data-circuit]").selectOption("s-a");
  await stage("analyze");
  await page.locator('[data-page="analyze"] [data-taken] summary').first().click();
  check(await soon(async () => (await page.locator("[data-taken] svg").count()) >= 1), `${say}: the wiring of its readings is drawn beside them`);

  // everything survives a reload
  const kept = () => lab(page, () => { const s = window.__lab.bench.getState(); return JSON.stringify([s.results, s.resultSources, s.resultModes, s.work, s.student]); });
  const before = await kept();
  await page.waitForTimeout(700);
  await page.reload();
  await ready(page);
  check((await kept()) === before, `${say}: results, predictions, writing and stage survive a reload`);

  // saves: save, start again, restore
  await lab(page, () => (window.__lab.bench.getState().setPanel("none"), window.__lab.bench.getState().setPanel("saves")));
  await sound("saves");
  check((await page.locator('[data-current="unsaved"]').count()) === 1, `${say}: unsaved work is named as such`);
  await page.locator('aside input[type="text"]').fill("Work 1");
  await page.locator("aside form button").click();
  check((await page.locator('[data-note="ok"]').count()) === 1 && (await page.locator('[data-current="saved"]').count()) === 1, `${say}: a save is confirmed`);
  const saved = await lab(page, () => { const s = window.__lab.bench.getState(); return JSON.stringify([s.results.ex2, s.work.ex2.answers, s.wires.length]); });
  await lab(page, () => (window.__lab.bench.getState().setPanel("none"), window.__lab.bench.getState().setPanel("experiment")));
  await stage("analyze");
  await press("Start this experiment again", "ابدأ هذه التجربة من جديد");
  await press("Clear", "امسح");
  check(!(await lab(page, () => window.__lab.bench.getState().results.ex2)), `${say}: starting again clears the experiment after asking`);
  await lab(page, () => { const b = window.__lab.bench.getState(); b.clearWires(); b.setPanel("none"); b.setPanel("saves"); });
  await page.locator("[data-save]").filter({ hasText: "Work 1" }).getByRole("button", { name: T("Load", "تحميل") }).first().click();
  check((await lab(page, () => { const s = window.__lab.bench.getState(); return JSON.stringify([s.results.ex2, s.work.ex2.answers, s.wires.length]); })) === saved, `${say}: the save brings back wiring, results and answers`);
  // files: refused without touching anything, or added
  const file = async (text) => {
    await page.locator("aside input[type=file]").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(text) });
    await page.waitForTimeout(250);
    return { note: await page.locator("[data-note]").getAttribute("data-note"), n: await page.locator("[data-save]").count() };
  };
  const n0 = await page.locator("[data-save]").count();
  const bad = [await file("{oops"), await file('{"format":"mosul-elab/99","saves":[{}]}'), await file('{"format":"mosul-elab/2","saves":[{"snapshot":{"moduleId":"gone"}}]}')];
  check(bad.every((b) => b.note === "bad" && b.n === n0), `${say}: damaged, newer and empty files are refused, with the bench untouched`, bad);
  const old = await file(readFileSync(new URL("../fixtures/p3-export.json", import.meta.url), "utf8"));
  check(old.note === "ok" && old.n > n0, `${say}: a file exported by the previous version is accepted`, old);
  await page.locator("[data-save]").first().getByRole("button", { name: new RegExp(T("Delete", "حذف")) }).click();
  check((await page.locator("[data-save]").count()) === old.n && (await page.getByRole("alertdialog").count()) === 1, `${say}: deleting asks first`);
  await page.getByRole("alertdialog").getByRole("button").first().click();
  check((await page.locator("[data-save]").count()) === old.n - 1, `${say}: and then deletes`);
  check(!problems.length, `${say}: no console errors in the workspace`, problems.slice(0, 5));
  await ctx.close();
}

/** someone who asked for less motion, on a phone on its side */
async function calm() {
  const { ctx, page, problems } = await open("phone", { prepare: async (p) => (await p.emulateMedia({ reducedMotion: "reduce" }), p.setViewportSize({ width: 750, height: 342 })) });
  await ready(page);
  await lab(page, () => {
    const e = window.__lab.EXPERIMENTS.find((x) => x.id === "ex2");
    window.__lab.applyStep(e.module, e.steps[2]);
    const u = window.__lab.ui.getState();
    u.setSchematic(true), u.setInsight(true), u.setFlow(true);
    window.__lab.live.getState().setQuantity("inst");
  });
  await settled(page);
  await page.waitForTimeout(500);
  const a = await lab(page, () => ({ phase: window.__lab.live.getState().phase, flow: document.querySelectorAll("[data-flow]").length, h: document.querySelector("[data-schematic]").getBoundingClientRect().height }));
  await page.waitForTimeout(300);
  check(a.flow === 0 && a.phase === (await lab(page, () => window.__lab.live.getState().phase)), "less motion: nothing runs by itself, the instant is chosen by hand", a);
  check(a.h > 150, "phone on its side: the schematic keeps a useful height", a);
  // with a card open the drawing is narrow: nothing of it may lie under its buttons
  await lab(page, () => window.__lab.live.getState().select({ kind: "part", id: "m.R3" }));
  await page.waitForTimeout(400);
  const under = await lab(page, () => {
    const box = document.querySelector("[data-schematic]").closest("section");
    const r = (e) => e.getBoundingClientRect();
    const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const buttons = [...box.querySelectorAll("button")];
    return { n: buttons.length, texts: [...box.querySelectorAll("svg text")].filter((t) => t.closest("button") === null && buttons.some((b) => hit(r(t), r(b)))).map((t) => t.textContent), buttons: buttons.filter((a, i) => buttons.some((b, k) => k > i && hit(r(a), r(b)))).length };
  });
  check(under.n >= 5 && !under.texts.length && !under.buttons, "phone on its side: the drawing and its buttons do not cover each other", under);
  check(!problems.length, "phone on its side: no console errors", problems.slice(0, 5));
  await ctx.close();
}

/** a first visit, and how quickly the bench answers on a slow phone */
async function visit() {
  // the first page ends with a key of the same name under "start with the half-wave rectifier": it opens that circuit
  {
    const { ctx, page } = await open("phone", { enter: false });
    const last = page.locator(".land-close button");
    await last.waitFor({ timeout: 30000 });
    await soon(async () => (await last.getAttribute("aria-disabled")) === "false", 400);
    await last.click();
    check(await soon(() => lab(page, () => { const b = window.__lab.bench.getState(); return b.panel === "experiment" && b.experimentId === "ex3" && b.work.ex3?.circuit === "hw"; })), "first visit: the key at the foot of the first page opens the half-wave rectifier it speaks of");
    await ctx.close();
  }
  const { ctx, page, problems } = await open("phone", { enter: false });
  const go = page.locator("[data-enter]").filter({ hasText: /ادخل|Enter/ });
  await go.waitFor({ timeout: 30000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/intro.png` });
  await go.click();
  await ready(page);
  check(await page.locator("[data-page-full=home] [data-begin]").first().waitFor().then(() => true, () => false), "first visit: the intro leads to the first page, with the experiment to begin with");
  await page.locator("[data-page-full=home] [data-begin]").first().click();
  check(await soon(() => lab(page, () => window.__lab.bench.getState().panel === "experiment" && window.__lab.bench.getState().experimentId === "ex1")), "first visit: and one more touch opens it");
  await lab(page, () => window.__lab.bench.getState().setPanel("none"));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await lab(page, () => {
    const { bench, applyStep, EXPERIMENTS } = window.__lab;
    const e = EXPERIMENTS.find((x) => x.id === "ex6");
    applyStep(e.module, e.steps[0]);
  });
  await settled(page);
  const speed = () => page.evaluate(async () => {
    const { bench } = window.__lab;
    const out = { knob: [], wire: [] };
    const painted = () => new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(performance.now()); c.port2.postMessage(0); }));
    for (let k = 0; k < 24; k++) {
      let t = performance.now();
      bench.getState().setKnob("vr2", 0.3 + k * 0.015);
      out.knob.push((await painted()) - t);
      await new Promise((r) => setTimeout(r, 120));
      t = performance.now();
      if (k % 2) bench.getState().undo();
      else bench.getState().addWire("tr:ps.p5", "tr:vr4.a");
      out.wire.push((await painted()) - t);
      await new Promise((r) => setTimeout(r, 120));
    }
    const p90 = (a) => a.sort((x, y) => x - y)[Math.ceil(a.length * 0.9) - 1];
    return { knob: p90(out.knob), wire: p90(out.wire) };
  });
  for (const all of [false, true]) {
    if (all)
      await lab(page, () => {
        const u = window.__lab.ui.getState();
        u.setSchematic(true), u.setInsight(true), u.setFlow(true);
        window.__lab.live.getState().setQuantity("mean");
      });
    await page.waitForTimeout(800);
    const ms = await speed();
    const what = all ? " with the schematic, voltages and currents on" : "";
    console.log(`     90th percentile to the next painted frame, CPU slowed 4×${what}: knob ${ms.knob.toFixed(0)} ms, cord ${ms.wire.toFixed(0)} ms`);
    check(ms.knob < 100 && ms.wire < 100, `a knob or a cord shows within 100 ms on a slowed CPU${what}`, ms);
  }
  // the microscope open on the transistor: the bench, and a slider of its own
  await lab(page, () => {
    const u = window.__lab.ui.getState();
    u.setSchematic(false), u.setInsight(false), u.setFlow(false);
    window.__lab.live.getState().select({ kind: "part", id: "m.Q2" });
    window.__lab.bench.getState().setPanel("micro");
  });
  for (const x of ["eng", "phy"]) {
    await page.locator(`#micro-${x}`).click();
    await page.waitForTimeout(800);
    const ms = await speed();
    const slide = await page.evaluate(async () => {
      const painted = () => new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(performance.now()); c.port2.postMessage(0); }));
      const e = document.querySelector("[data-vary] input"), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set, out = [];
      for (let k = 0; k < 20; k++) {
        const t = performance.now();
        set.call(e, String(0.3 + k * 0.02));
        e.dispatchEvent(new Event("input", { bubbles: true }));
        out.push((await painted()) - t);
        await new Promise((r) => setTimeout(r, 150));
      }
      return out.sort((x, y) => x - y)[17];
    });
    await page.locator("[data-hypo-reset]").click();
    console.log(`     with the microscope open (${x}): knob ${ms.knob.toFixed(0)} ms, cord ${ms.wire.toFixed(0)} ms, its slider ${slide.toFixed(0)} ms`);
    check(ms.knob < 100 && ms.wire < 100 && slide < 100, `a knob, a cord and a slider of the microscope show within 100 ms on a slowed CPU (${x})`, { ...ms, slide });
  }
  // the workspace on the same slow phone: a full table, then the analysis of a finished experiment
  await lab(page, () => {
    const u = window.__lab.ui.getState(), b = window.__lab.bench.getState();
    u.setSchematic(false), u.setInsight(false), u.setFlow(false);
    b.setExperiment("ex4");
    for (let r = 0; r < 6; r++) for (let c = 0; c < 9; c++) b.setCell("ex4", "t42", r, c, String(r * 1.7 + c * 0.05));
    b.setWork("ex4", () => ({ stage: "do", circuit: "out", closed: { out: "skipped" } }));
    // its circuit is wired: a phone then shows the tables, not the strip
    const e = window.__lab.EXPERIMENTS.find((x) => x.id === "ex4"), i = window.__lab.circuitsOf(e).find((c) => c.id === "out").idx[0];
    b.setStep(i);
    window.__lab.applyStep(e.steps[i].module ?? e.module, window.__lab.effectiveStep(e, i));
    window.__lab.bench.setState({ panel: "experiment" });
  });
  await toTables(page);
  await page.locator('[data-table="t42"]').waitFor();
  await page.waitForTimeout(1500);
  const slow = await page.evaluate(async () => {
    const painted = () => new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(performance.now()); c.port2.postMessage(0); }));
    const b = window.__lab.bench.getState(), cell = [], stage = [];
    // each on its own, as a hand does it: values are typed while measuring, then the stage is changed
    for (let k = 0; k < 20; k++) {
      const t = performance.now();
      if (k < 10) b.setCell("ex4", "t42", 2, 4, String(3 + k / 10));
      else document.querySelector(`[data-stage="${k % 2 ? "measure" : "analyze"}"]`).click();
      (k < 10 ? cell : stage).push((await painted()) - t);
      await new Promise((r) => setTimeout(r, k < 10 ? 150 : 400));
    }
    const p90 = (a) => a.sort((x, y) => x - y)[Math.ceil(a.length * 0.9) - 1];
    return { cell: p90(cell), stage: p90(stage) };
  });
  console.log(`     the workspace: a typed value ${slow.cell.toFixed(0)} ms, another stage ${slow.stage.toFixed(0)} ms`);
  check(slow.cell < 100 && slow.stage < 100, "a typed value and a pressed stage show within 100 ms on a slowed CPU", slow);
  // the design page: a typed wish, then an amplifier on the bench with its page open, checked again after every change
  await lab(page, () => window.__lab.bench.getState().setPanel("design"));
  await page.locator("[data-choose=ce]").click();
  const plan = await page.evaluate(async () => {
    const painted = () => new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(performance.now()); c.port2.postMessage(0); }));
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    const type = (id, v) => { const e = document.querySelector(`[data-field=${id}] input[type=text]`); set.call(e, v); e.dispatchEvent(new Event("input", { bubbles: true })); };
    const p90 = (a) => a.sort((x, y) => x - y)[Math.ceil(a.length * 0.9) - 1];
    const out = [];
    for (let k = 0; k < 20; k++) {
      const t = performance.now();
      type("gain", String(20 + k));
      out.push((await painted()) - t);
      await new Promise((r) => setTimeout(r, 100));
    }
    type("vs", "12"), type("gain", "30"), type("rl", "10");
    await painted();
    return p90(out);
  });
  const t0 = Date.now();
  await page.locator("[data-go]").click();
  await page.locator("[data-review]").waitFor({ timeout: 60000 });
  const made = Date.now() - t0;
  await page.locator("[data-place]").click();
  await page.locator("[data-on-bench]").waitFor();
  await page.waitForTimeout(1500);
  const there = await speed();
  console.log(`     the design page: a typed wish ${plan.toFixed(0)} ms; an amplifier designed and simulated in ${(made / 1000).toFixed(1)} s; with its page open: knob ${there.knob.toFixed(0)} ms, cord ${there.wire.toFixed(0)} ms`);
  check(plan < 100 && there.knob < 100 && there.wire < 100, "a typed wish, a knob and a cord show within 100 ms on a slowed CPU with the design page open", { plan, ...there });
  check(!problems.length, "first visit: no console errors", problems.slice(0, 5));
  await ctx.close();
}

/** parts that do not depend on each other; ONLY=hunt,tour runs those alone. `visit` measures time and must run by itself */
/** every surface in one language on one screen, in both appearances */
async function surfaces(kind, lang) {
  const { ctx, page, problems } = await open(kind, { enter: false, prepare: (p) => p.addInitScript(() => localStorage.setItem("mosul-elab-welcomed", "1")) });
  await ready(page);
  const found = {};
  let n = 0;
  const look = async (name) => {
    await page.waitForTimeout(90);
    n++;
    for (const theme of ["light", "dark"]) {
      await lab(page, (t) => (document.documentElement.dataset.theme = t), theme);
      const { painted, found: r } = await page.evaluate(audit);
      const pale = await overPaint(page, painted);
      if (pale.length) r.contrast = [...(r.contrast ?? []), ...pale];
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${kind}-${lang}-${theme}-${String(n).padStart(2, "0")}-${name.replace(/\W+/g, "_")}.png` });
      for (const [what, list] of Object.entries(r)) for (const x of list) if (!(what === "latin" || what === "attrs") || !PRINTED.has(x)) (found[what] ??= new Map()).set(x.replace(/@[-\d,]+/, ""), `${name}/${theme}`);
    }
  };
  await everywhere(page, lang, look);
  const at = `${kind} ${lang}, ${n} surfaces, light and dark:`;
  const none = (key, what) => check(!found[key], `${at} ${what}`, [...(found[key] ?? [])].map(([x, w]) => `${x} (${w})`).slice(0, 30));
  none("contrast", "text stands out from what is behind it (4.5:1, large 3:1)");
  none("names", "every control has a name");
  if (lang === "ar") none("latin", "nothing left in English but printed names");
  else none("arabic", "nothing left in Arabic");
  none("attrs", "spoken names are in the language of the page");
  none("tiny", "no text under 11 px");
  none("cut", "no title cut off, no page wider than the screen");
  if (kind !== "desktop") none("targets", "everything to press is 44 px or more");
  check(!problems.length, `${at} no console errors`, problems.slice(0, 5));
  await ctx.close();
}

/** the bench without a mouse: one stop for Tab, arrows, Enter, Delete, Escape */
async function keys(lang) {
  const { ctx, page, problems } = await open("desktop");
  await ready(page);
  await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
  const say = `keyboard ${lang}:`;
  await lab(page, () => window.__lab.bench.getState().setPanel("none"));
  // every stop of the Tab key is visible and shows where it is
  const dim = [];
  let bench = -1;
  // the first page is a dialog: the keyboard goes on behind it, at the top bar, and comes round to the bench over the end of the page (body)
  await soon(async () => !(await page.getByRole("dialog").count()));
  await page.locator("body").press("Tab");
  for (let k = 0; k < 60 && bench < 0; k++) {
    const r = await lab(page, () => {
      const e = document.activeElement;
      const c = getComputedStyle(e);
      return { bench: e.matches("[data-bench]"), ok: e === document.body || (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 2), what: e.getAttribute("aria-label") || e.textContent.trim().slice(0, 30) };
    });
    if (!r.ok) dim.push(r.what);
    if (r.bench) bench = k;
    else await page.keyboard.press("Tab");
  }
  check(bench >= 0, `${say} Tab reaches the bench`);
  const ring = () => page.locator("[data-key-ring]").getAttribute("data-key-ring");
  check(await soon(async () => (await page.locator("[data-key-ring]").count()) === 1), `${say} a ring shows where on the bench the keys work`);
  /** where the ring and its goal are on the screen */
  const to = async (key, most = 120) => {
    const [kind, id] = key.split(" ");
    const seen = [];
    for (let k = 0; k < most; k++) {
      if ((await ring()) === key) return true;
      // the bench may be on its way to bring the ring into view
      await page.waitForTimeout(20);
      const d = await lab(page, ([kind, id]) => {
        const mid = (e) => ((r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2])(e.getBoundingClientRect());
        const a = mid(document.querySelector("[data-key-ring] > span")),
          b = mid(document.querySelector(`[data-${kind}="${id}"]`));
        return [b[0] - a[0], b[1] - a[1]];
      }, [kind, id]);
      const x = d[0] > 0 ? "ArrowRight" : "ArrowLeft",
        y = d[1] > 0 ? "ArrowDown" : "ArrowUp";
      const [first, second] = Math.abs(d[0]) > Math.abs(d[1]) ? [x, y] : [y, x];
      const was = await ring();
      await page.keyboard.press(first);
      if ((await ring()) === was || seen.includes(await ring())) await page.keyboard.press(second);
      // going round in a circle: a step or two to the side, as a hand would do
      if (seen.includes(await ring())) for (let n = 0; n <= k % 3; n++) await page.keyboard.press(["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"][(k + n) % 4]);
      seen.push(was);
    }
    return false;
  };
  const lost = [];
  for (const j of ["tr:ps.p12", "m:p.v12", "tr:fg.out", "m:a.d1a", "tr:vr4.c", "m:e.gnd", "tr:dvm.v", "m:d.out", "tr:adj.vp"]) if (!(await to(`jack ${j}`))) lost.push(j);
  check(!lost.length, `${say} the arrows reach sockets all over the bench`, lost);
  const wires = () => lab(page, () => window.__lab.bench.getState().wires.map((w) => `${w.a} ${w.b}`));
  await to("jack tr:ps.p12");
  await page.keyboard.press("Enter");
  check((await lab(page, () => window.__lab.bench.getState().pending)) === "tr:ps.p12", `${say} Enter takes a cord`);
  await to("jack m:p.v12");
  check(/\+12V/.test(await page.locator("[data-key-said]").textContent()), `${say} the socket is spoken with its printed name`, await page.locator("[data-key-said]").textContent());
  await page.keyboard.press("Enter");
  check((await wires()).includes("tr:ps.p12 m:p.v12"), `${say} Enter on another socket plugs it in`, await wires());
  await page.keyboard.press("Delete");
  check(!(await wires()).length, `${say} Delete pulls the cord out`);
  await page.keyboard.press("Control+z");
  check((await wires()).length === 1, `${say} undo puts it back`);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  check((await lab(page, () => window.__lab.bench.getState().pending)) === null, `${say} Escape lets go`);
  check(await to("lead dmm.v"), `${say} the arrows reach a multimeter lead`, await ring());
  await page.keyboard.press("Enter");
  const got = await to("jack m:p.v12");
  await page.keyboard.press("Enter");
  check(got && (await lab(page, () => window.__lab.bench.getState().leads["dmm.v"])) === "m:p.v12", `${say} a lead is picked up and plugged in`);
  check(await to("knob vr2"), `${say} the arrows reach a knob`, await ring());
  const v0 = await lab(page, () => window.__lab.bench.getState().knobs.vr2 ?? 0.5);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(80);
  for (let k = 0; k < 5; k++) await page.keyboard.press("ArrowRight");
  check((await lab(page, () => window.__lab.bench.getState().knobs.vr2)) > v0, `${say} Enter opens the knob and the arrows turn it`);
  await page.keyboard.press("Escape");
  check(await lab(page, () => document.activeElement.matches("[data-bench]")), `${say} Escape goes back to the bench`);
  const s0 = await lab(page, () => document.querySelector(".lit").style.transform);
  await page.keyboard.press("+");
  await page.waitForTimeout(350);
  check((await lab(page, () => document.querySelector(".lit").style.transform)) !== s0, `${say} + zooms`);
  for (let k = 0; k < 40; k++) {
    await page.keyboard.press("Tab");
    const r = await lab(page, () => ((e, c) => ({ ok: e === document.body || (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 2), what: e.outerHTML.slice(0, 90) }))(document.activeElement, getComputedStyle(document.activeElement)));
    if (!r.ok) dim.push(r.what);
  }
  check(!dim.length, `${say} every control shows when it has the focus`, dim.slice(0, 6));
  check(!problems.length, `${say} no console errors`, problems.slice(0, 5));
  await ctx.close();
}

/** opened once, the lab opens and works with no connection at all */
async function offline(kind) {
  const { ctx, page, problems } = await open(kind);
  const say = `offline ${kind}:`;
  await ready(page);
  const panel = (x) => lab(page, (x) => ((b) => (b.panel !== "none" && b.setPanel(b.panel), x && b.setPanel(x)))(window.__lab.bench.getState()), x);
  await panel("help");
  check(await page.locator('[data-offline="ready"]').waitFor({ timeout: 30000 }).then(() => true, () => false), `${say} Help says when the whole lab is stored`);
  await panel();
  await lab(page, () => (window.__lab.bench.getState().setExperiment("ex1"), window.__lab.bench.getState().addWire("tr:ps.p12", "m:p.v12"), window.__lab.bench.getState().saveExperiment("kept", false)));
  await ctx.setOffline(true);
  check(await soon(() => page.getByRole("status").filter({ hasText: /انقطع الاتصال|No connection/ }).first().isVisible()), `${say} a lost connection is announced`);
  problems.length = 0;
  await page.reload({ waitUntil: "load" });
  await ready(page);
  check((await lab(page, () => window.__lab.bench.getState().wires.length)) === 1, `${say} it opens again with the work that was on the bench`);
  await lab(page, () => {
    const e = window.__lab.EXPERIMENTS.find((x) => x.id === "ex6");
    window.__lab.applyStep(e.module, e.steps[0]);
  });
  await settled(page);
  const sim = await lab(page, () => ((s) => ({ error: s.error, vpp: s.readings.dmm.text, steps: s.result?.stats.steps }))(window.__lab.sim.getState()));
  check(!sim.error && sim.steps > 0, `${say} a circuit is simulated`, sim);
  const shut = [];
  for (const x of ["experiment", "scope", "saves", "help", "hunt"]) {
    await panel(x);
    if (!(await page.locator("aside").first().waitFor({ timeout: 4000 }).then(() => true, () => false)) || (await page.locator("[data-part=failed]").count())) shut.push(x);
  }
  check(!shut.length, `${say} every panel opens`, shut);
  await panel("saves");
  check(await page.locator("aside").getByText("kept").first().isVisible(), `${say} saved work is there`);
  await panel("help");
  check(/لا يوجد اتصال|No connection/.test(await page.locator("[data-offline]").textContent()), `${say} Help says that there is no connection now`);
  // the storing of a page asks for nothing outside, and nothing failed on the way
  check(!problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)).length, `${say} no console errors`, problems.slice(0, 5));
  await ctx.setOffline(false);
  check(await soon(() => page.getByRole("status").filter({ hasText: /عاد الاتصال|The connection is back/ }).first().isVisible()), `${say} so is its return`);
  await ctx.close();
}

/** a file that does not arrive: the lab says so and asks for it again */
async function missing() {
  const part = async (mark, prepare) => {
    const ctx = await browser.newContext({ ...SCREEN.phone, serviceWorkers: "block" });
    const page = await ctx.newPage();
    const state = { cut: true };
    await page.addInitScript(() => localStorage.setItem("mosul-elab-welcomed", "1"));
    await page.route("**/_next/static/chunks/**", async (route) => {
      const r = await route.fetch();
      if (state.cut && (await r.text()).includes(mark)) return route.abort();
      return route.fulfill({ response: r });
    });
    await prepare?.(page);
    await page.goto(URL_, { waitUntil: "commit" });
    return { ctx, page, state };
  };
  {
    const { ctx, page, state } = await part("caseBeige");
    check(await page.locator("[data-load-failed]").waitFor({ timeout: 20000 }).then(() => true, () => false), "missing: the start screen says that the bench did not arrive");
    state.cut = false;
    await page.getByRole("button", { name: /إعادة المحاولة|Try again/ }).click();
    check(await ready(page).then(() => true, () => false), "missing: Try again brings the bench, without a reload");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await ctx.close();
  }
  {
    const { ctx, page, state } = await part("hunt-what", (p) => p.addInitScript(() => sessionStorage.setItem("mosul-elab-entered", "1")));
    await ready(page);
    await lab(page, () => window.__lab.bench.getState().addWire("tr:ps.p12", "m:p.v12"));
    await lab(page, () => window.__lab.bench.getState().setPanel("hunt"));
    check(await page.locator("[data-part=failed]").waitFor({ timeout: 10000 }).then(() => true, () => false), "missing: a panel that did not arrive says so");
    check((await lab(page, () => window.__lab.bench.getState().wires.length)) === 1, "missing: the bench goes on behind it");
    state.cut = false;
    await page.locator("[data-part=failed] button").click();
    check(await page.locator("[data-hunt]").first().waitFor({ timeout: 10000 }).then(() => true, () => false), "missing: Try again opens the panel");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await ctx.close();
  }
  {
    const { ctx, page } = await part("mosul-elab-bench-v2");
    check(await page.locator("#lab-slow").waitFor({ state: "visible", timeout: 25000 }).then(() => true, () => false), "missing: the page itself says that its program did not arrive");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await ctx.close();
  }
}

/** light and dark: follows the device, or the choice; the work on the bench is not touched */
async function appearance() {
  const ctx = await browser.newContext({ ...SCREEN.phone, colorScheme: "dark" });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("mosul-elab-welcomed", "1");
    sessionStorage.setItem("mosul-elab-entered", "1");
    requestAnimationFrame(() => (window.__first = document.body && getComputedStyle(document.body).backgroundColor));
  });
  await page.goto(URL_);
  await ready(page);
  const lum = (c) => c.match(/[\d.]+/g).slice(0, 3).reduce((s, x) => s + +x, 0) / 3;
  const now = () => lab(page, () => document.documentElement.dataset.theme);
  const paper = (q) => lab(page, (q) => getComputedStyle(document.querySelector(q)).backgroundColor, q);
  check((await now()) === "dark" && lum(await paper("body")) < 70, "appearance: a dark device opens a dark lab", await paper("body"));
  const first = await lab(page, () => window.__first);
  check(!first || lum(first) < 70 || first === "rgba(0, 0, 0, 0)", "appearance: no light flash before it", first);
  await lab(page, () => {
    const { bench, applyStep, EXPERIMENTS } = window.__lab;
    const e = EXPERIMENTS.find((x) => x.id === "ex3");
    bench.getState().setExperiment("ex3");
    applyStep(e.module, e.steps[1]);
    bench.getState().setKnob("vr2", 0.31);
    bench.getState().setCell("ex3", Object.keys(bench.getState().results.ex3 ?? { t: 1 })[0], 0, 0, "4.2");
  });
  await settled(page);
  const work = () => lab(page, () => JSON.stringify((({ wires, knobs, leads, results, step, experimentId, scope, power, customParts, labMode, dmmMode, dmm2Mode, saved }) => [wires, knobs, leads, results, step, experimentId, scope, power, customParts, labMode, dmmMode, dmm2Mode, saved])(window.__lab.bench.getState())));
  const before = await work(),
    past = await lab(page, () => window.__lab.bench.getState().past.length),
    version = await lab(page, () => window.__lab.sim.getState().version);
  await page.emulateMedia({ colorScheme: "light" });
  check(await soon(async () => (await now()) === "light"), "appearance: it follows the device while it is open");
  await page.locator("[data-more]").click();
  await page.locator('[data-look="dark"]').click();
  check((await now()) === "dark", "appearance: a choice under More goes before the device");
  await page.waitForTimeout(300);
  check((await work()) === before && (await lab(page, () => window.__lab.bench.getState().past.length)) === past, "appearance: cords, knobs, readings and results stay as they are");
  check((await lab(page, () => window.__lab.sim.getState().version)) === version, "appearance: nothing is simulated again");
  await page.reload();
  await ready(page);
  check((await now()) === "dark" && (await work()) === before, "appearance: the choice and the work outlast a reload");
  // the finger that chose a tab still "hovers" over it on a phone: the chosen one must stay readable under it
  await lab(page, () => window.__lab.bench.setState({ panel: "experiment" }));
  const pale = [];
  for (const theme of ["dark", "light"]) {
    await lab(page, (t) => (document.documentElement.dataset.theme = t), theme);
    if (await page.locator("[data-strip]").count()) await page.locator("[data-strip] [data-expand]").click();
    await page.locator('[data-stage="analyze"]').click();
    await page.waitForTimeout(600); // the page has grown to its full height
    await page.locator("[data-stages] [aria-current]").hover();
    await page.waitForTimeout(300);
    const [ink, ground, over] = await lab(page, () => { const e = document.querySelector("[data-stages] [aria-current]"), c = getComputedStyle(e); return [c.color, c.backgroundColor, e.matches(":hover")]; });
    if (!over || Math.abs(lum(ink) - lum(ground)) < 150) pale.push([theme, ink, ground, over]);
  }
  check(!pale.length, "appearance: the chosen tab keeps its colours under the pointer", pale);
  await ctx.close();
}

/** a finger that scrolls a panel moves the panel only */
async function still() {
  const { ctx, page } = await open("phone");
  await ready(page);
  await lab(page, () => window.__lab.bench.getState().setPanel("help"));
  await page.locator("[data-tour-again]").waitFor();
  const cdp = await ctx.newCDPSession(page);
  const swipe = async (y0, y1) => {
    const at = (y) => [{ x: 195, y }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(y0) });
    for (let k = 1; k <= 8; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(y0 + ((y1 - y0) * k) / 8) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(250);
  };
  const see = () => lab(page, () => ({ bench: document.querySelector(".lit").style.transform, page: window.scrollY, zoom: visualViewport.scale, panel: document.querySelector("aside .overflow-y-auto").scrollTop }));
  await rest(page);
  const a = await see();
  await swipe(500, 200);
  const b = await see();
  check(b.panel > a.panel + 100 && b.bench === a.bench && !b.page, "phone: a swipe on a panel scrolls the panel, not the bench", [a, b]);
  for (let k = 0; k < 3; k++) await swipe(200, 560);
  const c = await see();
  check(c.panel === 0 && c.bench === a.bench && !c.page && c.zoom === 1, "phone: past its end nothing behind it moves", c);
  await ctx.close();
}

/** the Physics Microscope: what it shows is what the solver says, and nothing it does touches the bench */
async function micro(kind, lang) {
  // a solver that can be held back, to see what is shown until its answer comes
  const hold = (p) => p.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...a) {
      setTimeout(() => send.apply(this, a), window.__hold ?? 0);
    };
  });
  const { ctx, page, problems } = await open(kind, { prepare: hold });
  const say = `${kind}/${lang} microscope:`;
  const T = (en, ar) => (lang === "en" ? en : ar);
  await ready(page);
  const step = async (id, i) => {
    const v = await lab(page, () => window.__lab.sim.getState().version);
    await lab(page, ([id, i, lang]) => {
      const { bench, EXPERIMENTS, applyStep } = window.__lab;
      bench.getState().setLang(lang);
      const e = EXPERIMENTS.find((e) => e.id === id);
      // a step builds on those before it
      for (let k = 0; k <= i; k++) applyStep(e.steps[k].module ?? e.module, e.steps[k]);
    }, [id, i, lang]);
    await page.waitForFunction((v) => window.__lab.sim.getState().version > v, v, { timeout: 5000 }).catch(() => {});
    await settled(page);
  };
  const page_ = () => page.locator("#micro-page");
  /** the page is drawn from the solution of the circuit now on the bench */
  const current = () => soon(() => lab(page, () => ((e) => e?.dataset.fresh === "true" && e.dataset.circuit === window.__lab.circuit())(document.querySelector("#micro-page"))), 200);
  const level = (x) => page.locator(`#micro-${x}`).click();
  /** the number written beside a quantity, in volts or amperes */
  const shown = (id) => lab(page, (id) => {
    const s = document.querySelector(`[data-kind=calc] [data-qty="${id}"] dd`)?.textContent.trim();
    if (!s) return null;
    const m = s.replace("−", "-").match(/^(-?[\d.]+)\s*([mµnpk]?)/);
    return Number(m[1]) * ({ m: 1e-3, µ: 1e-6, n: 1e-9, p: 1e-12, k: 1e3 }[m[2]] ?? 1);
  }, id);
  const near = (a, b) => a !== null && b !== null && Math.abs(a - b) <= Math.abs(b) * 0.01 + 1e-12;
  /** the two multimeters of this step stand in the base and in the collector */
  const meters = () => lab(page, () => {
    const r = window.__lab.sim.getState().readings;
    const amps = (m) => Math.abs(Number(m.text)) * { A: 1, mA: 1e-3, "µA": 1e-6 }[m.unit];
    return [amps(r.dmm), amps(r.dmm2)];
  });
  const bench = () => lab(page, () => {
    const b = window.__lab.bench.getState();
    return JSON.stringify([b.wires, b.leads, b.knobs, b.customParts, b.moduleId, b.experimentId, b.step]);
  });

  // opened without a part: a list of what is there
  await step("ex5", 0);
  await lab(page, () => window.__lab.live.getState().select(null));
  await lab(page, () => window.__lab.bench.getState().setPanel("micro"));
  await page.locator("[data-pick]").first().waitFor();
  check((await page.locator("[data-pick='m.Q1']").count()) === 1, `${say} opens on a list with the transistor of the circuit`);
  await page.locator("[data-pick='m.Q1']").click();
  await page_().waitFor();

  await current();
  // the three levels of one operating point
  const m = await meters();
  const state = () => page.locator("#micro-page [data-state]").getAttribute("data-state");
  const seen = {};
  for (const x of ["edu", "eng", "phy"]) {
    await level(x);
    seen[x] = [await shown("I_B"), await shown("I_C"), await state()];
  }
  check(Object.values(seen).every(([a, b, c]) => near(a, m[0]) && near(b, m[1]) && c === "active"), `${say} I_B and I_C are what the two multimeters show, at all three levels`, { seen, m });
  check((await page.locator("[data-kind=illus] [data-picture=bipolar]").count()) === 1 && (await page.locator("[data-kind=absent] li").count()) >= 3, `${say} the drawing is framed as an illustration, and what is not represented is listed`);
  await level("eng");
  const kinds = await lab(page, () => [...new Set([...document.querySelectorAll("#micro-page [data-kind]")].map((e) => e.dataset.kind))].sort().join());
  check(kinds === "absent,calc,derived" && (await page.locator("[data-eq]").count()) >= 3 && (await page.locator("[data-curve] [data-op]").count()) === 1, `${say} calculated, derived and missing values stand apart; equations and the operating point are there`, kinds);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/micro-${kind}-${lang}.png` });

  // the circuit changes: old values are marked as old, new ones follow
  const before = await shown("V_{CE}");
  await lab(page, () => {
    window.__hold = 1200;
    const b = window.__lab.bench.getState();
    b.removeWire(b.wires[b.wires.length - 1].id);
  });
  check(await soon(async () => (await page_().getAttribute("data-fresh")) === "false" && /Calculating|جارٍ/.test(await page_().textContent())), `${say} until the new solution the old values are marked as old`);
  await lab(page, () => (window.__hold = 0));
  await page.waitForTimeout(1200);
  await settled(page);
  check(await current(), `${say} and then they are current again`);
  await step("ex5", 0);
  await current();
  check(near(await shown("V_{CE}"), before), `${say} the same circuit gives the same values again`, [await shown("V_{CE}"), before]);

  // what if: beside the bench, marked, and gone with one press
  const was = await bench();
  await page.locator("[data-vary='bf:m.Q1'] input").focus();
  for (let k = 0; k < 30; k++) await page.keyboard.press("ArrowRight");
  await page.locator("[data-compare]").waitFor();
  check((await page.locator("[data-hypo-bar]").count()) === 1 && (await page.locator("[data-op-if]").count()) === 1 && near(await shown("V_{CE}"), before), `${say} a hypothesis is marked, drawn apart, and leaves the real values where they were`);
  check((await bench()) === was, `${say} and the bench is untouched`);
  await level("phy");
  check((await page.locator("[data-kind=illus]").textContent()).includes(T("not your circuit", "ليست دائرتك")), `${say} the drawing says when it shows the hypothesis`);
  await page.locator("[data-sens] summary").click();
  await page.locator("[data-sens] button").click();
  await page.locator("[data-sens] tbody tr").first().waitFor({ timeout: 20000 });
  check((await page.locator("[data-sens] tbody tr").count()) >= 4 && (await bench()) === was, `${say} what matters most is found by solving, without touching the bench`);

  // closed and opened again: nothing is lost
  const close = () => page.getByRole("button", { name: T("Close", "إغلاق") }).last().click();
  await close();
  check(await soon(() => lab(page, () => window.__lab.bench.getState().panel === "none")), `${say} closes`);
  await lab(page, () => window.__lab.bench.getState().setPanel("micro"));
  await page_().waitFor();
  check((await page.locator("#micro-phy").getAttribute("aria-selected")) === "true" && (await page_().getAttribute("data-micro-part")) === "m.Q1" && (await page.locator("[data-hypo-bar]").count()) === 1, `${say} reopened with its component, level and hypothesis`);
  await page.locator("[data-hypo-reset]").click();
  check(await soon(async () => !(await page.locator("[data-hypo-bar], [data-compare]").count())), `${say} one press goes back to the real circuit`);

  // to the drawing and back
  await page.locator("[data-show-in-circuit]").click();
  await page.locator("[data-schematic]").waitFor();
  const sel = await lab(page, () => window.__lab.live.getState().sel);
  check(sel?.id === "m.Q1" && (await page.locator("[data-inspector]").count()) === 1, `${say} its place in the drawing is one press away`, sel);
  await page.locator("[data-open-micro]").click();
  await page_().waitFor();
  check((await page_().getAttribute("data-micro-part")) === "m.Q1" && (await page.locator("#micro-phy").getAttribute("aria-selected")) === "true", `${say} and the way back leads to the same page`);
  // another part chosen in the drawing is the one shown here
  await lab(page, () => window.__lab.live.getState().select({ kind: "part", id: "m.R7" }));
  await lab(page, () => window.__lab.ui.getState().setSchematic(false));
  if (await page_().count()) check((await page_().getAttribute("data-micro-part")) === "m.R7" && (await page.locator("[data-no-inside]").count()) === 1, `${say} a resistor has no inner level, and the page says so`);

  // a changing circuit: an instant of the period
  await step("ex2", 3);
  await lab(page, () => window.__lab.live.getState().select({ kind: "part", id: "m.CR12" }));
  await lab(page, () => window.__lab.bench.getState().panel !== "micro" && window.__lab.bench.getState().setPanel("micro"));
  await level("edu");
  await current();
  const top = await state();
  const instant = page.locator("#micro-page [data-state] input[type=range]");
  await instant.focus();
  for (const k of ["Home", ...Array(5).fill("PageUp")]) await page.keyboard.press(k);
  const states = new Set([top]);
  for (let k = 0; k < 9; k++) (await page.keyboard.press("PageUp"), states.add(await state()));
  check(top === "forward" && states.has("reverse"), `${say} a rectifier conducts at its largest current and blocks in the other half`, [...states]);

  // a part it cannot open, another board, a hunt
  await lab(page, () => (window.__lab.bench.getState().setModule("breadboard"), window.__lab.bench.setState({ customParts: [{ id: "SP", kind: "SPK", label: "SP1", pins: ["bb.a5", "bb.a10"], gpins: ["m:bb.a5", "m:bb.a10"] }] })));
  await settled(page);
  await soon(() => lab(page, () => !!document.querySelector("[data-pick]")));
  check((await page_().count()) === 0 && (await page.locator("[data-pick]").count()) === 1, `${say} another board leaves nothing of the last component`);
  await page.locator("[data-pick]").click();
  const other = await page.locator("[data-unsupported]").textContent();
  check(/8 Ω/.test(other) && (await page.locator("[data-qty], [data-vary]").count()) === 0, `${say} a component it does not open is said to be so, without numbers`, [other, await page.locator("[data-qty], [data-vary]").count()]);
  // the same parts under other names, as after opening a save, are solved again and not left waiting
  await lab(page, () => window.__lab.bench.setState((s) => ({ customParts: s.customParts.map((p) => ({ ...p, id: "SQ" })) })));
  check(await soon(() => lab(page, () => !!document.querySelector("[data-pick='u.SQ'], aside option[value='u.SQ']"))), `${say} parts under new names are found again`);
  await lab(page, () => window.__lab.ui.setState({ veil: true }));
  check(!(await page.locator("[data-unsupported], [data-pick], #micro-page").count()), `${say} closed to a student who hunts a fault`);
  await lab(page, () => window.__lab.ui.setState({ veil: false }));

  const small = kind === "phone" ? await narrow(page, "aside") : [];
  check(!small.length && (await lab(page, () => document.documentElement.scrollWidth <= innerWidth)), `${say} fits the screen, buttons large enough`, small);
  check(!problems.length, `${say} no console errors`, problems.slice(0, 5));
  await ctx.close();
}
/** without a mouse: the levels are one stop, arrows move between them in the direction of reading */
async function microKeys(lang) {
  const { ctx, page } = await open("desktop");
  await ready(page);
  await lab(page, (l) => {
    const { bench, live, EXPERIMENTS, applyStep } = window.__lab;
    bench.getState().setLang(l);
    const e = EXPERIMENTS.find((e) => e.id === "ex1");
    applyStep(e.module, e.steps[0]);
    live.getState().select({ kind: "part", id: "m.CR1" });
    bench.getState().setPanel("micro");
  }, lang);
  await page.locator("#micro-page").waitFor();
  await page.locator("#micro-edu").focus();
  const [on, back] = lang === "ar" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
  const at = () => lab(page, () => [document.activeElement.id, document.querySelector("[role=tab][aria-selected=true]").id].join());
  await page.keyboard.press(on);
  const a = await at();
  await page.keyboard.press(on);
  const b = await at();
  await page.keyboard.press(back);
  const c = await at();
  check([a, b, c].join(" ") === "micro-eng,micro-eng micro-phy,micro-phy micro-eng,micro-eng", `keyboard ${lang}: the arrows move between the levels of the microscope`, [a, b, c]);
  await page.locator("#micro-phy").click();
  const names = await lab(page, () => [...document.querySelectorAll("aside button, aside select, aside input, aside summary")].filter((e) => !(e.getAttribute("aria-label") || e.textContent.trim())).length);
  check(!names && (await page.locator("[data-vary] input[aria-valuetext]").count()) === (await page.locator("[data-vary] input").count()), `keyboard ${lang}: every control of the microscope has a name, every slider says its value with the unit`);
  check((await page.locator("[data-carriers=run]").count()) > 0, `keyboard ${lang}: the carriers move while current flows`);
  await page.getByRole("button", { name: /^(Close|إغلاق)$/ }).last().focus();
  await page.keyboard.press("Enter");
  check(await soon(() => lab(page, () => window.__lab.bench.getState().panel === "none")), `keyboard ${lang}: and it closes without a mouse`);
  // no motion for those who asked for none
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await ready(page);
  // the address may have opened it already; pressed again it would close
  await lab(page, () => { window.__lab.live.getState().select({ kind: "part", id: "m.CR1" }); const b = window.__lab.bench.getState(); if (b.panel !== "micro") b.setPanel("micro"); });
  await page.locator("#micro-phy").click();
  await page.locator("[data-picture]").waitFor();
  check((await page.locator("[data-carriers=run], .photons").count()) === 0 && (await page.locator("[data-carriers=still]").count()) > 0, `keyboard ${lang}: with reduced motion the drawing stands still`);
  await ctx.close();
}

/** from a wish to a circuit on the bench, and back to the wish after every change */
async function design(kind, lang) {
  // a solver that can be held back
  const hold = (p) => p.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...a) {
      setTimeout(() => send.apply(this, a), window.__hold ?? 0);
    };
  });
  const { ctx, page, problems } = await open(kind, { prepare: hold });
  const say = `${kind}/${lang} design:`;
  const T = (en, ar) => (lang === "en" ? en : ar);
  await ready(page);
  await lab(page, (l) => {
    const b = window.__lab.bench.getState();
    b.setLang(l);
    b.addWire("tr:ps.p5", "tr:vr1.a"); // work of the student's own
  }, lang);
  const openIt = async () => {
    await toDesign(page);
    await page.locator("[data-design-page]").waitFor();
  };
  const bench = (f) => lab(page, f);
  const put = (id, v) => page.locator(`[data-field=${id}] input[type=text]`).fill(v);
  const go = () => page.locator("[data-go]").click();
  const track = (x) => soon(() => page.locator(`[data-track=${x}]`).count().then((n) => n === 1), 300);
  await openIt();
  check((await page.locator("[data-choose]").count()) === 9, `${say} nine circuits are offered`);
  const asked = [];
  page.on("request", (r) => asked.push(r.url()));

  // a sentence fills in the form and says what it read
  const say1 = page.locator("[data-design-page=choose] form input");
  await say1.fill(T("a radio for 100 MHz", "راديو على 100 ميغاهرتز"));
  await say1.press("Enter");
  check(await page.locator("[data-design-page=choose] [role=alert]").isVisible(), `${say} a circuit it cannot design is refused in words`);
  await say1.fill(T("voltage divider from 12 V to 5 V", "مقسم جهد من ١٢ فولت إلى ٥ فولت"));
  await say1.press("Enter");
  await page.locator("[data-form=divider]").waitFor();
  const vals = () => lab(page, () => ["vs", "vo", "rl"].map((x) => document.querySelector(`[data-field=${x}] input[type=text]`).value).join());
  check((await vals()) === "12,5," && /12 V.*5 V/s.test(await page.locator("[data-read]").innerText()), `${say} a sentence fills in the form and shows what was read`, await vals());
  // what is missing is asked for; nothing is calculated
  await go();
  check((await page.locator("[data-field=rl] [aria-invalid=true]").count()) === 1 && (await page.locator("[aria-invalid=true]").count()) === 1 && !(await page.locator("[data-review], [data-busy]").count()), `${say} an incomplete wish is not designed, the missing field is marked`);
  check(await soon(() => lab(page, () => !!document.activeElement.closest("[data-field=rl]"))), `${say} and the cursor stands in it`);
  // wishes that contradict each other
  await put("rl", "10k");
  await put("vo", "13");
  await go();
  await page.locator("[data-refused]").waitFor();
  check((await page.locator("[data-refused] li").count()) >= 2, `${say} contradictory wishes: the reason and a way out`);
  check((await bench(() => window.__lab.bench.getState().moduleId)) !== "breadboard", `${say} nothing was put on the bench so far`);
  await page.locator("[data-refused] button").click();
  await put("vo", "5");

  // held back, then stopped
  await lab(page, () => (window.__hold = 1500));
  await go();
  await page.locator("[data-busy]").waitFor();
  check(!(await page.locator("[data-goal], [data-track]").count()), `${say} no result is shown before the simulator has answered`);
  await page.locator("[data-busy] button").click();
  check(await page.locator("[data-form]").isVisible(), `${say} the work can be stopped, and the form is as it was`);
  await lab(page, () => (window.__hold = 0));
  await go();
  await page.locator("[data-review]").waitFor();
  check((await track("sim")) && (await page.locator("[data-goal][data-ok=true]").count()) === 2 && (await page.locator("[data-review][data-ok=true][data-fresh=true]").count()) === 1, `${say} a design that meets its wishes has passed simulation, no more`);
  for (const [i, text] of [T("Why this circuit", "لماذا هذه الدائرة"), T("The calculation", "الحساب"), T("What it assumes", "على ماذا يعتمد"), T("What was simulated", "ما الذي حوكي"), T("What could not be verified", "ما لم يمكن التحقق منه"), T("What would improve it", "ما الذي يحسّنه")].entries()) {
    const f = page.locator("[data-review] details").nth(i);
    if (!(await f.getAttribute("open").then((x) => x !== null))) await f.locator("summary").click();
    const t = await f.innerText();
    if (!t.startsWith(text) || t.length < text.length + 20) check(false, `${say} "${text}" says something`, t);
  }
  check((await page.locator("[data-review] dl .eq").count()) >= 2, `${say} reasons, equations with their numbers, assumptions, runs, limits and improvements are there`);
  // another part: the result no longer counts until it is simulated again
  const r2 = page.locator("[data-role=R2] select");
  const was = await r2.inputValue();
  await r2.selectOption("10000");
  check((await track("proposed")) && (await page.locator("[data-review][data-fresh=false]").count()) === 1, `${say} a changed proposal is only a proposal again`);
  await page.locator("[data-recheck]").click();
  check((await soon(() => page.locator("[data-review][data-fresh=true][data-ok=false]").count(), 300)) && (await page.locator("[data-goal=vo][data-ok=false]").count()) === 1, `${say} simulated again, it says that the wish is not met`);
  await r2.selectOption(was);
  await page.locator("[data-recheck]").click();
  await track("sim");
  await page.locator("[data-six]").click();
  check(await soon(() => page.locator("[data-builds]").count(), 300), `${say} six builds with real tolerances`);
  const found = await page.locator("[data-goal=vo] bdi").first().innerText();

  // on the bench
  await page.locator("[data-place]").click();
  await page.locator("[data-on-bench]").waitFor();
  await settled(page);
  const at = await bench(() => ((s) => ({ m: s.moduleId, n: s.customParts.length, w: s.wires.length, save: s.saves[0]?.auto && s.saves[0].snapshot.wires.length, kind: s.design?.kind }))(window.__lab.bench.getState()));
  check(at.m === "breadboard" && at.n === 3 && at.w >= 3 && at.kind === "divider", `${say} the design stands on the breadboard as parts and cords`, at);
  check(at.save === 1, `${say} the student's own work was kept in Saved work`, at);
  const meter = await bench(() => window.__lab.sim.getState().readings.dmm);
  check(meter.unit === "V" && Math.abs(Number(meter.text) - parseFloat(found)) <= 0.011, `${say} the multimeter on the bench shows what the design sheet said`, [meter, found]);
  check((await track("sim")) && (await page.locator("[data-on-bench][data-ok=true]").count()) === 1, `${say} it has passed there too`);
  if (kind === "phone") {
    const r = await page.locator("aside[data-low]").boundingBox();
    const hole = await lab(page, () => ((r) => [r.left, r.top, r.right, r.bottom])(document.querySelector("[data-part], [data-jack^='m:bb']").getBoundingClientRect()));
    check(r.y > 200 && hole[1] < r.y, `${say} the board stays in view above the page`, [r, hole]);
  }
  // edited like any circuit; checked again by itself
  const onBench = page.locator("[data-bench-part=R2] select");
  await onBench.selectOption("10000");
  check(await soon(() => page.locator("[data-on-bench][data-fresh=true][data-ok=false]").count(), 300), `${say} another resistor on the bench: checked again, not met`);
  await bench(() => window.__lab.bench.getState().undo());
  check(await soon(() => page.locator("[data-on-bench][data-fresh=true][data-ok=true]").count(), 300), `${say} undo brings the resistor and the result back`);
  await bench(() => ((b) => b.removeWire(b.wires.find((w) => /ps\.gnd/.test(w.a + w.b)).id))(window.__lab.bench.getState()));
  check((await soon(() => page.locator("[data-on-bench][data-fresh=true][data-ok=false]").count(), 300)) && (await page.locator("[data-issue][data-bad=true]").count()) >= 1, `${say} a pulled ground cord is found and named as a fault`);
  check((await page.locator("[data-built-open]").count()) === 0, `${say} what has not passed cannot be signed as verified`);
  await bench(() => window.__lab.bench.getState().undo());
  await soon(() => page.locator("[data-on-bench][data-fresh=true][data-ok=true]").count(), 300);

  // only a person can say that it works in practice
  await page.locator("[data-built-open]").click();
  await page.locator("[data-sign]").click();
  check((await page.locator("[data-built-form] [aria-invalid=true]").count()) === 3 && !(await bench(() => window.__lab.bench.getState().design.built)), `${say} without name, day and measured value nothing is signed`);
  await page.locator("[data-built-form] input[type=text]").first().fill("Student A");
  await page.locator("[data-built-form] input[type=date]").fill("2025-11-03");
  await page.locator("[data-built-form] input[type=checkbox]").check();
  await page.locator("[data-got=vo]").fill("7.2");
  await page.locator("[data-sign]").click();
  check((await track("sim")) && (await page.locator("[data-got=vo][aria-invalid=true]").count()) === 1, `${say} a measured value outside the wish verifies nothing`);
  await page.locator("[data-got=vo]").fill(T("5.04", "٥٫٠٤"));
  await page.locator("[data-sign]").click();
  check((await track("real")) && /Student A.*2025-11-03/s.test(await page.locator("[data-built=yes]").innerText()), `${say} signed with name, day and value, it is verified in practice`);
  await onBench.selectOption("1000");
  check((await soon(() => page.locator("[data-built=old]").count())) && !(await page.locator("[data-track=real]").count()), `${say} the signature is of that circuit only`);
  await bench(() => window.__lab.bench.getState().undo());
  check(await track("real"), `${say} and holds again when the circuit is the same again`);

  // the sheet of the design on the bench
  await page.locator("[data-sheet]").click();
  await page.locator("[data-review]").waitFor();
  check((await page.locator("[data-role=R2] select").inputValue()) === was && (await bench(() => window.__lab.bench.getState().design.kind)) === "divider", `${say} its design sheet can be read again; the bench stays`);
  check(!asked.filter((u) => !u.startsWith("blob:") && !/_next\/static|\.js|\/art\/[\w-]+\.webp$/.test(u)).length, `${say} nothing was sent anywhere`, asked);

  // closed: nothing is simulated for it
  await page.getByRole("button", { name: /^(Close|إغلاق)$/ }).last().click();
  const seen = await bench(() => window.__lab.bench.getState().design.checked.version);
  await bench(() => window.__lab.bench.getState().setPartValue("R2", { value: 1000 }));
  await page.waitForTimeout(900);
  check((await bench(() => window.__lab.bench.getState().design.checked.version)) === seen, `${say} a closed panel checks nothing`);
  await bench(() => window.__lab.bench.getState().undo());
  // a reload
  await page.reload();
  await ready(page);
  await openIt();
  check((await track("real")) && (await page.locator("[data-wishes]").innerText()).includes("5 V"), `${say} after a reload the design, its wishes and the signature are there`);
  // a challenge has the bench
  await page.getByRole("button", { name: /^(Close|إغلاق)$/ }).last().click();
  await lab(page, () => window.__lab.bench.getState().setPanel("hunt"));
  await page.locator("[data-hunt]").first().click();
  await page.waitForFunction(() => window.__lab.bench.getState().stash);
  await lab(page, () => window.__lab.bench.getState().setPanel("experiment"));
  await page.locator("aside h2").first().waitFor();
  check(await soon(() => page.locator("[data-design]").count().then((n) => n === 0)), `${say} during a challenge no design can be made`);
  await lab(page, () => window.__lab.bench.getState().returnBench());
  check((await bench(() => window.__lab.bench.getState().design?.built?.by)) === "Student A", `${say} and it is back afterwards`);
  check(!problems.length, `${say} no console errors`, problems.slice(0, 5));
  await ctx.close();
}
/** every one of the nine circuits through the page: designed, passed, placed, and the bench agrees */
async function nine() {
  const { ctx, page, problems } = await open("desktop");
  await ready(page);
  await lab(page, () => window.__lab.bench.getState().setLang("en"));
  await toDesign(page);
  const wishes = {
    divider: { vs: "9", vo: "3.3", rl: "10k" }, led: { vs: "5" }, lowpass: { fc: "1000" }, highpass: { fc: "300" }, zener: { vs: "12", vo: "5.1", i: "10" },
    half: { i: "5" }, bridge: { i: "20" }, ce: { vs: "12", gain: "30", rl: "10000" }, switch: { vs: "12" },
  };
  const bad = [];
  for (const [k, w] of Object.entries(wishes)) {
    await page.locator(`[data-choose=${k}]`).click();
    for (const [id, v] of Object.entries(w)) {
      const u = page.locator(`[data-field=${id}] select`);
      if (await u.count()) await u.selectOption("1");
      await page.locator(`[data-field=${id}] input[type=text]`).fill(v);
    }
    const t0 = Date.now();
    await page.locator("[data-go]").click();
    await page.locator("[data-review]").waitFor({ timeout: 15000 });
    const ms = Date.now() - t0;
    const ok = await page.locator("[data-review][data-ok=true]").count();
    await page.locator("[data-place]").click();
    await settled(page);
    const live = await soon(() => page.locator("[data-on-bench][data-fresh=true][data-ok=true]").count(), 200);
    const s = await lab(page, () => ((x) => ({ err: x.error, over: x.readings.overload, hot: x.readings.stress.map((q) => q.id) }))(window.__lab.sim.getState()));
    if (!ok || !live || s.err || s.over.length || s.hot.length || ms > 6000) bad.push({ k, ok, live, ms, ...s });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/design-${k}.png` });
    await page.locator("[data-other]").click();
  }
  check(!bad.length, "design: all nine circuits are designed, pass, stand on the bench and run there without an overload", bad);
  check(!problems.length, "design: no console errors in the nine circuits", problems.slice(0, 5));
  await ctx.close();
}
/** the drawer holds the whole E12 series, and a placed part can be exchanged where its values are read */
async function drawer(kind) {
  const { ctx, page, problems } = await open(kind);
  await ready(page);
  await lab(page, () => (window.__lab.bench.getState().setLang("en"), window.__lab.bench.getState().setModule("breadboard"), window.__lab.ui.setState({ partsOpen: true })));
  const all = page.locator("[data-all-values]");
  check((await page.locator(".value-chip").count()) === 11 && (await all.locator("option").count()) === 61, `${kind} drawer: eleven resistors at hand, the whole E12 series in the list`);
  await all.selectOption("27000");
  await page.getByRole("button", { name: "Place on the board" }).click();
  await lab(page, () => (window.__lab.bench.getState().clickJack("m:bb.a3"), window.__lab.bench.getState().clickJack("m:bb.a7")));
  const part = () => lab(page, () => ((p) => [p.value, p.label, p.id])(window.__lab.bench.getState().customParts[0]));
  const a = await part();
  await lab(page, () => (window.__lab.bench.getState().cancel(), window.__lab.bench.getState().cancel(), window.__lab.ui.getState().setSchematic(true)));
  await settled(page);
  await lab(page, (id) => window.__lab.live.getState().select({ kind: "part", id: `u.${id}` }), a[2]);
  await page.locator(`[data-value-of="${a[2]}"]`).selectOption("33000");
  const b = await part();
  check(a.slice(0, 2).join() === "27000,27K" && b.slice(0, 2).join() === "33000,33K", `${kind} drawer: a resistor of the series is placed, then exchanged in the inspector`, [a, b]);
  await lab(page, () => (window.__lab.ui.getState().setSchematic(false), window.__lab.ui.setState({ partsOpen: true })));
  await page.locator("[data-design-here]").click();
  check(await soon(() => page.locator("[data-design-page=choose]").count()), `${kind} drawer: it leads to the design page`);
  check(!problems.length, `${kind} drawer: no console errors`, problems.slice(0, 5));
  await ctx.close();
}
/** the whole way without a mouse */
async function designKeys(lang) {
  const { ctx, page } = await open("desktop");
  await ready(page);
  await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
  await page.locator('[data-tour="experiments"]').focus();
  await page.keyboard.press("Enter");
  await page.locator("[data-design]").focus();
  await page.keyboard.press("Enter");
  await page.locator("[data-choose=led]").focus();
  await page.keyboard.press("Enter");
  const tabTo = async (sel) => {
    for (let k = 0; k < 60; k++) {
      if (await lab(page, (s) => !!document.activeElement.closest(s), sel)) return true;
      await page.keyboard.press("Tab");
    }
    return false;
  };
  const a = await tabTo("[data-field=vs] input");
  await page.keyboard.type("9");
  await page.keyboard.press("Enter");
  await page.locator("[data-review]").waitFor();
  const b = await tabTo("[data-place]");
  await page.keyboard.press("Enter");
  await page.locator("[data-on-bench]").waitFor();
  check(a && b && (await lab(page, () => window.__lab.bench.getState().design?.kind)) === "led", `keyboard ${lang}: a circuit is chosen, described and placed without a mouse`);
  const names = await lab(page, () => [...document.querySelectorAll("aside button, aside select, aside input, aside summary")].filter((e) => !(e.getAttribute("aria-label") || e.textContent.trim() || e.labels?.length)).length);
  check(!names, `keyboard ${lang}: every control of the design page has a name`);
  await ctx.close();
}

const PARTS = {
  design: () => Promise.all([design("desktop", "en"), design("phone", "ar"), nine(), drawer("desktop"), drawer("phone"), designKeys("ar"), designKeys("en")]),
  micro: () => Promise.all([micro("desktop", "en"), micro("phone", "ar"), microKeys("ar"), microKeys("en")]),
  walk: () => Promise.all([walk("desktop", ["ex1", "ex2", "ex3", "ex7"]), walk("desktop", ["ex4", "ex5", "ex6", "rc"]), walk("phone", ["ex1", "ex2", "ex3", "ex4", "ex5", "ex6", "ex7", "rc"])]),
  hands: () => Promise.all([hands("desktop"), hands("phone"), trouble()]),
  views: () => Promise.all([views("desktop", "en"), views("phone", "ar"), calm()]),
  instruments: () => Promise.all([instruments("desktop", "en"), instruments("phone", "ar")]),
  workspace: () => Promise.all([workspace("desktop", "en"), workspace("phone", "ar"), workspace("phone", "en")]),
  hunt: () => Promise.all([hunt("desktop", "en"), hunt("phone", "ar")]),
  guide: () => Promise.all([guide("desktop", "ar"), guide("phone", "ar"), guide("phone", "en")]),
  tour: () => Promise.all([tour("desktop", "en"), tour("desktop", "ar"), tour("phone", "ar")]),
  desk: () => Promise.all([surfaces("desktop", "ar"), surfaces("desktop", "en")]),
  touch: () => Promise.all([surfaces("phone", "ar"), surfaces("phone", "en"), surfaces("small", "ar")]),
  wide: () => Promise.all([surfaces("side", "ar"), surfaces("side", "en"), surfaces("tablet", "ar"), surfaces("tablet", "en")]),
  keys: () => Promise.all([keys("ar"), keys("en"), still()]),
  offline: () => Promise.all([offline("desktop"), offline("phone"), missing(), appearance()]),
  ...clarity({ open, ready, settled, lab, soon, check, choose, openFold, showCards }),
  ...parts3d({ open, ready, lab, soon, check }),
  ...first({ open, ready, lab, soon, check }),
  ...phoneBar({ browser, devices, URL_, ready, settled, lab, soon, check }),
  ...places({ open, ready, settled, lab, soon, check, URL_, openFold, showCards }),
  visit,
};
try {
  const chosen = process.env.ONLY?.split(",") ?? Object.keys(PARTS);
  for (const p of chosen) if (!PARTS[p]) throw new Error(`no part "${p}"; there are ${Object.keys(PARTS).join(", ")}`);
  for (const p of chosen) await PARTS[p]();
} catch (e) {
  failed++;
  console.log("FAIL the suite stopped:", e);
} finally {
  await browser.close();
  if (server) process.kill(-server.pid);
}
console.log(failed ? `\n${failed} FAILURE(S)` : "\nALL PASS");
process.exit(failed ? 1 : 0);
