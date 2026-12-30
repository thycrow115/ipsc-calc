const CACHE_VERSION = 'ipsc-calc-pwa-v1';
const STATIC_CACHE = CACHE_VERSION + '-static';
const RUNTIME_CACHE = CACHE_VERSION + '-runtime';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './logo.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll(
        PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' }))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((cacheName) => (
            cacheName.startsWith('ipsc-calc-') &&
            cacheName !== STATIC_CACHE &&
            cacheName !== RUNTIME_CACHE
          ))
          .map((cacheName) => caches.delete(cacheName))
      ))
      .then(() => self.clients.claim())
  );
});

function isCacheable(response) {
  return response && response.ok && response.type !== 'opaque';
}

async function navigationNetworkFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) {
      await cache.put('./index.html', response.clone());
    }
    return response;
  } catch (error) {
    const cachedIndex = await cache.match('./index.html', { ignoreSearch: true });
    if (cachedIndex) return cachedIndex;
    const cachedRoot = await cache.match('./', { ignoreSearch: true });
    if (cachedRoot) return cachedRoot;
    throw error;
  }
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cachedResponse = await cache.match(request, { ignoreSearch: true }) ||
    await caches.match(request, { ignoreSearch: true });

  const networkPromise = fetch(request)
    .then(async (response) => {
      if (isCacheable(response)) {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch((error) => {
      if (cachedResponse) return cachedResponse;
      throw error;
    });

  if (cachedResponse) {
    event.waitUntil(networkPromise.catch(() => undefined));
    return cachedResponse;
  }
  return networkPromise;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigationNetworkFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request, event));
});
