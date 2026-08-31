// Service Worker for PWA support
//
// 注意: このワーカーはまだアプリから登録されていない（オフライン対応を有効にする場合は
// navigator.serviceWorker.register('/service-worker.js') を呼ぶこと）。
const CACHE_NAME = 'midi-player-v0.1.0'
const urlsToCache = [
  '/',
  '/manifest.json',
]

// Install event - cache resources
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(urlsToCache))
      .then(() => self.skipWaiting())
  )
})

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        )
      })
      .then(() => self.clients.claim())
  )
})

// ネットワーク優先・失敗時にキャッシュへフォールバック
// （キャッシュ優先だとデプロイ後も古いページを返し続けてしまう）
async function networkFirst(request) {
  try {
    const response = await fetch(request)
    if (response && response.status === 200 && response.type === 'basic') {
      const cache = await caches.open(CACHE_NAME)
      cache.put(request, response.clone())
    }
    return response
  } catch (error) {
    const cached = await caches.match(request)
    if (cached) {
      return cached
    }
    if (request.mode === 'navigate') {
      const fallback = await caches.match('/')
      if (fallback) {
        return fallback
      }
    }
    throw error
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return
  }

  // 別オリジン（API サーバなど）はキャッシュせずそのままネットワークへ。
  // ホスト名やポートを決め打ちしないので API の配置が変わっても壊れない。
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) {
    return
  }

  event.respondWith(networkFirst(event.request))
})
