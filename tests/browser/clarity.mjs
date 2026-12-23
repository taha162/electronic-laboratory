/** What the interface audit of December 2026 asked for, in the browser. Called from run.mjs with its helpers. */
export function clarity({ open, ready, settled, lab, soon, check }) {
  /** a step wired by the app, with its page open */
  const at = async (page, ex, i, stage = "build") => {
    await lab(page, ([ex, i]) => {
      const { bench, EXPERIMENTS, applyStep, effectiveStep } = window.__lab;
      const e = EXPERIMENTS.find((q) => q.id === ex);
      bench.getState().setExperiment(ex);
      bench.getState().setWork(ex, () => ({ stage: "goal", circuit: null }));
      bench.getState().setStep(i);
      applyStep(e.steps[i].module ?? e.module, effectiveStep(e, i));
      bench.setState({ panel: "experiment" });
    }, [ex, i]);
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
    await at(page, "ex1", 2, "measure");
    const box = (sel) => page.locator(sel).first().boundingBox();
    const [sw, plate] = [await box('[data-switch="dvm.rng"]'), await lab(page, () => new DOMMatrix(getComputedStyle(document.querySelector("[data-bench] > .lit")).transform).a)];
    check(sw.width / plate >= 17 && sw.height / plate >= 48, `${say}: the whole plate of the RANGE switch answers`, [sw.width / plate, sw.height / plate]);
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

  /** the list of missing connections reads in the direction of the language */
  async function list(lang) {
    const say = `desktop/${lang} missing list`;
    const { ctx, page } = await open("desktop");
    await ready(page);
    await lab(page, (l) => window.__lab.bench.getState().setLang(l), lang);
    await at(page, "ex1", 2);
    await lab(page, () => window.__lab.bench.getState().clearWires());
    await page.locator("aside button").filter({ hasText: /افحص|Check/ }).first().click();
    const li = await page.locator("[data-missing] li").evaluateAll((e) => e.map((x) => ({ dir: getComputedStyle(x).direction, text: x.textContent })));
    const [good, bad] = lang === "ar" ? ["←", "→"] : ["→", "←"];
    check(li.length > 5 && li.every((x) => x.dir === (lang === "ar" ? "rtl" : "ltr") && !x.text.includes(bad)) && li.some((x) => x.text.includes(good)), `${say}: its direction and its arrows are those of the language`, li[0]);
    // the first name stands where reading begins
    const first = await page.locator("[data-missing] li").first().evaluate((x) => {
      const box = (from, to) => { const r = document.createRange(); const t = x.firstChild; r.setStart(t, from); r.setEnd(t, to); return r.getBoundingClientRect(); };
      const n = x.textContent, k = n.search(/[↔←→]/);
      return [box(0, 3).left, box(n.length - 3, n.length).left, k];
    });
    check(lang === "ar" ? first[0] > first[1] : true, `${say}: Latin names do not turn the line round`, first);
    await ctx.close();
  }

  return () => Promise.all([meter("desktop", "en"), meter("desktop", "ar"), list("ar"), list("en")]);
}
