import test from 'node:test';
import assert from 'node:assert/strict';
import { modulate, Receiver, MODES, symbolsFor, durationFor } from '../src/modem.js';
import { encodeFrame, MAX_BYTES } from '../src/frame.js';
import { ROOMS, rng, transmit } from '../bench/channel.js';

function listen(audio, sampleRate, chunk = 1024) {
  const got = [], rx = new Receiver({ sampleRate, onMessage: (m) => got.push(m) });
  for (let i = 0; i < audio.length; i += chunk) rx.push(audio.subarray(i, i + chunk));
  return got;
}
function pad(x, fs, before = 0.5, after = 0.6) { const y = new Float32Array(x.length + Math.floor((before + after) * fs)); y.set(x, Math.floor(before * fs)); return y; }

for (const mode of Object.keys(MODES)) for (const sampleRate of [48000, 44100])
  test(`aller-retour sans bruit : ${mode}, ${sampleRate} Hz`, () => {
    const text = 'Rendez-vous à 14 h, salle 12 → https://example.org/é?x=1 ☂';
    const got = listen(pad(modulate(text, { mode, sampleRate }), sampleRate), sampleRate);
    assert.equal(got.length, 1); assert.equal(got[0].text, text); assert.equal(got[0].mode, mode);
  });

test('le découpage du flux audio ne change rien', () => {
  const x = pad(modulate('bloc', { mode: 'vite' }), 48000);
  for (const chunk of [1, 128, 4096, 1e6]) assert.equal(listen(x, 48000, chunk)[0]?.text, 'bloc');
});

test('message le plus long, et refus au-delà', () => {
  const text = 'é'.repeat(MAX_BYTES / 2);
  assert.equal(listen(pad(modulate(text, { mode: 'vite', sampleRate: 16000 }), 16000), 16000)[0]?.text, text);
  assert.throws(() => encodeFrame(text + 'a'), RangeError);
  assert.throws(() => encodeFrame(''), RangeError);
});

test('deux messages à la suite', () => {
  const a = pad(modulate('un', { mode: 'vite' }), 48000), b = pad(modulate('deux', { mode: 'salle' }), 48000), x = new Float32Array(a.length + b.length);
  x.set(a); x.set(b, a.length);
  assert.deepEqual(listen(x, 48000).map((m) => m.text), ['un', 'deux']);
});

test('horloges décalées de 200 ppm sur le message le plus long', () => {
  const text = 'x'.repeat(MAX_BYTES), fs = 16000;
  for (const ppm of [-200e-6, 200e-6]) assert.equal(listen(pad(modulate(text, { mode: 'vite', sampleRate: fs * (1 + ppm) }), fs), fs)[0]?.text, text);
});

test('salle de classe, bruit aussi fort que le signal', () => {
  const fs = 16000; let ok = 0;
  for (let s = 0; s < 10; s++) ok += listen(transmit(modulate('https://example.org/algo-td3', { mode: 'salle', sampleRate: fs }), { room: ROOMS.classe, snr: 0, fs, r: rng(s + 50) }), fs)[0]?.text === 'https://example.org/algo-td3';
  assert.ok(ok >= 9, `${ok}/10`);
});

test('cinq minutes de bruit : aucun faux message', () => {
  const r = rng(9), fs = 16000, x = new Float32Array(300 * fs); for (let i = 0; i < x.length; i++) x[i] = 0.2 * r.g();
  assert.equal(listen(x, fs).length, 0);
});

test('la durée annoncée est la durée réelle', () => {
  const x = modulate('abc', { mode: 'salle' });
  assert.ok(Math.abs(x.length / 48000 - durationFor('abc', 'salle')) < 0.001);
  assert.equal(symbolsFor('abc').length, 6 + 2 + 6 + (5 + 8));
});
