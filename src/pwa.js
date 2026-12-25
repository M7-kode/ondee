// Installation sur l'écran d'accueil et mises à jour.
const $ = (id) => document.getElementById(id);
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/* ---------- Installer ---------- */
let prompt = null; // Chrome et Edge nous confient leur fenêtre d'installation ; Safari n'en a pas.
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; $('install').hidden = false; });
addEventListener('appinstalled', () => { prompt = null; $('install').hidden = true; });
$('install').addEventListener('click', async () => {
  const p = prompt; if (!p) return;
  prompt = null; $('install').hidden = true; // l'événement ne sert qu'une fois
  await p.prompt();
});
if (ios && !installed) $('install-ios').hidden = false;

/* ---------- Mettre à jour ---------- */
function offer(worker) {
  $('update').hidden = false;
  $('update-go').onclick = () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    worker.postMessage('activate');
  };
}
async function register() {
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const hasOld = () => navigator.serviceWorker.controller; // sans ancienne version, c'est une première visite
  if (reg.waiting && hasOld()) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w.addEventListener('statechange', () => { if (w.state === 'installed' && hasOld()) offer(w); });
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
}
// En local, pas de cache : tes modifications s'affichent tout de suite (ajoute ?pwa à l'adresse pour tester le hors-ligne).
const local = ['localhost', '127.0.0.1'].includes(location.hostname) && !location.search.includes('pwa');
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !local) register().catch(() => {});
