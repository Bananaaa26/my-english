/* sw.js — offline cache. Bump CACHE whenever app files change. */
const CACHE = 'fge-v31';
// kept when a new version comes (before v31 every update threw all data and sounds away and downloaded them again)
const DATA = 'fge-data', CLIPS = 'fge-clips';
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
  e.waitUntil((async () => {
    const keys = await caches.keys();
    for (const k of keys.filter(k => [CACHE, DATA, CLIPS].indexOf(k) < 0)) {
      try { await rescue(k); } catch (err) { /* no room: it is downloaded again */ }
      await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

const isClip = path => path.includes('/audio/clips/');
const isData = path => (path.includes('/data/') && !path.endsWith('/data/index.json')) || path.endsWith('/clips.json');

// data and sounds of an older version's cache move to the lasting ones
async function rescue(name) {
  const old = await caches.open(name), data = await caches.open(DATA), clips = await caches.open(CLIPS);
  for (const req of await old.keys()) {
    const path = new URL(req.url).pathname, to = isClip(path) ? clips : isData(path) ? data : null;
    if (to) await to.put(req, await old.match(req));
  }
}

async function hashOf(res) {
  const d = await crypto.subtle.digest('SHA-1', await res.arrayBuffer());
  return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 10);
}

// <file>?v=<hash of its content>: the copy with this hash is right for ever, no question to the network
async function dataFile(req, v) {
  const cache = await caches.open(DATA), hit = await cache.match(req);
  if (hit) return hit;
  const path = req.url.split('?')[0], older = await cache.match(req, { ignoreSearch: true });
  const keep = async res => {
    for (const k of await cache.keys(path, { ignoreSearch: true })) await cache.delete(k);
    await cache.put(req, res);
  };
  if (older && await hashOf(older.clone()) === v) { await keep(older.clone()); return older; }
  const fresh = fetch(req.url, { cache: 'no-cache' }).then(async res => {
    if (!res.ok) throw new Error(res.status);
    // right after a publish the server may still send the old file: use it, but do not keep it under the new hash
    if (await hashOf(res.clone()) === v) await keep(res.clone());
    return res;
  });
  if (!older) return fresh;
  return Promise.race([fresh, new Promise(ok => setTimeout(() => ok(older), 4000))]).catch(() => older);
}

// a sound's file name is the hash of its text and voice: never changes
async function clip(req) {
  const cache = await caches.open(CLIPS), hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone()).catch(() => {});
  return res;
}

// Everything else (the app itself, data/index.json) = stale-while-revalidate: answer from cache at once (fast on slow internet),
// refresh the cache in the background. Range requests (audio streaming) go straight to the network.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || req.headers.has('range')) return;
  if (isClip(url.pathname)) return e.respondWith(clip(req));
  if (isData(url.pathname) && url.searchParams.has('v')) return e.respondWith(dataFile(req, url.searchParams.get('v')));
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req).then(res => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => cached || Response.error());
    if (cached) { e.waitUntil(fresh); return cached; }
    return fresh;
  }));
});
