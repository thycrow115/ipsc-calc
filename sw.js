/* Alvarez IPSC — service worker do shell único (Calc + Regras).
   Escopo: /ipsc-calc/ no GitHub Pages. As páginas dos livros vivem no
   site vizinho /ipsc-regras/assets/ e entram em cache sob demanda. */
'use strict';

var VERSION = 'v1';
var CORE_CACHE = 'alvarez-ipsc-core-' + VERSION;
var BOOK_CACHE = 'alvarez-ipsc-books-' + VERSION;
var BOOK_LIMIT = 80;

var CORE_ASSETS = [
  './',
  'index.html',
  'calc.html',
  'regras.html',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
  'logo.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CORE_CACHE)
      .then(function (cache) { return cache.addAll(CORE_ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) {
          var ours = key.indexOf('alvarez-ipsc-') === 0;
          var current = key === CORE_CACHE || key === BOOK_CACHE;
          return ours && !current ? caches.delete(key) : Promise.resolve(false);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

function isBookPage(url) {
  return url.origin === self.location.origin &&
    /\/ipsc-regras\/assets\/book(?:-[a-z]+)?\/p\d+\.(?:png|webp)$/i.test(url.pathname);
}

function pruneBookCache(cache) {
  return cache.keys().then(function (keys) {
    var excess = keys.length - BOOK_LIMIT;
    if (excess <= 0) return Promise.resolve();
    return Promise.all(keys.slice(0, excess).map(function (request) {
      return cache.delete(request);
    }));
  });
}

function bookPageResponse(request) {
  return caches.open(BOOK_CACHE).then(function (cache) {
    return cache.match(request).then(function (cached) {
      if (cached) {
        /* Renova a posição na fila (LRU simples) sem bloquear a resposta. */
        var refresh = cached.clone();
        cache.delete(request)
          .then(function () { return cache.put(request, refresh); })
          .catch(function () {});
        return cached;
      }
      return fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          cache.put(request, copy)
            .then(function () { return pruneBookCache(cache); })
            .catch(function () {});
        }
        return response;
      });
    });
  });
}

function navigationResponse(request) {
  return fetch(request)
    .then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CORE_CACHE)
          .then(function (cache) { return cache.put(request, copy); })
          .catch(function () {});
      }
      return response;
    })
    .catch(function () {
      return caches.match(request, { ignoreSearch: true }).then(function (cached) {
        if (cached) return cached;
        var path = new URL(request.url).pathname;
        var fallback = 'index.html';
        if (/\/calc\.html$/.test(path)) fallback = 'calc.html';
        else if (/\/regras\.html$/.test(path)) fallback = 'regras.html';
        return caches.match(fallback);
      });
    });
}

function staticResponse(request) {
  return caches.match(request).then(function (cached) {
    var network = fetch(request).then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CORE_CACHE)
          .then(function (cache) { return cache.put(request, copy); })
          .catch(function () {});
      }
      return response;
    });
    return cached || network;
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; /* externos: rede normal */

  if (isBookPage(url)) {
    event.respondWith(bookPageResponse(request));
    return;
  }

  var scopePath = new URL(self.registration.scope).pathname;
  var inScope = url.pathname.indexOf(scopePath) === 0;
  var regrasAsset = /\/ipsc-regras\/assets\/(?:logo-alvarez|favicon)\.png$/i.test(url.pathname);
  if (!inScope && !regrasAsset) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigationResponse(request));
    return;
  }

  event.respondWith(staticResponse(request));
});
