// Vérification du simulateur : sans écho ni défaut de haut-parleur, le taux d'erreur mesuré
// doit suivre la formule exacte de la détection non cohérente de 256 signaux orthogonaux.
// Usage : node bench/theorie.js [octets par point]
import { FrontEnd, Demod, BW, FC, symbolSeconds } from '../src/modem.js';
import { rng } from './channel.js';
const COUNT = Number(process.argv[2] ?? 6000), FS = 16000, M = 256;

/** Pe = 1 - ∫ x·e^(-(x²+2G)/2)·I0(x√(2G))·(1-e^(-x²/2))^(M-1) dx, avec G = Es/N0. */
function theory(G) {
  const a = Math.sqrt(2 * G), i0e = (z) => { // I0(z)·e^(-z), Abramowitz & Stegun 9.8
    if (z < 3.75) { const t = (z / 3.75) ** 2; return Math.exp(-z) * (1 + t * (3.5156229 + t * (3.0899424 + t * (1.2067492 + t * (0.2659732 + t * (0.0360768 + t * 0.0045813)))))); }
    const t = 3.75 / z; return (0.39894228 + t * (0.01328592 + t * (0.00225319 + t * (-0.00157565 + t * (0.00916281 + t * (-0.02057706 + t * (0.02635537 + t * (-0.01647633 + t * 0.00392377)))))))) / Math.sqrt(z); };
  let s = 0; const h = 0.002;
  for (let x = h / 2; x < a + 12; x += h) s += x * Math.exp(-((x - a) ** 2) / 2) * i0e(x * a) * (1 - Math.exp(-(x * x) / 2)) ** (M - 1) * h;
  return 1 - s;
}
function measure(k, snr, seed) {
  const r = rng(seed), L = symbolSeconds(k) * FS, d = new Demod(k); let bad = 0;
  for (let done = 0; done < COUNT; done += 100) {
    const v = Array.from({ length: 100 }, () => Math.floor(r.u() * M)), sigma = Math.sqrt((0.5 * 10 ** (-snr / 10)) / (BW / (FS / 2))), y = new Float32Array(100 * L + 400);
    for (let s = 0, ph = 0; s < 100; s++) for (let i = 0; i < L; i++) { let f = -BW / 2 + (v[s] / M) * BW + (BW * (i + 0.5)) / L; if (f >= BW / 2) f -= BW; y[s * L + i] = Math.cos(2 * Math.PI * ph); ph += (FC + f) / FS; }
    for (let i = 0; i < y.length; i++) y[i] += sigma * r.g();
    const size = 1 << Math.ceil(Math.log2(y.length)), ring = { br: new Float32Array(size), bi: new Float32Array(size), mask: size - 1 }; let n = 0;
    new FrontEnd(FS).push(y, (a, b) => { ring.br[n] = a; ring.bi[n++] = b; });
    for (let s = 1; s < 100; s++) if (d.symbol(ring, s * L).v !== v[s]) bad++;
  }
  return bad / (COUNT * 0.99);
}
const out = [];
for (const k of [1, 2, 4]) for (let snr = -24; snr <= -9; snr += 1.5) {
  const t = theory(10 ** (snr / 10) * 256 * k); if (t > 0.97 || t < 1e-3) continue;
  out.push({ k, snr, theorie: +t.toFixed(4), mesure: +measure(k, snr, 1000 * k + snr * 10 + 500).toFixed(4) });
}
console.log(JSON.stringify(out));
