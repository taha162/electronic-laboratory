/** Every surface of the interface, one after the other, and what an eye, a finger or a screen reader would stumble over there. */

/** runs in the page: visible text that is hard to read, controls that are hard to press or have no name, words in the wrong language */
export const audit = () => {
  const cv = (window.__cv ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })), memo = (window.__cm ??= new Map());
  const rgb = (c) => { if (!memo.has(c)) { cv.clearRect(0, 0, 1, 1); cv.fillStyle = "#000"; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; memo.set(c, [d[0], d[1], d[2], d[3] / 255]); } return memo.get(c); };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const [r, g, b] = c.map((x) => ((x /= 255), x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const ground = (e) => { const stack = []; for (; e; e = e.parentElement) { const s = getComputedStyle(e); const q = getComputedStyle(e, "::before"); if (q.content !== "none" && q.position === "absolute") { const k = rgb(q.backgroundColor); if (k[3] > 0) stack.push(k); if (k[3] > 0.98) break; } const c = rgb(s.backgroundColor); if (c[3] > 0) stack.push(c); if (c[3] > 0.98) break; } let b = rgb(getComputedStyle(document.body).backgroundColor); for (const c of stack.reverse()) b = over(c, b); return b; };
  // over a painted ground (a gradient, a sky, a picture) no one colour can be named: `overPaint` measures these by their pixels
  const PAINTED = ".page,.land,.circuit,.gauge,.go-on,.sky-page,.fan-card,.exp-card,.hunt-card,.done-page,.intro-hero,main:has(.sky-page) .top-bar";
  const painted = [];
  const out = { contrast: new Map(), small: new Set(), names: new Set(), targets: new Set(), tiny: new Map(), cut: new Set(), latin: new Set(), arabic: new Set() };
  // the round ends of the bar at the foot leave the corners of a word free that lies half under it
  const foot = document.querySelector("[data-nav]")?.getBoundingClientRect();
  const coarse = matchMedia("(pointer: coarse)").matches;
  const where = (e) => { const r = e.getBoundingClientRect(); return `${(e.closest("[data-coach],aside,[data-analysis-dock],#lab-report,section,button") ?? e).className?.toString().slice(0, 24)}@${Math.round(r.x)},${Math.round(r.y)}`; };
  const seen = (e, r) => { if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false; const x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), y = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1); const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || t.contains(e)); };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode()); ) {
    const txt = n.data.trim(); const e = n.parentElement;
    if (!txt || !e || e.closest("script,style,noscript,option,[data-live2d],[data-bench-svg]")) continue;
    const svg = e.closest("svg"); const cs = getComputedStyle(e);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const rg = document.createRange(); rg.selectNodeContents(n); const r = rg.getBoundingClientRect();
    if (svg && !e.closest("[data-analysis-dock],.chart,aside,#lab-report")) continue;
    if (!seen(e, r) && !svg) continue;
    let op = 1; for (let p = e; p; p = p.parentElement) op *= +getComputedStyle(p).opacity;
    if (e.closest(":disabled,[aria-disabled=true]")) continue;
    const bg = ground(svg ? svg.parentElement : e); const c = rgb(svg ? cs.fill : cs.color); const fg = over([c[0], c[1], c[2], c[3] * op], bg);
    const size = parseFloat(cs.fontSize), big = size >= 24 || (size >= 18.6 && +cs.fontWeight >= 700); const q = ratio(fg, bg);
    // what is half under a bar, or runs out of its row, is judged when it has been brought into view
    const hold = e.closest("aside")?.getBoundingClientRect();
    const whole = !(hold && (r.bottom > hold.bottom - 2 || r.top < hold.top + 2)) && [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]].every(([x, y]) => { const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || t.contains(e)); }) && !(foot && !e.closest("[data-nav]") && r.right > foot.left && r.left < foot.right && r.bottom > foot.top && r.top < foot.bottom);
    if (!svg && e.closest(PAINTED)) whole && painted.push({ name: `${txt.slice(0, 26)}|${where(e)}`, fg: [c[0], c[1], c[2], c[3] * op], need: big ? 3 : 4.5, box: [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)] });
    else if (q < (big ? 3 : 4.5)) out.contrast.set(`${txt.slice(0, 26)}|${where(e)}`, +q.toFixed(2));
    if (!svg && size < 10.9 && !e.closest("sub,sup,[aria-hidden=true],.r-page")) out.tiny.set(`${txt.slice(0, 20)}`, size);
    if (document.documentElement.lang === "ar") { if (!e.closest("[lang=en],.r-page [dir=ltr]")) (txt.match(/[A-Za-z][A-Za-z'-]{2,}/g) ?? []).forEach((x) => out.latin.add(x)); }
    else if (/[\u0600-\u06ff]/.test(txt) && !e.closest("[lang=ar]")) out.arabic.add(txt.slice(0, 30));
    if (!svg && cs.textOverflow === "ellipsis" && !e.closest(".sr-only") && e.scrollWidth > e.clientWidth + 1) out.cut.add(txt.slice(0, 40));
  }
  for (const e of document.querySelectorAll("button,a[href],input:not([type=file]),select,textarea,summary,[role=button],[tabindex='0']")) {
    const r = (e.closest("label") ?? e).getBoundingClientRect(); if (!seen(e, r) || getComputedStyle(e).visibility === "hidden") continue;
    const label = e.getAttribute("aria-label") || (e.getAttribute("aria-labelledby") && "x") || e.title || (e.labels?.length ? e.labels[0].textContent : "") || (e.matches("button,a,summary,[role=button]") ? e.textContent.replace(/[^\p{L}\p{N}]/gu, "") : "");
    if (!label?.trim()) out.names.add(`${e.tagName} ${e.className?.toString().slice(0, 40)} ${where(e)}`);
    if (coarse && !e.closest("svg,[data-bench] svg,p") && !e.matches("[data-bench]")) { let W = r.width, H = r.height; if (e.classList.contains("hit-44")) (W += 16), (H += 16); if (W < 43.5 || H < 43.5) out.targets.add(`${(label || "?").trim().slice(0, 24)} ${Math.round(W)}x${Math.round(H)} ${e.tagName}`); }
  }
  if (document.documentElement.lang === "ar") for (const e of document.querySelectorAll("[aria-label],[title],[placeholder]")) for (const a of ["aria-label", "title", "placeholder"]) { const v = e.getAttribute(a); if (v && !e.closest("[lang=en]") && !/[\u0600-\u06ff]/.test(v)) (v.match(/[A-Za-z][A-Za-z'-]{2,}/g) ?? []).forEach((x) => (out.attrs ??= new Set()).add(x)); }
  if (document.documentElement.scrollWidth > innerWidth) out.cut.add("PAGE WIDER THAN SCREEN");
  return { painted, found: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v instanceof Map ? [...v].map(([a, b]) => `${a}=${b}`) : [...v]]).filter(([, v]) => v.length)) };
};

/** the same limits for text over a painted ground: the page is pictured without its letters, and the hardest places behind each text count (all but 3 % of its pixels) */
export async function overPaint(p, painted) {
  if (!painted.length) return [];
  await p.evaluate(() => {
    if (!document.getElementById("no-letters")) document.head.append(Object.assign(document.createElement("style"), { id: "no-letters", textContent: "html[data-no-letters] *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important}" }));
    document.documentElement.dataset.noLetters = "";
  });
  const png = (await p.screenshot({ scale: "css" })).toString("base64");
  return p.evaluate(async ({ png, painted }) => {
    delete document.documentElement.dataset.noLetters;
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: "image/png" }));
    const cx = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d", { willReadFrequently: true });
    cx.drawImage(img, 0, 0);
    const lum = (c) => { const [r, g, b] = c.map((x) => ((x /= 255), x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    return painted.flatMap(({ name, fg, need, box: [x0, y0, x1, y1] }) => {
      const [w, h] = [Math.floor(x1 - x0), Math.floor(y1 - y0)];
      if (w < 1 || h < 1) return [];
      const d = cx.getImageData(Math.round(x0), Math.round(y0), w, h).data, all = [];
      for (let i = 0; i < d.length; i += 12) {
        const b = [d[i], d[i + 1], d[i + 2]], [m, n] = [lum(b), lum(b.map((v, k) => fg[k] * fg[3] + v * (1 - fg[3])))];
        all.push((Math.max(m, n) + 0.05) / (Math.min(m, n) + 0.05));
      }
      const q = all.sort((a, b) => a - b)[Math.floor(all.length * 0.03)];
      return q < need ? [`${name}=${q.toFixed(2)}`] : [];
    });
  }, { png, painted });
}

const calm = "*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}";

/** opens each surface in turn and calls `at(name)` on it */
export async function tour(p, lang, at) {
  const lab = (f, a) => p.evaluate(f, a);
  const wait = (ms) => p.waitForTimeout(ms);
  await p.addStyleTag({ content: calm });
  await lab((l) => window.__lab.bench.getState().setLang(l), lang);
  await wait(200);
  await at("intro");
  // the story of the mark, scene by scene: with less motion each waits
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.locator("button[data-story]").click();
  await p.locator('.story-card[data-beat="0"]').waitFor();
  await wait(500);
  await at("the mark's story");
  for (const k of [1, 2]) {
    await p.locator("[data-story-next]").click();
    await p.waitForFunction((n) => [...document.querySelectorAll(".story-tag")].filter((e) => +getComputedStyle(e).opacity > 0.9).length === n, k === 1 ? 3 : 2);
    await at(`the mark's story, scene ${k + 1}`);
  }
  await p.locator("[data-story-end]").click();
  await p.locator(".story-card").waitFor({ state: "detached" });
  await p.emulateMedia({ reducedMotion: null });
  await p.locator(".land-card").first().evaluate((e) => e.scrollIntoView({ block: "start" }));
  await wait(300);
  await at("the cards of the first page");
  await p.locator(".intro").evaluate((e) => e.scrollTo(0, 0));
  await p.locator("[data-enter]").click();
  await wait(700);
  await at("home");
  await lab(() => (window.__lab.ui.setState({ expList: true }), window.__lab.bench.setState({ panel: "experiment" })));
  await wait(200);
  await at("the first list");
  await lab(() => window.__lab.bench.getState().setPanel("none"));
  await lab(() => {
    const e = window.__lab.EXPERIMENTS.find((x) => x.id === "ex3");
    window.__lab.bench.getState().setExperiment("ex3");
    window.__lab.applyStep(e.steps[2].module ?? e.module, e.steps[2]);
  });
  await wait(700);
  await at("bench");
  const more = p.locator("[data-more]");
  if (await more.count()) {
    await more.click();
    await at("more");
    await more.click();
  }
  for (const [menu, name] of [["palette", "palette"], ["views", "the instruments' menu"]]) {
    const b = p.locator(`[data-${menu}]`);
    await b.click();
    await at(name);
    await b.click();
  }
  await lab(() => window.__lab.ui.getState().setInside(true));
  await wait(700);
  await at("views");
  await lab(() => window.__lab.ui.getState().setFlow(true));
  await wait(300);
  await at("views, by current");
  await lab(() => window.__lab.live.getState().select({ kind: "part", id: "m.R7" }));
  await at("inspector");
  await lab(() => (window.__lab.live.getState().select(null), window.__lab.ui.setState({ schematicView: "table" })));
  await at("table");
  await lab(() => window.__lab.ui.setState({ schematicView: "flow" }));
  await wait(200);
  await at("where the current goes");
  await lab(() => {
    const u = window.__lab.ui.getState();
    window.__lab.ui.setState({ schematicView: "drawing" });
    u.setInside(false);
  });
  const panel = async (x) => {
    await lab((x) => {
      const b = window.__lab.bench.getState();
      if (b.panel !== "none") b.setPanel(b.panel);
      if (x !== "none") b.setPanel(x);
    }, x);
    await wait(120);
  };
  await panel("experiment");
  await lab(() => window.__lab.bench.getState().setExperiment(null));
  await at("experiments");
  // a list has its last cards further down; the fan of a wide screen has all of them side by side
  if (await p.locator(".exp-card").count()) {
    await p.locator(".exp-card").last().evaluate((e) => e.scrollIntoView({ block: "center" }));
    await wait(150);
    await at("experiments, its end");
  }
  await lab(() => {
    const b = window.__lab.bench.getState();
    b.setExperiment("ex4");
    for (let r = 0; r < 6; r++) for (let c = 0; c < 9; c++) b.setCell("ex4", "t42", r, c, (r * 1.7 + c * 0.05).toFixed(2), r % 2 ? "m" : "h");
    b.setWork("ex4", () => ({ stage: "prepare", circuit: null }));
  });
  await at("prepare");
  for (const st of ["prepare", "do", "analyze"]) {
    await lab((st) => window.__lab.bench.getState().setWork("ex4", () => ({ stage: st, circuit: "out", closed: { out: "skipped" } })), st);
    await wait(120);
    await at(st);
    if (st === "analyze") {
      await lab(() => document.querySelector(".chart")?.scrollIntoView());
      await at("chart");
      await lab(() => document.querySelector("[data-finish]")?.scrollIntoView());
      await at("the end of an experiment");
    }
  }
  // the page of a finished circuit, with its seal
  await lab(() => window.__lab.ui.setState({ done: { exp: "ex4", circuit: "out" } }));
  await p.locator("[data-done-page]").waitFor();
  await wait(200);
  await at("a finished circuit");
  await p.locator("[data-done-stay]").click();
  for (const x of ["scope", "saves", "help", "hunt"]) {
    await panel(x);
    await at(x);
  }
  // the sheets of the controls, and heat beside voltage and current
  await panel("none");
  for (const x of ["dial:dmm", "fg.freq", "fg.func"]) {
    await lab((x) => window.__lab.ui.getState().setCtrl(x), x);
    await wait(150);
    await at(`control: ${x}`);
  }
  await lab(() => (window.__lab.ui.getState().setCtrl(null), window.__lab.ui.getState().setHeat(true)));
  await wait(300);
  await at("heat");
  await lab(() => window.__lab.ui.getState().setInside(false));
  // the microscope: its list, a transistor at every level, a hypothesis, a part it does not open
  await panel("none");
  await lab(() => {
    const e = window.__lab.EXPERIMENTS.find((e) => e.id === "ex3");
    window.__lab.applyStep(e.steps[2].module ?? e.module, e.steps[2]);
    window.__lab.live.getState().select(null);
  });
  await wait(300);
  await panel("micro");
  // it still holds the part looked at last
  await p.locator("aside select").first().selectOption("");
  await p.locator("[data-pick]").first().waitFor();
  await at("microscope");
  await p.locator("[data-pick^='m.CR']").first().click();
  for (const x of ["edu", "eng", "phy"]) {
    await p.locator(`#micro-${x}`).click();
    await at(`microscope: ${x}`);
    await lab(() => document.querySelector("[data-explore]").scrollIntoView({ block: "end" }));
    await at(`microscope: ${x}, its end`);
  }
  await p.locator("[data-vary] input").first().focus();
  for (let k = 0; k < 20; k++) await p.keyboard.press("ArrowRight");
  await p.locator("[data-compare]").waitFor();
  await p.locator("[data-sens] summary").click();
  await p.locator("[data-sens] button").click();
  await p.locator("[data-sens] table").waitFor();
  await at("microscope: what if");
  await lab(() => document.querySelector("[data-picture]").scrollIntoView());
  await at("microscope: what if, drawn");
  await p.locator("[data-hypo-reset]").click();
  // the design panel: the list, a form with its faults, a refusal, a result, the circuit on the bench, the signature
  await panel("design");
  await p.locator("[data-design-page=choose]").waitFor();
  await at("design");
  await lab(() => document.querySelector("[data-design-page] form").scrollIntoView({ block: "end" }));
  await at("design: in words");
  await p.locator("[data-choose=divider]").click();
  await p.locator("[data-go]").click();
  await at("design: form");
  const fill = async (id, v) => p.locator(`[data-field=${id}] input[type=text]`).fill(v);
  await fill("vs", "12");
  await fill("vo", "14");
  await fill("rl", "10k");
  await p.locator("[data-go]").scrollIntoViewIfNeeded();
  await at("design: form, its end");
  await p.locator("[data-go]").click();
  await p.locator("[data-refused]").waitFor();
  await at("design: refused");
  await p.locator("[data-refused] button").click();
  await fill("vo", "5");
  await p.locator("[data-go]").click();
  await p.locator("[data-review]").waitFor();
  await at("design: result");
  await p.locator("[data-role=R2] select").selectOption("10000");
  await p.locator("[data-recheck]").click();
  await p.locator("[data-review][data-ok=false][data-fresh=true]").waitFor();
  await at("design: not met");
  await p.locator("[data-drawing]").scrollIntoViewIfNeeded();
  await at("design: drawing");
  await lab(() => document.querySelectorAll("[data-review] details").forEach((d) => (d.open = true)));
  await lab(() => document.querySelectorAll("[data-review] details")[1].scrollIntoView());
  await at("design: calculation");
  await p.locator("[data-role=R2] select").selectOption("1200");
  await p.locator("[data-recheck]").click();
  await p.locator("[data-review][data-ok=true][data-fresh=true]").waitFor();
  await p.locator("[data-six]").click();
  await p.locator("[data-builds]").waitFor();
  await lab(() => document.querySelector("[data-builds]").scrollIntoView({ block: "center" }));
  await at("design: six builds");
  await p.locator("[data-place]").click();
  await p.locator("[data-on-bench][data-ok=true]").waitFor();
  await wait(300);
  await at("design: on the bench");
  await p.locator("[data-built-open]").click();
  await p.locator("[data-sign]").click();
  await lab(() => document.querySelector("[data-built-form]").scrollIntoView());
  await at("design: signature");
  await panel("none");
  for (const k of ["fg.amp", "fg.func"]) {
    await lab((k) => window.__lab.ui.getState().setCtrl(k), k);
    await at(`knob ${k}`);
  }
  await lab(() => (window.__lab.ui.getState().setCtrl(null), window.__lab.ui.getState().setGuide(true)));
  await wait(600);
  await at("guide");
  await lab(() => (window.__lab.ui.setState({ guide: false, mark: null }), window.__lab.bench.getState().setModule("breadboard"), window.__lab.ui.setState({ partsOpen: true })));
  await wait(300);
  await at("parts");
  await lab(() => window.__lab.ui.setState({ partsOpen: false }));
  await panel("hunt");
  await p.locator("[data-hunt]").first().click();
  await wait(500);
  await at("a challenge");
}

/** names printed on the instruments and boards, symbols and file formats: the same in both languages */
export const PRINTED = new Set(
  "tjd Vpp RMS KHz MHz block DMM GND BJT JFET MOSFET NPN PNP VAK VCE VCB VBE VDS VGS IDS KL- COM CSV PDF FNIRSI Pro'sKit OFF AMPLITUDE FREQUENCY FUNCTION RANGE SELECT RUN STOP AUTO SET MEASURE CTRL Ctrl Delete Enter Tab Esc Escape V-I Clipper Clamper Vp-p kHz VCC FET IDSS off LED VAC ADJUST POWER DVM MNA SPEAKER LOAD LINE CDS NMOS TTL Instagram JavaScript HOLD LIGHT Home Safari Chrome Share NRMS EXT INT ALT SAVE PIC WAVE CURSOR".split(" "),
);
