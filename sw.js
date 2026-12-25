/* つきしるべ Service Worker
   - アプリシェル（HTML/CSS/JS/アイコン）をキャッシュしてオフライン起動できるようにする
   - 戦略: stale-while-revalidate（まずキャッシュを返し、裏で最新版を取得して次回に反映）
   - 新しいService Workerが待機状態になったら、画面側が「新しい版があります」を出して
     ユーザーの操作（SKIP_WAITING）で切り替える
   ファイルを更新したら CACHE_VERSION を上げてください（古いキャッシュが掃除されます）。
*/
"use strict";

const CACHE_VERSION = "v1";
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
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => { /* 一部失敗してもインストール自体は続行する */ })
  );
  // ここでは skipWaiting しない。更新時は画面の通知ボタンから切り替える。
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

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // 外部リソースは素通し

  // ページ遷移: ネットワーク優先、失敗したらキャッシュの index.html（オフライン起動）
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html", { ignoreSearch: true }))
    );
    return;
  }

  // 静的ファイル: stale-while-revalidate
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
