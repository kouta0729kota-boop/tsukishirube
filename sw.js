/* つきしるべ Service Worker
   - アプリシェル（HTML/CSS/JS/アイコン）をキャッシュしてオフライン起動できるようにする
   - 更新が滞らないよう、新しい版は install 直後に skipWaiting で有効化し、
     activate で clients.claim して開いている画面も新しい版の管理下に入れる。
     画面側は controllerchange で自動再読み込みするので、更新通知ボタンは
     待機中の版が残った場合の予備として置いてある。
   - HTML/CSS/JS はネットワーク優先（取れたら最新版、失敗したらキャッシュ）。
     アイコン等は stale-while-revalidate。
   ファイルを更新したら CACHE_VERSION を上げてください（古いキャッシュが掃除されます）。
*/
"use strict";

const CACHE_VERSION = "v6";
const CACHE_NAME = "tsukishirube-" + CACHE_VERSION;

const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(APP_SHELL.map((url) =>
        // HTTPキャッシュの古いファイルではなく、最新版を取りに行く
        fetch(new Request(url, { cache: "reload" }))
          .then((response) => {
            if (response && response.ok) return cache.put(url, response);
            return undefined;
          })
          .catch(() => { /* 一部失敗してもインストール自体は続行する */ })
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function networkFirst(event, cacheKey) {
  const request = event.request;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey || request, copy));
        }
        return response;
      })
      .catch(() => caches.match(cacheKey || request, { ignoreSearch: true }))
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // 外部リソースは素通し

  // ページ遷移: ネットワーク優先、失敗したらキャッシュの index.html（オフライン起動）
  if (request.mode === "navigate") {
    networkFirst(event, "./index.html");
    return;
  }

  // HTML/CSS/JS/マニフェスト: ネットワーク優先で古いUIが残らないようにする
  if (/\.(?:html|css|js|webmanifest)$/.test(url.pathname)) {
    networkFirst(event);
    return;
  }

  // アイコン等の静的ファイル: stale-while-revalidate
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
