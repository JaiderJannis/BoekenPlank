// BoekenPlank service worker
// - Offline: de app zelf (pagina, scripts, stijl, lettertype) wordt bewaard zodat hij ook zonder internet opent.
//   Je boeken zelf bewaart Firestore offline (zie app.js); die verzoeken laten we hier met rust.
// - Meldingen: tonen en openen van de app bij een klik.

const VERSION = 'v13.2.0';
const APP_CACHE = `boekenplank-app-${VERSION}`;
const CDN_CACHE = 'boekenplank-cdn';
const APP_SHELL = ['./', './index.html', './app.js', './style.css', './manifest.webmanifest', './apple-touch-icon.png', './favicon-32x32.png'];

// Externe bibliotheken (vaste versies) en lettertypes
const CDN_HOSTS = ['unpkg.com', 'esm.sh', 'cdn.tailwindcss.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'www.gstatic.com', 'cdnjs.cloudflare.com'];
// Nooit cachen: database, inloggen en boekgegevens (die moeten altijd vers zijn)
const NEVER = /firestore\.googleapis\.com|identitytoolkit|securetoken|googleapis\.com\/books|openlibrary\.org\/(api|search)|accounts\.google|apis\.google|firebaseinstallations|\/__\/auth\//;

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(APP_SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k.startsWith('boekenplank-app-') && k !== APP_CACHE).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

const putInCache = async (cacheName, request, response) => {
    try {
        if (response && (response.ok || response.type === 'opaque')) {
            const cache = await caches.open(cacheName);
            await cache.put(request, response.clone());
        }
    } catch (e) {}
    return response;
};

// App zelf: eerst netwerk (zodat updates meteen binnenkomen), anders de bewaarde versie
const networkFirst = async (request) => {
    try {
        const response = await fetch(request);
        return putInCache(APP_CACHE, request, response);
    } catch (e) {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        if (request.mode === 'navigate') {
            const shell = await caches.match('./index.html');
            if (shell) return shell;
        }
        throw e;
    }
};

// Bibliotheken: meteen uit de cache, op de achtergrond vernieuwen
const staleWhileRevalidate = async (request, cacheName) => {
    const cached = await caches.match(request);
    const network = fetch(request).then((r) => putInCache(cacheName, request, r)).catch(() => null);
    return cached || (await network) || Response.error();
};

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (!url.protocol.startsWith('http')) return;
    if (NEVER.test(url.href)) return;

    if (url.origin === self.location.origin) {
        event.respondWith(networkFirst(request));
        return;
    }
    if (CDN_HOSTS.includes(url.hostname)) {
        event.respondWith(staleWhileRevalidate(request, CDN_CACHE));
    }
    // Kaften van Google/Open Library cachen we bewust niet: de browser rekent die als 'opaque'
    // zwaar mee in de opslag, wat ten koste kan gaan van de offline boekgegevens.
});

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
