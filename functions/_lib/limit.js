/* Who may make the main API (functions/api/[[path]].js) spend money, and how often. No onRequest export,
   so Pages makes no route of this file. Tests: tools/guard-test.mjs.

   Counted per connection in the accounts database (rate_limits, through overLimit), just before a model is
   really asked, so an answer from the cache costs nobody anything. Two connections behind one address share
   a count, so the numbers leave room for a household or an office. Without the database, or when it is
   slow, everybody gets through: a search matters more than the count. On localhost nothing is counted. */

import { allowedHost, atLimit, connection, overLimit, sha256 } from './account.js';

const WINDOW = 600000, DAY = 86400000;
const LIMITS = {                                        // [in ten minutes, in a day]
  ai:    [60, 400],       // what somebody asks for: a search, a photo, a song, a group, a take on a film
  typed: [60, 400],       // help with a title as it is typed. Past it, the title search goes on without
  small: [120, 1200],     // the small models: a translated plot, the mood sliders, Tonight's Three
  pitch: [0, 20],         // vote pages made
};
const COUNT_MS = 1000;

// → null, or the 429 to answer with.
export async function tooMany(kind, request, env, cors = {}, now = Date.now()) {
  if (!env.USERS || /^(localhost|127\.0\.0\.1)$/.test(new URL(request.url).hostname)) return null;
  let timer;
  try {
    const who = await keyOf(connection(request), env), [few, many] = LIMITS[kind], db = env.USERS;
    const wait = ms => ms - now % ms;
    // The day is looked at first and counted last, so tries refused in one busy ten minutes don't use it up.
    const count = async () => {
      const [dayFull, busy] = await Promise.all([atLimit(db, `${kind}day:${who}`, many, now, DAY), few && overLimit(db, `${kind}:${who}`, few, now, null, WINDOW)]);
      if (dayFull) return wait(DAY);
      if (busy) return wait(WINDOW);
      return await overLimit(db, `${kind}day:${who}`, many, now, null, DAY) ? wait(DAY) : 0;
    };
    const ms = await Promise.race([count(), new Promise(done => { timer = setTimeout(done, COUNT_MS, 0); })]);
    if (!ms) return null;
    return new Response(JSON.stringify({ error: 'limit' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': String(Math.ceil(ms / 1000)), ...cors },
    });
  } catch (e) {
    console.error('[limit] not counted:', e.message);
    return null;
  } finally { clearTimeout(timer); }
}

// Whose count it is: the connection, signed with a secret of the server's. A plain hash of an IPv4 address could be
// read back by hashing all four billion of them.
let signer;
async function keyOf(text, env) {
  const secret = env.TMDB_KEY;   // always set where anything is counted
  if (!secret) return sha256(text);
  signer ||= crypto.subtle.importKey('raw', new TextEncoder().encode(`limits.${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await signer, new TextEncoder().encode(text)));
  return [...mac].map(b => b.toString(16).padStart(2, '0')).join('');
}

// The same question more than once in a request counts once.
export function once(ask) {
  let answer;
  return () => (answer ||= ask());
}

// Did another website's page send this? Its visitors would spend our money. No Origin at all is not a page
// (a script, the benchmarks): counted like everybody, not refused. The two other names lead here, and are ours.
export function foreign(request) {
  const origin = request.headers.get('Origin');
  if (origin === null) return false;
  let host;
  try { host = new URL(origin).hostname; } catch { return true; }   // "null": a file, or a frame without rights
  return !(host === new URL(request.url).hostname || allowedHost(host) || /^(www\.findfilm\.ai|(www\.)?ratingkino\.com)$/.test(host));
}
