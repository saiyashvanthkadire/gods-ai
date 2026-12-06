/* Background web push fallback. FCM reminder payloads contain no location history. */
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const notification = payload.notification || payload.data || {};
  const data = payload.data || {};
  event.waitUntil(self.registration.showNotification(notification.title || 'GodsI AI', {
    body: notification.body || 'Amma has a reminder for you. Open Amma to see it.',
    icon: notification.icon || '/icon.svg', badge: notification.badge || '/icon.svg',
    tag: data.reminderId || 'amma-reminder', renotify: false, requireInteraction: true,
    vibrate: [180, 100, 180], data: { route: data.route || '/alarm', reminderId: data.reminderId || '' },
    actions: [{ action: 'acknowledge', title: 'I am up' }, { action: 'snooze', title: 'Snooze' }]
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const action = event.action || 'open';
  const data = event.notification.data || {};
  const route = action === 'open' ? `${data.route || '/alarm'}?reminder=${encodeURIComponent(data.reminderId || '')}` : `/?reminder=${encodeURIComponent(data.reminderId || '')}&action=${encodeURIComponent(action)}`;
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) {
      if ('focus' in client) {
        await client.focus();
        if (client.postMessage) client.postMessage({ type: 'AMMA_REMINDER_ACTION', action, reminderId: data.reminderId || '' });
        if (action === 'open' && 'navigate' in client) await client.navigate(route);
        return;
      }
    }
    await self.clients.openWindow(route);
  })());
});
