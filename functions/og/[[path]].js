/**
 * Cloudflare Pages Function — a title's Share Card, drawn on request:
 *   /og/v3/<movie|tv>/<id>.jpg        wide, 1200×630   (link previews, the share sheet)
 *   /og/v3/<movie|tv>/<id>-tall.jpg   tall, 1080×1920  (Stories, Reels, TikTok)
 * Both take ?lang=<site language>.
 *
 * functions/index.js points og:image / twitter:image of a shared title at the
 * wide one (1.91:1: X, Facebook, LinkedIn and Slack show it uncropped), and
 * assets/share-card.js shows both. On the card: the TMDB backdrop, darkened; the
 * poster; the title; year and runtime; the FindFilm score (50% IMDb, 25% Rotten
 * Tomatoes, 25% Metacritic: FFScore in assets/score.js) with the sources it has.
 * The look is assets/ff-ui.css's: amber only on a score of 8.0 or more.
 *
 * Pipeline: TMDB (+ OMDb for the three scores) → satori turns the text column
 * into SVG paths → an SVG put together here (pictures, veil, text) → resvg
 * (pixels) → mozjpeg (JPEG). The three WebAssembly engines are bundled by
 * wrangler from package.json's dependencies; the fonts are static assets
 * (assets/og/*.ttf, read through env.ASSETS).
 * The pictures stay out of satori on purpose: it wraps every box in full-size
 * masks, which took resvg to 128 MB for the wide card alone. A Worker has 128 MB
 * for everything, and the tall card has 2.7 times the pixels.
 *
 * - A finished card is kept in KV for a week and in the colo's cache. The KV key is
 *   `ogimg:<version>:<type>:<id>`, plus `:tall` and `:<lang>` where they apply.
 *   sync-worker.js looks the plain form up, so don't change it on its own.
 *   To redraw them all, bump CARD_VERSION here, in functions/index.js and in
 *   assets/share-card.js, the pages' own /og/ URLs, and CARD_URL and CARD_KV in
 *   sync-worker.js. An older version's URL redirects to the current one.
 *   One drawn while something couldn't be fetched is kept for an hour only.
 * - Missing pieces degrade: no backdrop → the plain canvas; no poster → the text
 *   takes the width; no score → no score line; not out yet → its release date instead of
 *   the year.
 * - ?lang= localises the title, poster and lines (LANGS). The fonts draw Latin, Greek
 *   and Cyrillic: Arabic and Chinese get the English card, and a title they can't
 *   draw falls back to the English one, or is left off (og:title and the poster
 *   have it).
 * - Anything that fails (unknown id, adult title, TMDB down, a render error)
 *   redirects to the site's default card, which is never cached.
 */

import satori, { init as initSatori } from 'satori/wasm';
import initYoga from 'yoga-wasm-web';
import yogaWasm from 'yoga-wasm-web/dist/yoga.wasm';
import { Resvg, initWasm as initResvg } from '@resvg/resvg-wasm';
import resvgWasm from '@resvg/resvg-wasm/index_bg.wasm';
import encodeJpeg, { init as initJpeg } from '@jsquash/jpeg/encode.js';
import jpegWasm from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm';

const CARD_VERSION = 'v3';
const TTL_SEC      = 7 * 86400;
const RETRY_SEC    = 3600;       // a card drawn while a picture or the critics' scores couldn't be fetched
const FALLBACK     = 'https://findfilm.ai/assets/og-image.jpg?v=cec01621';
const IMG          = 'https://image.tmdb.org/t/p/';
// Good answers are shared between a title's cards for a day. Never an error: "over the daily limit" would last as long.
const KEPT         = { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '300-599': -1 } };

// assets/ff-ui.css's colours and faces.
const CANVAS = '#09090B', INK = '#F4F4F0', INK_2 = '#ABA69C', LAMP = '#F0A93B';
const TOP_SCORE = 8;
const FONTS = [
  ['Display', 500, 'display-500.ttf'],   // Noto Serif Display, 62.5% width
  ['Text',    400, 'text-400.ttf'],      // Golos Text
  ['Text',    600, 'text-600.ttf'],
  ['Num',     500, 'num-500.ttf'],       // Martian Mono, 75% width
];
// What the display face can draw: Latin, Greek, Cyrillic, punctuation, the usual symbols.
const DRAWABLE = /^[ -~ -ͷ΄-ϡЀ-ԯḀ-῾ -⁤⁰-₎₠-₿℀-⅏]*$/;

// Sizes are in the card's own pixels. `titles`: font sizes to try, largest first.
const FORMATS = {
  wide: {
    w: 1200, h: 630, pad: 56, poster: { w: 345, h: 518 }, gap: 49,
    titles: [112, 104, 96, 88, 80, 72, 64, 56, 48, 42],
    facts: 29, score: 128, small: 23, mark: 28, spaces: { facts: 20, score: 32, small: 26, mark: 34 },
  },
  tall: {
    // The apps draw their own controls over the top 250px and the bottom 320px.
    w: 1080, h: 1920, pad: 96, top: 270, bottom: 1600, poster: { w: 560, h: 840 }, posterMin: 540, gap: 52,
    titles: [148, 136, 124, 112, 100, 90, 80, 70, 60, 52],
    facts: 42, score: 176, small: 34, mark: 40, spaces: { facts: 28, score: 40, small: 34, mark: 44 },
  },
};

// The site's languages these fonts can draw. Durations and seasons read as in
// assets/i18n.js (cin.dur.*, cin.n.seasons.*).
const LANGS = {
  en: { tmdb: 'en-US', intl: 'en-GB', hm: '{h}h {m}m',          h: '{h}h',    m: '{m}m',    seasons: { one: '{n} season', other: '{n} seasons' },
        from: 'from {list}',      out: 'Out {date}' },
  es: { tmdb: 'es-ES', intl: 'es-ES', hm: '{h} h {m} min',      h: '{h} h',   m: '{m} min', seasons: { one: '{n} temporada', other: '{n} temporadas' },
        from: 'según {list}',     out: 'Estreno: {date}' },
  fr: { tmdb: 'fr-FR', intl: 'fr-FR', hm: '{h} h {m} min',      h: '{h} h',   m: '{m} min', seasons: { one: '{n} saison', other: '{n} saisons' },
        from: 'd’après {list}',   out: 'Sortie le {date}' },
  uk: { tmdb: 'uk-UA', intl: 'uk-UA', hm: '{h} год {m} хв',     h: '{h} год', m: '{m} хв',  seasons: { one: '{n} сезон', few: '{n} сезони', many: '{n} сезонів', other: '{n} сезону' },
        from: 'за даними {list}', out: 'Прем’єра {date}' },
  de: { tmdb: 'de-DE', intl: 'de-DE', hm: '{h} Std. {m} Min.',  h: '{h} Std.', m: '{m} Min.', seasons: { one: '{n} Staffel', other: '{n} Staffeln' },
        from: 'laut {list}',      out: 'Ab {date}' },
  sv: { tmdb: 'sv-SE', intl: 'sv-SE', hm: '{h} tim {m} min',    h: '{h} tim', m: '{m} min', seasons: { one: '{n} säsong', other: '{n} säsonger' },
        from: 'enligt {list}',    out: 'Premiär {date}' },
  no: { tmdb: 'no-NO', intl: 'nb-NO', hm: '{h} t {m} min',      h: '{h} t',   m: '{m} min', seasons: { one: '{n} sesong', other: '{n} sesonger' },
        from: 'ifølge {list}',    out: 'Premiere {date}' },
};
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (all, key) => vars[key] ?? all);

export async function onRequestGet(context) {
  const { request, env, params, waitUntil } = context;
  const url = new URL(request.url);
  const [version, type, file] = params.path || [];
  const [, id, tall] = /^([1-9]\d{0,9})(-tall)?\.jpg$/.exec(file || '') || [];
  if (!/^v\d+$/.test(version || '') || (type !== 'movie' && type !== 'tv') || !id) {
    return new Response('Not found', { status: 404 });
  }
  const asked = (url.searchParams.get('lang') || '').slice(0, 2).toLowerCase();
  const lang = Object.hasOwn(LANGS, asked) ? asked : 'en';
  // One address per card, whatever else the query string carries.
  const path = `/og/${CARD_VERSION}/${type}/${id}${tall || ''}.jpg${lang === 'en' ? '' : `?lang=${lang}`}`;
  if (version !== CARD_VERSION) {   // an unfurl that kept an older image URL
    return Response.redirect(new URL(path, url).href, 301);
  }

  const cache = caches.default;
  const cacheKey = new Request(url.origin + path);
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const kvKey = `ogimg:${CARD_VERSION}:${type}:${id}${tall ? ':tall' : ''}${lang === 'en' ? '' : `:${lang}`}`;
  // Whether a stored card was whole is stored with it: an unfinished one is kept for an hour, also by whoever gets it second.
  const kept = await env.MOVIES_CACHE?.getWithMetadata(kvKey, 'arrayBuffer').catch(() => null);
  let jpeg = kept?.value, whole = kept?.metadata?.whole !== false;
  if (!jpeg) {
    let card;
    try {
      card = await drawCard(env, request, { type, id, lang, format: tall ? 'tall' : 'wide' });
    } catch (err) {
      console.warn(`og card ${type}/${id}: ${err?.message || err}`);
      return Response.redirect(FALLBACK, 302);
    }
    if (!card) return Response.redirect(FALLBACK, 302);
    ({ jpeg, whole } = card);
    waitUntil(env.MOVIES_CACHE?.put(kvKey, jpeg, { expirationTtl: whole ? TTL_SEC : RETRY_SEC, metadata: { whole } }).catch(() => {}));
  }

  const res = new Response(jpeg, {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': `public, max-age=${whole ? 86400 : RETRY_SEC}`,
      'Access-Control-Allow-Origin': '*',
    },
  });
  waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

/* ── Engines and fonts: loaded once per isolate ─────────────────────────── */

// satori stays on 0.15: from 0.16 on it shapes text with HarfBuzz, whose
// Emscripten build compiles its embedded WebAssembly at runtime, and Workers
// only run WebAssembly that was bundled ahead of time.
let enginesReady = null;
function engines() {
  enginesReady ||= Promise.all([initYoga(yogaWasm).then(initSatori), initResvg(resvgWasm), initJpeg(jpegWasm)])
    .catch(err => { enginesReady = null; throw err; });
  return enginesReady;
}

let fontsReady = null;
function fonts(env, request) {
  fontsReady ||= Promise.all(FONTS.map(async ([name, weight, file]) => {
    const res = await env.ASSETS.fetch(new URL(`/assets/og/${file}`, request.url));
    if (!res.ok) throw new Error(`font ${file}: HTTP ${res.status}`);
    return { name, weight, style: 'normal', data: await res.arrayBuffer() };
  })).catch(err => { fontsReady = null; throw err; });
  return fontsReady;
}

/* ── The card ───────────────────────────────────────────────────────────── */

// → { jpeg: an ArrayBuffer, whole: false if something is missing that may be there later }, or null for a title that gets no card.
async function drawCard(env, request, { type, id, lang, format }) {
  const F = FORMATS[format], L = LANGS[lang];
  const details = language => fetchJSON(`https://api.themoviedb.org/3/${type}/${id}?language=${language}&append_to_response=external_ids&api_key=${env.TMDB_KEY}`);
  const [en, local] = await Promise.all([details(LANGS.en.tmdb), lang === 'en' ? null : details(L.tmdb).catch(() => null)]);
  const nameOf = d => (type === 'tv' ? d?.name : d?.title) || '';
  if (!nameOf(en) || en.adult) return null;
  const d = local || en;

  const imdbId = en.imdb_id || en.external_ids?.imdb_id, back = d.backdrop_path || en.backdrop_path, front = d.poster_path || en.poster_path;
  const [od, backdrop, poster, , fontList] = await Promise.all([
    // OMDb's daily allowance is small: the other formats and languages of a title reuse this answer.
    imdbId ? fetchJSON(`https://www.omdbapi.com/?i=${imdbId}&apikey=${env.OMDB_KEY}`, 2500, KEPT).catch(() => null) : null,
    picture(back, 'w1280'),
    picture(front, format === 'tall' ? 'w780' : 'w500'),
    engines(),
    fonts(env, request),
  ]);
  const whole = !(imdbId && (!od || /limit/i.test(od.Error || ''))) && !(back && !backdrop) && !(front && !poster) && !(lang !== 'en' && !local);

  const text = await textColumn({
    title: [nameOf(local), nameOf(en)].find(name => name && DRAWABLE.test(name)) || '',
    facts: facts({ ...d, runtime: en.runtime || d.runtime }, type, L),   // TMDB's other languages can have another cut's running time
    score: score(od, en),
  }, F, L, F.w - 2 * F.pad - (format === 'wide' && poster ? F.poster.w + F.gap : 0), fontList);

  // resvg's objects live in WebAssembly memory, which never shrinks again. Nothing is awaited until they are
  // freed, so it holds one card at a time however many are asked for at once.
  const resvg = new Resvg(compose(format, F, text, backdrop, poster), { font: { loadSystemFonts: false } });
  let image, data;
  try {
    for (const pic of [backdrop, poster]) if (pic) resvg.resolveImage(pic.href, pic.bytes);
    image = resvg.render();
    const px = image.pixels;   // a copy
    data = new Uint8ClampedArray(px.buffer, px.byteOffset, px.byteLength);
  } finally {
    image?.free();
    resvg.free();
  }
  return { jpeg: await encodeJpeg({ data, width: F.w, height: F.h }, { quality: 82 }), whole };
}

// The pictures, the veil that keeps the text readable over any of them, and the text.
function compose(format, F, text, backdrop, poster) {
  const { w, h, pad } = F;
  let posterBox, textX, textY, veil = '', backHeight = h;
  if (format === 'wide') {
    posterBox = { x: pad, y: (h - F.poster.h) / 2, ...F.poster };
    textX = poster ? pad + F.poster.w + F.gap : pad;
    textY = (h - text.height) / 2;
    veil = `<rect width="${w}" height="${h}" fill="url(#side)"/><rect width="${w}" height="${h}" fill="url(#foot)"/>`;
  } else {
    // Text sits on the bottom of the free area and the poster takes what is left above it.
    // With no picture at all the text is centred there.
    textX = pad;
    textY = poster || backdrop ? F.bottom - text.height : (F.top + F.bottom - text.height) / 2;
    const posterH = Math.min(F.poster.h, textY - F.gap - F.top);
    posterBox = { x: pad, y: textY - F.gap - posterH, w: Math.round(posterH * 2 / 3), h: posterH };
    backHeight = 1240;
    veil = `<rect width="${w}" height="${backHeight + 1}" fill="url(#down)"/>`;
  }
  const image = (pic, x, y, iw, ih, extra = '') =>
    `<image href="${pic.href}" x="${x}" y="${y}" width="${iw}" height="${ih}" preserveAspectRatio="xMidYMid slice" ${extra}/>`;
  const stops = list => list.map(([at, alpha]) => `<stop offset="${at}" stop-color="${CANVAS}" stop-opacity="${alpha}"/>`).join('');
  const p = posterBox, box = `x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="6"`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="side" x1="0" y1="0" x2="1" y2="0">${stops([[0, 0.94], [0.45, 0.9], [0.78, 0.76], [1, 0.4]])}</linearGradient>
      <linearGradient id="foot" x1="0" y1="1" x2="0" y2="0">${stops([[0, 0.6], [0.5, 0]])}</linearGradient>
      <linearGradient id="down" x1="0" y1="0" x2="0" y2="1">${stops([[0, 0.5], [0.4, 0.6], [0.8, 0.92], [1, 1]])}</linearGradient>
      <clipPath id="poster"><rect ${box}/></clipPath>
    </defs>
    <rect width="${w}" height="${h}" fill="${CANVAS}"/>
    ${backdrop ? image(backdrop, 0, 0, w, backHeight) + veil : ''}
    ${poster ? `${image(poster, p.x, p.y, p.w, p.h, 'clip-path="url(#poster)"')}<rect ${box} fill="none" stroke="#fff" stroke-opacity="0.1" stroke-width="2"/>` : ''}
    <g transform="translate(${textX} ${textY})">${text.svg}</g>
  </svg>`;
}

/* ── Text ───────────────────────────────────────────────────────────────── */

const TITLE_LINE = 1.04;   // line height of the display face
const TITLE_LINES = 3;

// The title, facts, score, sources and address, one under another
// → { svg: what goes inside an <svg>, height }.
async function textColumn({ title, facts, score }, F, L, width, fontList) {
  const S = F.spaces;
  const rest = [
    facts.length && h('div', { display: 'flex', marginTop: S.facts, fontFamily: 'Num', fontWeight: 500, fontSize: F.facts, lineHeight: 1.2, color: INK_2 },
      ...facts.map((fact, i) => h('div', { marginLeft: i ? F.facts : 0 }, fact))),
    score && h('div', { display: 'flex', marginTop: S.score, marginLeft: -F.score * 0.04, fontFamily: 'Num', fontWeight: 500, fontSize: F.score, lineHeight: 0.86,
                        letterSpacing: -F.score * 0.05, color: score.value >= TOP_SCORE ? LAMP : INK },
      score.value.toLocaleString(L.intl, { minimumFractionDigits: 1, maximumFractionDigits: 1 })),
    score && h('div', { display: 'block', marginTop: S.small, fontFamily: 'Text', fontWeight: 400, fontSize: F.small, lineHeight: 1.3, color: INK_2 },
      // No-break spaces: satori then draws the line in one piece, with even gaps between the words.
      fill(L.from, { list: new Intl.ListFormat(L.intl, { type: 'conjunction' }).format(score.sources) }).replace(/ /g, '\u00A0')),
    h('div', { display: 'flex', marginTop: S.mark, fontFamily: 'Text', fontWeight: 600, fontSize: F.mark, lineHeight: 1.1, color: INK }, 'findfilm.ai'),
  ];
  const draw = (...children) => satori(h('div', { width, display: 'flex', flexDirection: 'column' }, ...children), { width, fonts: fontList, pointScaleFactor: 4 });

  if (title) {
    title = title.replace(/ ([-–—]) /g, '\u00A0$1 ');   // a dash ends a line, it doesn't start one
    const room = (F.bottom ? F.bottom - F.top - F.gap - F.posterMin : F.h - 2 * F.pad) - svgSize(await draw(...rest)).height;
    rest.unshift(await fitTitle(title, F.titles, width, room, fontList));
  }
  const svg = await draw(...rest);
  return { svg: svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>')), height: svgSize(svg).height };
}

const titleNode = (title, size, extra) => h('div', { display: 'block', fontFamily: 'Display', fontWeight: 500, fontSize: size, lineHeight: TITLE_LINE, color: INK, ...extra }, title);

// The title at the largest size that keeps its words whole and fits both its lines and its
// room, or up to a fifth smaller if that saves a line. Measuring is a layout in satori, about
// a millisecond. A title too long for the smallest size is cut with an ellipsis (and not
// balanced: satori would narrow it to nothing).
async function fitTitle(title, sizes, width, room, fontList) {
  const longest = title.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '');
  const perPixel = svgSize(await satori(titleNode(longest, 100, { whiteSpace: 'nowrap' }), { height: 200, fonts: fontList })).width / 100;
  let best = null;
  for (const size of sizes) {
    if (best && (best.lines === 1 || size < best.size * 0.8)) break;
    if (perPixel * size > width) continue;
    const { height } = svgSize(await satori(titleNode(title, size), { width, fonts: fontList }));
    const lines = Math.round(height / (size * TITLE_LINE));
    if (height <= room + 2 && lines <= TITLE_LINES && (!best || lines < best.lines)) best = { size, lines };
  }
  return best ? titleNode(title, best.size, { textWrap: 'balance' })
              : titleNode(title, sizes[sizes.length - 1], { lineClamp: TITLE_LINES });
}

// satori leaves out the side it isn't given and reports what the content took.
function svgSize(svg) {
  const [, width, height] = /^<svg width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  return { width: Number(width), height: Number(height) };
}

// h(type, style, ...children) → a satori node; falsy children are dropped. A div is
// flex unless it says otherwise: satori lays out nothing else.
function h(type, style, ...rest) {
  const children = rest.filter(c => c || c === 0);
  if (type === 'div' && !style.display) style = { display: 'flex', ...style };
  return { type, props: { style, children: children.length === 1 ? children[0] : children } };
}

/* ── Facts ──────────────────────────────────────────────────────────────── */

// ["2014", "2h 49m"] / ["2008–2013", "5 seasons"] / ["Out 6 Nov 2027"] for a title that isn't out yet
function facts(d, type, L) {
  const parts = [];
  const date = (type === 'tv' ? d.first_air_date : d.release_date) || '';
  if (date && new Date(date) > new Date()) {
    parts.push(fill(L.out, { date: new Date(date).toLocaleDateString(L.intl, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) }));
  } else if (type === 'tv') {
    const from = date.slice(0, 4);
    const to = (d.last_air_date || '').slice(0, 4);
    const ended = d.status === 'Ended' || d.status === 'Canceled';
    if (from) parts.push(ended && to && to !== from ? `${from}–${to}` : ended ? from : `${from}–`);
  } else if (date) {
    parts.push(date.slice(0, 4));
  }
  const n = type === 'tv' && d.number_of_seasons;
  if (n) parts.push(fill(L.seasons[new Intl.PluralRules(L.intl).select(n)] || L.seasons.other, { n }));
  if (d.runtime > 0) {
    const hours = Math.floor(d.runtime / 60), m = d.runtime % 60;
    parts.push(fill(hours ? (m ? L.hm : L.h) : L.m, { h: hours, m }));
  }
  return parts;
}

// The site's own score (FFScore.value in assets/score.js): 50% IMDb, 25% Rotten
// Tomatoes, 25% Metacritic on a 10-point scale, a missing source left out and the
// others keeping their proportions; TMDB's user score when OMDb has none.
function score(od, d) {
  const srcs = [];
  const add = (name, v, w) => { if (v > 0) srcs.push({ name, v, w }); };
  add('IMDb', parseFloat(od?.imdbRating), 0.5);
  add('Rotten Tomatoes', parseInt((od?.Ratings || []).find(r => r.Source === 'Rotten Tomatoes')?.Value, 10) / 10, 0.25);
  add('Metacritic', parseInt(od?.Metascore, 10) / 10, 0.25);
  if (!srcs.length && d.vote_average > 0 && d.vote_count >= 20) add('TMDB', d.vote_average, 1);
  if (!srcs.length) return null;

  const avg = srcs.reduce((s, x) => s + x.v * x.w, 0) / srcs.reduce((s, x) => s + x.w, 0);
  // Rounded here, so the number that reads 8.0 is also the one that turns amber.
  return { value: Number(avg.toFixed(1)), sources: srcs.map(s => s.name) };
}

/* ── Fetch helpers ──────────────────────────────────────────────────────── */

async function fetchJSON(url, timeoutMs = 4000, cf = undefined) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cf });
  if (!res.ok) return null;
  return res.json();
}

// A TMDB picture → { href, bytes } for resvg's resolveImage(), or null.
async function picture(path, size) {
  if (!path) return null;
  const href = IMG + size + path;
  try {
    const res = await fetch(href, { signal: AbortSignal.timeout(4000), cf: KEPT });
    if (!res.ok) return null;
    if (!/^image\/(jpeg|png)/.test(res.headers.get('Content-Type') || 'image/jpeg')) return null;   // what resvg decodes
    return { href, bytes: new Uint8Array(await res.arrayBuffer()) };
  } catch {
    return null;
  }
}
