// Mesures en simulation. Usage : node bench/bench.js [essais] > bench/resultats.json
import { modulate, Receiver, FrontEnd, Demod, MODES, BW, FC, symbolSeconds } from '../src/modem.js';
import { ROOMS, rng, transmit } from './channel.js';

const TRIALS = Number(process.argv[2] ?? 100), FS = 16000;
const TEXT = 'https://example.org/algo-td3'; // 29 octets : un lien de cours
const out = { trials: TRIALS, text: TEXT, packet: [], symbol: [] };

function packet(mode, room, snr, seed) {
  const r = rng(seed), ppm = (r.u() * 2 - 1) * 100e-6;
  const x = modulate(TEXT, { mode, sampleRate: FS * (1 + ppm) });
  const y = transmit(x, { room, snr, fs: FS, r });
  let ok = false, fixed = 0, wrong = 0;
  const rx = new Receiver({ sampleRate: FS, onMessage: (m) => { if (m.text === TEXT) { ok = true; fixed = m.fixed; } else wrong++; } });
  for (let i = 0; i < y.length; i += 512) rx.push(y.subarray(i, i + 512));
  return { ok, fixed, wrong };
}

// Comparaison à synchro parfaite : chirp contre note fixe (FSK). Même durée, même bande,
// même puissance, même récepteur ; seule la forme du symbole change.
function symbols(kind, k, room, snr, seed, count = 60) {
  const r = rng(seed), L = Math.round(symbolSeconds(k) * FS), v = Array.from({ length: count }, () => Math.floor(r.u() * 256));
  const x = new Float32Array(L * count);
  for (let s = 0, ph = 0; s < count; s++) for (let i = 0; i < L; i++) {
    let f = -BW / 2 + (v[s] / 256) * BW;
    if (kind === 'chirp') { f += (BW * (i + 0.5)) / L; if (f >= BW / 2) f -= BW; }
    x[s * L + i] = 0.8 * Math.cos(2 * Math.PI * ph); ph += (FC + f) / FS;
  }
  const y = transmit(x, { room, snr, fs: FS, r }), size = 1 << Math.ceil(Math.log2(y.length + 8));
  const ring = { br: new Float32Array(size), bi: new Float32Array(size), mask: size - 1 }; let n = 0;
  new FrontEnd(FS).push(y, (a, b) => { ring.br[n] = a; ring.bi[n++] = b; });
  const d = new Demod(k);
  if (kind === 'note') for (let i = 0; i < d.N; i++) { d.cr[i] = Math.cos(Math.PI * i); d.ci[i] = 0; }
  let bad = 0;
  for (let s = 0; s < count; s++) if (d.symbol(ring, y.start + s * L).v !== v[s]) bad++;
  return bad / count;
}

const only = process.argv[3];
let seed = only ? 1e5 * (2 + Object.keys(ROOMS).indexOf(only)) : 1;
// Une salle par processus : node bench/bench.js 100 classe

for (const [rk, room] of Object.entries(ROOMS)) {
  if (only && rk !== only) continue;
  for (const mode of Object.keys(MODES)) for (let snr = -21; snr <= 9; snr += 3) {
    let ok = 0, fixed = 0, wrong = 0;
    for (let i = 0; i < TRIALS; i++) { const p = packet(mode, room, snr, seed++); ok += p.ok; fixed += p.fixed; wrong += p.wrong; }
    out.packet.push({ room: rk, mode, snr, rate: ok / TRIALS, fixed: ok ? fixed / ok : null, wrong });
  }
  for (const kind of ['chirp', 'note']) for (let snr = -18; snr <= 9; snr += 3) {
    let e = 0; const M = Math.max(10, TRIALS / 2);
    for (let i = 0; i < M; i++) e += symbols(kind, 2, room, snr, 1e6 + i + (snr + 30) * 1000);
    out.symbol.push({ room: rk, kind, snr, ser: e / M });
  }
  process.stderr.write(rk + ' terminé\n');
}
// Jusqu'où tient-on quand l'écho domine ? Réverbération d'amphi, bruit modéré (SNR 3 dB).
if (!only || only === 'echo') { out.echo = []; for (const mode of Object.keys(MODES)) for (let drr = 0; drr >= -21; drr -= 3) {
  let ok = 0; for (let i = 0; i < TRIALS; i++) ok += packet(mode, { rt60: 1.6, drr }, 3, seed++).ok;
  out.echo.push({ mode, drr, rate: ok / TRIALS });
} }
console.log(JSON.stringify(out, null, 1));
