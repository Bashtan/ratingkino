/* Tests what keeps the main API (functions/api/[[path]].js) from being used against the site: limits on whatever
   makes a model work (functions/_lib/limit.js), other sites' pages, links to music (functions/_lib/music.js), and
   titles that visitors send for pages others see. Also which requests are for a person's films, and what is no request.
     node --no-warnings tools/guard-test.mjs
   TMDB, the models and the other sites are stand-ins; the database is SQLite through tools/fake-d1.mjs. */
import assert from 'node:assert/strict';
import { fakeD1 } from './fake-d1.mjs';
import { onRequest } from '../functions/api/[[path]].js';
import { metaTags, musicLink, musicMeta } from '../functions/_lib/music.js';

let passed = 0;
const say = console.log;
const test = async (name, fn) => { await fn(); passed += 1; say('ok  ', name); };
console.log = console.error = console.warn = () => {};

const film = (id, title, more = {}) => ({ id, title, original_title: title, release_date: '1999-10-15', poster_path: `/p${id}.jpg`, overview: 'Plot.', genre_ids: [18], vote_count: 9000, vote_average: 8, ...more });
const TITLES = {
  'movie/550': { ...film(550, 'Fight Club'), translations: { translations: [{ iso_639_1: 'uk', data: { title: 'Бійцівський клуб' } }] }, credits: { cast: [], crew: [] } },
  'movie/1396': film(1396, 'Mirror', { release_date: '1975-03-07' }),
  'tv/1396': { id: 1396, name: 'Breaking Bad', original_name: 'Breaking Bad', first_air_date: '2008-01-20', poster_path: '/bb.jpg', translations: { translations: [{ iso_639_1: 'uk', data: { name: 'Пуститися берега' } }] } },
};
let tmdbStatus = 200, opened = [], redirect = {}, reddit = [];
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  opened.push([url.href, init]);
  if (url.hostname === 'api.themoviedb.org') {
    if (tmdbStatus !== 200) return new Response('{}', { status: tmdbStatus });
    const path = url.pathname.slice(2);
    if (path === '/search/person') return Response.json({ results: [{ id: 7, name: url.searchParams.get('query'), popularity: 20 }] });
    if (path === '/person/7/movie_credits') return Response.json({ cast: [film(1, 'A Short', { vote_count: 25, vote_average: 9.4 }), film(2, 'The Famous One', { vote_count: 20000, vote_average: 7.9 })], crew: [film(3, 'Directed', { job: 'Director', vote_count: 15000, vote_average: 8.4 }), film(4, 'Produced', { job: 'Producer' })] });
    if (path.startsWith('/search/')) return Response.json({ results: [], total_results: 0, total_pages: 1 });
    const one = TITLES[path.slice(1)];
    return one ? Response.json(one) : path.startsWith('/discover') || path.startsWith('/movie/') && !/\d$/.test(path) ? Response.json({ results: [film(90, 'Popular')] }) : new Response('{}', { status: 404 });
  }
  if (url.hostname.endsWith('reddit.com')) {
    if (url.pathname.includes('access_token')) return Response.json({ access_token: 'x', expires_in: 3600 });
    reddit.push(url.searchParams.get('q'));
    return Response.json({ data: { children: [] } });
  }
  if (redirect[url.href]) return new Response('', { status: 302, headers: { Location: redirect[url.href] } });
  return new Response('<html><head><meta property="og:title" content="Blinding Lights"><meta property="og:description" content="The Weeknd &amp; friends"></head>');
};
const fakeKV = () => { const m = new Map(); return { m, get: async (k, as) => (m.has(k) ? (as === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } }; };
// A model that answers everything with the same JSON, and counts.
let aiCalls = 0, answer = {};
const AI = { run: async (model, input) => {
  aiCalls++;
  if (Array.isArray(input.text)) return { data: input.text.map(() => [0.1, 0.2]) };
  if (input.contexts) return { response: [] };
  return { response: JSON.stringify(answer), translated_text: 'x' };
} };
const VECTORIZE = {
  query: async () => ({ matches: [11, 12, 13, 14, 15, 16, 17].map(i => ({ id: `m${i}`, score: 0.5, metadata: { t: `Film ${i}`, p: '/x.jpg', year: 2001, votes: 5000, rating: 75, g: '18', vt: 'slow', f: 'A feel.', o: 'Plot.' } })) }),
  getByIds: async () => [],
};
const world = (more = {}) => ({ TMDB_KEY: 't', AI, VECTORIZE, MOVIES_CACHE: fakeKV(), USERS: fakeD1(), DB: pitches(), ...more });
const pitches = () => { const rows = []; return { rows, prepare: () => ({ bind: (...v) => ({ run: async () => { rows.push(v); return { meta: { changes: 1 } }; } }) }) }; };

async function call(path, { body, method = body ? 'POST' : 'GET', origin = 'https://findfilm.ai', ip = '1.2.3.4', host = 'findfilm.ai', headers = {} } = {}, env) {
  const form = body instanceof FormData;
  const request = new Request(`https://${host}/api/${path}`, { method, body: body && (form ? body : JSON.stringify(body)), headers: { 'CF-Connecting-IP': ip, ...(origin === null ? {} : { Origin: origin }), ...(form ? {} : { 'Content-Type': 'application/json' }), ...headers } });
  const waits = [];
  const res = await onRequest({ request, env, params: { path: path.split('?')[0].split('/') }, waitUntil: p => waits.push(p) });
  const text = await res.text();
  await Promise.all(waits);
  return { status: res.status, headers: res.headers, data: (() => { try { return JSON.parse(text); } catch { return text; } })() };
}

/* ── Limits ── */
const PAID = [   // [route, a request that can't come from the cache, how many in ten minutes]
  ['vibe-search', i => ({ query: `a quiet film about a lighthouse ${i}` }), 60],
  ['ai-search', i => ({ query: `a quiet film about a lighthouse ${i}` }), 60],
  ['vibe-check', i => ({ url: `https://open.spotify.com/track/${i}` }), 60],
  ['vibe-check', () => { const form = new FormData(); form.set('image', new File([new Uint8Array([0xff, 0xd8, 0xff])], 'a.jpg', { type: 'image/jpeg' })); return form; }, 60],
  ['taste-dna', () => ({ films: Array.from({ length: 10 }, (_, i) => ({ title: `Film ${i}`, year: 2000 })) }), 60],
  ['group-picker', i => ({ people: ['comedies', `horror ${i}`] }), 60],
  ['fit-summary', i => ({ type: 'movie', id: 550, title: 'Fight Club', lang: 'en' }), 60],
  ['vibe-dial', i => ({ dial: { mood: 1 }, text: `words ${i}` }), 120],
  ['tonight', i => ({ genres: [18], day: '2026-12-17' }), 120],
  ['translate', i => ({ text: `Some plot ${i}`, targetLang: 'uk' }), 120],
];
await test('past its limit, what makes a model work answers 429 and when to come back, and the model rests', async () => {
  for (const [route, body, limit] of PAID) {
    const env = world();
    let first429 = 0, res;
    for (let i = 1; i <= limit + 2 && !first429; i++) {
      env.MOVIES_CACHE.m.clear();
      env.MOVIES_CACHE.m.set('new-releases', JSON.stringify([{ id: 1, title: 'New One', genres: ['Drama'], desc: 'Plot.' }]));
      res = await call(route, { body: body(i) }, env);
      if (res.status === 429) first429 = i;
    }
    assert.equal(first429, limit + 1, route);
    const before = aiCalls;
    res = await call(route, { body: body('again') }, env);
    assert.deepEqual([res.status, res.data, aiCalls - before], [429, { error: 'limit' }, 0], route);
    const wait = Number(res.headers.get('Retry-After'));
    assert.ok(wait > 0 && wait <= 600, `${route} ${wait}`);
    assert.equal(res.headers.get('Access-Control-Allow-Origin') !== null, true, 'the page can read the answer');
    assert.notEqual((await call(route, { body: body('other'), ip: '5.6.7.8' }, env)).status, 429, 'another connection');
  }
});
await test('an answer from the cache counts nothing, and is still given past the limit', async () => {
  const env = world(), same = { body: { query: 'a quiet film about a lighthouse' } };
  answer = { english: 'a quiet film about a lighthouse', films: [{ id: 1, fit: 3, pitch: 'So calm.', tags: ['sea'] }], message: 'Here.', match: 'exact', kind: 'plenty', guesses: [] };
  assert.equal((await call('vibe-search', same, env)).status, 200);
  for (let i = 0; i < 70; i++) assert.equal((await call('vibe-search', same, env)).data.cached, true);
  for (let i = 0; i < 60; i++) await call('vibe-search', { body: { query: `other ${i}` } }, env);
  assert.equal((await call('vibe-search', { body: { query: 'one more' } }, env)).status, 429);
  assert.equal((await call('vibe-search', same, env)).status, 200);
});
await test('a search handed over to the other path counts once', async () => {
  const env = world();
  answer = { english: 'films with Tom Hanks', route: 'person', person: 'Tom Hanks', intent: 'actor_search', actor_name: 'Tom Hanks', english_query: 'films with Tom Hanks' };
  for (let i = 0; i < 5; i++) { env.MOVIES_CACHE.m.clear(); assert.equal((await call('vibe-search', { body: { query: 'films with tom hanks' } }, env)).status, 200); }
  assert.deepEqual((await env.USERS.prepare('SELECT count FROM rate_limits').all()).results.map(r => r.count), [5, 5]);
});
await test('a day has its own limit, and nothing stored says whose count it is', async () => {
  const env = world(), now = Date.now;
  let at = Math.ceil(now() / 86400000) * 86400000, over = 0;
  Date.now = () => at;
  for (let i = 0; i < 420; i++) { at += 60000; if ((await call('translate', { body: { text: `t${i}`, targetLang: 'uk' } }, env)).status === 429) over++; }
  assert.equal(over, 0, 'small models: 1,200 a day');
  over = 0;
  at = Math.ceil(at / 86400000) * 86400000;
  for (let i = 0; i < 420; i++) { at += 60000; if ((await call('taste-dna', { body: PAID.find(p => p[0] === 'taste-dna')[1]() }, env)).status === 429) over++; }
  Date.now = now;
  assert.equal(over, 20);
  const stored = JSON.stringify((await env.USERS.prepare('SELECT * FROM rate_limits').all()).results);
  assert.ok(!stored.includes('1.2.3.4'));
});
await test('tries refused in a busy ten minutes don\'t use up the day, and the day\'s 429 says when it ends', async () => {
  const env = world(), now = Date.now, body = () => PAID.find(p => p[0] === 'taste-dna')[1]();
  let at = Math.ceil(now() / 86400000) * 86400000 + 1000;
  Date.now = () => at;
  const served = [];
  for (const tries of [300, 60, 60]) {
    let ok = 0;
    for (let i = 0; i < tries; i++) if ((await call('taste-dna', { body: body() }, env)).status !== 429) ok++;
    served.push(ok);
    at += 600000;
  }
  assert.deepEqual(served, [60, 60, 60]);
  for (let i = 0; i < 4; i++) { for (let j = 0; j < 60; j++) await call('taste-dna', { body: body() }, env); at += 600000; }
  const res = await call('taste-dna', { body: body() }, env);
  Date.now = now;
  assert.equal(res.status, 429);
  assert.ok(+res.headers.get('Retry-After') > 3600, res.headers.get('Retry-After'));
});
await test('without the database, or with a slow or broken one, people get their answer', async () => {
  const hang = { prepare: () => ({ bind: () => ({ first: () => new Promise(() => {}) }) }) }, broken = { prepare: () => { throw new Error('down'); } };
  for (const [USERS, most] of [[undefined, 500], [broken, 500], [hang, 1500]]) {
    const t = Date.now();
    assert.equal((await call('translate', { body: { text: 'Plot', targetLang: 'uk' } }, world({ USERS }))).status, 200);
    assert.ok(Date.now() - t < most);
  }
});
await test('nothing is counted on localhost', async () => {
  const env = world();
  for (let i = 0; i < 65; i++) assert.notEqual((await call('ai-search', { body: { query: `q${i}` }, host: 'localhost:8284', origin: 'http://localhost:8284' }, env)).status, 429);
});
await test('typing in a search box goes on past the limit, without the model', async () => {
  const env = world();
  answer = { titles: [] };
  const spent = async i => { const n = aiCalls, res = await call(`title-search?q=inceptoin${i}&lang=en-US`, {}, env); assert.equal(res.status, 200); return aiCalls - n; };
  for (let i = 0; i < 60; i++) assert.equal(await spent(i), 1);
  assert.equal(await spent('x'), 0);
  const q = 'a slow film about two old friends by the sea';
  const n = aiCalls;
  assert.equal((await call(`search?q=${encodeURIComponent(q)}&semantic=1`, {}, env)).status, 200);
  assert.equal(aiCalls, n);
});

/* ── Other sites ── */
await test('a POST from another site’s page is refused; ours, old and new, and scripts are not', async () => {
  answer = {};
  for (const [origin, status] of [['https://evil.example', 403], ['https://findfilm.ai.evil.example', 403], ['null', 403], ['', 403], ['https://notratingkino.com', 403],
    ['https://findfilm.ai', 200], ['https://www.findfilm.ai', 200], ['https://ratingkino.com', 200], ['https://www.ratingkino.com', 200], ['https://abc.ratingkino.pages.dev', 200], [null, 200]]) {
    const before = aiCalls, res = await call('translate', { body: { text: 'Plot', targetLang: 'uk' }, origin }, world());
    assert.deepEqual([res.status, aiCalls > before], [status, status === 200], String(origin));
  }
  assert.equal((await call('translate', { body: { text: 'Plot', targetLang: 'uk' }, origin: 'http://localhost:8300', host: 'localhost:8284' }, world())).status, 200, 'the same machine');
  const before = aiCalls;
  assert.equal((await call('title-search?q=inceptoin', { origin: 'https://evil.example' }, world())).status, 200);
  assert.equal(aiCalls, before, 'a GET works for them, without the model');
});

/* ── Links to music ── */
await test('only Spotify and YouTube are opened, whatever a redirect says', async () => {
  for (const bad of ['http://127.0.0.1:8391/x', 'http://169.254.169.254/latest', 'https://open.spotify.com.evil.example/', 'https://evil.example/?open.spotify.com', 'https://a:b@open.spotify.com/', 'https://open.spotify.com:8443/', 'ftp://youtu.be/x', 'youtube', '']) {
    opened = [];
    assert.equal((await call('vibe-check', { body: { url: bad } }, world())).status, 400, bad);
    assert.equal(opened.length, 0, bad);
  }
  assert.equal(musicLink('http://youtu.be/abc').href, 'https://youtu.be/abc');
  redirect = { 'https://spotify.link/a': 'https://open.spotify.com/track/1', 'https://spotify.link/b': 'http://127.0.0.1/admin', 'https://spotify.link/c': 'https://spotify.link/c' };
  assert.equal(await musicMeta(musicLink('https://spotify.link/a')), 'Blinding Lights — The Weeknd & friends');
  opened = [];
  assert.equal(await musicMeta(musicLink('https://spotify.link/b')), '');
  assert.deepEqual(opened.map(([href, init]) => [href, init.redirect]), [['https://spotify.link/b', 'manual']]);
  opened = [];
  assert.equal(await musicMeta(musicLink('https://spotify.link/c')), '');
  assert.ok(opened.length <= 6);
  redirect = {};
});
await test('a page of any shape is read once, and no more than two megabytes of it', async () => {
  for (const bad of ['<meta ', '<meta a="', '<meta property=\'og:title\' ', `<meta ${'a '.repeat(50)}`]) {
    const t = performance.now();
    metaTags(bad.repeat(Math.ceil(1500000 / bad.length)));
    assert.ok(performance.now() - t < 300, bad);
  }
  assert.deepEqual(metaTags(`<meta content='It&#39;s "on" > now' property=og:title><meta name="og:title" content="second"><meta property="og:description" content="a &unknown; b &#x1F3B5;">`), { 'og:title': 'It\'s "on" > now', 'og:description': 'a &unknown; b 🎵' });
  const real = globalThis.fetch;
  let given = 0;
  globalThis.fetch = async () => new Response(new ReadableStream({ pull(c) { given += 65536; c.enqueue(new Uint8Array(65536).fill(97)); } }));
  assert.equal(await musicMeta(musicLink('https://youtu.be/endless')), '');
  assert.ok(given < 2300000, `read ${given}`);
  globalThis.fetch = real;
});

/* ── What visitors send for others to see ── */
await test('a vote page has TMDB’s title, year and picture, whatever was sent', async () => {
  const made = async body => { const env = world(); const res = await call('pitch', { body }, env); return [res.status, env.DB.rows[0]?.slice(1, 5)]; };
  assert.deepEqual(await made({ movieId: 550, title: 'Buy pills at evil.example', year: '2030', poster: 'https://evil.example/x.jpg' }), [200, [550, 'Fight Club', '1999', 'https://image.tmdb.org/t/p/w500/p550.jpg']]);
  assert.deepEqual(await made({ movieId: 550, title: 'Бійцівський клуб', year: '1999', poster: 'https://image.tmdb.org/t/p/w500/uk.jpg' }), [200, [550, 'Бійцівський клуб', '1999', 'https://image.tmdb.org/t/p/w500/uk.jpg']]);
  assert.deepEqual(await made({ movieId: 1396, title: 'Breaking Bad', poster: 'https://image.tmdb.org/t/p/w500/bb.jpg' }), [200, [1396, 'Breaking Bad', '2008', 'https://image.tmdb.org/t/p/w500/bb.jpg']], 'a series, from a page that doesn’t say so');
  assert.deepEqual(await made({ movieId: 1396, title: 'Пуститися берега' }), [200, [1396, 'Пуститися берега', '2008', 'https://image.tmdb.org/t/p/w500/bb.jpg']]);
  assert.deepEqual(await made({ movieId: 1396, title: 'Anything', type: 'tv' }), [200, [1396, 'Breaking Bad', '2008', 'https://image.tmdb.org/t/p/w500/bb.jpg']]);
  assert.deepEqual(await made({ movieId: 999999999, title: 'Anything' }), [404, undefined]);
  tmdbStatus = 500;
  assert.deepEqual(await made({ movieId: 550, title: 'Fight Club' }), [502, undefined], 'TMDB silent: nothing is made from what was sent');
  tmdbStatus = 200;
});
await test('twenty vote pages a day for one connection', async () => {
  const env = world();
  for (let i = 0; i < 20; i++) assert.equal((await call('pitch', { body: { movieId: 550, title: 'Fight Club' } }, env)).status, 200);
  assert.equal((await call('pitch', { body: { movieId: 550, title: 'Fight Club' } }, env)).status, 429);
  assert.equal(env.DB.rows.length, 20);
});
await test('reviews are looked for, and kept, under TMDB’s title', async () => {
  const env = world({ REDDIT_CLIENT_ID: 'a', REDDIT_CLIENT_SECRET: 'b' });
  reddit = [];
  await call('reddit/reviews?tmdb_id=550&title=Evil%22%20OR%20pills', {}, env);
  assert.match(reddit[0], /^title:"Fight Club" /);
  assert.deepEqual([...env.MOVIES_CACHE.m.keys()].filter(k => k.startsWith('reddit:reviews')), ['reddit:reviews:v2:movie:550']);
  assert.equal((await call('reddit/reviews?tmdb_id=999999999&title=Evil', {}, env)).status, 404);
  assert.equal(reddit.length, 1);
});
await test('a take on a film is kept only when TMDB’s facts were there', async () => {
  const lines = 'forYou: People who like films like this will love how it builds toward its strange, violent end.\nexperience: It moves fast, jokes darkly, and leaves you a little dizzy by the time it is over.\nskipIf: You have no patience for bare-knuckle violence or an unreliable voice telling the story.';
  const env = world({ AI: { run: async () => { aiCalls++; return { response: lines }; } } }), body = { type: 'movie', id: 550, title: 'Buy pills', overview: 'evil.example', lang: 'en' };
  const kept = () => [...env.MOVIES_CACHE.m.keys()].filter(k => k.startsWith('fit')).length;
  tmdbStatus = 500;
  await call('fit-summary', { body }, env);
  assert.equal(kept(), 0);
  tmdbStatus = 200;
  const before = aiCalls;
  assert.equal((await call('fit-summary', { body: { ...body, id: 999999999 } }, env)).status, 404);
  assert.deepEqual([aiCalls - before, kept()], [0, 0]);
});

/* ── What a request is for ── */
await test('only a person’s name leads to their films; with a plot beside it the curator is asked', async () => {
  const route = async (query, english, person, userLanguage) => {
    const env = world();
    answer = { english, route: 'person', person, userLanguage, user_language: userLanguage, intent: 'actor_search', actor_name: person, english_query: english, kind: 'plenty', guesses: [], films: [] };
    const { data } = await call('vibe-search', { body: { query } }, env);
    if (/[іїєґ]/i.test(query)) assert.equal(data.userLanguage, 'uk', query);
    return data.personName ? data.movies.map(m => m.id) : 'search';
  };
  for (const [query, english, person, lang] of [['tom hanks', 'films with Tom Hanks', 'Tom Hanks'], ['best movies with tom hanks', 'the best movies starring Tom Hanks', 'Tom Hanks'], ['фільми з Томом Генксом', 'films with Tom Hanks', 'Tom Hanks'], ['something with penelope cruz', 'a sensual movie starring Penélope Cruz', 'Penélope Cruz'], ['filme mit tom hanks', 'films with Tom Hanks', 'Tom Hanks', 'de']]) {
    assert.deepEqual(await route(query, english, person, lang), [3, 2, 1], query);   // what they directed too, and a short after the film people know
  }
  for (const [query, english, person, lang] of [['jim carrey cannot lie', 'a film where Jim Carrey cannot lie', 'Jim Carrey'], ['the one where leonardo dicaprio is on a ship that sinks', 'Leonardo DiCaprio on a sinking ship', 'Leonardo DiCaprio'], ['Сандра Баллок у відкритому космосі', 'Sandra Bullock stranded in space', 'Sandra Bullock'], ['sandra bullock allein im weltall', 'Sandra Bullock alone in space', 'Sandra Bullock', 'de'], ['jim carrey cannot lie', 'a film with Jim Carrey', 'Jim Carrey', 'en']]) {
    assert.equal(await route(query, english, person, lang), 'search', query);
  }
});
await test('what nobody can have meant is answered as no request, and a short real one is not', async () => {
  const match = async (query, english) => { answer = { english, kind: 'plenty', guesses: [], films: [{ id: 1, fit: 3 }], match: 'exact', message: 'Here you go!' }; return (await call('vibe-search', { body: { query } }, world())).data.match; };
  for (const [query, english] of [['a', 'a film'], ['zzzz', 'a sleepy film'], ['qwrtpsdf', 'a film'], ['ываывааыв', 'a film'], ['bbbb kkkk', 'a film'], ['asdfghjkl', 'a film about A. S. D. F.'], ['фывапр', 'a film'], ['Йцукен', 'a film'], ['flurbix', "I'm looking for a film"]]) assert.equal(await match(query, english), 'none', query);
  for (const [query, english] of [['sad', 'a sad film'], ['movie', "I'm looking for a film"], ['фільм', "I'm looking for a film"], ['жах', 'a horror film'], ['爱', 'a love story'], ['حب', 'a love story'], ['TMNT', 'a film about ninja turtles'], ['RRR', 'two revolutionaries in 1920s India'], ['Power', 'a film about power'], ['1917', 'a war film'], ['something good tonight', "I'm looking for a film"]]) assert.equal(await match(query, english), 'exact', query);
});

say(`\n${passed} passed`);
