/* Tests the words: assets/i18n.js (English) and assets/i18n-<lang>.js for the two layouts, and
   assets/pages-i18n-<lang>.js for the side pages.
     node tools/i18n-test.mjs

   HOW THE WORDS WORK (here and not in assets/i18n.js, which every visitor waits for)
   window.FF_I18N = { <lang>: { '<key>': '<text>' } }: English, plus every language whose file is
   here. English is the fallback for a missing key. Each page has its own small engine: Classic's
   t() / applyTranslations(), Cinematic's t() / tn() / setLang(). They share the choice: localStorage
   rk_lang.
     {name}       placeholders, filled in by the caller
     'cin.*'      the Cinematic layout's strings (the last section of each language). Counted
                  phrases are 'cin.n.<thing>.<category>', with the CLDR categories Intl.PluralRules
                  returns for that language (uk: one/few/many, ar: zero/one/two/few/many, zh: other
                  only); a missing category falls back to .other.
     'genre.<id>' a genre's name by TMDB id, only where TMDB has none in that language or has it in
                  English. English needs none.
   Who loads what: the first script in both pages' <head> knows the address of every language file
   (FF_LANG_FILES, ?v= kept by tools/hash-assets.mjs) and writes the saved one's <script> into the
   page, so that the first paint is in the visitor's language; i18n.js follows with the English. Any
   other language comes when it is chosen: FFI18n.load(lang). Until the page's own script runs,
   i18n.js translates the markup as the parser adds it: [data-i18n], -aria, -title, -placeholder,
   and [data-i18n-first="key"], which marks text the page's script draws later in its own way.
   A new string is needed in all nine files. Strings nothing asks for any more are kept, with their
   translations, in tools/i18n-unused.json (not published): to use one again, move it back.

   What it guards: every language says everything English says, with the same {gaps} and tags;
   every key a page asks for exists; and the things a translator can't see in a diff (a Russian
   letter in Ukrainian, a lost soft hyphen, three dots for an ellipsis). It can't tell a good
   sentence from a bad one: read what you change. */
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const LOCALE = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', zh: 'zh-CN', ar: 'ar-SA', uk: 'uk-UA', de: 'de-DE', sv: 'sv-SE', no: 'nb-NO' };
const LANGS = Object.keys(LOCALE), OTHERS = LANGS.slice(1);
const PAGES = ['about', 'affiliates', 'contact', 'privacy', 'ratings'];

// The files in the order a page loads them: the visitor's language, then the English.
const SITE_FILES = [...OTHERS.map(l => `assets/i18n-${l}.js`), 'assets/i18n.js'];
const SIDE_FILES = OTHERS.map(l => `assets/pages-i18n-${l}.js`);
const context = { document: { documentElement: {} }, localStorage: { getItem: () => null } };   // i18n.js asks for the saved language
context.window = context;
vm.createContext(context);
for (const file of [...SITE_FILES, ...SIDE_FILES]) vm.runInContext(read(file), context);
const SITE = context.FF_I18N, SIDE = context.FF_PAGES, EN = SITE.en;
const { _about, ...UNUSED } = JSON.parse(read('tools/i18n-unused.json'));

let failed = 0;
// `find` returns what is wrong, one line each.
function test(name, find) {
  const wrong = find();
  if (wrong.length) failed++;
  console.log(wrong.length ? `FAIL ${name}\n     ${wrong.slice(0, 40).join('\n     ')}${wrong.length > 40 ? `\n     and ${wrong.length - 40} more` : ''}` : `ok   ${name}`);
}
const gaps = text => (text.match(/\{\w+\}/g) || []).sort().join(' ');
const tags = text => (text.match(/<\/?\w+/g) || []).sort().join(' ');
const plural = key => /^cin\.n\.(\w+)\.(zero|one|two|few|many|other)$/.exec(key);
const genre = key => /^genre\.\d+$/.test(key);
// Every text of both files, English included: [where, text, language, key]
const texts = [
  ...LANGS.flatMap(l => Object.entries(SITE[l]).map(([k, v]) => [`${l} ${k}`, v, l, k])),
  ...OTHERS.flatMap(l => Object.entries(SIDE[l]).map(([k, v]) => [`${l} ${k} (side pages)`, v, l, k])),
];
const every = bad => texts.filter(([, text, lang, key]) => bad(text, lang, key)).map(([where, text]) => `${where}: ${text}`);

/* ── The two layouts ── */
test('there are words for the nine languages, and for the side pages in the eight others', () => [
  ...(Object.keys(SITE).sort().join() === [...LANGS].sort().join() ? [] : [Object.keys(SITE).join()]),
  ...(Object.keys(SIDE).sort().join() === [...OTHERS].sort().join() ? [] : [Object.keys(SIDE).join()]),
]);

// Each file holds its own language only, or somebody downloads words they can't read.
test('a language file adds its own language and no other', () => [...SITE_FILES, ...SIDE_FILES].flatMap(file => {
  const alone = { document: context.document, localStorage: context.localStorage };
  alone.window = alone;
  vm.createContext(alone);
  vm.runInContext(read(file), alone);
  const has = Object.keys(alone.FF_I18N || alone.FF_PAGES || {}).join(), own = /-(\w\w)\.js$/.exec(file)?.[1] || 'en';
  return has === own ? [] : [`${file}: ${has}`];
}));

test('the pages know the address of every language file', () => [
  ...['index.html', 'cinematic/index.html'].flatMap(page => OTHERS.filter(l => !new RegExp(`\\b${l}: '/assets/i18n-${l}\\.js\\?v=`).test(read(page))).map(l => `${page}: ${l}`)),
  ...OTHERS.filter(l => !new RegExp(`\\b${l}: '/assets/pages-i18n-${l}\\.js\\?v=`).test(read('assets/pages.js'))).map(l => `assets/pages.js: ${l}`),
]);

test('tools/i18n-unused.json keeps its keys in all nine languages, and none that a page loads', () => LANGS.flatMap(l => [
  ...Object.keys(UNUSED.en).filter(k => !(k in (UNUSED[l] || {}))).map(k => `${l} ${k} is missing`),
  ...Object.keys(UNUSED[l] || {}).filter(k => k in SITE[l]).map(k => `${l} ${k} is in assets/ too`),
]));

test('every language has every English key', () => OTHERS.flatMap(l =>
  Object.keys(EN).filter(k => !plural(k) && !(k in SITE[l])).map(k => `${l} ${k}`)));

test('no language has a key English lacks', () => OTHERS.flatMap(l =>
  Object.keys(SITE[l]).filter(k => !(k in EN) && !genre(k) && !plural(k)).map(k => `${l} ${k}`)));

test('counted phrases have every form the language needs, and no other', () => {
  const things = new Set(Object.keys(EN).map(plural).filter(Boolean).map(m => m[1]));
  return LANGS.flatMap(l => {
    const need = new Intl.PluralRules(LOCALE[l]).resolvedOptions().pluralCategories;
    // Spanish and French have a "many" for millions, which .other covers (see i18n.js)
    const spare = l === 'es' || l === 'fr' ? ['many'] : [];
    const have = Object.keys(SITE[l]).map(plural).filter(Boolean);
    return [
      ...[...things].flatMap(x => need.filter(c => !spare.includes(c) && !(`cin.n.${x}.${c}` in SITE[l])).map(c => `${l} cin.n.${x}.${c} is missing`)),
      ...have.filter(m => !things.has(m[1]) || !need.includes(m[2])).map(m => `${l} ${m[0]} is never used`),
    ];
  });
});

test('the same {gaps} and tags as the English', () => OTHERS.flatMap(l => Object.entries(SITE[l])
  // "one title", "two titles" may say it without the number
  .filter(([k, v]) => k in EN && (tags(v) !== tags(EN[k]) || (gaps(v) !== gaps(EN[k]) && !(plural(k) && !gaps(v)))))
  .map(([k, v]) => `${l} ${k}: ${gaps(EN[k])} ${tags(EN[k])} | ${gaps(v)} ${tags(v)}`)));

test('genre names: all of them in Norwegian, where TMDB has none; known ids elsewhere', () => {
  const ids = [28, 12, 16, 35, 80, 99, 18, 10751, 14, 36, 27, 10402, 9648, 10749, 878, 10770, 53, 10752, 37,
    10759, 10762, 10763, 10764, 10765, 10766, 10767, 10768].map(id => `genre.${id}`);
  return [
    ...ids.filter(k => !SITE.no[k]).map(k => `no ${k} is missing`),
    ...LANGS.flatMap(l => Object.keys(SITE[l]).filter(k => genre(k) && !ids.includes(k)).map(k => `${l} ${k} isn't a TMDB genre`)),
  ];
});

/* ── What the pages ask for ── */
// Anything in quotes that looks like a key ('cin.take', 'home.theme.scifi') has to be one, except:
const NOT_KEYS = new Set(['time.short', 'time.normal', 'time.long', 'wiz.q']);   // halves of wiz.* keys, joined in index.html
test('every key used in the two layouts and assets/*.js exists in English', () => {
  const areas = new Set(Object.keys(EN).map(k => k.split('.')[0]));
  const files = ['index.html', 'cinematic/index.html', ...readdirSync(new URL('../assets/', import.meta.url)).filter(f => f.endsWith('.js') && !/i18n(-\w\w)?\.js$/.test(f)).map(f => `assets/${f}`)];
  return files.flatMap(file => {
    const source = read(file), wrong = new Set();
    const check = key => { if (!(key in EN)) wrong.add(key in UNUSED.en ? `${key} (move it back from tools/i18n-unused.json)` : key); };
    for (const [, key] of source.matchAll(/\bt\(\s*['"]([\w.]+)['"]\s*[,)]/g)) check(key);
    for (const [, key] of source.matchAll(/\sdata-i18n(?:-[a-z]+)*="(\w+\.[\w.]+)"/g)) check(key);
    for (const [, key] of source.matchAll(/['"]([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+)['"]/g)) {
      if (areas.has(key.split('.')[0]) && !key.startsWith('cin.n.') && !NOT_KEYS.has(key)) check(key);
    }
    // t(`cin.take.${x}`): at least one key has that shape
    for (const [, shape] of source.matchAll(/\bt\(\s*`([\w.]+\$\{[^`]*)`/g)) {
      const like = new RegExp('^' + shape.split(/\$\{[^}]*\}/).map(s => s.replace(/\./g, '\\.')).join('.+') + '$');
      if (!Object.keys(EN).some(k => like.test(k))) wrong.add('`' + shape + '`');
    }
    return [...wrong].map(k => `${file}: ${k}`);
  });
});

/* ── The side pages: the English is in their HTML ── */
// What is inside the element whose opening tag ends at `from`.
function inside(html, tag, from) {
  const edge = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g');
  edge.lastIndex = from;
  for (let depth = 1, m; (m = edge.exec(html));) if (!(depth += m[1] ? -1 : 1)) return html.slice(from, m.index);
  return '';
}
const asked = new Map();     // key → { gaps, text }: what the five pages ask for
for (const page of PAGES) {
  const html = read(`${page}/index.html`);
  for (const [, key] of html.matchAll(/\sdata-i18n-aria="([^"]+)"/g)) if (!asked.has(key)) asked.set(key, { gaps: '', text: null });
  for (const m of html.matchAll(/<(\w+)[^<>]*\sdata-i18n="([^"]+)"[^<>]*>/g)) {
    const text = inside(html, m[1], m.index + m[0].length);
    asked.set(m[2], { gaps: [...text.matchAll(/data-slot="(\w+)"/g)].map(x => `{${x[1]}}`).sort().join(' '), text });
  }
}

test('pages-i18n-<lang>.js has exactly the keys the five pages ask for', () => OTHERS.flatMap(l => [
  ...[...asked.keys()].filter(k => !(k in SIDE[l])).map(k => `${l} ${k} is missing`),
  ...Object.keys(SIDE[l]).filter(k => !asked.has(k)).map(k => `${l} ${k}: no page asks for it`),
]));

test('a {gap} for every link and value in the pages\' sentences, and no tags', () => OTHERS.flatMap(l => Object.entries(SIDE[l])
  .filter(([k, v]) => asked.has(k) && (gaps(v) !== asked.get(k).gaps || tags(v)))
  .map(([k, v]) => `${l} ${k}: ${asked.get(k).gaps || 'none'} | ${gaps(v) || 'none'} ${tags(v)}`)));

test('the footer says the same on every page', () => [
  ...Object.keys(EN).filter(k => k.startsWith('foot.') && asked.get(k)?.text && asked.get(k).text !== EN[k]).map(k => `en ${k}: ${asked.get(k).text} | ${EN[k]}`),
  ...OTHERS.flatMap(l => Object.keys(SIDE[l]).filter(k => k.startsWith('foot.') && SIDE[l][k] !== SITE[l][k]).map(k => `${l} ${k}: ${SIDE[l][k]} | ${SITE[l][k]}`)),
]);

/* ── The words themselves ── */
test('no text is empty or has a space at an end', () => every(text => typeof text !== 'string' || !text || text !== text.trim()));
test('no key is written twice in a language (the last one would win)', () => [...SITE_FILES, ...SIDE_FILES].flatMap(file => {
  const seen = new Set();
  return read(file).split('\n').flatMap(line => {
    const key = /^\s+'([^']+)'\s*:/.exec(line)?.[1];
    if (!key) return [];
    const twice = seen.has(key);
    seen.add(key);
    return twice ? [`${file} ${key}`] : [];
  });
}));
test('no emoji, no arrows', () => every(text => /\p{Extended_Pictographic}|[←-⇿■-◿✀-➿⬀-⯿]/u.test(text)));
test('no em dashes', () => every(text => text.includes('—')));
test('an ellipsis is one character', () => every(text => text.includes('...')));
test('no Russian letters in Ukrainian', () => every((text, lang) => lang === 'uk' && /[ыэёъ]/i.test(text)));

// The Ukrainian site says «ти». Only the group picker talks to several people.
const VY = /(?<!\p{L})(?:ви|вас|вам|вами|ваш\p{L}*|\p{L}+(?:йте|іть|ете|єте|ите))(?!\p{L})/iu;
test('Ukrainian says «ти», except to a group', () => every((text, lang, key) => lang === 'uk' && !key.startsWith('group.') && VY.test(text)));

// Soft hyphens and word joiners: without them a long word breaks in the wrong place, or not at all.
const INVISIBLE = [
  [SIDE, 'de', 'priv.title', '\u00AD'], [SIDE, 'no', 'priv.title', '\u00AD'],
  [SITE, 'sv', 'wiz.mood.mind', '\u00AD'], [SITE, 'no', 'wiz.mood.mind', '\u00AD'],
  [SITE, 'de', 'dna.teaserTitle', '\u2060'], [SITE, 'sv', 'dna.teaserTitle', '\u2060'], [SITE, 'no', 'dna.teaserTitle', '\u2060'],
  [SITE, 'sv', 'acct.small', '\u2060'], [SITE, 'no', 'home.ios3', '\u2060'],
];
test('the invisible characters are still there', () => INVISIBLE.filter(([table, lang, key, char]) => !table[lang]?.[key]?.includes(char)).map(([, lang, key]) => `${lang} ${key}`));

console.log(failed ? `${failed} failed` : 'all ok');
process.exit(failed ? 1 : 0);
