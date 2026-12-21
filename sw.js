const CACHE = "fieldnote-v21";
const ASSETS = [
  "./",
  "index.html",
  "browse.html",
  "market.html",
  "methods.html",
  "style.css?v=21",
  "common.js?v=21",
  "today.js?v=21",
  "browse.js?v=21",
  "market.js?v=21",
  "manifest.webmanifest",
  "fonts/fonts.css",
  "fonts/rP2Yp2ywxg089UriI5-g4vlH9VoD8Cmcqbu0-K4.woff2",
  "fonts/rP2Yp2ywxg089UriI5-g4vlH9VoD8Cmcqbu6-K6h9Q.woff2",
  "fonts/xn7gYHE41ni1AdIRggOxSuXd.woff2",
  "fonts/xn7gYHE41ni1AdIRggSxSuXd.woff2",
  "fonts/xn7gYHE41ni1AdIRggexSg.woff2",
  "fonts/xn7gYHE41ni1AdIRggixSuXd.woff2",
  "fonts/xn7gYHE41ni1AdIRggmxSuXd.woff2",
  "fonts/xn7gYHE41ni1AdIRggqxSuXd.woff2",

  "icon.svg",
  "hills.svg",
  "fonts/newsreader.woff2",
  "icon-192.png",
  "icon-512.png",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("fieldnote-v") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
// Only the install manifest belongs in this cache. Never store searches,
// shortlist parameters, or an unchecked data response as an application asset.
const files = new Set(
  ASSETS.map((path) => new URL(path, self.registration.scope).href),
);
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (event.request.mode === "navigate") url.search = "";
  if (!files.has(url.href)) return;
  event.respondWith(
    (async () => {
      let response;
      try {
        response = await fetch(event.request, {
          signal: self.AbortSignal?.timeout?.(12000),
        });
        if (response.ok) return response;
      } catch {
        // Offline and timed-out requests use the installed application too.
      }
      const cached = await caches.match(url.href, { cacheName: CACHE });
      return cached || response || Response.error();
    })(),
  );
});
