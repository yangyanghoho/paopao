// 离线缓存：更新任何文件后把 VERSION 改大，已安装的应用才会拿到新版
const VERSION = "paopao-v1.2.0";
const M = (kit, names) => names.map((n) => `./models/${kit}/${n}.glb`);
const ASSETS = [
  "./", "./index.html", "./manifest.webmanifest", "./css/style.css",
  "./js/main.js", "./js/game.js", "./js/eggs.js", "./js/sync.js", "./js/docsync.js", "./js/level.js", "./js/assets.js", "./js/fx.js", "./js/input.js", "./js/audio.js", "./js/store.js",
  "./js/vendor/three.module.min.js", "./js/vendor/addons/loaders/GLTFLoader.js", "./js/vendor/addons/utils/BufferGeometryUtils.js", "./js/vendor/addons/utils/SkeletonUtils.js", "./js/vendor/addons/environments/RoomEnvironment.js",
  "./icons/icon.svg", "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable.png",
  "./models/blaster/Textures/colormap.png", "./models/platformer/Textures/colormap.png",
  ...M("blaster", ["blaster-a", "blaster-j", "blaster-b", "blaster-o", "blaster-d", "smoke"]),
  ...M("platformer", ["block-grass-large", "block-grass-low-large", "block-grass-large-tall", "tree", "tree-pine", "flowers", "flowers-tall",
    "mushrooms", "plant", "grass", "rocks", "stones", "crate", "crate-strong", "barrel", "pipe", "spring", "heart", "star"]),
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("paopao-") && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") { // 页面：网络优先，断网用缓存
    e.respondWith(fetch(req).then((res) => { const c = res.clone(); caches.open(VERSION).then((x) => x.put("./index.html", c)); return res; })
      .catch(() => caches.match("./index.html")));
    return;
  }
  // 静态资源：缓存优先，后台更新（忽略 ?debug 之类的参数）
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const net = fetch(req).then((res) => {
      if (res.ok) { const c = res.clone(); caches.open(VERSION).then((x) => x.put(req, c)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
