/* Tests the three routes that look a film up by its name: /api/is-title (does Enter mean a name?),
   /api/search (Classic) and /api/title-search (Cinematic), in functions/api/[[path]].js.
     node --no-warnings tools/search-test.mjs
   TMDB and the AI model are stand-ins. The one for TMDB does what the real one was seen to do on
   2026-12-17: the same films in every language, those with the text in that language's title first. */
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/[[path]].js';

let passed = 0;
const test = async (name, fn) => { await fn(); passed += 1; console.log('ok  ', name); };
const say = console.log;
console.log = (...a) => { if (/^(ok|\n)/.test(a[0])) say(...a); };      // not the routes' own log lines
console.error = () => {};                                                // the failures below are meant

const film = (id, original_language, original_title, vote_count, titles, date = '2000-01-01') => ({ id, original_language, original_title, vote_count, titles, date });
const parasites = Array.from({ length: 24 }, (_, i) => film(100 + i, 'en', i % 2 ? 'Parasite' : 'Parasite Lady', i === 3 ? 93 : 1, {}));
const FILMS = {
  parasite: [...parasites, film(1, 'ko', '기생충', 21967, { en: 'Parasite', uk: 'Паразити', no: 'Parasitt' }, '2019-05-30')],
  'parasite/2019': [film(1, 'ko', '기생충', 21967, { en: 'Parasite', uk: 'Паразити', no: 'Parasitt' }, '2019-05-30')],
  паразити: [film(1, 'ko', '기생충', 21967, { en: 'Parasite', uk: 'Паразити' })],
  'city of god': [film(2, 'pt', 'Cidade de Deus', 8741, { en: 'City of God' }), film(3, 'en', 'The City of God', 0, {})],
  'crouching tiger': [film(5, 'en', 'New Crouching Tiger', 7, {}), film(4, 'zh', '卧虎藏龍', 3848, { en: 'Crouching Tiger, Hidden Dragon', uk: 'Тигр підкрадається' })],
  love: [film(6, 'en', 'Love', 400, {}), film(7, 'fr', 'Amour', 1866, { en: 'Amour', uk: 'Любов' })],
  'harry potter': [film(8, 'en', 'Harry Potter and the Goblet of Fire', 23113, { uk: 'Гаррі Поттер і келих вогню' }), film(9, 'en', 'Harry Potter and the Chamber of Secrets', 24568, { uk: 'Гаррі Поттер і таємна кімната' }), film(10, 'en', 'Harry Potter: A Fan Film', 3, {})],
  inceptoin: [], inception: [film(11, 'en', 'Inception', 41043, { uk: 'Початок' }, '2010-07-15')],
  godfather: [film(20, 'en', 'Godfather', 8, {}), film(21, 'en', 'The Godfather', 23190, {}), film(22, 'en', 'The Godfather Part II', 13700, {}), film(23, 'en', 'Godfather of Harlem: The Film', 0, {}), film(24, 'te', 'Godfather', 98, {})],
  amelie: [film(25, 'en', 'Amelie Rennt', 5, {}), film(26, 'fr', 'Le Fabuleux Destin d’Amélie Poulain', 12000, { en: 'Amélie' })],
  'wall e': [film(27, 'en', 'The Wall', 900, {}), film(28, 'en', 'WALL·E', 19800, {})],
  'lord of the rings': [film(37, 'en', 'The Lord of the Rings', 1116, {}), film(38, 'en', 'The Lord of the Rings: The Two Towers', 25225, {}), film(39, 'en', 'The Lord of the Rings: The Fellowship of the Ring', 29146, {})],
  titanic: [film(40, 'en', 'Titanic', 26000, {})],
  spiderman: [film(29, 'en', 'Spiderman Fan Film', 2, {}), film(30, 'en', 'Spider-Man', 20400, {})],
  'the office': [film(31, 'en', 'The Office Mix-Up', 17, {})], 'breaking bad': [film(32, 'en', 'Breaking Bad Wolf', 2, {})],
  dark: [film(33, 'en', 'The Dark Knight', 37702, {})], friends: [film(34, 'en', 'Friends with Benefits', 8662, {})],
  fargo: [film(35, 'en', 'Fargo', 9718, {})], 'feel good': [film(36, 'en', 'Feel Good Story', 1, {})],
};
// The series of those names. Their rows have `name` where a film's have `title`.
const SERIES = {
  'the office': [film(1, 'en', 'The Office', 5830, {}), film(2, 'en', 'The Office', 1038, {})], 'breaking bad': [film(3, 'en', 'Breaking Bad', 19342, {})],
  dark: [film(4, 'de', 'Dark', 8078, {})], friends: [film(5, 'en', 'Friends', 9709, {})], fargo: [film(6, 'en', 'Fargo', 3585, {})],
  'feel good': [film(7, 'en', 'Feel Good', 260, {})], titanic: [film(8, 'en', 'Titanic', 109, {})],
};
const PAGE = 20;
let asked = [], broken = null;
globalThis.fetch = async input => {
  const url = new URL(input), p = url.searchParams, lang = (p.get('language') || 'en').slice(0, 2);
  assert.equal(url.hostname, 'api.themoviedb.org');
  asked.push(url);
  if (broken?.(url)) return new Response('', { status: 500 });
  const tv = url.pathname === '/3/search/tv', [title, original, date] = tv ? ['name', 'original_name', 'first_air_date'] : ['title', 'original_title', 'release_date'];
  const row = f => ({ id: f.id, [title]: f.titles[lang] || f.original_title, [original]: f.original_title, original_language: f.original_language, vote_count: f.vote_count, [date]: f.date, overview: lang === 'en' ? 'Plot.' : '', poster_path: '/o.jpg' });
  const one = url.pathname.match(/^\/3\/movie\/(\d+)(\/translations)?$/);
  if (one) {
    const f = Object.values(FILMS).flat().find(x => x.id === Number(one[1]));
    const translations = Object.entries(f.titles).map(([iso, title]) => ({ iso_639_1: iso, iso_3166_1: iso === 'en' ? 'US' : iso.toUpperCase(), data: { title, overview: `${title}.` } }));
    return Response.json(one[2] ? { translations } : { ...row(f), translations: { translations }, images: { posters: [{ iso_639_1: lang, iso_3166_1: null, file_path: `/${lang}.jpg` }] } });
  }
  const year = p.get('primary_release_year'), q = p.get('query').toLowerCase(), page = Number(p.get('page') || 1);
  const all = ((tv ? SERIES : FILMS)[year ? `${q}/${year}` : q] || []).map(row).sort((a, b) => b[title].toLowerCase().includes(q) - a[title].toLowerCase().includes(q) || (lang === 'en' ? b.vote_count - a.vote_count : 0));
  return Response.json({ page, results: all.slice((page - 1) * PAGE, page * PAGE), total_results: all.length, total_pages: Math.max(1, Math.ceil(all.length / PAGE)) });
};
async function get(route, query, env = {}) {
  asked = [];
  const res = await onRequest({ request: new Request(`https://findfilm.ai/api/${route}?${new URLSearchParams(query)}`), env: { TMDB_KEY: 't', ...env }, params: { path: [route] }, waitUntil: () => {} });
  return res.json();
}
const ids = a => a.results.map(r => r.id);
const askedFilms = () => asked.filter(u => !u.pathname.endsWith('/tv')).length;

await test('a foreign film by its English name counts as a name on a page in another language', async () => {
  for (const lang of ['uk-UA', 'nb-NO', 'ar-SA', 'en-US']) assert.deepEqual(await get('is-title', { q: 'parasite', lang }), { title: true, tv: false }, lang);
  assert.equal((await get('is-title', { q: 'city of god', lang: 'ar-SA' })).title, true);
  assert.equal((await get('is-title', { q: 'crouching tiger', lang: 'uk-UA' })).title, true, 'the start of a famous one');
  assert.equal((await get('is-title', { q: 'love', lang: 'uk-UA' })).title, false, 'one word needs a well-known film');
});
await test('/api/search puts it first, in the page’s language, and TMDB’s count stays', async () => {
  const a = await get('search', { q: 'parasite', lang: 'uk-UA' });
  assert.deepEqual([a.results[0].title, a.results[0].poster_path, a.results[0].overview, a.results[0].vote_count], ['Паразити', '/uk.jpg', 'Паразити.', 21967]);
  assert.deepEqual([a.results.length, a.total_results, a.total_pages, a._tiers.t1], [21, 25, 2, 21]);
  assert.equal(a.results[1].title, 'Parasite', 'then whole names before longer ones');
});
await test('no film twice, and none lost, over the pages', async () => {
  const first = ids(await get('search', { q: 'parasite', lang: 'uk-UA' })), second = ids(await get('search', { q: 'parasite', lang: 'uk-UA', page: 2 }));
  assert.equal(new Set([...first, ...second]).size, 25);
  assert.equal(first.length + second.length, 25);
});
await test('films of one name, or with one beginning, go by their votes', async () => {
  assert.deepEqual(ids(await get('search', { q: 'harry potter', lang: 'uk-UA' })), [9, 8, 10]);
});
await test('an English page, and a text in the page’s own letters, ask TMDB once and change nothing', async () => {
  const en = await get('search', { q: 'harry potter', lang: 'en-US' });
  assert.deepEqual([ids(en), asked.length], [[9, 8, 10], 1]);
  assert.equal((await get('search', { q: 'паразити', lang: 'uk-UA' })).results[0].title, 'Паразити');
  assert.equal(asked.length, 1);
  await get('title-search', { q: 'паразити', lang: 'uk-UA' });
  assert.equal(asked.length, 1, 'nor does it look among the series for a name found here');
});
await test('a series’ name: is-title says so, and a word that is also a mood or an obscure series stays a description', async () => {
  for (const [q, title, tv] of [['breaking bad', false, true], ['The Office', false, true], ['friends', false, true], ['fargo', true, true], ['dark', false, false], ['feel good', false, false], ['inception', true, false], ['a film about friends of mine', false, false]]) {
    assert.deepEqual(await get('is-title', { q }), { title, tv }, q);
  }
  assert.equal(askedFilms(), 1);
  broken = url => url.pathname.endsWith('/tv');
  assert.deepEqual(await get('is-title', { q: 'inception' }), { title: true, tv: false }, 'the series search fails');
  assert.deepEqual(await get('is-title', { q: 'breaking bad' }), { title: false, tv: false });
  broken = null;
});
await test('is-title doesn’t wait for a slow series search', async () => {
  const quick = globalThis.fetch;
  globalThis.fetch = async input => { if (String(input).includes('/search/tv')) await new Promise(done => setTimeout(done, 3000).unref()); return quick(input); };
  let t = Date.now();
  assert.deepEqual(await get('is-title', { q: 'inception' }), { title: true, tv: false });
  assert.ok(Date.now() - t < 450);
  t = Date.now();
  assert.deepEqual(await get('is-title', { q: 'breaking bad' }), { title: false, tv: false });
  assert.ok(Date.now() - t < 850, 'the page gives up after 900 ms');
  globalThis.fetch = quick;
});
await test('/api/title-search: a name of the other kind is no mistake, so no AI, and `other` says where it is', async () => {
  const AI = { run: () => assert.fail('asked the AI') };
  const tv = await get('title-search', { q: 'inception', type: 'tv' }, { AI });
  assert.deepEqual([ids(tv), tv.corrected, tv.via, tv.other], [[], null, null, 'movie']);
  assert.equal((await get('title-search', { q: 'titanic', type: 'tv' }, { AI })).other, 'movie', 'a series has the name, but the film is the one people know');
  assert.equal((await get('title-search', { q: 'the godfather', type: 'tv' })).other, null, 'nothing is there either');
  for (const q of ['breaking bad', 'the office', 'friends']) assert.equal((await get('title-search', { q }, { AI })).other, 'tv', q);
  for (const [q, type] of [['fargo', 'movie'], ['fargo', 'tv'], ['the office', 'tv'], ['inception', 'movie']]) assert.equal((await get('title-search', { q, type }, { AI })).other, null, `${q} ${type}`);
});
await test('/api/search: articles, accents, marks and where words are cut don’t matter, and the film people know leads', async () => {
  for (const [q, want] of [['godfather', [21, 24, 20, 22]], ['amelie', [26]], ['wall e', [28]], ['spiderman', [30]], ['lord of the rings', [39, 38, 37]]]) {
    for (const route of ['search', 'title-search']) assert.deepEqual(ids(await get(route, { q, lang: 'en-US' })).slice(0, want.length), want, `${route} ${q}`);
  }
});
await test('/api/title-search leads with it, says why, and needs no AI', async () => {
  const AI = { run: () => assert.fail('asked the AI') };
  const a = await get('title-search', { q: 'parasite', lang: 'uk-UA' }, { AI });
  assert.deepEqual([a.results[0].title, a.corrected, a.via, new Set(ids(a)).size === a.results.length], ['Паразити', 'Паразити', 'translation', true]);
  assert.equal((await get('title-search', { q: 'parasite 2019', lang: 'uk-UA' }, { AI })).results[0].title, 'Паразити');
  // Nothing in Arabic: the English name, which is the text itself, so there is nothing to explain.
  const b = await get('title-search', { q: 'crouching tiger', lang: 'ar-SA' }, { AI });
  assert.deepEqual([b.results[0].title, b.corrected], ['Crouching Tiger, Hidden Dragon', null]);
});
await test('the English search fails: the page’s own goes on; its own fails: an error', async () => {
  broken = url => url.searchParams.get('language') === 'en-US';
  const a = await get('search', { q: 'parasite', lang: 'uk-UA' });
  assert.deepEqual([a.results.length, a.results.some(r => r.id === 1)], [20, false]);
  broken = url => url.pathname.startsWith('/3/movie/');
  assert.equal((await get('search', { q: 'parasite', lang: 'uk-UA' })).results[0].title, 'Parasite', 'in English, better than not at all');
  broken = () => true;
  assert.equal((await get('search', { q: 'parasite', lang: 'uk-UA' })).error, 'Search failed');
  broken = null;
});
await test('a typo: the AI is asked for JSON in words, and its film is found in the page’s language', async () => {
  const calls = [], AI = { run: async (model, input) => { calls.push(input); return { response: 'Here: {"titles":[{"title":"Inception","original":"","year":2010}]}' }; } };
  const a = await get('title-search', { q: 'inceptoin', lang: 'uk-UA' }, { AI });
  assert.deepEqual([a.results[0].title, a.corrected, a.via, calls.length, 'response_format' in calls[0]], ['Початок', 'Початок', 'ai', 1, false]);
});

console.log(`\n${passed} passed`);
