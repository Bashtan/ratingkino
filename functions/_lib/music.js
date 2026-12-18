/* The name of the song behind a link, for /api/vibe-check: the page's OpenGraph title and description.
   Only Spotify and YouTube are ever opened (the same sites assets/inputs.js takes links of), and every
   redirect is checked again: anybody can send us any address. Tests: tools/guard-test.mjs. */

// consent: where YouTube sends a visitor from Europe first, and which sends them back.
const SITES = /^(open\.spotify\.com|spotify\.link|spotify\.app\.link|((www|m|music|consent)\.)?youtube\.com|youtu\.be)$/;
const MAX_HOPS = 5, WAIT_MS = 8000;
const MAX_BYTES = 2000000;      // YouTube puts the title after 800,000 characters
const MAX_TAGS = 300, MAX_TAG = 4000;

// → the address to open, or null.
export function musicLink(text, base) {
  let url;
  try { url = new URL(text, base); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || !SITES.test(url.hostname) || url.port || url.username || url.password) return null;
  url.protocol = 'https:';
  return url;
}

// The first MAX_BYTES of a response as text.
async function head(res) {
  const reader = res.body.getReader(), read = new TextDecoder();
  let text = '', size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) return text + read.decode();
    size += value.length;
    text += read.decode(value, { stream: true });
  }
  reader.cancel().catch(() => {});
  return text;
}

const ENTITY = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const plain = text => text.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w{2,4}));/gi, (all, dec, hex, name) =>
  (name ? ENTITY[name.toLowerCase()] : String.fromCodePoint(Math.min(0x10FFFF, dec ? Number(dec) : parseInt(hex, 16)))) ?? all);

// { 'og:title': …, 'og:description': … }, the first of each. Goes over the text once.
export function metaTags(html) {
  const found = {};
  for (let at = html.indexOf('<meta'), n = 0; at >= 0 && n < MAX_TAGS; at = html.indexOf('<meta', at + 5), n++) {
    const tag = html.slice(at + 5, at + MAX_TAG), all = {};
    const part = /\s*(?:([^\s=>"'/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?|\/)/y;   // one attribute at a time, up to the tag's own >
    for (let m; (m = part.exec(tag));) if (m[1]) all[m[1].toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? '';
    const name = all.property || all.name;
    if (name && all.content) found[name] ??= plain(all.content).trim();
  }
  return found;
}

// "Song — artist and album", or '' when it can't be read.
export async function musicMeta(link) {
  const signal = AbortSignal.timeout(WAIT_MS);
  try {
    let url = link, res;
    for (let hop = 0; ; hop++) {
      if (!url || hop > MAX_HOPS) return '';
      res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FindFilm.ai/1.0; +https://findfilm.ai)' }, redirect: 'manual', signal });
      const next = res.status >= 300 && res.status < 400 && res.headers.get('Location');
      if (!next) break;
      await res.body?.cancel();
      url = musicLink(next, url);
    }
    if (!res.ok || !res.body) return '';
    const tags = metaTags(await head(res)), title = tags['og:title'] || '', more = tags['og:description'] || '';
    const name = more && more.length <= 120 ? (title ? `${title} — ${more}` : more) : title;
    return name.replace(/\s+/g, ' ').slice(0, 200);
  } catch { return ''; }
}
