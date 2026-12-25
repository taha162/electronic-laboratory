/**
 * Assignments in a real browser, against a real local backend: written, published, worked on, handed in
 * with and without a connection, marked, shown. Runs like cloud.ts, on a port of its own.
 */
import { emptyBench } from "../lib/bench";
import { person, sql, uuid, type Person } from "../cloud/lib";
import { check, device, main, SHOTS, soon } from "./kit";
// @ts-expect-error plain JavaScript
import { audit, PRINTED } from "./surfaces.mjs";

type Dev = Awaited<ReturnType<typeof device>>;
/** 12 V over two resistors on the breadboard; the multimeter on their middle */
const divider = (r1 = 1000, r2 = 2000) => ({
  ...emptyBench("breadboard"),
  power: true,
  customParts: [["R1", "tp1", "a5", r1], ["R2", "b5", "tn1", r2]].map(([id, a, b, v]) => ({ id, kind: "R", value: v, pins: [`m:bb.${a}`, `m:bb.${b}`], gpins: [`m:bb.${a}`, `m:bb.${b}`] })),
  wires: [
    { id: "w1", a: "tr:ps.p12", b: "m:bb.tp", color: "red", kind: "wire" },
    { id: "w2", a: "tr:ps.gnd", b: "m:bb.tn", color: "black", kind: "wire" },
  ],
  leads: { ...emptyBench().leads, "dmm.v": "m:bb.c5", "dmm.com": "m:bb.tn3" },
});
const lay = (d: Dev, snap: unknown) => d.page.evaluate((s: unknown) => (window as any).__lab.bench.getState().applySnapshot(s), snap);
const bench = (d: Dev, f: string) => d.page.evaluate(`((b) => ${f})(window.__lab.bench.getState())`);
const has = (d: Dev, sel: string) => soon(() => d.page.locator(sel).count());
const near = (d: Dev, sel: string) => d.page.locator(sel).first();
async function course(title: string, students: string[]) {
  const [prof, ...pupils] = await Promise.all([person("Prof", "instructor"), ...students.map((n) => person(n))]);
  const id = uuid();
  await prof.rpc("create_course", { p_id: id, p_title: title });
  const code = sql(`select code from course_codes where course_id = '${id}'`);
  for (const p of pupils) await p.rpc("join_course", { p_code: code, p_grp: "A1" });
  return { id, prof, pupils };
}
async function enter(d: Dev, p: Person) {
  await d.open();
  await d.signIn(p.email);
  await d.who("in");
  await d.tab("courses");
  await near(d, "[data-open-course]").click();
}
const real = (...ds: Dev[]) => ds.flatMap((x) => x.problems).filter((x) => !/Failed to load resource|ERR_INTERNET|Fetch API|net::/.test(x));
/** opens a part of the builder and hands back its place */
async function part(t: Dev, id: string) {
  const at = t.page.locator(`[data-section=${id}]`);
  if ((await at.getAttribute("open")) === null) await at.locator("summary").first().click();
  return at;
}
async function addTask(t: Dev, kind: string, text: string, points: number) {
  const at = await part(t, "tasks");
  await at.locator("[data-add] select").selectOption(kind);
  await at.locator("[data-add-task]").click();
  // by its name: more tasks will follow it
  const li = at.locator(`[data-id="${await at.locator("[data-edit-task]").last().getAttribute("data-id")}"]`);
  await li.locator("textarea").first().fill(text);
  await li.locator("input").first().fill(String(points));
  return li;
}
const kept = (t: Dev) => has(t, "[data-save=kept]");

/** one assignment from the first word to the mark */
async function whole(tk: string, sk: string, lang: string) {
  const say = `${tk}+${sk}/${lang} assignment:`;
  const ar = lang === "ar";
  const c = await course("Electronics", ["Ali", "Sara"]);
  const [ali] = c.pupils;
  const t = await device(tk, lang);
  await enter(t, c.prof);
  await near(t, "[data-view=overview]").click();
  check(await has(t, "[data-overview=empty]"), `${say} an empty course has an empty overview, no made-up figures`);
  await near(t, "[data-view=tasks]").click();
  check(await has(t, "[data-studio='0']"), `${say} the instructor finds no assignments yet`);

  // written from the circuit on the bench
  await lay(t, divider());
  await near(t, "[data-new]").click();
  await near(t, "[data-begin]").click();
  check((await has(t, "[data-builder]")) && (await near(t, "[data-save]").getAttribute("data-save")) === "new", `${say} a new one is not in the account before something is written`);
  const what = await part(t, "what");
  await what.locator("input").first().fill(ar ? "مقسم الجهد" : "Voltage divider");
  await what.locator("textarea").nth(1).fill(ar ? "حساب المقسم\n\nقياسه" : "Work out a divider\n\nMeasure it");
  await what.locator("textarea").nth(2).fill(ar ? "صل الدائرة ثم قس." : "Build it, then measure.");
  const v = await addTask(t, "value", ar ? "8 فولت عند الخرج" : "8 V at the output", 4);
  await v.locator("[data-measure-now]").click();
  await soon(() => v.locator("[data-measured]").getAttribute("data-measured").then(Boolean));
  const got = Number(await v.locator("[data-measured]").getAttribute("data-measured"));
  check(Math.abs(got - 8) < 0.05, `${say} the wanted value is measured on the instructor's own bench`, got);
  await v.locator("[data-around]").click();
  const r = await addTask(t, "reading", ar ? "قس فولتية الخرج" : "Measure the output", 2);
  const w = await addTask(t, "wiring", ar ? "كما في الرسم" : "As in the drawing", 2);
  const a = await addTask(t, "answer", ar ? "لماذا 8 فولت؟" : "Why 8 V?", 2);
  await a.locator("textarea").last().fill("MODEL ANSWER");
  void r;
  await part(t, "publish");
  check(await has(t, "[data-faults=wiring]"), `${say} what is missing is listed`, await near(t, "[data-faults]").getAttribute("data-faults").catch(() => null));
  check(await near(t, "[data-do=publish]").isDisabled(), `${say} and nothing incomplete is published`);
  await w.locator("[data-take-reference]").click();
  check(await kept(t), `${say} the draft is kept in the account by itself`);
  // the marking on the instructor's own circuit
  const tr = await part(t, "try");
  await tr.locator("[data-do=try]").click();
  check((await has(t, "[data-trial]")) && (await near(t, "[data-trial]").getAttribute("data-trial")) === "8", `${say} tried on the instructor's bench the rules give all their points, and none for the question`, await near(t, "[data-trial]").innerText().catch(() => ""));
  // aids: the design tool is switched off
  const aids = await part(t, "aids");
  await aids.locator("input[type=checkbox]").first().uncheck();
  await kept(t);
  // a reload: the draft is in the list
  await t.page.reload();
  await t.page.waitForFunction(() => (window as any).__lab?.ui.getState().ready);
  await t.open();
  await t.who("in");
  await t.tab("courses");
  await near(t, "[data-open-course]").click();
  await near(t, "[data-view=tasks]").click();
  check(await has(t, "[data-assignment-row][data-status=draft]"), `${say} after a reload the draft is in the list`);
  const id = (await near(t, "[data-assignment-row]").getAttribute("data-assignment-row"))!;
  await t.act(`edit:${id}`);
  await has(t, "[data-builder]");
  const again = await part(t, "tasks");
  check((await again.locator("[data-edit-task]").count()) === 4, `${say} with everything that was written`);
  const pub = await part(t, "publish");
  await pub.locator("[data-due]").fill("2027-03-01T23:59");
  await pub.locator("input[inputmode=decimal]").fill(ar ? "٣" : "3");
  await t.act("publish");
  await near(t, "[data-yes-publish]").click();
  check((await t.said("s_published")) && (await has(t, "[data-published='1']")), `${say} published`);
  check(sql(`select to_char(due_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' ' || attempts from assignments where id = '${id}'`) === "2027-03-01 20:59 3", `${say} the deadline was meant in Baghdad time`);

  // the student
  const s = await device(sk, lang);
  await enter(s, ali);
  check(await has(s, `[data-task="${id}"][data-status=todo]`), `${say} the student finds it in the course`);
  check(!(await s.page.locator("[data-view]").count()), `${say} and none of the instructor's pages`);
  await s.act(`task:${id}`);
  check((await has(s, `[data-assignment="${id}"]`)) && (await bench(s, "b.customParts.length === 2 && b.wires.length === 2")), `${say} opened, its circuit stands on the student's bench`);
  // a forced click does not wait for the sheet to have risen into its place
  await s.page.evaluate(() => Promise.all(document.querySelector("[data-design]")!.closest("aside")!.getAnimations().map((x) => x.finished.catch(() => {}))));
  await near(s, "[data-design]").click({ force: true });
  check((await bench(s, "b.panel")) !== "design" && (await soon(() => s.page.evaluate(() => !!(window as any).__lab.bench.getState().toast))), `${say} the design tool, not allowed here, stays shut and says why`);
  if ((await bench(s, "b.panel")) !== "task") await bench(s, `b.setPanel("task")`);
  await bench(s, `b.setPower(true)`);
  await soon(() => s.page.locator("[data-missing]").getAttribute("data-missing").then((x: string) => x === "2"));
  const li = s.page.locator("[data-assignment] [data-task-id]");
  await li.nth(1).locator("button").click();
  await li.nth(1).locator("[data-instruments] button:not([disabled])").first().click();
  const read = await li.nth(1).locator("input").inputValue();
  check(/^(7\.9|8)/.test(read), `${say} the reading is taken from the meter`, read);
  await li.nth(3).locator("textarea").fill(ar ? "لأن المقاومتين تقسمان الجهد بنسبة 2:1." : "Because the resistors share it 2:1.");
  check(await soon(() => s.page.locator("[data-missing]").count().then((n: number) => !n)), `${say} nothing is missing any more`);
  await near(s, "[data-hand-in]").click();
  await near(s, "[data-hand-in-now]").click();
  check(await has(s, "[data-handin=done] [data-receipt]"), `${say} handed in, with a receipt from the server`);
  const first = (await near(s, "[data-receipt]").getAttribute("data-receipt"))!;
  check(await soon(async () => sql(`select auto is not null from grades where submission_id = '${first}'`) === "t"), `${say} and marked by the server's own solver at once`);
  // changed afterwards on the bench: what was handed in stays
  await bench(s, `b.setPartValue(b.customParts[1].id, { value: 100 })`);
  check(sql(`select data->'save'->'snapshot'->'customParts'->1->>'value' from submissions where id = '${first}'`) === "2000", `${say} changes on the bench do not reach what was handed in`);

  // a second attempt without a connection, after the deadline
  await s.ctx.setOffline(true);
  await near(s, "[data-hand-in]").click();
  await near(s, "[data-hand-in-now]").click();
  check(await has(s, "[data-handin=waiting]"), `${say} without a connection it is kept to be sent later, and the page says so`);
  sql(`update assignments set due_at = now() - interval '1 minute' where id = '${id}'`);
  await s.ctx.setOffline(false);
  check(await has(s, "[data-handin=done] [data-receipt]"), `${say} sent by itself when the connection is back`);
  check(sql(`select string_agg(private.late(s.sent_at, s.due_at, a.due_at)::text, ',' order by attempt) from submissions s join assignments a on a.id = s.assignment_id where a.id = '${id}'`) === "false,true", `${say} what the server received after the deadline is late, though it was handed in before`);
  check((await near(s, "[data-receipt]").innerText()).length > 20, `${say} the receipt says so`);
  await bench(s, `b.setPanel("account")`);
  await soon(() => s.page.locator("[data-sent]").count().then((n: number) => n === 2));
  await s.page.locator(`[data-sent="${first}"] button`).click();
  await has(s, `[data-result="${first}"]`);
  check(!(await s.page.locator("[data-why], [data-final]").count()) && (await s.page.locator("[data-mark]:not([data-points=''])").count()) === 0, `${say} the student sees no mark before the instructor shows it`);

  // the instructor marks
  await near(t, "[data-view=overview]").click();
  check((await has(t, "[data-figure=o_handed][data-n='1']")) && (await near(t, "[data-figure=o_judge]").getAttribute("data-n")) === "1", `${say} the overview counts one student who handed in, not two hand-ins`);
  check(await has(t, `[data-support="${c.pupils[1].id}"]`), `${say} and names who missed the deadline`);
  await t.page.locator(`[data-sum="${id}"] button`).first().click();
  check(await soon(() => t.page.locator("[data-hand]").count().then((n: number) => n === 2)), `${say} both hand-ins are listed`);
  check((await t.page.locator("[data-hand][data-late]").count()) === 1, `${say} one of them as late`);
  await near(t, "[data-which=missing]").click();
  check(/Sara/.test(await near(t, "[data-sent-of] ul").innerText()), `${say} and who has not handed in`);
  await near(t, "[data-which=all]").click();
  await t.act(`hand:${first}`);
  await has(t, `[data-reviewed="${first}"]`);
  check((await near(t, "[data-now]").getAttribute("data-now")) === "", `${say} without the points for the question there is no mark`);
  check(await near(t, "[data-do=release]").isDisabled(), `${say} and nothing to show`);
  check((await near(t, "[data-reviewed]").innerText()).includes("MODEL ANSWER"), `${say} the instructor's own note stands beside the answer`);
  // the handed-in circuit on the instructor's bench, and back
  await lay(t, divider(330, 330));
  await near(t, "[data-see]").click();
  check((await has(t, "[data-reviewing]")) && (await bench(t, "b.customParts[1].value")) === 2000, `${say} the student's circuit can be looked at on the bench`);
  await near(t, "[data-reviewing] button").click();
  check((await bench(t, "b.customParts[1].value")) === 330 && (await has(t, "[data-reviewed]")), `${say} and the instructor's own comes back, with the page that was left`);
  const marks = t.page.locator("[data-reviewed] [data-mark]");
  await marks.nth(3).locator("input").fill("5");
  check(await near(t, "[data-do=marks]").isDisabled(), `${say} more points than the task has are not taken`);
  await marks.nth(3).locator("input").fill(ar ? "١٫٥" : "1.5");
  await marks.nth(3).locator("textarea").fill(ar ? "أحسنت، واذكر القانون." : "Good. Name the law, too.");
  await t.act("marks");
  check((await t.said("saved")) && (await soon(async () => (await near(t, "[data-now]").getAttribute("data-now")) === "9.5")), `${say} the mark is what the rules found and what the instructor gave`, await near(t, "[data-now]").getAttribute("data-now"));
  await t.act("release");
  check(await t.said("s_shown"), `${say} shown to the student`);
  await marks.nth(0).locator("input").fill("3");
  await t.act("marks");
  check(await t.said("e_reason"), `${say} a mark the student has seen is changed only with a reason`);
  await t.page.locator("[data-reviewed] > .field input, [data-reviewed] input[maxlength='500']").first().fill(ar ? "وحدة ناقصة" : "unit missing");
  await t.act("marks");
  check((await soon(async () => (await near(t, "[data-now]").getAttribute("data-now")) === "8.5")) && sql(`select reason from grade_log where submission_id = '${first}' and what = 'points' order by id desc limit 1`).length > 5, `${say} and the reason is in the record`);
  // the other attempt: another circuit, no reading for it
  await near(t, "[data-next]").click();
  await has(t, "[data-reviewed][data-revision]");
  await soon(() => near(t, "[data-reviewed]").getAttribute("data-reviewed").then((x: string) => x !== first));
  check((await marks.nth(0).getAttribute("data-points")) === "0" && (await marks.nth(1).getAttribute("data-points")) === "0", `${say} the second attempt with the wrong resistor gets nothing for the value, nor for a number that belongs to another circuit`, [await marks.nth(0).getAttribute("data-points"), await marks.nth(1).getAttribute("data-points"), await marks.nth(1).innerText()]);

  // the student sees it
  await near(s, "[data-result] button").click();
  await near(s, "[data-course] button").click();
  await near(s, "[data-open-course]").click();
  await s.page.locator(`[data-sent="${first}"] button`).click();
  check((await has(s, "[data-final='8.5']")) && /القانون|Name the law/.test(await near(s, "[data-result]").innerText()), `${say} the student sees the mark and the words, not the note`);
  check(!(await near(s, "[data-result]").innerText()).includes("MODEL ANSWER"), `${say} and never the instructor's own note`);

  // a new version: earlier work keeps its requirements
  await near(t, "[data-reviewed] button").click();
  await near(t, "[data-sent-of] button").click();
  await t.act(`edit:${id}`);
  const wh = await part(t, "what");
  await wh.locator("input").first().fill(ar ? "مقسم الجهد ٢" : "Voltage divider 2");
  await kept(t);
  await part(t, "publish");
  await t.act("publish");
  await near(t, "[data-yes-publish]").click();
  check(await has(t, "[data-published='2']"), `${say} changed and published again as version 2`);
  check(sql(`select string_agg(n || ':' || (spec->>'title'), '|' order by n) from assignment_versions where assignment_id = '${id}'`).split("|").length === 2 && sql(`select distinct n from submissions where assignment_id = '${id}'`) === "1", `${say} what was handed in stays with version 1`);
  check(!real(t, s).length, `${say} no console errors`, real(t, s).slice(0, 4));
  await Promise.all([t.ctx.close(), s.ctx.close()]);
}

/** two instructors at one draft, a server that does not answer, copies, drafts deleted */
async function drafts() {
  const say = "drafts:";
  const c = await course("Lab", []);
  const mate = await person("Mate", "instructor");
  await c.prof.rpc("add_instructor", { p_course: c.id, p_email: mate.email });
  const [a, b] = await Promise.all([device("desktop", "en"), device("desktop", "en")]);
  await Promise.all([enter(a, c.prof), enter(b, mate)]);
  for (const d of [a, b]) await near(d, "[data-view=tasks]").click();
  await near(a, "[data-new]").click();
  await a.page.locator("[data-radio=from] input").nth(1).check();
  await near(a, "[data-begin]").click();
  check(await soon(async () => (await near(a, "[data-builder] [data-section=what] input").inputValue()).length > 5), `${say} from an experiment: its title, aim and circuit are taken over`);
  await (await part(a, "what")).locator("input").first().fill("First");
  await kept(a);
  await near(b, "[data-view=class]").click();
  await near(b, "[data-view=tasks]").click();
  await b.page.locator("[data-do^=edit]").click();
  await (await part(b, "what")).locator("input").first().fill("Mate's title");
  await kept(b);
  await (await part(a, "what")).locator("input").first().fill("Mine");
  check(await has(a, "[data-save=conflict]"), `${say} two at one draft: nobody's words are overwritten unasked`);
  await a.act("theirs");
  check(await soon(async () => (await (await part(a, "what")).locator("input").first().inputValue()) === "Mate's title"), `${say} the other's words can be taken`);
  await (await part(b, "what")).locator("input").first().fill("Mate again");
  await kept(b);
  await (await part(a, "what")).locator("input").first().fill("Mine again");
  await has(a, "[data-save=conflict]");
  await a.page.locator("[data-save=conflict] button").first().click();
  check((await kept(a)) && sql(`select spec->>'title' from assignment_drafts d join assignments x on x.id = d.assignment_id where x.course_id = '${c.id}'`) === "Mine again", `${say} or one's own be kept`);
  await a.ctx.route("**/rest/v1/rpc/put_draft", (r: any) => r.abort());
  await (await part(a, "what")).locator("input").first().fill("Offline words");
  check(await has(a, "[data-save=away]"), `${say} not kept without the server, and it says so`);
  await a.page.locator("[data-builder] > button").click();
  await has(a, "[data-studio]");
  await a.ctx.unroute("**/rest/v1/rpc/put_draft");
  await a.page.locator("[data-studio] .bg-warn-wash button").click();
  check((await (await part(a, "what")).locator("input").first().inputValue()) === "Offline words", `${say} the words are still there after leaving the page`);
  await a.page.locator("[data-save=away] button").click();
  check(await kept(a), `${say} and are kept when it answers again`);
  await a.page.locator("[data-builder] > button").click();
  await a.page.locator("[data-do^=copy]").click();
  check((await kept(a)) && (await (await part(a, "what")).locator("input").first().inputValue()) === "Offline words (copy)", `${say} a copy is an assignment of its own`);
  await part(a, "publish");
  await a.page.locator("[data-section=publish] button.text-bad-ink").click();
  await a.act("deldraft");
  check(await has(a, "[data-studio='1']"), `${say} a draft can be deleted`);
  check(!real(a, b).length, `${say} no console errors`, real(a, b).slice(0, 4));
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

/** every page of both sides on one screen: contrast, sizes, names, languages, both appearances */
async function look(kind: string, lang: string) {
  const ar = lang === "ar";
  const c = await course(ar ? "إلكترونيات" : "Electronics", ["Pupil", "Other"]);
  const words = { title: ar ? "مقسم الجهد" : "Divider", text: ar ? "اكتب ما يلزم" : "Write what is needed" };
  const m = { where: { by: "inst", inst: "dmm" }, unit: "V", q: "mean" };
  const spec = { v: 1, title: words.title, about: words.text, goals: [words.text], steps: words.text, start: divider(), experiment: "ex1", way: "start", fixed: true, range: { R: [100, 1e4], C: [1e-9, 1e-4] }, added: 1, aids: { design: false, micro: true, showme: true, theory: false }, mode: "real", tasks: [{ id: "v", kind: "value", text: words.text, points: 4, m, min: 7.6, max: 8.4 }, { id: "r", kind: "reading", text: words.text, points: 2, m, tol: 0.05 }, { id: "w", kind: "wiring", text: words.text, points: 2 }, { id: "p", kind: "parts", text: words.text, points: 1, part: "R", min: 1, max: 3 }, { id: "s", kind: "safe", text: words.text, points: 1 }, { id: "a", kind: "answer", text: words.text, points: 2 }, { id: "j", kind: "review", text: words.text, points: 2 }] };
  const key = { wiring: { w: divider() }, notes: { a: words.text } };
  const id = uuid();
  const put = await c.prof.rpc("put_draft", { p_id: id, p_course: c.id, p_spec: spec, p_key: key, p_base: 0 });
  const done = await c.prof.rpc("publish_assignment", { p_id: id, p_base: put.body?.revision, p_due: "2027-01-01T20:59:00Z", p_attempts: 3, p_results: "now" });
  if (!done.body?.ok) throw new Error(`publish: ${JSON.stringify([put, done])}`);
  const bad: unknown[] = [];
  let n = 0;
  const [t, s] = await Promise.all([device(kind, lang), device(kind, lang)]);
  const at = async (d: Dev, name: string) => {
    if (name && !(await d.page.evaluate(() => !!document.getElementById("still")))) await d.page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}" }).then((h: any) => h.evaluate((e: any) => (e.id = "still")));
    for (const theme of ["light", "dark"]) {
      await d.page.evaluate((x: string) => ((document.documentElement.dataset.theme = x), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))), theme);
      const { found: x } = await d.page.evaluate(audit);
      n++;
      const typed = `Pupil Other Prof Electronics A1 ${words.title} ${words.text}`;
      x.latin = x.latin?.filter((y: string) => !typed.includes(y) && !PRINTED.has(y));
      for (const k of ["contrast", "targets", "names", "cut", "tiny", "arabic", "latin", "attrs", "small"]) if (x[k]?.length) bad.push([name, theme, k, x[k].slice(0, 5)]);
      if (SHOTS) await d.page.screenshot({ path: `${SHOTS}/${kind}-${lang}-${name}-${theme}.png` });
      // and the rest of a long page
      const more = await d.page.evaluate(() => [...document.querySelectorAll("#acc-page, .panel-body, [data-scroll]")].some((e) => e.scrollWidth > e.clientWidth + 1));
      if (more) bad.push([name, theme, "wider than its panel"]);
    }
  };
  await enter(s, c.pupils[0]);
  await has(s, `[data-task="${id}"]`);
  await at(s, "s-list");
  await s.act(`task:${id}`);
  await has(s, "[data-assignment]");
  await at(s, "s-task");
  const li = s.page.locator("[data-assignment] [data-task-id]");
  await bench(s, `b.setPower(true)`);
  await li.nth(1).locator("input").fill("8");
  await li.nth(5).locator("textarea").fill(words.text);
  await near(s, "[data-hand-in]").click();
  await near(s, "[data-hand-in-now]").scrollIntoViewIfNeeded();
  await at(s, "s-sure");
  await near(s, "[data-hand-in-now]").click();
  await has(s, "[data-receipt]");
  await near(s, "[data-receipt]").scrollIntoViewIfNeeded();
  await at(s, "s-receipt");
  await bench(s, `b.setPanel("account")`);
  await has(s, "[data-sent]");
  await s.page.locator("[data-sent] button").first().click();
  await has(s, "[data-result]");
  await at(s, "s-result");

  await enter(t, c.prof);
  await near(t, "[data-view=tasks]").click();
  await has(t, "[data-assignment-row]");
  await at(t, "t-list");
  await near(t, "[data-new]").click();
  await t.page.locator("[data-radio=from] input").nth(1).check();
  await at(t, "t-new");
  await t.act(`edit:${id}`);
  await has(t, "[data-builder]");
  for (const x of ["what", "circuit", "aids", "tasks", "try", "publish"]) {
    const p = await part(t, x);
    if (x === "try") await p.locator("[data-do=try]").click().then(() => has(t, "[data-trial]"));
    await p.locator("summary").first().evaluate((e: any) => e.scrollIntoView({ block: "start" }));
    await at(t, `t-${x}`);
    if (x === "tasks")
      for (const k of [1, 2, 6]) {
        await p.locator("[data-edit-task]").nth(k).evaluate((e: any) => e.scrollIntoView({ block: "start" }));
        await at(t, `t-tasks${k}`);
      }
    await p.locator("summary").first().click();
  }
  await t.page.locator("[data-builder] > button").click();
  await near(t, "[data-hands]").click();
  await has(t, "[data-hand]");
  await at(t, "t-sent");
  await t.page.locator("[data-hand] button").first().click();
  await has(t, "[data-reviewed]");
  await at(t, "t-hand");
  const mk = t.page.locator("[data-reviewed] [data-mark]");
  await mk.nth(5).locator("input").fill("2");
  await mk.nth(6).locator("input").fill("1");
  await mk.nth(5).evaluate((e: any) => e.scrollIntoView({ block: "start" }));
  await at(t, "t-marks");
  await t.act("marks");
  await t.said("saved");
  await t.act("release");
  await t.said("s_shown");
  await t.page.locator("[data-grade-log] summary").click();
  await near(t, "[data-grade-log]").evaluate((e: any) => e.scrollIntoView({ block: "start" }));
  await at(t, "t-log");
  await near(t, "[data-view=overview]").click();
  await has(t, "[data-overview=full]");
  await t.page.locator("[data-sum] details summary").first().click();
  await at(t, "t-overview");
  await near(t, "[data-person]").scrollIntoViewIfNeeded();
  await at(t, "t-overview2");
  check(!bad.length, `${kind}/${lang} look: ${n} views, readable, large enough, named, in one language`, bad);
  check(!real(t, s).length, `${kind}/${lang} look: no console errors`, real(t, s).slice(0, 4));
  await Promise.all([t.ctx.close(), s.ctx.close()]);
}

void main({
  use: { ar: () => whole("desktop", "phone", "ar"), en: () => whole("phone", "desktop", "en"), drafts },
  look: Object.fromEntries(["phone", "desktop"].flatMap((k) => ["ar", "en"].map((l) => [`look-${k}-${l}`, () => look(k, l)]))),
});
