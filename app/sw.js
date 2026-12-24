/* KoʻzMadad AI — oflayn kesh */
var VERSION = "kozmadad-v6";
// SI modellari alohida keshda: ilova yangilanganda qayta yuklab olinmaydi
var LIB_CACHE = "kozmadad-lib-v1";
// Maʼlumotnoma ovozlari. Matn yoki ovoz oʻzgarsa, raqamini oshiring
var INFO_CACHE = "kozmadad-info-v1";
var SHELL = ["./", "index.html", "styles/tokens.css", "styles/components.css", "styles/app.css", "app.js", "ui.js", "depth.js", "info.js", "voice.js", "data/info.json",
  "design-system.html", "manifest.webmanifest", "icons/sprite.svg", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(SHELL.concat(["audio/phrases.json"])).then(function () {
      // Barcha ovozli iboralarni oldindan saqlab qoʻyish (internetsiz ishlashi uchun)
      return fetch("audio/phrases.json").then(function (r) { return r.json(); }).then(function (j) {
        return c.addAll(Object.keys(j).map(function (id) { return "audio/" + id + ".mp3"; }));
      }).catch(function () {});
    });
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    // Eski versiyadagi yuklangan modellarni yangi model keshiga koʻchiramiz
    var old = keys.filter(function (k) { return k !== VERSION && k !== LIB_CACHE && k !== INFO_CACHE; });
    return caches.open(LIB_CACHE).then(function (lib) {
      return Promise.all(old.map(function (k) {
        return caches.open(k).then(function (c) { return c.keys().then(function (reqs) {
          return Promise.all(reqs.filter(function (r) { return r.url.indexOf("/lib/") !== -1; }).map(function (r) {
            return c.match(r).then(function (res) { return res && lib.put(r, res); });
          }));
        }); });
      }));
    }).catch(function () {}).then(function () { return keys; });
  }).then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION && k !== LIB_CACHE && k !== INFO_CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Izolyatsiya qilingan sahifada Worker skriptlari ham COEP sarlavhasi bilan kelishi shart,
// aks holda brauzer ularni bloklaydi va chuqurlik modeli (zinapoya, chuqur) yuklanmay qoladi
function withCoep(res) {
  if (!res || !res.ok || res.status === 206) return res;
  var h = new Headers(res.headers);
  h.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  var isModel = url.origin === location.origin && url.pathname.indexOf("/lib/") !== -1;
  var isLib = isModel || (url.origin === location.origin && url.pathname.indexOf("/audio/") !== -1);
  if (isLib) {
    // SI modellari va kutubxonalar: avval kesh (bir marta yuklanadi, keyin internetsiz ishlaydi)
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res.ok) { var copy = res.clone(); caches.open(isModel ? LIB_CACHE : url.pathname.indexOf("/audio/info/") !== -1 ? INFO_CACHE : VERSION).then(function (c) { c.put(req, copy); }); }
        return res;
      });
    }).then(function (res) { return isModel ? withCoep(res) : res; }));
  } else if (url.origin === location.origin) {
    // Ilova fayllari: avval tarmoq, boʻlmasa kesh
    if (req.mode === "navigate") {
      // Sahifaga COOP/COEP sarlavhalarini qoʻshamiz — SI modeli bir nechta protsessor yadrosida tezroq ishlaydi
      e.respondWith(fetch(req).catch(function () { return caches.match(req, { ignoreSearch: true }); }).then(function (res) {
        if (!res) return res;
        if (res.ok) { var cp = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, cp); }); }
        var h = new Headers(res.headers);
        h.set("Cross-Origin-Opener-Policy", "same-origin");
        h.set("Cross-Origin-Embedder-Policy", "require-corp");
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
      }));
      return;
    }
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));

  }
});
