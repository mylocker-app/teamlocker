// 매치라커 서비스워커: 홈 화면 설치 + 휴대폰 알림. 화면 파일만 저장하고, 데이터는 항상 서버에서 받음
const C = 'matchlocker-v3';
const FILES = ['/', '/index.html', '/app.js', '/config.js', '/logo.svg', '/icon-192.png', '/manifest.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/index.html'))));
});

// 휴대폰 알림 받기
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  const url = typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/';
  e.waitUntil(self.registration.showNotification(d.title || '매치라커', {
    body: d.body || '새 소식이 있어요', icon: '/icon-192.png', badge: '/icon-192.png',
    tag: d.tag || undefined, renotify: !!d.tag, data: { url }, vibrate: [120, 60, 120]
  }));
});
// 알림을 누르면 앱 열기 (이미 열려 있으면 그 화면으로)
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if (new URL(c.url).origin === location.origin) { c.postMessage({ type: 'open', url }); return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
