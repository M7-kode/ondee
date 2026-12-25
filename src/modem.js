// Le modem Ondée : un octet = un chirp (un son qui monte), la valeur de l'octet = sa note de départ.
// Même famille de modulation que LoRa (Chirp Spread Spectrum), mais dans l'air et à 1,8–5,8 kHz.
import { fft } from './fft.js';
import { encodeFrame, decodeHeader, decodeBody, bodyLength, HEADER_LEN } from './frame.js';

export const FC = 3800;          // fréquence centrale (Hz)
export const BW = 4000;          // largeur de bande (Hz)
export const PREAMBLE = 6;       // chirps montants qui annoncent un message
export const SFD = 2;            // chirps descendants : « le message commence maintenant »
export const MODES = {
  vite:  { k: 1, label: 'Vite',  hint: 'moins de 2\u00a0m, au calme' },
  salle: { k: 2, label: 'Salle', hint: 'une salle de classe' },
  amphi: { k: 4, label: 'Amphi', hint: 'grande salle, bruit, écho' },
};
export const symbolSeconds = (k) => (256 * k) / BW;

/** Suite des symboles d'un message : {v: 0..255, down: bool}. Sert au son ET au motif visuel. */
export function symbolsFor(text, channel = 0) {
  const s = [];
  for (let i = 0; i < PREAMBLE; i++) s.push({ v: 0, part: 'preamble' });
  for (let i = 0; i < SFD; i++) s.push({ v: 0, down: true, part: 'sfd' });
  encodeFrame(text, channel).forEach((v, i) => s.push({ v, part: i < HEADER_LEN ? 'header' : 'body' }));
  return s;
}

export function durationFor(text, mode = 'salle') { return symbolsFor(text).length * symbolSeconds(MODES[mode].k); }

/** Texte -> échantillons audio (Float32Array). */
export function modulate(text, { mode = 'salle', sampleRate = 48000, gain = 0.8, channel = 0 } = {}) {
  const T = symbolSeconds(MODES[mode].k), slope = BW / T, syms = symbolsFor(text, channel);
  const total = Math.ceil(syms.length * T * sampleRate), out = new Float32Array(total), dt = 1 / sampleRate;
  for (let i = 0; i < total; i++) {
    const t = i * dt, n = Math.min(syms.length - 1, Math.floor(t / T)), u = t - n * T, { v, down } = syms[n];
    // Phase exacte (cycles) dans le symbole ; après le repli, la fréquence redescend de BW.
    let ph;
    if (down) ph = (BW / 2) * u - 0.5 * slope * u * u;
    else {
      const f0 = -BW / 2 + (v / 256) * BW, tw = T * (1 - v / 256);
      ph = f0 * u + 0.5 * slope * u * u - (u > tw ? BW * (u - tw) : 0);
    }
    out[i] = gain * Math.cos(2 * Math.PI * (ph + ((FC * t) % 1)));
  }
  const fade = Math.floor(0.008 * sampleRate);
  for (let i = 0; i < fade; i++) { const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / fade); out[i] *= g; out[total - 1 - i] *= g; }
  return out;
}

const OS = 4, R = BW * OS;       // bande de base suréchantillonnée 4 fois : 16 kHz
const HALF = 100, SUB = 64;      // demi-longueur du filtre (à 48 kHz) et positions fractionnaires

/** Passe le son en bande de base complexe : on multiplie par e^(-j2πFCt), on filtre, on rééchantillonne. */
export class FrontEnd {
  constructor(sampleRate) {
    this.fs = sampleRate; this.half = Math.round((HALF * sampleRate) / 48000); this.len = 2 * this.half;
    this.h = new Float32Array((SUB + 1) * this.len);
    const fc = (BW / 2 + 150) / sampleRate;
    for (let s = 0; s <= SUB; s++) {
      let sum = 0;
      for (let i = 0; i < this.len; i++) {
        const x = i - this.half + 1 - s / SUB, w = 0.5 + 0.5 * Math.cos((Math.PI * x) / this.half);
        const y = Math.abs(x) >= this.half ? 0 : (x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x)) * w;
        this.h[s * this.len + i] = y; sum += y;
      }
      for (let i = 0; i < this.len; i++) this.h[s * this.len + i] /= sum;
    }
    this.size = 1 << 16; this.mask = this.size - 1;
    this.xr = new Float32Array(this.size); this.xi = new Float32Array(this.size);
    this.nIn = 0; this.nOut = 0;
  }
  push(samples, emit) {
    const { fs, half, len, h, xr, xi, mask } = this, ratio = fs / R;
    for (let i = 0; i < samples.length; i++) {
      const p = (-2 * Math.PI * ((FC * this.nIn) % fs)) / fs, j = this.nIn & mask;
      xr[j] = samples[i] * Math.cos(p); xi[j] = samples[i] * Math.sin(p);
      this.nIn++;
      for (;;) {
        const pos = this.nOut * ratio, c = Math.floor(pos);
        if (c + half >= this.nIn) break;
        const o = Math.round((pos - c) * SUB) * len;
        let a = 0, b = 0;
        for (let q = 0, m = c - half + 1; q < len; q++, m++) { const g = h[o + q]; a += g * xr[m & mask]; b += g * xi[m & mask]; }
        emit(2 * a, 2 * b); this.nOut++;
      }
    }
  }
}

/** Démodulateur d'un mode : fenêtre -> dé-chirp -> FFT -> pic. */
export class Demod {
  constructor(k) {
    this.k = k; this.N = 256 * k; this.T = this.N * OS;
    this.cr = new Float32Array(this.N); this.ci = new Float32Array(this.N);
    for (let n = 0; n < this.N; n++) { const p = 2 * Math.PI * (-0.5 * n + (0.5 * n * n) / this.N); this.cr[n] = Math.cos(p); this.ci[n] = Math.sin(p); }
    this.re = new Float64Array(this.N); this.im = new Float64Array(this.N); this.mag = new Float32Array(this.N);
  }
  spectrum(ring, t0, down) {
    const { N, cr, ci, re, im, mag } = this, { br, bi, mask } = ring, i0 = Math.floor(t0), f = t0 - i0;
    for (let n = 0, i = i0; n < N; n++, i += OS) {
      const a = i & mask, b = (i + 1) & mask, x = br[a] + f * (br[b] - br[a]), y = bi[a] + f * (bi[b] - bi[a]);
      const wr = cr[n], wi = down ? ci[n] : -ci[n];
      re[n] = x * wr - y * wi; im[n] = x * wi + y * wr;
    }
    fft(re, im);
    let e = 0;
    for (let n = 0; n < N; n++) { const m = re[n] * re[n] + im[n] * im[n]; mag[n] = m; e += m; }
    this.energy = e;
    return mag;
  }
  /** Pic global : {bin fractionnaire, quality = part de l'énergie dans le pic}. */
  peak(ring, t0, down) {
    const m = this.spectrum(ring, t0, down), N = this.N; let b = 0;
    for (let n = 1; n < N; n++) if (m[n] > m[b]) b = n;
    return { bin: b + this.frac(b), power: m[b], quality: (m[b] + m[(b + 1) % N] + m[(b + N - 1) % N]) / (this.energy + 1e-20) };
  }
  frac(b) {
    const { mag, N } = this, l = Math.sqrt(mag[(b + N - 1) % N]), c = Math.sqrt(mag[b]), r = Math.sqrt(mag[(b + 1) % N]);
    return r > l ? r / (c + r + 1e-20) : -l / (c + l + 1e-20);
  }
  /** Symbole de données : seule 1 raie sur k est permise, on somme l'énergie autour de chacune. */
  symbol(ring, t0) {
    const m = this.spectrum(ring, t0, false), { N, k } = this; let best = -1, second = -1, v = 0;
    for (let s = 0; s < 256; s++) {
      const c = s * k;
      const e = k === 1 ? m[c] : m[c] + 0.5 * (m[(c + 1) % N] + m[(c + N - 1) % N]);
      if (e > best) { second = best; best = e; v = s; } else if (e > second) second = e;
    }
    const c = v * k, l = m[(c + N - 1) % N], r = m[(c + 1) % N];
    let err = 0;
    if (m[c] >= l && m[c] >= r) err = this.frac(c); else err = r > l ? 1 : -1;
    return { v, trust: best / (second + 1e-20), err: Math.max(-0.5 * k, Math.min(0.5 * k, err)) };
  }
}

const near = (a, b, N) => { let d = Math.abs(a - b) % N; return Math.min(d, N - d); };
const wrap = (x, N) => { x = ((x % N) + N) % N; return x > N / 2 ? x - N : x; };

/** Récepteur en flux continu. `push(samples)` à volonté ; les messages arrivent par `onMessage`. */
export class Receiver {
  constructor({ sampleRate = 48000, modes = ['vite', 'salle', 'amphi'], onMessage = () => {}, onState = () => {} } = {}) {
    this.front = new FrontEnd(sampleRate);
    const size = 1 << 20;
    this.ring = { br: new Float32Array(size), bi: new Float32Array(size), mask: size - 1 };
    this.n = 0; this.onMessage = onMessage; this.onState = onState;
    this.tracks = modes.map((mode) => ({ mode, d: new Demod(MODES[mode].k), next: 0, hist: [], state: 'search' }));
  }
  push(samples) {
    this.front.push(samples, (a, b) => { const j = this.n & this.ring.mask; this.ring.br[j] = a; this.ring.bi[j] = b; this.n++; });
    for (const t of this.tracks) while (this.step(t));
  }
  step(t) {
    const { d } = t, T = d.T, N = d.N, ring = this.ring;
    if (t.next + T + 2 > this.n) return false;

    if (t.state === 'search') {
      const p = d.peak(ring, t.next, false); p.t = t.next;
      t.hist.push(p); if (t.hist.length > 7) t.hist.shift();
      t.next += T / 2;
      // Le préambule se répète à l'identique : le pic retombe au même endroit une fenêtre sur deux.
      const h = t.hist, last = h.length - 1;
      if (last >= 6) {
        const a = [h[last], h[last - 2], h[last - 4], h[last - 6]];
        const same = a.slice(1).every((x) => near(x.bin, a[0].bin, N) < 2.5);
        const q = a.reduce((s, x) => s + x.quality, 0) / 4;
        if (same && q > 10 / N) {  // 10/N : à peine au-dessus d'un pic de bruit pur ; c'est la répétition qui fait foi
          let off = 0; for (const x of a) off += wrap(x.bin - a[0].bin, N); off = a[0].bin + off / 4;
          t.t0 = a[0].t - off * OS; while (t.t0 < a[0].t - T / 2) t.t0 += T;
          t.next = t.t0; t.count = 0; t.down = []; t.state = 'sync'; t.hist = [];
          this.onState({ mode: t.mode, state: 'sync' });
        }
      }
      return true;
    }

    if (t.state === 'sync') {
      const u = d.peak(ring, t.next, false), w = d.peak(ring, t.next, true);
      const isDown = w.power > 1.5 * u.power;
      if (isDown) t.down.push(wrap(w.bin, N)); else if (t.down.length) { this.reset(t, t.next); return true; }
      t.next += T;
      if (t.down.length === SFD) {
        const eps = -(t.down[0] + t.down[1]) / 2;          // retard restant, en échantillons à BW
        if (Math.abs(eps) < 12 * d.k) t.next -= eps * OS;
        t.state = 'header'; t.syms = []; t.trust = []; t.need = HEADER_LEN; t.start = t.next;
      } else if (++t.count > PREAMBLE + 2) this.reset(t, t.next);
      return true;
    }

    const s = d.symbol(ring, t.next);
    t.syms.push(s.v); t.trust.push(s.trust);
    t.next += T - 0.18 * s.err * OS;                        // suit la dérive d'horloge entre les deux téléphones
    if (t.state === 'header' && t.syms.length === HEADER_LEN) {
      const h = decodeHeader(Uint8Array.from(t.syms));
      if (!h) { this.reset(t, t.next); this.onState({ mode: t.mode, state: 'lost' }); return true; }
      t.header = h; t.need = bodyLength(h.length); t.syms = []; t.trust = []; t.state = 'body';
      this.onState({ mode: t.mode, state: 'body', need: t.need, have: 0 });
    } else if (t.state === 'body') {
      this.onState({ mode: t.mode, state: 'body', need: t.need, have: t.syms.length });
      if (t.syms.length === t.need) {
        const r = decodeBody(Uint8Array.from(t.syms), t.header.length, t.trust);
        this.reset(t, t.next);
        if (r) this.onMessage({ ...r, mode: t.mode, channel: t.header.channel, symbols: t.need });
        else this.onState({ mode: t.mode, state: 'lost' });
      }
    }
    return true;
  }
  reset(t, next) { t.state = 'search'; t.hist = []; t.next = next; }
}
