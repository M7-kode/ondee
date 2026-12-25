// La trame Ondée : comment un texte devient une suite d'octets protégés.
//   en-tête : [version<<4 | canal] [longueur]            + 4 octets de parité  = 6 octets
//   corps   : [texte UTF-8] [CRC-16]                     + parité variable
import { rsEncode, rsDecode } from './rs.js';

export const VERSION = 1;
export const MAX_BYTES = 140;
export const HEADER_LEN = 6;
const HEADER_PARITY = 4;

export function crc16(bytes) {
  let c = 0xffff;
  for (const b of bytes) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return c;
}

/** Nombre d'octets de parité pour un corps de n octets (texte + CRC). */
export const parityFor = (n) => 2 * Math.ceil(n * 0.25) + 4;

export const bodyLength = (textBytes) => { const n = textBytes + 2; return n + parityFor(n); };

export function encodeFrame(text, channel = 0) {
  const data = new TextEncoder().encode(text);
  if (!data.length) throw new RangeError('Message vide');
  if (data.length > MAX_BYTES) throw new RangeError(`Message trop long : ${data.length} octets, ${MAX_BYTES} maximum`);
  const header = rsEncode(Uint8Array.of((VERSION << 4) | (channel & 15), data.length), HEADER_PARITY);
  const body = new Uint8Array(data.length + 2);
  body.set(data);
  const c = crc16(data);
  body[data.length] = c >> 8; body[data.length + 1] = c & 255;
  const coded = rsEncode(body, parityFor(body.length));
  const out = new Uint8Array(header.length + coded.length);
  out.set(header); out.set(coded, header.length);
  return out;
}

export function decodeHeader(bytes) {
  const r = rsDecode(bytes, HEADER_PARITY);
  if (!r) return null;
  const version = r.data[0] >> 4, channel = r.data[0] & 15, length = r.data[1];
  if (version !== VERSION || length < 1 || length > MAX_BYTES) return null;
  return { version, channel, length };
}

/** Décode le corps ; `trust[i]` = confiance du i-ième symbole (petit = douteux). */
export function decodeBody(bytes, length, trust = null) {
  const np = parityFor(length + 2);
  const order = trust ? [...trust.keys()].sort((a, b) => trust[a] - trust[b]) : [];
  // D'abord sans aide, puis en effaçant de plus en plus de symboles douteux.
  for (let e = 0; e <= (trust ? np - 2 : 0); e += 2) {
    const r = rsDecode(bytes, np, order.slice(0, e));
    if (!r) continue;
    const text = r.data.subarray(0, length), c = (r.data[length] << 8) | r.data[length + 1];
    if (crc16(text) !== c) continue;
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(text), fixed: r.fixed, erased: e }; } catch { /* suite */ }
  }
  return null;
}
