/* 6+1 Service Worker：应用外壳预缓存，OCR 组件首次使用时缓存，开奖接口永不缓存。 */
const VERSION = "__SW_VERSION__";
const SHELL_CACHE = `qiupiaojia-shell-${VERSION}`;
const RUNTIME_CACHE = "qiupiaojia-runtime-v1";
const PRECACHE = __SW_PRECACHE__;
const APP_SHELL = new URL("index.html", self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((path) => new URL(path, self.registration.scope).href)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("qiupiaojia-shell-") && key !== SHELL_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkFirstPage(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(APP_SHELL, response.clone());
    }
    return response;
  } catch {
    const cached = (await caches.match(request)) || (await caches.match(APP_SHELL));
    if (cached) return cached;
    return new Response(
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>6+1 · 离线</title><body style="font-family:sans-serif;background:#f5f0e5;color:#211e1a;padding:40px 24px;text-align:center"><h1 style="font-size:26px">6+1 暂时离线</h1><p>应用外壳还没有缓存完成。请联网后重新打开一次。</p></body></html>',
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && response.status === 200) {
    const cache = await caches.open(RUNTIME_CACHE);
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // 开奖数据必须实时/由服务端缓存控制，不进入 Service Worker 缓存。
  if (url.pathname.includes("/api/")) return;
  if (url.pathname.endsWith("/sw.js")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }
  event.respondWith(
    cacheFirst(request).catch(async () => {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) return cached;
      return Response.error();
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.focus();
          return undefined;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return undefined;
    }),
  );
});
