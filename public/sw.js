/* i-UPOD Progressive Web App Service Worker
 * Fast-activating service worker so Android Chrome & Desktop browsers immediately
 * recognize full PWA installability while keeping all /api/, Supabase, and manifest traffic fresh.
 */

const CACHE_VERSION = 'iupod-pwa-v5';
const APP_SHELL_ASSETS = ['/'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .catch(() => {
        // Non-fatal if an asset is temporarily unavailable during install
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('iupod-pwa-') && k !== CACHE_VERSION)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept cross-origin requests (Supabase, Google Fonts, etc.), live API routes,
  // SW, manifest, or PWA icons (ensures Android WebAPK minting always hashes fresh network icon bytes).
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (
    url.pathname === '/sw.js' ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname.startsWith('/icons/')
  ) {
    return;
  }

  // Navigation requests (HTML): Network-first so deployments update immediately,
  // with cached app-shell fallback so mobile browsers' PWA readiness check always passes.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches.match('/', { ignoreSearch: true }).then(
            (cached) =>
              cached ||
              new Response(
                '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>i-UPOD Offline</title></head><body style="font-family:system-ui,sans-serif;padding:2rem;text-align:center;"><h2>i-UPOD is offline</h2><p>Please check your internet connection and reload.</p></body></html>',
                { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
              )
          )
        )
    );
    return;
  }

  // Hashed Vite assets and barangay map JSONs: Cache-first with background refresh
  // Never cache HTML fallback responses under /assets/ or /maps/ (prevents stale chunk poisoning)
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/maps/')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (
              response &&
              response.ok &&
              response.type === 'basic' &&
              !contentType.includes('text/html')
            ) {
              const copy = response.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => cached || Response.error());

        return cached || networkFetch;
      })
    );
  }
});
