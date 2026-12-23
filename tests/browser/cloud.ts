/**
 * The account, courses and roles in a real browser, against a real local backend.
 *   npx supabase start && npm run test:cloud:browser      builds the lab for it into .next-cloud first
 *   KEEP_BUILD=1 …                                        uses the build that is there
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { API, KEY, mailCode, PASSWORD, person, sql, uuid } from "../cloud/lib";
// @ts-expect-error plain JavaScript
import { audit, PRINTED } from "./surfaces.mjs";

const { chromium, devices } = require(`${execSync("npm root -g").toString().trim()}/playwright`);
const PORT = 3124,
  HOME = `http://localhost:${PORT}/`;
const env = { ...process.env, LAB_DIST: ".next-cloud", NEXT_PUBLIC_SUPABASE_URL: API, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY };
if (!process.env.KEEP_BUILD) execSync("npx next build", { env, stdio: ["ignore", "ignore", "inherit"] });
const server: ChildProcess = spawn("npx", ["next", "start", "-p", String(PORT)], { env, stdio: "ignore", detached: true });
async function ready() {
  for (let k = 0; !(await fetch(HOME).then((r) => r.ok, () => false)); k++) {
    if (k > 100) throw new Error("the server did not start");
    await new Promise((r) => setTimeout(r, 200));
  }
}
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let failed = 0;
const check = (ok: unknown, what: string, info?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${info !== undefined && !ok ? " " + JSON.stringify(info) : ""}`);
};
const soon = async (f: () => Promise<unknown>, tries = 100) => {
  for (let k = 0; k < tries; k++) {
    if (await f()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};
let browser: any;
const SCREEN: Record<string, object> = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { ...devices["iPhone 13"] } };

async function device(kind: string, lang: string, ctx?: any) {
  ctx ??= await browser.newContext({ ...SCREEN[kind] });
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on("pageerror", (e: Error) => problems.push(`exception: ${e.message}`));
  page.on("console", (m: any) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
  // what the TypeScript runner wraps functions in, for those that are sent into the page
  await page.addInitScript("globalThis.__name = (f) => f");
  await page.addInitScript(() => {
    // the offline copy belongs to the other build and has its own suite
    delete (Navigator.prototype as any).serviceWorker;
    localStorage.setItem("mosul-elab-welcomed", "1");
    sessionStorage.setItem("mosul-elab-entered", "1");
  });
  const go = async (hash = "") => {
    await page.goto(HOME + hash);
    await page.waitForFunction(() => (window as any).__lab?.ui.getState().ready, null, { timeout: 30000 });
    await page.evaluate((l: string) => (window as any).__lab.bench.getState().setLang(l), lang);
  };
  await go();
  const open = async () => {
    if (await page.locator("[data-who]").count()) return;
    if (await page.locator("[data-more]").count()) await page.locator("[data-more]").click();
    await page.locator("[data-account]").click();
    await page.locator("[data-who]:not([data-who=asking])").waitFor();
  };
  const who = (x: string) => soon(() => page.locator(`[data-who=${x}]`).count());
  const said = (k: string) => soon(() => page.locator(`[data-said=${k}]`).count());
  const act = (k: string) => page.locator(`[data-do="${k}"]`).first().click();
  const tab = (k: string) => page.locator(`#acc-${k}`).click();
  const signIn = async (mail: string, pass = PASSWORD) => {
    await page.fill("[data-form=in] input[name=email]", mail);
    await page.fill("[data-form=in] input[name=password]", pass);
    await act("door");
  };
  return { ctx, page, problems, go, open, who, said, act, tab, signIn };
}
const field = (page: any, form: string, label: RegExp) => page.locator(`[data-form=${form}]`).getByLabel(label);

/** a new student on a phone: account, code, name; work kept and opened on another device; password; leaving */
async function student(kind: string, lang: string) {
  const say = `${kind}/${lang} account:`;
  const d = await device(kind, lang);
  const { page } = d;
  const asked: string[] = [];
  page.on("request", (r: any) => asked.push(r.url()));
  await page.waitForTimeout(2500);
  check(!asked.some((u) => u.includes("54321") || u.includes("/api/")), `${say} without opening the page nobody is asked anything`, asked);
  await d.open();
  check(await d.who("out"), `${say} not signed in: the door is shown`);
  await page.locator("[data-door=up]").click();
  await d.act("door");
  check((await page.locator("[aria-invalid=true]").count()) === 3 && (await soon(() => page.evaluate(() => (document.activeElement as HTMLInputElement).name === "name"))), `${say} an empty form marks its fields and puts the cursor in the first`);
  const mail = `new.${uuid().slice(0, 8)}@example.test`;
  await page.fill("input[name=name]", lang === "ar" ? "مريم سالم" : "Mary S.");
  await page.fill("input[name=email]", mail);
  await page.fill("input[name=new-password]", PASSWORD);
  await d.act("door");
  await page.locator("[data-form=code]").waitFor();
  const code = await mailCode(mail);
  await page.fill("input[name=code]", code === "111111" ? "222222" : "111111");
  await d.act("door");
  check(await d.said("e_otp_expired"), `${say} a wrong code is refused in words`);
  const arabic = code.replace(/\d/g, (x) => "٠١٢٣٤٥٦٧٨٩"[+x]);
  await page.fill("input[name=code]", lang === "ar" ? arabic : code);
  await d.act("door");
  check(await d.who("in"), `${say} the code from the mail opens the account${lang === "ar" ? ", Arabic digits too" : ""}`);
  const jar = await d.ctx.cookies();
  const c = jar.find((x: any) => x.name === "elab");
  const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]));
  check(c?.httpOnly && c.sameSite === "Strict" && c.expires === -1 && !/eyJ|refresh/.test(kept), `${say} the sign-in stands only in a cookie no script can read, and ends with the browser`, { c, kept: kept.slice(0, 200) });

  // work
  await page.evaluate(() => {
    const b = (window as any).__lab.bench.getState();
    b.addWire("tr:ps.p5", "tr:vr1.a");
    b.saveExperiment("My circuit");
  });
  await page.locator("[data-local]").waitFor();
  check(sql(`select count(*) from saves s join auth.users u on u.id = s.owner where u.email = '${mail}'`) === "0", `${say} saving on the device sends nothing`);
  await page.locator("[data-do^=keep]").click();
  check(await soon(() => page.locator("[data-kept]").count()), `${say} kept in the account when asked`);
  check(await soon(() => page.locator("[data-cloud]").count().then((n: number) => n === 1)), `${say} and listed there once`);

  // another device
  const e = await device(kind === "phone" ? "desktop" : "phone", lang);
  await e.open();
  await e.signIn(mail, "wrong password");
  check(await e.said("e_invalid_credentials"), `${say} a wrong password is refused`);
  await e.page.getByRole("checkbox").check();
  await e.signIn(mail);
  await e.who("in");
  const c2 = (await e.ctx.cookies()).find((x: any) => x.name === "elab");
  check(c2.expires > Date.now() / 1000 + 29 * 86400, `${say} "stay signed in" keeps it for a month`);
  await e.page.locator("[data-do^=open]").click();
  await e.said("opened");
  check(await e.page.evaluate(() => ((b) => b.wires.length === 1 && b.wires[0].a === "tr:ps.p5")((window as any).__lab.bench.getState())), `${say} on another device the circuit stands on the bench`);
  check(await soon(() => e.page.locator("[data-local] [data-kept]").count()), `${say} and is known there as kept, not as a second one`);
  await e.page.reload();
  await e.page.waitForFunction(() => (window as any).__lab?.ui.getState().ready);
  await e.open();
  check(await e.who("in"), `${say} still signed in after a reload`);
  // a second tab of the same browser
  const f = await device("desktop", lang, e.ctx);
  await f.open();
  check(await f.who("in"), `${say} the other tab is signed in too`);
  await f.tab("me");
  await f.act("out");
  check((await f.who("out")) && (await e.who("out")), `${say} signing out in one tab signs the other out`);
  check(!(await e.ctx.cookies()).some((x: any) => x.name === "elab"), `${say} and the cookie is gone`);

  // the first device: a new password with a code; the old one is worth nothing
  await e.page.locator("[data-door=forgot]").click();
  await e.page.fill("input[name=email]", mail);
  sql(`update auth.users set recovery_sent_at = null where email = '${mail}'`);
  await e.act("door");
  await e.page.locator("[data-form=reset]").waitFor();
  let next = "";
  await soon(async () => (next = await mailCode(mail)) !== code);
  await e.page.fill("input[name=code]", next);
  await e.page.fill("input[name=new-password]", PASSWORD);
  await e.act("door");
  check(await e.said("e_same_password"), `${say} the old password again is refused`);
  await e.page.fill("input[name=new-password]", "another horse 77");
  await e.act("door");
  check(await e.who("in"), `${say} a new password with the same code`);
  // the phone was signed out by that: it finds out at its next request after the hour of its token
  await page.reload();
  await page.waitForFunction(() => (window as any).__lab?.ui.getState().ready);
  await d.open();
  check(await d.who("out"), `${say} the other devices are signed out by a new password`);

  // one's own data
  await e.tab("me");
  const [file] = await Promise.all([e.page.waitForEvent("download", { timeout: 5000 }).catch(() => null), e.act("export")]);
  if (kind === "phone") {
    const text = await (await import("node:fs/promises")).readFile(await file.path(), "utf8");
    check(JSON.parse(text).email === mail && JSON.parse(text).saves.length === 1, `${say} the data can be downloaded`);
  }
  await e.page.locator("button.text-bad-ink").click();
  await e.act("del");
  check(await soon(() => e.page.locator("[data-leaves]").count()), `${say} deletion is asked for, with its day`);
  await e.act("del");
  check(await soon(() => e.page.locator("[data-leaves]").count().then((n: number) => !n)), `${say} and taken back`);

  // no server: the lab goes on
  await d.ctx.route("**/api/session", (r: any) => r.abort());
  await page.evaluate(() => (window as any).__lab.bench.getState().setPanel("none"));
  await d.open();
  check(await d.who("away"), `${say} without the server the page says so`);
  await page.evaluate(() => (window as any).__lab.bench.getState().setPower(true));
  check(await page.evaluate(async () => { const s = (window as any).__lab.sim, v = s.getState().version; (window as any).__lab.bench.getState().addWire("tr:ps.p12", "tr:vr2.a"); await new Promise((r) => setTimeout(r, 1500)); return s.getState().version > v; }), `${say} and the bench measures as before`);
  await d.ctx.unroute("**/api/session");
  await page.locator("[data-who=away] button").click();
  check(await d.who("out"), `${say} asking again finds it`);
  const real = [...d.problems, ...e.problems, ...f.problems].filter((x) => !/Failed to load resource/.test(x));
  check(!real.length, `${say} no console errors besides the refused requests`, real.slice(0, 4));
  for (const x of [d, e]) await x.ctx.close();
}

/** an administrator names an instructor, who makes a course, which students join by link and by code */
async function course() {
  const say = "course:";
  const [boss, prof, ali, sara] = await Promise.all([person("Boss", "admin"), person("Prof"), person("Ali"), person("Sara")]);
  const a = await device("desktop", "en");
  await a.open();
  await a.signIn(boss.email);
  await a.who("in");
  await a.tab("roles");
  await a.page.locator("[data-form=find] input").fill(prof.email);
  await a.act("find");
  await a.page.locator(`[data-found="${prof.id}"]`).waitFor();
  await a.page.locator("[data-found] select").selectOption("instructor");
  await a.page.locator("[data-found] input").fill("teaches the lab");
  await a.act("role");
  check((await a.said("changed")) && (await soon(async () => /Prof.*Student → Instructor.*Boss.*teaches the lab/s.test(await a.page.locator("[data-log]").innerText()))), `${say} an administrator names an instructor, and the log says who and why`);
  await a.page.locator("[data-form=find] input").fill(boss.email);
  await a.act("find");
  await a.page.locator(`[data-found="${boss.id}"]`).waitFor();
  check((await a.page.locator("[data-found] select").count()) === 0, `${say} nobody changes their own role`);

  const t = await device("desktop", "ar");
  await t.open();
  await t.signIn(prof.email);
  await t.who("in");
  check((await t.page.locator("#acc-roles").count()) === 0, `${say} an instructor has no page of roles`);
  await t.tab("courses");
  await t.page.locator("[data-form=course] input").first().fill("إلكترونيات 1");
  await t.act("create");
  await t.page.locator("[data-code]").waitFor();
  const code = await t.page.locator("[data-code]").getAttribute("data-code");
  check((await t.page.locator("[data-students='0']").count()) === 1, `${say} an empty course says that nobody has joined, with no made-up numbers`);
  // a student with the link, not yet signed in, on a phone
  const s = await device("phone", "ar");
  await s.go(`#join=${code!.slice(0, 4)}-${code!.slice(4)}`);
  await s.page.reload();
  await s.page.locator("[data-who=out]").waitFor();
  check(!s.page.url().includes("#"), `${say} the link opens the page; its code leaves the address`);
  await s.signIn(ali.email);
  await s.page.locator("[data-form=join]").waitFor();
  check((await s.page.locator("[data-form=join] input").first().inputValue()).replace("-", "") === code, `${say} after signing in the code is filled in`);
  await s.page.locator("[data-form=join] input").nth(1).fill("A1");
  await s.act("join");
  check((await s.said("joined")) && (await s.page.locator("[data-open-course]").count()) === 1, `${say} joined by the link`);
  await s.page.locator("[data-open-course]").click();
  check(!(await s.page.locator("[data-code], [data-member]").count()), `${say} a student sees neither the code nor the others`);
  // a second one by typing the code
  const z = await device("desktop", "en");
  await z.open();
  await z.signIn(sara.email);
  await z.who("in");
  await z.tab("courses");
  await z.page.locator("[data-form=join] input").first().fill("ABCD");
  await z.act("join");
  check((await z.page.locator("[aria-invalid=true]").count()) === 1, `${say} half a code is not sent`);
  await z.page.locator("[data-form=join] input").first().fill("ABCDEFGH");
  await z.act("join");
  check(await z.said("e_unknown"), `${say} a wrong code is refused in words`);
  await z.page.locator("[data-form=join] input").first().fill(code!.toLowerCase());
  await z.act("join");
  await z.said("joined");
  // the instructor looks again
  await t.page.locator("[data-course] button").first().click();
  await t.page.locator("[data-open-course]").click();
  await t.page.locator("[data-students='2']").waitFor();
  check(/A1/.test(await t.page.locator("#acc-page").innerText()), `${say} the instructor sees both, by group`);
  const row = t.page.locator(`[data-member="${sara.id}"]`);
  await row.locator("button").first().click();
  await row.locator("input").fill("B2");
  await row.locator("[data-do=group]").click();
  await t.said("saved");
  check(sql(`select grp from course_members where user_id = '${sara.id}'`) === "B2", `${say} and puts one into a group`);
  await t.page.locator(`[data-member="${sara.id}"] button.text-bad-ink`).click();
  await t.act("remove");
  check((await t.said("renewed")) && (await soon(() => t.page.locator("[data-students='1']").count())) && (await t.page.locator("[data-code]").getAttribute("data-code")) !== code, `${say} removing somebody renews the code`);
  // what changed meanwhile is said, not hidden
  await z.page.locator("[data-open-course]").click();
  await z.page.locator("[data-course] input").first().fill("C");
  await z.act("group");
  check(await z.said("e_denied"), `${say} who was removed is told so at the next step`);
  await a.page.evaluate(() => 0);
  sql(`update user_roles set role = 'student' where user_id = '${prof.id}'`);
  await t.act("rename");
  check(await t.said("e_denied"), `${say} a page left open does not outlive the role`);
  sql(`update user_roles set role = 'instructor' where user_id = '${prof.id}'`);
  await t.act("close");
  await t.page.locator("[data-form=delete]").waitFor();
  check(await t.page.locator("[data-do=delete]").isDisabled(), `${say} a finished course is deleted only when its title is typed`);
  await t.page.locator("[data-form=delete] input").fill("إلكترونيات 1");
  await t.act("delete");
  check(await soon(() => t.page.locator("[data-open-course]").count().then((n: number) => !n)), `${say} and is gone`);
  const real = [a, t, s, z].flatMap((x) => x.problems).filter((x) => !/Failed to load resource/.test(x));
  check(!real.length, `${say} no console errors besides the refused requests`, real.slice(0, 4));
  for (const x of [a, t, s, z]) await x.ctx.close();
}

/** every page of the account on one screen: contrast, sizes, names, languages, both appearances */
async function look(kind: string, lang: string) {
  const p = await person("Admin Person", "admin");
  const c = uuid();
  await p.rpc("create_course", { p_id: c, p_title: "Electronics I", p_term: "2026" });
  const code = sql(`select code from course_codes where course_id = '${c}'`);
  const m = await person("Student Person");
  await m.rpc("join_course", { p_code: code, p_grp: "A1" });
  const d = await device(kind, lang);
  await d.page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}" });
  const bad: unknown[] = [];
  let n = 0;
  const at = async (name: string) => {
    for (const theme of ["light", "dark"]) {
      await d.page.evaluate((t: string) => ((document.documentElement.dataset.theme = t), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))), theme);
      const x = await d.page.evaluate(audit);
      n++;
      // what people typed: names, titles, addresses, codes
      const typed = `nobody example Electronics Student Admin Person ${p.email} ${m.email} ${code} ${code.slice(0, 4)}-${code.slice(4)}`;
      x.latin = x.latin?.filter((y: string) => !typed.includes(y) && !PRINTED.has(y));
      for (const k of ["contrast", "targets", "names", "cut", "tiny", "arabic", "latin", "attrs", "small"]) if (x[k]?.length) bad.push([name, theme, k, x[k].slice(0, 5)]);
      if (SHOTS) await d.page.screenshot({ path: `${SHOTS}/${kind}-${lang}-${name}-${theme}.png` });
    }
  };
  await d.open();
  await at("in");
  await d.act("door");
  await at("in-faults");
  await d.page.locator("[data-door=up]").click();
  await at("up");
  await d.page.locator("[data-door=in]").click();
  await d.page.locator("[data-door=forgot]").click();
  await d.page.fill("input[name=email]", "nobody@example.test");
  await d.act("door");
  await d.page.locator("[data-form=reset]").waitFor();
  await at("reset");
  await d.page.locator("[data-door=in]").click();
  await d.signIn(p.email);
  await d.who("in");
  await d.page.evaluate(() => (window as any).__lab.bench.getState().addWire("tr:ps.p5", "tr:vr1.a"));
  await d.page.evaluate(() => (window as any).__lab.bench.getState().saveExperiment("X"));
  await d.page.locator("[data-do^=keep]").click();
  await d.page.locator("[data-cloud]").waitFor();
  await at("work");
  await d.tab("courses");
  await d.page.locator("[data-open-course]").first().waitFor();
  await at("courses");
  await d.page.locator("[data-open-course]").first().click();
  await d.page.locator(`[data-member="${m.id}"]`).waitFor();
  await at("course");
  await d.page.locator(`[data-member="${m.id}"] button`).first().click();
  await d.page.locator(`[data-member="${m.id}"]`).scrollIntoViewIfNeeded();
  await at("member");
  await d.tab("me");
  await at("me");
  await d.page.locator("button.text-bad-ink").click();
  await at("delete");
  await d.tab("roles");
  await d.page.locator("[data-log] li").first().waitFor({ timeout: 3000 }).catch(() => {});
  await d.page.locator("[data-form=find] input").fill(m.email);
  await d.act("find");
  await d.page.locator("[data-found]").waitFor();
  await at("roles");
  // what Help says about data that leaves the device
  await d.page.evaluate(() => (window as any).__lab.bench.getState().setPanel("help"));
  await d.page.waitForFunction((x: string) => document.body.innerText.includes(x), lang === "ar" ? "احفظ في حسابي" : "Keep in my account");
  await at("help");
  check(!bad.length, `${kind}/${lang} look: ${n} views, readable, large enough, named, in one language`, bad);
  await d.ctx.close();
}

/** the route that keeps the sign-in: who may ask it, and what a stolen cookie is worth */
async function route() {
  const say = "session route:";
  const p = await person("Route");
  const at = (method: string, h: Record<string, string>, body?: unknown) =>
    fetch(`${HOME}api/session`, { method, headers: { "Content-Type": "application/json", ...h }, body: body ? JSON.stringify(body) : undefined });
  const own = { Origin: HOME.slice(0, -1) };
  const login = async () => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: p.email, password: PASSWORD }) })).json()).refresh_token as string;
  const jar = (r: Response) => r.headers.getSetCookie().find((c) => /^(__Host-)?elab=/.test(c)) ?? "";
  const first = await login();
  const took = await at("POST", own, { refresh: first, stay: true });
  const cookie = jar(took);
  const body = await took.json();
  check(took.status === 200 && body.id === p.id && !("refresh_token" in body) && !JSON.stringify(body).includes(decodeURIComponent(cookie.split(";")[0]).split(".")[1]), `${say} the page gets an hour's token and never the long-lived one`);
  check(!cookie.includes(first) && /HttpOnly/i.test(cookie) && /SameSite=strict/i.test(cookie) && took.headers.get("cache-control") === "no-store", `${say} what the page handed over is exchanged at once`, cookie.replace(/=.*?;/, "=…;"));
  const c = cookie.split(";")[0];
  const foreign = await Promise.all([at("PUT", { Cookie: c }), at("PUT", { Cookie: c, Origin: "https://evil.example" }), at("DELETE", { Cookie: c, Origin: "null" }), at("POST", { Origin: "http://localhost:9" }, { refresh: "x" })]);
  check(foreign.every((r) => r.status === 403 && !jar(r)), `${say} other sites and programs without an origin are refused`, foreign.map((r) => r.status));
  const https = await at("POST", { ...own, "x-forwarded-proto": "https" }, { refresh: await login() });
  check(/^__Host-elab=/.test(jar(https)) && /Secure/i.test(jar(https)) && !/Max-Age/i.test(jar(https)), `${say} over https the cookie is bound to this host and to https; without "stay" it has no date`);
  const renewed = await at("PUT", { ...own, Cookie: c });
  const c2 = jar(renewed).split(";")[0];
  check(renewed.status === 200 && c2 !== c, `${say} each renewal replaces the token`);
  await at("DELETE", { ...own, Cookie: c2 });
  const copy = await at("PUT", { ...own, Cookie: c2 });
  check((await copy.json()) === null, `${say} after signing out a copy of the cookie is worth nothing`);
  const junk = await Promise.all(["x", "s.", "s.nonsense", `s.${"a".repeat(3000)}`].map((v) => at("PUT", { ...own, Cookie: `elab=${v}` }).then((r) => r.json())));
  const bad = await Promise.all([at("POST", own, { refresh: 5 }), at("POST", own)]);
  check(junk.every((x) => x === null) && bad.every((r) => r.status === 400), `${say} nonsense signs nobody in`);
}

async function main() {
  try {
    await ready();
    browser = await chromium.launch();
    const only = process.env.ONLY;
    if (!only || only === "use") await Promise.all([route(), student("phone", "ar"), student("desktop", "en"), course()]);
    if (!only || only === "look") await Promise.all([look("phone", "ar"), look("phone", "en"), look("desktop", "ar"), look("desktop", "en")]);
  } catch (e) {
    failed++;
    console.log("FAIL the suite stopped:", e);
  } finally {
    await browser?.close();
    process.kill(-server.pid!);
  }
  console.log(failed ? `\n${failed} FAILURE(S)` : "\nALL PASS");
  process.exit(failed ? 1 : 0);
}
void main();
