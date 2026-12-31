// 휴대폰 알림을 받아 보여주는 부분
const TEXT = {
  ko: { title: 'EMBRACE DAILY BIBLE', body: '오늘 하루, 매일성경으로 시작하세요.' },
  en: { title: 'EMBRACE DAILY BIBLE', body: 'Start your day with today’s Bible reading.' },
};
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function show() {
  const saved = await caches.match(new URL('lang', self.registration.scope).href);
  const { title, body } = TEXT[saved ? await saved.text() : 'ko'] ?? TEXT.ko;
  return self.registration.showNotification(title, { body, icon: 'img/icon-180.png', badge: 'img/icon-180.png', tag: 'daily-reminder' });
}
self.addEventListener('push', (e) => e.waitUntil(show()));
self.addEventListener('message', (e) => { if (e.data === 'preview') e.waitUntil(show()); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const url = new URL('#/today', self.registration.scope).href;
    const open = (await self.clients.matchAll({ type: 'window' })).find((c) => c.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow(url);
  })());
});
