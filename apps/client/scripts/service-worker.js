/**
 * The installed web app's only offline behaviour: a screen that says so, in
 * place of the browser's error page. Nothing of the app, the library or any
 * video is cached, so there is nothing private to leave behind.
 */
const cache = "offline-__BUILD__";
const page = "/offline";
const kept = [page, "/offline.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cache)
      .then((store) => store.addAll(kept))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        // Only this worker's own: the app keeps its sprites in another.
        Promise.all(
          names
            .filter((name) => name.startsWith("offline-") && name !== cache)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // The API, sign-in and media go straight to the network, untouched.
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(page)));
  } else if (kept.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match(url.pathname)));
  }
});
