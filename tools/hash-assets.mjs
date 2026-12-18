// Rewrites every ?v=<hash> on /assets/*.js|css and /assets/og-image.jpg in the HTML pages and
// sw.js (and in the JS/CSS that name each other) to the first 8 characters of the file's SHA-256.
//   node tools/hash-assets.mjs           rewrite
//   node tools/hash-assets.mjs --check   exit 1 if any hash is stale or a file is missing
// Anything else on the command line stops it: "--chekc" must not rewrite twenty files.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), unknown = args.filter((a) => a !== '--check');
if (unknown.length) { console.error(`hash-assets: I don't know ${unknown.join(' ')}. Only --check, or nothing to rewrite.`); process.exit(2); }
const check = args.length > 0;
const skip = new Set(['dist', 'node_modules', '_backups', 'raw', 'spotify-worker']);
const pages = ['index.html', ...readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !skip.has(d.name) && existsSync(join(root, d.name, 'index.html')))
  .map((d) => `${d.name}/index.html`)];
const assets = readdirSync(join(root, 'assets')).filter((f) => /\.(js|css)$/.test(f)).map((f) => `assets/${f}`);

const problems = new Set();
let changed = 0;
// Assets first: one that names another gets a new hash of its own, so repeat until nothing moves.
for (let round = 0, moved = true; moved && round < 6; round++) {
  moved = false;
  for (const file of [...assets, ...pages, 'sw.js']) {
    const before = readFileSync(join(root, file), 'utf8');
    const after = before.replace(/\/assets\/([\w.-]+\.(?:js|css)|og-image\.jpg)\?v=([0-9a-f]{8})/g, (all, name, old) => {
      const path = join(root, 'assets', name);
      if (!existsSync(path)) { problems.add(`${file}: /assets/${name} does not exist`); return all; }
      const now = createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 8);
      if (now !== old && check) problems.add(`${file}: ${name} is ?v=${old}, should be ${now}`);
      return `/assets/${name}?v=${now}`;
    });
    if (after !== before && !check) { writeFileSync(join(root, file), after); moved = true; changed++; }
  }
}
if (problems.size) { console.error([...problems].join('\n')); process.exit(1); }
console.log(check ? 'asset hashes: all current' : `asset hashes: ${changed} file update(s)`);
