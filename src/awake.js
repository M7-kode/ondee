// Garde l'écran allumé tant qu'Ondée écoute ou émet : un écran verrouillé coupe le micro.
// `needed` dit si on en a besoin maintenant ; appelle la fonction renvoyée à chaque changement.
export function keepAwake(needed, nav = navigator, doc = document) {
  let lock = null, asking = false;
  async function sync() {
    if (!nav.wakeLock || asking) return; // vieux navigateur, ou demande déjà en cours
    if (!needed()) { const l = lock; lock = null; await l?.release().catch(() => {}); return; }
    if (lock || doc.hidden) return;
    asking = true;
    try {
      const l = await nav.wakeLock.request('screen');
      lock = l;
      l.addEventListener('release', () => { if (lock === l) lock = null; });
    } catch { /* refusé, par exemple en économie d'énergie : l'app marche quand même */ }
    asking = false;
    if (!needed()) await sync(); // arrêté pendant la demande
  }
  // Le navigateur retire le verrou quand on quitte la page : on le redemande au retour.
  doc.addEventListener('visibilitychange', sync);
  return sync;
}
