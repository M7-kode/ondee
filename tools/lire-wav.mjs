// Décode un fichier .wav mono 16 bits : node tools/lire-wav.mjs fichier.wav
import fs from 'node:fs';
import { Receiver } from '../src/modem.js';
const b = fs.readFileSync(process.argv[2]), rate = b.readUInt32LE(24), x = new Float32Array((b.length - 44) / 2);
for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(44 + i * 2) / 32768;
let n = 0; const rx = new Receiver({ sampleRate: rate, onMessage: (m) => { n++; console.log(m); } });
rx.push(x); rx.push(new Float32Array(rate)); if (!n) { console.log('Aucun message.'); process.exitCode = 1; }
