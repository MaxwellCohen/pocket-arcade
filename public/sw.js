// Offline support: pages are network-first (fresh when online), everything else cache-first.
const CACHE = "arcade-__BUILD_ID__";
const IMAGE_ORIGIN = "https://uezcely97u.ufs.sh";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/manifest.webmanifest", "https://uezcely97u.ufs.sh/f/9rsfJBHwbmaXvUV24EpcGL8STRuNij2gE4FkaOBCe0x9qDpd", /* home assets */])));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("arcade-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const origin = new URL(req.url).origin;
  if (req.method !== "GET" || (origin !== location.origin && origin !== IMAGE_ORIGIN)) return;
  const isPage = req.mode === "navigate" || req.url.includes("/_pracht/state/");
  if (isPage) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (!res.ok) return res;
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((r) => r ?? (req.mode === "navigate" ? caches.match("/") : Response.error()))),
    );
  } else {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(origin === IMAGE_ORIGIN ? new Request(req.url, { mode: "cors" }) : req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
