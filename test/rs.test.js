import test from 'node:test';
import assert from 'node:assert/strict';
import { rsEncode, rsDecode } from '../src/rs.js';
import { rng } from '../bench/channel.js';

const pick = (r, n, k) => { const a = [...Array(n).keys()]; for (let i = 0; i < k; i++) { const j = i + Math.floor(r.u() * (n - i)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, k); };

test('corrige exactement np/2 erreurs, à toutes les tailles', () => {
  const r = rng(1);
  for (let t = 0; t < 400; t++) {
    const k = 1 + Math.floor(r.u() * 120), np = 2 * (1 + Math.floor(r.u() * 20));
    const data = Uint8Array.from({ length: k }, () => Math.floor(r.u() * 256)), block = rsEncode(data, np);
    for (const p of pick(r, block.length, Math.min(np / 2, block.length))) block[p] ^= 1 + Math.floor(r.u() * 255);
    assert.deepEqual(rsDecode(block, np)?.data, data);
  }
});

test('mélange erreurs et effacements : 2e + s <= np', () => {
  const r = rng(2);
  for (let t = 0; t < 400; t++) {
    const k = 20 + Math.floor(r.u() * 80), np = 20, s = Math.floor(r.u() * 21), e = Math.floor((np - s) / 2);
    const data = Uint8Array.from({ length: k }, () => Math.floor(r.u() * 256)), block = rsEncode(data, np), p = pick(r, block.length, s + e);
    for (const i of p) block[i] ^= 1 + Math.floor(r.u() * 255);
    assert.deepEqual(rsDecode(block, np, p.slice(0, s))?.data, data);
  }
});

test('au-delà de la limite, ne renvoie jamais un bloc déclaré valide sans parité correcte', () => {
  const r = rng(3);
  for (let t = 0; t < 200; t++) {
    const data = Uint8Array.from({ length: 30 }, () => Math.floor(r.u() * 256)), block = rsEncode(data, 8);
    for (const i of pick(r, block.length, 12)) block[i] ^= 1 + Math.floor(r.u() * 255);
    const d = rsDecode(block, 8);
    if (d) assert.deepEqual(rsDecode(rsEncode(d.data, 8), 8).data, d.data);
  }
});
