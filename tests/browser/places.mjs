/** Addresses, the size of the text, the first page and small faults of the interface audit. Called from run.mjs with its helpers. */
export function places({ open, ready, settled, lab, soon, check, URL_, openFold, showCards }) {
  const hash = (page) => page.evaluate(() => location.hash);
  const speak = (page, lang) => lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);

  /** every place has an address: Back, a copied link, and what is not a place */
  async function address(kind, lang) {
    const say = `${kind}/${lang} addresses`;
    const { ctx, page, problems } = await open(kind);
    await ready(page);
    await speak(page, lang);
    const is = (to) => soon(async () => (await hash(page)) === to);
    const at = () => lab(page, () => { const s = window.__lab.bench.getState(); return [s.panel, s.experimentId, s.step, s.work[s.experimentId]?.stage, window.__lab.ui.getState().expList].join(); });
    // what follows starts from the bench: a phone has the places at its foot
    await page.locator('[data-tour="experiments"]').click();
    check(await is("#/experiments"), `${say}: the list has one`, await hash(page));
    await page.locator('aside [data-experiment="ex1"]').first().click();
    check(await is("#/ex1/test/prepare"), `${say}: an experiment opens at its first circuit`, await hash(page));
    await page.locator('[data-stage="do"]').click();
    check(await is("#/ex1/test/1"), `${say}: a step at the bench`, await hash(page));
    if (await page.locator("[data-expand]").count()) await page.locator("[data-expand]").click();
    await page.locator('[data-stage="analyze"]').click();
    check(await is("#/ex1/test/analyze"), `${say}: the comparison with theory`, await hash(page));
    const wires = await lab(page, () => (window.__lab.bench.getState().addWire("tr:ps.p5", "tr:vr1.a"), window.__lab.bench.getState().wires.length));
    await page.goBack();
    check((await is("#/ex1/test/1")) && (await at()) === "experiment,ex1,0,do,false", `${say}: Back returns to the step`, [await hash(page), await at()]);
    check((await lab(page, () => window.__lab.bench.getState().wires.length)) === wires, `${say}: and leaves the bench as it is`);
    await page.goBack();
    await page.goBack();
    check((await is("#/experiments")) && (await at()).startsWith("experiment") && (await at()).endsWith("true"), `${say}: twice more, and the list is back`, [await hash(page), await at()]);
    await page.goBack();
    check((await is("")) && (await at()).startsWith("none") && (await page.evaluate(() => !!window.__lab)), `${say}: then the bench, still in the lab`, [await hash(page), await at()]);
    await page.goForward();
    await page.goForward();
    await page.goForward();
    check((await is("#/ex1/test/1")) && (await at()).startsWith("experiment,ex1,0,do"), `${say}: and Forward goes on again`, [await hash(page), await at()]);

    // a copied link in a browser that has never seen the lab
    const other = await open(kind, { to: "#/ex6/cas/2" });
    await ready(other.page);
    await speak(other.page, lang);
    const want = await lab(other.page, () => { const e = window.__lab.EXPERIMENTS.find((x) => x.id === "ex6"); return e.steps.length - 1; });
    check(await soon(async () => (await lab(other.page, () => { const s = window.__lab.bench.getState(); return [s.panel, s.experimentId, s.step, s.work.ex6?.stage, s.moduleId === window.__lab.EXPERIMENTS.find((x) => x.id === "ex6").module].join(); })) === `experiment,ex6,${want},do,true`), `${say}: a copied link opens the same step, on its board`);
    check(await soon(() => other.page.locator("[data-strip], [data-checklist]").count()), `${say}: with its list`);
    // every step of every experiment comes back from its own address
    if (kind === "desktop") {
      const wrong = await lab(other.page, async () => {
        const { bench, EXPERIMENTS, circuitsOf } = window.__lab;
        const bad = [], till = async (f) => { for (let k = 0; k < 80 && !f(); k++) await new Promise((r) => setTimeout(r, 10)); }, seen = new Set();
        for (const e of EXPERIMENTS)
          for (const c of circuitsOf(e))
            for (const i of c.idx) {
              bench.getState().setExperiment(e.id);
              bench.getState().setWork(e.id, () => ({ stage: "do", circuit: c.id }));
              bench.getState().setStep(i);
              bench.setState({ panel: "experiment" });
              const want = `#/${e.id}/${c.id}/${c.idx.indexOf(i) + 1}`;
              await till(() => location.hash === want);
              const h = location.hash;
              seen.add(h);
              bench.setState({ panel: "none" });
              await till(() => !location.hash);
              location.hash = h;
              await till(() => bench.getState().panel === "experiment");
              await new Promise((r) => setTimeout(r, 20));
              const s = bench.getState();
              if (!h || s.panel !== "experiment" || s.experimentId !== e.id || s.step !== i || s.work[e.id].circuit !== c.id) bad.push([h, s.panel, s.experimentId, s.step, i]);
            }
        return { bad, n: seen.size, steps: EXPERIMENTS.reduce((n, e) => n + e.steps.length, 0) };
      });
      check(!wrong.bad.length && wrong.n === wrong.steps, `${say}: each of the ${wrong.steps} steps has its own, and it leads back there`, wrong);
    }
    // a link to the report that the lab once had leads to the page that took its place
    await other.page.evaluate(() => (location.hash = "#/ex2/report"));
    check(await soon(async () => (await lab(other.page, () => { const s = window.__lab.bench.getState(); return [s.panel, s.experimentId, s.work.ex2?.stage].join(); })) === "experiment,ex2,analyze"), `${say}: an old link to a report opens the analysis`);
    for (const [to, panel] of [["#/help", "help"], ["#/saved", "saves"], ["#/instruments", "none"], ["#/fault-hunt", "hunt"], ["#/design", "design"]]) {
      await other.page.evaluate((h) => (location.hash = h), to);
      check(await soon(async () => (await lab(other.page, () => window.__lab.bench.getState().panel)) === panel), `${say}: ${to}`);
    }
    // what is no place is not left in the address, and nothing breaks
    await other.page.evaluate(() => (location.hash = "#/ex99/x/1"));
    check(await soon(async () => (await hash(other.page)) === "#/design"), `${say}: an unknown one after # changes nothing`, await hash(other.page));
    // the links of the backend are not ours to rewrite
    await other.page.evaluate(() => (location.hash = "#join=ABCDEFGH"));
    await other.page.waitForTimeout(150);
    check((await hash(other.page)) === "#join=ABCDEFGH", `${say}: a course link is left as it is`, await hash(other.page));

    // Back during the tour ends it, and the student's own bench is back
    await page.goto(`${URL_}#/help`);
    await page.locator("[data-tour-again]").click();
    await page.waitForSelector('[data-tour-step="move"]');
    await page.goBack();
    check((await soon(async () => !(await page.locator("[data-coach]").count()))) && (await lab(page, () => { const s = window.__lab.bench.getState(); return !s.stash && s.wires.length; })) === wires, `${say}: Back out of the tour gives back one's own bench`, await lab(page, () => [window.__lab.bench.getState().stash?.by, window.__lab.bench.getState().wires.length]));

    check(![...problems, ...other.problems].length, `${say}: no console errors`, [...problems, ...other.problems].slice(0, 5));
    // an address that is no page at all
    const res = await page.goto(`${URL_}experiments`);
    const text = await page.locator("main").innerText();
    check(res.status() === 404 && /There is no page/.test(text) && /لا توجد صفحة/.test(text) && !(await page.locator("#lab-slow").isVisible()), `${say}: an unknown page says so in both languages`, text);
    await page.locator("[data-lost] a").click();
    await ready(page);
    check(new URL(page.url()).pathname === "/" && !!(await page.locator("[data-topbar]").count()), `${say}: and leads to the lab`);
    await Promise.all([ctx.close(), other.ctx.close()]);
  }

  /** text at 150% everywhere: remembered, larger, and nothing out of reach */
  async function text(kind, lang) {
    const say = `${kind}/${lang} text size`;
    const { ctx, page, problems } = await open(kind);
    await ready(page);
    await speak(page, lang);
    const px = (sel) => page.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    // a word of the bars: the places on a wide screen; on a phone, whose bars are signs alone, a line of the menu
    const hand = kind === "phone" || kind === "side";
    const word = async () => {
      if (!hand) return px("[data-tour=experiments]");
      const shut = !(await page.locator("[data-more-menu]").count());
      if (shut) await page.locator("[data-more]").click();
      const v = await px("[data-more-menu] [data-tour=help]");
      if (shut) await page.locator("[data-more]").click();
      return v;
    };
    const was = await word();
    // by their middles: a sign is a little higher than a word beside it. An upright tablet has the places in a row of their own
    const rows = () => page.locator("[data-topbar] button").evaluateAll((l) => l.map((b) => { const r = b.getBoundingClientRect(); return r.top + r.height / 2; }).sort((a, b) => a - b).filter((y, i, all) => !i || y - all[i - 1] > 8).length);
    check((await rows()) === (kind === "tablet" ? 2 : 1), `${say}: at 100% the bar is ${kind === "tablet" ? "two rows" : "one row"}`, await rows());
    // a desktop's bars put the words under the icons when they are that large, in the size of such words
    const larger = (now) => (kind === "desktop" ? now > was * 1.25 : Math.abs(now / was - 1.5) < 0.02);
    await page.locator("[data-more]").click();
    check((await page.locator("[data-text-size]").count()) === 4 && (await page.locator('[data-text-size="100"]').getAttribute("aria-checked")) === "true", `${say}: four sizes under More`);
    await page.locator('[data-text-size="150"]').click();
    check(larger(await word()), `${say}: the words of the bars are half as large again`, [was, await word()]);
    await page.reload();
    await ready(page);
    check(larger(await word()), `${say}: remembered on the device`);
    const out = async (where) => {
      await page.waitForTimeout(450);
      // a page that slides in is measured where it comes to rest
      await page.evaluate(() => Promise.all([...document.querySelectorAll("aside, [data-strip], .page")].flatMap((e) => e.getAnimations()).filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
      const bad = await page.evaluate(() => {
        const inScroller = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true; return false; };
        const shown = [...document.querySelectorAll("main button, main select, main input, main a")].filter((e) => !e.closest("[data-bench]") && e.offsetParent && e.getBoundingClientRect().width);
        // a card that lies askew is measured by its own width; the fan of experiments is turned by the numbers under it
        const off = shown.filter((e) => { const r = e.getBoundingClientRect(), mid = r.left + r.width / 2, half = Math.min(r.width, e.offsetWidth || r.width) / 2; return (mid - half < -1 || mid + half > innerWidth + 1) && !inScroller(e) && !e.closest(".fan"); });
        // the tools stand below, or beside the page: what is open meets neither them nor the bar at the top. Under a sheet over the whole height they are put away
        const box = (s) => { const e = document.querySelector(s); return e && getComputedStyle(e).visibility !== "hidden" && e.getBoundingClientRect().width ? e.getBoundingClientRect() : null; };
        const [bar, dock] = [box("[data-topbar]"), box("[data-dock]")];
        const phoneOnSide = innerHeight < 520;
        const over = ["aside[data-side]", "[data-strip]", "[data-analysis-dock]"].filter((s) => { const r = box(s); return r && !phoneOnSide && (r.top < bar.bottom - 2 || (dock && r.left < dock.right - 2 && r.right > dock.left + 2 && r.top < dock.bottom - 2 && r.bottom > dock.top + 2)); });
        return { off: off.map((e) => (e.getAttribute("aria-label") || e.textContent).trim().slice(0, 24)), over, wide: document.documentElement.scrollWidth > innerWidth };
      });
      check(!bad.off.length && !bad.over.length && !bad.wide, `${say} 150%, ${where}: nothing off the screen or over the bars`, bad);
    };
    await out("the bench");
    await page.locator("[data-more]").click();
    await out("More");
    await page.keyboard.press("Escape");
    for (const [name, h] of [["experiments", "#/experiments"], ["predictions", "#/ex1/fwd/prepare"], ["a step", "#/ex1/fwd/1"], ["analysis", "#/ex1/fwd/analyze"], ["home", "#/home"], ["saved work", "#/saved"], ["help", "#/help"], ["oscilloscope", "#/oscilloscope"], ["Fault Hunt", "#/fault-hunt"], ["design", "#/design"], ["microscope", "#/microscope"]]) {
      await page.evaluate((x) => (location.hash = x), h);
      await page.locator("aside, [data-strip]").first().waitFor();
      await out(name);
    }
    // the bench stays clear of the larger bars, and a needed socket is still in sight
    await page.evaluate(() => (location.hash = "#/ex1/fwd/1"));
    await page.waitForTimeout(900);
    const seen = await page.evaluate(() => {
      const r = document.querySelector('[data-jack="tr:ps.p12"]').getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return { free: !!document.elementFromPoint(x, y)?.closest("[data-bench]"), x, y };
    });
    check(seen.free, `${say} 150%: the socket of a step is in sight`, seen);
    await page.evaluate(() => (location.hash = ""));
    await page.locator("[data-inside]").click();
    await out("Inside View");
    await lab(page, () => window.__lab.ui.getState().setInside(false));
    await page.locator("[data-more]").click();
    await page.locator('[data-text-size="100"]').click();
    check(Math.abs((await word()) - was) < 0.05 && !(await page.evaluate(() => localStorage.getItem("mosul-elab-text"))), `${say}: and back to 100%`);
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  /** the first page is a dialog with one thing to do */
  async function door(kind, lang) {
    const say = `${kind}/${lang} first page`;
    const { ctx, page, problems } = await open(kind, { enter: false, prepare: (p) => p.addInitScript(() => localStorage.setItem("mosul-elab-welcomed", "1")) });
    await ready(page);
    await speak(page, lang);
    const d = page.getByRole("dialog");
    const name = await d.evaluate((e) => [e.getAttribute("aria-modal"), document.getElementById(e.getAttribute("aria-labelledby"))?.textContent.trim()]);
    check(name[0] === "true" && name[1], `${say}: a dialog with a name`, name);
    check(await soon(() => page.evaluate(() => document.activeElement?.hasAttribute("data-enter"))), `${say}: the focus is on Enter the lab`);
    const reached = [];
    for (let k = 0; k < 8; k++) {
      await page.keyboard.press("Tab");
      reached.push(await page.evaluate(() => { const e = document.activeElement; return e === document.body || !!e?.closest("[role=dialog]"); }));
    }
    check(reached.every(Boolean) && (await page.evaluate(() => !!document.querySelector("[data-topbar]").closest("[inert]"))), `${say}: nothing behind it is reached with Tab`, reached);
    await page.locator("[data-enter]").focus();
    await soon(() => page.locator('[data-enter][aria-disabled="false"]').count());
    await page.keyboard.press("Enter");
    check((await soon(async () => !(await d.count()))) && !(await page.locator("[inert] [data-topbar]").count()), `${say}: Enter opens the lab, and the lab is usable`);
    check(await page.evaluate(() => !!document.activeElement?.closest("[data-topbar], aside")), `${say}: the keyboard goes on there`, await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  /** the tour says what was connected instead */
  async function slip(kind, lang) {
    const say = `${kind}/${lang} tour`;
    const { ctx, page } = await open(kind, { to: "#/help" });
    await ready(page);
    await speak(page, lang);
    await page.locator("[data-tour-again]").click();
    await page.waitForSelector('[data-tour-step="move"]');
    await page.waitForTimeout(2200); // the rest of the lab arrives meanwhile
    check(await page.locator("[data-tour-step]").count(), `${say}: started at once after a link to Help, it goes on`);
    while (!(await page.locator('[data-tour-step="cord"]').count())) await page.locator("[data-tour-next]").click();
    await page.waitForTimeout(700);
    const says = async () => (await page.locator("[data-tour-slip]").innerText().catch(() => "")).replace(/[\u2066-\u2069]/g, "");
    await lab(page, () => window.__lab.bench.getState().addWire("tr:ps.p5", "tr:vr2.a"));
    check(await soon(async () => /VR2/.test(await says()) && /VR1/.test(await says()) && /✕/.test(await says())), `${say}: +5 V to VR2 instead of VR1: both are named, and how to take the cord out`, await says());
    check((await page.locator('[data-tour-step="cord"]').getAttribute("data-done")) === "false", `${say}: and the step is not done`);
    await lab(page, () => { const s = window.__lab.bench.getState(); s.removeWire(s.wires.at(-1).id); });
    check(await soon(async () => !(await says())), `${say}: the remark goes with the cord`);
    await lab(page, () => window.__lab.bench.getState().addWire("tr:vr1.a", "tr:ps.p5"));
    check(await soon(async () => (await page.locator('[data-tour-step="cord"]').getAttribute("data-done")) === "true"), `${say}: laid the other way round it is right`);
    while (!(await page.locator('[data-tour-step="meter"]').count())) await page.locator("[data-tour-next]").click();
    await lab(page, () => (window.__lab.bench.getState().pickLead("dmm.v"), window.__lab.bench.getState().clickJack("tr:vr1.c")));
    check(await soon(async () => /VR1/.test(await says()) && !/✕/.test(await says())), `${say}: the same for a lead of the multimeter`, await says());
    await ctx.close();
  }

  /** no label of a drawing is cut off */
  async function drawn(lang) {
    const say = `desktop/${lang} drawings`;
    const { ctx, page } = await open("desktop");
    await ready(page);
    await speak(page, lang);
    const cut = [];
    let n = 0;
    for (const ex of await lab(page, () => window.__lab.EXPERIMENTS.map((e) => e.id))) {
      await page.evaluate((h) => (location.hash = h), `#/${ex}`);
      await showCards(page);
      await page.locator("aside [data-card] svg").first().waitFor();
      await page.waitForTimeout(150);
      const r = await page.evaluate(() => [...document.querySelectorAll("aside [data-card] svg")].flatMap((s) => { const b = s.getBoundingClientRect(); return [...s.querySelectorAll("text")].map((t) => { const q = t.getBoundingClientRect(); return [t.textContent.trim(), Math.round(Math.max(b.left - q.left, q.right - b.right, b.top - q.top, q.bottom - b.bottom) * 10) / 10]; }); }));
      n += r.length;
      cut.push(...r.filter(([, d]) => d > 0.5).map((x) => [ex, ...x]));
    }
    check(n > 100 && !cut.length, `${say}: none of the ${n} labels of the circuits is cut off`, cut);
    await ctx.close();
  }

  return {
    address: () => Promise.all([address("desktop", "en"), address("phone", "ar")]),
    text: () => Promise.all([text("phone", "ar"), text("phone", "en"), text("side", "ar"), text("tablet", "en"), text("tablet", "ar"), text("desktop", "ar")]),
    door: () => Promise.all([door("desktop", "en"), door("phone", "ar"), slip("desktop", "en"), slip("phone", "ar"), drawn("ar"), drawn("en")]),
  };
}
