import test from 'node:test';
import assert from 'node:assert/strict';
import { keepAwake } from '../src/awake.js';

function setup({ refuse = false } = {}) {
  const s = { on: false, held: 0, asked: 0, locks: [] }, doc = new EventTarget(); doc.hidden = false;
  const nav = { wakeLock: { async request() {
    s.asked++; await null; if (refuse) throw new Error('refusé');
    const l = new EventTarget(); let live = true; s.held++;
    l.release = async () => { if (live) { live = false; s.held--; l.dispatchEvent(new Event('release')); } };
    s.locks.push(l); return l;
  } } };
  return { s, doc, sync: keepAwake(() => s.on, nav, doc) };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

test('écran gardé allumé seulement pendant l’activité', async () => {
  const { s, sync } = setup();
  await sync(); assert.equal(s.held, 0);
  s.on = true; await sync(); await sync(); assert.equal(s.held, 1); assert.equal(s.asked, 1);
  s.on = false; await sync(); assert.equal(s.held, 0);
});
test('arrêt pendant la demande : le verrou est rendu', async () => {
  const { s, sync } = setup();
  s.on = true; const p = sync(); s.on = false; sync(); await p; assert.equal(s.held, 0);
});
test('retour sur la page : le verrou est repris', async () => {
  const { s, doc, sync } = setup();
  s.on = true; await sync();
  doc.hidden = true; await s.locks[0].release(); doc.dispatchEvent(new Event('visibilitychange')); await settle(); assert.equal(s.held, 0);
  doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange')); await settle(); assert.equal(s.held, 1);
});
test('verrou refusé ou absent : aucune erreur', async () => {
  const { s, sync } = setup({ refuse: true }); s.on = true; await sync(); await sync(); assert.equal(s.held, 0);
  await keepAwake(() => true, {}, new EventTarget())();
});
