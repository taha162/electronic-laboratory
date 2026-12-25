/**
 * The shared bench in real browsers, against a real local backend: each person has a browser, an
 * account and a connection of their own. Runs like cloud.ts, on a port of its own.
 */
import { emptyBench } from "../lib/bench";
import { person, sql, uuid, type Person } from "../cloud/lib";
import { check, device, HOME, main, SHOTS, soon } from "./kit";
// @ts-expect-error plain JavaScript
import { audit, PRINTED } from "./surfaces.mjs";

type Dev = Awaited<ReturnType<typeof device>> & { p: Person };
/** 12 V over two resistors on the breadboard; the multimeter on their middle */
const divider = () => ({
  ...emptyBench("breadboard"),
  power: true,
  customParts: [["R1", "tp1", "a5", 1000], ["R2", "b5", "tn1", 2000]].map(([id, a, b, v]) => ({ id, kind: "R", value: v, pins: [`m:bb.${a}`, `m:bb.${b}`], gpins: [`m:bb.${a}`, `m:bb.${b}`] })),
  wires: [
    { id: "w1", a: "tr:ps.p12", b: "m:bb.tp", color: "red", kind: "wire" },
    { id: "w2", a: "tr:ps.gnd", b: "m:bb.tn", color: "black", kind: "wire" },
  ],
  leads: { ...emptyBench().leads, "dmm.v": "m:bb.c5", "dmm.com": "m:bb.tn3" },
});
const bench = (d: Dev, f: string): Promise<any> => d.page.evaluate(`((b) => ${f})(window.__lab.bench.getState())`);
const does = (d: Dev, f: string) => bench(d, `void ${f}`);
const has = (d: Dev, sel: string, tries?: number) => soon(() => d.page.locator(sel).count(), tries);
const near = (d: Dev, sel: string) => d.page.locator(sel).first();
const is = (d: Dev, f: string, tries?: number) => soon(() => bench(d, f), tries);
const real = (...ds: Dev[]) => ds.flatMap((x) => x.problems).filter((x) => !/Failed to load resource|ERR_INTERNET|Fetch API|net::|WebSocket/.test(x));
const value = (d: Dev, id: string) => bench(d, `b.customParts.find((p) => p.id === "${id}")?.value ?? null`);

async function seat(kind: string, lang: string, p: Person): Promise<Dev> {
  const d = Object.assign(await device(kind, lang), { p });
  await d.open();
  await d.signIn(p.email);
  await d.who("in");
  return d;
}
async function panel(d: Dev) {
  if (await d.page.locator("[data-share-panel]").count()) return;
  if (await d.page.locator("[data-share-open]").count()) return void (await d.page.locator("[data-share-open]").click());
  if (await d.page.locator("[data-more]").count()) await d.page.locator("[data-more]").click();
  await d.page.locator("[data-share]").click();
  await d.page.locator("[data-share-panel]:not([data-share-panel=asking])").waitFor();
}
const shut = (d: Dev) => d.page.evaluate(() => (window as any).__lab.bench.setState({ panel: "none" }));
const page = async (d: Dev, k: string) => (await panel(d), await d.page.locator(`#sh-${k}`).click());
async function make(d: Dev, title: string, snap: unknown = divider()) {
  await d.page.evaluate((s: unknown) => (window as any).__lab.bench.getState().applySnapshot(s), snap);
  await panel(d);
  await d.page.fill("[data-form=make] input[type=text]", title);
  await d.act("make");
  await has(d, "[data-share-panel=bench]");
  await has(d, "[data-link=live]");
}
async function link(d: Dev, role: string, hours = 24): Promise<string> {
  await page(d, "people");
  await d.page.locator("[data-form=invite] select").first().selectOption(role);
  await d.page.locator("[data-form=invite] select").last().selectOption(String(hours));
  const old = await d.page.locator("[data-fresh-link] input").inputValue().catch(() => "", { timeout: 1 });
  await d.act("invite");
  const box = d.page.locator("[data-fresh-link] input");
  await soon(async () => (await box.count()) && (await box.inputValue()) !== old);
  return box.inputValue();
}
async function come(d: Dev, url: string) {
  await panel(d);
  await d.page.fill("[data-form=link] input", url);
  await d.page.locator("[data-form=link] [data-do=join]").click();
  return has(d, "[data-share-panel=bench]");
}
/** two people at one bench, both live */
async function pair(lang: string, kinds: [string, string], role = "editor") {
  const [a, b] = await Promise.all([person("Ali Hasan"), person("Sara Omar")]);
  const [ali, sara] = await Promise.all([seat(kinds[0], lang, a), seat(kinds[1], lang, b)]);
  const title = `Divider ${uuid().slice(0, 4)}`;
  await make(ali, title);
  await come(sara, await link(ali, role));
  await has(sara, "[data-link=live]");
  await has(ali, '[data-person="Sara Omar"][data-on-line=true]');
  return { ali, sara, title };
}

/** the way in, roles, and what a viewer may not do */
async function way() {
  const [a, b, c] = await Promise.all([person("Ali Hasan"), person("Sara Omar"), person("Omar Zaki")]);
  const ali = await seat("desktop", "en", a);
  // without an account the panel says what it needs, and the bench is as it was
  const guest = Object.assign(await device("phone", "ar"), { p: b }) as Dev;
  await guest.page.evaluate(() => (window as any).__lab.bench.getState().setKnob("fg.amp", 0.123));
  await panel(guest);
  check(await has(guest, "[data-share-panel=out] [data-to-account]"), "signed out: the panel leads to the account");
  await make(ali, "Amplifier 1");
  check((await bench(ali, "[b.stash?.by, b.customParts.length, b.wires.length]")).join() === "shared,2,2", "a bench is made from what stands on one's own", await bench(ali, "b.stash?.by"));
  const url = await link(ali, "viewer");
  check(/^http:\/\/localhost:\d+\/#bench=[0-9a-f]{64}$/.test(url), "a link to send", url);
  // the link opened by somebody who is not signed in yet
  // with a query, so that it is a new visit and not a jump within the page
  await guest.go(`?from=mail${url.slice(HOME.length)}`);
  await has(guest, "[data-share-panel=out]");
  await guest.page.waitForFunction(() => location.hash === "#/shared");
  check(!guest.page.url().includes(url.split("=")[1]), "the secret part leaves the address bar");
  await near(guest, "[data-to-account]").click();
  await guest.who("out");
  await guest.signIn(b.email);
  check(await has(guest, "[data-invited]"), "after signing in the invitation is still there");
  await guest.act("join");
  check(await has(guest, "[data-share-panel=bench]"), "joined");
  const there = "[b.moduleId, b.customParts.map((p) => p.id + p.value).sort(), b.leads['dmm.v']].join()";
  check(await is(guest, `${there} === 'breadboard,R11000,R22000,m:bb.c5'`), "the circuit is on the other device", await bench(guest, there));
  check(await has(ali, '[data-person="Sara Omar"][data-on-line=true]'), "the owner sees who has come, without a reload");
  check(await soon(async () => Math.abs(await guest.page.evaluate(() => (window as any).__lab.sim.getState().readings.dmm.value ?? 0) - 8) < 0.1), "the other device calculates the same circuit itself");
  // a viewer
  await shut(guest);
  check(await has(guest, "[data-share-bar]"), "the bench says that it is shared");
  await does(guest, "b.setPartValue('R1', { value: 5600 })");
  await does(guest, "b.setPower(false)");
  check((await value(guest, "R1")) === 1000 && (await bench(guest, "b.power")) === true && /تشاهد/.test(await bench(guest, "b.toast.text")), "a viewer changes nothing, and is told why", await bench(guest, "b.toast"));
  await does(guest, "b.pickLead('dmm.v')");
  check((await bench(guest, "[b.heldLead, b.leads['dmm.v']]")).join() === ",m:bb.c5", "not even a lead comes off");
  await does(guest, "b.clickJack('tr:ps.gnd')");
  check(await is(guest, "b.pending === null"), "nor does a cord begin");
  await new Promise((r) => setTimeout(r, 400));
  check(sql(`select max(o.seq) from bench_ops o join lab_sessions s on s.id = o.session_id where s.owner = '${a.id}'`) === "1", "nothing of it reached the server");
  await does(guest, "b.setLang('en')");
  check((await bench(ali, "b.lang")) === "en" && (await bench(guest, "b.lang")) === "en", "language and panels stay one's own");
  // promoted while the page is open
  await panel(ali);
  await ali.page.locator('[data-person="Sara Omar"] select').selectOption("editor");
  check(await soon(async () => /may now change/.test((await bench(guest, "b.toast?.text")) ?? "")), "made an editor: said at once");
  await does(guest, "b.setPartValue('R1', { value: 5600 })");
  check(await is(ali, "b.customParts.find((p) => p.id === 'R1').value === 5600"), "and the owner sees the change without a reload");
  // removed
  await ali.page.locator('[data-person="Sara Omar"] button').click();
  await ali.page.locator(`[data-do="out:${b.id}"]`).click();
  check(await has(guest, "[data-link=gone]"), "removed: said at once");
  await does(guest, "b.setPower(false)");
  check((await bench(guest, "b.power")) === true, "and nothing more can be changed");
  await panel(guest);
  await near(guest, "[data-copy-bench]").click();
  check((await bench(guest, "b.saves.length")) === 1, "a copy can still be taken");
  await near(guest, "[data-back]").click();
  check((await bench(guest, "[b.stash, b.knobs['fg.amp'], b.mine]")).join() === ",0.123,", "one's own bench is back as it was", await bench(guest, "[b.stash, b.knobs['fg.amp']]"));
  // links that no longer open
  await panel(guest);
  await guest.page.fill("[data-form=link] input", "https://example.com");
  await guest.page.locator("[data-form=link] [data-do=join]").click();
  check(await has(guest, "[data-form=link] [aria-invalid=true]"), "something else than a link is noticed before it is sent");
  const said = async (what: string, u: string, k: string) => {
    await guest.page.fill("[data-form=link] input", u);
    await guest.page.locator("[data-form=link] [data-do=join]").click();
    check(await guest.said(k), what);
  };
  await said("the link used before is dead after the removal", url, "e_join_revoked");
  const old = await link(ali, "editor", 1);
  sql(`update session_invites set expires_at = now() - interval '1 second' where role = 'editor' and session_id in (select id from lab_sessions where owner = '${a.id}')`);
  await said("an expired invitation says so", old, "e_join_expired");
  await said("an unknown one too", `${HOME}#bench=${"0".repeat(64)}`, "e_join_unknown");
  // ended
  const third = await seat("desktop", "ar", c);
  await come(third, await link(ali, "editor"));
  await ali.page.getByRole("button", { name: "End for everybody" }).click();
  await ali.act("end");
  check(await has(third, "[data-link=ended]"), "ended by the owner: said at once");
  await does(third, "b.setPower(false)");
  check((await bench(third, "b.power")) === true, "an ended bench stays as it is");
  await near(ali, "[data-back]").click();
  await panel(ali);
  check(await has(ali, "[data-bench-row]"), "it is still in the list and can be opened");
  check(!real(ali, guest, third).length, "no errors on the pages", real(ali, guest, third));
}

/** two people work: changes, results, conflicts, undo, comments, history */
async function work() {
  const { ali, sara } = await pair("en", ["desktop", "phone"]);
  await Promise.all([shut(ali), shut(sara)]);
  // scenario two of the specification: one changes a resistor, the other sees it, and no old result passes as current
  await ali.page.evaluate(() => {
    const w = window as any;
    w.__seen = [];
    w.__lab.sim.subscribe((s: any) => s.built && w.__seen.push([s.built.snap.customParts.find((p: any) => p.id === "R2")?.value, s.readings.dmm.value]));
    w.__at = new Promise((ok) => w.__lab.bench.subscribe((s: any) => s.customParts.find((p: any) => p.id === "R2")?.value === 1000 && ok(Date.now())));
  });
  const t = await sara.page.evaluate(() => ((window as any).__lab.bench.getState().setPartValue("R2", { value: 1000 }), Date.now()));
  const ms = (await ali.page.evaluate(() => (window as any).__at)) - t;
  check(ms < 1000, "a change is on the other bench within a second", ms);
  console.log(`     (${ms} ms)`);
  check(await has(ali, "[data-mark='part/R2']"), "it is marked where it happened, with a name");
  check(await soon(async () => /Sara Omar.*1K/.test((await ali.page.locator("[data-last]").textContent()) ?? "")), "and said in words", await ali.page.locator("[data-last]").textContent());
  check(await soon(async () => Math.abs((await ali.page.evaluate(() => (window as any).__lab.sim.getState().readings.dmm.value)) - 6) < 0.1), "the result is calculated anew");
  check((await ali.page.evaluate(() => (window as any).__seen)).every(([r, v]: number[]) => r === undefined || Math.abs(v - (r === 1000 ? 6 : 8)) < 0.1), "a result is only ever shown with the circuit it belongs to", await ali.page.evaluate(() => (window as any).__seen));
  const same = async () => (await ali.page.evaluate(() => (window as any).__lab.circuit())) === (await sara.page.evaluate(() => (window as any).__lab.circuit()));
  check(await soon(same), "both benches have the same circuit version");
  // cords, leads, knobs, instruments, mode
  await does(sara, "(b.addWire('tr:vr1.a', 'tr:ps.p5', 'blue'), b.setKnob('vr1', 0.25))");
  await does(ali, "(b.setScope((s) => ({ ...s, tdiv: 1e-3 })), b.setDmmMode('ohm', 'dmm2'), b.attachLead('osc.ch1', 'm:bb.d5'))");
  check(await is(ali, "b.wires.some((w) => w.color === 'blue') && b.knobs.vr1 === 0.25"), "cords and knobs");
  check(await is(sara, "b.scope.tdiv === 1e-3 && b.dmm2Mode === 'ohm' && b.leads['osc.ch1'] === 'm:bb.d5'"), "leads and instruments");
  // undo: only one's own
  await does(ali, "b.addWire('tr:vr1.b', 'tr:dvm.p', 'green')");
  await is(sara, "b.wires.some((w) => w.color === 'green')");
  await does(sara, "b.undo()");
  check((await is(ali, "!b.wires.some((w) => w.color === 'blue')")) && (await bench(ali, "b.wires.some((w) => w.color === 'green')")), "undo takes back one's own cord, not the one laid since by the other");
  await does(sara, "b.redo()");
  check(await is(ali, "b.wires.some((w) => w.color === 'blue')"), "and lays it again");
  await does(ali, "b.recolorWire(b.wires.find((w) => w.color === 'blue').id, 'white')");
  await is(sara, "b.wires.some((w) => w.color === 'white')");
  await does(sara, "b.undo()");
  check(/changed this since/.test((await bench(sara, "b.toast?.text")) ?? "") && (await bench(sara, "b.wires.some((w) => w.color === 'white')")), "what the other has built on is not taken back", await bench(sara, "b.toast"));
  // a real conflict: both change the same thing without having seen the other's change
  await sara.ctx.setOffline(true);
  await does(sara, "b.setPartValue('R1', { value: 3300 })");
  await does(sara, "b.addWire('tr:vr2.a', 'tr:ps.p5', 'yellow')");
  check(await has(sara, "[data-link=away]", 400), "a lost connection is said");
  await does(ali, "b.setPartValue('R1', { value: 470 })");
  await soon(async () => sql(`select v->>'value' from bench_state b join lab_sessions s on s.id = b.session_id where s.owner = '${ali.p.id}' and k = 'part/R1'`) === "470");
  await sara.ctx.setOffline(false);
  check(await has(sara, "[data-clash=conflict]", 400), "back again: the conflict is shown, not decided in silence");
  const q = (await sara.page.locator("[data-clash]").innerText()).replace(/[\u2066-\u2069]/g, "");
  check(/Ali Hasan/.test(q) && /470/.test(q) && /3\.3K/.test(q), "with both values and the name", q);
  check((await value(sara, "R1")) === 470 && (await value(ali, "R1")) === 470, "until it is decided what came first stands");
  check(await is(ali, "b.wires.some((w) => w.color === 'yellow')"), "what did not collide has arrived all the same");
  await sara.page.locator("[data-clash-mine]").click();
  check(await is(ali, "b.customParts.find((p) => p.id === 'R1').value === 3300"), "one's own value after all, now that both are known");
  check(!(await sara.page.locator("[data-clash]").count()), "the question is gone");
  // comments
  await does(ali, "b.setPanel('share')");
  await ali.page.locator("#sh-talk").click();
  await ali.page.evaluate(() => (window as any).__lab.bench.setState({ panel: "none" }));
  await ali.page.evaluate(() => ((window as any).__lab.ui.getState().setInsight(true), (window as any).__lab.ui.getState().setInspect(true), (window as any).__lab.live.getState().select({ kind: "part", id: "u.R2" })));
  await near(ali, "[data-comment]").click();
  check((await ali.page.locator("[data-about]").getAttribute("data-about")) === "part/R2", "a comment is attached to the selected part");
  await ali.page.fill("[data-form=comment] textarea", "Is this one right?");
  const reading = ali.page.locator("[data-form=comment] select");
  await reading.selectOption({ index: 1 });
  await soon(async () => !(await ali.page.locator("[data-do=comment]").isDisabled()));
  await ali.act("comment");
  check(await has(sara, "[data-news='1']"), "the other is told");
  check(await has(sara, "[data-comment-at='part/R2']"), "and sees where on the bench");
  await page(sara, "talk");
  check(await has(sara, "[data-reading-fits=true]"), "its reading fits the circuit as it is");
  await does(sara, "b.setPartValue('R2', { value: 2200 })");
  check((await has(sara, "[data-reading-fits=false]")) && (await has(ali, "[data-reading-fits=false]")), "after a change it is marked as one of an earlier circuit, for both");
  await near(sara, "[data-comment-id] [data-do^=done]").click();
  check(await soon(async () => !(await ali.page.locator("[data-comment-at]").count())), "settled: the mark goes from the bench");
  // history
  await page(sara, "log");
  const rows = await soon(async () => (await sara.page.locator("[data-log] li").count()) > 8);
  const log = (await sara.page.locator("[data-log]").innerText()).replace(/[\u2066-\u2069]/g, "");
  check(rows && /Ali Hasan began the bench/.test(log.replace(/\s+/g, " ")) && /took back/.test(log) && /470/.test(log), "the history says who did what, in order", log.slice(0, 600));
  // reload: the bench goes on
  await sara.page.reload();
  await sara.page.waitForFunction(() => (window as any).__lab?.ui.getState().ready);
  check((await has(sara, "[data-link=live]")) && (await value(sara, "R2")) === 2200, "after a reload one is still at the shared bench");
  // saved: everybody leaves the page, it is as it was
  await panel(ali);
  await near(ali, "[data-back]").click();
  check((await bench(ali, "[b.stash, b.customParts.length]")).join() === ",2", "back at one's own bench");
  await panel(ali);
  await near(ali, "[data-bench-row] button").click();
  await has(ali, "[data-share-panel=bench]");
  check((await value(ali, "R2")) === 2200 && (await value(ali, "R1")) === 3300, "opened again it is as it was left");
  check(!real(ali, sara).length, "no errors on the pages", real(ali, sara));
}

/** a page that is closed without a connection, a board change, parts in the hand */
async function away() {
  const { ali, sara } = await pair("ar", ["desktop", "desktop"]);
  await Promise.all([shut(ali), shut(sara)]);
  // changes made offline survive the page
  await sara.ctx.setOffline(true);
  await does(sara, "b.addWire('tr:vr1.a', 'tr:ps.p5', 'blue')");
  await does(sara, "b.setKnob('vr1', 0.75)");
  await has(sara, "[data-link=away]", 400);
  check(/2/.test((await sara.page.locator("[data-share-bar]").innerText()) ?? ""), "says how much is not sent yet", await sara.page.locator("[data-share-bar]").innerText());
  await sara.page.evaluate(() => dispatchEvent(new Event("pagehide")));
  // the page comes from the cache of the offline copy in real life; here the server answers and the backend does not
  await sara.page.route(/54321|api\/session/, (r: any) => r.abort());
  await sara.ctx.setOffline(false);
  await sara.page.reload();
  await sara.page.waitForFunction(() => (window as any).__lab?.ui.getState().ready);
  check((await has(sara, "[data-link=away]")) && (await bench(sara, "b.wires.some((w) => w.color === 'blue') && b.knobs.vr1 === 0.75")), "reloaded without the backend: the bench and what was changed are there");
  await does(sara, "b.addWire('tr:vr1.b', 'tr:ps.gnd', 'green')");
  check(!(await bench(ali, "b.wires.some((w) => w.color === 'blue')")), "nothing has arrived yet");
  await sara.page.unroute(/54321|api\/session/);
  await sara.page.evaluate(() => dispatchEvent(new Event("online")));
  check(await is(ali, "['blue', 'green'].every((c) => b.wires.some((w) => w.color === c)) && b.knobs.vr1 === 0.75", 400), "with the connection everything arrives, once");
  check(sql(`select count(*) from (select o.id from bench_ops o join lab_sessions s on s.id = o.session_id where s.owner = '${ali.p.id}' group by o.id having count(*) > 1) x`) === "0", "nothing twice");
  check((await has(sara, "[data-link=live]")) && (await has(sara, "[data-share-bar][data-waiting='0']")), "and it says that all is saved");
  // a part in the hand of one is still on the bench of the other
  await does(ali, "b.movePart('R1')");
  await does(sara, "b.setKnob('vr2', 0.1)");
  await is(ali, "b.knobs.vr2 === 0.1");
  check((await value(sara, "R1")) === 1000 && (await bench(ali, "b.placing?.moving?.id")) === "R1", "a part that is being moved is not gone for the others");
  await does(ali, "(b.clickJack('m:bb.tp9'), b.clickJack('m:bb.a5'))");
  await does(ali, "b.clickJack('m:bb.a5')");
  check(await is(sara, "b.customParts.find((p) => p.id === 'R1')?.gpins[0] === 'm:bb.tp9'"), "and is where it was put");
  await does(ali, "b.movePart('R2')");
  await does(sara, "b.removeCustomPart('R2')");
  check((await is(ali, "b.placing === null")) && /أزال/.test((await bench(ali, "b.toast?.text")) ?? ""), "taken away meanwhile: the hand is empty, and it says why");
  // the board is changed under somebody's cord
  await sara.ctx.setOffline(true);
  await does(sara, "b.addWire('m:bb.a9', 'tr:ps.gnd', 'yellow')");
  await does(ali, "b.setModule('kl23002')");
  await soon(async () => sql(`select v #>> '{}' from bench_state b join lab_sessions s on s.id = b.session_id where s.owner = '${ali.p.id}' and k = 'module'`) === "kl23002");
  await sara.ctx.setOffline(false);
  check((await is(sara, "b.moduleId === 'kl23002'", 400)) && (await has(sara, "[data-clash]")) && !(await sara.page.locator("[data-clash-mine]").count()), "a cord into a board that is no longer there is not forced on it");
  await sara.page.locator("[data-clash-leave]").click();
  await does(ali, "b.undo()");
  check(await is(sara, "b.moduleId === 'breadboard' && b.customParts.some((p) => p.id === 'R1')"), "undoing the change of board brings its parts back for both");
  // other uses of the table wait
  await does(ali, "b.setPanel('design')");
  await ali.page.evaluate(() => (window as any).__lab.bench.setState({ panel: "none" }));
  await ali.page.locator('[data-tour="experiments"]').click();
  await ali.page.locator("[data-design]").click();
  check(/الطاولة المشتركة مفتوحة/.test(await bench(ali, "b.toast.text")), "designing, challenges and the tour ask for one's own bench");
  // signing out ends it on this device
  await does(sara, "b.setPanel('account')");
  await sara.who("in");
  await sara.tab("me");
  await sara.act("out");
  await sara.who("out");
  check((await bench(sara, "b.stash")) === null && !(await sara.page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("mosul-elab-share:")))), "signing out leaves nothing of the shared bench on the device");
  check(!real(ali, sara).length, "no errors on the pages", real(ali, sara));
}

/** six people, each on a device of their own, all changing things at once */
async function six() {
  const names = ["Ali Hasan", "Sara Omar", "Omar Zaki", "Hana Adel", "Noor Sami", "Zaid Amin"];
  const ps = await Promise.all(names.map((n) => person(n)));
  const ds: Dev[] = [];
  for (const [i, p] of ps.entries()) ds.push(await seat(i % 2 ? "phone" : "desktop", i % 3 ? "ar" : "en", p));
  await make(ds[0], "Six at once");
  const url = await link(ds[0], "editor");
  await Promise.all(ds.slice(1).map((d) => come(d, url)));
  await Promise.all(ds.map((d) => has(d, "[data-link=live]")));
  check(await soon(async () => (await ds[0].page.locator("[data-on-line=true]").count()) === 6), "all six are shown as present");
  await Promise.all(ds.map(shut));
  await Promise.all(
    ds.map((d) =>
      d.page.evaluate(() => {
        const w = window as any;
        w.__got = {};
        w.__lab.bench.subscribe((s: any) => {
          for (const x of s.wires) w.__got[[x.a, x.b].sort().join()] ??= Date.now();
        });
      }),
    ),
  );
  // four rounds: everybody lays a cord and turns a knob of their own in the same moment
  const sent: { by: number; key: string; at: number }[] = [];
  const socks = ["tr:vr1.a", "tr:vr2.a", "tr:vr3.a", "tr:vr4.a"];
  for (let r = 0; r < 4; r++) {
    const at = await Promise.all(ds.map((d, i) => d.page.evaluate(async ([a, b, k, v]: any) => {
      const s = (window as any).__lab.bench.getState(), t = Date.now();
      s.addWire(a, b, "blue");
      // two things a person does are never one: a knob two people turn at once is a question, the cord is not
      await new Promise((r) => setTimeout(r));
      s.setKnob(k, v);
      return t;
    }, [socks[r], `m:bb.f${i + 1}`, `vr${(i % 4) + 1}`, (r * 6 + i) / 30])));
    at.forEach((x, i) => sent.push({ by: i, key: [socks[r], `m:bb.f${i + 1}`].sort().join(), at: x }));
    await new Promise((x) => setTimeout(x, 700));
  }
  const all = await Promise.all(ds.map((d) => soon(() => bench(d, "b.wires.length === 26"))));
  check(all.every(Boolean), "every cord of everybody is on every bench", await Promise.all(ds.map((d) => bench(d, "b.wires.length"))));
  const got = await Promise.all(ds.map((d) => d.page.evaluate(() => (window as any).__got)));
  const lag = sent.flatMap((x) => got.flatMap((g, i) => (i === x.by ? [] : [g[x.key] - x.at]))).sort((a, b) => a - b);
  const p = (q: number) => lag[Math.min(lag.length - 1, Math.floor(q * lag.length))];
  console.log(`     (${lag.length} arrivals: half within ${p(0.5)} ms, nine in ten within ${p(0.9)} ms, the last after ${p(1)} ms)`);
  check(p(1) < 1000, "each within a second", p(1));
  for (const d of ds) while (await d.page.locator("[data-clash-leave]").count()) await d.page.locator("[data-clash-leave]").click();
  const same = await soon(async () => new Set(await Promise.all(ds.map((d) => bench(d, "JSON.stringify([Object.entries(b.knobs).sort(), b.wires.map((w) => [w.a, w.b].sort().join()).sort()])")))).size === 1);
  check(same, "six benches, one circuit");
  // a seventh finds no place
  const last = await seat("desktop", "en", await person("Seventh Guest"));
  await panel(last);
  await last.page.fill("[data-form=link] input", url);
  await last.page.locator("[data-form=link] [data-do=join]").click();
  check(await last.said("e_join_full"), "a seventh is told that it is full");
  check(!real(...ds, last).length, "no errors on the pages", real(...ds, last).slice(0, 5));
}

/** without the live line the page asks by itself */
async function slow() {
  const [a, b] = await Promise.all([person("Ali Hasan"), person("Sara Omar")]);
  const ali = await seat("desktop", "en", a);
  const sara = Object.assign(await device("desktop", "en"), { p: b }) as Dev;
  await sara.page.addInitScript(() => {
    (window as any).WebSocket = class {
      static OPEN = 1;
      readyState = 3;
      onclose?: () => void;
      constructor() {
        setTimeout(() => this.onclose?.(), 30);
      }
      close() {}
      send() {}
    };
  });
  await sara.go();
  await sara.open();
  await sara.signIn(b.email);
  await sara.who("in");
  await make(ali, "Slow line");
  await come(sara, await link(ali, "editor"));
  check(await has(sara, "[data-link=asking]"), "no live line: it says so and goes on");
  await does(ali, "b.setPartValue('R1', { value: 330 })");
  check(await is(sara, "b.customParts.find((p) => p.id === 'R1').value === 330"), "changes come all the same, a little later");
  await does(sara, "b.setPartValue('R1', { value: 680 })");
  check(await is(ali, "b.customParts.find((p) => p.id === 'R1').value === 680"), "and go out");
}

/** every page in both languages, on phone and desktop, light and dark: contrast, touch, overflow */
async function look(lang: string, kind: string) {
  const { ali, sara, title } = await pair(lang, [kind, "desktop"]);
  const say = (d: Dev, body: string, about: string | null) =>
    d.p.rpc("bench_say", { p_session: sql(`select id from lab_sessions where owner = '${ali.p.id}'`), p_id: uuid(), p_about: about, p_body: body, p_reading: about ? { text: "DMM 1: 8.00 V", v: "c1-0" } : null });
  await say(sara, lang === "ar" ? "أظن أن هذه المقاومة يجب أن تكون 2.2 كيلو" : "I think this resistor should be 2.2 kΩ", "part/R2");
  await say(sara, lang === "ar" ? "لنقس التيار بعدها" : "Let us measure the current next", null);
  await does(sara, "b.setPartValue('R2', { value: 2200 })");
  await is(ali, "b.customParts.find((p) => p.id === 'R2').value === 2200");
  const name = `${lang}-${kind}`;
  const look1 = async (what: string) => {
    if (!(await ali.page.evaluate(() => !!document.getElementById("still")))) await ali.page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}.share-mark{animation:none!important}" }).then((h: any) => h.evaluate((e: any) => (e.id = "still")));
    for (const dark of [false, true]) {
      await ali.page.evaluate((d: boolean) => ((document.documentElement.dataset.theme = d ? "dark" : "light"), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))), dark);
      const { found: a } = await ali.page.evaluate(audit);
      // names and titles are written by people, in the letters they like
      for (const k of ["latin", "attrs"]) if ((a[k] = a[k]?.filter((x: string) => !`Ali Hasan Sara Omar ${title}`.includes(x) && !PRINTED.has(x)))?.length === 0) delete a[k];
      check(!Object.values(a).some((x: any) => x?.length), `${name} ${what}${dark ? " dark" : ""}: contrast and size`, a);
      if (SHOTS) await ali.page.screenshot({ path: `${SHOTS}/share-${name}-${what}${dark ? "-dark" : ""}.png` });
    }
    const wide = await ali.page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    check(!wide, `${name} ${what}: nothing runs over the side`);
  };
  for (const k of ["people", "talk", "log"]) {
    await page(ali, k);
    await new Promise((r) => setTimeout(r, 400));
    await look1(k);
  }
  await shut(ali);
  await does(sara, "b.addWire('tr:vr1.a', 'm:bb.d5', 'blue')");
  await is(ali, "b.wires.some((w) => w.color === 'blue')");
  await new Promise((r) => setTimeout(r, 300));
  await look1("bench");
  // the question of a conflict
  await ali.ctx.setOffline(true);
  await does(ali, "b.setPartValue('R1', { value: 3300 })");
  await does(sara, "b.setPartValue('R1', { value: 470 })");
  await new Promise((r) => setTimeout(r, 500));
  await ali.ctx.setOffline(false);
  await has(ali, "[data-clash]", 400);
  await look1("clash");
  await panel(ali);
  await near(ali, "[data-back]").click();
  await panel(ali);
  await has(ali, "[data-bench-row]");
  await look1("outside");
}

void main({
  ways: { way, away },
  working: { work, slow },
  many: { six },
  look1: { "look-ar-phone": () => look("ar", "phone"), "look-en-desktop": () => look("en", "desktop") },
  look2: { "look-en-phone": () => look("en", "phone"), "look-ar-desktop": () => look("ar", "desktop") },
});
