/* Film and series titles in the visitor's language: GET /api/titles?type=movie|tv&lang=uk&ids=1,2,3
   → { titles: { "<id>": { title, title_en, poster_path, overview } } }, asked by assets/titles.js.

   Our own index, the nightly lists and the AI's picks are in English, and TMDB's lists fall back to the
   original title where a translation is missing. Here the fallback is the English one: a Norwegian page
   never shows 기생충. poster_path and overview are null unless TMDB has them in that language.

   One TMDB request per film. An unknown film is left out; one that TMDB was too slow for is left out too,
   and the answer then says partial: true and isn't cached. */

// The site's languages as TMDB writes them. Norwegian is no-NO: under nb-NO a film's own page comes back
// with its original title and no plot, though TMDB has both in Norwegian.
export const TMDB_LANG = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', zh: 'zh-CN', ar: 'ar-SA', uk: 'uk-UA', de: 'de-DE', sv: 'sv-SE', no: 'no-NO' };
// 'nb-NO' → 'no-NO'. Everything else as it came.
export const tmdbLang = lang => (/^n[bn]\b/i.test(lang || '') ? TMDB_LANG.no : lang);

const MAX_IDS = 40;
const ANSWER_MS = 1300;      // with the way there and back, about 1.5 s for the visitor
const DAY = 86400;
// Good answers stay at the edge for a day. Never an error: TMDB's "too many requests" would last as long.
export const KEPT = { cacheEverything: true, cacheTtlByStatus: { '200-299': DAY, '300-599': -1 } };

// The same rule as FFTitles.odd in assets/titles.js: a letter from a script this language doesn't read.
const READS = { uk: 'Cyrillic', zh: 'Han', ar: 'Arabic' };
export function oddScript(title, lang) {
  const own = READS[lang] ? `\\p{Script=${READS[lang]}}` : '';
  return new RegExp(`[^\\P{L}\\p{Script=Latin}\\p{Script=Common}\\p{Script=Inherited}${own}]`, 'u').test(title || '');
}

// Which country's version of a language comes first: the site's own, then the rest in TMDB's order.
// Chinese is Simplified here, so Singapore's goes before Hong Kong's and Taiwan's.
const COUNTRIES = { en: ['US', 'GB'], es: ['ES', 'MX'], fr: ['FR'], zh: ['CN', 'SG'], ar: ['SA', 'AE'], uk: ['UA'], de: ['DE'], sv: ['SE'], no: ['NO'] };
function inLanguage(list, lang) {
  const rank = x => { const i = COUNTRIES[lang].indexOf(x.iso_3166_1); return i < 0 ? 9 : i; };
  return (list || []).filter(x => x.iso_639_1 === lang).sort((a, b) => rank(a) - rank(b));
}

// TMDB's details, with translations and this language's images appended → the row above.
export function titleRow(d, lang) {
  const named = code => inLanguage(d.translations?.translations, code).map(t => t.data || {});
  const first = (list, key) => list.map(t => String(t[key] || '').trim()).find(Boolean) || null;
  const own = named(lang), english = named('en'), original = String(d.original_title || d.original_name || '').trim();
  const nameIn = (list, code) => {
    // Empty for the site's own country and full for another one: 卧虎藏龙 is right in China, not Taiwan's 臥虎藏龍.
    // And an English film that keeps its English title in France or Spain: Inception, not Quebec's Origine.
    if (list[0] && !list[0].title && !list[0].name && (itsOwn(code) || (code !== 'en' && !READS[code] && d.original_language === 'en'))) return original;
    const n = first(list, 'title') || first(list, 'name');
    return n && !oddScript(n, code) ? n : null;
  };
  // TMDB leaves a translated title empty when it is the original one, so a Chinese film has its Chinese title here.
  const itsOwn = code => (d.original_language === code || (code === 'zh' && d.original_language === 'cn')) && !oddScript(original, code) ? original : null;
  const title_en = nameIn(english, 'en') || itsOwn('en') || (oddScript(original, 'en') ? null : original || null);
  const title = nameIn(own, lang) || itsOwn(lang) || title_en;
  const posters = (d.images?.posters || []).filter(p => p.iso_639_1 === lang).map(p => p.file_path);
  const plot = first(own, 'overview');
  // The page gets TMDB's choice for the language when it is one of them, else the best of the site's own country.
  return {
    title, title_en,
    poster_path: posters.includes(d.poster_path) ? d.poster_path : inLanguage(d.images?.posters, lang)[0]?.file_path || null,
    // A plot filed under the wrong language: for the three with letters of their own it shows.
    overview: plot && (!READS[lang] || new RegExp(`\\p{Script=${READS[lang]}}`, 'u').test(plot)) ? plot : null,
  };
}

// One film from TMDB as such a row; null when there is no such film. Throws when TMDB doesn't answer.
export async function titleIn(type, id, lang, env, wait = 8000) {
  const u = new URL(`https://api.themoviedb.org/3/${type}/${id}`);
  u.search = new URLSearchParams({ language: TMDB_LANG[lang], append_to_response: 'translations,images', include_image_language: lang, api_key: env.TMDB_KEY });
  const r = await fetch(u.href, { headers: { 'User-Agent': 'FindFilm.ai/1.0' }, signal: AbortSignal.timeout(wait), cf: KEPT });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`TMDB ${r.status}`);
  return titleRow(await r.json(), lang);
}

export async function handleTitles(request, env, cors, waitUntil) {
  const json = (body, status = 200, keep = 'no-store') => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': keep, ...cors } });
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const asked = new URL(request.url).searchParams;
  const type = asked.get('type'), code = (asked.get('lang') || '').toLowerCase().split('-')[0], lang = code === 'nb' ? 'no' : code;
  const ids = [...new Set((asked.get('ids') || '').split(','))];
  if (type !== 'movie' && type !== 'tv') return json({ error: 'type must be movie or tv' }, 400);
  if (!Object.hasOwn(TMDB_LANG, lang)) return json({ error: 'Unknown lang' }, 400);
  if (ids.length > MAX_IDS || !ids.every(id => /^[1-9]\d{0,9}$/.test(id))) return json({ error: `ids must be 1 to ${MAX_IDS} TMDB ids` }, 400);

  // Tonight's shelves are the same films for everybody: one answer for all who ask in this language.
  ids.sort((a, b) => a - b);
  const edge = globalThis.caches?.default;
  const key = new URL(`/api/titles?type=${type}&lang=${lang}&ids=${ids}`, request.url).href;
  const kept = await edge?.match(key).catch(() => null);
  if (kept) return kept;

  const titles = {};
  let open = ids.length, failed = 0;
  const jobs = Promise.all(ids.map(async id => {
    try {
      const row = await titleIn(type, id, lang, env);
      if (row) titles[id] = row;
    } catch {
      failed++;
    }
    open--;
  }));
  let timer;
  await Promise.race([jobs, new Promise(done => { timer = setTimeout(done, ANSWER_MS); })]);
  clearTimeout(timer);
  // The late ones still reach the edge cache, so the next visitor gets them in time.
  if (open) waitUntil?.(jobs);

  if (open || failed) return json({ titles, partial: true });
  const answer = json({ titles }, 200, `public, max-age=${DAY}`);
  if (edge) waitUntil?.(edge.put(key, answer.clone()).catch(() => {}));
  return answer;
}
