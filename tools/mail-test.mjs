/* Tests email: signing up, the signed links and their pages, and the jobs sync-worker.js runs.
     node --no-warnings tools/mail-test.mjs
   Resend, TMDB, KV, Vectorize and the AI are stand-ins; the rest is the production code on the real schema
   (tools/fake-d1.mjs). Nothing here can send an email: fetch itself is replaced. The fake Resend treats
   idempotency keys as the real one does: the same key and content answers as before without sending again,
   and the same key with other content is a 409. */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { handleMail, alertJob, digestJob, sweepMail, signToken, cleanEmail, mailbox, servicesIn } from '../functions/_lib/mail.js';
import { MAIL_TEXT } from '../functions/_lib/mail-text.js';
import { handleMe, sha256 } from '../functions/_lib/account.js';
import { fakeD1 } from './fake-d1.mjs';

let passed = 0;
const test = async (name, fn) => { await fresh(); await fn(); passed += 1; console.log('ok  ', name); };
const LANGS = ['en', 'es', 'fr', 'zh', 'ar', 'uk', 'de', 'sv', 'no'];
const HOUR = 3600000, DAY = 24 * HOUR, ORIGIN = 'https://findfilm.ai';
const FRIDAY = Date.parse('2026-12-18T15:00:00Z');

/* ── The outside world ── */
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...a) => realTimeout(fn, 0, ...a);   // no real waiting between retries
console.error = () => {};
const log = console.log;
console.log = (...a) => { if (!/^\[(mail|phase1)\]/.test(a[0])) log(...a); };

const realNow = Date.now;
let db, env, sent, calls, keys, faults, tmdbCalls, films, catalogue, waits, ip = 0, ahead = 0;
Date.now = () => realNow() + ahead;      // ahead: how far a test has moved the clock
async function fresh() {
  ahead = 0;
  db = fakeD1();
  sent = []; calls = []; keys = new Map(); faults = []; tmdbCalls = []; waits = [];
  films = {
    'movie/27205': { title: 'Inception', overview: 'A thief who steals secrets.', backdrop_path: '/inc.jpg', providers: { US: { flatrate: [{ provider_name: 'Netflix', display_priority: 1 }, { provider_name: 'Netflix Standard with Ads', display_priority: 2 }, { provider_name: 'Hulu', display_priority: 3 }] }, UA: { rent: [{ provider_name: 'Apple TV Store' }] } } },
    'tv/1396': { name: 'Breaking Bad', backdrop_path: null, providers: {} },
    'movie/666': { title: '<script>alert("x")</script> & \'Sons\'\nBcc: all@x.y', providers: { US: { free: [{ provider_name: 'Tubi <b>TV</b>' }] } } },
    'movie/18': { title: 'Adult thing', adult: true },
  };
  const kv = new Map();
  catalogue = [];
  env = {
    USERS: db, TMDB_KEY: 'tmdb', RESEND_API_KEY: 'rk', MAIL_SECRET: 's3cret'.repeat(6), MAIL_ALERTS: 'on', MAIL_DIGEST: 'on', MAIL_FROM: 'FindFilm.ai <hello@findfilm.ai>', MAIL_POSTAL: 'Example St 1\\n12345 Town',
    MOVIES_CACHE: { map: kv, get: async (k, type) => { const v = kv.get(k) ?? null; return type === 'json' && v ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); } },
    AI: { run: async (model, { text }) => ({ data: text.map((t, i) => [i]) }) },
    VECTORIZE: { query: async ([role]) => ({ matches: catalogue.filter(x => x.role === role).map(x => ({ id: `m${x.id}`, score: 0.6, metadata: x.m })) }) },
  };
}

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.hostname === 'api.resend.com') {
    const fault = faults.shift(), key = init.headers['Idempotency-Key'], body = JSON.parse(init.body);
    calls.push({ path: url.pathname, key, body, headers: init.headers });
    assert.ok(key && key.length <= 256 && init.headers['User-Agent'] && init.headers.Authorization === 'Bearer rk');
    if (fault && !fault.accepted) { if (fault.drop) throw new TypeError('network'); return Response.json({ name: fault.name }, { status: fault.status, headers: fault.headers }); }
    if (keys.has(key) && keys.get(key) !== init.body) return Response.json({ name: 'invalid_idempotent_request' }, { status: 409 });
    const batch = Array.isArray(body) ? body : [body], bad = fault?.bad || [];
    assert.ok(batch.length <= 100);
    if (!keys.has(key)) sent.push(...batch.filter((_, i) => !bad.includes(i)));
    keys.set(key, init.body);
    if (fault?.drop) throw new TypeError('network');   // accepted, but the answer never arrived
    return Response.json(Array.isArray(body) ? { data: batch.filter((_, i) => !bad.includes(i)).map((_, i) => ({ id: `e${i}` })), errors: bad.map(index => ({ index, message: 'no' })) } : { id: 'e' });
  }
  if (url.hostname === 'findfilm.ai') return handleMail({ request: new Request(url, init), env, params: { path: url.pathname.split('/').slice(3) } });   // the site, as the worker reaches it
  assert.equal(url.hostname, 'api.themoviedb.org', `unexpected request to ${url.hostname}`);
  tmdbCalls.push(url.pathname);
  const path = url.pathname.slice(3), watch = path.endsWith('/watch/providers'), film = films[path.replace('/watch/providers', '')];
  if (film === 'down') return new Response('', { status: 503 });
  if (film === 'bad key') return Response.json({}, { status: 401 });
  if (!film) return Response.json({}, { status: 404 });
  if (watch) return Response.json({ results: film.providers || {} });
  const lang = url.searchParams.get('language') || 'en-US';
  return Response.json({ ...film, ...(film.title && !lang.startsWith('en') && { title: `${film.title} [${lang}]` }), 'watch/providers': { results: film.providers || {} } });
};

const call = (path, { method = 'GET', body, origin = ORIGIN, host = ORIGIN, address, headers = {}, cookie } = {}) => {
  const url = new URL(host + '/api/mail/' + path);
  const h = { 'CF-Connecting-IP': address || `10.1.0.${++ip}`, ...headers };
  if (origin) h.Origin = origin;
  if (cookie) h.Cookie = cookie;
  const request = new Request(url, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  return handleMail({ request, env, params: { path: url.pathname.split('/').slice(3) }, waitUntil: p => waits.push(p) });
};
const settle = async () => { while (waits.length) await waits.shift(); };
const TITLE = { kind: 'title', email: 'Ann@Example.com ', lang: 'en', region: 'US', type: 'movie', id: 27205 };
const subscribe = async (over = {}, opts = {}) => { const res = await call('subscribe', { method: 'POST', body: { ...TITLE, ...over }, ...opts }); await settle(); return res; };
const rows = async () => (await db.prepare('SELECT * FROM mail_subs ORDER BY created_at, email').all()).results;
const linkIn = (mail, route) => new URL(mail.text.match(new RegExp(`https://\\S+/api/mail/${route}\\?t=\\S+`))[0]);
const leaveLink = mail => new URL(mail.headers['List-Unsubscribe'].slice(1, -1));
const open = (link, opts) => call(link.pathname.replace('/api/mail/', '') + link.search, opts);
const press = (link, opts = {}) => open(link, { method: 'POST', ...opts });
const signUp = async over => { await subscribe(over); assert.equal((await press(linkIn(sent.at(-1), 'confirm'))).status, 200); sent.pop(); };
// Confirmed rows straight into the table, for the jobs.
const seed = (n, over = {}) => Promise.all(Array.from({ length: n }, (_, i) => {
  const r = { kind: 'title', title_key: 'movie:27205', title: 'Inception', region: 'US', lang: 'en', confirmed_at: FRIDAY - DAY, ...over };
  return db.prepare('INSERT INTO mail_subs (id, email, kind, title_key, title, region, lang, created_at, confirmed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)')
    .bind(crypto.randomUUID(), over.email || `p${i}.${r.kind}.${r.region}.${r.lang}@x.yz`, r.kind, r.title_key, r.title, r.region, r.lang, FRIDAY - DAY, r.confirmed_at).run();
}));
// 30 films per role, each with words in every language and a service in the US.
function stock(per = 30) {
  const roles = { 0: { g: '18', vt: 'gripping|epic' }, 1: { g: '878', vt: 'surreal|strange' }, 2: { g: '35,10751', vt: 'cozy|heartwarming' } };
  for (const role of [0, 1, 2]) for (let i = 0; i < per; i++) {
    const id = 1000 + role * 100 + i;
    catalogue.push({ role, id, m: { t: `Film ${id}`, g: roles[role].g, vt: roles[role].vt, p: '/p.jpg', b: '/b.jpg', votes: 9000, rating: 81, year: 1999, runtime: 122 } });
    films[`movie/${id}`] = { title: `Film ${id}`, overview: `Story ${id}. ${'word '.repeat(80)}`, backdrop_path: `/b${id}.jpg`, providers: { US: { flatrate: [{ provider_name: 'Hulu' }] } } };
  }
}
const readers = (n, over = {}) => seed(n, { kind: 'digest', title_key: '', title: '', ...over });
const idsIn = mail => [...new Set([...mail.text.matchAll(/\/\?movie=(\d+)/g)].map(m => Number(m[1])))];
const addressees = () => sent.map(m => m.to[0]);
const once = list => assert.equal(new Set(list).size, list.length, 'somebody was sent the same thing twice');

/* ── Words ── */
await test('every language has every text with the same gaps, and nothing shouts', async () => {
  assert.deepEqual(Object.keys(MAIL_TEXT).sort(), [...LANGS].sort());
  const gaps = s => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(MAIL_TEXT[lang]).sort(), Object.keys(MAIL_TEXT.en).sort(), lang);
    for (const [k, v] of Object.entries(MAIL_TEXT[lang])) {
      assert.equal(gaps(v), gaps(MAIL_TEXT.en[k]), `${lang}.${k}`);
      assert.ok(v.trim() && !/[!！¡<>]/.test(v), `${lang}.${k}`);
    }
  }
});

/* ── Off ── */
await test('off: without a switch, a secret or (for the digest) a postal address', async () => {
  const config = async () => (await call('config')).json();
  assert.deepEqual(await config(), { alerts: true, digest: true });
  for (const [k, v] of [['RESEND_API_KEY', ''], ['MAIL_SECRET', undefined], ['MAIL_SECRET', 'too short'], ['USERS', undefined]]) { const old = env[k]; env[k] = v; assert.deepEqual(await config(), { alerts: false, digest: false }, k); env[k] = old; }
  env.MAIL_POSTAL = ' ';
  assert.deepEqual(await config(), { alerts: true, digest: false });
  assert.equal((await subscribe({ kind: 'digest' })).status, 503);
  env.MAIL_ALERTS = 'true';
  assert.deepEqual(await config(), { alerts: false, digest: false });
});

await test('off: every endpoint says so and the jobs do nothing', async () => {
  await seed(1);
  await seed(1, { kind: 'digest', title_key: '', title: '' });
  const token = await signToken(env, 'confirm', [(await rows())[0].id, 'US', 'en']);
  for (const k of ['MAIL_ALERTS', 'MAIL_DIGEST']) env[k] = 'off';
  for (const k of ['RESEND_API_KEY', 'MAIL_SECRET']) delete env[k];
  for (const res of [await subscribe(), await call(`confirm?t=${token}`), await call(`confirm?t=${token}`, { method: 'POST' }), await call(`unsubscribe?t=${token}`), await call(`unsubscribe?t=${token}`, { method: 'POST' })]) {
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'off' });
  }
  assert.equal(await alertJob(env), null);
  assert.equal(await digestJob(env, FRIDAY), null);
  await sweepMail(env, FRIDAY);
  assert.equal(calls.length + tmdbCalls.length, 0);
  assert.equal((await rows()).length, 2);
});

await test('switched off later, emails already sent can still be unsubscribed from', async () => {
  await signUp({ kind: 'digest' });
  const link = new URL(`${ORIGIN}/api/mail/unsubscribe?t=${await signToken(env, 'unsubscribe', [(await rows())[0].id, 'en'])}`);
  env.MAIL_ALERTS = env.MAIL_DIGEST = 'off';
  assert.equal((await press(link)).status, 200);
  assert.equal((await rows()).length, 0);
});

await test('config: cached five minutes, and off on the old domain', async () => {
  const res = await call('config');
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=300');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  assert.deepEqual(await (await call('config', { host: 'https://ratingkino.com' })).json(), { alerts: false, digest: false });
});

/* ── Subscribing ── */
await test('what is and isn’t an address', async () => {
  for (const ok of ['a@b.co', 'first.last+tag@sub.example.co.uk', "o'brien@x-y.io", 'x@xn--bcher-kva.de']) assert.equal(cleanEmail(ok), ok);
  for (const bad of ['', 'a', 'a@b', '@b.co', 'a@b..co', 'a..b@c.de', '.a@b.co', 'a@-b.co', 'a b@c.de', 'a@b.co,c@d.ef', 'a@b.co\nBcc: c@d.ef', '<a@b.co>', `${'a'.repeat(65)}@b.co`, `a@${'b'.repeat(250)}.co`, 'a@1.2.3.4', null, 5, ['a@b.co'], {}]) assert.equal(cleanEmail(bad), '', String(bad));
});

await test('signing up stores one unconfirmed row and sends one confirmation', async () => {
  const res = await subscribe();
  assert.deepEqual([res.status, await res.json()], [200, { ok: true }]);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  const [row, ...more] = await rows();
  assert.equal(more.length, 0);
  assert.deepEqual([row.email, row.kind, row.title_key, row.title, row.region, row.lang, row.confirmed_at, row.confirm_count], ['ann@example.com', 'title', 'movie:27205', 'Inception', 'US', 'en', null, 1]);
  assert.ok(row.confirm_sent_at);
  const [mail] = sent;
  assert.deepEqual([sent.length, mail.to, mail.from, mail.reply_to, mail.subject], [1, ['ann@example.com'], 'FindFilm.ai <hello@findfilm.ai>', 'support@findfilm.ai', 'Confirm your alert for Inception']);
  assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.match(mail.headers['List-Unsubscribe'], /^<https:\/\/findfilm\.ai\/api\/mail\/unsubscribe\?t=[\w.-]+>$/);
  assert.ok(mail.text.includes('United States') && !/ann@/.test(mail.headers['List-Unsubscribe'] + linkIn(mail, 'confirm')));
});

await test('the film’s name comes from TMDB in the subscriber’s language, never from the browser', async () => {
  await subscribe({ title: 'You won a prize', lang: 'uk-UA', region: 'ua' });
  assert.equal((await rows())[0].title, 'Inception [uk-UA]');
  assert.equal(sent[0].subject, 'Підтверди сповіщення про «Inception [uk-UA]»');
  assert.ok(!JSON.stringify(sent).includes('prize') && sent[0].text.includes('Україна'));
});

await test('bad requests', async () => {
  const says = async (status, error, over, opts) => { const res = await subscribe(over, opts); assert.deepEqual([res.status, (await res.json()).error], [status, error]); };
  await says(400, 'email', { email: 'nope' });
  await says(400, 'request', { kind: 'constructor' });
  for (const over of [{ type: 'person' }, { id: 0 }, { id: '27205/../../x' }, { id: 1.5 }, { id: 99999999 }, { id: 18 }]) await says(400, 'title', over);
  await says(403, 'Bad origin', {}, { origin: 'https://evil.example' });
  await says(403, 'Bad origin', {}, { origin: '' });
  await says(403, 'Not available here', {}, { host: 'https://ratingkino.com', origin: 'https://ratingkino.com' });
  films['movie/27205'] = 'down';
  await says(502, 'failed');
  films['movie/27205'] = 'bad key';   // ours, so not "no such title"
  await says(502, 'failed');
  for (const body of ['', 'null', '[]', '{', `"${'x'.repeat(5000)}"`]) assert.equal((await call('subscribe', { method: 'POST', body })).status, 400);
  assert.equal((await call('subscribe')).status, 405);
  assert.equal((await call('nothing')).status, 404);
  assert.equal((await rows()).length + sent.length, 0);
});

await test('an address already on the list gets the same answer and the same email, and stays confirmed', async () => {
  await signUp();
  ahead = DAY + 60000;   // the same thing again, a day later
  const [before] = await rows();
  const known = await subscribe(), stranger = await subscribe({ email: 'new@x.yz' });
  assert.deepEqual([known.status, await known.text(), [...known.headers]], [stranger.status, await stranger.text(), [...stranger.headers]]);
  assert.deepEqual(sent.map(m => m.subject), Array(2).fill('Confirm your alert for Inception'));
  assert.equal((await rows()).find(r => r.id === before.id).confirmed_at, before.confirmed_at);
});

await test('signing up again from another country changes it only once confirmed', async () => {
  await signUp();
  await subscribe({ region: 'DE', lang: 'de' });
  assert.equal((await rows())[0].region, 'US');
  await press(linkIn(sent.at(-1), 'confirm'));
  const all = await rows();
  assert.deepEqual([all.length, all[0].region, all[0].lang, all[0].title], [1, 'DE', 'de', 'Inception [de-DE]']);
});

await test('limits count mailboxes and connections, not spellings of them', async () => {
  assert.deepEqual(['a.b+c@gmail.com', 'ab@googlemail.com', 'a.b+c@x.yz', '+a@x.yz'].map(mailbox), ['ab@gmail.com', 'ab@gmail.com', 'a.b@x.yz', '+a@x.yz']);
  for (let i = 1; i <= 6; i++) await subscribe({ email: `vic.tim+${i}@gmail.com` });
  assert.equal(sent.length, 1);
  for (let i = 1; i <= 6; i++) { films[`movie/${i}`] = { title: `Film ${i}` }; await subscribe({ email: `v.ictim+${i}@gmail.com`, id: i }); }
  assert.equal(sent.length, 3);
  const codes = [];
  ahead = 600000 - Date.now() % 600000;   // a new ten minutes: all 13 fall into one
  for (let i = 1; i <= 13; i++) codes.push((await subscribe({ email: `v${i}@x.yz` }, { address: i % 2 ? `2001:db8:0:2::${i}` : `2001:db8:0:2:${i}::9` })).status);
  assert.deepEqual(codes, [...Array(12).fill(200), 429]);
  assert.equal((await subscribe({}, { address: '2001:db8::2:0:0:0:9' })).status, 429);   // the same network, written another way
  assert.equal((await subscribe({}, { address: '2001:db8::9' })).status, 200);
});

await test('someone with many films waiting for tomorrow doesn’t hold up anybody else', async () => {
  for (let i = 1; i <= 12; i++) { films[`movie/${i}`] = { title: `Film ${i}` }; await subscribe({ id: i }); }
  const start = (Math.floor(Date.now() / 600000) + 1) * 600000;
  for (let minute = 0; minute < 10; minute++) await sweepMail(env, start + minute * 60000);
  assert.ok((await db.prepare('SELECT count FROM rate_limits WHERE id = ?1').bind(`mail:everyone:${start / 600000}`).first('count') || 0) <= 3);
});

await test('limits: 12 signups per connection, 3 confirmations per address a day, the rest the next day', async () => {
  const codes = [];
  ahead = 600000 - Date.now() % 600000;
  for (let i = 0; i < 13; i++) codes.push((await subscribe({ email: `a${i}@x.yz` }, { address: '9.9.9.9' })).status);
  assert.deepEqual(codes, [...Array(12).fill(200), 429]);
  await fresh();
  for (let i = 1; i <= 5; i++) { films[`movie/${i}`] = { title: `Film ${i}` }; assert.equal((await subscribe({ id: i })).status, 200); }
  assert.equal(sent.length, 3);
  const now = Date.now();
  const sweeps = async (from, minutes = 5) => { for (let minute = 0; minute < minutes; minute++) await sweepMail(env, from + minute * 60000); };   // one per address per sweep
  await sweeps(now + DAY);
  assert.equal(sent.length, 3, 'three are waiting for an answer');
  for (const mail of sent.slice()) assert.equal((await press(linkIn(mail, 'confirm'))).status, 200);
  await sweeps(now + DAY + HOUR);
  assert.equal(sent.length, 5);
});

await test('limits: 20 signups per connection a day', async () => {
  ahead = DAY - Date.now() % DAY;
  const codes = [];
  for (let i = 0; i < 24; i++) { if (i === 12) ahead += 600000; codes.push((await subscribe({ email: `a${i}@x.yz` }, { address: '9.9.9.9' })).status); }
  assert.deepEqual(codes, [...Array(20).fill(200), ...Array(4).fill(429)]);
  ahead += DAY;
  assert.equal((await subscribe({ email: 'a30@x.yz' }, { address: '9.9.9.9' })).status, 200);
});

await test('60 confirmations a day for the whole site: then the form is told to try later, and the alerts still go out', async () => {
  ahead = DAY - Date.now() % DAY;
  for (let i = 0; i < 70; i++) {
    if (i && i % 12 === 0) ahead += 600000;
    const res = await subscribe({ email: `a${i}@x.yz` });
    assert.deepEqual([res.status, await res.json()], i < 60 ? [200, { ok: true }] : [503, { error: 'busy' }], String(i));
  }
  assert.deepEqual([sent.length, (await rows()).length], [60, 60], 'and nothing is kept of the others');
  await seed(2);
  assert.equal((await alertJob(env)).sent, 2);
  env.MAIL_CONFIRMS_PER_DAY = '100';   // a bigger plan at Resend
  assert.equal((await subscribe({ email: 'more@x.yz' })).status, 200);
  env.MAIL_CONFIRMS_PER_DAY = 'many';
  assert.equal((await subscribe({ email: 'more2@x.yz' })).status, 503);
  ahead += DAY;
  assert.equal((await subscribe({ email: 'more3@x.yz' })).status, 200);
});

await test('somebody who never asked gets one email a day about the same thing, and three in 30 days', async () => {
  const day = async (over = {}) => { const before = sent.length; for (let i = 0; i < 4; i++) { assert.equal((await subscribe(over)).status, 200); ahead += 5 * HOUR; await sweepMail(env, Date.now()); } ahead += 4 * HOUR; return sent.length - before; };
  assert.deepEqual([await day(), await day({ email: 'ann+x@example.com' }), await day(), await day(), await day({ id: 666 }), await day({ kind: 'digest' })], [1, 1, 1, 0, 0, 0]);
  for (let i = 0; i < 24; i++) await day();
  assert.equal(sent.length, 3);
  ahead += 10 * DAY;
  assert.equal(await day(), 1);
});

await test('an unconfirmed request goes after 48 hours, however often it’s repeated', async () => {
  await subscribe();
  const [{ id, created_at }] = await rows();
  for (const hours of [20, 20, 7]) { ahead += hours * HOUR; await subscribe(); await sweepMail(env, Date.now()); }
  assert.deepEqual((await rows()).map(r => [r.id, r.created_at]), [[id, created_at]]);
  ahead += 2 * HOUR;
  await sweepMail(env, Date.now());
  assert.equal((await rows()).length, 0);
});

await test('asking again within the day: no second email, but another country is another thing', async () => {
  await subscribe();
  await subscribe();
  assert.equal(sent.length, 1);
  await subscribe({ region: 'DE' });
  assert.equal(sent.length, 2);
  assert.equal((await press(linkIn(sent[1], 'confirm'))).status, 200);
  assert.deepEqual((await rows()).map(r => [r.region, !!r.confirmed_at]), [['DE', true]]);
  await press(leaveLink(sent[1]));
  await subscribe({ region: 'DE' });   // left and back again the same day: the email waits until the day is over
  assert.deepEqual([sent.length, (await rows()).length], [2, 1]);
  ahead += DAY + 60000;
  await sweepMail(env, Date.now());
  assert.equal(sent.length, 3);
});

await test('nothing in the limits says whose they are, and they go when they’re over, also while email is off', async () => {
  const limits = async () => (await db.prepare('SELECT id FROM rate_limits').all()).results.map(r => r.id);
  await signUp();
  const guesses = await Promise.all(['ann@example.com', 'mailbox.ann@example.com'].map(sha256));
  assert.ok((await limits()).some(id => id.startsWith('mailto:')) && !(await limits()).some(id => /ann|inception|27205/i.test(id) || guesses.some(g => id.includes(g))));
  env.MAIL_ALERTS = env.MAIL_DIGEST = 'off';
  delete env.MAIL_SECRET;
  ahead += 3 * DAY;
  await sweepMail(env, Date.now());
  assert.deepEqual((await limits()).map(id => id.split(':')[0]), ['asked']);
  ahead += 28 * DAY;
  await sweepMail(env, Date.now());
  assert.deepEqual(await limits(), []);
});

await test('a confirmation that couldn’t be sent goes out with the next sweep', async () => {
  faults = [{ status: 429, name: 'daily_quota_exceeded' }];
  assert.equal((await subscribe()).status, 200);
  assert.deepEqual([calls.length, sent.length, (await rows())[0].confirm_sent_at], [1, 0, null]);
  await sweepMail(env, Date.now() + 60000);
  assert.equal(sent.length, 0);   // the first minutes belong to the request itself
  await sweepMail(env, Date.now() + 180000);
  assert.equal(sent.length, 1);
  assert.equal((await press(linkIn(sent[0], 'confirm'))).status, 200);
});

await test('Resend busy: retried under the same key, sent once', async () => {
  faults = [{ status: 500 }, { accepted: true, drop: true }, { status: 429, name: 'rate_limit_exceeded', headers: { 'retry-after': '1' } }];
  await subscribe();
  assert.equal(calls.length, 4);
  assert.equal(new Set(calls.map(c => c.key)).size, 1);
  assert.equal(sent.length, 1);
});

await test('a confirmation of unknown outcome is retried as the same one, also by two sweeps at once', async () => {
  faults = [{ accepted: true, drop: true }, { drop: true }, { drop: true }, { drop: true }];
  await subscribe();
  await Promise.all([1, 2].map(() => sweepMail(env, Date.now() + 180000)));
  assert.deepEqual([sent.length, new Set(calls.map(c => c.key)).size], [1, 1]);
  assert.ok((await rows())[0].confirm_sent_at);
  ahead = DAY + 240000;
  await subscribe();   // asking again the next day is a new one
  assert.equal(sent.length, 2);
});

await test('a failure at Resend doesn’t use up the address’s three, and ends that sweep', async () => {
  for (const email of ['a@x.yz', 'b@x.yz']) { faults = [{ status: 429, name: 'daily_quota_exceeded' }]; await subscribe({ email }); }
  const start = Math.ceil(Date.now() / DAY) * DAY;
  for (let minute = 0; minute < 8; minute++) { faults = [{ status: 429, name: 'daily_quota_exceeded' }]; calls = []; await sweepMail(env, start + minute * 60000); assert.equal(calls.length, 1); }
  await sweepMail(env, start + 9 * 60000);
  assert.deepEqual(addressees().sort(), ['a@x.yz', 'b@x.yz']);
});

/* ── Links ── */
await test('opening the link changes nothing; the button confirms; twice is fine', async () => {
  await subscribe({ kind: 'digest', lang: 'ar', region: 'EG' });
  const link = linkIn(sent[0], 'confirm');
  for (const method of ['GET', 'HEAD']) {
    const res = await open(link, { method, origin: '' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('X-Robots-Tag'), 'noindex');
    assert.match(res.headers.get('Content-Security-Policy'), /form-action 'self'/);
    if (method === 'GET') { const html = await res.text(); assert.ok(html.includes('<html lang="ar" dir="rtl">') && html.includes('/assets/ff-ui.css') && html.includes(`<form method="post" action="${link.pathname}${link.search}"`) && html.includes('noindex')); }
  }
  assert.equal((await rows())[0].confirmed_at, null);
  assert.ok((await (await press(link)).text()).includes(MAIL_TEXT.ar.digestOn));
  const { confirmed_at } = (await rows())[0];
  assert.ok(confirmed_at);
  assert.equal((await press(link)).status, 200);
  assert.equal((await rows())[0].confirmed_at, confirmed_at);
});

await test('unsubscribing: the page, the button, twice, and a mail app’s one click without an Origin', async () => {
  await signUp();
  await signUp({ kind: 'digest', email: 'b@x.yz' });
  await subscribe({ kind: 'digest', email: 'c@x.yz' });
  const [a, b] = await Promise.all((await rows()).slice(0, 2).map(async r => new URL(`${ORIGIN}/api/mail/unsubscribe?t=${await signToken(env, 'unsubscribe', [r.id, 'fr'])}`)));
  const page = await (await open(a)).text();
  assert.ok(page.includes('Arrêter l’alerte pour «\u00A0Inception\u00A0»') && page.includes('method="post"'));
  assert.equal((await rows()).length, 3);
  for (let i = 0; i < 2; i++) assert.ok((await (await press(a)).text()).includes(MAIL_TEXT.fr.stopped));
  assert.ok((await (await open(a)).text()).includes(MAIL_TEXT.fr.stopped));
  for (let i = 0; i < 2; i++) {
    const res = await press(b, { origin: '', body: 'List-Unsubscribe=One-Click', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.deepEqual([res.status, await res.text()], [200, '']);
  }
  assert.deepEqual((await rows()).map(r => r.email), ['c@x.yz']);
  assert.equal((await press(leaveLink(sent.at(-1)))).status, 200);   // before confirming: "that wasn't me"
  assert.equal((await rows()).length, 0);
});

await test('a wrong, reused or borrowed token does nothing', async () => {
  await subscribe();
  await subscribe({ email: 'b@x.yz' });
  const [one, two] = await rows(), good = linkIn(sent[0], 'confirm').searchParams.get('t'), leave = leaveLink(sent[0]).searchParams.get('t');
  const mac = good.split('.').at(-1);
  const other = { ...env, MAIL_SECRET: 'other'.repeat(9) };
  const bad = ['', 'x', '.', '..', good.slice(0, -2), `${good}A`, good.replace('.US.', '.DE.'), `${two.id}.US.en.${mac}`, leave, `${one.id}.en.${mac}`, await signToken(other, 'confirm', [one.id, 'US', 'en']), `${one.id}.US.en.`, 'é.é', 'x'.repeat(5000)];
  for (const t of bad) {
    const res = await call(`confirm?t=${encodeURIComponent(t)}`, { method: 'POST', headers: { 'Accept-Language': 'de-DE,de;q=0.9' } });
    assert.equal(res.status, 404, t.slice(0, 60));
    assert.ok((await res.text()).includes(MAIL_TEXT.de.dead));
  }
  for (const t of [good, `${two.id}.en.${leave.split('.').at(-1)}`]) assert.equal((await call(`unsubscribe?t=${t}`, { method: 'POST' })).status, 404);
  assert.deepEqual((await rows()).map(r => r.confirmed_at), [null, null]);
});

await test('a film’s title can’t break out of an email or a page', async () => {
  await subscribe({ id: 666 });
  const [mail] = sent, page = await (await open(linkIn(mail, 'confirm'))).text();
  assert.ok(!/[\r\n]/.test(mail.subject) && mail.subject.includes('<script>'));   // a subject is plain text
  for (const html of [mail.html, page]) {
    assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;Sons&#39;'));
    assert.ok(!html.includes('<script'));
  }
  await press(linkIn(mail, 'confirm'));
  await alertJob(env);
  assert.ok(sent[1].html.includes('Tubi &lt;b&gt;TV&lt;/b&gt;') && !/<script|<b>/.test(sent[1].html));
});

await test('a title on TMDB, where anyone can write, can’t carry a link or turn the text round', async () => {
  films['movie/7'] = { title: 'You won! https://evil.example/x' };
  films['movie/8'] = { title: 'Win ‮now‬\u0000 at evil.com/x' };
  films['movie/9'] = { title: `Mr.Robot: ${'long '.repeat(60)}` };
  assert.equal((await subscribe({ id: 7 })).status, 400);
  await subscribe({ id: 8 });
  await subscribe({ id: 9 });
  assert.deepEqual([sent.length, sent[0].subject], [2, 'Confirm your alert for Win now at evil.‌com/x']);
  assert.ok(!/evil\.com/.test(sent[0].html + sent[0].text) && sent[1].subject.length < 150);
});

await test('confirming a row the sweep has just deleted isn’t called a success', async () => {
  await subscribe();
  const real = db.prepare;
  db.prepare = text => { if (text.startsWith('UPDATE mail_subs SET confirmed_at')) real('DELETE FROM mail_subs').run(); return real(text); };
  const res = await press(linkIn(sent[0], 'confirm'));
  assert.equal(res.status, 404);
  assert.ok((await res.text()).includes(MAIL_TEXT.en.deadBody));
});

await test('a broken unsubscribe link says how to leave all the same', async () => {
  for (const method of ['GET', 'POST']) assert.ok((await (await call('unsubscribe?t=cut-off', { method, headers: { 'Accept-Language': 'uk' } })).text()).includes(MAIL_TEXT.uk.deadStop));
});

/* ── Accounts ── */
await test('a signup with the account’s address goes when the account does, and nobody else’s', async () => {
  await db.prepare("INSERT INTO users (id, email, name, created_at) VALUES ('u1', 'Me@X.yz', 'Me', 1)").run();
  await db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at) VALUES (?1, ?2, ?3, ?3, ?4)').bind(await sha256('tok'), 'u1', Date.now(), Date.now() + DAY).run();
  const cookie = '__Host-ff_session=tok';
  await subscribe({ email: 'me@x.yz' }, { cookie });
  await subscribe({ email: 'Me@x.yz', kind: 'digest' });      // signed out, the same address
  await subscribe({ email: 'someone@x.yz' }, { cookie });   // typed by the one with the account, but not theirs
  assert.deepEqual((await rows()).map(r => [r.email, r.user_id]).sort(), [['me@x.yz', null], ['me@x.yz', 'u1'], ['someone@x.yz', null]]);
  assert.equal((await press(linkIn(sent[2], 'confirm'))).status, 200);
  const res = await handleMe({ request: new Request(`${ORIGIN}/api/me`, { method: 'DELETE', headers: { Origin: ORIGIN, Cookie: cookie } }), env, params: {} });
  assert.equal(res.status, 200);
  assert.deepEqual((await rows()).map(r => r.email), ['someone@x.yz']);
});

/* ── Jobs ── */
await test('the sweep: unconfirmed after 48 hours, alerts after a year, also while email is off', async () => {
  const now = FRIDAY;
  await seed(1, { email: 'old@x.yz', confirmed_at: now - 366 * DAY });
  await seed(1, { email: 'year@x.yz', confirmed_at: now - 363 * DAY });
  await seed(1, { email: 'reader@x.yz', kind: 'digest', title_key: '', confirmed_at: now - 900 * DAY });
  await seed(1, { email: 'slow@x.yz', confirmed_at: null });
  env.MAIL_ALERTS = env.MAIL_DIGEST = 'off';
  await sweepMail(env, now);
  assert.equal((await rows()).length, 3);
  await sweepMail(env, now + 25 * HOUR);
  assert.deepEqual((await rows()).map(r => r.email).sort(), ['reader@x.yz', 'year@x.yz']);
  assert.equal(calls.length, 0);
});

await test('services: no rentals, no duplicates, best known first', async () => {
  assert.deepEqual(servicesIn(films['movie/27205'].providers, 'US'), ['Netflix', 'Hulu']);
  assert.deepEqual(servicesIn(films['movie/27205'].providers, 'UA'), []);
  assert.deepEqual(servicesIn({ US: { ads: [{ provider_name: 'Plus with Ads', display_priority: 1 }, { provider_name: 'Plus', display_priority: 2 }], flatrate: [{ provider_name: 'Bloodstream' }] } }, 'US'), ['Plus']);
  assert.deepEqual(servicesIn(undefined, 'US'), []);
});

await test('alerts: one lookup per title, one email per person who can stream it now, then forgotten', async () => {
  await seed(3);
  await seed(2, { lang: 'de' });
  await seed(2, { region: 'UA' });
  await seed(1, { title_key: 'tv:1396', title: 'Breaking Bad', email: 'tv@x.yz' });
  await seed(1, { title_key: 'movie:404', title: 'Gone', email: 'gone@x.yz' });
  await seed(1, { email: 'unconfirmed@x.yz', confirmed_at: null });
  assert.deepEqual(await alertJob(env), { due: 5, sent: 5, failed: 0 });
  assert.deepEqual([...tmdbCalls].sort(), ['/3/movie/27205', '/3/movie/404', '/3/tv/1396']);
  assert.deepEqual([calls.length, calls[0].path, calls[0].headers['x-batch-validation']], [1, '/emails/batch', 'permissive']);
  once(addressees());
  const en = sent.find(m => m.to[0].includes('.en@')), de = sent.find(m => m.to[0].includes('.de@'));
  assert.equal(en.subject, 'Inception is now streaming');
  for (const body of [en.html, en.text]) assert.ok(body.includes('Netflix and Hulu') && body.includes('JustWatch') && body.includes('/?movie=27205') && body.includes('unsubscribe?t='));
  assert.ok(de.text.includes('Netflix und Hulu'));
  assert.equal((await rows()).length, 5);
  assert.deepEqual(await alertJob(env), { due: 0, sent: 0, failed: 0 });
});

// The Worker dies at the first matching statement after arm().
const crashAt = part => { const real = db.prepare; let armed = true; db.prepare = text => { if (armed && text.includes(part)) { armed = false; throw new Error('crash'); } return real(text); }; };

await test('alerts: a crash between sending and recording doesn’t send twice', async () => {
  await seed(150);
  await seed(1, { title_key: 'tv:1396', title: 'Breaking Bad', email: 'tv@x.yz' });
  crashAt('DELETE FROM mail_subs WHERE id IN');
  await assert.rejects(alertJob(env), /crash/);
  assert.equal(sent.length, 100);
  tmdbCalls = [];
  assert.deepEqual(await alertJob(env, { leftovers: true }), { due: 100, sent: 100, failed: 0 });
  assert.deepEqual([sent.length, tmdbCalls], [100, ['/3/movie/27205']]);
  await alertJob(env);
  assert.equal(sent.length, 150);
  once(addressees());
  assert.equal((await rows()).length, 1);
});

await test('alerts: over the quota, everyone stays on the list and the next run is a new request', async () => {
  await seed(2);
  faults = [{ status: 429, name: 'daily_quota_exceeded' }];
  assert.deepEqual(await alertJob(env), { due: 2, sent: 0, failed: 2 });
  assert.deepEqual([calls.length, (await rows()).map(r => r.last_issue)], [1, [null, null]]);
  assert.deepEqual(await alertJob(env), { due: 2, sent: 2, failed: 0 });
  assert.notEqual(calls[0].key, calls[1].key);
});

await test('alerts: the ones Resend turns down inside an accepted batch stay on the list', async () => {
  await seed(4);
  faults = [{ accepted: true, bad: [1, 3] }];
  assert.deepEqual(await alertJob(env), { due: 4, sent: 2, failed: 2 });
  assert.deepEqual((await rows()).map(r => r.last_issue), [null, null]);
  assert.deepEqual(await alertJob(env), { due: 2, sent: 2, failed: 0 });
  once(addressees());
});

await test('alerts and digest: the same cron started twice sends one each', async () => {
  stock();
  await seed(120);
  await readers(120);
  await Promise.all([alertJob(env), alertJob(env), digestJob(env, FRIDAY), digestJob(env, FRIDAY)]);
  assert.equal(sent.length, 240);
  once(sent.map(m => m.to[0] + m.subject));
});

await test('alerts: a lost batch that then meets the quota is still the same batch the day after', async () => {
  await seed(3);
  crashAt('DELETE FROM mail_subs WHERE id IN');
  await assert.rejects(alertJob(env), /crash/);
  faults = [{ status: 429, name: 'daily_quota_exceeded' }];
  await alertJob(env, { leftovers: true });
  await alertJob(env);
  assert.deepEqual([sent.length, (await rows()).length], [3, 0]);
});

await test('alerts: a lost batch that can’t be put together again: nobody twice, nobody forgotten', async () => {
  for (const arrived of [true, false]) {
    await fresh();
    await seed(2);
    await seed(1, { title_key: 'tv:1396', title: 'Breaking Bad', email: 'tv@x.yz' });
    films['tv/1396'].providers = { US: { flatrate: [{ provider_name: 'Netflix' }] } };
    if (arrived) crashAt('DELETE FROM mail_subs WHERE id IN'); else faults = Array(4).fill({ drop: true });
    await alertJob(env).catch(() => {});
    const series = films['tv/1396'];
    films['tv/1396'] = 'down';
    await alertJob(env, { leftovers: true });
    films['tv/1396'] = series;
    await alertJob(env);
    assert.deepEqual([addressees().length, (await rows()).length], [3, 0], String(arrived));
    once(addressees());
  }
});

await test('the jobs send nothing while the site can’t read the worker’s links', async () => {
  stock();
  await seed(1);
  await readers(1);
  faults = [{ status: 429, name: 'daily_quota_exceeded' }];
  await subscribe();
  calls = [];
  const worker = { ...env, MAIL_SECRET: 'another'.repeat(6) };
  assert.equal((await alertJob(worker)).failed, 1);
  assert.equal((await digestJob(worker, FRIDAY)).failed, 1);
  await sweepMail(worker, Date.now() + 180000);
  assert.equal(calls.length, 0);
  assert.equal((await alertJob(env)).sent, 1);
});

await test('alerts: 1,200 titles arriving on one day stay under D1’s 1,000 queries a run', async () => {
  for (let i = 1; i <= 1200; i++) { films[`movie/${i}`] = { title: `F${i}`, providers: { US: { free: [{ provider_name: 'Tubi' }] } } }; await seed(1, { title_key: `movie:${i}`, email: `q${i}@x.yz` }); }
  let queries = 0;
  const real = db.prepare;
  db.prepare = text => { queries++; return real(text); };
  assert.equal((await alertJob(env)).sent, 1200);
  assert.ok(queries < 100, String(queries));
});

await test('alerts: one title TMDB can’t answer for doesn’t stop the others', async () => {
  await seed(1);
  await seed(1, { title_key: 'tv:1396', title: 'Breaking Bad', email: 'tv@x.yz' });
  films['tv/1396'] = 'down';
  assert.deepEqual(await alertJob(env), { due: 1, sent: 1, failed: 0 });
  assert.equal((await rows()).length, 1);
});

await test('digest: three films, each reader’s language and country, the postal address, one click to leave', async () => {
  stock();
  await readers(1);
  await readers(1, { lang: 'uk', region: 'UA' });
  await readers(1, { lang: 'ar', region: 'EG' });
  await readers(1, { email: 'unconfirmed@x.yz', confirmed_at: null });
  await seed(1);
  assert.deepEqual(await digestJob(env, FRIDAY), { due: 3, sent: 3, failed: 0 });
  const [en, uk, ar] = ['en', 'uk', 'ar'].map(l => sent.find(m => m.to[0].includes(`.${l}@`)));
  assert.equal(idsIn(en).length, 3);
  assert.deepEqual(idsIn(en), idsIn(uk));
  for (const word of ['Safe bet', 'Surprise', 'Comfort pick', 'On Hulu', 'Example St 1', '12345 Town', 'JustWatch', 'TMDB 8.1', '122 min', 'you signed up on FindFilm.ai', 'unsubscribe?t=']) assert.ok(en.html.includes(word) && en.text.includes(word), word);
  assert.ok(uk.subject.startsWith('На вихідні: Film') && uk.subject.includes('[uk-UA]') && uk.text.includes('8,1') && uk.text.includes(MAIL_TEXT.uk.digestNone) && !uk.text.includes('Hulu'));
  assert.ok(ar.html.includes('dir="rtl"') && ar.html.includes('align="right"'));
  assert.equal(en.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.ok(sent.every(m => Buffer.byteLength(m.html) < 100000));   // Gmail cuts longer ones
  assert.deepEqual(await digestJob(env, FRIDAY + HOUR), { due: 0, sent: 0, failed: 0 });
  assert.equal((await rows()).length, 5);
});

await test('digest: a crash between sending and recording, and someone leaving meanwhile, still means once each', async () => {
  stock();
  await readers(250);
  crashAt('UPDATE mail_subs SET last_sent_at');
  await assert.rejects(digestJob(env, FRIDAY), /crash/);
  assert.equal(sent.length, 100);
  await db.prepare('DELETE FROM mail_subs WHERE email = ?1').bind(sent[5].to[0]).run();   // that batch's content is now different
  await readers(1, { email: 'new@x.yz' });                                                // and so would be a batch counted afresh
  assert.equal((await digestJob(env, FRIDAY + HOUR)).failed, 0);
  assert.equal(sent.length, 251);
  once(addressees());
  assert.equal(new Set(sent.map(m => idsIn(m).join())).size, 1);
  assert.equal((await digestJob(env, FRIDAY + HOUR)).due, 0);
});

await test('digest: a crash before sending loses nobody', async () => {
  stock();
  await readers(3);
  faults = [{ drop: true }, { drop: true }, { drop: true }, { drop: true }];
  assert.deepEqual(await digestJob(env, FRIDAY), { due: 3, sent: 0, failed: 3 });
  assert.ok((await rows()).every(r => r.last_issue && !r.last_sent_at));   // unknown: the second run must use the same key
  assert.deepEqual(await digestJob(env, FRIDAY + HOUR), { due: 3, sent: 3, failed: 0 });
  assert.equal(new Set(calls.map(c => c.key)).size, 1);
});

await test('digest: the second run sends only what the first didn’t finish', async () => {
  stock();
  await readers(250);
  faults = [undefined, { status: 429, name: 'daily_quota_exceeded' }];
  assert.deepEqual(await digestJob(env, FRIDAY), { due: 250, sent: 100, failed: 100 });
  assert.deepEqual(await digestJob(env, FRIDAY + HOUR), { due: 150, sent: 150, failed: 0 });
  once(addressees());
  assert.equal(sent.length, 250);
});

await test('digest: no film comes back within eight issues, and the date alone decides the films', async () => {
  stock();
  await readers(1);
  const issues = [];
  for (let week = 0; week < 9; week++) { sent = []; await digestJob(env, FRIDAY + week * 7 * DAY); issues.push(idsIn(sent[0])); }
  once(issues.flat());
  const past = JSON.parse(env.MOVIES_CACHE.map.get('mail:past'));
  assert.deepEqual([past.length, past.at(-1).ids], [8, issues.at(-1)]);
  await fresh();
  stock();
  await readers(1);
  await digestJob(env, FRIDAY);
  assert.deepEqual(idsIn(sent[0]), issues[0]);
});

await test('digest: nobody signed up means no work', async () => {
  await digestJob(env, FRIDAY);
  assert.equal(tmdbCalls.length + calls.length + env.MOVIES_CACHE.map.size, 0);
});

/* ── The Worker around the jobs ── */
await test('every cron has a job, the switches agree, and /sync-now needs its key and can’t reach email', async () => {
  const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  const worker = (await import('../sync-worker.js')).default, toml = read('sync-worker.toml'), pages = read('wrangler.toml');
  const crons = JSON.parse(toml.match(/^crons = (\[.*\])$/m)[1]), source = read('sync-worker.js');
  for (const cron of crons) assert.ok(source.includes(`'${cron}'`), cron);
  assert.ok(crons.includes('0 15 * * FRI') && !crons.some(c => /\d$/.test(c.split(' ')[4])));
  const switches = text => [...text.matchAll(/^MAIL_\w+\s*=.*$/gm)].map(m => m[0].replace(/\s+/g, ' '));
  assert.equal(switches(pages).length, 6);
  assert.ok(!switches(pages + toml).some(l => l.startsWith('MAIL_POSTAL')), 'the postal address is a secret, not a var');
  assert.deepEqual(switches(pages), switches(toml));

  stock();
  await seed(1);
  await readers(1);
  const ask = (key, has, phase = 'rx') => worker.fetch(new Request(`https://w.example/sync-now?phase=${phase}`, { headers: key === undefined ? {} : { 'X-Sync-Key': key } }), new Proxy({ SYNC_KEY: has }, { get: (o, k) => (k in o ? o[k] : assert.fail(`ran: ${String(k)}`)) }), { waitUntil: () => assert.fail('ran') });
  for (const [key, has] of [[undefined, undefined], ['', ''], ['x', undefined], [undefined, 'k'], ['', 'k'], ['K', 'k'], ['kk', 'k']]) {
    for (const phase of ['rx', 'vibe', 'cards', 'popular', '0']) assert.equal((await ask(key, has, phase)).status, 404, `${key} for ${has}`);
  }
  for (const phase of ['mail', 'alerts', 'digest', 'sweep', 'alertJob']) {
    await worker.fetch(new Request(`https://w.example/sync-now?phase=${phase}`, { headers: { 'X-Sync-Key': 'k' } }), { ...env, SYNC_KEY: 'k', AI: null, USERS: new Proxy({}, { get() { throw new Error('touched the mailing list'); } }) }, { waitUntil: p => waits.push(p.catch(e => assert.ok(!/mailing list/.test(e.message)))) });
    await settle();
  }
  assert.equal(calls.length, 0);

  const run = async cron => { await worker.scheduled({ cron }, env, { waitUntil: p => waits.push(p) }); await settle(); };
  await run('0 14 * * *');
  assert.equal(sent.length, 1);
  await run('0 15 * * FRI');
  assert.equal(sent.length, 2);
  await run('0 16 * * FRI');
  await run('0 15 * * *');
  await run('* * * * *');
  assert.equal(sent.length, 2);
});

log(`\n${passed} passed`);
