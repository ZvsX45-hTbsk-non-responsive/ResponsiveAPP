/* QI pregledi – service worker: celotna aplikacija deluje brez interneta */
const CACHE = 'qi-pregledi-v6.15.1';
const FILES = [
  './', './index.html', './app.css', './defaults.js', './manifest.webmanifest',
  './js/core.js', './js/proj.js', './js/zones.js', './js/tpl.js', './js/povezava.js', './js/komentarji.js', './js/preg.js', './js/pdfpisava.js', './js/pdf.js', './js/docx.js', './js/backup.js', './js/folder.js', './js/merge.js', './js/zipstream.js', './js/zipio.js', './js/opravila.js', './js/stanje.js', './js/zaklep.js', './js/vodic.js', './js/stisk.js', './js/okolje.js', './js/steklo.js', './js/stisk-delavec.js', './lib/mozjpeg_enc.js', './lib/mozjpeg_enc.wasm',
  './lib/jszip.min.js', './lib/pdf.min.mjs', './lib/pdf.worker.min.mjs',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith(new URL('./oppn/', self.registration.scope).pathname)) return; /* iskalnik parcel mora vedno pokazati sveže zahteve */
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => {
      const net = fetch(e.request).then(res => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
