/* Karty na stół — działanie bez internetu. Zmień CACHE przy każdym wydaniu. */
const CACHE = 'karty-0.12.1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/engine.js', 'js/ai.js', 'js/match.js', 'js/store.js', 'js/tysiac.js', 'js/tysiac-ai.js', 'js/makao.js', 'js/makao-ai.js', 'js/pasjans.js',
  'js/ui.js', 'js/tysiac-ui.js', 'js/makao-ui.js', 'js/pasjans-ui.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
