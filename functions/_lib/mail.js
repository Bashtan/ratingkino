/* Email, all of it: "Tell me when it's streaming" alerts and the Friday digest, sent through Resend.
   Used by functions/api/mail/[[path]].js and, for the timed work, sync-worker.js. No onRequest export,
   so Pages makes no route of this file. Words: mail-text.js. Tests: tools/mail-test.mjs.

   GET  /api/mail/config       → { alerts, digest }: which of the two is switched on
   POST /api/mail/subscribe    { kind: 'title' | 'digest', email, lang, region, type, id } → { ok: true }; 503 { error: 'busy' }
                               once the day's confirmations are used up, so nobody is told to expect an email
   GET  /api/mail/confirm?t=   a page with a button; POST does it
   GET  /api/mail/unsubscribe?t=   the same; mail apps POST here themselves (RFC 8058)

   Switched off unless MAIL_ALERTS / MAIL_DIGEST is "on" and both secrets exist: RESEND_API_KEY, and
   MAIL_SECRET (32 characters or more), which signs the links. The digest also needs the secret MAIL_POSTAL, since
   marketing email has to carry a postal address: one line, a typed \n starts a new one. Off means 503 { error: 'off' }, and the jobs send nothing. Unsubscribing
   keeps working for as long as MAIL_SECRET is there: emails already sent carry the link.

   - Nothing is sent to an address until the button behind its confirmation link is pressed. Opening a
     link changes nothing, because mail scanners open every link.
   - Subscribing answers the same, and emails the same, whether or not the address is on the list.
     Pressing the button again later just updates the country and language, which is why the signed
     link carries them.
   - Anyone can type anyone's address, so a mailbox gets one email a day about the same thing, three a day in
     all, and none once three have gone unanswered in 30 days. The whole site sends 60 confirmations a day,
     unless MAIL_CONFIRMS_PER_DAY says otherwise: Resend's free plan stops at 100 emails, and the alerts need some.
   - A link's token is <row id>.<country, when confirming>.<language>.<HMAC>: good for one purpose and one
     row, and dead once the row is gone.
   - Emails go out in batches. A row is marked with its batch's id before sending (last_issue) and as
     sent after (last_sent_at). The id is also Resend's idempotency key, so a batch whose outcome was
     lost in a crash is sent again under the same key, and Resend, not we, knows whether it already went.
     A confirmation works the same way: its key is the row's id and confirm_count, which goes up with
     every signup, so the sweep's retries and a second sweep running beside it can't send another.
   - Marking is also how a run takes a row: Cloudflare can start a cron twice, and only one gets it. */

import { allowedHost, atLimit, connection, currentSession, json, overLimit, refused, sha256, uncount } from './account.js';
import { TONIGHT_ROLES, TONIGHT_STEPS, TONIGHT_CANDIDATES, tonightQueries, tonightFilter, tonightCandidates, tonightSets } from './tonight.js';
import { MAIL_TEXT } from './mail-text.js';
import { TMDB_LANG, oddScript, titleRow } from './titles.js';

const SITE = 'https://findfilm.ai';
const FROM = 'FindFilm.ai <hello@findfilm.ai>';
const REPLY_TO = 'support@findfilm.ai';
const RESEND = 'https://api.resend.com';
const TMDB = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/w780';
const AGENT = 'FindFilm.ai/1.0';             // Resend refuses a request without one
const HOUR = 3600000, DAY = 24 * HOUR;
const UNCONFIRMED_MS = 48 * HOUR;
const ALERT_MS = 365 * DAY;                  // an alert with no result by then is dropped, without an email
const MAX_BODY = 4096;
const SIGNUPS_PER_WINDOW = 12, SIGNUPS_PER_DAY = 20;   // per connection, per ten minutes and per day
const CONFIRMS_PER_DAY = 3;                  // per mailbox, whoever asks
const CONFIRMS_PER_WINDOW = 60;              // for the whole site per ten minutes; the rest wait their turn
const SITE_CONFIRMS_PER_DAY = 60;            // for the whole site, unless the var MAIL_CONFIRMS_PER_DAY says otherwise. A UTC day, like Resend's
const ASKED_MS = 30 * DAY, MAX_UNANSWERED = 3;   // per mailbox: confirmations nobody pressed the button of
const SAME_MS = DAY, CLAIM_MS = 600000;      // the same confirmation again: not within a day; taken to be lost after ten minutes
const RETRY_AFTER_MS = 120000, RETRY_ROWS = 10;
const BATCH = 100;                           // Resend's most per call
const TRIES = 4;
const PAST_ISSUES = 8;
const MAX_TITLES = 5000;                     // looked up per alert run: a Worker gets 10,000 requests
const MIN_SECRET = 32;                       // anyone with one of our links could guess a short one offline
const MAX_TITLE = 120;

const FLAG = { title: 'alerts', digest: 'digest' };
const INTL = { ...TMDB_LANG, no: 'nb-NO', ar: 'ar-u-nu-latn' };   // Arabic with the digits the site uses

const sleep = ms => new Promise(r => setTimeout(r, ms));

// A secret so the address stays out of the repository. `wrangler secret put` takes one line.
const postalOf = env => (env.MAIL_POSTAL || '').replace(/\\n/g, '\n').trim();

export function mailOn(env) {
  const on = flag => flag === 'on' && !!env.RESEND_API_KEY && env.MAIL_SECRET?.length >= MIN_SECRET && !!env.USERS;
  return { alerts: on(env.MAIL_ALERTS), digest: on(env.MAIL_DIGEST) && !!postalOf(env) };
}

/* ── Signed links ── */
const bytes = text => new TextEncoder().encode(text);
const hmacKey = env => crypto.subtle.importKey('raw', bytes(env.MAIL_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

async function macOf(env, text) {
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), bytes(text)));
  return btoa(String.fromCharCode(...mac)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function signToken(env, purpose, parts) {
  const body = parts.join('.');
  return `${body}.${await macOf(env, `${purpose}.${body}`)}`;
}

// The token's parts, or null.
async function readToken(env, purpose, token) {
  const at = token.lastIndexOf('.');
  if (at < 1 || token.length > 200) return null;
  try {
    const mac = Uint8Array.from(atob(token.slice(at + 1).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const body = token.slice(0, at);
    return await crypto.subtle.verify('HMAC', await hmacKey(env), mac, bytes(`${purpose}.${body}`)) ? body.split('.') : null;
  } catch { return null; }   // not base64
}

const confirmLink = async (env, site, row) => `${site}/api/mail/confirm?t=${await signToken(env, 'confirm', [row.id, row.region, row.lang])}`;
const unsubscribeLink = async (env, site, row) => `${site}/api/mail/unsubscribe?t=${await signToken(env, 'unsubscribe', [row.id, row.lang])}`;

/* ── What came from the browser ── */
export function cleanEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  const ok = email.length <= 254 && /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])$/.test(email);
  return ok && email.indexOf('@') <= 64 ? email : '';
}
// What the limits count by: name+anything@ is one person's mailbox, and so is any dotting of a Gmail name.
export function mailbox(email) {
  const [name, host] = email.split('@'), plain = name.split('+')[0] || name;
  return /^(gmail|googlemail)\.com$/.test(host) ? `${plain.replace(/\./g, '')}@gmail.com` : `${plain}@${host}`;
}
async function bodyText(request, max) {
  if (Number(request.headers.get('Content-Length')) > max) throw new Error('too long');
  const text = await request.text();
  if (text.length > max) throw new Error('too long');
  return text;
}
const cleanLang = value => {
  const code = String(value || '').slice(0, 2).toLowerCase();
  return Object.hasOwn(MAIL_TEXT, code) ? code : code === 'nb' || code === 'nn' ? 'no' : 'en';
};
const cleanRegion = (value, request) => [value, request.cf?.country].map(c => String(c || '').toUpperCase()).find(c => /^[A-Z]{2}$/.test(c) && c !== 'XX') || 'US';

/* ── Words ── */
const textOf = lang => MAIL_TEXT[lang] || MAIL_TEXT.en;
// French puts a space inside « » and before : ; ? — one that a line must not break at.
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (all, name) => vars[name] ?? all).replace(/« /g, '«\u00A0').replace(/ (?=[»:;?])/g, '\u00A0');
const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Spaces, control characters and marks that turn the writing direction round, all to one space.
const oneLine = text => text.replace(/[\s\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]+/gu, ' ').trim();
const listed = (lang, names) => new Intl.ListFormat(INTL[lang], { type: 'conjunction' }).format(names);
function countryName(lang, region) {
  try { return new Intl.DisplayNames(INTL[lang], { type: 'region' }).of(region) || region; } catch { return region; }
}
function clip(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1), space = cut.lastIndexOf(' ');
  return cut.slice(0, space > max * 0.6 ? space : max).replace(/[\s,.;:–—-]+$/, '') + '…';
}

// A title's name from TMDB, or ''. Anybody can add a title there, and this one is emailed to an address that
// hasn't confirmed yet: so no web addresses in it, and an invisible mark (U+200C) where a mail app would make one a link.
function titleOf(film) {
  const name = clip(oneLine(film?.title || film?.name || ''), MAX_TITLE);
  return /:\/\/|\bwww\./i.test(name) ? '' : name.replace(/(?<=[\p{L}\p{N}]\.)(?=\p{L}{2})/gu, '\u200C');
}

/* ── Email layout ──
   Tables, inline styles and bgcolor for Outlook; no web fonts. Every block sets both its colour and its
   background, so an app that inverts colours turns both and the text stays readable. The plain-text
   version is made from the same blocks. One amber button per email. */
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const INK = '#F4F4F0', INK2 = '#ABA69C', INK3 = '#8F8A81', CANVAS = '#09090B', LAMP = '#F0A93B', ON_LAMP = '#1B1204', LINE = '#26262A';

function layout(lang, subject, blocks) {
  const rtl = lang === 'ar', side = rtl ? 'right' : 'left', dir = rtl ? 'rtl' : 'ltr';
  const style = (font, size, line, color, extra = '') => `margin:0;font-family:${font};font-size:${size}px;line-height:${line};color:${color};background-color:${CANVAS};text-align:${side};${extra}`;
  const link = (href, color, text) => `<a href="${esc(href)}" style="color:${color};text-decoration:underline;">${esc(text)}</a>`;
  const plain = [];
  const rows = blocks.filter(Boolean).map(b => {
    let html, gap = b.gap ?? 16;
    if (b.title) {
      html = `<h1 style="${style(SERIF, 30, 1.2, INK, 'font-weight:normal;')}">${esc(b.title)}</h1>`;
      plain.push(b.title);
    } else if (b.film) {
      html = `<h2 style="${style(SERIF, 24, 1.25, INK, 'font-weight:normal;')}"><a href="${esc(b.href)}" style="color:${INK};text-decoration:none;">${esc(b.film)}</a></h2>`;
      plain.push(b.film);
    } else if (b.image) {
      html = `<a href="${esc(b.href)}" style="text-decoration:none;color:${INK};"><img src="${esc(b.image)}" width="560" alt="${esc(b.alt)}" border="0" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:4px;background-color:#1A1A1F;font-family:${SERIF};font-size:20px;color:${INK};"></a>`;
    } else if (b.button) {
      html = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${side}"><tr><td bgcolor="${LAMP}" style="background-color:${LAMP};border-radius:8px;"><a href="${esc(b.href)}" style="display:inline-block;padding:14px 24px;font-family:${SANS};font-size:16px;line-height:20px;font-weight:600;color:${ON_LAMP};text-decoration:none;">${esc(b.button)}</a></td></tr></table>`;
      plain.push(`${b.button}: ${b.href}`);
    } else if (b.rule) {
      html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="${LINE}" style="height:1px;line-height:1px;font-size:1px;background-color:${LINE};">&nbsp;</td></tr></table>`;
      plain.push('--');
    } else if (b.small) {
      html = `<p style="${style(SANS, 13, 1.5, INK3)}">${b.href ? link(b.href, INK3, b.small) : b.latin ? esc(b.small).split('\n').map(line => `<span dir="ltr">${line}</span>`).join('<br>') : esc(b.small)}</p>`;
      plain.push(b.href ? `${b.small}: ${b.href}` : b.small);
    } else {
      html = `<p style="${style(SANS, b.strong ? 15 : 16, 1.5, b.strong ? INK : INK2, b.strong ? 'font-weight:600;' : '')}">${esc(b.text)}</p>`;
      plain.push(b.text);
    }
    if (b.url) plain.push(b.url);
    return `<tr><td align="${side}" dir="${dir}" bgcolor="${CANVAS}" style="padding:${gap}px 0 0;background-color:${CANVAS};">${html}</td></tr>`;
  });
  const html = `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${esc(subject)}</title>
<style>:root { color-scheme: dark; supported-color-schemes: dark; }</style>
</head>
<body bgcolor="${CANVAS}" style="margin:0;padding:0;background-color:${CANVAS};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CANVAS}" style="background-color:${CANVAS};"><tr><td align="center" style="padding:28px 16px 48px;">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td align="${side}" dir="${dir}" style="${style(SANS, 15, 1.4, INK, 'font-weight:600;')}"><a href="${SITE}/" style="color:${INK};text-decoration:none;">FindFilm.ai</a></td></tr>
${rows.join('\n')}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`;
  return { subject, html, text: `FindFilm.ai\n\n${plain.join('\n\n')}\n` };
}

// The finished message for one row. why: the line saying how we got this address; none on a confirmation,
// which says so itself.
async function message(env, site, row, subject, blocks, why = true) {
  const t = textOf(row.lang), leave = await unsubscribeLink(env, site, row), postal = postalOf(env);
  const line = clip(oneLine(subject), 200);
  return {
    from: env.MAIL_FROM || FROM, to: [row.email], reply_to: REPLY_TO,
    ...layout(row.lang, line, [...blocks,
      { rule: true, gap: 36 },
      why && { small: t.why },
      why && { small: t.unsubscribe, href: leave, gap: 8 },
      { small: postal ? `FindFilm.ai\n${postal}` : 'FindFilm.ai', latin: true, gap: 8 },   // "12345 Town" also in Arabic
    ]),
    headers: { 'List-Unsubscribe': `<${leave}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

const filmLink = (type, id) => `${SITE}/?${type === 'tv' ? 'TVShows' : 'movie'}=${id}`;

async function confirmEmail(env, site, row) {
  const t = textOf(row.lang), kind = row.kind === 'title' ? 'alert' : 'digest';
  const heading = fill(t[`${kind}Ask`], row);
  return message(env, site, row, heading, [
    { title: heading, gap: 28 },
    { text: t[`${kind}AskBody`] },
    { text: fill(t.country, { country: countryName(row.lang, row.region) }), gap: 8 },
    { button: t[`${kind}AskGo`], href: await confirmLink(env, site, row), gap: 24 },
    { small: t.ignore, gap: 24 },
  ], false);
}

function alertEmail(env, row, film) {
  const t = textOf(row.lang), [type, id] = row.title_key.split(':'), href = filmLink(type, id);
  const heading = fill(t.alert, row);
  return message(env, SITE, row, heading, [
    film.backdrop_path && { image: IMG + film.backdrop_path, alt: row.title, href, gap: 20 },
    { title: heading, gap: 24 },
    { text: fill(t.alertBody, { services: listed(row.lang, servicesIn(film['watch/providers']?.results, row.region)) }) },
    { text: fill(t.country, { country: countryName(row.lang, row.region) }), gap: 8 },
    { button: t.alertGo, href, gap: 24 },
    { small: t.alertOnce, gap: 24 },
    { small: t.credits, gap: 8 },
  ]);
}

function digestEmail(env, row, issue) {
  const t = textOf(row.lang), films = issue.films.map(f => ({ ...f, ...f.text[row.lang] }));
  return message(env, SITE, row, fill(t.digestSubject, { titles: listed(row.lang, films.map(f => f.title)) }), [
    { title: t.digest, gap: 28 },
    ...films.flatMap(f => {
      const href = filmLink('movie', f.id), on = f.on[row.region] || [];
      const facts = [f.year, f.runtime && f.runtime.toLocaleString(INTL[row.lang], { style: 'unit', unit: 'minute', unitDisplay: row.lang === 'ar' ? 'long' : 'short' }),
        f.rating && `TMDB ${f.rating.toLocaleString(INTL[row.lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`];
      return [
        f.backdrop && { image: IMG + f.backdrop, alt: f.title, href, gap: 32 },
        { text: t[f.role], strong: true, gap: f.backdrop ? 16 : 32 },
        { film: f.title, href, gap: 2, url: href },
        { small: facts.filter(Boolean).join('   ').replace(/ {3}/g, ' '), gap: 4 },
        f.overview && { text: f.overview, gap: 8 },
        on.length ? { text: fill(t.on, { services: listed(row.lang, on) }), strong: true, gap: 8 } : { small: t.digestNone, gap: 8 },
      ];
    }),
    { button: t.digestGo, href: `${SITE}/`, gap: 36 },
    { small: t.credits, gap: 24 },
  ]);
}

/* ── Resend ──
   → { ok, bad, changed }, or on failure { refused, stop }. bad: the places in a batch that were turned down while
   the rest went out. changed: this key already sent something, with other content. refused: it certainly wasn't
   sent, so a later try may be a new request; otherwise nobody knows, and only the same key is safe.
   stop: the next one would fail too. */
async function resend(env, path, body, key) {
  let unknown = false;
  for (let attempt = 1; ; attempt++) {
    let res = null, data = null;
    try {
      res = await fetch(RESEND + path, {
        method: 'POST', signal: AbortSignal.timeout(20000), body: JSON.stringify(body),
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'User-Agent': AGENT, 'Idempotency-Key': key,
          ...(Array.isArray(body) && { 'x-batch-validation': 'permissive' }),   // one bad address doesn't sink the other 99
        },
      });
      data = await res.json().catch(() => null);
    } catch { /* no answer: it may or may not have arrived */ }
    if (res?.ok) {
      const bad = new Set((data?.errors || []).map(e => e.index));
      if (bad.size) console.error(`[mail] ${bad.size} of ${body.length} refused by Resend`);
      return { ok: true, bad };
    }
    const name = data?.name || (res ? `HTTP ${res.status}` : 'no answer');
    // This key was already used within 24 hours, for a batch that has changed since: that one went out.
    if (name === 'invalid_idempotent_request') return { ok: true, changed: true };
    const busy = !res || res.status >= 500 || name === 'concurrent_idempotent_requests';
    unknown ||= busy;
    if ((busy || name === 'rate_limit_exceeded') && attempt < TRIES) {
      await sleep(Math.min(Number(res?.headers.get('retry-after')) || attempt * 2, 30) * 1000);
      continue;
    }
    console.error(`[mail] ${path}: ${name}`);   // never the message: it can quote the address
    return { ok: false, refused: !unknown, stop: res?.status !== 400 && res?.status !== 422 };
  }
}

async function tmdb(env, path, params = {}) {
  const url = new URL(TMDB + path);
  url.searchParams.set('api_key', env.TMDB_KEY);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (res?.ok) return res.json();
    if (res?.status === 404) return null;   // no such title
    if (attempt === 2 || (res && res.status !== 429 && res.status < 500)) throw new Error(`TMDB ${res ? res.status : 'no answer'}`);
    await sleep(1000);
  }
}

// A film in the reader's language. Where TMDB has no translation it sends the original title; one in
// letters they can't read gives way to the English.
async function tmdbIn(env, path, lang) {
  const film = await tmdb(env, path, { language: TMDB_LANG[lang], append_to_response: 'translations' });
  const name = film?.title || film?.name;
  if (name && oddScript(name, lang)) film.title = titleRow(film, lang).title || name;
  return film;
}

// TMDB's watch/providers results → the services in one country that cost nothing extra, best known first.
// "Netflix Standard with Ads" is dropped beside "Netflix".
export function servicesIn(results, region) {
  const here = results?.[region] || {}, names = [];
  ['flatrate', 'free', 'ads'].flatMap(k => here[k] || [])
    .filter(p => !/bloodstream/i.test(p.provider_name))   // lists classics it doesn't plausibly carry
    .sort((a, b) => (a.display_priority ?? 999) - (b.display_priority ?? 999))
    .map(p => oneLine(p.provider_name))
    .forEach(name => {
      const longer = names.findIndex(n => n.startsWith(name));
      if (longer >= 0) names[longer] = name;
      else if (!names.some(n => name.startsWith(n))) names.push(name);
    });
  return [...new Set(names)].slice(0, 4);
}

/* ── Subscribing ── */
const SITE_LIMIT = 'mail:today';
const siteLimit = env => { const n = Math.floor(Number(env.MAIL_CONFIRMS_PER_DAY)); return n > 0 ? n : SITE_CONFIRMS_PER_DAY; };

// The names a mailbox goes by in rate_limits: made with our secret, so that nobody who sees the table can try addresses
// on it. inbox counts a day's emails. asked is one row per thing it was emailed about, kept for 30 days: how many of
// those emails are unanswered. A new country or language is a new thing, because the link carries both.
async function limitKeys(env, row) {
  const box = await macOf(env, `mailbox.${mailbox(row.email)}`);
  return { inbox: `mailto:${box}`, box, asked: `asked:${box}:${await macOf(env, `asked.${[box, row.kind, row.title_key, row.region, row.lang].join('.')}`)}` };
}
async function askedBefore(db, { box, asked }, now) {
  const { results } = await db.prepare('SELECT id, count, expires_at FROM rate_limits WHERE id > ?1 AND id < ?2 AND expires_at > ?3').bind(`asked:${box}:`, `asked:${box};`, now).all();   // ; comes after :
  return { unanswered: results.reduce((n, r) => n + r.count, 0), same: results.some(r => r.id === asked && r.expires_at > now + ASKED_MS - SAME_MS) };
}

async function subscribe(request, env, url, waitUntil) {
  const on = mailOn(env), now = Date.now(), db = env.USERS;
  if (!on.alerts && !on.digest) return json({ error: 'off' }, 503);

  let body;
  try {
    body = Object(JSON.parse(await bodyText(request, MAX_BODY)));
  } catch { return json({ error: 'request' }, 400); }
  const kind = body.kind;
  if (kind !== 'title' && kind !== 'digest') return json({ error: 'request' }, 400);
  if (!on[FLAG[kind]]) return json({ error: 'off' }, 503);
  const email = cleanEmail(body.email);
  if (!email) return json({ error: 'email' }, 400);
  const address = await sha256(connection(request));
  if (await overLimit(db, `mail:${address}`, SIGNUPS_PER_WINDOW, now, waitUntil)) return json({ error: 'limit' }, 429);
  if (await atLimit(db, SITE_LIMIT, siteLimit(env), now, DAY)) return json({ error: 'busy' }, 503);
  if (await overLimit(db, `mailday:${address}`, SIGNUPS_PER_DAY, now, null, DAY)) return json({ error: 'limit' }, 429);

  const row = { email, kind, title_key: '', title: '', lang: cleanLang(body.lang), region: cleanRegion(body.region, request) };
  if (kind === 'title') {
    const { type } = body, id = Number(body.id);
    if ((type !== 'movie' && type !== 'tv') || !Number.isSafeInteger(id) || id < 1) return json({ error: 'title' }, 400);
    let film;
    try { film = await tmdbIn(env, `/${type}/${id}`, row.lang); } catch { return json({ error: 'failed' }, 502); }
    row.title = titleOf(film);
    row.title_key = `${type}:${id}`;
    if (!row.title || film.adult) return json({ error: 'title' }, 400);
  }

  // Linked to the account only when the address is the account's own: a row goes when its account does, and somebody
  // else's request must not.
  const session = await currentSession(request, env, now), own = session && cleanEmail(session.user.email) === email;
  // The same statements for an address we know and one we don't. A confirmed row keeps what was confirmed, and an
  // unconfirmed one its created_at: asking again and again must not keep it here past the 48 hours.
  const { same } = await askedBefore(db, await limitKeys(env, row), now);
  const write = [db.prepare(`INSERT INTO mail_subs (id, email, kind, title_key, title, region, lang, user_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
    ON CONFLICT(email, kind, title_key) DO UPDATE SET title = excluded.title, region = excluded.region, lang = excluded.lang,
      user_id = COALESCE(excluded.user_id, user_id) WHERE confirmed_at IS NULL`)
    .bind(crypto.randomUUID(), email, kind, row.title_key, row.title, row.region, row.lang, own ? session.user.id : null, now)];
  if (!same) write.push(db.prepare('UPDATE mail_subs SET confirm_sent_at = NULL, confirm_count = confirm_count + 1 WHERE email = ?1 AND kind = ?2 AND title_key = ?3 RETURNING id, confirm_count').bind(email, kind, row.title_key));
  const written = await db.batch(write);
  if (same) return json({ ok: true });   // the email of the last 24 hours is enough
  const [mine] = written[1].results;

  // Sent after the answer, so neither the answer nor its timing says anything about the address.
  const sending = sendConfirmation(env, url.origin, { ...row, ...mine }, now).catch(e => console.error(`[mail] confirmation: ${e.message}`));
  if (waitUntil) waitUntil(sending); else await sending;
  return json({ ok: true });
}

// Over a limit, or failed: confirm_sent_at stays NULL, and sweepMail() tries again for as long as the row lives.
// → true when the next one needn't be tried now either.
async function sendConfirmation(env, site, row, now) {
  const db = env.USERS, keys = await limitKeys(env, row), { inbox, asked } = keys;
  // Looked at before anything is counted: somebody who asks for ten films would otherwise use up the whole
  // site's allowance with the seven that have to wait until tomorrow, a little more every minute.
  if (await atLimit(db, inbox, CONFIRMS_PER_DAY, now, DAY)) return false;
  const before = await askedBefore(db, keys, now);
  if (before.same || before.unanswered >= MAX_UNANSWERED) return false;
  if (await atLimit(db, SITE_LIMIT, siteLimit(env), now, DAY) || await overLimit(db, 'mail:everyone', CONFIRMS_PER_WINDOW, now)) return true;
  if (await overLimit(db, inbox, CONFIRMS_PER_DAY, now, null, DAY)) return false;
  // Taken, so that a sweep running beside this one leaves it alone. Should we die before the end, it's free again after CLAIM_MS.
  const free = now + ASKED_MS - SAME_MS;
  const ours = await db.prepare(`INSERT INTO rate_limits (id, count, expires_at) VALUES (?1, 1, ?2) ON CONFLICT(id) DO UPDATE SET
    count = CASE WHEN expires_at > ?3 THEN count + 1 ELSE 1 END, expires_at = excluded.expires_at WHERE expires_at <= ?4 RETURNING id`).bind(asked, free + CLAIM_MS, now, free).first();
  if (!ours) { await uncount(db, inbox, now, DAY); return false; }
  await overLimit(db, SITE_LIMIT, siteLimit(env), now, null, DAY);
  const sent = await resend(env, '/emails', await confirmEmail(env, site, row), `confirm/${row.id}/${row.confirm_count}`);
  const same = 'WHERE id = ?1 AND confirm_count = ?2';   // not if they have signed up again meanwhile
  if (sent.ok) {
    await db.batch([db.prepare(`UPDATE mail_subs SET confirm_sent_at = ?3 ${same}`).bind(row.id, row.confirm_count, now),
      db.prepare('UPDATE rate_limits SET expires_at = ?2 WHERE id = ?1').bind(asked, now + ASKED_MS)]);
  } else {
    // The limits are on emails, and the same key never sends a second one.
    for (const key of [inbox, SITE_LIMIT]) await uncount(db, key, now, DAY);
    await db.prepare('UPDATE rate_limits SET count = count - 1, expires_at = ?2 WHERE id = ?1').bind(asked, free).run();
    if (sent.refused) await db.prepare(`UPDATE mail_subs SET confirm_count = confirm_count + 1 ${same}`).bind(row.id, row.confirm_count).run();   // a new request next time
  }
  return !sent.ok && sent.stop;
}

/* ── The pages behind the links ── */
function page(lang, { title, lines = [], button, href }, status = 200) {
  const t = textOf(lang);
  const html = `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} | FindFilm.ai</title>
<link rel="icon" href="/favicon.ico">
<link rel="stylesheet" href="/assets/ff-ui.css">
<style>
  body { margin: 0; min-height: 100svh; }
  main { box-sizing: border-box; max-width: 640px; margin: 0 auto; padding: 24px 20px 64px; }
  .home { display: inline-flex; align-items: center; min-height: 44px; color: var(--ff-ink); font: 600 16px/1.2 var(--ff-ui); text-decoration: none; }
  h1 { margin: clamp(40px, 14svh, 130px) 0 16px; font-size: clamp(34px, 8vw, 52px); overflow-wrap: anywhere; }
  p { margin: 0 0 8px; max-width: 46ch; color: var(--ff-ink-2); font: 400 17px/1.5 var(--ff-ui); }
  .fx-btn { margin-top: 24px; min-height: 48px; padding: 0 24px; font-size: 16px; }
</style>
</head>
<body>
<main>
  <a class="home" href="/">FindFilm.ai</a>
  <h1 class="fx-d">${esc(title)}</h1>
${lines.map(line => `  <p>${esc(line)}</p>\n`).join('')}${button
    ? `  <form method="post" action="${esc(href)}"><button class="fx-btn fx-btn--main" type="submit">${esc(button)}</button></form>`
    : `  <a class="fx-btn" href="/">${esc(t.home)}</a>`}
</main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'same-origin',   // the address holds the token
      'Content-Security-Policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

// The token is what authorises both, so a missing Origin is fine: a mail provider's one-click request has none.
async function linkPage(route, request, env, url) {
  const on = mailOn(env), db = env.USERS, leaving = route === 'unsubscribe';
  if (!db || !env.MAIL_SECRET || (!leaving && !on.alerts && !on.digest)) return json({ error: 'off' }, 503);

  const parts = await readToken(env, route, url.searchParams.get('t') || '');
  const lang = cleanLang(parts ? parts.at(-1) : request.headers.get('Accept-Language'));
  const t = textOf(lang), dead = () => page(lang, { title: t.dead, lines: [leaving ? t.deadStop : t.deadBody] }, 404);
  if (!parts) return dead();
  const [id, region] = parts, acting = request.method === 'POST';
  const row = await db.prepare('SELECT email, kind, title_key, title, lang FROM mail_subs WHERE id = ?1').bind(id).first();
  const kind = row?.kind === 'title' ? 'alert' : 'digest', href = `/api/mail/${route}${url.search}`;

  if (leaving) {
    if (acting) {
      await db.prepare('DELETE FROM mail_subs WHERE id = ?1').bind(id).run();
      if ((await bodyText(request, MAX_BODY).catch(() => '')).includes('One-Click')) return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } });
    }
    if (acting || !row) return page(lang, { title: t.stopped, lines: [t.stoppedBody] });
    return page(lang, { title: fill(t[`${kind}Stop`], row), lines: [t.stopBody], button: t.stopGo, href });
  }

  if (!row) return dead();
  if (!on[FLAG[row.kind]]) return json({ error: 'off' }, 503);
  if (!acting) return page(lang, { title: fill(t[`${kind}Ask`], row), lines: [t[`${kind}AskBody`], fill(t.country, { country: countryName(lang, region) })], button: t[`${kind}AskGo`], href });
  // Signed up again in another language: the alert should name the title in that one.
  const name = row.kind === 'title' && lang !== row.lang && await tmdbIn(env, `/${row.title_key.replace(':', '/')}`, lang).then(titleOf, () => '');
  row.title = name || row.title;
  const kept = await db.prepare('UPDATE mail_subs SET confirmed_at = COALESCE(confirmed_at, ?2), region = ?3, lang = ?4, title = ?5 WHERE id = ?1 RETURNING id').bind(id, Date.now(), region, lang, row.title).first();
  if (!kept) return dead();   // the sweep got there first
  await db.prepare('UPDATE rate_limits SET count = 0 WHERE id = ?1').bind((await limitKeys(env, { ...row, region, lang })).asked).run();   // answered
  return page(lang, { title: t[`${kind}On`], lines: [fill(t[`${kind}OnBody`], row)] });
}

export async function handleMail({ request, env, params, waitUntil }) {
  const url = new URL(request.url), route = (params.path || []).join('/');
  const reading = request.method === 'GET' || request.method === 'HEAD', here = allowedHost(url.hostname);
  if (route === 'config' && reading) {
    const res = json(here ? mailOn(env) : { alerts: false, digest: false });
    res.headers.set('Cache-Control', 'public, max-age=300');
    return res;
  }
  if (route === 'subscribe' && request.method === 'POST') return refused(request, env) || subscribe(request, env, url, waitUntil);
  if ((route === 'confirm' || route === 'unsubscribe') && (reading || request.method === 'POST')) {
    return here ? linkPage(route, request, env, url) : json({ error: 'Not available here' }, 403);
  }
  const known = ['config', 'subscribe', 'confirm', 'unsubscribe'].includes(route);
  return json({ error: known ? 'Method not allowed' : 'Not found' }, known ? 405 : 404);
}

/* ═══ Timed work, called by sync-worker.js on its schedules only, never through /sync-now. ═══ */

// Every minute. Deleting runs even while email is switched off: it is what the privacy page promises.
export async function sweepMail(env, now = Date.now()) {
  const db = env.USERS, on = mailOn(env);
  // Everybody's counts, not only email's. On its own, so that a database without the mail table (migration 0004
  // not applied yet) still has them deleted.
  await db.prepare('DELETE FROM rate_limits WHERE expires_at < ?1').bind(now).run();
  await db.batch([
    db.prepare('DELETE FROM mail_subs WHERE confirmed_at IS NULL AND created_at < ?1').bind(now - UNCONFIRMED_MS),
    db.prepare("DELETE FROM mail_subs WHERE kind = 'title' AND confirmed_at < ?1").bind(now - ALERT_MS),
  ]);
  if (!on.alerts && !on.digest) return;
  // Confirmations that couldn't be sent at the time. One per address and in random order, so addresses over
  // their limit can't block the rest.
  const { results } = await db.prepare(`SELECT id, email, kind, title_key, title, region, lang, confirm_count FROM mail_subs WHERE confirmed_at IS NULL AND confirm_sent_at IS NULL
    AND created_at < ?1 AND kind IN (SELECT value FROM json_each(?3)) GROUP BY email ORDER BY random() LIMIT ?2`)
    .bind(now - RETRY_AFTER_MS, RETRY_ROWS, JSON.stringify(Object.keys(FLAG).filter(kind => on[FLAG[kind]]))).all();
  if (!results.length || !await linksWork(env)) return;
  for (const row of results) if (await sendConfirmation(env, SITE, row, now)) break;
}

// The worker signs links that the site has to read, each with its own copy of MAIL_SECRET. Should they differ, no
// unsubscribe link we send would work, so nothing goes out until the site has read one.
async function linksWork(env) {
  const res = await fetch(await unsubscribeLink(env, SITE, { id: 'check', lang: 'en' }), { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(10000) }).catch(() => null);
  await res?.body?.cancel();
  if (!res?.ok) console.error(`[mail] nothing sent: the site answers ${res ? res.status : 'nothing'} to our unsubscribe links. Is MAIL_SECRET the same on both, and the site deployed since it was set?`);
  return !!res?.ok;
}

const THESE = 'WHERE id IN (SELECT value FROM json_each(?1))';   // one parameter: D1 allows 100 a query

// Sends rows in batches. prefix: what this run's batch ids start with. Rows still marked with such an id are from a
// run that died, so they go first, as the same batch. write(row) → the message. sentSql is run for the rows that went out.
async function sendAll(env, rows, prefix, write, sentSql) {
  const db = env.USERS, left = new Map(), fresh = [], stats = { due: rows.length, sent: 0, failed: 0 };
  if (!rows.length) return stats;
  if (!await linksWork(env)) return { ...stats, failed: rows.length };
  for (const row of [...rows].sort((a, b) => (a.id < b.id ? -1 : 1))) {   // the same order each time: the key covers the exact content
    if (!row.last_issue?.startsWith(prefix)) fresh.push(row);
    else if (left.has(row.last_issue)) left.get(row.last_issue).push(row);
    else left.set(row.last_issue, [row]);
  }
  const batches = [...left];
  for (let i = 0; i < fresh.length; i += BATCH) batches.push([prefix + crypto.randomUUID(), fresh.slice(i, i + BATCH)]);

  for (const [claim, group] of batches) {
    // Ours are the rows still there that no other run has taken or finished.
    const { results } = await db.prepare(`UPDATE mail_subs SET last_issue = ?2, last_sent_at = NULL ${THESE}
      AND (last_issue IS NULL OR last_issue NOT LIKE ?3 OR (last_issue = ?2 AND last_sent_at IS NULL)) RETURNING id`).bind(JSON.stringify(group.map(r => r.id)), claim, `${prefix}%`).all();
    const ours = new Set(results.map(r => r.id)), mine = group.filter(r => ours.has(r.id));
    if (!mine.length) continue;

    const result = await resend(env, '/emails/batch', await Promise.all(mine.map(write)), claim);
    const free = db.prepare('UPDATE mail_subs SET last_issue = NULL WHERE last_issue = ?1 AND last_sent_at IS NULL').bind(claim);
    if (result.changed) {   // it went out as it was then, so to everyone marked with it
      await db.prepare(`${sentSql} WHERE last_issue = ?1`).bind(claim).run();
      stats.sent += mine.length;
    } else if (result.ok) {   // whoever else is marked with it wasn't in it: turned down by Resend, or left out this time
      const went = mine.filter((r, i) => !result.bad.has(i));
      await db.batch([db.prepare(`${sentSql} ${THESE}`).bind(JSON.stringify(went.map(r => r.id))), free]);
      stats.sent += went.length;
      stats.failed += mine.length - went.length;
    } else {
      stats.failed += mine.length;
      if (result.refused && !left.has(claim)) await free.run();   // an older batch may have gone out the first time
      if (result.stop) break;
    }
  }
  return stats;
}

async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < items.length) await fn(items[next++]); }));
}

// Daily. One TMDB request per title somebody is waiting for; whoever can now stream it gets one email and is
// forgotten. An hour later it runs again with leftovers: true, for batches of unknown outcome only, because
// Resend remembers a key for just 24 hours.
export async function alertJob(env, { leftovers = false } = {}) {
  if (!mailOn(env).alerts) return null;
  const db = env.USERS, waiting = `kind = 'title' AND confirmed_at IS NOT NULL${leftovers ? ' AND last_issue IS NOT NULL' : ''}`;
  const { results: titles } = await db.prepare(`SELECT title_key, GROUP_CONCAT(DISTINCT region) AS regions FROM mail_subs WHERE ${waiting} GROUP BY title_key ORDER BY random() LIMIT ?1`).bind(MAX_TITLES).all();
  const open = [], films = new Map();
  let missed = 0;
  await pool(titles, 4, async ({ title_key, regions }) => {
    let film;
    try { film = await tmdb(env, `/${title_key.replace(':', '/')}`, { append_to_response: 'watch/providers' }); } catch { missed++; return; }   // tomorrow
    for (const region of regions.split(',')) {
      if (!servicesIn(film?.['watch/providers']?.results, region).length) continue;
      films.set(title_key, film);
      open.push(`${title_key} ${region}`);
    }
  });
  // All at once: D1 allows a run 1,000 queries.
  const { results: due } = await db.prepare(`SELECT id, email, title_key, title, region, lang, last_issue FROM mail_subs WHERE ${waiting} AND title_key || ' ' || region IN (SELECT value FROM json_each(?1))`)
    .bind(JSON.stringify(open)).all();
  const stats = await sendAll(env, due, 'alert/', row => alertEmail(env, row, films.get(row.title_key)), 'DELETE FROM mail_subs');
  console.log('[mail] alerts', JSON.stringify({ titles: titles.length, missed, ...stats }));
  return stats;
}

// Fridays, twice: the second run sends what the first didn't get to.
export async function digestJob(env, now = Date.now()) {
  if (!mailOn(env).digest) return null;
  const db = env.USERS, date = new Date(now).toISOString().slice(0, 10), prefix = `digest/${date}/`;
  const { results: rows } = await db.prepare(`SELECT id, email, region, lang, last_issue FROM mail_subs WHERE kind = 'digest' AND confirmed_at IS NOT NULL
    AND (last_issue IS NULL OR last_issue NOT LIKE ?1 OR last_sent_at IS NULL)`).bind(`${prefix}%`).all();
  if (!rows.length) return { due: 0, sent: 0, failed: 0 };
  const issue = await weekIssue(env, date, rows);
  const stats = await sendAll(env, rows, prefix, row => digestEmail(env, row, issue), `UPDATE mail_subs SET last_sent_at = ${Number(now)}`);
  console.log(`[mail] digest ${date}`, JSON.stringify(stats));
  return stats;
}

// This week's three films with their words in every language and their services in every country. Kept in KV:
// a second run must send exactly the same thing. mail:past holds the last issues' films, so none comes back soon.
async function weekIssue(env, date, rows) {
  const key = `mail:issue:${date}`, saved = await env.MOVIES_CACHE.get(key, 'json');
  if (saved) return saved;
  const past = ((await env.MOVIES_CACHE.get('mail:past', 'json')) || []).filter(p => p.date !== date).slice(-PAST_ISSUES);
  const seen = new Set(past.flatMap(p => p.ids));
  const idOf = x => Number(String(x.id).slice(1));   // the index's ids are 'm27205'

  const queries = tonightQueries(date, []), year = Number(date.slice(0, 4));
  const emb = await env.AI.run('@cf/baai/bge-m3', { text: TONIGHT_ROLES.map(role => queries[role]) });
  const vectors = emb?.data || emb?.response?.data || emb?.response || [];
  const pools = {};
  for (const [i, role] of TONIGHT_ROLES.entries()) {
    const found = new Map();
    pools[role] = [];
    for (let step = 0; step < TONIGHT_STEPS && pools[role].length < TONIGHT_CANDIDATES; step++) {
      const { matches } = await env.VECTORIZE.query(vectors[i], { topK: 50, returnMetadata: 'all', filter: tonightFilter(role, step, year) });
      for (const x of matches) if (!seen.has(idOf(x))) found.set(x.id, x);
      pools[role] = tonightCandidates(role, [...found.values()], { seed: date });
    }
  }

  // Films most of this week's readers can stream go first.
  const where = new Map();
  await pool([...new Map(Object.values(pools).flat().map(x => [x.id, x])).keys()], 4, async id => {
    const d = await tmdb(env, `/movie/${id.slice(1)}/watch/providers`).catch(() => null);
    where.set(id, Object.fromEntries(Object.keys(d?.results || {}).map(r => [r, servicesIn(d.results, r)]).filter(([, names]) => names.length)));
  });
  const [set] = tonightSets(pools, { streamable: x => rows.filter(r => where.get(x.id)[r.region]).length >= rows.length / 2 });
  if (!set) throw new Error('no three films for the digest');

  const films = [];
  for (const role of TONIGHT_ROLES) {
    const x = set[role], m = x.metadata, text = {};
    let details = null;
    for (const [lang, language] of Object.entries(TMDB_LANG)) {
      const d = await tmdb(env, `/movie/${idOf(x)}`, { language }).catch(() => null);
      details ||= d;
      // With no translation TMDB sends the original title: ours is the English one.
      text[lang] = { title: oneLine(d?.title && !oddScript(d.title, lang) ? d.title : m.t), overview: clip(oneLine(d?.overview || ''), lang === 'zh' ? 90 : 220) };
    }
    films.push({ role, id: idOf(x), year: m.year, runtime: m.runtime || 0, rating: (m.rating || 0) / 10, backdrop: details?.backdrop_path || m.b || '', text, on: where.get(x.id) });
  }
  const issue = { date, films };
  await env.MOVIES_CACHE.put(key, JSON.stringify(issue), { expirationTtl: 14 * DAY / 1000 });
  await env.MOVIES_CACHE.put('mail:past', JSON.stringify([...past, { date, ids: films.map(f => f.id) }].slice(-PAST_ISSUES)));
  return issue;
}
