// Fabrique un enregistrement réaliste (écho + bruit) pour tester l'app sans micro.
// node tools/faux-micro.mjs "message" salle amphi 3 sortie.wav   (mode, pièce, SNR en dB)
import fs from 'node:fs';
import { modulate } from '../src/modem.js';
import { ROOMS, rng, transmit } from '../bench/channel.js';
const [text, mode = 'salle', room = 'classe', snr = '3', out = 'test.wav'] = process.argv.slice(2), rate = 48000;
const y = transmit(modulate(text, { mode, sampleRate: rate }), { room: ROOMS[room], snr: +snr, fs: rate, r: rng(7), lead: 2, tail: 3 });
let m = 0; for (const v of y) m = Math.max(m, Math.abs(v));
const b = Buffer.alloc(44 + y.length * 2);
b.write('RIFF', 0); b.writeUInt32LE(36 + y.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(y.length * 2, 40);
y.forEach((v, i) => b.writeInt16LE(Math.round((v / m) * 26000), 44 + i * 2));
fs.writeFileSync(out, b); console.log(`${out} : ${(y.length / rate).toFixed(1)} s`);
