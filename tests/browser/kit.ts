/** A real browser on the lab built for a real local backend: devices, sign-in, checks. Used by cloud.ts and assign.ts. */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { API, graderKey, KEY, PASSWORD } from "../cloud/lib";

const { chromium, devices } = require(`${execSync("npm root -g").toString().trim()}/playwright`);
// each file has a port of its own, so that they can run side by side
const PORT = /assign/.test(process.argv[1]) ? 3125 : /share/.test(process.argv[1]) ? 3126 : /whole/.test(process.argv[1]) ? 3127 : 3124;
export const HOME = `http://localhost:${PORT}/`;
const env = { ...process.env, LAB_DIST: ".next-cloud", NEXT_PUBLIC_SUPABASE_URL: API, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY, LAB_GRADER_KEY: graderKey() };
if (!process.env.KEEP_BUILD) execSync("npx next build", { env, stdio: ["ignore", "ignore", "inherit"] });
const server: ChildProcess = spawn("npx", ["next", "start", "-p", String(PORT)], { env, stdio: "ignore", detached: true });
async function ready() {
  for (let k = 0; !(await fetch(HOME).then((r) => r.ok, () => false)); k++) {
    if (k > 100) throw new Error("the server did not start");
    await new Promise((r) => setTimeout(r, 200));
  }
}
export const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let failed = 0;
export const check = (ok: unknown, what: string, info?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${info !== undefined && !ok ? " " + JSON.stringify(info) : ""}`);
};
export const soon = async (f: () => Promise<unknown>, tries = 100) => {
  for (let k = 0; k < tries; k++) {
    if (await f()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};
let browser: any;
const SCREEN: Record<string, object> = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { ...devices["iPhone 13"] } };

export async function device(kind: string, lang: string, ctx?: any) {
  ctx ??= await browser.newContext({ ...SCREEN[kind] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  const problems: string[] = [];
  page.on("pageerror", (e: Error) => problems.push(`exception: ${e.message}`));
  // a browser without a graphics card remarks on its own speed when it draws the parts: that is not the page's fault
  page.on("console", (m: any) => ["error", "warning"].includes(m.type()) && !/GL Driver Message .*GPU stall due to ReadPixels/.test(m.text()) && problems.push(m.text()));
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

/** groups one after the other, the parts of a group side by side; ONLY=name runs one group or one part */
export async function main(groups: Record<string, Record<string, () => Promise<unknown>>>) {
  const only = process.env.ONLY;
  try {
    await ready();
    browser = await chromium.launch();
    for (const [name, parts] of Object.entries(groups)) await Promise.all(Object.entries(parts).flatMap(([part, f]) => (!only || only === name || only === part ? [f()] : [])));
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
