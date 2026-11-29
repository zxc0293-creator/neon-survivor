/* =========================================================
   NEON CORE SURVIVOR v6.992 - Service Worker (sw.js)
   네트워크 우선(최신 업데이트 즉시 반영) + 오프라인 캐시 폴백
   ========================================================= */
const CACHE_NAME = 'neon-survivor-v6.992';
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css?v=6.992',
  './data.js?v=6.992',
  './audio.js?v=6.992',
  './net.js?v=6.992',
  './combat.js?v=6.992',
  './engine.js?v=6.992',
  './manifest.json',
  './assets/icons/favicon-32.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-512-maskable.png',
  './assets/skins/musashi.png',
  './assets/skins/nabi.png',
  './assets/skins/jin.png',
  './assets/skins/tourguide.png',
  './assets/skins/jiyun.png',
  './assets/skins/eunha.png',
  './assets/skins/harin.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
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