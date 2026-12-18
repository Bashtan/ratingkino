/* ═══════════════════════════════════════════════════════════════════════════
   FindFilm.ai — Service Worker
   Scope: / (root-level, covers entire origin)

   Strategy:
     • Pages               → Network-first; offline the page's own copy, else the home page
     • Static assets       → Cache-first, background revalidate; one version of each
     • API / external      → Network-only (never cache)
     • /build.json         → Network-only (assets/fresh.js: has the site been redeployed?)
   ═══════════════════════════════════════════════════════════════════════════ */

/* ff-v4: nearly every file changed with the redesign, so the old cache goes as a whole. From
   here on keepOne() below drops the old version of a file when the new one is stored. */
const CACHE  = 'ff-v4';

/* Every entry here must actually exist. Removed from the original list:
     • /assets/favicon.ico — never existed in the repo (only favicon.png /
       favicon-16x16.png / favicon-32x32.png do). It 404s on any plain static
       host; on Cloudflare Pages the SPA not_found_handling masks it by
       returning 200 text/html, so an HTML document got cached under an .ico
       URL and was then served cache-first forever.
     • /index.html — Pages 308-redirects it to /, so it was a duplicate of the
       '/' entry fetched via a redirect. '/' alone is the shell.
     • og-image.jpg and icon-512.png — 330 KB that no visitor sees on a page:
       link previews and the system's install dialog fetch them themselves.
   tools/icons/make.py keeps the icons' ?v= here in step. */
const SHELL  = [
  '/',
  '/assets/site.webmanifest?v=a2477eb4',
  '/assets/apple-touch-icon.png?v=91d3d975',
  '/assets/icon-192.png?v=52e4c6a7',
];

/* ── Install: pre-cache the app shell ─────────────────────────────────────── */
/* Cache.addAll() is ATOMIC — a single non-2xx response rejects the whole
   promise, which rejects the install event's waitUntil, which means the worker
   never reaches 'activated'. Chrome requires an active service worker before it
   will fire `beforeinstallprompt`, so one missing icon silently killed the
   entire PWA install prompt. Precaching is an optimisation, not a correctness
   requirement, so add each URL independently and let individual failures pass. */
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'reload' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        // Pages' SPA fallback answers missing assets with 200 text/html. Never
        // let an HTML document get stored under a non-HTML asset URL.
        const isHTML = (res.headers.get('content-type') || '').includes('text/html');
        if (isHTML && url !== '/') throw new Error('SPA fallback HTML, not a real asset');
        await cache.put(url, res);
      } catch (err) {
        console.warn('[sw] precache skipped', url, err.message);
      }
    }));
  })());
  self.skipWaiting();
});

/* ── Activate: purge old caches ───────────────────────────────────────────── */
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

/* ── What is kept ─────────────────────────────────────────────────────────── */
// One copy per page, whatever follows the "?": a film's address (/?movie=27205) is the home page.
// /tv/<id> and /pitch/<id> are one page each too (_redirects).
function pageKey(url) {
  const oneForAll = /^\/(tv|pitch)\//.exec(url.pathname);
  return oneForAll ? oneForAll[0] : url.pathname;
}

// Offline: the page itself, then the layout it belongs to, then the home page.
async function keptPage(url) {
  const cache = await caches.open(CACHE);
  return (await cache.match(pageKey(url)))
    || (/^\/cinematic(\/|$)/.test(url.pathname) && (await cache.match('/cinematic/')))
    || (await cache.match('/'))
    || Response.error();
}

// A new version of a file (the same path with another ?v=) replaces the one kept before.
async function keepOne(cache, request, res) {
  await cache.put(request, res);
  const versions = await cache.keys(request, { ignoreSearch: true });
  await Promise.all(versions.filter((old) => old.url !== request.url).map((old) => cache.delete(old)));
}

/* ── Fetch ────────────────────────────────────────────────────────────────── */
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);

  // Skip non-GET, cross-origin API calls, browser extensions
  if (request.method !== 'GET') return;
  if (url.origin !== self.location.origin &&
      !url.hostname.endsWith('fonts.googleapis.com') &&
      !url.hostname.endsWith('fonts.gstatic.com')) return;

  // Same-origin /api/* → network-only. This guard was missing: the header
  // comment promised "API → never cache", but with no same-origin exclusion
  // every /api/ GET fell through to the cache-first branch below and was
  // pinned in the cache permanently, so movie/rating data would be served
  // stale forever with only a background revalidate that nobody ever read.
  if (url.pathname.startsWith('/api/')) return;

  // /og/* → network-only: link-preview images, requested by the share buttons only
  // to have them drawn server-side; there's no point keeping them here.
  if (url.pathname.startsWith('/og/')) return;

  // /build.json → network-only: it is how an open page learns the site was
  // redeployed (assets/fresh.js), so a cached copy would hide exactly that.
  if (url.pathname === '/build.json') return;

  // HTML navigation → network-first (always try to get fresh index.html)
  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    e.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            e.waitUntil(caches.open(CACHE).then((c) => c.put(pageKey(url), clone)).catch(() => {}));
          }
          return res;
        })
        .catch(() => keptPage(url))
    );
    return;
  }

  // Static assets → cache-first, background revalidate (stale-while-revalidate)
  const kept  = caches.open(CACHE).then((cache) => cache.match(request));
  const fresh = fetch(request).then((res) => {
    // Pages answers for a file that isn't there with the home page and 200: not worth keeping.
    const isHTML = (res.headers.get('content-type') || '').includes('text/html');
    if (res.ok && !(isHTML && url.pathname.startsWith('/assets/'))) {
      const clone = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => keepOne(c, request, clone)).catch(() => {}));
    }
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(kept.then((hit) => hit || fresh.catch(async () =>
    // Offline, and this version was never kept: a page from before the last release asks for the
    // file as it was then. Another version of it is better than none.
    (await caches.match(request, { ignoreSearch: true })) || Response.error())));
});
