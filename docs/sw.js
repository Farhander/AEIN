// Service worker: menyimpan file aplikasi supaya cepat dibuka & bisa jalan offline.
// Data (Firestore) disinkronkan oleh SDK Firebase sendiri, bukan lewat file ini.
const VERSION = 'aein-202612170640';
const SHELL = ['./', 'index.html', 'styles.css?v=202612170640', 'app.js?v=202612170640', 'config.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Network-first untuk halaman & config (agar update cepat terasa), cache-first untuk sisanya.
  const networkFirst = e.request.mode === 'navigate' || url.pathname.endsWith('config.js');
  if (networkFirst) {
    e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, cp)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
  } else {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => {
      if (res.ok) { const cp = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, cp)); }
      return res;
    })));
  }
});
