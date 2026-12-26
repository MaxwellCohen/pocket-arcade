// Offline support. The build puts `self.BUILD = { id, files }` above this line:
// its own id and the path of every file the site needs.
//
// Installing keeps the whole build, so even the page that brought the worker,
// which loaded before it, opens offline together with its scripts. Pages come
// from the network while there is one. Hosted pictures are kept as they load;
// their addresses never change, so they outlive a build.
const { id, files } = self.BUILD;
const SITE = "arcade-" + id;
const PICTURES = "arcade-pictures";
const PICTURE_ORIGIN = "https://uezcely97u.ufs.sh";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SITE).then((site) => site.addAll(files)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  const old = (name) => name.startsWith("arcade-") && name !== SITE && name !== PICTURES;
  e.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter(old).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const { origin, pathname } = new URL(e.request.url);
  // The path alone: `?daily=1` is the same file.
  const kept = () => caches.match(pathname);
  e.respondWith(
    origin === PICTURE_ORIGIN ? picture(e)
    // A page left open during an update still needs its own build's scripts,
    // which the host has dropped.
    : pathname.startsWith("/assets/") ? kept().then((hit) => hit ?? fetch(e.request))
    : fetch(e.request).catch(kept),
  );
});

async function picture(e) {
  const pictures = await caches.open(PICTURES);
  const hit = await pictures.match(e.request.url);
  if (hit) return hit;
  // By address, not by request: an <img> request gets an opaque answer, which
  // would hide a failure and keep it.
  const response = await fetch(e.request.url);
  if (response.ok) e.waitUntil(pictures.put(e.request.url, response.clone()));
  return response;
}
