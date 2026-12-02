/* =========================================================
   NEON CORE SURVIVOR v7.25 - Service Worker (sw.js)
   네트워크 우선(HTTP 캐시 우회 재검증) + 오프라인 캐시 폴백
   ========================================================= */
const CACHE_NAME = 'neon-survivor-v7.25';
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css?v=7.25',
  './data.js?v=7.25',
  './evolutions.js?v=7.25',
  './audio.js?v=7.25',
  './net.js?v=7.25',
  './combat.js?v=7.25',
  './reactions.js?v=7.25',
  './weapons.js?v=7.25',
  './entities.js?v=7.25',
  './enemies.js?v=7.25',
  './engine.js?v=7.25',
  './spawner.js?v=7.25',
  './renderer.js?v=7.25',
  './ui_hud.js?v=7.25',
  './ui_levelup.js?v=7.25',
  './coop_ui.js?v=7.25',
  './manifest.json',
  './assets/icons/favicon-32.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-512-maskable.png',
  './assets/skins/musashi.png?v=7.25',
  './assets/skins/nabi.png?v=7.25',
  './assets/skins/jin.png?v=7.25',
  './assets/skins/tourguide.png?v=7.25',
  './assets/skins/jiyun.png?v=7.25',
  './assets/skins/eunha.png?v=7.25',
  './assets/skins/harin.png?v=7.25',
  './assets/skins/harang.png?v=7.25',
  './assets/skins/poebe.png?v=7.25',
  './assets/skins/lea.png?v=7.25',
  './assets/skins/hinari.png?v=7.25'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(
        CORE_ASSETS.map((asset) => {
          const isImmutable = asset.includes('/assets/');
          const req = isImmutable ? asset : new Request(asset, { cache: 'no-cache' });
          return cache.add(req);
        })
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // 아이콘/스킨 이미지(/assets/)는 Cache-First로 고속 로드 (HTML·CSS·JS는 아래 Network-First로 항상 최신 동기화)
  const isImmutableAsset = url.pathname.includes('/assets/');
  if (isImmutableAsset) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)));
          }
          return response;
        }).catch(() => new Response('', { status: 504, statusText: 'Offline' }));
      })
    );
    return;
  }

  // HTML / JS / CSS / manifest 등은 HTTP 캐시를 우회(no-cache)해 서버와 재검증 + 오프라인 폴백
  const fetchReq = event.request.mode === 'navigate'
    ? new Request(event.request.url, { cache: 'no-cache' })
    : new Request(event.request, { cache: 'no-cache' });

  event.respondWith(
    fetch(fetchReq)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => {
        if (cached) return cached;
        if (event.request.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 504, statusText: 'Offline' });
      }))
  );
});