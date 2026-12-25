// Ondée fonctionne sans internet : tout est mis en cache à la première visite.
// `npm run build` remplace « dev » par une empreinte des fichiers : une nouvelle version = un nouveau cache.
const VERSION = 'dev';
const CACHE = `ondee-${VERSION}`;
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'src/app.js', 'src/pwa.js', 'src/awake.js', 'src/modem.js', 'src/frame.js', 'src/rs.js', 'src/fft.js', 'src/pattern.js', 'src/worklet.js', 'fonts/mona-sans.woff2', 'fonts/commit-mono.woff2', 'icons/icone.svg', 'icons/logo-nuage.svg', 'icons/icone-180.png', 'icons/icone-192.png', 'icons/icone-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
// La nouvelle version attend l'accord de la personne, pour ne jamais couper une écoute en cours.
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('ondee-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});
