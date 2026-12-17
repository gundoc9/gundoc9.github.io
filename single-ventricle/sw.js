/* Single ventricle in 3D, without signal.
   The page comes from the network when there is one, so a new version shows at once, and from the phone's copy when there is none
   or when the network takes longer than four seconds. Each heart is kept on the phone the first time it is opened. */
var SHELL = "sv-shell-88c1fc73", DATA = "sv-data", WAIT = 4000;
var HEARTS = ["data/h43-57dedc7f.bin", "data/h53-46671fde.bin", "data/h42-9ec3cbb4.bin", "data/h33-cf45fe9b.bin", "data/h54-72bb8529.bin", "data/h32-0c4f2b9b.bin", "data/h5-e4d8cef8.bin"];
var FILES = ["./", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "thumbs/h43.jpg", "thumbs/h53.jpg", "thumbs/h42.jpg", "thumbs/h33.jpg", "thumbs/h54.jpg", "thumbs/h32.jpg", "thumbs/h5.jpg"];

self.addEventListener("install", function (e) {
  /* the page's own files, and the first heart, so the app opens with no signal after one visit */
  var first = caches.open(DATA).then(function (c) { return c.match(HEARTS[0]).then(function (hit) { return hit || c.add(HEARTS[0]); }); }).catch(function () {});
  e.waitUntil(Promise.all([caches.open(SHELL).then(function (c) { return c.addAll(FILES); }), first]).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("sv-shell-") === 0 && k !== SHELL; }).map(function (k) { return caches.delete(k); }));
  }).then(function () {
    /* hearts from an older version are let go */
    return caches.open(DATA).then(function (c) {
      return c.keys().then(function (rs) {
        return Promise.all(rs.filter(function (r) {
          return !HEARTS.some(function (h) { return new URL(r.url).pathname.slice(-h.length) === h; });
        }).map(function (r) { return c.delete(r); }));
      });
    });
  }).then(function () { return self.clients.claim(); }));
});

function page(req) {
  return caches.open(SHELL).then(function (c) {
    return new Promise(function (resolve) {
      var done = false;
      var give = function (r) { if (!done && r) { done = true; resolve(r); } };
      var copy = function (orElse) { return c.match("./").then(function (k) { give(k || orElse); }); };
      var t = setTimeout(function () { copy(null); }, WAIT);
      fetch(req).then(function (r) {
        clearTimeout(t);
        if (r && r.ok) { c.put("./", r.clone()); give(r); } else copy(r);
      }, function () { clearTimeout(t); copy(Response.error()); });
    });
  });
}

function kept(req, name) {
  return caches.open(name).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && r.ok && r.type === "basic") c.put(req, r.clone());
        return r;
      });
      if (hit) { net.catch(function () {}); return hit; }
      return net;
    });
  });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  if (req.url.indexOf(self.registration.scope) !== 0) return;
  var path = new URL(req.url).pathname;
  if (req.mode === "navigate" || /\/(index\.html)?$/.test(path)) { e.respondWith(page(req)); return; }
  e.respondWith(kept(req, /\/data\//.test(path) ? DATA : SHELL));
});
