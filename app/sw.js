// Subify Service Worker
// Bump CACHE_VERSION on every deploy to invalidate old caches
const CACHE_VERSION = 'subify-v16';
const STATIC_CACHE  = CACHE_VERSION + '-static';
const DYNAMIC_CACHE = CACHE_VERSION + '-dynamic';

// App shell — cached on install for instant/offline load
const APP_SHELL = [
  '/app/',
  '/app/index.html',
  '/app/tailwind.css',
  '/app/styles.css',
  '/app/manifest.json',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/app/js/i18n.js',
  '/app/js/analytics.js',
  '/app/js/theme.js',
  '/app/js/presets.js',
  '/app/js/storage.js',
  '/app/js/rates.js',
  '/app/js/reminders.js',
  '/app/js/url-params.js',
  '/app/js/app.js',
  '/app/js/treemap.js',
  '/app/js/beeswarm.js',
  '/app/js/circlepack.js',
  '/app/js/charts.js',
  '/app/js/table.js',
  '/app/js/calendar.js',
  '/app/js/tips.js',
  '/app/js/modals.js',
  '/app/js/photo-import.js',
  '/app/js/dropdown.js',
  '/app/js/day-picker.js',
  '/app/js/text-import.js',
  '/app/js/tooltip.js',
  '/app/js/pwa-install.js',
  '/app/js/icon-picker.js',
  '/app/lang/en.json',

  // Vendored third-party assets needed by the first paint (see vendor/VENDOR.md).
  // The rest of /vendor — flag SVGs, Chart.js, SheetJS, modern-screenshot — is
  // on-demand and gets cached by the /vendor/ rule below on first use.
  '/vendor/iconify/icons-ph.js',
  '/vendor/iconify/iconify-lite.js',
  '/vendor/lz-string/lz-string.min.js',
  '/vendor/flag-icons/flag-icons.css',
  '/vendor/fonts/fonts.css',
  '/vendor/fonts/plus-jakarta-sans/plus-jakarta-sans-latin.woff2',
  '/vendor/fonts/plus-jakarta-sans/plus-jakarta-sans-latin-ext.woff2',
  '/vendor/fonts/manrope/manrope-cyrillic.woff2',
  '/vendor/fonts/manrope/manrope-cyrillic-ext.woff2',
];

// There is no CDN list any more. Every third-party asset the app used to fetch
// from code.iconify.design / cdn.jsdelivr.net / fonts.googleapis.com /
// fonts.gstatic.com is vendored under /vendor and served from our own origin,
// so those hostnames are gone from the app and from this file with it.

// ─── Install ────────────────────────────────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
      .catch(err => console.warn('[SW] Precache failed:', err))
  );
});

// ─── Activate ───────────────────────────────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k !== STATIC_CACHE && k !== DYNAMIC_CACHE)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// ─── Fetch ──────────────────────────────────────────────────────────────────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET and browser-extension requests
  if (request.method !== 'GET') return;
  if (!url.protocol.startsWith('http')) return;

  // ── API: exchange rates — network-first, cache fallback ──────────────────
  if (url.pathname === '/api/rates') {
    event.respondWith(networkFirst(request, DYNAMIC_CACHE));
    return;
  }

  // ── API: logo cache — cache-first (backend handles logo.dev upstream) ─────
  if (url.pathname.startsWith('/api/logo/')) {
    event.respondWith(cacheFirst(request, DYNAMIC_CACHE));
    return;
  }

  // ── API: other (analyze-photo etc.) — network only ───────────────────────
  if (url.pathname.startsWith('/api/')) {
    return; // let browser handle normally
  }

  // ── Vendored libraries, fonts and flags — cache-first ─────────────────────
  // Version-pinned files that only change when the repo does, so serving from
  // cache is correct and free. A new version arrives with a CACHE_VERSION bump,
  // which drops the old cache wholesale on activate.
  if (url.origin === self.location.origin && url.pathname.startsWith('/vendor/')) {
    event.respondWith(cacheFirst(request, DYNAMIC_CACHE));
    return;
  }

  // ── App shell & local assets — network-first (fresh code when online, cache when offline)
  event.respondWith(networkFirst(request, STATIC_CACHE, request.mode === 'navigate'));
});

// ─── Strategies ─────────────────────────────────────────────────────────────

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && response.status === 200) {
    const cache = await caches.open(cacheName);
    cache.put(request, response.clone());
  }
  return response;
}

// isNavigation: a navigation request must always resolve to *something*. A cache
// miss used to resolve to undefined, which respondWith() rejects — so an offline
// visit to /app/?s=xxx (never cached under that query) failed instead of falling
// back to the shell.
async function networkFirst(request, cacheName, isNavigation) {
  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (isNavigation) {
      const shell = await caches.match('/app/index.html') || await caches.match('/app/');
      if (shell) return shell;
    }
    return Response.error();
  }
}

// staleWhileRevalidate lived here. It existed for the CDN assets only — nothing
// is fetched from a third-party origin any more, so it went with them.

