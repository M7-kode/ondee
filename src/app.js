import { modulate, Receiver, MODES, symbolsFor, durationFor, symbolSeconds } from './modem.js';
import { MAX_BYTES } from './frame.js';
import { strokes, toPath } from './pattern.js';
import { fft } from './fft.js';

const $ = (id) => document.getElementById(id);
const bytes = (s) => new TextEncoder().encode(s).length;
let ctx = null;
const audio = () => { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); return ctx; };

/* ---------- Onglets ---------- */
const tabs = [$('tab-tx'), $('tab-rx')];
function show(tab) { for (const t of tabs) { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $(t.getAttribute('aria-controls')).hidden = !on; } }
for (const t of tabs) {
  t.addEventListener('click', () => show(t));
  t.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const o = tabs[1 - tabs.indexOf(t)]; show(o); o.focus(); } });
}

/* ---------- Envoyer ---------- */
let mode = 'salle', sending = null;
$('modes').innerHTML = Object.entries(MODES).map(([id, m]) => `<label><input type="radio" name="mode" value="${id}" ${id === mode ? 'checked' : ''}>${m.label}<small>${m.hint}</small></label>`).join('');
$('modes').addEventListener('change', (e) => { mode = e.target.value; refresh(); });
$('text').addEventListener('input', refresh);

function draw(text) {
  // Le motif remplit le cadre : on prend le moins de colonnes possible sans déborder en hauteur.
  const svg = $('rain-svg'), syms = symbolsFor(text), w = 15, h = 28, ratio = svg.clientHeight / (svg.clientWidth || 1) || 0.43;
  let cols = 12; while (Math.ceil(syms.length / cols) * h > cols * w * ratio * 1.02) cols++;
  svg.setAttribute('viewBox', `0 0 ${cols * w} ${cols * w * ratio}`);
  svg.innerHTML = strokes(syms, { cols, w, h, t: 0.4 }).map((s) => `<path class="${s.part === 'body' ? '' : 'signal'}" d="${toPath(s.polys)}"/>`).join('');
}
const seconds = (s) => `${Math.max(1, Math.round(s))} s`;
function refresh() {
  if (sending) return;
  const text = $('text').value.trim(), n = bytes(text), ok = n > 0 && n <= MAX_BYTES;
  $('count').textContent = n > MAX_BYTES ? `Trop long de ${n - MAX_BYTES} octets. Raccourcis le lien ou la phrase.` : `${n} / ${MAX_BYTES} octets`;
  $('count').classList.toggle('over', n > MAX_BYTES);
  $('go').disabled = $('save').disabled = !ok;
  $('go').textContent = ok ? `Émettre, ${seconds(durationFor(text, mode))}` : 'Émettre';
  draw(ok ? text : 'ondée');
}
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (sending) { sending.stop(); return; }
  const text = $('text').value.trim(), ac = audio(), x = modulate(text, { mode, sampleRate: ac.sampleRate });
  const buf = ac.createBuffer(1, x.length, ac.sampleRate); buf.copyToChannel(x, 0);
  sending = ac.createBufferSource(); sending.buffer = buf; sending.connect(ac.destination);
  const t0 = ac.currentTime + 0.05, T = symbolSeconds(MODES[mode].k), paths = $('rain-svg').children;
  sending.start(t0); $('go').textContent = 'Arrêter'; $('go').classList.add('live');
  let k = 0;
  const tick = () => { if (!sending) return; const i = Math.floor((ac.currentTime - t0) / T); while (k <= i && k < paths.length) paths[k++].classList.add('on'); requestAnimationFrame(tick); };
  tick();
  sending.onended = () => { sending = null; $('go').classList.remove('live'); refresh(); };
});
$('save').addEventListener('click', () => {
  const x = modulate($('text').value.trim(), { mode, sampleRate: 48000 }), v = new DataView(new ArrayBuffer(44 + x.length * 2));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 48000, true); v.setUint32(28, 96000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, x[i] * 32767, true);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([v], { type: 'audio/wav' })); a.download = `ondee-${mode}.wav`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

/* ---------- Écouter ---------- */
const cv = $('scope'), g = cv.getContext('2d', { alpha: false });
// Dégradé Orage -> Averse -> Éclaircie -> blanc : du silence au signal.
const RAMP = [[20, 34, 43], [36, 71, 245], [201, 214, 255], [255, 255, 255]];
const LUT = Array.from({ length: 256 }, (_, i) => { const p = (i / 255) * 3, j = Math.min(2, Math.floor(p)); return RAMP[j].map((c, q) => Math.round(c + (p - j) * (RAMP[j + 1][q] - c))); });
g.fillStyle = '#14222B'; g.fillRect(0, 0, cv.width, cv.height);
const NF = 512, COL = 3, RE = new Float64Array(NF), IM = new Float64Array(NF), dbs = new Float32Array(cv.height), column = g.createImageData(COL, cv.height);
let floor = null; // niveau du bruit de fond, suivi en continu pour que l'image reste lisible partout
function scope(block, rate) {
  const H = cv.height, n = Math.floor(block.length / NF);
  g.drawImage(cv, -COL * n, 0);
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < NF; i++) { RE[i] = block[k * NF + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NF)); IM[i] = 0; }
    fft(RE, IM);
    let mean = 0;
    for (let y = 0; y < H; y++) {
      const p = ((1500 + ((H - 1 - y) / H) * 4600) / rate) * NF, b = Math.floor(p), f = p - b;
      const e = (1 - f) * (RE[b] ** 2 + IM[b] ** 2) + f * (RE[b + 1] ** 2 + IM[b + 1] ** 2);
      dbs[y] = 10 * Math.log10(e + 1e-9); mean += dbs[y] / H;
    }
    floor = floor == null ? mean : floor + 0.03 * (mean - floor);
    for (let y = 0; y < H; y++) {
      const c = LUT[Math.max(0, Math.min(255, Math.round((dbs[y] - floor + 1) * 15)))];
      for (let x = 0; x < COL; x++) { const p = (y * COL + x) * 4; column.data[p] = c[0]; column.data[p + 1] = c[1]; column.data[p + 2] = c[2]; column.data[p + 3] = 255; }
    }
    g.putImageData(column, cv.width - COL * (n - k), 0);
  }
}
const say = (t) => { $('status').textContent = t; };
function progress(p) { $('bar').hidden = p == null; if (p != null) $('bar').firstElementChild.style.width = `${Math.round(p * 100)}%`; }
function onState(s) {
  if (s.state === 'sync') { say('Un message arrive…'); progress(0); }
  else if (s.state === 'body') { say(`Réception, ${s.have} / ${s.need}`); progress(s.have / s.need); }
  else { say(stream ? 'Message perdu. Rapproche-toi ou choisis « Amphi » à l’envoi.' : 'Aucun message lisible.'); progress(null); }
}
const SAFE = /^https?:\/\/[^\s]+$/i;
function onMessage(m) {
  say('Message reçu.'); progress(null);
  const li = document.createElement('li'), p = document.createElement('p'), meta = document.createElement('p'), acts = document.createElement('div');
  p.textContent = m.text; meta.className = 'meta'; acts.className = 'acts';
  meta.textContent = `${new Date().toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' })}, mode ${MODES[m.mode].label}, ${m.fixed} octet${m.fixed > 1 ? 's' : ''} réparé${m.fixed > 1 ? 's' : ''} sur ${m.symbols}`;
  if (SAFE.test(m.text)) { // jamais d'ouverture automatique : on montre le domaine et la personne décide
    const a = document.createElement('a'); a.href = m.text; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = `Ouvrir ${new URL(m.text).hostname}`; acts.append(a);
  }
  const c = document.createElement('button'); c.type = 'button'; c.textContent = 'Copier';
  c.onclick = async () => { try { await navigator.clipboard.writeText(m.text); c.textContent = 'Copié'; } catch { c.textContent = 'Copie impossible'; } };
  acts.append(c); li.append(p, meta, acts); $('inbox').prepend(li); navigator.vibrate?.(60);
}

let stream = null, node = null;
$('listen').addEventListener('click', async () => {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); node.disconnect(); stream = null; $('listen').textContent = 'Écouter'; $('listen').classList.remove('live'); say('Le micro est coupé.'); progress(null); return; }
  if (!navigator.mediaDevices) { say('Micro indisponible : ouvre la page en https:// ou sur localhost.'); return; }
  const ac = audio();
  try {
    // Les filtres d'appel téléphonique effacent les chirps : on demande le son brut.
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  } catch { say('Le micro est bloqué. Autorise-le dans les réglages du navigateur.'); return; }
  await ac.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
  const rx = new Receiver({ sampleRate: ac.sampleRate, onMessage, onState });
  node = new AudioWorkletNode(ac, 'tap', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
  node.port.onmessage = ({ data }) => { rx.push(data); scope(data, ac.sampleRate); };
  ac.createMediaStreamSource(stream).connect(node);
  $('listen').textContent = 'Couper le micro'; $('listen').classList.add('live'); say('J’écoute.');
});
$('file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  try {
    const b = await audio().decodeAudioData(await f.arrayBuffer()), x = b.getChannelData(0); let n = 0;
    say('Lecture du fichier…');
    const rx = new Receiver({ sampleRate: b.sampleRate, onMessage: (m) => { n++; onMessage(m); } });
    rx.push(x); rx.push(new Float32Array(b.sampleRate));
    for (let i = Math.max(0, x.length - 180 * 2048); i + 2048 <= x.length; i += 2048) scope(x.subarray(i, i + 2048), b.sampleRate);
    if (!n) say('Aucun message dans ce fichier.');
  } catch { say('Ce fichier audio ne se lit pas.'); }
});

refresh();
// En local, pas de cache : tes modifications s'affichent tout de suite (ajoute ?pwa à l'adresse pour tester le hors-ligne).
const local = ['localhost', '127.0.0.1'].includes(location.hostname) && !location.search.includes('pwa');
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !local) navigator.serviceWorker.register('sw.js');
