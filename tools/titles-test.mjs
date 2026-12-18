/* Tests film titles in the visitor's language: the route (functions/_lib/titles.js), its helper in the
   pages (assets/titles.js), and the checks on "FindFilm AI's take" (functions/_lib/fit.js), which prints
   the titles it compares to the same way.
     node --no-warnings tools/titles-test.mjs
   TMDB, the edge cache and the AI models are stand-ins. */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { handleTitles, oddScript, tmdbLang } from '../functions/_lib/titles.js';
import { BACKUP_MODEL, FIT_LANGS, FIT_MODEL, fitFacts, fitInLanguage, fitLineOk, fitLines, fitPeople, fitPrompt, realTitle, withPeople, writeTake } from '../functions/_lib/fit.js';

let passed = 0;
const test = async (name, fn) => { await fn(); passed += 1; console.log('ok  ', name); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = v => JSON.parse(JSON.stringify(v));
console.error = () => {};      // the failures below are meant

/* ── The route ── */
const said = (iso, country, title, overview = '') => ({ iso_639_1: iso, iso_3166_1: country, data: { title, overview } });
const poster = (iso, path, country = null) => ({ iso_639_1: iso, iso_3166_1: country, file_path: path });
const FILMS = {
  'movie/1': { original_language: 'en', original_title: 'Inception', title: 'Початок', poster_path: '/uk2.jpg',
    translations: { translations: [said('en', 'US', '', 'A thief.'), said('uk', 'UA', 'Початок', 'Злодій краде сни.')] }, images: { posters: [poster('uk', '/uk1.jpg'), poster('uk', '/uk2.jpg')] } },
  // No Ukrainian, and an original title nobody there can read.
  'movie/2': { original_language: 'ko', original_title: '기생충', title: '기생충', poster_path: '/ko.jpg',
    translations: { translations: [said('en', 'US', 'Parasite'), said('no', 'NO', 'Parasitt', 'En familie.')] }, images: { posters: [] } },
  // "Translated" into Ukrainian in the wrong letters.
  'movie/3': { original_language: 'ja', original_title: '千と千尋の神隠し', title: '千と千尋の神隠し', poster_path: '/ja.jpg',
    translations: { translations: [said('en', 'US', 'Spirited Away'), said('uk', 'UA', '千と千尋の神隠し', 'A girl in a bathhouse.')] }, images: { posters: [] } },
  'movie/4': { original_language: 'zh', original_title: '卧虎藏龙', title: '卧虎藏龙', poster_path: '/tw.jpg',
    translations: { translations: [said('en', 'US', 'Crouching Tiger, Hidden Dragon'), said('zh', 'TW', '臥虎藏龍', '繁體'), said('zh', 'CN', '', '简体')] }, images: { posters: [poster('zh', '/hk.jpg', 'HK'), poster('zh', '/cn.jpg', 'CN')] } },
  // Shown as "Inception" in France and Spain, so TMDB leaves those titles empty; Quebec and Mexico have their own.
  'movie/5': { original_language: 'en', original_title: 'Inception', title: 'Inception', poster_path: '/en.jpg',
    translations: { translations: [said('en', 'US', ''), said('fr', 'CA', 'Origine'), said('fr', 'FR', ''), said('es', 'MX', 'El origen'), said('es', 'ES', ''), said('uk', 'UA', '')] }, images: { posters: [] } },
  'tv/1': { original_language: 'en', original_name: 'The Office', name: 'The Office', poster_path: '/en.jpg',
    translations: { translations: [{ iso_639_1: 'uk', iso_3166_1: 'UA', data: { name: 'Офіс', overview: 'Контора.' } }] }, images: { posters: [] } },
};
const asked = [], edge = new Map();
let slow = 0, broken = new Set(), later = [];
globalThis.caches = { default: { match: async key => edge.get(String(key))?.clone(), put: async (key, res) => { edge.set(String(key), res); } } };
const tmdbStandIn = async input => {
  const url = new URL(input), key = url.pathname.slice(3);
  asked.push(url);
  assert.equal(url.hostname, 'api.themoviedb.org');
  if (slow && key === 'movie/2') await sleep(slow);
  if (broken.has(key)) return new Response('', { status: 429 });
  return FILMS[key] ? Response.json(FILMS[key]) : new Response('', { status: 404 });
};
async function ask(query, method = 'GET') {
  asked.length = 0;
  later = [];
  globalThis.fetch = tmdbStandIn;
  const res = await handleTitles(new Request(`https://findfilm.ai/api/titles?${query}`, { method }), { TMDB_KEY: 't' }, { 'X-Cors': '1' }, p => later.push(p));
  return { status: res.status, keep: res.headers.get('Cache-Control'), cors: res.headers.get('X-Cors'), ...(await res.json()) };
}

await test('a translated film: title, English title, plot, and the poster TMDB chose for the language', async () => {
  const a = await ask('type=movie&lang=uk&ids=1');
  assert.deepEqual(a.titles, { 1: { title: 'Початок', title_en: 'Inception', poster_path: '/uk2.jpg', overview: 'Злодій краде сни.' } });
  assert.deepEqual([a.status, a.keep, a.cors, a.partial], [200, 'public, max-age=86400', '1', undefined]);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].searchParams.get('language'), 'uk-UA');
});
await test('a series has a name instead of a title', async () => {
  assert.equal((await ask('type=tv&lang=uk&ids=1')).titles[1].title, 'Офіс');
});
await test('no translation: the English title, never the original one in letters of its own', async () => {
  assert.deepEqual((await ask('type=movie&lang=uk&ids=2')).titles[2], { title: 'Parasite', title_en: 'Parasite', poster_path: null, overview: null });
});
await test('a translation in the wrong letters counts as none', async () => {
  assert.deepEqual((await ask('type=movie&lang=uk&ids=3')).titles[3], { title: 'Spirited Away', title_en: 'Spirited Away', poster_path: null, overview: null });
});
await test('Chinese is Simplified: China before Taiwan and Hong Kong, the original title where it is the Chinese one', async () => {
  assert.deepEqual((await ask('type=movie&lang=zh&ids=4')).titles[4], { title: '卧虎藏龙', title_en: 'Crouching Tiger, Hidden Dragon', poster_path: '/cn.jpg', overview: '简体' });
});
await test('an English film that kept its title in France or Spain: that title, not the one of Quebec or Mexico', async () => {
  for (const lang of ['fr', 'es']) assert.equal((await ask(`type=movie&lang=${lang}&ids=5`)).titles[5].title, 'Inception', lang);
});
await test('Norwegian is no-NO for TMDB, whichever way it is asked for', async () => {
  for (const lang of ['no', 'nb', 'nb-NO', 'no-NO']) {
    edge.clear();
    assert.equal((await ask(`type=movie&lang=${lang}&ids=2`)).titles[2].title, 'Parasitt', lang);
    assert.equal(asked[0].searchParams.get('language'), 'no-NO');
  }
  assert.deepEqual(['nb-NO', 'nb', 'uk-UA', undefined].map(tmdbLang), ['no-NO', 'no-NO', 'uk-UA', undefined]);
});
await test('the same films in another order are one answer, kept at the edge', async () => {
  edge.clear();
  await ask('type=movie&lang=uk&ids=2,1,1');
  await Promise.all(later);
  assert.equal(asked.length, 2);
  const again = await ask('type=movie&lang=uk&ids=1,2');
  assert.equal(asked.length, 0);
  assert.deepEqual(Object.keys(again.titles), ['1', '2']);
});
await test('a film nobody knows is left out, and the answer is still whole', async () => {
  const a = await ask('type=movie&lang=uk&ids=1,999');
  assert.deepEqual([Object.keys(a.titles), a.partial, a.keep], [['1'], undefined, 'public, max-age=86400']);
});
await test('TMDB fails for one film: the others come, marked partial and not kept', async () => {
  edge.clear();
  broken = new Set(['movie/2']);
  const a = await ask('type=movie&lang=uk&ids=1,2');
  await Promise.all(later);
  broken = new Set();
  assert.deepEqual([a.status, Object.keys(a.titles), a.partial, a.keep, edge.size], [200, ['1'], true, 'no-store', 0]);
});
await test('TMDB is slow for one film: the answer leaves without it after 1.3 s', async () => {
  slow = 1700;
  const t = Date.now(), a = await ask('type=movie&lang=uk&ids=1,2');
  slow = 0;
  assert.ok(Date.now() - t < 1600);
  assert.deepEqual([Object.keys(a.titles), a.partial, a.keep, later.length], [['1'], true, 'no-store', 1]);
  await Promise.all(later);
});
await test('bad questions get 400 and never reach TMDB', async () => {
  const many = n => Array.from({ length: n }, (_, i) => i + 1).join(',');
  for (const q of ['', 'type=movie&lang=uk', 'type=movie&lang=uk&ids=', 'type=person&lang=uk&ids=1', 'type=movie&lang=xx&ids=1', 'type=movie&lang=__proto__&ids=1', 'type=movie&lang=constructor&ids=1',
    'type=movie&lang=uk&ids=1,x', 'type=movie&lang=uk&ids=0', 'type=movie&lang=uk&ids=1.5', 'type=movie&lang=uk&ids=../person/1', `type=movie&lang=uk&ids=${many(41)}`]) {
    const a = await ask(q);
    assert.deepEqual([a.status, a.keep, asked.length], [400, 'no-store', 0], q);
  }
  assert.equal((await ask(`type=movie&lang=uk&ids=${many(40)}`)).status, 200);
  assert.equal((await ask('type=movie&lang=uk&ids=1', 'POST')).status, 405);
});

/* ── In the page ── */
function page(answer) {
  const calls = [], window = {};
  const context = { window, setTimeout, clearTimeout, AbortController, WeakMap, Promise, fetch: async url => { calls.push(url); const a = await answer(new URL(url, 'https://findfilm.ai').searchParams, calls.length); return a ? Response.json(a) : new Response('', { status: 500 }); } };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL('../assets/titles.js', import.meta.url), 'utf8'), context);
  return { T: window.FFTitles, calls };
}
const NAMES = { uk: ['Початок', '/uk.jpg'], de: ['Inception (DE)', null] };
const answerAll = q => ({ titles: Object.fromEntries(q.get('ids').split(',').map(id => [id, { title: `${NAMES[q.get('lang')][0]} ${id}`, title_en: `Film ${id}`, poster_path: NAMES[q.get('lang')][1], overview: null }])) });

await test('rows get the title and poster in place, in both forms, and English puts them back', async () => {
  const { T, calls } = page(answerAll);
  const full = 'https://image.tmdb.org/t/p/w500/en.jpg';
  const rows = [{ id: 1, title: 'Film 1', poster_path: '/en.jpg' }, { id: 2, type: 'tv', title: 'Film 2', name: 'Film 2', poster: full }];
  assert.equal(await T.localize(rows, 'uk-UA'), rows);
  assert.deepEqual(norm(rows), [
    { id: 1, title: 'Початок 1', poster_path: '/uk.jpg', titleEn: 'Film 1', posterEn: '/en.jpg' },
    { id: 2, type: 'tv', title: 'Початок 2', name: 'Початок 2', poster: 'https://image.tmdb.org/t/p/w500/uk.jpg', titleEn: 'Film 2', posterEn: '/en.jpg' },
  ]);
  assert.deepEqual(calls, ['/api/titles?type=movie&lang=uk&ids=1', '/api/titles?type=tv&lang=uk&ids=2']);
  await T.localize(rows, 'de');            // no German poster: the English one again
  assert.deepEqual([rows[0].title, rows[0].poster_path, rows[1].poster], ['Inception (DE) 1', '/en.jpg', full]);
  await T.localize(rows, 'en');
  assert.deepEqual([rows[0].title, rows[1].title, rows[1].name, rows[1].poster, calls.length], ['Film 1', 'Film 2', 'Film 2', full, 4]);
  await T.localize(rows, 'uk');            // known by now
  assert.deepEqual([rows[0].title, calls.length, T.info('movie', 1, 'uk').title_en], ['Початок 1', 4, 'Film 1']);
});
await test('at most 40 films in one request, each film once, people left out', async () => {
  const { T, calls } = page(answerAll);
  const rows = Array.from({ length: 45 }, (_, i) => ({ id: 45 - i, title: 'x' })).concat({ id: 3, title: 'x' }, { id: 7, media_type: 'person', title: 'x' }, null);
  await T.localize(rows, 'uk');
  assert.deepEqual(calls.map(u => u.split('ids=')[1].split(',').length), [40, 5]);
  assert.equal(rows[46].title, 'x');
});
await test('a slow answer: the page goes on, and is told when the titles are there', async () => {
  const { T } = page(async q => { await sleep(60); return answerAll(q); });
  const rows = [{ id: 1, title: 'Film 1' }];
  let told = 0;
  await T.localize(rows, 'uk', { wait: 10, late: () => { told++; } });
  assert.deepEqual([rows[0].title, told], ['Film 1', 0]);
  await sleep(90);
  assert.deepEqual([rows[0].title, told], ['Початок 1', 1]);
});
await test('a slow answer for the language before this one changes nothing', async () => {
  const { T } = page(async q => { await sleep(q.get('lang') === 'uk' ? 50 : 5); return answerAll(q); });
  const rows = [{ id: 1, title: 'Film 1' }];
  await Promise.all([T.localize(rows, 'uk'), T.localize(rows, 'de')]);
  assert.equal(rows[0].title, 'Inception (DE) 1');
});
await test('failures leave the rows alone and never reject; a partial answer is asked for once more', async () => {
  const bad = page(() => null), rows = [{ id: 1, title: 'Film 1', poster_path: '/en.jpg' }];
  await bad.T.localize(rows, 'uk');
  assert.deepEqual(norm(rows), [{ id: 1, title: 'Film 1', poster_path: '/en.jpg' }]);
  await bad.T.localize(null, 'uk');
  await bad.T.localize([Object.freeze({ id: 2, title: 'Film 2' })], 'uk');
  const part = page((q, n) => (n === 1 ? { titles: {}, partial: true } : answerAll(q)));
  await part.T.localize(rows, 'uk');
  assert.deepEqual([rows[0].title, part.calls.length], ['Початок 1', 2]);
  const gone = page(() => ({ titles: {}, partial: true }));
  await gone.T.localize([{ id: 5, title: 'x' }], 'uk');
  assert.equal(gone.calls.length, 2);
});
await test('the page and the server agree on which letters a reader knows', () => {
  const { T } = page(answerAll);
  for (const [title, lang, odd] of [['기생충', 'no', true], ['기생충', 'zh', true], ['千と千尋の神隠し', 'uk', true], ['Початок', 'uk', false], ['Початок', 'de', true], ['طفيلي', 'ar', false], ['龙猫', 'zh', false],
    ['Amélie 2: Ærlig talt!', 'ar', false], ['1917', 'uk', false], ['', 'en', false], ['Ελλάς', 'en', true]]) {
    assert.deepEqual([oddScript(title, lang), T.odd(title, lang)], [odd, odd], `${title} ${lang}`);
  }
  assert.equal(T.odd('Паразити', 'uk-UA'), false);
});

await test('needs(): odd letters, or the original title of a film from a third country', () => {
  const { T } = page(answerAll);
  const rio = { title: 'Cidade de Deus', original_title: 'Cidade de Deus', original_language: 'pt' };
  for (const [row, lang, yes] of [[rio, 'ar', true], [rio, 'en', true], [{ ...rio, title: 'Город' }, 'sv', true], [{ ...rio, title: 'Guds by' }, 'no', false],
    [{ title: 'Inception', original_title: 'Inception', original_language: 'en' }, 'fr', false], [{ title: 'Trolljegeren', original_title: 'Trolljegeren', original_language: 'no' }, 'nb-NO', false],
    [{ name: 'La casa de papel', original_name: 'La casa de papel', original_language: 'es' }, 'es-ES', false], [{ title: 'Dune' }, 'de', false], [null, 'de', false]]) {
    assert.equal(T.needs(row, lang), yes, `${row?.title || row?.name} ${lang}`);
  }
});

/* ── The AI take ── */
await test('the three lines are found in what the model wrote', () => {
  assert.deepEqual(fitLines('forYou: A.\n**experience:** B.\n- SkipIf： C.'), { forYou: 'A.', experience: 'B.', skipIf: 'C.' });
  assert.equal(fitLines('Sorry, I can’t.'), null);
  assert.equal(fitLines(undefined), null);
});
await test('each language’s own example passes its own checks', () => {
  for (const [lang, L] of Object.entries(FIT_LANGS)) {
    ['forYou', 'experience', 'skipIf'].forEach((key, i) => assert.ok(fitLineOk(key, L.example[i], lang), `${lang} ${key}`));
    assert.ok(L.example[2].startsWith(L.skip), lang);
    assert.ok(fitPrompt('tv', lang).includes(L.skip) && !/undefined/.test(fitPrompt('movie', lang)), lang);
  }
});
await test('lines that can’t stand under their heading are refused', () => {
  for (const [key, line, lang] of [
    ['skipIf', 'Du ikke tåler å se samme dag gjentas om og om igjen, kan denne filmen bli litt for repetitiv.', 'no'],
    ['skipIf', 'Ти не любиш фільми з субтитрами чи складними соціальними проблемами.', 'uk'],
    ['skipIf', 'Vous n’appréciez pas les sous-titres, car le film est en coréen.', 'fr'],
    ['skipIf', 'Si te cuesta la violencia gráfica o las historias de criminales y drogas.', 'es'],     // no main clause
    ['experience', 'Filmen har en snabb och skärpt ton med Bill Murrays fantastiska', 'sv'],             // cut off
    ['experience', 'La experiencia de verla es una delicia, con un ritmo ágil y un Bill Murray irresistible.', 'es'],   // the heading again
    ['forYou', 'Vous aimerez [[Fargo et les films de Tarantino, avec leur humour noir et leurs silences.', 'fr'],
    ['forYou', 'Anyone who loves dry comedies about lonely men will enjoy this one very much.', 'de'],
  ]) assert.equal(fitLineOk(key, line, lang), false, line);
});
await test('stray words of another language are noticed', () => {
  for (const [lang, text] of [['uk', 'With тобі сподобається ця похмура історія'], ['uk', 'Eти фільм тобі сподобається'], ['uk', 'Этот фильм тебе понравится'], ['uk', 'наче гра herself: гострі діалоги'],
    ['ar', 'يمضي الفيلم ببطء 世界 في مدينة ممطرة'], ['no', 'Den som liker series med tørr humor'], ['sv', 'Filmen er langsom, og hvert øyeblikk er trist']]) assert.equal(fitInLanguage(lang, text), false, text);
  assert.ok(fitInLanguage('uk', 'Компанія Dunder Mifflin продає папір у Скрантоні'));
});
await test('the facts say who plays whom, and the languages in the right order', () => {
  const facts = fitFacts('tv', { name: 'The Office', first_air_date: '2005-03-24', original_language: 'en', spoken_languages: [{ iso_639_1: 'es', english_name: 'Spanish' }, { iso_639_1: 'en', english_name: 'English' }],
    aggregate_credits: { cast: [{ name: 'Steve Carell', roles: [{ character: 'Michael Scott (voice)' }] }, { name: 'Someone', roles: [] }] }, credits: { cast: [{ name: 'Last Season' }] }, translations: FILMS['tv/1'].translations }, 'uk');
  assert.match(facts, /^TV series: The Office \(2005\)\nIts title in Ukrainian: Офіс\n/);
  assert.match(facts, /\nLanguage: English \(some Spanish\)\n/);
  assert.match(facts, /\nStarring: Steve Carell as Michael Scott, Someone$/);
});
// The same details in English and in another language: TMDB translates names, not all of them, and leaves 이형덕 in English too.
const CAST = { cast: [{ id: 1, name: 'Leonardo DiCaprio', character: 'Dom Cobb' }], crew: [{ id: 2, job: 'Director', name: 'Christopher Nolan' }, { id: 3, job: 'Music', name: 'Somebody Else' }, { id: 4, job: 'Original Music Composer', name: 'Hans Zimmer' },
  { id: 5, job: 'Director of Photography', name: 'Wally Pfister' }, { id: 6, job: 'Director of Photography', name: '이형덕' }] };
const SPELLED = { uk: { 1: 'Леонардо Ді Капріо', 2: 'Крістофер Нолан', 4: 'Ганс Ціммер' }, ar: { 4: 'هانز زيمر' }, zh: { 4: '汉斯·季默' } };
const inLang = lang => ({ credits: Object.fromEntries(Object.entries(CAST).map(([k, list]) => [k, list.map(p => ({ ...p, name: SPELLED[lang][p.id] || p.name }))])) });
const crewOf = lang => fitPeople('movie', { credits: CAST }, lang, inLang(lang));

await test('the facts name the composer and the cinematographer, and spell people as the page’s language does', () => {
  const d = { title: 'Inception', credits: CAST };
  assert.equal(fitFacts('movie', d, 'uk', crewOf('uk')), 'Film: Inception\nDirected by: Christopher Nolan (Крістофер Нолан)\nStarring: Leonardo DiCaprio (Леонардо Ді Капріо) as Dom Cobb\nMusic by: Hans Zimmer (Ганс Ціммер)\nCinematography by: Wally Pfister');
  assert.match(fitFacts('movie', d), /Directed by: Christopher Nolan\n.*\nMusic by: Hans Zimmer\nCinematography by: Wally Pfister$/);
  // Of a series, not the guest of one episode.
  const crew = [{ name: 'A Guest', jobs: [{ job: 'Original Music Composer', episode_count: 1 }] }, { name: 'The Composer', jobs: [{ job: 'Original Music Composer', episode_count: 9 }] }];
  assert.deepEqual(fitPeople('tv', { number_of_episodes: 10, aggregate_credits: { crew } }).map(p => p.name), ['The Composer']);
});
await test('a line may name the people in the facts, spelled like them, and nobody else', async () => {
  const famous = { 'stanley kubrick': ['Stanley Kubrick', 3.3], 'jack torrance': ['Jack Torrance', 0.04], 'стенлі кубрик': ['Стенлі Кубрик', 3.3], 库布: ['斯坦利·库布里克', 3.3] };
  const env = { TMDB_KEY: 't' }, facts = 'Film: Inception\nOverview: Dom Cobb in Los Angeles';
  globalThis.fetch = async input => {
    const q = new URL(input).searchParams.get('query').toLowerCase(), hit = famous[q];
    return Response.json({ results: hit ? [{ name: hit[0], original_name: hit[0], popularity: hit[1] }] : [] });
  };
  for (const [lang, line, want] of [
    ['en', 'A score by {{Hans Zimmer}} and {{Nolan}}’s dreams in New York.', 'A score by Hans Zimmer and Nolan’s dreams in New York.'],
    ['en', 'A score by {{John Williams}}.', null], ['en', 'Think of Stanley Kubrick.', null], ['en', 'As scary as Jack Torrance.', 'As scary as Jack Torrance.'],
    ['en', 'Hans Zimmer without his braces.', 'Hans Zimmer without his braces.'], ['de', 'Wie bei Stanley Kubricks Filmen.', null],
    ['uk', 'Музика {{Hans Zimmer|Ганса Ціммера}} гуде.', 'Музика Ганса Ціммера гуде.'], ['uk', 'Музика {{Hans Zimmer|Ханса Зіммера}} гуде.', null], ['uk', 'Холод Стенлі Кубрика.', null],
    ['uk', 'Камера {{Wally Pfister|Воллі Пфістера}}.', 'Камера Воллі Пфістера.'], ['ar', 'موسيقى {{Hans Zimmer|إبراهيم}} تهدر.', 'موسيقى هانز زيمر تهدر.'], ['ar', 'تبهر بموسيقى {{Hans Zimmer|وهانس زيمر}}.', 'تبهر بموسيقى وهانز زيمر.'],
    ['ar', 'تنفر من Exposition كثيف.', null], ['ar', 'يبحث Cobb عن بيته.', 'يبحث Cobb عن بيته.'], ['zh', '{{Hans Zimmer|季默}}的配乐。', '季默的配乐。'], ['zh', '像斯坦利·库布里克式的冷峻。', null],
  ]) assert.equal(await withPeople(line, lang, crewOf(SPELLED[lang] ? lang : 'uk').map(p => (SPELLED[lang] ? p : { ...p, local: null })), facts, env, []), want, line);
});

// TMDB for the take: the search, and the films' own pages from above.
const SEARCH = {
  inception: [{ media_type: 'movie', id: 1, title: 'Inception', vote_count: 9000 }],
  parasite: [{ media_type: 'movie', id: 2, title: 'Parasite', original_title: '기생충', vote_count: 8000 }],
  se7en: [{ media_type: 'movie', id: 5, title: 'Se7en', vote_count: 9000 }],
  alien: [{ media_type: 'person', id: 9, name: 'Alien' }, { media_type: 'movie', id: 8, title: 'Alien Days', vote_count: 4000 }, { media_type: 'movie', id: 7, title: 'Alien', vote_count: 12 }],
  'harry potter': [{ media_type: 'movie', id: 6, title: 'Harry Potter and the Goblet of Fire', vote_count: 9000 }],
};
function aiWith(...answers) {
  const calls = [];
  globalThis.fetch = async input => {
    const url = new URL(input);
    return url.pathname.endsWith('/search/multi') ? Response.json({ results: SEARCH[url.searchParams.get('query').toLowerCase()] || [] }) : tmdbStandIn(input);
  };
  return { calls, env: { TMDB_KEY: 't', AI: { run: async (model, input) => { calls.push({ model, input }); const a = answers[calls.length - 1]; if (a instanceof Error) throw a; return a; } } } };
}
await test('a title the model names is looked up, and printed in the page’s language', async () => {
  const { env } = aiWith();
  assert.equal(await realTitle('Inception (2010)', 'uk', 'movie/2', env), 'Початок');
  assert.equal(await realTitle('Seven', 'en', '', env), 'Se7en');
  assert.equal(await realTitle('Harry Potter', 'en', '', env), 'Harry Potter and the Goblet of Fire');
  assert.equal(await realTitle('Inception', 'uk', 'movie/1', env), null, 'the film itself');
  assert.equal(await realTitle('Fire Weapon', 'uk', '', env), null, 'no such film');
  assert.equal(await realTitle('Alien', 'en', '', env), null, 'a person, a film nobody voted for, a longer title');
});
const GOOD = {
  forYou: 'Тим, кому до душі фільм [[Inception]], сподобається ця історія про бідну родину.',
  experience: 'Фільм спершу смішить — а потім стискає горло, і так до самого кінця.',
  skipIf: 'Якщо ти не любиш різких змін настрою, друга половина може виявитися надто важкою.',
};
const reply = lines => ({ choices: [{ message: { content: Object.entries(lines).map(([k, v]) => `${k}: ${v}`).join('\n') } }] });
const take = env => writeTake({ type: 'movie', id: 2, lang: 'uk', client: { title: 'Parasite' } }, env);

await test('a good answer: one call, titles in quotation marks, no em dash', async () => {
  const { env, calls } = aiWith(reply(GOOD));
  assert.deepEqual(await take(env), { forYou: GOOD.forYou.replace('[[Inception]]', '«Початок»'), experience: GOOD.experience.replace(' — ', ' – '), skipIf: GOOD.skipIf, sure: true });
  assert.deepEqual([calls.length, calls[0].model, calls[0].input.reasoning_effort], [1, FIT_MODEL, 'none']);
});
await test('an invented film costs the line: asked once more, then left out', async () => {
  const invented = { ...GOOD, forYou: GOOD.forYou.replace('Inception', 'Fire Weapon') };
  let ai = aiWith(reply(invented), reply(GOOD));
  assert.match((await take(ai.env)).forYou, /«Початок»/);
  ai = aiWith(reply(invented), reply(invented));
  const lines = await take(ai.env);
  assert.deepEqual([lines.forYou, lines.skipIf, ai.calls.length], ['', GOOD.skipIf, 2]);
});
await test('somebody the facts don’t name costs the line too, and the second try is told', async () => {
  const ai = aiWith(reply({ ...GOOD, experience: 'Музика {{Hans Zimmer|Ганса Ціммера}} стискає горло, і так до самого кінця фільму.' }), reply(GOOD));
  assert.equal((await take(ai.env)).experience, GOOD.experience.replace(' — ', ' – '));
  assert.match(ai.calls[1].input.messages[1].content, /Hans Zimmer: not in the facts/);
});
await test('no such title: no take. TMDB silent: one from what the page sent, marked as not for others', async () => {
  const ask = async (status, before) => {
    const ai = aiWith(reply(GOOD));
    const titles = globalThis.fetch;
    globalThis.fetch = async input => (/\/3\/movie\/2$/.test(new URL(input).pathname) ? new Response('{}', { status }) : titles(input));
    return [await writeTake({ type: 'movie', id: 2, lang: 'uk', client: { title: 'Buy my pills', overview: 'evil.example' }, before }, ai.env), ai.calls];
  };
  const [none, noCalls] = await ask(404);
  assert.deepEqual([none, noCalls.length], [{ unknown: true }, 0]);
  const [lent, calls] = await ask(500);
  assert.deepEqual([lent.sure, calls.length], [false, 1]);
  assert.match(calls[0].input.messages[1].content, /Buy my pills/);
  const [held, held0] = await ask(500, async () => 'a 429');
  assert.deepEqual([held, held0.length], [{ over: 'a 429' }, 0]);
});
await test('the model is gone: the backup answers, without its options; both gone: an error', async () => {
  const ai = aiWith(new Error('5028: deprecated'), { response: reply(GOOD).choices[0].message.content });
  assert.equal((await take(ai.env)).skipIf, GOOD.skipIf);
  assert.deepEqual([ai.calls[1].model, 'reasoning_effort' in ai.calls[1].input], [BACKUP_MODEL, false]);
  await assert.rejects(take(aiWith(new Error('x'), new Error('y')).env), /No answer/);
});

console.log(`\n${passed} passed`);
