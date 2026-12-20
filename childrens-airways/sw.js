/* Children's airways in 3D, without signal.
   The page itself comes from the network when there is one, so a new version shows at once, and from the phone's copy when there is none
   or when the network takes longer than four seconds.
   Each child's files are kept on the phone the first time they are opened, its CT slices the first time CT is opened on that child:
   they come from the phone's copy after that, refreshed in the background when there is signal. The film is not kept: it streams. */
var SHELL = "ca-shell-1", DATA = "ca-data", KEEP = 700, WAIT = 4000;
var FILES = ["./", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(SHELL).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("ca-shell-") === 0 && k !== SHELL; }).map(function (k) { return caches.delete(k); }));
  }).then(function () {
    /* the chest files moved to data/chest2/ when they gained the great vessels: the phone's copies of the old ones go */
    return caches.open(DATA).then(function (c) {
      return c.keys().then(function (ks) {
        return Promise.all(ks.filter(function (r) { return /\/data\/chest\d+\.js$/.test(new URL(r.url).pathname); }).map(function (r) { return c.delete(r); }));
      });
    });
  }).then(function () { return self.clients.claim(); }));
});

/* the page: the network first; the phone's copy when the network fails, or takes too long and a copy is there */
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

/* a child's files, the icons and the like: the phone's copy at once, refreshed in the background */
function kept(req, name) {
  return caches.open(name).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && r.ok && r.type === "basic") c.put(req, r.clone()).then(function () { if (name === DATA) prune(c); });
        return r;
      });
      if (hit) { net.catch(function () {}); return hit; }
      return net;
    });
  });
}

/* the oldest kept files go first once there are more than KEEP of them (two files to a child, three with its CT slices, and the chest files) */
function prune(c) {
  c.keys().then(function (ks) { for (var i = 0; i < ks.length - KEEP; i++) c.delete(ks[i]); });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  if (req.url.indexOf(self.registration.scope) !== 0) return;
  var path = new URL(req.url).pathname;
  if (req.headers.has("range") || /\.mp4$/i.test(path)) return;
  if (req.mode === "navigate" || /\/(index\.html)?$/.test(path)) { e.respondWith(page(req)); return; }
  e.respondWith(kept(req, /\/data\//.test(path) ? DATA : SHELL));
});
