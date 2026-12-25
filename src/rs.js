// Reed–Solomon sur GF(256) : le code correcteur d'erreurs d’Ondée.
// Avec `np` octets de parité, on corrige e erreurs et s effacements tant que 2e + s <= np.

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x; LOG[x] = i;
  x <<= 1; if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a, b) => (a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0);
const pow = (a, p) => EXP[(((LOG[a] * p) % 255) + 255) % 255];
const inv = (a) => EXP[255 - LOG[a]];

// Polynômes : coefficient de plus haut degré en premier.
function polyMul(p, q) {
  const r = new Uint8Array(p.length + q.length - 1);
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) r[i + j] ^= mul(p[i], q[j]);
  return r;
}
function polyEval(p, x) {
  let y = p[0];
  for (let i = 1; i < p.length; i++) y = mul(y, x) ^ p[i];
  return y;
}
function polyAdd(p, q) {
  const n = Math.max(p.length, q.length), r = new Uint8Array(n);
  for (let i = 0; i < p.length; i++) r[i + n - p.length] = p[i];
  for (let i = 0; i < q.length; i++) r[i + n - q.length] ^= q[i];
  return r;
}
const polyScale = (p, k) => Uint8Array.from(p, (c) => mul(c, k));

const GEN = new Map();
function generator(np) {
  if (!GEN.has(np)) {
    let g = Uint8Array.of(1);
    for (let i = 0; i < np; i++) g = polyMul(g, Uint8Array.of(1, EXP[i]));
    GEN.set(np, g);
  }
  return GEN.get(np);
}

/** Ajoute `np` octets de parité à la fin de `data`. */
export function rsEncode(data, np) {
  if (data.length + np > 255) throw new RangeError('Bloc Reed–Solomon trop long (255 octets maximum)');
  const g = generator(np), out = new Uint8Array(data.length + np);
  out.set(data);
  for (let i = 0; i < data.length; i++) {
    const c = out[i];
    if (c) for (let j = 1; j < g.length; j++) out[i + j] ^= mul(g[j], c);
  }
  out.set(data);
  return out;
}

/** Corrige `block`. `erasures` : positions jugées douteuses. Renvoie {data, fixed} ou null. */
export function rsDecode(block, np, erasures = []) {
  const n = block.length;
  if (erasures.length > np) return null;
  const msg = Uint8Array.from(block);
  for (const e of erasures) msg[e] = 0;

  const synd = new Uint8Array(np);
  let clean = true;
  for (let i = 0; i < np; i++) { synd[i] = polyEval(msg, EXP[i]); if (synd[i]) clean = false; }
  if (clean) return { data: msg.slice(0, n - np), fixed: diff(block, msg) };

  // Syndromes de Forney : on retire l'effet des effacements connus.
  const fsynd = Uint8Array.from(synd);
  for (const e of erasures) {
    const x = pow(2, n - 1 - e);
    for (let j = 0; j < np - 1; j++) fsynd[j] = mul(fsynd[j], x) ^ fsynd[j + 1];
  }

  // Berlekamp–Massey : polynôme localisateur des erreurs inconnues.
  let loc = Uint8Array.of(1), old = Uint8Array.of(1);
  for (let i = 0; i < np - erasures.length; i++) {
    let d = fsynd[i];
    for (let j = 1; j < loc.length; j++) d ^= mul(loc[loc.length - 1 - j], fsynd[i - j] ?? 0);
    const shifted = new Uint8Array(old.length + 1); shifted.set(old); old = shifted;
    if (d) {
      if (old.length > loc.length) { const t = polyScale(old, d); old = polyScale(loc, inv(d)); loc = t; }
      loc = polyAdd(loc, polyScale(old, d));
    }
  }
  while (loc.length > 1 && loc[0] === 0) loc = loc.slice(1);
  const nerr = loc.length - 1;
  if (nerr * 2 + erasures.length > np) return null;

  // Recherche de Chien : racines du localisateur => positions des erreurs.
  const rev = Uint8Array.from(loc).reverse(), pos = [];
  for (let i = 0; i < n; i++) if (polyEval(rev, EXP[i]) === 0) pos.push(n - 1 - i);
  if (pos.length !== nerr) return null;

  // Forney : valeur de chaque erreur.
  const all = [...new Set([...erasures, ...pos])];
  let errLoc = Uint8Array.of(1);
  const X = all.map((p) => EXP[(n - 1 - p) % 255]);
  for (const x of X) errLoc = polyMul(errLoc, Uint8Array.of(x, 1));
  const srev = new Uint8Array(np + 1); for (let i = 0; i < np; i++) srev[np - 1 - i] = synd[i];
  const prod = polyMul(srev.slice(0, np), errLoc);
  const omega = prod.slice(Math.max(0, prod.length - np)); // modulo x^np
  for (let i = 0; i < X.length; i++) {
    const xi = inv(X[i]);
    let den = 1;
    for (let j = 0; j < X.length; j++) if (j !== i) den = mul(den, 1 ^ mul(xi, X[j]));
    if (!den) return null;
    const y = mul(X[i], polyEval(omega, xi));
    msg[all[i]] ^= div(y, mul(den, X[i]));
  }
  for (let i = 0; i < np; i++) if (polyEval(msg, EXP[i])) return null;
  return { data: msg.slice(0, n - np), fixed: diff(block, msg) };
}

function diff(a, b) { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d; }
