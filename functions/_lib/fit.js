/* "FindFilm AI's take" on a film or series (POST /api/fit-summary): who will love it, what watching it is
   like, and an honest reason to skip it. No network but TMDB's and no cache here: [[path]].js has the route
   and the KV, tools/titles-test.mjs the tests.

   The model gets TMDB's facts, so every line is about this title, and writes in the page's language. It
   names the films it compares to by their English titles in [[double brackets]]: each is looked up on TMDB
   and printed under its title in that language, and a line with a film that doesn't exist is thrown away
   ("у стилі Вогненої зброї"). People go the same way, in {{double braces}}: only those in the facts, spelled
   as on the film's page. The Arabic note for Inception had its music by one "إبراهيم". */
import { KEPT, oddScript, titleIn, titleRow, TMDB_LANG } from './titles.js';

/* Compared on five films and three series in every language (December 2026). DeepSeek wrote the cleanest
   sentences in all of them and answered in 2-4 s. Llama 70B put Hindi and English words into Arabic and
   Ukrainian, and Llama 4 Scout, which wrote the Arabic before, took up to 16 s. */
export const FIT_MODEL = '@cf/deepseek-ai/deepseek-v4.1-flash-1214';
const FIT_OPTIONS = { reasoning_effort: 'none' };   // no thinking first: nobody waits for that
// When it fails: Cloudflare retires models, and this one needs a paid Workers plan.
export const BACKUP_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const ASK_MS = 11000, TOTAL_MS = 21000;   // the page gives up at 25 s

/* Per language: its name for the model; how it addresses the reader; its words for a film and a
   series ("سلسلة" is a chain, "серія" an episode); the headings on the page (cin.take.* in
   assets/i18n.js), which a line must not repeat; the words "If you" the last line opens with, and what may
   stand there; its quotation marks for titles; and an answer about another film. The example does more for
   the grammar than any rule: without it the Norwegian left out "Hvis" and the Ukrainian wrote "Ти не любить". */
export const FIT_LANGS = {
  en: {
    name: 'English', you: 'you', heads: ['Who’ll love it', 'The experience', 'Maybe skip it'], skip: 'If you', opens: /^If you/, quotes: ['', ''],
    example: ['Anyone charmed by the films [[Amélie]] and [[Knives Out]] will enjoy this elegant caper about a hotel concierge and a stolen painting.',
      'It races along like a wind-up toy, with pastel sets, dry jokes and {{Ralph Fiennes}} swearing at exactly the right moments.',
      'If you tire quickly of perfectly symmetrical shots and mannered dialogue, an hour and a half of it may be too much.'],
  },
  es: {
    name: 'Spanish (Spain)', you: 'tú', kinds: ['una película', 'una serie'], heads: ['A quién le encantará', 'La experiencia', 'Quizá no es para ti'], skip: 'Si', opens: /^Si /, quotes: ['«', '»'],
    example: ['Quien disfrutó de las películas [[Amélie]] y [[Knives Out]] lo pasará en grande con esta elegante aventura sobre un conserje de hotel y un cuadro robado.',
      'Avanza como un juguete de cuerda, con decorados de color pastel, humor seco y un {{Ralph Fiennes}} que suelta tacos justo cuando toca.',
      'Si te cansan los planos perfectamente simétricos y los diálogos afectados, hora y media así puede hacérsete larga.'],
  },
  fr: {
    name: 'French', you: 'vous', kinds: ['un film', 'une série'], heads: ['Pour qui', 'L’expérience', 'Peut-être pas pour vous'], skip: 'Si', opens: /^(Si |S[’']il)/, quotes: ['« ', ' »'],
    example: ['Ceux qui ont aimé les films [[Amélie]] et [[Knives Out]] se régaleront de cette élégante escroquerie autour d’un concierge d’hôtel et d’un tableau volé.',
      'Le film file comme un jouet mécanique, entre décors pastel, humour pince-sans-rire et un {{Ralph Fiennes}} qui jure toujours au bon moment.',
      'Si les plans parfaitement symétriques et les dialogues très écrits vous lassent vite, une heure et demie de ce régime peut vous sembler longue.'],
  },
  zh: {
    name: 'Simplified Chinese', you: '你', kinds: ['电影', '剧集'], heads: ['适合谁看', '观影体验', '可能不适合你'], skip: '如果你', opens: /^如果你/, quotes: ['《', '》'],
    example: ['喜欢电影[[Amélie]]和[[Knives Out]]的人，会爱上这场围绕酒店礼宾员和一幅失窃名画展开的优雅冒险。',
      '全片像上了发条的玩具一样轻快，粉彩布景配上冷幽默，{{Ralph Fiennes|拉尔夫·费因斯}}总在最恰当的时刻爆粗口。',
      '如果你很快就会厌倦完美对称的构图和刻意雕琢的台词，一个半小时看下来可能会觉得有点腻。'],
  },
  ar: {
    name: 'Arabic (Modern Standard)', you: 'أنت', kinds: ['فيلم', 'مسلسل'], heads: ['لمن يناسب', 'التجربة', 'قد لا يناسبك'], skip: 'إذا كنت', opens: /^إذا /, quotes: ['«', '»'],
    example: ['من أحب فيلمي [[Amélie]] و[[Knives Out]] سيستمتع بهذه المغامرة الأنيقة عن موظف استقبال في فندق ولوحة مسروقة.',
      'يمضي الفيلم بخفة لعبة ميكانيكية، بديكورات بألوان الباستيل وفكاهة جافة، و{{Ralph Fiennes|رالف فاينز}} الذي يشتم في اللحظة المناسبة تمامًا.',
      'إذا كنت تملّ بسرعة من اللقطات المتناظرة تمامًا والحوارات المتكلفة، فقد تبدو لك ساعة ونصف منها أطول من اللازم.'],
  },
  uk: {
    name: 'Ukrainian', you: 'ти', kinds: ['фільм', 'серіал'], heads: ['Кому сподобається', 'Враження', 'Може не підійти'], skip: 'Якщо ти', opens: /^Якщо (ти|тобі|тебе|твої|для тебе) /, quotes: ['«', '»'],
    example: ['Тим, кому до душі фільми [[Amélie]] та [[Knives Out]], припаде до смаку ця вишукана авантюра про консьєржа готелю та викрадену картину.',
      'Фільм летить, наче заведена іграшка: пастельні декорації, сухий гумор і {{Ralph Fiennes|Рейф Файнс}}, який лається саме тоді, коли треба.',
      'Якщо ти швидко втомлюєшся від ідеально симетричних кадрів і манірних діалогів, півтори години такого кіно можуть видатися задовгими.'],
  },
  de: {
    name: 'German', you: 'du', kinds: ['ein Film', 'eine Serie'], heads: ['Für wen', 'So fühlt es sich an', 'Eher nichts für dich'], skip: 'Wenn du', opens: /^Wenn (du|dir|dich) /, quotes: ['„', '“'],
    example: ['Wer die Filme [[Amélie]] und [[Knives Out]] mag, wird an dieser eleganten Gaunerei um einen Concierge und ein gestohlenes Gemälde viel Freude haben.',
      'Der Film schnurrt ab wie ein Aufziehspielzeug, mit pastellfarbenen Kulissen, trockenem Witz und einem {{Ralph Fiennes}}, der immer im richtigen Moment flucht.',
      'Wenn du perfekt symmetrische Bilder und gestelzte Dialoge schnell leid bist, können dir anderthalb Stunden davon zu viel werden.'],
  },
  sv: {
    name: 'Swedish', you: 'du', kinds: ['en film', 'en serie'], heads: ['För vem', 'Upplevelsen', 'Kanske inte för dig'], skip: 'Om du', opens: /^Om du /, quotes: ['”', '”'],
    example: ['Den som tycker om filmerna [[Amélie]] och [[Knives Out]] får mycket roligt av det här eleganta äventyret om en hotellportier och en stulen tavla.',
      'Filmen rusar fram som en uppdragen leksak, med pastellfärgade kulisser, torr humor och en {{Ralph Fiennes}} som svär i exakt rätt ögonblick.',
      'Om du snabbt tröttnar på perfekt symmetriska bilder och tillgjord dialog kan en och en halv timme av det bli för mycket.'],
  },
  no: {
    name: 'Norwegian (Bokmål)', you: 'du', kinds: ['en film', 'en serie'], heads: ['For hvem', 'Opplevelsen', 'Kanskje ikke for deg'], skip: 'Hvis du', opens: /^Hvis du /, quotes: ['«', '»'],
    example: ['Den som liker filmene [[Amélie]] og [[Knives Out]], vil kose seg med dette elegante eventyret om en hotellportier og et stjålet maleri.',
      'Filmen suser av gårde som et opptrekkbart leketøy, med pastellfargede kulisser, tørr humor og en {{Ralph Fiennes}} som banner i akkurat riktig øyeblikk.',
      'Hvis du fort går lei av perfekt symmetriske bilder og kunstlet dialog, kan halvannen time av dette bli i meste laget.'],
  },
};

const LINES = ['forYou', 'experience', 'skipIf'];
// The languages that write names in letters of their own, with an example of a name in a sentence (Ukrainian declines it).
const PEOPLE_IN = { uk: '{{Ralph Fiennes|Рейфа Файнса}}', ar: '{{Ralph Fiennes|رالف فاينز}}', zh: '{{Ralph Fiennes|拉尔夫·费因斯}}' };

export function fitPrompt(type, lang) {
  const L = FIT_LANGS[lang], what = type === 'tv' ? 'series' : 'film';
  return `You are FF Bot, the film-obsessed robot of FindFilm.ai, giving a friend your honest, spoiler-free take on one ${what}: warm, witty and specific. Use what you know for certain about this ${what} as well as the facts given. Every sentence must be true of THIS ${what} and no other.

Write in ${L.name}${lang === 'en' ? '' : `, the way an educated native speaker writes: simple sentences, correct endings and agreement, nothing translated word for word from English`}. Address the reader as "${L.you}".

Reply with exactly three lines and nothing else, starting with "forYou: ", "experience: " and "skipIf: ". Only these labels are in English${lang === 'en' ? ' code' : ''}. Each line is one complete, grammatical sentence ${lang === 'zh' ? 'of 25-50 characters' : 'of 12-24 words'}. The page prints a heading above it, so never repeat the heading.
- forYou (heading "${L.heads[0]}"): who will love it, through a taste they already have: name one or two famous films or series a sharp critic would compare it to (close in tone and story, not just genre), and the hook that will grab them.
- experience (heading "${L.heads[1]}"): what watching it actually feels like: the pace, the tone and the standout thing (a performance, the score, the look, the writing), with a concrete detail.
- skipIf (heading "${L.heads[2]}"): an honest, specific reason someone might not enjoy it (graphic violence, a slow first hour, a bleak tone, its length, subtitles, but only if it isn't in English; a cliffhanger ending), said kindly. It opens with "${L.skip}" and has a main clause after it.

Titles: write every other film or series by its English title in double square brackets, like [[The Silence of the Lambs]], even in ${L.name}; the page puts the right title there. ${lang === 'en' ? '' : `Put the word for a film ("${L.kinds[0]}") or a series ("${L.kinds[1]}") before it, so the title itself needs no ending. `}Only famous, real titles you are sure of, never this ${what} itself.
People: only those in the facts, in the parts given there, never anybody else, not even to compare. Write each in double curly braces: ${PEOPLE_IN[lang] ? `the name in Latin letters exactly as in the facts, a bar, and the name as your sentence needs it in ${L.name}, spelled like the one in brackets in the facts: ${PEOPLE_IN[lang]}` : '{{Ralph Fiennes}}'}. Characters need no braces.
Never reveal twists, character fates or the ending. A warning stays general: "graphic violence", never what happens or to whom, not even "involving children". Never write lines that would fit any ${what}, like "fans of the genre will love this", "an emotional rollercoaster" or "a must-watch".

An example, for another film. Copy its form, not its words:
${LINES.map((k, i) => `${k}: ${L.example[i]}`).join('\n')}`;
}

// The answer's three lines by name, or null.
export function fitLines(text) {
  const out = {};
  for (const m of String(text || '').matchAll(/^[\s*-]*(forYou|experience|skipIf)[*\s]*[:：][*\s]*(.+)$/gim)) {
    const key = LINES.find(k => k.toLowerCase() === m[1].toLowerCase());
    out[key] ||= m[2].trim();
  }
  return Object.keys(out).length ? out : null;
}

// The model sometimes answers in English, or in Latin letters, whatever it was asked for. True when `text` is in `lang`:
// by its letters for the languages with their own, else by which small words it has more of.
const SCRIPT = { uk: /\p{Script=Cyrillic}/gu, ar: /\p{Script=Arabic}/gu, zh: /\p{Script=Han}/gu };
// Letters its neighbours have and it doesn't (Russian in Ukrainian, Swedish in Norwegian and the other way round),
// and the English word the models let through ("i series «Succession»").
const NOT_ITS = { uk: /[ыэъё]/i, no: /[äö]|\bseries\b/i, sv: /[æø]|\bseries\b/i, de: /\bseries\b/i };
const WORDS = {
  en: 'the and of with you this that your who but it its from if not to',
  es: 'el la los las de del que y en un una con por si te tu no es para su', fr: 'le la les de des du et un une en que qui tu si pour pas est ce dans avec',
  de: 'der die das den dem und ein eine einen mit für ist nicht zu von du dich wenn im auf', sv: 'och att det som en ett är för med på inte av du om den i',
  no: 'og å det som en et er for med på ikke av du om den i',
};
export function fitInLanguage(lang, text) {
  // A Chinese word in the middle of an Arabic sentence, or two alphabets in one word: the model lost its way.
  if (lang !== 'zh' && /\p{Script=Han}/u.test(text)) return false;
  if (/[a-z][\p{Script=Cyrillic}\p{Script=Arabic}]|[\p{Script=Cyrillic}\p{Script=Arabic}][a-z]/iu.test(text)) return false;
  if (NOT_ITS[lang]?.test(text)) return false;
  const script = SCRIPT[lang];
  // English words ("With its…" at the start, "herself" inside) but not names: Dunder Mifflin, HBO.
  if (script) return !/^[a-z]|\b[a-z]{2,}\b/.test(text.replace(/^[A-Z]/, c => c.toLowerCase())) && (text.match(script)?.length || 0) > (text.match(/\p{L}/gu)?.length || 0) / 2;
  if (lang === 'en') return true;
  const words = text.toLowerCase().match(/\p{L}+/gu) || [];
  const hits = l => { const own = new Set(WORDS[l].split(' ')); return words.filter(w => own.has(w)).length; };
  return hits(lang) > hits('en');
}

// Can this line stand on the page? A whole sentence in the right language that doesn't repeat its heading.
const TITLE = /\[\[([^[\]]+)\]\]/g, PERSON = /\{\{([^{}|]+)(?:\|([^{}|]+))?\}\}/g;
const unmarked = line => line.replace(PERSON, (all, name, here) => here || name);
export function fitLineOk(key, marked, lang) {
  const line = unmarked(marked), L = FIT_LANGS[lang], bare = line.replace(TITLE, '').trim(), head = L.heads[LINES.indexOf(key)].toLowerCase();
  return bare.length >= (lang === 'zh' ? 12 : 30) && line.length <= 340
    && /[.!?…。！？؟]["'”“»’』」)]?$/.test(line)       // no full stop: it was cut off
    && !/[[\]{}]/.test(bare) && !/\]\]\s*(…|\.\.)/.test(line)     // "[[Amarcord]]… pardon, [[Fellini]]": it corrected itself
    && fitInLanguage(lang, bare)
    && !line.toLowerCase().startsWith(head)
    && (key !== 'skipIf' || (L.opens.test(line) && (lang === 'sv' || /[,،，]/.test(line))));   // the comma before the main clause
}

/* The people a line may name: [{ job, name, local, part }]. `local` is TMDB's spelling in the page's language,
   from `own` (the same details in that language): the film's page above the take has it too. */
export function fitPeople(type, d, lang = 'en', own = null) {
  const credits = x => x?.aggregate_credits || x?.credits || {};      // a series' own credits are its last season's
  const spelled = new Map([...(own?.created_by || []), ...(credits(own).cast || []), ...(credits(own).crew || [])].map(p => [p.id, p.name]));
  const people = [];
  const add = (job, list) => list.forEach(p => {
    const here = spelled.get(p.id) || '', local = SCRIPT[lang] && here.match(SCRIPT[lang]) && !oddScript(here, lang) ? here : null;
    const name = oddScript(p.name, 'en') ? local : p.name;             // 이형덕 in English too: nobody could read it
    if (name) people.push({ job, name, local, part: (p.character || p.roles?.[0]?.character || '').replace(/\s*\(.*$/, '') });
  });
  const crew = credits(d).crew || [];
  // Of a series those who did at least half of it, not the guest of one episode.
  const did = (...jobs) => {
    for (const job of jobs) {
      const hit = crew.filter(c => c.job === job || (c.jobs || []).some(j => j.job === job && j.episode_count * 2 >= (d.number_of_episodes || 0)));
      if (hit.length) return hit.slice(0, 2);
    }
    return [];
  };
  add(type === 'tv' ? 'Created by' : 'Directed by', type === 'tv' ? (d.created_by || []).slice(0, 2) : did('Director'));
  add('Starring', (credits(d).cast || []).slice(0, 4));
  add('Music by', did('Original Music Composer', 'Composer', 'Music'));
  add('Cinematography by', did('Director of Photography'));
  return people;
}

// TMDB's details (English, with credits, keywords and translations) → the fact sheet the model reads.
export function fitFacts(type, d, lang = 'en', people = fitPeople(type, d, lang)) {
  const title = d.title || d.name, orig = d.original_title || d.original_name;
  const year = (d.release_date || d.first_air_date || '').slice(0, 4);
  // With the parts: "Rainn Wilson as the boss" was a guess.
  const by = job => {
    const list = people.filter(p => p.job === job).map(p => p.name + (p.local && p.local !== p.name ? ` (${p.local})` : '') + (p.part ? ` as ${p.part}` : ''));
    return list.length ? `${job}: ${list.join(', ')}` : '';
  };
  const keywords = (d.keywords?.keywords || d.keywords?.results || []).slice(0, 12).map(k => k.name);
  // Its own language first: "English (some French, German)" is not a subtitled film.
  const spoken = d.spoken_languages || [];
  const own = spoken.find(l => l.iso_639_1 === d.original_language);
  const others = spoken.filter(l => l !== own).slice(0, 2).map(l => l.english_name);
  const languages = own ? own.english_name + (others.length ? ` (some ${others.join(', ')})` : '') : others.join(', ');
  const length = type === 'tv'
    ? [d.number_of_seasons && `${d.number_of_seasons} season${d.number_of_seasons > 1 ? 's' : ''}`,
       d.number_of_episodes && `${d.number_of_episodes} episodes`,
       d.episode_run_time?.[0] && `about ${d.episode_run_time[0]} min each`,
       d.status === 'Ended' && 'ended'].filter(Boolean).join(', ')
    : d.runtime ? `${d.runtime} min` : '';
  const here = lang !== 'en' && d.translations ? titleRow(d, lang).title : '';
  return [
    `${type === 'tv' ? 'TV series' : 'Film'}: ${title}${year ? ` (${year})` : ''}`,
    here && here !== title && `Its title in ${FIT_LANGS[lang].name}: ${here}`,
    orig && orig !== title && `Original title: ${orig}`,
    languages && `Language: ${languages}`,
    d.genres?.length && `Genres: ${d.genres.map(g => g.name).join(', ')}`,
    length && `Length: ${length}`,
    by('Created by'), by('Directed by'), by('Starring'), by('Music by'), by('Cinematography by'),
    d.tagline && `Tagline: ${d.tagline}`,
    keywords.length && `Keywords: ${keywords.join(', ')}`,
    d.overview && `Overview: ${String(d.overview).replace(/[\n\r]+/g, ' ').slice(0, 600)}`,
  ].filter(Boolean).join('\n');
}

const tmdb = async (env, path, params) => {
  const u = new URL(`https://api.themoviedb.org/3${path}`);
  u.search = new URLSearchParams({ ...params, api_key: env.TMDB_KEY });
  const r = await fetch(u.href, { headers: { 'User-Agent': 'FindFilm.ai/1.0' }, signal: AbortSignal.timeout(3000), cf: KEPT });
  if (!r.ok) throw Object.assign(new Error(`TMDB ${r.status}`), { status: r.status });
  return r.json();
};

// "The Lord of the Rings" and "Lord of the Rings" are one title; so are "WALL·E" and "Wall-E".
const nameKey = s => String(s || '').normalize('NFKD').toLowerCase().replace(/&/g, ' and ').replace(/[̀-ͯ'’.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^(the|a|an) /, '');

// An English title the model wrote → that film's title in `lang`, or null when nobody has heard of such a film.
export async function realTitle(name, lang, not, env) {
  const asked = name.replace(/\s*\((19|20)\d\d\)\s*$/, '').replace(/^seven$/i, 'Se7en');     // TMDB doesn't find it as "Seven"
  const key = nameKey(asked);
  if (!key) return null;
  const { results } = await tmdb(env, '/search/multi', { query: asked, include_adult: 'false', language: TMDB_LANG.en });
  const known = (results || []).filter(r => (r.media_type === 'movie' || r.media_type === 'tv') && (r.vote_count || 0) >= 50).sort((a, b) => b.vote_count - a.vote_count);
  const names = r => [r.title, r.name, r.original_title, r.original_name].filter(Boolean);
  // Its whole name, else the start of a famous one ("Harry Potter", "Birdman"), but not of any longer title:
  // "Seven" became "Seven Days".
  const hit = known.find(r => names(r).some(n => nameKey(n) === key))
    || known.find(r => r.vote_count >= 1000 && names(r).some(n => nameKey(n.split(/:|\s[-–]\s/)[0]) === key || /^ (and|or) the /.test(nameKey(n).startsWith(key) ? nameKey(n).slice(key.length) : '')));
  if (!hit || `${hit.media_type}/${hit.id}` === not) return null;
  return lang === 'en' ? hit.title || hit.name : (await titleIn(hit.media_type, hit.id, lang, env))?.title || null;
}

// "[[The Terminator]]" → "«Термінатор»". null when one of the titles isn't a film; it is added to `wrong`.
async function withTitles(line, lang, not, env, wrong) {
  const [open, close] = FIT_LANGS[lang].quotes, found = new Map();
  await Promise.all([...new Set([...line.matchAll(TITLE)].map(m => m[1]))].map(async name => {
    found.set(name, await realTitle(name, lang, not, env).catch(() => null));
  }));
  const missing = [...found].filter(([, title]) => !title).map(([name]) => name);
  wrong.push(...missing);
  if (missing.length) return null;
  // «Готель „Ґранд Будапешт“»: a title's own marks give way to the ones around it.
  const [inOpen, inClose] = lang === 'uk' ? ['„', '“'] : ['“', '”'];
  const titled = name => open + (/«/.test(open) ? found.get(name).replace(/«\s?/g, inOpen).replace(/\s?»/g, inClose) : found.get(name)) + close;
  // The model may have put quotation marks around the brackets too.
  return line.replace(/(["“”„«»'‘’《》]\s?)?\[\[([^[\]]+)\]\](\s?["“”„«»'‘’《》])?/g, (all, before, name, after) =>
    (before && !after ? before : '') + titled(name) + (after && !before ? after : ''));
}

/* People. "{{Hans Zimmer|Ганса Ціммера}}" → "Ганса Ціммера", spelled as TMDB has it. null when the line names
   anybody who isn't in the facts; the name is added to `wrong`. */
const words = s => nameKey(s).split(' ').filter(Boolean);
// The same name, whole or in part ("Nolan"), in any case: "Ганса Ціммера" is "Ганс Ціммер".
const stem = w => w.slice(0, Math.max(3, w.length - 2));
const isCalled = (name, full) => { const own = words(full).map(stem), said = words(name); return said.length > 0 && said.every(w => own.some(o => w.startsWith(o))); };
// Two or more capitalised words in a row, an initial or a "von" among them; in Chinese, words with a dot between.
const NAME = /\p{Lu}(?:[\p{L}'’-]+|\.(?:\p{Lu}\.)?)(?:(?: (?:de|del|da|di|du|la|le|van|von|der|den|el|bin))* \p{Lu}(?:[\p{L}'’-]+|\.(?:\p{Lu}\.)?))+/gu;
const NAME_ZH = /\p{Script=Han}{1,6}(?:·\p{Script=Han}{1,8})+/gu;

export async function withPeople(line, lang, people, facts, env, wrong) {
  let strange = false;
  const known = (name, here) => people.find(p => isCalled(name, p.name) || (p.local && isCalled(here || name, p.local)));
  const out = line.replace(PERSON, (all, name, here) => {
    const p = known(name.trim(), '');
    if (!p) { strange = true; wrong.push(name.trim()); return all; }
    const said = (here || name).trim();
    if (!SCRIPT[lang]) return said;
    if (!p.local) return here ? said : p.name;
    if (isCalled(said, p.local) || (lang === 'zh' && p.local.includes(said))) return said;
    // Another spelling than the page's. Ours would be in the wrong case in Ukrainian: the model writes the line again.
    if (lang === 'uk') { strange = true; return all; }
    // An Arabic "and" or "by" is written onto the name: it stays.
    const joined = lang === 'ar' && said[0] !== p.local[0] ? said.match(/^[وبلفك](?=\p{L}{2})/u)?.[0] || '' : '';
    return joined + p.local;
  });
  if (strange) return null;
  // "Exposition" in the middle of an Arabic sentence. What the facts have in Latin letters may stand there: Dunder Mifflin.
  if (SCRIPT[lang] && (line.replace(PERSON, '').replace(TITLE, '').match(/[A-Z][a-z]{2,}/g) || []).some(w => !facts.includes(w))) return null;
  // Names without braces: TMDB knows who is a real person. Of "When Stanley Kubrick" every two words are asked about too.
  const names = new Set();
  for (const run of line.replace(PERSON, '|').replace(TITLE, '|').match(lang === 'zh' ? NAME_ZH : NAME) || []) {
    const parts = run.split(' ');
    for (const name of [run, ...parts.slice(1).map((w, i) => `${parts[i]} ${w}`)]) {
      if (!known(name, name) && !isCalled(name, facts)) names.add(name);        // else a character, or a place from the plot
    }
  }
  const real = await Promise.all([...names].map(async name => (await isPerson(name, lang, env).catch(() => false)) && name));
  if (real.some(Boolean)) { wrong.push(...real.filter(Boolean)); return null; }
  return out;
}

// Somebody TMDB knows by exactly this name, and other people do too: not the extra who is called Jack Torrance.
export async function isPerson(name, lang, env) {
  const ask = async query => ((await tmdb(env, '/search/person', { query, include_adult: 'false', language: TMDB_LANG[lang] })).results || []).filter(p => p.popularity >= 1);
  // No spaces in Chinese: the run may have a word before the name and after it.
  if (lang === 'zh') return (await ask(name.split('·').pop().slice(0, 2))).some(p => /·/.test(p.name) && name.includes(p.name));
  // Ukrainian: "Стенлі Кубрика", "Ганса Ціммера". TMDB wants all words whole but the last, so without their endings.
  const bare = w => w.replace(/^(.{3,}?)(ові|еві|ом|ем|єм|ою|ею|ої|а|я|у|ю|і|и)$/u, '$1'), all = name.split(' ');
  const tries = lang === 'uk' ? [name, [...all.slice(0, -1), bare(all.at(-1))].join(' '), all.map(bare).join(' ')] : [name, name.replace(/['’]?s$/, '')];
  for (const query of new Set(tries)) {
    if ((await ask(query)).some(p => [p.name, p.original_name].some(n => words(n).length === words(query).length && isCalled(name, n)))) return true;
  }
  return false;
}

const within = (ms, p) => {
  let timer;
  return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`no answer within ${ms} ms`)), ms); })]).finally(() => clearTimeout(timer));
};

/* → { forYou, experience, skipIf, sure }; a line that failed twice is ''. `client` is what the page sent
   ({ title, year, genres, overview }), for when TMDB doesn't answer: sure is then false, and the take must not be
   kept for others. → { unknown: true } when TMDB has no such title. before() is asked just before the models are;
   what it returns, if anything, comes back as { over }. Throws when the models don't answer. */
export async function writeTake({ type, id, lang, client = {}, before, model = FIT_MODEL, options = model === FIT_MODEL ? FIT_OPTIONS : {}, log = () => {} }, env) {
  const started = Date.now(), wrong = [], strangers = [];
  let facts = '', people = [];
  if (env.TMDB_KEY) {
    try {
      const credits = type === 'tv' ? 'aggregate_credits' : 'credits';
      const [d, own] = await Promise.all([
        tmdb(env, `/${type}/${id}`, { language: TMDB_LANG.en, append_to_response: `${credits},keywords,translations` }),
        SCRIPT[lang] ? tmdb(env, `/${type}/${id}`, { language: TMDB_LANG[lang], append_to_response: credits }).catch(() => null) : null,
      ]);
      people = fitPeople(type, d, lang, own);
      facts = fitFacts(type, d, lang, people);
    } catch (e) {
      if (e.status === 404) return { unknown: true };
      console.error('[fit-summary] TMDB details failed:', e.message);
    }
  }
  const sure = !!facts, over = await before?.();
  if (over) return { over };
  facts ||= `${type === 'tv' ? 'TV series' : 'Film'}: ${client.title}${client.year ? ` (${client.year})` : ''}\n` +
    (client.genres ? `Genres: ${client.genres}\n` : '') + (client.overview ? `Overview: ${client.overview}` : '');

  const ask = async (name, opts, nudge) => {
    const answer = await within(Math.min(ASK_MS, TOTAL_MS - (Date.now() - started)), env.AI.run(name, {
      messages: [{ role: 'system', content: fitPrompt(type, lang) }, { role: 'user', content: facts + nudge }],
      max_tokens: 700,
      temperature: 0.35,
      ...opts,
    }));
    const text = answer?.response ?? answer?.choices?.[0]?.message?.content, said = fitLines(text) || {};
    log({ model: name, text, ms: Date.now() - started, usage: answer?.usage });
    const lines = {};
    await Promise.all(LINES.map(async key => {
      const line = String(said[key] || '').replace(/\s+/g, ' ');
      const named = fitLineOk(key, line, lang) ? await withPeople(line, lang, people, facts, env, strangers) : null;
      const whole = named && await withTitles(named, lang, `${type}/${id}`, env, wrong);
      lines[key] = whole ? (whole.charAt(0).toUpperCase() + whole.slice(1)).replace(/\s*—+\s*/g, lang === 'zh' ? '，' : ' – ') : '';   // no em dashes on the site
    }));
    return lines;
  };

  let lines = await ask(model, options, '').catch(e => { console.error('[fit-summary]', model, e.message); return null; });
  const bad = LINES.filter(key => !lines?.[key]);
  if (bad.length && Date.now() - started < TOTAL_MS - 4000) {
    const second = await ask(lines ? model : BACKUP_MODEL, lines ? options : {}, lines ? `\n\nWhole, correct sentences in ${FIT_LANGS[lang].name}; the last one opens with "${FIT_LANGS[lang].skip}".${wrong.length ? ` In forYou, the reader already loves two OTHER famous titles, close to it in tone and story, and has never heard of this ${type === 'tv' ? 'series' : 'film'}. Start from those two; ${wrong.map(n => `"${n}"`).join(' and ')} can't be one of them.` : ''}${strangers.length ? ` ${[...new Set(strangers)].join(' and ')}: not in the facts, so leave them out.` : ''}` : '')
      .catch(e => { console.error('[fit-summary] second try:', e.message); return null; });
    if (!lines && !second) throw new Error('No answer from the models');
    lines = Object.fromEntries(LINES.map(key => [key, lines?.[key] || second?.[key] || '']));
  }
  if (!lines) throw new Error('No answer from the models');
  return { ...lines, sure };
}
