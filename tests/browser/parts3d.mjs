/** The parts that are taken in the hand: turned, opened, leafed through, and replaced by a picture where nothing can be drawn. Called from run.mjs with its helpers. */
export function parts3d({ open, ready, lab, soon, check }) {
  /** counts what is drawn, and keeps the drawing places to see whether they are given back */
  const spy = (p) => p.addInitScript(() => {
    window.__draws = 0;
    window.__gl = [];
    for (const k of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
      const f = WebGL2RenderingContext.prototype[k];
      WebGL2RenderingContext.prototype[k] = function (...a) { window.__draws++; return f.apply(this, a); };
    }
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
      const c = get.call(this, kind, ...a);
      if (c && /webgl/.test(kind) && !window.__gl.includes(c)) window.__gl.push(c);
      return c;
    };
  });
  const shelf = async (page) => {
    await lab(page, () => (window.__lab.live.getState().select(null), window.__lab.bench.getState().setPanel("micro")));
    await page.locator("[data-shelf]").waitFor();
    await page.locator("[data-shelf]").scrollIntoViewIfNeeded();
  };
  /** nothing is drawn any more */
  const quiet = (page, within = 160) => soon(() => page.evaluate(async () => { const n = window.__draws; await new Promise((r) => setTimeout(r, 260)); return window.__draws === n; }), within);

  async function hold(kind, lang) {
    const say = `${kind}/${lang} 3D parts`;
    const { ctx, page, problems } = await open(kind, { prepare: spy });
    await ready(page);
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    await shelf(page);
    const part = page.locator("[data-shelf] [data-p3]"), hand = part.locator(".p3-hand");
    check(await soon(async () => (await part.getAttribute("data-ready")) !== null, 200), `${say}: the drawing takes the place of the picture`);
    check(await quiet(page), `${say}: at rest nothing is drawn`);
    const look = () => part.locator("canvas").screenshot().then((b) => b.toString("base64"));
    const isOpen = async () => (await part.getAttribute("data-open")) !== null;

    // turned by hand: it is another picture, and it stays shut
    const a = await look();
    const r = await hand.boundingBox(), y = r.y + r.height / 2;
    await page.mouse.move(r.x + r.width * 0.35, y);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(r.x + r.width * (0.35 + 0.035 * k), y + k);
    await page.mouse.up();
    await quiet(page);
    const b = await look();
    check(a !== b && !(await isOpen()), `${say}: a pull turns it and does not open it`);

    // touched, it opens: its layers are named, and what is said of them can be heard
    await (kind === "phone" ? hand.tap() : hand.click());
    check(await soon(isOpen), `${say}: a touch opens it`);
    await quiet(page);
    const tags = await part.locator(".p3-tag").evaluateAll((l) => l.filter((e) => +getComputedStyle(e).opacity > 0.9).map((e) => { const q = e.getBoundingClientRect(), p = e.closest("[data-p3]").getBoundingClientRect(); return { text: e.textContent, in: q.left >= p.left - 12 && q.right <= p.right + 12 && q.top >= p.top - 12 && q.bottom <= p.bottom + 12 }; }));
    check(tags.length >= 2 && tags.every((t) => t.in && t.text.trim()), `${say}: open, its layers are named inside the picture`, tags);
    const spoken = await hand.getAttribute("aria-label");
    check(tags.length >= 2 && (await hand.getAttribute("role")) === "application" && spoken.length > 60 && (lang === "ar" ? /الأسهم/ : /arrow keys/).test(spoken), `${say}: the same is said to who cannot see it`, spoken);

    // the keyboard
    await hand.focus();
    const c = await look();
    await page.keyboard.press("ArrowRight");
    await quiet(page);
    check((await look()) !== c, `${say}: the arrow keys turn it`);
    await page.keyboard.press("Enter");
    check(await soon(async () => !(await isOpen())), `${say}: Enter closes it`);

    // the way of the voltage
    await page.locator("[data-way-off]").click();
    check((await part.getAttribute("data-way")) === "reverse" && (await page.locator("[data-way-off]").getAttribute("aria-pressed")) === "true", `${say}: the voltage is turned round`);
    await page.locator("[data-way-on]").click();
    check((await part.getAttribute("data-way")) === "forward", `${say}: and back`);

    // all of them, one after the other and round
    const names = [], shown = new Set();
    for (let k = 0; k < 11; k++) {
      names.push((await page.locator("[data-part-name]").innerText()).trim());
      shown.add(await part.getAttribute("data-p3"));
      await page.locator("[data-open-part]").last().click();
      check(await soon(isOpen), `${say}: ${names[k]} opens`);
      const small = await page.locator("[data-shelf] button").evaluateAll((l) => l.map((e) => [e.textContent || e.ariaLabel, e.getBoundingClientRect()]).filter(([, q]) => q.width < 43.5 || q.height < 43.5).map(([t]) => t));
      if (kind === "phone" && small.length) check(false, `${say}: ${names[k]}, keys for a finger`, small);
      await page.locator("[data-open-part]").last().click();
      await page.locator("[data-part-next]").click();
    }
    check(new Set(names).size === 11 && shown.size === 11 && (await page.locator("[data-part-name]").innerText()).trim() === names[0], `${say}: eleven parts, and round to the first`, names);
    await page.locator("[data-part-prev]").click();
    check((await page.locator("[data-part-name]").innerText()).trim() === names[10], `${say}: and one back`);

    // gone with its page, it keeps nothing of the graphics memory
    await lab(page, () => window.__lab.bench.getState().setPanel("none"));
    await page.locator("[data-shelf]").waitFor({ state: "detached" });
    check(await soon(() => page.evaluate(() => window.__gl.length === 1 && window.__gl.every((g) => g.isContextLost()))), `${say}: closed, it gives its drawing place back`);
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  /** less motion: no gliding and no running points; every state is there at once */
  async function calm() {
    const { ctx, page, problems } = await open("phone", { prepare: async (p) => (await spy(p), p.emulateMedia({ reducedMotion: "reduce" })) });
    await ready(page);
    await shelf(page);
    const part = page.locator("[data-shelf] [data-p3]");
    await soon(async () => (await part.getAttribute("data-ready")) !== null, 200);
    await quiet(page);
    // a picture or two for each change, where a glide takes dozens
    const frames = await page.evaluate(async () => {
      const box = document.querySelector("[data-shelf] [data-p3]"), lines = box.querySelector("svg path");
      const seen = new Set();
      const look = new MutationObserver(() => seen.add(lines.getAttribute("d")));
      look.observe(lines, { attributes: true });
      [...document.querySelectorAll("[data-open-part]")].at(-1).click();
      await new Promise((r) => setTimeout(r, 900));
      look.disconnect();
      return seen.size;
    });
    check((await part.getAttribute("data-open")) !== null && frames >= 1 && frames <= 2, "less motion, 3D parts: it is open at once", frames);
    check(await quiet(page, 4), "less motion, 3D parts: nothing goes on moving");
    check(!problems.length, "less motion, 3D parts: no console errors", problems.slice(0, 5));
    await ctx.close();
  }

  /** a browser that cannot draw in three dimensions shows the pictures, and the page works */
  async function flat() {
    const { ctx, page, problems } = await open("desktop", { prepare: (p) => p.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : get.call(this, kind, ...a); };
    }) });
    await ready(page);
    await shelf(page);
    await page.waitForTimeout(900);
    const pic = page.locator("[data-shelf] .p3-pic");
    check((await pic.count()) === 1 && (await pic.evaluate((e) => e.complete && e.naturalWidth > 0)), "no 3D in the browser: the picture of the part stands there");
    await page.locator("[data-part-next]").click();
    check((await page.locator("[data-part-name]").innerText()).trim().length > 0 && !(await page.locator("[data-part=failed]").count()), "no 3D in the browser: the page goes on working");
    const bad = problems.filter((x) => !/WebGL/i.test(x));
    check(!bad.length, "no 3D in the browser: no other errors", bad.slice(0, 5));
    await ctx.close();
  }

  return { solid: () => Promise.all([hold("desktop", "en"), hold("phone", "ar"), calm().then(flat)]) };
}
