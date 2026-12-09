/* دكاني — service worker
   يخزّن التطبيق كامل على الجهاز، فيشتغل بدون إنترنت بعد أول فتحة. */
var CACHE = 'dukkani-v66a';
var ASSETS = [
  './',
  './index.html',
  './fonts.css',
  './styles.css',
  './styles.css?v=46',
  './app.js',
  './app.js?v=16',
  './app2.js?v=9',
  './app3.js?v=10',
  './app4.js?v=23',
  './relay.js?v=10',
  './sync.js?v=10',
  './ext.js?v=7',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './barcode.js',
  './scan.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
        return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (r) {
        if (r && r.ok) {
          var copy = r.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
          return r;
        }
        /* رابط فيه كود دكان (/c/<code>/) مش موجود كملف على السيرفر:
           نخدم التطبيق نفسه، وهو بيقرأ الكود من العنوان. */
        return caches.match('./index.html').then(function (hit) { return hit || r; });
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
    );
    return;
  }

  /* الملفات بتتطلب من أي مسار جوه النطاق (زي /c/<code>/app.js)،
     فبنرجّع نسخة الكاش الأصلية بنفس الاسم لو الرابط مختلف. */
  var name = url.pathname.split('/').pop() || 'index.html';
  var canon = new URL('./' + name, self.location).href;
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return caches.match(canon, { ignoreSearch: true }).then(function (hit2) {
        if (hit2) return hit2;
        return fetch(req).then(function (r) {
          if (r && r.status === 200 && r.type === 'basic') {
            var copy = r.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return r;
        });
      });
    })
  );
});
