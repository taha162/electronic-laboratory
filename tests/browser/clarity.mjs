/** What the interface audit of December 2026 asked for, in the browser. Called from run.mjs with its helpers. */
export function clarity({ open, ready, settled, lab, soon, check, choose, openFold, showCards }) {
  /** a step wired by the app, with its page open */
  const at = async (page, ex, i, stage = "do") => {
    await lab(page, ([ex, i]) => {
      const { bench, EXPERIMENTS, applyStep, effectiveStep } = window.__lab;
      const e = EXPERIMENTS.find((q) => q.id === ex);
      bench.getState().setExperiment(ex);
      bench.getState().setWork(ex, () => ({ stage: "prepare", circuit: null }));
      bench.getState().setStep(i);
      applyStep(e.steps[i].module ?? e.module, effectiveStep(e, i));
      bench.setState({ panel: "experiment" });
    }, [ex, i]);
    await showCards(page);
    await page.locator(`[data-card][data-steps~="${i}"]`).first().click();
    await lab(page, ([ex, i, stage]) => {
      window.__lab.bench.getState().setStep(i);
      window.__lab.bench.getState().setWork(ex, () => ({ stage }));
    }, [ex, i, stage]);
    await settled(page);
  };

  /** the red meter's switch, and a reading of 0.5 V on its way into the row of 0.3 V */
  async function meter(kind, lang) {
    const say = `${kind}/${lang} red meter`;
    const { ctx, page, problems } = await open(kind);
    await ready(page);
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    await at(page, "ex1", 2, "do");
    // read in one go: the bench may still be moving to its place
    const [sw, plate] = await lab(page, () => { const r = document.querySelector('[data-switch="dvm.rng"]').getBoundingClientRect(); return [{ width: r.width, height: r.height }, new DOMMatrix(getComputedStyle(document.querySelector("[data-bench] > .lit")).transform).a]; });
    check(sw.width / plate >= 17 && sw.height / plate >= 48, `${say}: the whole plate of the RANGE switch answers`, [sw.width / plate, sw.height / plate]);
    // the page has seen the circuit complete and shows its table: only then is the knob turned, as a student does
    await page.locator('[data-table="t12"]').waitFor();
    // the meter shows what the readout beside the bench shows
    await lab(page, () => window.__lab.bench.getState().setKnob("vr2", 0.9));
    await settled(page);
    const v = await lab(page, () => window.__lab.sim.getState().readings.dvm.v);
    check(v > 0.4 && v < 0.7, `${say}: about 0.5 V on the meter`, v);
    await page.locator('[data-table="t12"] [data-cell="2,0"]').click();
    const chip = page.locator("[data-tools] .chip").filter({ hasText: /0\.\d\d/ }).first();
    await chip.click();
    check((await page.locator("[data-odd]").count()) === 1 && (await page.locator('[data-table="t12"] [data-cell="2,0"]').inputValue()) === "", `${say}: a reading of another row is asked about before it is saved`);
    await page.locator("[data-odd] button").first().click();
    check((await page.locator("[data-odd]").count()) === 0 && (await page.locator('[data-table="t12"] [data-cell="2,0"]').inputValue()) === "", `${say}: "do not save" saves nothing`);
    await chip.click();
    await page.locator("[data-anyway]").click();
    check(await soon(async () => /^0\.\d\d$/.test(await page.locator('[data-table="t12"] [data-cell="2,0"]').inputValue())), `${say}: the student may save it all the same`);
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  /** the list of what a step needs reads in the direction of the language */
  async function list(lang) {
    const say = `desktop/${lang} step list`;
    const { ctx, page } = await open("desktop");
    await ready(page);
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    await at(page, "ex1", 2);
    await lab(page, () => window.__lab.bench.getState().clearWires());
    await openFold(page, "[data-checklist]");
    await page.locator("[data-task]:not([data-done])").first().waitFor();
    const lines = page.locator('[data-task^="wire/"] > span:last-child, [data-task^="lead/"] > span:last-child');
    const li = await lines.evaluateAll((e) => e.map((x) => ({ dir: getComputedStyle(x).direction, text: x.textContent })));
    const [good, bad] = lang === "ar" ? ["←", "→"] : ["→", "←"];
    check(li.length > 5 && li.every((x) => x.dir === (lang === "ar" ? "rtl" : "ltr") && !x.text.includes(bad)) && li.some((x) => x.text.includes(good)), `${say}: its direction and its arrows are those of the language`, li[0]);
    // the first name stands where reading begins
    const first = await lines.first().evaluate((x) => {
      const box = (from, to) => { const r = document.createRange(); const t = x.firstChild; r.setStart(t, from); r.setEnd(t, to); return r.getBoundingClientRect(); };
      const n = x.firstChild.textContent, k = n.search(/[↔←→]/);
      return [box(0, 3).left, box(n.length - 3, n.length).left, k];
    });
    check(lang === "ar" ? first[0] > first[1] : true, `${say}: Latin names do not turn the line round`, first);
    await ctx.close();
  }

  /** what a step needs: its sockets, and the leads and dials it uses; which of them lie under something, or off the screen */
  const hidden = (page, stage) =>
    page.evaluate(async (stage) => {
      const led = [];
      const { bench, ui, EXPERIMENTS, circuitsOf, effectiveStep } = window.__lab;
      const over = () => [...document.querySelectorAll("aside, .glass, .lcd, [data-coach], [data-analysis-dock], [data-strip]")].filter((e) => !e.closest("[data-bench]") && getComputedStyle(e).visibility !== "hidden").map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width > 0 && r.height > 0);
      const bad = [];
      let steps = 0;
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const lit = document.querySelector("[data-bench] > .lit");
      const drawn = async () => {
        for (let same = 0, was = ""; same < 4; same = lit.style.transform === was ? same + 1 : 0) (was = lit.style.transform), await frame();
      };
      for (const e of EXPERIMENTS)
        for (let i = 0; i < e.steps.length; i++) {
          const f = effectiveStep(e, i);
          const mod = f.module ?? e.module;
          steps++;
          if (bench.getState().moduleId !== mod) bench.getState().setModule(mod);
          bench.setState({ experimentId: e.id, step: i });
          bench.getState().setWork(e.id, () => ({ stage, circuit: circuitsOf(e).find((c) => c.idx.includes(i)).id }));
          await drawn();
          const lids = over();
          const under = (q) => {
            const el = document.querySelector(q);
            if (!el) return [`${q} is not drawn`];
            const r = el.getBoundingClientRect();
            const [x, y] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
            if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return [`${q} is off the screen`];
            const lid = lids.find(([, o]) => x > o.left && x < o.right && y > o.top && y < o.bottom);
            return lid ? [`${q} under ${lid[0].dataset.readings !== undefined ? "the readouts" : lid[0].textContent.slice(0, 30)}`] : [];
          };
          // the bench has come close to the connection that is to be made now: where the hand goes first is free
          const [kind, a] = (document.querySelector("aside [data-current]")?.dataset.current ?? "").split("/");
          const first = kind === "wire" ? `[data-jack="${a}"]` : kind === "lead" ? `[data-lead="${a}"]` : null;
          if (first) led.push([`${e.id}/${i}`, ...under(first)]);
          // and with the whole of it in view, everything that the step needs
          ui.getState().view("seat");
          await drawn();
          const leads = Object.entries(f.leads ?? {}).filter(([, j]) => j);
          const ids = [...new Set([...(f.wires ?? []).flatMap(([a, b]) => [a, b]), ...leads.map(([, j]) => j)])].map((id) => `[data-jack="${id}"]`).concat(leads.map(([l]) => `[data-lead="${l}"]`));
          const miss = ids.flatMap(under);
          if (miss.length) bad.push(`${e.id}/${i}: ${miss.slice(0, 3).join(" ")}${miss.length > 3 ? ` and ${miss.length - 3} more` : ""}`);
        }
      return { steps, bad, led: led.length, lost: led.filter((x) => x.length > 1) };
    }, stage);
  const still = async (page) => {
    // the bench has come to rest in the room that the page leaves
    // counted in frames that were really drawn: a busy machine may draw none for a while
    await lab(page, async () => {
      const lit = document.querySelector("[data-bench] > .lit");
      for (let same = 0, was = ""; same < 9; same = lit.style.transform === was ? same + 1 : 0) (was = lit.style.transform), await new Promise((r) => requestAnimationFrame(r));
    });
  };

  /** no page or readout lies over what a step needs, on any size of screen */
  async function clear(lang) {
    // without glides: the bench stands at once where it is going
    const { ctx, page, problems } = await open("desktop", { prepare: (p) => p.emulateMedia({ reducedMotion: "reduce" }) });
    await ready(page);
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    await page.waitForTimeout(600); // the bars have found their rows
    for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900], [1920, 1080]]) {
      const say = `${width}×${height}/${lang}`;
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      await lab(page, () => window.__lab.bench.setState({ panel: "none", experimentId: "ex1", step: 0 }));
      await still(page);
      const free = await lab(page, () => new DOMMatrix(getComputedStyle(document.querySelector("[data-bench] > .lit")).transform).a);
      await lab(page, () => (window.__lab.bench.getState().setWork("ex1", () => ({ stage: "do", circuit: null })), window.__lab.bench.setState({ experimentId: "ex1", panel: "experiment" })));
      await page.locator("[data-stage=do]").waitFor();
      await still(page);
      const x = await hidden(page, "do");
      check(x.steps === 58 && !x.bad.length, `${say} while wiring: nothing that one of the 58 steps needs lies under a page or a readout`, x.bad.slice(0, 4));
      check(x.led > 50 && !x.lost.length, `${say}: the connection that is to be made now is in sight and free`, { led: x.led, lost: x.lost.slice(0, 4) });
      await lab(page, () => window.__lab.ui.getState().view("seat"));
      await still(page);
      const w = await lab(page, () => ({ panel: document.querySelector("aside").offsetWidth, s: new DOMMatrix(getComputedStyle(document.querySelector("[data-bench] > .lit")).transform).a, cover: [...document.querySelectorAll("[data-dock], .between > *")].filter((e) => { const r = e.getBoundingClientRect(), p = document.querySelector("aside").getBoundingClientRect(); return r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top; }).length, tools: document.querySelectorAll("[data-dock]").length }));
      // the tools stand in a column of their own now, so the whole bench has less room than under a bar; the present connection above is three times as large
      check(Math.abs(w.panel - 368) < 2 && w.s > free * 0.7, `${say}: the page is 368 px wide and the whole bench keeps most of its size`, { ...w, free });
      // the line of readings is gone; what still stands over the bench stands beside the page
      check(w.tools === 1 && !w.cover, `${say}: the tools and messages stand beside the page`, w);
      // the line that names a picked socket stands in the free room too
      await lab(page, () => window.__lab.bench.getState().clickJack("tr:ps.p12"));
      await page.locator("[data-picked]").waitFor();
      const lying = await lab(page, () => { const r = document.querySelector("[data-picked]").getBoundingClientRect(); return [...document.querySelectorAll("aside, [data-lead], [data-dock]")].filter((e) => { const o = e.getBoundingClientRect(); return r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top; }).map((e) => e.dataset.lead ?? e.tagName); });
      check(!lying.length, `${say}: the line that names a picked socket covers no lead, page or tool`, lying);
      await lab(page, () => window.__lab.bench.getState().cancel());
      // closed again, the bench is back where it was
      await lab(page, () => window.__lab.bench.setState({ experimentId: "ex1", step: 0 }));
      await lab(page, () => window.__lab.bench.getState().setPanel("experiment"));
      await still(page);
      const back = await lab(page, () => new DOMMatrix(getComputedStyle(document.querySelector("[data-bench] > .lit")).transform).a);
      check(Math.abs(back - free) < 0.01, `${say}: closing the page brings the whole bench back`, { back, free });
    }
    check(!problems.length, `beside the page/${lang}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  /** on a phone: one connection at a time, its next socket large enough for a finger, and no tap that quietly takes the neighbour */
  async function phone(lang) {
    const say = `phone/${lang}`;
    const { ctx, page, problems } = await open("phone");
    await page.setViewportSize({ width: 390, height: 844 });
    await ready(page);
    await lab(page, (l) => (window.__lab.bench.getState().setLang(l), window.__lab.bench.getState().setWork("ex1", () => ({ stage: "do", circuit: null })), window.__lab.bench.setState({ experimentId: "ex1", step: 2, panel: "experiment" })), lang);
    await page.locator("[data-strip]").waitFor();
    // the bench only leans towards the place that is meant: the whole trainer stays in view. Its sockets are smaller
    // than a fingertip there, so it is the finger that is given room: 12 px to any side, as wide as a mark of 24 px
    const total = await lab(page, () => window.__lab.EXPERIMENTS.map((e) => e.steps.length));
    const bad = [];
    let steps = 0;
    for (const [e, count] of total.entries())
      for (let i = 0; i < count; i++) {
        const now = await lab(page, async ([ei, i]) => {
          const { bench, EXPERIMENTS, circuitsOf, effectiveStep } = window.__lab;
          const frame = () => new Promise((r) => requestAnimationFrame(r));
          const lit = document.querySelector("[data-bench] > .lit");
          const e = EXPERIMENTS[ei], f = effectiveStep(e, i);
          bench.getState().setModule(f.module ?? e.module);
          bench.setState({ experimentId: e.id, step: i, customParts: [], power: true, pending: null, heldLead: null });
          bench.getState().setWork(e.id, () => ({ stage: "do", circuit: circuitsOf(e).find((c) => c.idx.includes(i)).id }));
          // another board is drawn first, and only then does the bench set out for the place
          await new Promise((r) => setTimeout(r, 420));
          for (let same = 0, was = ""; same < 9; same = lit.style.transform === was ? same + 1 : 0) (was = lit.style.transform), await frame();
          // the strip of another experiment has slid in
          await Promise.all((document.querySelector("[data-strip]")?.getAnimations() ?? []).map((x) => x.finished.catch(() => {})));
          const line = document.querySelector("[data-strip] [data-current]");
          const id = line?.dataset.current ?? "none";
          const [kind, a] = id.split("/");
          const q = kind === "wire" ? a : kind === "part" ? f.parts[+a].pins[0] : null;
          const el = document.querySelector(q ? `[data-jack="${q}"]` : kind === "lead" ? `[data-lead="${a}"]` : "nothing");
          const r = el?.getBoundingClientRect();
          const [x, y] = r ? [(r.left + r.right) / 2, (r.top + r.bottom) / 2] : [-1, -1];
          const lids = [...document.querySelectorAll("[data-strip], .glass, .lcd, [data-dock], [data-topbar] button, [data-topbar] .top-name")].filter((o) => !o.closest("[data-bench]")).map((o) => o.getBoundingClientRect());
          const lid = lids.some((k) => x > k.left && x < k.right && y > k.top && y < k.bottom);
          const c = line?.getBoundingClientRect();
          // every knob, socket and meter of the trainer itself stands on the screen, clear of the strip
          const out = [...document.querySelectorAll('[data-jack^="tr:"], [data-knob]')].filter((o) => { const k = o.getBoundingClientRect(), mx = (k.left + k.right) / 2, my = (k.top + k.bottom) / 2; return mx < 0 || mx > innerWidth || my < 0 || my > (c ? document.querySelector("[data-strip]").getBoundingClientRect().top : innerHeight); }).length;
          const why = [!r && "not drawn", lid && "covered", (x < 0 || x > innerWidth) && "off the screen", (!c || c.bottom > innerHeight || !line.textContent.trim()) && "no line", out && `${out} of the trainer out of view`].filter(Boolean);
          return { id: `${e.id}/${i} ${id}`, kind, a, x, y, why };
        }, [e, i]);
        steps++;
        if (!now.why.length && now.kind !== "part") {
          const turn = (steps * 137.5 * Math.PI) / 180;
          await page.touchscreen.tap(now.x + 12 * Math.cos(turn), now.y + 12 * Math.sin(turn));
          const got = await lab(page, () => { const b = window.__lab.bench.getState(), g = { hand: b.heldLead ?? b.pending, ask: window.__lab.ui.getState().choose?.ids ?? null }; window.__lab.ui.setState({ choose: null }); b.cancel(); return g; });
          if (got.hand !== now.a) now.why.push(`a finger beside it took ${JSON.stringify(got)}`);
        }
        if (now.why.length) bad.push(`${now.id}: ${now.why.join(", ")}`);
      }
    check(steps === 58 && !bad.length, `${say}: in each of the 58 steps the whole trainer and the next socket are in view, a finger 12 px beside it takes it, and its connection can be read`, [bad.length, ...bad.slice(0, 5)]);

    // a tap beside everything leaves the bench where the guide has put it: it slid 60 px here once, away from under the finger
    await still(page);
    const from = await lab(page, () => document.querySelector("[data-bench] > .lit").style.transform);
    await page.touchscreen.tap(195, (await lab(page, () => document.querySelector("[data-topbar]").getBoundingClientRect().bottom)) + 70);
    await page.waitForTimeout(500);
    check((await lab(page, () => (window.__lab.bench.getState().cancel(), window.__lab.ui.setState({ choose: null }), document.querySelector("[data-bench] > .lit").style.transform))) === from, `${say}: a tap does not move the bench away from what is meant`, from);

    // turned on its side and back while a connection is being laid: the bench takes the new screen, it stayed as small as a stamp here once
    const seen = () => lab(page, () => { const r = document.querySelectorAll('[data-jack^="tr:"], [data-knob]'), b = [...r].map((o) => o.getBoundingClientRect()), strip = document.querySelector("[data-strip]").getBoundingClientRect(); const x = b.map((k) => (k.left + k.right) / 2), y = b.map((k) => (k.top + k.bottom) / 2); return { wide: (Math.max(...x) - Math.min(...x)) / innerWidth, high: (Math.max(...y) - Math.min(...y)) / innerHeight, out: b.filter((_, i) => x[i] < 0 || x[i] > innerWidth || y[i] < 0 || y[i] > innerHeight || (x[i] > strip.left && x[i] < strip.right && y[i] > strip.top)).length }; });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(300);
    await still(page);
    const side = await seen();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await still(page);
    const up = await seen();
    // opened on its side from the start its sockets take 0.42 of the height; as small as a stamp it was 0.09
    check(!side.out && side.high > 0.38 && !up.out && up.wide > 0.6, `${say}: a phone turned on its side and back shows the whole trainer, nine tenths as large as when it is opened so`, { side, up });

    // a whole step laid by tapping what the strip asks for
    await lab(page, () => (window.__lab.bench.getState().setModule("kl23001"), window.__lab.bench.getState().setExperiment("ex1"), window.__lab.bench.getState().setWork("ex1", () => ({ stage: "do", circuit: window.__lab.circuitsOf(window.__lab.EXPERIMENTS[0]).find((c) => c.idx.includes(2)).id })), window.__lab.bench.getState().setStep(2), window.__lab.bench.setState({ wires: [], leads: { ...window.__lab.bench.getState().leads, "dmm.v": null, "dmm.com": null } })));
    const names = [];
    let taps = 0;
    for (let k = 0; k < 40; k++) {
      await still(page);
      const now = await page.evaluate(() => document.querySelector("[data-strip] [data-current]")?.dataset.current ?? null);
      if (!now || !/^(wire|lead)/.test(now)) break;
      const [, a, b] = now.split("/");
      for (const [n, q] of [a, b].entries()) {
        await still(page);
        const at = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, q.includes(":") ? `[data-jack="${q}"]` : `[data-lead="${q}"]`);
        const turn = (++taps * 137.5 * Math.PI) / 180;
        await page.touchscreen.tap(at.x + 10 * Math.cos(turn), at.y + 10 * Math.sin(turn));
        if (n === 0 && names.length < 2) names.push(await page.locator("[data-picked]").innerText());
      }
    }
    const end = await lab(page, () => ({ n: window.__lab.bench.getState().wires.length, lead: window.__lab.bench.getState().leads["dmm.v"], left: document.querySelector("[data-strip] [data-current]")?.dataset.current ?? null }));
    check(end.n === 9 && !!end.lead, `${say}: a step is wired by tapping what the strip asks for, every tap 10 px beside it`, end);
    check(names.length === 2 && names.every((x) => /Cancel|إلغاء/.test(x) && !/Esc/.test(x)), `${say}: the picked socket is named, with Cancel and without Esc`, names);

    // a tap beside a socket, with the whole bench in view
    await lab(page, () => (window.__lab.bench.setState({ panel: "none", wires: [], pending: null, heldLead: null }), window.__lab.ui.getState().view("seat")));
    await still(page);
    const jacks = await page.evaluate(() => [...document.querySelectorAll('[data-jack^="m:"]')].filter((_, i) => i % 3 === 0).slice(0, 32).map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset.jack, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
    let wrong = 0, asked = 0;
    const miss = [];
    for (const [i, j] of jacks.entries()) {
      const turn = (i * 137.5 * Math.PI) / 180;
      await page.touchscreen.tap(j.x + 7 * Math.cos(turn), j.y + 7 * Math.sin(turn));
      const got = await page.evaluate(async () => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const { bench, ui } = window.__lab;
        const out = { ids: ui.getState().choose?.ids ?? null, pending: bench.getState().pending };
        ui.setState({ choose: null });
        bench.getState().cancel();
        return out;
      });
      const same = await page.evaluate(([a, b]) => !b || window.__lab.joined(a, b), [j.id, got.pending]);
      if (got.ids) asked++;
      if (got.ids ? !(await page.evaluate(([a, l]) => l.some((b) => window.__lab.joined(a, b)), [j.id, got.ids])) : !same) (wrong++, miss.push([j.id, got]));
    }
    check(jacks.length === 32 && !wrong && asked > 0, `${say}: a tap 7 px beside a socket takes it or asks which one was meant`, { wrong, asked, of: jacks.length, miss: miss.slice(0, 4) });
    const c = jacks[0];
    await lab(page, (c) => window.__lab.ui.setState({ choose: { x: c.x, y: c.y, ids: ["m:a.A", "m:a.B"] } }), c);
    await page.locator('[data-choice="m:a.B"]').tap();
    check((await lab(page, () => window.__lab.bench.getState().pending)) === "m:a.B", `${say}: the socket chosen by its name is the one taken`);
    await page.locator("[data-cancel-pick]").tap();
    check((await lab(page, () => window.__lab.bench.getState().pending)) === null, `${say}: Cancel puts it down again`);

    // sizes of the page; and on its side nothing of the board is hidden
    await lab(page, () => (window.__lab.bench.getState().setExperiment("ex1"), window.__lab.bench.getState().setWork("ex1", () => ({ stage: "do" })), window.__lab.bench.setState({ panel: "experiment" })));
    await page.locator("[data-expand]").tap();
    await page.waitForTimeout(500);
    const half = await page.locator("aside[data-low]").boundingBox();
    // the next connection stands first, large: its two ends can be read without scrolling
    const text = await page.locator("aside [data-current] .line-in").boundingBox();
    check(half.y > 300 && text.y > half.y && text.y + text.height < 844, `${say}: the half sheet shows what to do now, and the bench above it`, { half, text });
    await page.locator('aside [data-size="strip"]').tap();
    await page.setViewportSize({ width: 844, height: 390 });
    await lab(page, () => window.__lab.ui.getState().view("seat"));
    await still(page);
    const under = await page.evaluate(() => { const lids = [...document.querySelectorAll("[data-strip], .glass, .lcd")].filter((e) => !e.closest("[data-bench]")).map((e) => e.getBoundingClientRect()); const j = [...document.querySelectorAll('[data-jack^="m:"]')]; return { n: j.length, hidden: j.filter((e) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return x < 0 || y < 0 || x > innerWidth || y > innerHeight || lids.some((o) => x > o.left && x < o.right && y > o.top && y < o.bottom); }).length }; });
    check(under.n > 90 && !under.hidden, `${say} on its side: the strip hides none of the board's sockets`, under);
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  /** a first visit: from opening the site to the first saved reading, every press counted */
  async function first(kind, lang, byHand) {
    const say = `${kind}/${lang} first reading, ${byHand ? "wired by hand" : "wired by the app"}`;
    const { ctx, page, problems } = await open(kind, { enter: false });
    await ready(page);
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    let n = 0;
    const on = async (what) => {
      n++;
      const e = typeof what === "string" ? page.locator(what).first() : what;
      await e.waitFor();
      await (kind === "phone" ? e.tap() : e.click());
    };
    const point = async (sel, dx = 0, dy = 0) => {
      n++;
      await still(page);
      const r = await page.locator(sel).last().boundingBox();
      const at = [r.x + r.width / 2 + dx * r.width, r.y + r.height / 2 + dy * r.height];
      await (kind === "phone" ? page.touchscreen.tap(...at) : page.mouse.click(...at));
    };
    await on("[data-enter]");
    // the first page of a newcomer leads into the first experiment
    await on(kind === "phone" ? "[data-begin]" : '[data-experiment="ex1"]');
    await page.locator("[data-predict-now]").waitFor();
    check((await page.locator("[data-where]").innerText()).replace(/\s+/g, " ") === (lang === "ar" ? "التجربة 1، الدائرة 1 من 5" : "Experiment 1, Circuit 1 of 5"), `${say}: the experiment opens at its first circuit, with its prediction`);
    await on("[data-skip]");
    const left = () => page.locator("[data-checklist], [data-strip]").first().waitFor().then(() => lab(page, () => window.__lab.bench.getState().leads["dmm.com"]));
    await left();
    if (byHand) {
      await point('[data-lead="dmm.v"]');
      await point('[data-jack="m:a.d1a"]');
      await point('[data-lead="dmm.com"]');
      await point('[data-jack="m:a.d1k"]');
      // the diode mark stands 0.8 rad from the top of the scale
      await point('[data-dial="dmm"]', 0.42 * Math.sin(0.8), -0.42 * Math.cos(0.8));
      check((await lab(page, () => window.__lab.bench.getState().dmmMode)) === "diode", `${say}: the dial stands on the diode test`);
    } else {
      if (kind === "phone") await on("[data-expand]");
      await on("[data-help]");
      await on("[data-autowire]");
    }
    await on("[data-save]");
    const got = await lab(page, () => window.__lab.bench.getState().results.ex1?.t11?.[0]?.[0]);
    check(/^0\.\d+$/.test(got ?? ""), `${say}: the reading is in its cell`, got);
    check(n <= 9, `${say}: it takes ${n} presses, 9 at the most`);
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  /** the list ticks itself, one line says where the student is, and every stage leads back to all experiments */
  async function path(lang) {
    const say = `desktop/${lang} path`;
    const { ctx, page, problems } = await open("desktop");
    await ready(page);
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    await page.locator('[data-tour="experiments"]').click();
    await page.locator('[data-experiment="ex1"]').click();
    await page.locator("[data-circuit]").selectOption("fwd");
    await page.locator("[data-skip]").click();
    const where = async () => (await page.locator("[data-where]").innerText()).trim();
    check((await where()) === (lang === "ar" ? "التجربة 1، الدائرة 2 من 5 · الخطوة 1 من 2" : "Experiment 1, Circuit 2 of 5 · Step 1 of 2"), `${say}: one line says where the student is`, await where());
    // the list of the longest text: each cord ticks its own line
    // the list waits folded, with the number of what is left
    check((await page.locator("[data-checklist]").evaluate((d) => !d.open && +d.dataset.left > 0)), `${say}: the list is folded, and says how many are left`);
    await openFold(page, "[data-checklist]");
    const undone = () => page.locator("[data-task]:not([data-done])").count();
    const cord = page.locator('[data-task^="wire/"]:not([data-done])').first();
    const id = await cord.getAttribute("data-task");
    const n = await undone();
    await cord.click();
    const [, a, b] = id.split("/");
    check(await soon(async () => (await page.locator(`[data-ring*="${a}"], [data-guide-pair]`).count()) > 0 || !!(await lab(page, () => window.__lab.ui.getState().mark))), `${say}: a pressed line lights up its sockets`);
    await lab(page, ([a, b]) => window.__lab.bench.getState().addWire(a, b), [a, b]);
    check(await soon(async () => (await undone()) === n - 1 && (await page.locator(`[data-task="${id}"][data-done]`).count()) === 1), `${say}: the line ticks itself when the cord is in`, [n, await undone()]);
    await lab(page, () => window.__lab.bench.getState().undo());
    check(await soon(async () => (await undone()) === n), `${say}: and is open again when it is out`);
    // two lines of the step's text are shown, all of it on request
    const lines = () => page.locator("[data-step-text]").evaluate((e) => [Math.round(e.offsetHeight / parseFloat(getComputedStyle(e).lineHeight)), e.scrollHeight > e.offsetHeight + 1]);
    const [short, cut] = await lines();
    check(short <= 2, `${say}: the full text is folded away`, [short, cut]);
    await page.locator("button:has([data-step-text])").click();
    check(await soon(async () => !(await lines())[1] && (!cut || (await lines())[0] > 2)), `${say}: and one press away`, await lines());
    await page.locator("[data-help]").click();
    await page.locator("[data-autowire]").click();
    check(await soon(() => page.locator('[data-half="measure"]').count()), `${say}: the last cord leads on to the readings`);
    await page.locator('[data-stage="do"]').click();
    check(await soon(async () => (await page.locator("[data-checklist]").getAttribute("data-left")) === "0"), `${say}: everything is ticked once the step is wired`);
    // the other experiment and back, with a reload between them
    const cords = () => lab(page, () => window.__lab.bench.getState().wires.length);
    check((await cords()) === 9, `${say}: nine cords`);
    for (const st of ["prepare", "do", "measure", "analyze"]) {
      await page.locator(`[data-stage="${st}"]`).click();
      check(await page.locator("aside [data-all]").isVisible(), `${say}: "${st}" leads back to all experiments`);
    }
    await page.locator("[data-all]").click();
    await choose(page, "ex3");
    check((await cords()) === 0, `${say}: Experiment 3 has a bench of its own`);
    await page.waitForTimeout(700);
    await page.reload();
    await ready(page);
    // the page opens where it was left
    await page.locator("[data-all]").click();
    await choose(page, "ex1");
    check((await cords()) === 9, `${say}: back in Experiment 1 all nine cords are there`, await cords());
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  /** the two bars: how many controls, each with its word (or its name, where it is a sign alone), and where everything else went */
  async function bars(kind, lang) {
    const say = `${kind}/${lang} bars`;
    const { ctx, page, problems } = await open(kind);
    await ready(page);
    await lab(page, (l) => (window.__lab.bench.getState().setLang(l), window.__lab.bench.getState().addWire("tr:ps.p5", "tr:vr1.a")), lang);
    await page.waitForTimeout(200);
    const controls = (sel) => page.evaluate((sel) => [...document.querySelectorAll(`${sel} button, ${sel} select`)].map((e) => { const r = e.getBoundingClientRect(); const w = e.querySelector("span:last-child"); return { word: e.tagName === "SELECT" ? e.selectedOptions[0].text : (w && w.getBoundingClientRect().width > 8 ? w.innerText.trim() : e.querySelector("svg") ? "" : e.innerText.trim()), name: e.getAttribute("aria-label") || e.title || e.textContent.trim(), in: r.left >= 0 && r.right <= innerWidth && r.width > 0, h: r.height, w: r.width }; }), sel);
    const [top, dock] = [await controls("[data-topbar]"), await controls("[data-dock]")];
    if (kind === "phone") {
      // the way back and More, and between them, where the lab's name stood until it was taken off the bench, six tools; the places stand below
      check(top.length === 2 && top.every((x) => x.name && x.in) && !top.some((x) => x.word), `${say}: two signs at the ends of the bar, and no name between them`, top);
      check(dock.length === 6 && dock.every((x) => x.name && x.in), `${say}: six tools between them, each with a name`, dock);
      const nav = await controls("[data-nav]");
      check(nav.length === 4 && nav.every((x) => x.name && x.in && x.h >= 43.5 && x.w >= 43.5), `${say}: and the four places below them`, nav);
    } else {
      check(top.length === 8 && top.every((x) => x.name && x.in) && top.filter((x) => x.word).length === 6, `${say}: eight buttons on top; the name, the four places and the language in words`, top);
      check(dock.length === 8 && dock.every((x) => x.word && x.in), `${say}: eight tools beside the bench, each with a word`, dock);
    }
    if (kind === "phone") check([...top, ...dock].every((x) => x.h >= 43.5 && x.w >= 43.5), `${say}: all large enough for a finger`, [...top, ...dock].filter((x) => x.h < 43.5 || x.w < 43.5));
    const open_ = (sel) => page.locator(sel).first().click();
    const panel = () => lab(page, () => window.__lab.bench.getState().panel);
    const shut = () => lab(page, () => window.__lab.bench.getState().setPanel("none"));

    // More: Esc closes it and the bench keeps what it holds; its pages open
    await lab(page, () => window.__lab.bench.getState().clickJack("tr:vr2.a"));
    await open_("[data-more]");
    check((await page.locator("[data-more-menu] :is([data-mode], [data-look], [data-sound])").count()) === 6 && !(await page.locator("[data-instruments], [data-more-menu] a").count()), `${say}: More holds the two lab modes, the appearance and the sound, and no page of instruments`);
    await page.keyboard.press("Escape");
    check(!(await page.locator("[data-more-menu]").count()) && (await lab(page, () => window.__lab.bench.getState().pending)) === "tr:vr2.a" && (await page.evaluate(() => document.activeElement.hasAttribute("data-more"))), `${say}: Esc closes the menu only`);
    await lab(page, () => window.__lab.bench.getState().cancel());
    await open_("[data-more]");
    // the mode is changed right there, both ways, and no page about it opens
    const mode = () => lab(page, () => window.__lab.bench.getState().labMode ?? "teach");
    await open_('[data-mode="real"]');
    const real = [await mode(), await panel(), await page.locator('[data-mode="real"]').getAttribute("aria-checked")].join();
    await open_('[data-mode="teach"]');
    check(real === "real,none,true" && (await mode()) === "teach", `${say}: the lab mode is changed in the menu itself`, real);
    check(kind !== "phone" || (await page.locator("[data-more-menu] button").last().getAttribute("data-tour")) === "help", `${say}: Help is the last line of it`);
    const sound = await lab(page, () => window.__lab.bench.getState().sound);
    await open_("[data-sound]");
    check((await lab(page, () => window.__lab.bench.getState().sound)) === !sound, `${say}: the sound is switched there`);
    await page.locator("[data-more]").click();
    check(!(await page.locator("[data-more-menu]").count()), `${say}: a second press closes it`);

    // Experiments: the challenge, the design page and the free bench with its boards
    await lab(page, () => (window.__lab.ui.setState({ expList: true }), window.__lab.bench.setState({ panel: "experiment" })));
    check((await page.locator("aside [data-open-hunt]").count()) + (await page.locator("aside [data-design]").count()) + (await page.locator("aside [data-free]").count()) + (await page.locator("aside [data-free-board] option").count()) === 8, `${say}: Fault Hunt, the design page and the free bench stand under Experiments`);
    await shut();

    // the views of the single places
    const frame = () => lab(page, () => { const r = document.querySelector('[data-jack="tr:ps.p5"]').getBoundingClientRect(); return [r.x, r.y, r.width].map(Math.round).join(); });
    await open_("[data-seat]");
    await still(page);
    const f0 = await frame();
    await open_("[data-views]");
    check((await page.locator("[data-dock] [data-view]").count()) === 7, `${say}: the other views are in one menu`);
    await open_('[data-view="dmm"]');
    await still(page);
    check((await frame()) !== f0 && !(await page.locator("[data-dock] [data-view]").count()), `${say}: one of them goes there and closes the menu`);
    await open_("[data-seat]");
    await still(page);
    check((await frame()) === f0, `${say}: Whole bench comes back`, [f0, await frame()]);
    await open_("[data-palette]");
    await open_('[data-swatch="blue"]');
    check((await lab(page, () => window.__lab.bench.getState().wireColor)) === "blue" && !(await page.locator("[data-swatch]").count()), `${say}: a colour is chosen in two presses`);

    // the Inside View: one press for both, and a part leads to the microscope
    await at(page, "ex1", 2);
    await shut();
    await settled(page);
    await open_("[data-inside]");
    check(await soon(async () => (await page.locator("[data-schematic] svg").count()) === 1 && (await page.locator("[data-live2d]").count()) === 1), `${say}: Inside View draws the circuit and colours the bench`);
    const head = await page.locator("[data-analysis-dock]").evaluate((d) => { const box = d.getBoundingClientRect(); return [...d.querySelectorAll("[data-colour], [data-tool], .icon-btn")].filter((e) => { const r = e.getBoundingClientRect(); return r.left < box.left || r.right > box.right; }).map((e) => e.getAttribute("aria-label")); });
    check(!head.length, `${say}: all its buttons are inside its frame, Close too`, head);
    if (kind === "phone") await open_('[data-tool="schematic"]');
    await page.waitForTimeout(700);
    const n = await lab(page, () => window.__lab.bench.getState().wires.length);
    // the diode itself, between its two sockets
    const p = await page.evaluate(() => { const c = (id) => { const r = document.querySelector(`[data-jack="${id}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }; const [a, b] = [c("m:a.d1a"), c("m:a.d1k")]; return [0, 1].map((k) => a[k] + (b[k] - a[k]) * 0.62); });
    {
      await (kind === "phone" ? page.touchscreen.tap(...p) : page.mouse.click(...p));
      check(await soon(async () => (await lab(page, () => window.__lab.live.getState().sel?.kind)) === "part"), `${say}: a tapped part of the board shows its values`, [p, await lab(page, () => window.__lab.live.getState().sel)]);
      check((await lab(page, () => window.__lab.bench.getState().wires.length)) === n && !(await lab(page, () => window.__lab.bench.getState().pending)), `${say}: and nothing is wired by it`);
      await page.locator("[data-open-micro]").click();
      check(await soon(() => page.locator("[data-micro-part]").count()), `${say}: and leads to the Physics Microscope`);
      await shut();
    }
    await open_("[data-inside]");
    check(await soon(async () => !(await page.locator("[data-live2d], [data-analysis-dock]").count())), `${say}: a second press closes all of it`);

    // help with the step, in its order; the figures of the solver are not on the bench
    await at(page, "ex1", await lab(page, () => window.__lab.EXPERIMENTS[0].steps.findIndex((s) => s.expect)));
    if (await page.locator("[data-strip]").count()) await page.locator("[data-expand]").click();
    await open_("[data-help]");
    const help = await page.locator("[data-help-list] button").evaluateAll((l) => l.map((b) => Object.keys(b.dataset).join()).join(" "));
    check(help === "hint expect autowire", `${say}: one button holds the help, in order`, help);
    check(!/MNA/.test(await page.evaluate(() => document.body.innerText)), `${say}: no solver details on the bench`);
    await shut();
    if (kind === "desktop") {
      // a socket's own name, under the mouse and when it is picked
      await lab(page, () => window.__lab.bench.getState().clearWires());
      const jack = page.locator('[data-jack="m:a.m3"]').first();
      await jack.hover();
      const plain = (s) => s.replace(/[\u2066-\u2069]/g, "").trim();
      const tip = plain((await page.locator("[data-tip]").innerText()).split("\n")[0]);
      await jack.click();
      const picked = plain(await page.locator("[data-picked] b").innerText());
      check(/\d (near|قرب) CR2/.test(tip) && tip === picked, `${say}: a socket is called the same when it is pointed at and when it is picked`, [tip, picked]);
    }
    check(!problems.length, `${say}: no console errors`, problems.slice(0, 5));
    await ctx.close();
  }

  return {
    bars: () => Promise.all([bars("desktop", "ar"), bars("desktop", "en"), bars("phone", "ar"), bars("phone", "en"), bars("tablet", "ar"), bars("tablet", "en")]),
    path: () => Promise.all([first("desktop", "en", true), first("phone", "ar", true), first("phone", "en", false), path("ar"), path("en")]),
    clarity: () => Promise.all([meter("desktop", "en"), meter("desktop", "ar"), list("ar"), list("en")]),
    room: () => Promise.all([clear("ar"), clear("en")]),
    finger: () => Promise.all([phone("ar"), phone("en")]),
  };
}
