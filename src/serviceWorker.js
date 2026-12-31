// Banaras service worker. vite.config.ts stamps the build and media versions and
// the precache list into this file at build time and emits it as sw.js.
//
// A return visit should not spend its first seconds asking the server about ~35
// files that have not changed. The hashed bundles and the scanned props, skies
// and textures are answered from Cache Storage; only the page itself goes to the
// network first, so a new build is still picked up. Each cache is named after the
// content it holds, so a rebuild replaces the old copies instead of adding to them.

const BUILD = '__BUILD__';
const MEDIA = '__MEDIA__';
const PRECACHE = [/* __PRECACHE__ */];

const SHELL_CACHE = `banaras-shell-${BUILD}`;
const MEDIA_CACHE = `banaras-media-${MEDIA}`;
const MEDIA_FILES = /^(props|hdri|textures|voices)\/|^(reference-assets\.json|favicon\.svg)$/;
const scope = new URL(self.registration.scope);
const PAGE = scope.href;

function cacheFor(url) {
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null;
  const path = url.pathname.slice(scope.pathname.length);
  if (path.startsWith('assets/')) return SHELL_CACHE;
  return MEDIA_FILES.test(path) ? MEDIA_CACHE : null;
}

self.addEventListener('install', event => {
  event.waitUntil(Promise.all([
    caches.open(SHELL_CACHE).then(cache => cache.addAll(PRECACHE)),
    // The title preload can come from the old worker just before its media cache is retired.
    remember(['textures/ghat-dawn.webp']),
  ]).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('banaras-') && name !== SHELL_CACHE && name !== MEDIA_CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fromNetwork(event));
    return;
  }
  const name = cacheFor(new URL(request.url));
  if (name) event.respondWith(fromCache(event, name));
});

// The page lists what it fetched before this worker took control, to keep as well.
self.addEventListener('message', event => {
  const { data } = event;
  if (data?.type === 'remember' && Array.isArray(data.urls)) event.waitUntil(remember(data.urls));
});

async function fromCache(event, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(event.request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(event.request);
  if (response.ok && response.type === 'basic') event.waitUntil(cache.put(event.request, response.clone()));
  return response;
}

async function fromNetwork(event) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(event.request);
    if (response.ok && response.type === 'basic') event.waitUntil(cache.put(PAGE, response.clone()));
    return response;
  } catch (error) {
    const page = await cache.match(PAGE, { ignoreVary: true });
    if (page) return page;
    throw error;
  }
}

async function remember(urls) {
  for (const href of urls) {
    const url = new URL(href, scope);
    const name = cacheFor(url);
    if (!name) continue;
    const cache = await caches.open(name);
    if (await cache.match(url.href, { ignoreVary: true })) continue;
    // A file that fails now is simply fetched, and kept, on the next visit.
    await cache.add(url.href).catch(() => undefined);
  }
}
