/**
 * The four parts of the lab as one piece of work, in real browsers against a real local backend: a wish
 * becomes a circuit, the circuit is checked and simulated, looked into with the microscope, shared with a
 * second student, saved and restored, handed in for an assignment, marked and shown. Runs like cloud.ts.
 */
import { person, sql, uuid, type Person } from "../cloud/lib";
import { EMPTY_SPEC } from "../../src/assign/spec";
import { check, device, main, SHOTS, soon } from "./kit";
// @ts-expect-error plain JavaScript
import { audit, PRINTED } from "./surfaces.mjs";

type Dev = Awaited<ReturnType<typeof device>>;
const bench = (d: Dev, f: string): Promise<any> => d.page.evaluate(`((b) => ${f})(window.__lab.bench.getState())`);
const does = (d: Dev, f: string) => bench(d, `void ${f}`);
const has = (d: Dev, sel: string, tries = 300) => soon(() => d.page.locator(sel).count(), tries);
const near = (d: Dev, sel: string) => d.page.locator(sel).first();
const real = (...ds: Dev[]) => ds.flatMap((x) => x.problems).filter((x) => !/Failed to load resource|ERR_INTERNET|Fetch API|net::|WebSocket/.test(x));
/** opens a page; after a reload it may be open already, and setPanel would close it */
const panel = (d: Dev, p: string) => bench(d, `b.panel !== "${p}" && b.setPanel("${p}")`);
/** what the multimeter on this page shows, once the circuit has settled */
const meter = (d: Dev) => d.page.evaluate(() => Number((window as any).__lab.sim.getState().readings.dmm.value ?? NaN)) as Promise<number>;
const reads = (d: Dev, ok: (v: number) => boolean) => soon(async () => ok(await meter(d)), 300);

async function enter(d: Dev, p: Person) {
  await d.open();
  await d.signIn(p.email);
  await d.who("in");
  await d.tab("courses");
  await near(d, "[data-open-course]").click();
}
async function top(d: Dev, k: string) {
  // the design page stands among the experiments, the others under More; on a phone the places come back once the panel is closed
  const at = k === "design" ? '[data-tour="experiments"]' : "[data-more]";
  if (!(await d.page.locator(`[data-${k}]`).count())) {
    if (!(await d.page.locator(at).count())) await d.page.getByRole("button", { name: /^(Back|رجوع)$/ }).first().click();
    await d.page.locator(at).click();
    await d.page.waitForTimeout(600); // the page has come in
  }
  await d.page.locator(`[data-${k}]`).first().click({ force: true });
}
const partOf = async (d: Dev, id: string) => {
  const at = d.page.locator(`[data-section=${id}]`);
  if ((await at.getAttribute("open")) === null) await at.locator("summary").first().click();
  return at;
};
const M = { where: { by: "inst", inst: "dmm" }, unit: "V", q: "mean" };
const spec = (ar: boolean, group: number) => ({
  ...EMPTY_SPEC,
  title: ar ? "مقسم إلى 5 فولت" : "Divider to 5 V",
  about: ar ? "صمّم مقسم جهد يعطي 5 فولت من 12 فولت لحمل 10 كيلو أوم." : "Design a divider that gives 5 V from 12 V for a load of 10 kΩ.",
  way: "goal",
  group,
  tasks: [
    { id: "v", kind: "value", text: ar ? "5 فولت عند الخرج" : "5 V at the output", points: 5, m: M, min: 4.75, max: 5.25 },
    { id: "r", kind: "reading", text: ar ? "قس فولتية الخرج" : "Measure the output", points: 3, m: M, tol: 0.05 },
    { id: "a", kind: "answer", text: ar ? "لماذا يغيّر الحمل الفولتية؟" : "Why does the load change it?", points: 2 },
  ],
});

/** contrast, size, names, words of one surface in both themes */
async function look(d: Dev, name: string, own: string) {
  if (!(await d.page.evaluate(() => !!document.getElementById("still")))) await d.page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}" }).then((h: any) => h.evaluate((e: any) => (e.id = "still")));
  const bad: unknown[] = [];
  for (const theme of ["light", "dark"]) {
    await d.page.evaluate((x: string) => ((document.documentElement.dataset.theme = x), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))), theme);
    const { found: x } = await d.page.evaluate(audit);
    for (const k of ["latin", "attrs"]) x[k] = x[k]?.filter((y: string) => !`Prof Ali Hasan Sara Omar Electronics ${own}`.includes(y) && !PRINTED.has(y));
    for (const [k, v] of Object.entries(x)) if ((v as string[])?.length) bad.push([theme, k, v]);
    if (SHOTS) await d.page.screenshot({ path: `${SHOTS}/${name.replace(/[^\w+]+/g, "-")}-${theme}.png` });
  }
  await d.page.evaluate(() => (document.documentElement.dataset.theme = "light"));
  check(!bad.length, `${name}: readable, large enough, named, in one language, light and dark`, bad);
}

/** the whole of section 12, with a group */
async function whole(ak: string, sk: string, lang: string) {
  const say = `${ak}+${sk}/${lang} whole:`;
  const ar = lang === "ar";
  const [prof, a, b, zaid] = await Promise.all([person("Prof", "instructor"), person("Ali Hasan"), person("Sara Omar"), person("Zaid")]);
  const course = uuid(),
    task = uuid();
  await prof.rpc("create_course", { p_id: course, p_title: "Electronics" });
  const code = sql(`select code from course_codes where course_id = '${course}'`);
  for (const p of [a, b]) await p.rpc("join_course", { p_code: code, p_grp: "A1" });
  await prof.rpc("put_draft", { p_id: task, p_course: course, p_spec: spec(ar, 1), p_key: { wiring: {}, notes: {} }, p_base: 0 });

  // the instructor allows groups and publishes
  const t = await device("desktop", lang);
  await enter(t, prof);
  await near(t, "[data-view=tasks]").click();
  await t.act(`edit:${task}`);
  await has(t, "[data-builder]");
  const aids = await partOf(t, "aids");
  check((await aids.locator("select").inputValue()) === "1", `${say} an assignment is done alone until the instructor says otherwise`);
  await aids.locator("select").selectOption("2");
  await has(t, "[data-save=kept]");
  await aids.scrollIntoViewIfNeeded();
  await look(t, `${say} builder`, "");
  await partOf(t, "publish");
  await t.act("publish");
  await near(t, "[data-yes-publish]").click();
  check((await t.said("s_published")) && sql(`select spec->>'group' from assignment_versions where assignment_id = '${task}'`) === "2", `${say} published for groups of two`);

  // 1. a wish becomes a circuit, for the assignment on the bench
  const ali = await device(ak, lang);
  await enter(ali, a);
  await ali.act(`task:${task}`);
  check(await has(ali, `[data-assignment="${task}"] [data-group=alone]`), `${say} the assignment says that a group is allowed`);
  await look(ali, `${say} assignment`, "");
  await top(ali, "design");
  const wish = ali.page.locator("[data-design-page=choose] form input");
  await wish.fill(ar ? "مقسم جهد من 12 فولت إلى 5 فولت" : "voltage divider from 12 V to 5 V");
  await wish.press("Enter");
  await ali.page.locator("[data-field=rl] input[type=text]").fill("10k");
  await near(ali, "[data-go]").click();
  // 2. validated before it is offered
  check(await has(ali, "[data-review][data-ok=true][data-fresh=true]"), `${say} 1-2. a goal in words gives a circuit that was checked by the simulator`);
  await near(ali, "[data-place]").click();
  // 3. on the bench: its own simulation
  check((await has(ali, "[data-on-bench][data-ok=true][data-fresh=true]")) && (await reads(ali, (v) => Math.abs(v - 5) < 0.25)), `${say} 3. on the bench the multimeter shows it`, await meter(ali));
  // 4. the microscope, on a part of this circuit and its values
  await ali.page.locator("[data-on-bench] button").nth(1).click();
  check((await has(ali, "[data-micro-part]")) && (await soon(() => ali.page.locator("[data-fresh=true]").count())), `${say} 4. the microscope opens on a part of the design`);
  const watts = () => ali.page.locator("[data-qty]").allInnerTexts();
  const before = (await watts()).join("|");
  check(/V|A|W/.test(before), `${say} with the values of this circuit`, before);

  // 5. shared with the group
  await panel(ali, "task");
  await ali.page.locator("[data-group=alone] [data-do=make]").click();
  check((await has(ali, "[data-share-panel=bench] [data-group-of]")) && (await has(ali, "[data-link=live]")), `${say} 5. the group gets a bench that begins with this circuit`);
  await look(ali, `${say} group bench`, "");
  await ali.page.locator("[data-form=invite] select").first().selectOption("editor");
  await ali.act("invite");
  await has(ali, "[data-fresh-link] input");
  const url = await near(ali, "[data-fresh-link] input").inputValue();
  const no = await zaid.rpc("join_session", { p_token: url.split("=")[1] });
  check(no.body.why === "course", `${say} the link lets nobody in who is not in the course`, no.body);
  const sara = await device(sk, lang);
  await enter(sara, b);
  await panel(sara, "share");
  await sara.page.fill("[data-form=link] input", url);
  await sara.page.locator("[data-form=link] [data-do=join]").click();
  check((await has(sara, "[data-share-panel=bench]")) && (await bench(sara, `b.task?.id === "${task}" && b.customParts.length === 3 && b.design?.kind === "divider"`)), `${say} the classmate finds the circuit, its goal and the assignment`, await bench(sara, "[b.task?.id, b.customParts.length, b.design?.kind]"));
  await top(sara, "design");
  check(await has(sara, "[data-on-bench][data-ok=true][data-fresh=true]"), `${say} and checks it against the same goal`);
  check(!(await sara.page.locator("[data-other], [data-sheet], [data-together]").count()), `${say} no other design is made on a bench that is common`);

  // one changes a resistor, the other sees the circuit and its new result, never the old one as new
  await panel(ali, "none");
  await top(ali, "design");
  await has(ali, "[data-on-bench][data-fresh=true]");
  const was = await near(sara, "[data-bench-part=R2] select").inputValue();
  await ali.page.evaluate(() => {
    const w = window as any;
    w.__lie = 0;
    // a verdict "fresh and met" while the changed resistor stands there would be a stale result shown as current
    const look = () => {
      const r2 = w.__lab.bench.getState().customParts.find((p: any) => p.id === "R2")?.value;
      if (r2 === 10000 && document.querySelector("[data-on-bench][data-fresh=true][data-ok=true]")) w.__lie++;
      w.__loop = requestAnimationFrame(look);
    };
    look();
  });
  await near(sara, "[data-bench-part=R2] select").selectOption("10000");
  check((await soon(() => bench(ali, `b.customParts.find((p) => p.id === "R2").value === 10000`))) && (await reads(ali, (v) => v > 5.5)), `${say} the classmate changes a resistor: the other sees it and the new voltage`, await meter(ali));
  // scenario 4: not met, said and shown why
  check((await has(ali, "[data-on-bench][data-fresh=true][data-ok=false]")) && (await ali.page.locator("[data-goal=vo][data-ok=false]").count()) === 1, `${say} and that the goal is no longer met, with the goal that fails`);
  const verdict = await near(ali, "[data-verdict]").innerText();
  check(verdict.length > 20 && (await near(ali, "[data-goal=vo]").innerText()).includes("V"), `${say} in words and with the measured value`, verdict);
  check((await ali.page.evaluate(() => (cancelAnimationFrame((window as any).__loop), (window as any).__lie))) === 0, `${say} at no moment was the old result shown as the new one's`);
  // the microscope on the shared circuit follows it
  await near(ali, "[data-on-bench] [data-bench-part=R2]").waitFor();
  await ali.page.locator("[data-on-bench] button").nth(1).click();
  await soon(() => ali.page.locator("[data-fresh=true]").count());
  check((await soon(async () => (await watts()).join("|") !== before)), `${say} the microscope shows the changed circuit`);
  await near(sara, "[data-bench-part=R2] select").selectOption(was);
  check((await has(sara, "[data-on-bench][data-ok=true][data-fresh=true]")) && (await reads(ali, (v) => Math.abs(v - 5) < 0.25)), `${say} put right again, it is met for both`);

  // each one's own readings and answers
  await panel(ali, "task");
  check(await has(ali, "[data-group=here]"), `${say} the assignment stands beside the common circuit`);
  const li = (d: Dev, k: number) => d.page.locator("[data-assignment] [data-task-id]").nth(k);
  const take = async (d: Dev, words: string) => {
    await li(d, 1).locator("button").first().click();
    await li(d, 1).locator("[data-instruments] button:not([disabled])").first().click();
    await li(d, 2).locator("textarea").fill(words);
  };
  await take(ali, ar ? "لأن الحمل يوازي المقاومة السفلى." : "The load is parallel to the lower resistor.");
  await look(ali, `${say} group assignment`, "");
  await panel(sara, "task");
  check((await li(sara, 2).locator("textarea").inputValue()) === "" && (await li(sara, 1).locator("input").inputValue()) === "", `${say} what one writes the other does not see`);
  const seen = sql(`select count(*) from bench_ops o join lab_sessions s on s.id = o.session_id where s.assignment_id = '${task}' and o.set::text ~ 'parallel|يوازي'`);
  check(seen === "0", `${say} nor does it reach the server before it is handed in`);

  // 6. saved and restored: a copy among one's own work, the bench of the group after a reload
  await panel(ali, "share");
  await near(ali, "[data-copy-bench]").click();
  check((await bench(ali, "b.saves.some((x) => x.design?.kind === 'divider' && x.snapshot.customParts.length === 3)")) === true, `${say} 6. a copy with its goal is among the saved work`);
  await new Promise((r) => setTimeout(r, 600));
  await ali.page.reload();
  await ali.page.waitForFunction(() => (window as any).__lab?.ui.getState().ready);
  check((await has(ali, "[data-link=live]")) && (await soon(() => bench(ali, `b.task?.answers.a?.length > 10 && !!b.task.readings.r && b.customParts.length === 3 && b.design?.kind === "divider"`))), `${say} after a reload circuit, goal, reading and answer are all there`, await bench(ali, "[b.task?.answers, b.customParts.length, b.design?.kind]"));
  await panel(ali, "share");
  await near(ali, "[data-back]").click();
  check((await bench(ali, "[b.stash, b.task?.id, b.design?.kind]")).join() === `,${task},divider`, `${say} one's own bench is as it was left`);
  const copy = await bench(ali, "b.saves.find((x) => x.design && !x.task)?.id");
  await does(ali, "b.clearWires()");
  await does(ali, `b.loadSave("${copy}", "before")`);
  check((await bench(ali, "b.customParts.length === 3 && b.wires.length > 2 && b.design?.kind === 'divider'")) && (await reads(ali, (v) => Math.abs(v - 5) < 0.25)), `${say} the saved copy opens again and works`);
  await panel(ali, "account");
  await ali.who("in");
  if (!(await ali.page.locator("[data-group-open]").count())) {
    if (!(await ali.page.locator("[data-task]").count())) await ali.tab("courses"), await near(ali, "[data-open-course]").click();
  }
  await near(ali, "[data-group-open]").click();
  check((await has(ali, "[data-group=here]")) && (await li(ali, 2).locator("textarea").inputValue()).length > 10, `${say} from the course one gets back to the group's bench, with one's own answer`, await bench(ali, "[b.task?.answers, b.panel, b.stash?.by]"));

  // 7. each hands in; the instructor reviews
  const hand = async (d: Dev) => {
    await near(d, "[data-hand-in]").click();
    await near(d, "[data-hand-in-now]").click();
    await has(d, "[data-handin=done] [data-receipt]");
    return (await near(d, "[data-receipt]").getAttribute("data-receipt"))!;
  };
  const first = await hand(ali);
  await take(sara, ar ? "لا أعلم" : "I do not know");
  const second = await hand(sara);
  check(sql(`select string_agg(jsonb_array_length(people)::text, ',') from submissions where id in ('${first}', '${second}')`) === "2,2" && first !== second, `${say} 7. each hands in for themselves; the server notes who was in the group`);
  await soon(async () => sql(`select count(*) from grades where auto is not null and submission_id in ('${first}', '${second}')`) === "2");
  await t.page.locator("[data-builder] button").first().click();
  await near(t, "[data-view=overview]").click();
  await soon(() => t.page.locator("[data-figure=o_handed][data-n='2']").count());
  await t.page.locator(`[data-sum="${task}"] button`).first().click();
  await t.act(`hand:${first}`);
  await has(t, `[data-reviewed="${first}"]`);
  const who = await near(t, "[data-partners]").innerText();
  check(/Ali Hasan/.test(who) && /Sara Omar.*\D2\D/s.test(who), `${say} the instructor reads with whom, and that the classmate made two changes`, who);
  check((await near(t, "[data-mark]").getAttribute("data-points")) === "5" && (await t.page.locator("[data-mark]").nth(1).getAttribute("data-points")) === "3", `${say} value and reading are marked by the server's own solution`, await t.page.locator("[data-mark]").allInnerTexts());
  await look(t, `${say} review`, "limit parallel lower resistor");
  await near(t, "[data-see]").click();
  await has(t, "[data-reviewing]");
  await top(t, "design");
  check(await has(t, "[data-on-bench][data-ok=true][data-fresh=true]"), `${say} on the instructor's bench the circuit can be checked against its goal`);
  await near(t, "[data-reviewing] button").click();
  await has(t, `[data-reviewed="${first}"]`);
  await t.page.locator("[data-mark]").nth(2).locator("input").fill("2");
  await t.page.locator("[data-reviewed] textarea").last().fill(ar ? "عمل جيد" : "Good work");
  await t.act("marks");
  await t.said("saved");
  await t.act("release");
  check(await t.said("s_shown"), `${say} marked and shown`);
  // the student sees it, and so does nobody else
  await panel(ali, "account");
  if (!(await ali.page.locator("[data-sent]").count())) await panel(ali, "none"), await panel(ali, "account");
  await ali.who("in");
  if (!(await ali.page.locator("[data-task]").count())) await ali.tab("courses"), await near(ali, "[data-open-course]").click();
  await has(ali, `[data-sent="${first}"]`);
  await ali.page.locator(`[data-sent="${first}"] button`).click();
  check((await has(ali, "[data-final='10'] ")) && (await has(ali, "[data-group-was='2']")) && /عمل جيد|Good work/.test(await near(ali, "[data-feedback]").innerText()), `${say} the student reads the mark, the words, and that it was group work`);
  await look(ali, `${say} result`, "");
  check((await b.rpc("my_result", { p_submission: first })).status >= 400, `${say} the partner does not get it`);
  check(!real(t, ali, sara).length, `${say} no errors in the pages`, real(t, ali, sara));
  await Promise.all([t, ali, sara].map((d) => d.ctx.close()));
}

/** what a group is not: a second one, a bench without its assignment, a design tool that is switched off */
async function edges() {
  const say = "groups:";
  const [prof, a] = await Promise.all([person("Prof", "instructor"), person("Ali Hasan")]);
  const course = uuid();
  await prof.rpc("create_course", { p_id: course, p_title: "Electronics" });
  await a.rpc("join_course", { p_code: sql(`select code from course_codes where course_id = '${course}'`) });
  const made = async (x: object) => {
    const id = uuid();
    const d = await prof.rpc("put_draft", { p_id: id, p_course: course, p_spec: { ...spec(false, 3), ...x }, p_key: { wiring: {}, notes: {} }, p_base: 0 });
    await prof.rpc("publish_assignment", { p_id: id, p_base: d.body.revision, p_due: null, p_attempts: null, p_results: "released" });
    return id;
  };
  const alone = await made({ title: "Alone", group: 1 });
  const id = await made({ title: "Group", aids: { design: false, micro: false, show: true, theory: true }, range: { R: [100, 5000], C: null } });
  const d = await device("desktop", "en");
  await enter(d, a);
  await d.act(`task:${alone}`);
  await has(d, `[data-assignment="${alone}"]`);
  check(!(await d.page.locator("[data-group]").count()), `${say} an assignment for one says nothing about groups`);
  await panel(d, "account");
  await d.act(`task:${id}`);
  await has(d, `[data-assignment="${id}"] [data-group]`);
  await d.page.locator("[data-group] [data-do=make]").click();
  await has(d, "[data-link=live]");
  // the rules of the assignment hold on the common bench
  await panel(d, "none");
  await top(d, "design");
  check((await bench(d, "b.panel")) !== "design" && /does not allow/.test(await bench(d, "b.toast?.text ?? ''")), `${say} an aid that is switched off stays off on the common bench`, await bench(d, "[b.panel, b.toast]"));
  check((await bench(d, `b.may({ k: "value", kind: "R", value: 10000 })`)) === false && (await bench(d, `b.may({ k: "value", kind: "R", value: 1000 })`)) === true, `${say} and so do the values it allows`);
  // pressed once more from one's own bench: the same group, no second one
  await panel(d, "share");
  await near(d, "[data-back]").click();
  await panel(d, "task");
  await d.page.locator("[data-group=alone] [data-do=make]").click();
  await has(d, "[data-link=live]");
  check(sql(`select count(*) from lab_sessions where assignment_id = '${id}'`) === "1", `${say} asked twice there is still one bench`);
  // the bench is deleted: the assignment goes on alone, with what was written
  await panel(d, "task");
  await d.page.locator("[data-assignment] textarea").fill("Mine");
  await panel(d, "share");
  await d.page.locator("#sh-people").click();
  await d.page.locator("#sh-page button", { hasText: "Delete now" }).click();
  await d.page.locator("[data-do^='erase:']").click();
  check((await soon(() => bench(d, "b.stash === null"))) && (await bench(d, `b.task?.id`)) === id, `${say} when the bench is deleted one's own is back, with the assignment`);
  check((await bench(d, "b.task.answers.a")) === "Mine", `${say} and with the answer that was written at the group's bench`, await bench(d, "b.task.answers"));
  check(!real(d).length, `${say} no errors in the page`, real(d));
  await d.ctx.close();
}

void main({ whole: { en: () => whole("desktop", "phone", "en"), ar: () => whole("phone", "desktop", "ar") }, edges: { edges } });
