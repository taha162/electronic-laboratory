/**
 * The production build in a real browser, on a desktop and an iPhone-sized touch screen.
 *   npm run build && npm run test:browser            starts the build itself on port 3123
 *   LAB_URL=https://… npm run test:browser           tests a deployed site instead
 * Needs Playwright with Chromium (not a dependency of the app).
 */
import { createRequire } from "node:module";
import { execSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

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

/** a page past the intro, with every console problem collected */
async function open(kind, { enter = true, prepare } = {}) {
  const ctx = await browser.newContext(kind === "phone" ? { ...devices["iPhone 13"] } : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(`exception: ${e.message}`));
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(`${m.type()}: ${m.text()}`));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  if (enter)
    await page.addInitScript(() => {
      localStorage.setItem("mosul-elab-welcomed", "1");
      sessionStorage.setItem("mosul-elab-entered", "1");
    });
  await prepare?.(page, ctx);
  await page.goto(URL_, { waitUntil: "load" });
  return { ctx, page, problems };
}
const ready = (page) => page.waitForFunction(() => window.__lab?.ui.getState().ready && window.__lab.sim.getState().version > 0, null, { timeout: 60000 });
const settled = (page) => page.waitForTimeout(60).then(() => page.waitForFunction(() => !window.__lab.sim.getState().busy, null, { timeout: 30000 }));
const lab = (page, f, a) => page.evaluate(f, a);

/** every step through the experiment panel: Show me, Check, and what the instruments then say */
async function walk(kind, ids) {
  const { ctx, page, problems } = await open(kind);
  await ready(page);
  const exps = (await lab(page, () => window.__lab.EXPERIMENTS.map((e) => ({ id: e.id, n: e.steps.length })))).filter((e) => ids.includes(e.id));
  await lab(page, () => window.__lab.bench.getState().setPanel("experiment"));
  for (const { id, n } of exps) {
    const bad = [];
    for (let i = 0; i < n; i++) {
      await lab(page, ([id, i]) => {
        const { bench, ui } = window.__lab;
        bench.getState().setExperiment(id);
        bench.getState().setStep(i);
        ui.getState().setCircuit(null);
      }, [id, i]);
      // open the card that holds the step, as a student does
      if (await page.locator("[data-card]").count()) await page.locator(`[data-card][data-steps~="${i}"]`).first().click();
      await lab(page, (i) => window.__lab.bench.getState().setStep(i), i);
      const v = await lab(page, () => window.__lab.sim.getState().version);
      await page.locator("button").filter({ hasText: /^\s*(أرني|Show me)/ }).first().click();
      await page.waitForFunction((v) => window.__lab.sim.getState().version > v, v, { timeout: 5000 }).catch(() => {});
      await settled(page);
      await page.locator("button").filter({ hasText: /افحص|Check/ }).first().click();
      const ok = await page.getByText(/جميع التوصيلات المطلوبة موجودة|All required connections/).first().isVisible().catch(() => false);
      const s = await lab(page, () => {
        const x = window.__lab.sim.getState();
        return { error: x.error, unsettled: x.unsettled, overload: x.readings.overload, stress: x.readings.stress.map((q) => q.id), ms: x.result?.stats.ms, wide: document.documentElement.scrollWidth > innerWidth };
      });
      if (!ok || s.error || s.unsettled || s.overload.length || s.stress.length || s.wide) bad.push({ step: i, check: ok, ...s });
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${kind}-${id}-${i}.png` });
    }
    check(!bad.length, `${kind}: ${id}, ${n} steps wired by Show me, checked and simulated`, bad);
  }
  check(!problems.length, `${kind}: no console errors in ${ids.join(", ")}`, problems.slice(0, 5));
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
    const over = await page.evaluate(() => {
      const s = [...document.querySelectorAll("div")].filter((d) => /MNA \d/.test(d.textContent) && !d.querySelector("div"))[0].getBoundingClientRect();
      return [...document.querySelectorAll("button, select")].filter((b) => { const r = b.getBoundingClientRect(); return r.width && r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top; }).length;
    });
    check(!over, "desktop: the solver's status line covers no control", over);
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
    b.setExperiment("ex1");
    if (b.panel !== "experiment") b.setPanel("experiment");
  });
  await page.waitForTimeout(300);
  await page.locator("[data-card]").first().click();
  const cells = page.locator("table input");
  for (const [k, v] of [[0, "0.5"], [1, "0.6"], [2, "0.7"]]) await cells.nth(k).fill(v);
  await cells.nth(0).focus();
  const chip = page.locator("button.chip").filter({ hasText: "DMM 1" });
  await chip.first().click();
  check((await cells.nth(0).inputValue()) === "12.00", `${kind}: a live reading drops into the table cell`, await cells.nth(0).inputValue());
  await page.locator("button").filter({ hasText: /Plot/ }).first().click();
  check((await page.locator("aside svg circle").count()) > 0, `${kind}: the chart plots the typed values`);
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
      await page.waitForTimeout(400);
      const box = await page.locator(".sheet-in").first().boundingBox();
      const v = page.viewportSize();
      check(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= v.width + 1 && box.y + box.height <= v.height + 1, `${kind} ${lang}: the ${p} panel fits the screen`, box);
      await page.locator(".sheet-in").first().getByRole("button", { name: /^(إغلاق|Close)$/ }).first().click({ timeout: 3000 }).catch(() => {});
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
  for (const [name, value] of [["unreadable", "{oops"], ["wrong shapes", JSON.stringify({ version: 5, state: { moduleId: "gone", saves: [{ id: 1 }, null], knobs: null, leads: null } })]]) {
    const { ctx, page, problems } = await open("desktop", { prepare: (p) => p.addInitScript((v) => { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.setItem("mosul-elab-bench-v2", v); } }, value) });
    const ok = await ready(page).then(() => true, () => false);
    await lab(page, () => window.__lab?.bench.getState().setPanel("saves")).catch(() => {});
    await page.waitForTimeout(300);
    check(ok && !problems.some((p) => p.startsWith("exception")), `browser storage ${name}: the lab still opens`, problems.slice(0, 3));
    await ctx.close();
  }
}

/** a first visit, and how quickly the bench answers on a slow phone */
async function visit() {
  const { ctx, page, problems } = await open("phone", { enter: false });
  const go = page.getByRole("button", { name: /ادخل|دخول|Enter/ }).first();
  await go.waitFor({ timeout: 30000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/intro.png` });
  await go.click();
  await ready(page);
  check(true, "first visit: the intro leads into the lab");
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await lab(page, () => {
    const { bench, applyStep, EXPERIMENTS } = window.__lab;
    const e = EXPERIMENTS.find((x) => x.id === "ex6");
    applyStep(e.module, e.steps[0]);
  });
  await settled(page);
  const ms = await page.evaluate(async () => {
    const { bench } = window.__lab;
    const out = { knob: [], wire: [] };
    const painted = () => new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(performance.now()); c.port2.postMessage(0); }));
    for (let k = 0; k < 12; k++) {
      let t = performance.now();
      bench.getState().setKnob("vr2", 0.3 + k * 0.03);
      out.knob.push((await painted()) - t);
      await new Promise((r) => setTimeout(r, 120));
      t = performance.now();
      if (k % 2) bench.getState().undo();
      else bench.getState().addWire("tr:ps.p5", "tr:vr4.a");
      out.wire.push((await painted()) - t);
      await new Promise((r) => setTimeout(r, 120));
    }
    const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length * 0.9)];
    return { knob: med(out.knob), wire: med(out.wire) };
  });
  console.log(`     90th percentile to the next painted frame, CPU slowed 4×: knob ${ms.knob.toFixed(0)} ms, cord ${ms.wire.toFixed(0)} ms`);
  check(ms.knob < 100 && ms.wire < 100, "a knob or a cord shows within 100 ms on a slowed CPU", ms);
  check(!problems.length, "first visit: no console errors", problems.slice(0, 5));
  await ctx.close();
}

try {
  await Promise.all([walk("desktop", ["ex1", "ex2", "ex3", "ex7"]), walk("desktop", ["ex4", "ex5", "ex6", "rc"]), walk("phone", ["ex1", "ex2", "ex3", "ex4", "ex5", "ex6", "ex7", "rc"])]);
  await Promise.all([hands("desktop"), hands("phone"), trouble()]);
  await visit(); // alone, it measures time
} catch (e) {
  failed++;
  console.log("FAIL the suite stopped:", e);
} finally {
  await browser.close();
  if (server) process.kill(-server.pid);
}
console.log(failed ? `\n${failed} FAILURE(S)` : "\nALL PASS");
process.exit(failed ? 1 : 0);
