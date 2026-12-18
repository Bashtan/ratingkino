/* The focus points in assets/tonight.js: which part of a still a phone's narrow pane shows.
     node tools/vibe/tonight-focus.mjs [base-url]          (default http://localhost:8283, macOS only)
   Walks a running /api/tonight through half a year of evenings and every taste, so it meets most of the
   films Tonight's Three can show. tonight-focus.swift finds the faces in their stills (Apple's Vision).
   Prints the new FOCUS text for the stills whose middle would cut a face. Look at the result on a phone
   before you paste it: two or three in a hundred are better left alone (SKIP). */
import { execFileSync } from 'node:child_process';
const BASE = process.argv[2] || 'http://localhost:8283';
const SKIP = ['g7CHF', 'xAWx1', 'uqOuJ'];   // Coco, Mrs. Doubtfire, Ex Machina
// Set by hand: two faces far apart, so the middle shows both on a 390px phone and half of one at 320px.
const BY_HAND = ['5bN0640'];   // Rear Window
const GAIN = 0.12;                  // a small gain isn't worth an entry
const GENRES = [28, 12, 16, 35, 80, 18, 10751, 14, 36, 27, 10402, 9648, 10749, 878, 53, 10752, 37];
const PAIRS = [[28, 53], [18, 53], [10749, 35], [16, 10751], [80, 9648], [12, 878], [18, 10749], [18, 36], [80, 18], [12, 14]];
const jobs = [];
for (let i = 0; i < 154; i++) jobs.push([[], i]);
for (const taste of GENRES.map(id => [id])) for (let i = 0; i < 14; i++) jobs.push([taste, i]);
for (const taste of PAIRS) for (let i = 0; i < 7; i++) jobs.push([taste, i]);

const stills = new Set();
async function walk() {
  for (let job; (job = jobs.shift());) {
    const day = new Date(Date.now() + job[1] * 86400000).toISOString().slice(0, 10);
    const r = await fetch(`${BASE}/api/tonight?debug=1`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ genres: job[0], day }) }).then(r => r.json()).catch(() => ({}));
    for (const set of r.sets || []) for (const film of Object.values(set)) if (film.backdrop) stills.add(film.backdrop);
  }
}
await Promise.all([walk(), walk(), walk()]);
const seen = execFileSync('swift', [new URL('tonight-focus.swift', import.meta.url).pathname], { input: [...stills].join('\n'), encoding: 'utf8' });
const rows = seen.trim().split('\n').map(line => line.split(' '))
  .filter(([path, , , now, then]) => then - now >= GAIN && !SKIP.includes(path.slice(1, 6)))
  .map(([path, at]) => path.slice(1, 6) + String(Math.min(at, 99)).padStart(2, '0'))
  .filter(row => !BY_HAND.some(hand => hand.slice(0, 5) === row.slice(0, 5))).concat(BY_HAND).sort();
console.error(`${stills.size} stills, ${rows.length} with a focus point`);
console.log(rows.join(' '));
