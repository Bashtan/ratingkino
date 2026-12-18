/* Tests the Share Card route, functions/og/[[path]].js: its addresses, what it stores and for how long.
     node --no-warnings tools/og-test.mjs
   The drawing is real (the same WebAssembly files as the Worker); TMDB, OMDb, the pictures and KV are stand-ins. */
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// Node can't import a .wasm file as the compiled module wrangler makes of it, and takes some packages' .js for CommonJS.
registerHooks({
  load(url, context, next) {
    if (url.endsWith('.wasm')) return { format: 'module', shortCircuit: true, source: `import { readFileSync } from 'node:fs'; export default new WebAssembly.Module(readFileSync(${JSON.stringify(fileURLToPath(url))}));` };
    if (/jsquash|yoga-wasm-web|resvg-wasm|\/functions\/og\//.test(url)) return { format: 'module', shortCircuit: true, source: readFileSync(fileURLToPath(url), 'utf8') };
    return next(url, context);
  },
});
const { onRequestGet } = await import('../functions/og/[[path]].js');

const film = { title: 'Film', release_date: '2001-01-01', runtime: 60, imdb_id: 'tt1', vote_average: 7.96, vote_count: 500, poster_path: '/p.png', backdrop_path: '/b.png' };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const critics = { imdbRating: '8.8', Metascore: '74', Ratings: [{ Source: 'Rotten Tomatoes', Value: '87%' }] };
const puts = [], cached = [], asked = [];
let stored;
globalThis.caches = { default: { match: async () => null, put: async request => { cached.push(request.url); } } };
console.warn = () => {};

async function get(path, { tmdb = () => film, omdb = critics, picture = png, kept = null } = {}) {
  puts.length = cached.length = asked.length = 0;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    asked.push([url, init]);
    const answer = url.hostname === 'api.themoviedb.org' ? tmdb(url.searchParams.get('language')) : url.hostname === 'www.omdbapi.com' ? omdb : picture;
    if (typeof answer === 'number') return new Response('', { status: answer });
    return answer === png ? new Response(png, { headers: { 'Content-Type': 'image/png' } }) : Response.json(answer);
  };
  const url = new URL(`https://findfilm.ai/og/${path}`);
  return onRequestGet({
    request: new Request(url), params: { path: url.pathname.split('/').slice(2) }, waitUntil() {},
    env: {
      TMDB_KEY: 't', OMDB_KEY: 'o',
      ASSETS: { fetch: async u => new Response(readFileSync(new URL(`..${new URL(u).pathname}`, import.meta.url))) },
      MOVIES_CACHE: {
        getWithMetadata: async () => kept || { value: null, metadata: null },
        put: async (key, value, { expirationTtl, metadata }) => { puts.push([key, expirationTtl]); stored = { value, metadata }; },
      },
    },
  });
}
let passed = 0;
const test = async (name, fn) => { await fn(); passed += 1; console.log('ok  ', name); };
const DAY = 86400, WEEK = 7 * DAY, HOUR = 3600;

await test('one title, one card: however its address is written', async () => {
  for (const [path, key, address] of [
    ['v3/movie/1.jpg', 'ogimg:v3:movie:1', '/og/v3/movie/1.jpg'],
    ['v3/movie/1.jpg?lang=ar', 'ogimg:v3:movie:1', '/og/v3/movie/1.jpg'],
    ['v3/movie/1.jpg?lang=__proto__&x=%0d%0aSet-Cookie:a', 'ogimg:v3:movie:1', '/og/v3/movie/1.jpg'],
    ['v3/movie/1-tall.jpg?lang=uk-UA&x=1', 'ogimg:v3:movie:1:tall:uk', '/og/v3/movie/1-tall.jpg?lang=uk'],
  ]) {
    const res = await get(path);
    assert.deepEqual([res.status, res.headers.get('Content-Type'), res.headers.get('Cache-Control')], [200, 'image/jpeg', `public, max-age=${DAY}`], path);
    assert.deepEqual([puts, cached], [[[key, WEEK]], [`https://findfilm.ai${address}`]], path);
  }
  for (const path of ['v3/movie/01.jpg', 'v3/movie/0.jpg', 'v3/movie/-1.jpg', 'v3/movie/1e3.jpg', 'v3/person/1.jpg', 'v3/movie/1.png', 'x/movie/1.jpg', 'v3/movie']) {
    assert.equal((await get(path)).status, 404, path);
    assert.equal(asked.length + puts.length, 0, path);
  }
});

await test('an older address leads to the current one on this site, with nothing else carried along', async () => {
  const res = await get('v2/tv/5-tall.jpg?lang=de&next=//evil.example');
  assert.deepEqual([res.status, res.headers.get('Location')], [301, 'https://findfilm.ai/og/v3/tv/5-tall.jpg?lang=de']);
});

await test('a card with something missing that may come back is kept for an hour, not a week', async () => {
  for (const [why, world] of [
    ['OMDb down', { omdb: 500 }], ['OMDb over its daily limit', { omdb: 401 }], ['the same, answered 200', { omdb: { Response: 'False', Error: 'Request limit reached!' } }],
    ['a picture missing', { picture: 503 }],
  ]) {
    const res = await get('v3/movie/1.jpg', world);
    assert.deepEqual([res.status, res.headers.get('Cache-Control'), puts], [200, `public, max-age=${HOUR}`, [['ogimg:v3:movie:1', HOUR]]], why);
  }
  await get('v3/movie/1.jpg?lang=uk', { tmdb: lang => (lang === 'en-US' ? film : 500) });
  assert.deepEqual(puts, [['ogimg:v3:movie:1:uk', HOUR]]);
  await get('v3/movie/1.jpg', { omdb: { Response: 'False', Error: 'Incorrect IMDb ID.' }, tmdb: () => ({ ...film, poster_path: null }) });   // nothing to wait for
  assert.deepEqual(puts, [['ogimg:v3:movie:1', WEEK]]);
});

await test('whoever gets an unfinished card from the store is told to come back in an hour too', async () => {
  await get('v3/movie/1.jpg', { omdb: 500 });
  const second = await get('v3/movie/1.jpg', { kept: stored });
  assert.deepEqual([second.status, second.headers.get('Cache-Control'), asked.length], [200, `public, max-age=${HOUR}`, 0]);
  await get('v3/movie/1.jpg');
  assert.equal((await get('v3/movie/1.jpg', { kept: stored })).headers.get('Cache-Control'), `public, max-age=${DAY}`);
  assert.equal((await get('v3/movie/1.jpg', { kept: { value: stored.value, metadata: null } })).headers.get('Cache-Control'), `public, max-age=${DAY}`, 'stored before this was noted');
});

await test('one running time in every language: the English answer’s', async () => {
  const card = async (lang, runtime) => { await get(`v3/movie/1.jpg${lang}`, { tmdb: l => ({ ...film, runtime: l === 'en-US' ? 142 : runtime }) }); return Buffer.from(stored.value).toString('base64'); };
  assert.equal(await card('?lang=uk', 139), await card('?lang=uk', 142));
  assert.notEqual(await card('?lang=uk', 142), await card('', 142), 'the words are the language’s own');
});

await test('an error from OMDb or the picture server is never cached for the next card', async () => {
  await get('v3/movie/1.jpg');
  const rules = asked.filter(([url]) => url.hostname !== 'api.themoviedb.org').map(([, init]) => init.cf);
  assert.equal(rules.length, 3);
  for (const cf of rules) assert.deepEqual([cf.cacheTtl, cf.cacheTtlByStatus], [undefined, { '200-299': DAY, '300-599': -1 }]);
});

await test('no card: the site’s own picture, stored nowhere', async () => {
  for (const tmdb of [() => 404, () => 500, () => ({ ...film, adult: true }), () => ({})]) {
    const res = await get('v3/movie/1.jpg', { tmdb });
    assert.deepEqual([res.status, res.headers.get('Cache-Control'), puts.length, cached.length], [302, null, 0, 0]);
    assert.match(res.headers.get('Location'), /^https:\/\/findfilm\.ai\/assets\/og-image\.jpg\?v=[0-9a-f]{8}$/);
  }
});

await test('hostile titles draw, or fall back, without breaking the picture', async () => {
  for (const title of ['<script>alert(1)</script> & "x" \'y\' ]]>', '</svg><image href="https://evil.example/x"/>', 'W'.repeat(600), 'a '.repeat(400), '解密', '‮abc', '{h} {list} $& $1']) {
    const res = await get('v3/movie/1-tall.jpg', { tmdb: () => ({ ...film, title }) });
    assert.equal(res.status, 200, title.slice(0, 30));
    assert.ok(asked.every(([url]) => !url.hostname.includes('evil')));
  }
});

console.log(`\n${passed} passed`);
