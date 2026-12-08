// BoekenPlank service worker
// Nodig om notificaties te tonen op Android/iOS (new Notification() werkt daar niet)
// en om de app te kunnen installeren op het beginscherm.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Klik op een notificatie: open (of focus) de app
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
            for (const client of clients) {
                if ('focus' in client) return client.focus();
            }
            return self.clients.openWindow('./');
        })
    );
});
