// Close Call offline shell. Bump VERSION when files change.
const VERSION = 'closecall-1.1.5';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'geo.js', 'store.js', 'config.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first, so a new version shows up right away; the cache is the offline fallback.
// Map tiles, search and report sending go straight to the network.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(quick(fetch(req), req, VERSION).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })
    .then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});

// Weak signal: if the network has not answered in 2.5 s, open the saved copy now
// and let the network finish in the background so the next launch has the update.
const QUICK_MS = 2500;
let slowAt = 0; // when the network last fell behind; files right after it come from the saved copy too
function quick(p, req, name) {
  if (new URL(req.url).origin !== self.location.origin) return p;
  const saved = () => caches.match(req, { ignoreSearch: true })
    .then(m => m || (req.mode === 'navigate' ? caches.match('index.html') : null));
  return new Promise((ok, no) => {
    let done = false;
    const use = m => { if (m && !done) { done = true; slowAt = Date.now(); ok(m); } };
    const t = setTimeout(() => saved().then(use), Date.now() - slowAt < 15000 ? 0 : QUICK_MS);
    p.then(r => { clearTimeout(t); if (!done) { done = true; ok(r); } else if (r && r.ok) caches.open(name).then(c => c.put(req, r)); },
      err => { clearTimeout(t); if (!done) { done = true; no(err); } });
  });
}
