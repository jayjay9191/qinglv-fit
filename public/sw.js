const CACHE_NAME = 'qinglv-fit-v4';
const CORE_ASSETS = ['./', './index.html', './manifest.json', './icon.svg', './coach-avatar.webp?v=2'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('qinglv-fit-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || req.method !== 'GET') return;
  const isNav = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  const hashed = /\/assets\/[^/]+-[\w-]{8,}\.[^/]+$/.test(url.pathname);
  const cache = caches.open(CACHE_NAME);
  const cached = cache.then(c => c.match(req));
  const update = async () => {
    const res = await fetch(req);
    if (res.status === 200 && res.type === 'basic') {
      const copy = res.clone();
      await cache.then(c => c.put(req, copy)).catch(() => {});
    }
    return res;
  };
  if (isNav) {
    event.respondWith(update().catch(async () =>
      (await cached) || (await cache).match('./index.html')));
  } else if (hashed) {
    event.respondWith(cached.then(hit => hit || update()));
  } else {
    const fresh = update();
    event.waitUntil(fresh.catch(() => {}));
    event.respondWith(cached.then(hit => hit || fresh));
  }
});
