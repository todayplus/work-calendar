// 오프라인 캐시 — 앱 화면 파일만 저장한다(구글 로그인·캘린더 요청은 건드리지 않음).
const VERSION = '1.1.2';
const CACHE = `work-calendar-${VERSION}`;
const ASSETS = ['./', './index.html', './app.webmanifest', './css/style.css', ...['app', 'auth', 'calendar', 'config', 'dashboard', 'dates', 'demo', 'docs', 'editor', 'oa', 'rules', 'store', 'sync', 'ui', 'weekly'].map((n) => `./js/${n}.js`), './icons/icon-32.png', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('work-calendar-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location).pathname)) return;
  // 저장본을 바로 보여 준다. 새 버전은 sw.js의 VERSION이 바뀔 때 통째로 받아, 새 파일과 옛 파일이 섞이지 않는다.
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request.mode === 'navigate' ? './index.html' : e.request, { ignoreSearch: true })) || fetch(e.request).then((r) => {
    if (r.ok && u.pathname.includes('/vendor/')) c.put(e.request, r.clone()); // PDF 읽기 도구는 처음 쓸 때 받아 둔다
    return r;
  })));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((l) => { const w = l.find((c) => c.url.startsWith(new URL('./', location).href)); return w ? w.focus() : self.clients.openWindow('./'); }));
});
