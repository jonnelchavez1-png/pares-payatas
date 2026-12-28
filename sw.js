/* Service worker: saves the whole app on the device so it opens with no internet.
   All files are saved together under one version name, so old and new files never get mixed.
   WHEN YOU CHANGE ANY APP FILE: change VERSION below (and add new files to SHELL). The tests check this list. */
const VERSION = 'pares-payatas-3.28.0';
const SHELL = [
  './', 'index.html', 'privacy.html', 'manifest.webmanifest', 'css/doc.css',
  'css/style.css', 'css/app.css', 'fonts/jakarta-latin.woff2', 'fonts/jakarta-latin-ext.woff2', 'css/paper-58.css', 'css/paper-80.css', 'css/paper-a4.css',
  'js/app.js', 'js/net.js', 'js/notify.js', 'js/peek.js', 'js/backup.js', 'js/backupflow.js', 'js/bio.js', 'js/look.js', 'js/plan.js', 'js/goal.js', 'js/shop.js', 'js/guide.js', 'js/charts.js', 'js/compare.js', 'js/csv.js', 'js/dashboard.js', 'js/dates.js', 'js/zip.js', 'js/monthexport.js', 'js/dayreport.js', 'js/db.js', 'js/done.js', 'js/escpos.js', 'js/expenses.js', 'js/foods.js', 'js/gastos.js', 'js/help.js', 'js/home.js', 'js/icons.js', 'js/install.js', 'js/kaha.js', 'js/keypad.js', 'js/menu.js', 'js/money.js', 'js/mode.js', 'js/orders.js', 'js/pay.js', 'js/period.js', 'js/photo.js', 'js/pin.js', 'js/print.js', 'js/printer-card.js', 'js/printer-connection.js', 'js/product-images.js', 'js/qr.js', 'js/reason.js', 'js/receive.js', 'js/records.js', 'js/refund.js', 'js/reportnav.js', 'js/sales.js', 'js/sell.js', 'js/sellnav.js', 'js/settings.js', 'js/stats.js', 'js/text-en.js', 'js/text-taglish.js', 'js/text.js', 'js/ui.js', 'js/utang.js',
  'img/products/bagnet.jpg', 'img/products/bangsilog.jpg', 'img/products/beef-classic-pares.jpg', 'img/products/beef-mami-payatas.jpg', 'img/products/beef-mami.jpg', 'img/products/beef-pares.jpg', 'img/products/beef-pata-bulalo.jpg', 'img/products/bone-marrow.jpg', 'img/products/bottled-softdrink.jpg', 'img/products/bottled-water.jpg', 'img/products/bulalo.jpg', 'img/products/chicharon-bulaklak.jpg', 'img/products/chicksilog.jpg', 'img/products/chili-garlic.jpg', 'img/products/extra-sabaw.jpg', 'img/products/garlic-buttered-shrimp.jpg', 'img/products/goto.jpg', 'img/products/gulaman.jpg', 'img/products/hotsilog.jpg', 'img/products/iced-tea.jpg', 'img/products/itlog.jpg', 'img/products/juice.jpg', 'img/products/kanin.jpg', 'img/products/lechon-kawali.jpg', 'img/products/lugaw.jpg', 'img/products/lumpiang-toge.jpg', 'img/products/pares-con-lechon.jpg', 'img/products/pares-mami.jpg', 'img/products/pares-overload.jpg', 'img/products/porksilog.jpg', 'img/products/sinangag.jpg', 'img/products/siomai.jpg', 'img/products/sizzling-burger-steak.jpg', 'img/products/sizzling-fried-chicken.jpg', 'img/products/sizzling-hotdog.jpg', 'img/products/sizzling-hungarian-sausage.jpg', 'img/products/sizzling-kare-kare.jpg', 'img/products/sizzling-liempo.jpg', 'img/products/sizzling-pares-fried-chicken.jpg', 'img/products/sizzling-pares.jpg', 'img/products/sizzling-pork-chop.jpg', 'img/products/sizzling-salmon-belly.jpg', 'img/products/sizzling-sisig.jpg', 'img/products/softdrink-mismo.jpg', 'img/products/special-pancit-guisado.jpg', 'img/products/takeout-container.jpg', 'img/products/tapsilog.jpg', 'img/products/tokwat-baboy.jpg', 'img/products/tosilog.jpg',
  'img/logo.jpg', 'img/background.webp', 'img/sample-qr.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-64.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // cache: 'reload' = always fetch fresh copies, never the browser's older saved ones
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') return (await cache.match('index.html')) || fetch(req);
    try { return await fetch(req); } catch { return new Response('', { status: 504 }); }
  })());
});
