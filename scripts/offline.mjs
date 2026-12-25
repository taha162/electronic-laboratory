/**
 * After `next build`: writes public/sw.js with the list of every file the lab needs, so that a phone
 * that has opened it once can start it again without a connection.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const at = path.join(root, ".next/static");
const walk = (d) => readdirSync(d).flatMap((n) => ((f) => (statSync(f).isDirectory() ? walk(f) : [f]))(path.join(d, n)));
// polyfills for old browsers and the files of Next's other router are never asked for
const unused = /polyfills-|chunks\/pages\/|chunks\/main-[0-9a-f]+\.js|chunks\/framework-|_(build|ssg)Manifest\.js|\.map$/;
const built = walk(at).filter((f) => !unused.test(f));
const icons = readdirSync(path.join(root, "public")).filter((n) => /\.(png|svg)$/.test(n)).map((n) => `/${n}`);
const art = readdirSync(path.join(root, "public/art")).map((n) => `/art/${n}`);
const files = [...built.map((f) => `/_next/static/${path.relative(at, f).split(path.sep).join("/")}`), ...icons, ...art, "/manifest.webmanifest"].sort();

const html = readFileSync(path.join(root, ".next/server/app/index.html"), "utf8");
const missing = [...html.matchAll(/\/_next\/static\/[^"'\\ )]+/g)].map((m) => m[0]).filter((f) => !files.includes(f) && !/polyfills/.test(f));
if (missing.length) throw new Error(`the page asks for files that would be missing offline: ${missing.join(", ")}`);

const template = readFileSync(path.join(root, "scripts/sw.template.js"), "utf8");
// pictures keep their name when they are drawn anew, so what is in them counts too
const named = createHash("sha256").update(template).update(html).update(files.join());
for (const f of [...icons, ...art]) named.update(readFileSync(path.join(root, "public", f)));
const version = named.digest("hex").slice(0, 12);
writeFileSync(path.join(root, "public/sw.js"), template.replace("__VERSION__", version).replace("__FILES__", JSON.stringify(files)));
const size = built.reduce((n, f) => n + (f.endsWith(".woff2") ? statSync(f).size : gzipSync(readFileSync(f)).length), 0) + art.reduce((n, f) => n + statSync(path.join(root, "public", f)).size, 0);
console.log(`offline: ${files.length} files, ${Math.round(size / 1024)} kB to download, version ${version}`);
