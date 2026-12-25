// Simulateur de salle : haut-parleur, écho, bruit, horloges décalées.
import { fft } from '../src/fft.js';
import { BW } from '../src/modem.js';

export function rng(seed) { // mulberry32 : tirages reproductibles
  const u = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const g = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  return { u, g };
}

// rt60 : durée de réverbération (s). drr : rapport son direct / réverbéré (dB).
export const ROOMS = {
  proche: { label: 'Téléphones proches', rt60: 0.4, drr: 6 },
  classe: { label: 'Salle de classe', rt60: 0.7, drr: 0 },
  amphi:  { label: 'Amphi', rt60: 1.6, drr: -6 },
};

/** Réponse impulsionnelle : un son direct, puis un bruit gaussien qui décroît (modèle de Polack). */
export function impulse({ rt60, drr }, fs, r) {
  const n = Math.floor(rt60 * 0.6 * fs), h = new Float64Array(n), gap = Math.floor(0.002 * fs); let e = 0;
  for (let i = gap; i < n; i++) { h[i] = r.g() * Math.exp((-6.9078 * i) / (rt60 * fs)); e += h[i] * h[i]; }
  const g = Math.sqrt(10 ** (-drr / 10) / e);
  for (let i = 0; i < n; i++) h[i] *= g;
  h[0] = 1;
  return h;
}

export function transmit(x, { room, snr, fs, r, ripple = 6, lead = 0.4, tail = 0.4 }) {
  const h = impulse(room, fs, r), a = Math.floor(lead * fs * (0.5 + r.u())), len = a + x.length + h.length + Math.floor(tail * fs);
  let n = 4096; while (n < 3 * h.length) n <<= 1;
  const pad = 256, step = n - h.length - 2 * pad, hr = new Float64Array(n), hi = new Float64Array(n);
  hr.set(h); fft(hr, hi);
  // Haut-parleur et micro de téléphone : réponse irrégulière, ± ripple dB, un point tous les 250 Hz.
  const pts = Array.from({ length: Math.ceil(fs / 2 / 250) + 2 }, () => Math.max(-2, Math.min(2, r.g())) * ripple / 2);
  for (let i = 0; i < n; i++) {
    const p = (Math.min(i, n - i) / n) * fs / 250, j = Math.floor(p), g = 10 ** ((pts[j] + (p - j) * (pts[j + 1] - pts[j])) / 20) / n;
    hr[i] *= g; hi[i] *= g;
  }
  // Convolution par blocs ; deux blocs réels à la fois (partie réelle, partie imaginaire).
  const y = new Float32Array(len), re = new Float64Array(n), im = new Float64Array(n);
  for (let o = 0; o < x.length; o += 2 * step) {
    re.fill(0); im.fill(0);
    re.set(x.subarray(o, o + step), pad); if (o + step < x.length) im.set(x.subarray(o + step, o + 2 * step), pad);
    fft(re, im);
    for (let i = 0; i < n; i++) { const u = re[i] * hr[i] - im[i] * hi[i], v = re[i] * hi[i] + im[i] * hr[i]; re[i] = u; im[i] = -v; }
    fft(re, im);
    for (let i = 0, p = a + o - pad; i < n; i++, p++) { if (p >= 0 && p < len) y[p] += re[i]; if (p + step >= 0 && p + step < len) y[p + step] -= im[i]; }
  }
  let e = 0; for (let i = a; i < a + x.length; i++) e += y[i] * y[i];
  // SNR défini dans la bande utile de 4 kHz.
  const sigma = Math.sqrt(((e / x.length) * 10 ** (-snr / 10)) / (BW / (fs / 2)));
  for (let i = 0; i < len; i++) y[i] += sigma * r.g();
  y.start = a;
  return y;
}
