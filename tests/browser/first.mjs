/** The story of the mark on the first page, and the glass of the cards. Called from run.mjs with its helpers. */
export function first({ open, ready, lab, soon, check }) {
  const TOLD = "mosul-elab-story";
  const fresh = (p) => p.addInitScript(() => localStorage.setItem("mosul-elab-welcomed", "1"));
  /** keeps the drawing places of the story, to see whether they are given back */
  const spy = (p) => p.addInitScript(() => {
    window.__gl = [];
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
      const c = get.call(this, kind, ...a);
      if (c && /webgl/.test(kind) && this.closest(".story-stage") && !window.__gl.includes(c)) window.__gl.push(c);
      return c;
    };
  });
  const beat = (page) => page.evaluate(() => +(document.querySelector(".story-card")?.dataset.beat ?? -9));
  const on = (page) => page.evaluate(() => document.querySelector(".intro-hero")?.dataset.story ?? "");
  const over = (page) => soon(async () => (await page.locator(".story-card").count()) === 0, 160);

  /** asked for: five scenes, moved on, held, turned by hand and left again */
  async function told(kind, lang) {
    const say = `${kind}/${lang} the mark's story`;
    const { ctx, page, problems } = await open(kind, { enter: false, prepare: async (p) => (await fresh(p), await spy(p)) });
    await ready(page);
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    const teller = page.locator("button[data-story]");
    await teller[kind === "phone" ? "tap" : "click"]();
    check(await soon(async () => (await beat(page)) === 0 && (await on(page)) === "on", 200), `${say}: it begins when it is asked for`);
    check(await soon(() => page.evaluate(() => document.activeElement?.hasAttribute("data-story-pause"))), `${say}: the keyboard goes to its keys`);
    // held, it waits
    await page.locator("[data-story-pause]").press("Enter");
    const words = async () => (await page.locator(".story-card").innerText()).trim();
    const said = [await words()];
    const look = () => page.locator(".story-stage canvas").screenshot().then((b) => b.toString("base64"));
    // turned by hand, it is another picture
    const a = await look();
    const r = await page.locator(".story-aim").boundingBox();
    await page.mouse.move(r.x + r.width * 0.3, r.y + r.height * 0.6);
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(r.x + r.width * (0.3 + 0.06 * k), r.y + r.height * 0.6);
    await page.mouse.up();
    check((await look()) !== a, `${say}: a pull turns the jar`);
    for (let k = 1; k < 5; k++) {
      await page.locator("[data-story-next]").click();
      await soon(async () => (await beat(page)) === k);
      // each scene is held as soon as it stands: what is looked at does not go away
      if ((await page.locator("[data-story-pause]").getAttribute("aria-label")).match(/^(إيقاف|Pause)/)) await page.locator("[data-story-pause]").click();
      said.push(await words());
      if (k !== 1 && k !== 2) continue;
      const tags = () => page.evaluate(() => [...document.querySelectorAll(".story-tag")].filter((e) => +getComputedStyle(e).opacity > 0.9).map((e) => { const q = e.getBoundingClientRect(), hit = [...document.querySelectorAll(".story-card,.story-keys,.intro-bar > *,[data-enter],.intro-tour")].filter((o) => { const b = o.getBoundingClientRect(); return b.width && q.right > b.left + 1 && q.left < b.right - 1 && q.bottom > b.top + 1 && q.top < b.bottom - 1; }).map((o) => o.className.toString().slice(0, 20)); return { text: e.textContent, in: q.left >= 0 && q.right <= innerWidth && q.top >= 0, hit }; }));
      const want = k === 1 ? 3 : 2;
      check(await soon(async () => (await tags()).length === want, 200), `${say}: scene ${k + 1} names its ${want} parts`, await tags());
      const t = await tags();
      check(t.every((x) => x.in && !x.hit.length), `${say}: the names of scene ${k + 1} lie on the screen and on nothing else`, t);
    }
    check(new Set(said).size === 5 && said.every((x) => x.length > 40), `${say}: five scenes, each with words of its own`, said.map((x) => x.length));
    check(/1936/.test(said[0]) && (lang === "ar" ? /لا دليل/ : /nothing proves it/i).test(said[3]), `${say}: it says when the jar was found, and that nothing proves it was a battery`, said[3]);
    const kept = await beat(page);
    await page.waitForTimeout(1200);
    check((await beat(page)) === kept, `${say}: held, it stays where it is`);
    await page.keyboard.press("Escape");
    check(await over(page), `${say}: Escape ends it`);
    check((await on(page)) === "" && (await soon(() => page.evaluate(() => document.activeElement?.matches("button[data-story]")))), `${say}: the first page is as it was, with the keyboard at the button`, await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 90)));
    check(await soon(() => page.evaluate(() => window.__gl.length > 0 && window.__gl.every((c) => c.isContextLost()))), `${say}: its drawing place is given back`);
    // the way into the lab stays open while it runs
    await teller.click();
    await soon(async () => (await beat(page)) === 0, 200);
    await page.locator("[data-enter]").click();
    check(await soon(async () => !(await page.getByRole("dialog").count()), 200), `${say}: the lab can be entered in the middle of it`);
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  /** once on a device it begins by itself, if the page is left alone; never when motion is not wanted */
  async function itself() {
    const say = "phone the mark's story by itself";
    const { ctx, page, problems } = await open("phone", { enter: false, untold: true, prepare: fresh });
    await ready(page);
    check(await soon(async () => (await on(page)) === "on", 260), `${say}: it begins when nothing has been touched`);
    check((await page.evaluate((k) => localStorage.getItem(k), TOLD)) === "1", `${say}: the device remembers that`);
    check(await soon(async () => (await beat(page)) >= 1, 260), `${say}: it goes on to the next scene by itself`);
    await page.reload();
    await ready(page);
    await page.waitForTimeout(4500);
    check((await on(page)) === "", `${say}: it does not begin again the next time`);
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }
  async function left() {
    const say = "phone the mark's story";
    const large = await open("phone", { enter: false, prepare: async (p) => (await fresh(p), await p.addInitScript(() => localStorage.setItem("mosul-elab-text", "150"))) });
    await ready(large.page);
    await lab(large.page, () => window.__lab.bench.getState().setLang("ar"));
    await large.page.locator("button[data-story]").tap();
    await soon(async () => (await beat(large.page)) === 0, 200);
    const wide = await large.page.evaluate(() => [...document.querySelectorAll(".intro-hero button, .story-card, .story-bars")].map((e) => [e.className.toString().slice(0, 20), e.getBoundingClientRect()]).filter(([, r]) => r.width && (r.left < -1 || r.right > innerWidth + 1)).map(([n]) => n));
    check(!wide.length, `${say}: with the largest letters no key runs off the screen`, wide);
    await large.ctx.close();
    const [a, b] = await Promise.all([
      open("phone", { enter: false, untold: true, prepare: fresh }),
      open("phone", { enter: false, untold: true, prepare: async (p) => (await fresh(p), await p.emulateMedia({ reducedMotion: "reduce" })) }),
    ]);
    await Promise.all([ready(a.page), ready(b.page)]);
    await a.page.touchscreen.tap(200, 560);
    await a.page.waitForTimeout(4500);
    check((await on(a.page)) === "", `${say}: a page that has been touched is left alone`);
    check((await on(b.page)) === "", `${say}: with less motion it does not begin by itself`);
    await b.page.locator("button[data-story]").tap();
    await soon(async () => (await beat(b.page)) === 0, 200);
    check((await b.page.locator("[data-story-pause]").count()) === 0, `${say}: with less motion there is nothing to hold`);
    await b.page.waitForTimeout(600);
    check((await beat(b.page)) === 0, `${say}: with less motion a scene waits for its reader`);
    await b.page.locator("[data-story-next]").tap();
    check(await soon(async () => (await beat(b.page)) === 1), `${say}: with less motion the reader moves it on`);
    check(!a.problems.length && !b.problems.length, `${say}: no console errors`, [...a.problems, ...b.problems].slice(0, 5));
    await Promise.all([a.ctx.close(), b.ctx.close()]);
  }
  /** where nothing can be drawn in 3D the words come with a picture */
  async function flat() {
    const say = "desktop the mark's story without 3D";
    const { ctx, page } = await open("desktop", { enter: false, prepare: async (p) => (await fresh(p), await p.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : get.call(this, kind, ...a); };
    })) });
    await ready(page);
    await page.locator("button[data-story]").click();
    check(await soon(async () => (await beat(page)) === 0, 200), `${say}: it begins all the same`);
    check((await page.locator(".story-flat").isVisible()) && (await page.locator(".story-card").innerText()).length > 40, `${say}: a picture and the words`);
    await page.locator("[data-story-end]").click();
    check(await over(page), `${say}: it ends`);
    await ctx.close();
  }

  const slabs = ".exp-card,.column,.fan-card,.hunt-card,.card,.land-card,.ready-card";
  /** what the glass is made of, for every card of the page that is open */
  const glass = (page) => page.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length).map((e) => { const c = getComputedStyle(e); return { is: e.className.split(" ")[0], at: e.hasAttribute("data-at"), back: c.backdropFilter || c.webkitBackdropFilter || "none", clear: +(c.backgroundColor.match(/\/ ([\d.]+)\)/)?.[1] ?? c.backgroundColor.match(/rgba\([^,]+,[^,]+,[^,]+, ([\d.]+)\)/)?.[1] ?? 1) }; }), slabs);
  const to = (page, hash) => page.evaluate((h) => (location.hash = h), hash).then(() => page.waitForTimeout(700));

  async function slab(kind) {
    const say = `${kind} glass`;
    const { ctx, page, problems } = await open(kind);
    await ready(page);
    const phone = kind === "phone";
    // over the bench nothing blurs: it would be drawn again with every picture of the bench
    await page.evaluate(() => window.__lab.bench.getState().setPanel("none"));
    await page.waitForTimeout(400);
    const bench = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => { const c = getComputedStyle(e), b = c.backdropFilter || c.webkitBackdropFilter; return b && b !== "none" && e.getClientRects().length && c.visibility !== "hidden" && !e.closest("[inert]"); }).map((e) => e.className.toString().slice(0, 40)));
    check(!bench.length, `${say}: nothing blurs over the bench`, bench);
    await to(page, "#/home");
    const home = await glass(page);
    const corners = () => page.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length).map((e) => [e.className.split(" ")[0], getComputedStyle(e).borderTopLeftRadius, getComputedStyle(e, "::after").borderTopLeftRadius]).filter(([, a, b]) => a !== b), slabs);
    check(!(await corners()).length, `${say}: the light of the edge has the corners of its card`, await corners());
    check(home.length >= 1 && home.every((g) => g.clear < 0.9 && /blur/.test(g.back)), `${say}: what lies behind the cards of Home is seen through them`, home);
    await to(page, "#/experiments");
    const list = await glass(page);
    check(list.length >= 8 && list.every((g) => g.clear < 0.9 && /blur/.test(g.back)), `${say}: and behind the cards of the experiments`, list);
    const bent = [...home, ...list].filter((g) => /url/.test(g.back));
    const set = await page.evaluate(() => [document.documentElement.dataset.lens, !!document.querySelector("#slab feDisplacementMap")]);
    if (phone) check(!bent.length && set[0] === undefined && !set[1], `${say}: a phone is spared the bent edge`, set);
    else {
      check(set[0] === "" && set[1] && bent.length >= 8, `${say}: the edge bends what passes under it`, { set, bent: bent.length });
      check(!list.some((g) => g.is === "fan-card" && !g.at && /url/.test(g.back)), `${say}: a card that leans has no bend, which is drawn upright`, list);
    }
    // the light follows the hand
    await to(page, "#/home");
    const card = page.locator(phone ? ".hunt-card" : ".column").first();
    const r = await card.boundingBox();
    const lit = () => card.evaluate((e) => [e.hasAttribute("data-shine"), e.style.getPropertyValue("--mx")]);
    if (phone) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r.x + r.width * 0.75, y: r.y + r.height * 0.5 }] });
      check(await soon(async () => (await lit())[0]), `${say}: a card lights up under the finger`, await lit());
      await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    } else {
      await page.mouse.move(r.x + r.width * 0.2, r.y + 40);
      await soon(async () => (await lit())[0]);
      const a = await lit();
      await page.mouse.move(r.x + r.width * 0.8, r.y + 60);
      check(await soon(async () => (await lit())[1] !== a[1]), `${say}: the light follows the pointer`, [a, await lit()]);
      await page.mouse.move(2, 2);
    }
    check(await soon(async () => !(await lit())[0]), `${say}: and goes out behind it`, await lit());
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    // where pictures come late, the glass is given up for this visit
    const pace = async (ms) => {
      await page.evaluate((ms) => { const at = performance.now(); let n = 0; window.requestAnimationFrame = (f) => setTimeout(() => f(at + ++n * ms), 4); }, ms);
      for (let k = 0; k < 3; k++) await to(page, k % 2 ? "#/home" : "#/experiments");
      return page.evaluate(() => document.documentElement.dataset.plain);
    };
    check((await pace(17)) === undefined && (await glass(page)).every((g) => /blur/.test(g.back)), `${say}: kept while the pictures come in time`);
    check((await pace(60)) === "" && (await glass(page)).every((g) => g.back === "none" && g.clear >= 0.9), `${say}: given up where they come late`, await glass(page));
    await page.evaluate(() => document.documentElement.removeAttribute("data-plain"));
    // asked for less of it, the cards are solid
    const cdp = await ctx.newCDPSession(page);
    for (const f of [{ name: "prefers-reduced-transparency", value: "reduce" }, { name: "prefers-contrast", value: "more" }]) {
      await cdp.send("Emulation.setEmulatedMedia", { features: [f] });
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
        const g = await glass(page);
        check(g.length && g.every((x) => x.clear === 1 && x.back === "none"), `${say}: solid with ${f.name}, ${theme}`, g);
      }
    }
    await ctx.close();
  }

  return {
    story: () => Promise.all([told("phone", "ar"), told("desktop", "en")]).then(() => Promise.all([told("side", "ar"), itself(), flat()])).then(left),
    glass: () => Promise.all([slab("phone"), slab("desktop")]),
  };
}
