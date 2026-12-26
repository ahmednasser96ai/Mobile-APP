const CACHE_NAME = 'kama-cad-mobile-demo-remember';
const SHARE_INBOX_CACHE = 'kama-share-inbox';

const CRITICAL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './catalog.js',
  './i18n.js',
  './engine.js',
  './cad-svg.js',
  './order-diff.js',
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
    await Promise.all(CRITICAL_ASSETS.map(url => cacheUrl(cache, url)));
    const optResults = await Promise.allSettled(OPTIONAL_ASSETS.map(url => cacheUrl(cache, url)));
    const failed = optResults.filter(r => r.status === 'rejected').length;
    if (failed > 0) {
      console.warn(`[KAMA SW] ${failed} optional asset(s) failed to precache.`);
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k !== CACHE_NAME && k !== SHARE_INBOX_CACHE)
        .map(k => caches.delete(k))
    );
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
  const url = new URL(req.url);

  // Web Share Target handler (Android Chrome "Share to kama Mobile APP")
  if (req.method === 'POST' && url.origin === self.location.origin && url.searchParams.get('shared') === '1') {
    event.respondWith((async () => {
      try {
        const formData = await req.formData();
        const file = formData.get('file');
        if (file && typeof file !== 'string') {
          const inbox = await caches.open(SHARE_INBOX_CACHE);
          const headers = new Headers({
            'Content-Type': file.type || 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name || 'shared_file')
          });
          await inbox.put('./__shared_file__', new Response(file, { headers }));
        }
      } catch (err) {
        console.warn('[KAMA SW] Share target error:', err);
      }
      return Response.redirect('./index.html?shared=1', 303);
    })());
    return;
  }

  if (req.method !== 'GET') return;

  if (
    url.hostname === 'gist.githubusercontent.com' ||
    url.hostname === 'api.github.com' ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('cloudfunctions.net') ||
    url.hostname === 'script.google.com' ||
    url.hostname === 'script.googleusercontent.com'
  ) {
    return;
  }
  const isOcrAsset = url.hostname === 'cdn.jsdelivr.net' &&
    (url.pathname.includes('tesseract') || url.pathname.includes('tessdata'));
  const isFirebaseSdk = url.hostname === 'www.gstatic.com' &&
    url.pathname.startsWith('/firebasejs/');
  if (url.origin !== self.location.origin && !isOcrAsset && !isFirebaseSdk) return;

  const isHtmlOrManifest =
    req.mode === 'navigate' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/manifest.json') ||
    url.pathname.endsWith('/');

  if (isHtmlOrManifest) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const netResp = await fetch(req);
        if (netResp && netResp.ok) {
          cache.put(req, netResp.clone()).catch(() => {});
        }
        return netResp;
      } catch {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        return (await cache.match('./index.html')) ||
          new Response('Offline — Please reconnect once to load the app.', { status: 503, statusText: 'Offline' });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;

    try {
      const netResp = await fetch(req);
      if (netResp && netResp.ok) {
        cache.put(req, netResp.clone()).catch(() => {});
      }
      return netResp;
    } catch {
      return new Response('Offline — Asset unavailable', { status: 503, statusText: 'Offline' });
    }
  })());
});
