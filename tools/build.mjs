// Prépare dist/ : copie les fichiers de l'app et donne au cache hors ligne une version calculée sur leur contenu.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), dist = `${root}dist/`;
const sw = readFileSync(`${root}sw.js`, 'utf8');
const files = [...sw.match(/const FILES = \[(.*?)\]/s)[1].matchAll(/'([^']+)'/g)].map((m) => (m[1] === './' ? 'index.html' : m[1]));
const missing = files.filter((f) => !existsSync(root + f));
if (missing.length) throw new Error(`Fichiers absents, cités dans sw.js : ${missing.join(', ')}`);

const hash = createHash('sha256').update(sw);
for (const f of files) hash.update(f).update(readFileSync(root + f));
const version = hash.digest('hex').slice(0, 10);

for (const f of ['index.html', 'style.css', 'manifest.webmanifest', 'LICENSE', 'src', 'fonts', 'icons']) cpSync(root + f, dist + f, { recursive: true });
writeFileSync(`${dist}sw.js`, sw.replace("VERSION = 'dev'", `VERSION = '${version}'`));
console.log(`dist/ prêt, version ${version}`);
