'use strict';

const CACHE_NAME = 'readflow-v1.1.1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/zip.js',
  './js/epub.js',
  './js/storage.js',
  './js/app.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('readflow-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Book binary files and cover thumbnails: cache-first for offline reading
  if (/^\/api\/books\/[^/]+\/(file|cover)$/.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) {
          // Refresh cover/file metadata silently if needed? Keep instant offline-first
          return cached;
        }
        const net = await fetch(req);
        if (net && net.status === 200) {
          cache.put(req, net.clone());
        }
        return net;
      })
    );
    return;
  }

  // Library catalog & synced reading state: network-first with offline cache fallback
  if (url.pathname === '/api/books' || url.pathname === '/api/state' || url.pathname === '/api/health') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const net = await fetch(req);
          if (net && net.status === 200) {
            cache.put(req, net.clone());
          }
          return net;
        } catch (err) {
          const cached = await cache.match(req);
          if (cached) return cached;
          throw err;
        }
      })
    );
    return;
  }

  // App shell & static assets: stale-while-revalidate / cache fallback
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req);
      const fetchPromise = fetch(req)
        .then((net) => {
          if (net && net.status === 200) {
            cache.put(req, net.clone());
          }
          return net;
        })
        .catch(() => null);
      return cached || (await fetchPromise) || caches.match('./index.html');
    })
  );
});
