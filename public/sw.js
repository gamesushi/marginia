/* Marginia Service Worker
 * ---------------------------------------------------------------------------
 * Goals:
 *  1. Keep the app shell (HTML + JS/CSS chunks + fonts + icons) available
 *     offline so a reader can open a previously-visited page with no network.
 *  2. Never cache Supabase API traffic — dynamic article data is persisted in
 *     IndexedDB by the app itself (see lib/offline-db.ts), which gives readers
 *     explicit per-article control.
 *
 * Strategy:
 *  - Navigations: network-first, cache the fresh HTML; on failure serve the
 *    cached copy for that URL, or the cached /offline page as a last resort.
 *  - Static assets (_next/static, icons, pdf worker, images): stale-while-
 *    revalidate. They are content-hashed so serving stale is safe.
 *  - Everything else same-origin GET: network-first with cache fallback.
 *  - Cross-origin (Supabase, etc.): not intercepted — browser default.
 */

const VERSION = 'marginia-v1';
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const OFFLINE_URL = '/offline';

const PRECACHE = [
  OFFLINE_URL,
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // Precache is best-effort: a single failed asset must not break install.
      await Promise.all(
        PRECACHE.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
        )
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('marginia-') && key !== SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/pdf.worker.min.mjs' ||
    /\.(?:js|css|woff2?|ttf|otf|png|jpe?g|webp|gif|svg|ico|avif)$/i.test(url.pathname)
  );
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((resp) => {
      if (resp && resp.ok && resp.type === 'basic') {
        cache.put(request, resp.clone());
      }
      return resp;
    })
    .catch(() => undefined);
  return cached || (await network) || (await cache.match(request)) || Response.error();
}

async function networkFirst(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const resp = await fetch(request);
    if (resp && resp.ok && resp.type === 'basic') {
      cache.put(request, resp.clone());
    }
    return resp;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    // Navigation fallback: the cached offline page from the shell cache.
    const shell = await caches.open(SHELL_CACHE);
    const offline = await shell.match(OFFLINE_URL);
    if (offline) return offline;
    const runtimeOffline = await cache.match(OFFLINE_URL);
    if (runtimeOffline) return runtimeOffline;
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Only handle same-origin. Supabase / external requests fall through to the
  // browser's default handling and are never cached.
  if (url.origin !== self.location.origin) return;

  // Navigation requests carry the HTML document.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // Other same-origin GETs (RSC payloads, internal API routes, etc.)
  event.respondWith(networkFirst(request));
});

/**
 * The app asks the SW to warm the cache for a specific article's reader page
 * when that article is downloaded for offline use. We fetch the HTML and all
 * static sub-resources referenced in it so the page can fully render offline.
 */
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CACHE_URLS' && Array.isArray(data.urls)) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(RUNTIME_CACHE);
        for (const raw of data.urls) {
          try {
            const url = new URL(raw, self.location.origin);
            if (url.origin !== self.location.origin) continue;
            const resp = await fetch(url.toString(), { credentials: 'same-origin' });
            if (resp && resp.ok) await cache.put(url.toString(), resp.clone());
          } catch {
            // ignore individual failures
          }
        }
      })()
    );
  }
});
