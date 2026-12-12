// 오프라인 캐시. 파일을 바꾸면 VER를 올려야 새 버전이 받아진다.
const VER = 'md-v10';
const FILES = ['./', 'index.html', 'app.html', 'landing.css', 'landing.js', 'js/config.js', 'js/account.js', 'privacy.html', 'terms.html', 'styles.css', 'js/app.js', 'js/data.js', 'js/noise.js', 'manifest.webmanifest', 'icons/logo.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// 네트워크 먼저, 안 되면 캐시 (시험 도중 와이파이가 끊겨도 동작)
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const cp = r.clone(); caches.open(VER).then(c => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('app.html'))));
});
