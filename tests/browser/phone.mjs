/** The four points of December 2026 about a phone: the current page without a load, the tools in the bar, smaller sizes, the menu. Called from run.mjs. */
export function phoneBar({ browser, devices, URL_, ready, settled, lab, soon, check }) {
  const NAME = /مختبر الدوائر الإلكترونية|Electronic Circuits Lab/;
  const SIZES = {
    phone: { ...devices["iPhone 13"] },
    // the page area of the student's own phone, with the bars of its browser open
    pro: { ...devices["iPhone 13"], viewport: { width: 393, height: 663 } },
    narrow: { ...devices["iPhone SE"], viewport: { width: 320, height: 560 } },
    side: { ...devices["iPhone 13 landscape"], viewport: { width: 750, height: 330 } },
  };
  const open = async (kind, lang) => {
    const ctx = await browser.newContext(SIZES[kind]);
    const page = await ctx.newPage();
    const problems = [];
    page.on("pageerror", (e) => problems.push(`exception: ${e.message}`));
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GL Driver Message .*GPU stall due to ReadPixels/.test(m.text()) && problems.push(`${m.type()}: ${m.text()}`));
    await page.addInitScript(() => (localStorage.setItem("mosul-elab-welcomed", "1"), sessionStorage.setItem("mosul-elab-entered", "1")));
    await page.goto(URL_, { waitUntil: "load" });
    await ready(page);
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    return { ctx, page, problems };
  };
  /** a step wired and powered, with the page of the currents open */
  const current = async (page, ex, i) => {
    await lab(page, ([ex, i]) => {
      const { bench, ui, EXPERIMENTS, applyStep, effectiveStep } = window.__lab;
      const e = EXPERIMENTS.find((q) => q.id === ex), s = effectiveStep(e, i);
      applyStep(s.module ?? e.module, s);
      bench.getState().setPower(true);
      ui.setState({ schematicView: "flow" });
      ui.getState().setFlow(true);
      ui.getState().setInside(true);
    }, [ex, i]);
    await settled(page);
    await page.waitForTimeout(900);
  };

  async function bar(kind, lang) {
    const say = `${kind}/${lang} phone bar`;
    const { ctx, page, problems } = await open(kind, lang);
    await page.waitForTimeout(500);
    const now = () => page.evaluate(() => {
      const seen = (e) => getComputedStyle(e).visibility !== "hidden" && e.getBoundingClientRect().width > 0;
      const keys = [...document.querySelectorAll("[data-topbar] button, [data-dock] button")].filter((e) => seen(e) && !e.closest("[data-nav]") && !e.closest(".popover")).map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height, name: e.getAttribute("aria-label") || e.textContent.trim() }; });
      const sockets = [...document.querySelectorAll('[data-jack^="tr:"], [data-knob]')].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
      return { keys, first: Math.min(...sockets.map((r) => r.top)), text: document.querySelector("[data-topbar]").innerText, root: parseFloat(getComputedStyle(document.documentElement).fontSize) };
    });
    const s = await now();
    const mid = s.keys.map((k) => (k.t + k.b) / 2);
    check(s.keys.length === (kind === "narrow" ? 7 : 8) && s.keys.every((k) => k.name), `${say}: the way back, the tools and the menu`, s.keys.map((k) => k.name));
    check(Math.max(...mid) - Math.min(...mid) < 2, `${say}: all in one row`, mid);
    check(s.keys.every((k) => k.w >= 43.5 && k.h >= 43.5 && k.l >= -0.5 && k.r <= SIZES[kind].viewport.width + 0.5), `${say}: each large enough for a finger and on the screen`, s.keys);
    const x = [...s.keys].sort((a, b) => a.l - b.l);
    check(x.every((k, i) => !i || k.l >= x[i - 1].r - 0.5), `${say}: none over another`, x.map((k) => [k.l, k.r]));
    check(!NAME.test(s.text), `${say}: the name is not over the bench`, s.text);
    check(s.first > Math.max(...s.keys.map((k) => k.b)), `${say}: the row covers no socket and no knob`, [s.first, Math.max(...s.keys.map((k) => k.b))]);
    check(Math.abs(s.root - 14) < 0.1, `${say}: a phone writes smaller than a wide screen`, s.root);
    // every letter of the open pages is still readable
    const least = [];
    for (const h of ["#/home", "#/experiments", "#/ex2", "#/saved", "#/help"]) {
      await page.evaluate((h) => (location.hash = h), h);
      await page.waitForTimeout(500);
      least.push(...(await page.evaluate((h) => {
        const out = [];
        const walk = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode()); ) {
          const e = n.parentElement;
          if (!n.textContent.trim() || e.closest("svg, [data-bench], .sr-only, [aria-hidden=true]") || !e.offsetParent) continue;
          const px = parseFloat(getComputedStyle(e).fontSize);
          // the small letters of a formula stand beside a letter of the full size
          if (px < (e.closest("sub, sup") ? 8.95 : 10.95)) out.push([h, n.textContent.trim().slice(0, 20), px]);
        }
        return out;
      }, h)));
    }
    check(!least.length, `${say}: no letter under 11 px`, least.slice(0, 8));
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  async function menu(kind, lang) {
    const say = `${kind}/${lang} menu`;
    const { ctx, page, problems } = await open(kind, lang);
    await page.locator("[data-more]").click();
    await page.waitForTimeout(500);
    const s = await page.evaluate(() => {
      const m = document.querySelector("[data-more-menu]"), r = m.getBoundingClientRect(), cs = getComputedStyle(m);
      const small = [...m.querySelectorAll("button, select")].map((e) => ({ r: e.getBoundingClientRect(), n: e.getAttribute("aria-label") || e.textContent.trim() })).filter((x) => x.r.width < 43.5 || x.r.height < 43.5).map((x) => [x.n, x.r.width, x.r.height]);
      const cut = [...m.querySelectorAll("button, select, svg, span:not(.sr-only)")].map((e) => [e.getBoundingClientRect(), e.textContent.trim().slice(0, 16)]).filter(([q]) => q.width && (q.left < r.left - 0.5 || q.right > r.right + 0.5)).map((q) => q[1]);
      return { w: r.width, l: r.left, right: r.right, t: r.top, b: r.bottom, over: m.scrollWidth - m.clientWidth, down: m.scrollHeight - m.clientHeight, x: cs.overflowX, small, cut, first: m.querySelector("button, select").getBoundingClientRect().top - r.top };
    });
    const { width, height } = SIZES[kind].viewport;
    check(s.over <= 0 && s.x === "hidden" && !s.cut.length, `${say}: nothing cut at a side, and it does not scroll sideways`, s);
    check(s.w <= 260 && s.l >= 0 && s.right <= width, `${say}: a narrow card on the screen`, [s.w, s.l, s.right]);
    check(s.b <= height && (kind === "side" || s.down <= 0), `${say}: ${kind === "side" ? "it ends on the screen" : "all of it is seen without scrolling"}`, [s.b, s.down]);
    check(s.first < 24, `${say}: it begins with its first line, not with an empty space`, s.first);
    check(!s.small.length, `${say}: every line large enough for a finger`, s.small);
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  async function flow(kind, lang) {
    const say = `${kind}/${lang} current page`;
    const { ctx, page, problems } = await open(kind, lang);
    const now = () => page.evaluate(() => {
      const r = (e) => { const q = e.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom, w: q.width }; };
      const net = document.querySelector(".flow-net"), box = r(net);
      const svg = net.querySelector("svg.flow-lines");
      const nodes = [...net.querySelectorAll(".flow-node")].map(r);
      // both ends of every line, on the screen
      const ends = [...svg.querySelectorAll("path")].flatMap((p) => p.getAttribute("d").split(/(?=M)/).filter((d) => d.trim()).flatMap((d) => { const q = document.createElementNS("http://www.w3.org/2000/svg", "path"); q.setAttribute("d", d); p.parentNode.append(q); const m = p.getScreenCTM(), n = q.getTotalLength(); const out = [0, n].map((t) => { const a = q.getPointAtLength(t).matrixTransform(m); return [a.x, a.y]; }); q.remove(); return out; }));
      const chip = r(net.querySelector(".flow-chip"));
      const meets = ([x, y], b) => x > b.l - 3 && x < b.r + 3 && y > b.t - 3 && y < b.b + 3;
      return { sides: [...document.querySelectorAll(".flow-side")].map(r), all: r(document.querySelector(".flow-sides")), nodes, loose: ends.filter((e) => !nodes.some((n) => meets(e, n)) && !meets(e, chip)), ends: ends.length, joined: nodes.filter((n) => ends.some((e) => meets(e, n))).length, box, why: document.querySelector("[data-no-load]")?.innerText ?? "" };
    });
    await current(page, "ex2", 0);
    check(await soon(async () => (await page.locator(".flow-side").count()) === 1), `${say}: without a load there is one tile`);
    const a = await now();
    check(a.sides[0].w > a.all.w - 2, `${say}: and it takes the whole width`, [a.sides, a.all]);
    check(a.nodes.length === 2 && a.ends >= 2 && !a.loose.length && a.joined === 2, `${say}: every line ends at something that is there`, a);
    check(a.why.length > 10, `${say}: the page says why there is no output`, a.why);
    await current(page, "ex3", 0);
    check(await soon(async () => (await page.locator(".flow-side").count()) === 2), `${say}: with a load input and output stand side by side`);
    const b = await now();
    check(Math.abs(b.sides[0].t - b.sides[1].t) < 2 && b.nodes.length === 4 && !b.loose.length && b.joined === 4 && !b.why, `${say}: and four lines go to four values`, b);
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  return {
    pocket: () => Promise.all([bar("pro", "ar"), bar("phone", "en"), bar("narrow", "ar"), bar("side", "ar")]),
    menu: () => Promise.all([menu("pro", "ar"), menu("phone", "en"), menu("narrow", "ar"), menu("side", "en")]),
    current: () => Promise.all([flow("pro", "ar"), flow("narrow", "en"), flow("side", "ar")]),
  };
}
