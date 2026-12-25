/* 羊蹄山之魂 · 全收集互动地图（离线版）
 * Service Worker：安装时把整站（页面 / 样式 / 脚本 / 图标 / 1422 块瓦片）预缓存，
 * 之后所有同源请求走 cache-first，断网也能完整使用。
 *
 * 改了站点内容后，把 VERSION 改一下即可让客户端拉新缓存。
 */

// BUILD 由 tools/build_pwa.py 自动改写：站点内容一变，缓存版本就跟着变，
// 用户下次联网打开时会自动拉取新缓存。
const BUILD = '10dc3271f2';
const CACHE = `goy-precache-${BUILD}`;
const PRECACHE_LIST = 'data/precache.json';

const abs = (path) => new URL(path, self.registration.scope).href;

/* ---------- 给页面发进度消息 ---------- */
async function broadcast(msg) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
  clients.forEach((client) => client.postMessage(msg));
}

/* ---------- 并发受限的任务队列 ---------- */
async function pool(items, concurrency, worker) {
  let cursor = 0;
  const runners = new Array(Math.min(concurrency, items.length || 1)).fill(0).map(async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      await worker(item);
    }
  });
  await Promise.all(runners);
}

/* ---------- 预缓存 ---------- */
async function precache() {
  const cache = await caches.open(CACHE);

  let list = [];
  try {
    const res = await fetch(abs(PRECACHE_LIST), { cache: 'no-store' });
    if (res.ok) list = await res.json();
  } catch (err) {
    // 拿不到清单就退化成纯运行时缓存，至少页面可用
  }

  const total = list.length;
  let done = 0;

  await pool(list, 8, async (path) => {
    const url = abs(path);
    try {
      const hit = await cache.match(url);
      if (!hit) {
        const res = await fetch(url, { cache: 'reload' });
        if (res && (res.ok || res.type === 'opaque')) await cache.put(url, res);
      }
    } catch (err) {
      // 单块瓦片失败不该让整个安装失败
    }
    done += 1;
    if (done % 80 === 0 || done === total) {
      broadcast({ type: 'precache', done, total });
    }
  });

  await broadcast({ type: 'precache', done: total, total });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await precache();
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.map((name) => (name === CACHE ? null : caches.delete(name))));
      await self.clients.claim();
      await broadcast({ type: 'ready', total: await countCache() });
    })()
  );
});

async function countCache() {
  try {
    const cache = await caches.open(CACHE);
    return (await cache.keys()).length;
  } catch (err) {
    return 0;
  }
}

/* ---------- 取资源：缓存优先，回源后顺手补进缓存 ---------- */
async function fromCacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;

  try {
    const res = await fetch(request);
    if (res && res.ok && request.method === 'GET') {
      cache.put(request, res.clone()).catch(() => {});
    }
    return res;
  } catch (err) {
    const fallback = await cache.match(request, { ignoreSearch: true });
    if (fallback) return fallback;
    throw err;
  }
}

/* ---------- 导航请求：缓存里的 index.html 兜底 ---------- */
async function fromNavigation(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;

  const shell = await cache.match(abs('index.html'), { ignoreSearch: true });
  try {
    const res = await fetch(request);
    if (res && res.ok) return res;
    return shell || res;
  } catch (err) {
    if (shell) return shell;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (err) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  event.respondWith(
    request.mode === 'navigate' ? fromNavigation(request) : fromCacheFirst(request)
  );
});

/* ---------- 页面可以问一句「缓存准备到哪了」 ---------- */
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'status') return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const total = await cache.keys().then((keys) => keys.length);
      event.source?.postMessage({ type: 'ready', total });
    })()
  );
});
