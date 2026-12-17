/* Offline support. The network is tried first, so a pushed change shows up the next time the app is opened.
   With no connection, or one slower than WAIT, the cached copy is used. Battery data is not cached here. */
const CACHE = 'battery-tracker-v2', WAIT = 2500;
const FILES = ['./', 'store.js', 'manifest.webmanifest', 'fonts/nunito.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

/* Other sites on the same github.io address share this cache list, so only remove our own. */
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('battery-tracker-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? self.registration.scope : url.origin + url.pathname;
  const fresh = fetch(key, { cache: 'no-cache' }).then(async r => {
    if (r.ok) await (await caches.open(CACHE)).put(key, r.clone());
    return r;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith((async () => {
    const hit = await (await caches.open(CACHE)).match(key);
    if (!hit) return fresh;
    const late = new Promise(done => setTimeout(done, WAIT));
    const r = await Promise.race([fresh.catch(() => null), late]);
    return r?.ok ? r : hit;
  })());
});
