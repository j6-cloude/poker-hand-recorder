'use strict';

const CACHE_PREFIX = `poker-hand-recorder:${self.registration.scope}:`;
const CACHE_NAME = `${CACHE_PREFIX}v1`;
const APP_FILES = [
  'index.html',
  'styles.css',
  'archive.css',
  'rules.js',
  'archive.js',
  'app.js',
  'i18n.js',
  'pwa.js',
  'manifest.webmanifest',
  'icons/favicon.png',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
];
const scope = new URL(self.registration.scope);
const appUrls = new Set(APP_FILES.map((file) => new URL(file, scope).href));
const appPage = new URL('index.html', scope).href;

self.addEventListener('install', (event) => {
  const requests = Array.from(appUrls, (url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key !== CACHE_NAME && key.startsWith(CACHE_PREFIX))
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  url.search = '';
  const key = url.href === scope.href ? appPage : url.href;
  if (!appUrls.has(key)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    let response;
    try {
      response = await fetch(event.request);
    } catch {
      return (await cache.match(key)) || Response.error();
    }

    if (response.ok) {
      await cache.put(key, response.clone()).catch(() => {});
      return response;
    }
    return (await cache.match(key)) || response;
  })());
});
