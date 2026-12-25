import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
const root = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
const sw = read('sw.js');

test('hors ligne : tous les modules de src/ sont en cache', () => {
  for (const f of readdirSync(new URL('src/', root))) assert.ok(sw.includes(`'src/${f}'`), `src/${f} manque dans sw.js`);
});
test('le build peut remplacer la version du cache', () => assert.ok(sw.includes("VERSION = 'dev'")));
test('manifest : icônes et captures existent, avec les bonnes dimensions', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  for (const i of [...m.icons, ...m.screenshots]) {
    assert.ok(existsSync(new URL(i.src, root)), i.src);
    const b = readFileSync(new URL(i.src, root)); // PNG : largeur et hauteur aux octets 16 et 20
    assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, i.sizes, i.src);
  }
});
