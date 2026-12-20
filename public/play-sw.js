/* mrtcade /play Service Worker — App Shell + Permanent WASM/Ruffle Core Cache */
const SHELL_CACHE = 'mrtcade-play-v3.0.1';
const CORE_CACHE = 'mrtcade-cores-v3.0.1';
const SHELL_URLS = ['/play/', '/play/index.html', '/play/manifest.webmanifest', '/favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== CORE_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isCoreAsset(url) {
  const p = url.pathname.toLowerCase();
  const h = url.hostname.toLowerCase();
  if (p.endsWith('.wasm') || p.includes('libretro') || p.includes('/ruffle/')) return true;
  if (h.includes('cdn.jsdelivr.net') && (p.includes('retroarch') || p.includes('libretro') || p.includes('ruffle'))) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Never cache live API, WebSockets, or downloads
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws') || url.pathname.startsWith('/downloads/')) {
    return;
  }

  // 1. Heavy WASM / Libretro / Ruffle runtimes -> Cache-First (download once!)
  if (isCoreAsset(url)) {
    event.respondWith(
      caches.open(CORE_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const resp = await fetch(req);
        if (resp && (resp.ok || resp.type === 'opaque')) {
          try { await cache.put(req, resp.clone()); } catch {}
        }
        return resp;
      })
    );
    return;
  }

  // 2. /play/ navigation & bundled JS/CSS assets -> Stale-While-Revalidate + offline fallback
  if (url.origin === self.location.origin && (url.pathname.startsWith('/play/') || url.pathname === '/play')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((resp) => {
            if (resp && resp.ok) {
              try { cache.put(req, resp.clone()); } catch {}
            }
            return resp;
          })
          .catch(() => null);
        if (cached) {
          void networkPromise;
          return cached;
        }
        const net = await networkPromise;
        if (net) return net;
        if (req.mode === 'navigate') {
          return (await cache.match('/play/index.html')) || (await cache.match('/play/'));
        }
        return new Response('Offline', { status: 503 });
      })
    );
  }
});
