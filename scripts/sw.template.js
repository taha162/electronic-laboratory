/*
 * The lab without a connection. Written into public/sw.js by scripts/offline.mjs after every build.
 * One cache holds one complete build: its page and every file that page can ask for. Pages and files of
 * two builds are never mixed. Nothing is sent anywhere, and no saved work passes through here.
 */
const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = `elab-${VERSION}`;

self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const page = await fetch("/", { cache: "reload" });
      const html = await page.clone().text();
      // a deployment may be changing right now: keep only a page that belongs to these files
      const asked = [...html.matchAll(/\/_next\/static\/[^"'\\ )]+/g)].map((m) => m[0]);
      if (!page.ok || page.redirected || asked.some((f) => !FILES.includes(f) && !/polyfills/.test(f))) throw new Error("the page does not belong to this build");
      // files are named after their content: what an earlier build has stored needs no download;
      // pictures are not, so the server is asked whether they are still the same
      await Promise.all(
        FILES.map(async (f) => {
          const old = f.startsWith("/_next/") && (await caches.match(f));
          const r = old || (await fetch(f, { cache: f.startsWith("/_next/") ? "default" : "no-cache" }));
          if (!r.ok) throw new Error(`${f}: ${r.status}`);
          await cache.put(f, r);
        }),
      );
      await cache.put("/", page);
    })().catch(async (err) => {
      await caches.delete(CACHE);
      throw err;
    }),
  ),
);

// a new version takes over when no tab uses the old one any more, so an open bench never loses its files
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith("elab-") && k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (e.request.mode === "navigate") {
    if (u.pathname === "/") e.respondWith(page(e.request));
  } else if (FILES.includes(u.pathname)) e.respondWith(caches.match(u.pathname).then((r) => r || fetch(e.request)));
});

/** the newest page if the network gives one within four seconds, else the stored one */
async function page(request) {
  const stored = await caches.match("/", { cacheName: CACHE });
  const net = fetch(request);
  if (!stored) return net;
  const late = new Promise((r) => setTimeout(r, 4000));
  const r = await Promise.race([net.catch(() => null), late]);
  net.catch(() => {});
  return r && r.ok ? r : stored;
}
