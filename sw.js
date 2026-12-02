/* =========================================================
   NEON CORE SURVIVOR v7.2 - Service Worker (sw.js)
   네트워크 우선(최신 업데이트 즉시 반영) + 오프라인 캐시 폴백
   ========================================================= */
const CACHE_NAME = 'neon-survivor-v7.18';
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css?v=7.18',
  './data.js?v=7.18',
  './evolutions.js?v=7.18',
  './audio.js?v=7.18',
  './net.js?v=7.18',
  './combat.js?v=7.18',
  './reactions.js?v=7.18',
  './weapons.js?v=7.18',
  './entities.js?v=7.18',
  './enemies.js?v=7.18',
  './engine.js?v=7.18',
  './spawner.js?v=7.18',
  './renderer.js?v=7.18',
  './ui_hud.js?v=7.18',
  './ui_levelup.js?v=7.18',
  './coop_ui.js?v=7.18',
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
  './assets/skins/harin.png',
  './assets/skins/harang.png',
  './assets/skins/poebe.png',
  './assets/skins/lea.png',
  './assets/skins/hinari.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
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

  // 버전 쿼리(?v=)가 포함된 정적 스크립트·CSS 및 아이콘/스킨 이미지는 Cache-First로 고속 로드
  const isImmutableAsset = url.searchParams.has('v') || url.pathname.includes('/assets/');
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

  // HTML / manifest 등은 Network-First로 최신 업데이트 즉시 반영 + 오프라인 폴백
  event.respondWith(
    fetch(event.request)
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