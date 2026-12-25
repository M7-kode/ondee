// Ondée fonctionne sans internet : tout est mis en cache à la première visite.
const CACHE = 'ondee-1';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'src/app.js', 'src/modem.js', 'src/frame.js', 'src/rs.js', 'src/fft.js', 'src/pattern.js', 'src/worklet.js', 'fonts/mona-sans.woff2', 'fonts/commit-mono.woff2', 'icons/icone.svg', 'icons/logo-nuage.svg', 'icons/icone-192.png', 'icons/icone-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => { if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? fetch(e.request))); });
