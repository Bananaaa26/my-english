/* sw.js — offline cache. Bump CACHE whenever app files change. */
const CACHE = 'fge-v27';
const SHELL = [
  './', 'index.html', 'style.css', 'manifest.json',
  'js/util.js', 'js/store.js', 'js/srs.js', 'js/session.js', 'js/views.js', 'js/talks.js', 'js/speak.js', 'js/read.js', 'js/rank.js', 'js/cloud.js', 'js/app.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png', 'data/index.json'
];

// install: cache: 'reload' skips the browser's HTTP cache (GitHub Pages keeps files 10 min)
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Stale-while-revalidate: answer from cache at once (fast on slow internet),
// refresh the cache in the background. Range requests (audio streaming) go straight to the network.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || req.headers.has('range')) return;
  // data/*.json and audio/clips.json: network first (new episodes show up at once), cache after 2.5 s or offline
  if (url.pathname.includes('/data/') || url.pathname.endsWith('/clips.json')) {
    e.respondWith(caches.open(CACHE).then(cache => new Promise(resolve => {
      let done = false;
      const fromCache = () => cache.match(req, { ignoreSearch: true }).then(c => {
        if (c && !done) { done = true; resolve(c); }
        return c;
      });
      const timer = setTimeout(fromCache, 2500);
      fetch(req).then(res => {
        clearTimeout(timer);
        if (res && res.ok) cache.put(req, res.clone());
        if (!done) { done = true; resolve(res); }
      }).catch(() => {
        clearTimeout(timer);
        fromCache().then(c => { if (!done) { done = true; resolve(c || Response.error()); } });
      });
    })));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req).then(res => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => cached);
    if (cached) { e.waitUntil(fresh); return cached; }
    return fresh;
  }));
});
