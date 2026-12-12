// Expenzaar service worker: makes the app installable and lets the app shell open offline.
//
// It never stores anything from /api, so money data and login cookies are never kept by it.
// If you change this file, change VERSION too so phones pick up the new one.
const VERSION = "expenzaar-v1";
const SHELL = "shell-" + VERSION; // the page itself
const ASSETS = "assets-" + VERSION; // the built scripts, styles, fonts and icons

self.addEventListener("install", (event) => {
  // Keep a copy of the page, so the app can open with no connection.
  event.waitUntil(caches.open(SHELL).then((cache) => cache.add("/")).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== SHELL && n !== ASSETS).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Only handle plain page and file requests from this site. Everything else goes straight to
  // the network, in particular every call to /api.
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;

  // Opening a page: try the network first so updates arrive at once; fall back to the saved page.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && url.pathname === "/") {
            const copy = response.clone();
            caches.open(SHELL).then((cache) => cache.put("/", copy));
          }
          return response;
        })
        .catch(() => caches.match("/").then((saved) => saved || Response.error()))
    );
    return;
  }

  // Built files have a new name whenever they change, so a saved copy is always right.
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/") || url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      caches.match(request).then(
        (saved) =>
          saved ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(ASSETS).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
  }
});