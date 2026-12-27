// Keeps Clink working without a connection.
//
// The app's own files come from the network whenever it answers quickly, so a new version shows up at once.
// Everything in vendor/ is large and never changes under the same name, so it is kept after the first download.
// All of this user's GitHub Pages sites share one storage, so only caches that start with "clink-" are touched.

const APP = 'clink-app-1';
const VENDOR = 'clink-vendor-1'; // raise the number after replacing a file in vendor/
const PATIENCE = 2500; // milliseconds before a slow network loses to the saved copy

// Saved on the first visit. tests/offline.test.js checks that nothing is missing.
const FILES = [
  './', 'manifest.webmanifest',
  'css/base.css', 'css/screens.css', 'css/sheets.css',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon.svg',
  'img/sample-receipt.jpg',
  'js/app.js', 'js/bill.js', 'js/context.js', 'js/feel.js', 'js/i18n.js', 'js/light.js', 'js/money.js', 'js/ms.js', 'js/qr.js', 'js/share.js', 'js/store.js',
  'js/glass/cloth.js', 'js/glass/gl.js', 'js/glass/ink.js', 'js/glass/shaders.js', 'js/glass/spring.js', 'js/glass/stage.js', 'js/glass/tumbler.js', 'js/glass/world.js',
  'js/scan/dishes.js', 'js/scan/edges.js', 'js/scan/facts.js', 'js/scan/numbers.js', 'js/scan/ocr.js', 'js/scan/reader.js',
  'js/scan/receipt.js', 'js/scan/rows.js', 'js/scan/sums.js', 'js/scan/words.js', 'js/scan/worker.js',
  'js/screens/camera.js', 'js/screens/check.js', 'js/screens/home.js', 'js/screens/people.js', 'js/screens/pour.js', 'js/screens/read.js', 'js/screens/settle.js',
  'js/ui/beam.js', 'js/ui/dom.js', 'js/ui/head.js', 'js/ui/move.js', 'js/ui/paper.js', 'js/ui/roll.js', 'js/ui/sheet.js', 'js/ui/straw.js', 'js/ui/toast.js',
];
const FONTS = ['vendor/fonts/google-sans-flex.woff2', 'vendor/fonts/red-hat-mono.woff2'];

const save = async (name, files) => (await caches.open(name)).addAll(files);

self.addEventListener('install', (event) => {
  event.waitUntil(Promise.all([
    save(APP, FILES.map((file) => new Request(file, { cache: 'no-cache' }))),
    save(VENDOR, FONTS),
  ]).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('clink-') && name !== APP && name !== VENDOR).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function kept(request) {
  const cache = await caches.open(VENDOR);
  const saved = await cache.match(request);
  if (saved) return saved;
  const answer = await fetch(request);
  if (answer.status === 200) await cache.put(request, answer.clone()).catch(() => {}); // the phone may be full
  return answer;
}

// After one slow answer, saved copies are used straight away for a while instead of waiting for every file.
let slowUntil = 0;

async function fresh(event) {
  const { request } = event;
  const cache = await caches.open(APP);
  const saved = await cache.match(request, { ignoreSearch: true });
  // Asks the server every time. Otherwise the phone may reuse a recent copy, and GitHub Pages allows that for ten minutes.
  const update = fetch(request, { cache: 'no-cache' }).then(async (answer) => {
    if (answer.status === 200) await cache.put(request, answer.clone()).catch(() => {});
    return answer;
  });
  if (!saved) return update;
  event.waitUntil(update.catch(() => {}));
  if (Date.now() < slowUntil) return saved;
  const answer = await Promise.race([
    update.catch(() => null),
    new Promise((resolve) => { setTimeout(resolve, PATIENCE, null); }),
  ]);
  if (answer?.ok) return answer;
  slowUntil = Date.now() + 10000;
  return saved;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  const path = pathname.slice(new URL(self.registration.scope).pathname.length);
  event.respondWith(path.startsWith('vendor/') ? kept(request) : fresh(event));
});
