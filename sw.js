const CACHE_NAME = 'kama-cad-mobile-v3-0-0';

const CRITICAL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './catalog.js',
  './engine.js',
  './storage.js',
  './vendor-loader.js',
  './pdf-extractor.js',
  './ui-dialogs.js',
  './firebase-auth.js',
  './app.js'
];

const OPTIONAL_ASSETS = [
  './logo.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './xlsx.full.min.js',
  './pdf.min.js',
  './pdf.worker.min.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'
];

async function cacheUrl(cache, url) {
  const resp = await fetch(url, { cache: 'reload' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  await cache.put(url, resp);
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Critical app shell must install atomically; if any core file fails, abort install & retry later
    await Promise.all(CRITICAL_ASSETS.map(url => cacheUrl(cache, url)));
    // Vendor libs and icons are precached best-effort and also cached on first use
    const optResults = await Promise.allSettled(OPTIONAL_ASSETS.map(url => cacheUrl(cache, url)));
    const failed = optResults.filter(r => r.status === 'rejected').length;
    if (failed > 0) {
      console.warn(`[KAMA SW] ${failed} optional asset(s) failed to precache.`);
    }
  })());
  // Do NOT call skipWaiting() automatically; the UI prompts the user to update cleanly
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Always bypass SW cache for live GitHub Gist & GitHub API requests
  if (url.hostname === 'gist.githubusercontent.com' || url.hostname === 'api.github.com') {
    return;
  }
  // Cache Tesseract.js OCR engine & Firebase SDK modules for 100% offline reuse
  const isOcrAsset = url.hostname === 'cdn.jsdelivr.net' &&
    (url.pathname.includes('tesseract') || url.pathname.includes('tessdata'));
  const isFirebaseSdk = url.hostname === 'www.gstatic.com' &&
    url.pathname.startsWith('/firebasejs/');
  if (url.origin !== self.location.origin && !isOcrAsset && !isFirebaseSdk) return;

  // Atomic Cache-First scoped strictly to THIS version's CACHE_NAME (prevents HTML/JS version skew!)
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;

    if (req.mode === 'navigate') {
      const cachedIndex = await cache.match('./index.html');
      if (cachedIndex) return cachedIndex;
    }

    try {
      const netResp = await fetch(req);
      if (netResp && netResp.ok) {
        cache.put(req, netResp.clone()).catch(() => {});
      }
      return netResp;
    } catch {
      if (req.mode === 'navigate') {
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }
      return new Response('Offline — Asset unavailable', { status: 503, statusText: 'Offline' });
    }
  })());
});
