/* ═══════════════════════════════════════
   The FindFilm score — SHARED by / (Classic) and /cinematic/.

   One number from three sources: 50% IMDb, 25% Rotten Tomatoes, 25% Metacritic
   (the owner's decision, 2026-11-08). A source with no rating yet is left out
   and the others keep their proportions. Two other runtimes carry the same
   formula: unifiedRating() in tv/index.html and score() in functions/og/[[path]].js.

   window.FFScore: value · parts · mix · num · runtime · fromOmdb · seen · introduce · explained
   Ratings are { imdb: 0–10, rt: 0–100, mc: 0–100 }; a movie object from either
   page already has that shape.

   Needs /assets/ff-ui.css and /assets/score.css (the tip only).
   Loaded synchronously in <head> by both documents as ?v=<8-char content hash>.
   After editing run: node tools/hash-assets.mjs
   ═══════════════════════════════════════ */
(function () {
  'use strict';
  var SOURCES = [
    { key: 'imdb', name: 'IMDb',            weight: 0.5,  toTen: 1 },
    { key: 'rt',   name: 'Rotten Tomatoes', weight: 0.25, toTen: 0.1 },
    { key: 'mc',   name: 'Metacritic',      weight: 0.25, toTen: 0.1 },
  ];
  var SEEN_KEY = 'ff_score_intro_seen';
  var TIP_MS = 14000, SCROLL_GRACE_MS = 1200;

  function present(r) {
    return SOURCES.filter(function (s) { return Number(r && r[s.key]) > 0; });
  }

  // The sources this title has, each with its share of the score (they add up to 1).
  function parts(r) {
    var have = present(r);
    var total = have.reduce(function (sum, s) { return sum + s.weight; }, 0);
    return have.map(function (s) { return { key: s.key, name: s.name, share: s.weight / total }; });
  }

  // The score as a number on a 10-point scale, or null with no source.
  function value(r) {
    var have = present(r);
    if (!have.length) return null;
    var total = have.reduce(function (sum, s) { return sum + s.weight; }, 0);
    return have.reduce(function (sum, s) { return sum + Number(r[s.key]) * s.toTen * s.weight; }, 0) / total;
  }

  // "50% IMDb, 25% Rotten Tomatoes, and 25% Metacritic"; '' with fewer than two sources.
  function mix(r, locale) {
    var list = parts(r);
    if (list.length < 2) return '';
    var pct = new Intl.NumberFormat(locale, { style: 'percent' });
    return new Intl.ListFormat(locale, { type: 'conjunction' }).format(list.map(function (p) { return pct.format(p.share) + ' ' + p.name; }));
  }

  // Every score and running time on the site is written by these two, the way the language writes it
  // ("8.4", "8,4"; "2h 28m", "2 год 28 хв"), always in the digits the rest of the page uses.
  function num(n, locale) {
    try { return new Intl.NumberFormat(locale || undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1, numberingSystem: 'latn' }).format(n); }
    catch (e) { return Number(n).toFixed(1); }
  }
  function runtime(minutes, locale) {
    var h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
    function part(n, unit) {   // narrow only in English: elsewhere it is wrong ("2h 16min") or unreadable ("2г 16х")
      try { return new Intl.NumberFormat(locale || undefined, { style: 'unit', unit: unit, unitDisplay: /^en/.test(locale || 'en') ? 'narrow' : 'short', numberingSystem: 'latn' }).format(n); }
      catch (e) { return n + unit.charAt(0); }
    }
    return [h ? part(h, 'hour') : '', m || !h ? part(m, 'minute') : ''].filter(Boolean).join(/^zh/.test(locale) ? '' : ' ');
  }

  // An OMDb answer → ratings; null when it has none of the three.
  function fromOmdb(od) {
    if (!od) return null;
    var rt = (od.Ratings || []).filter(function (x) { return x.Source === 'Rotten Tomatoes'; })[0];
    var r = { imdb: parseFloat(od.imdbRating) || 0, rt: rt ? parseInt(rt.Value, 10) || 0 : 0, mc: parseInt(od.Metascore, 10) || 0 };
    return present(r).length ? r : null;
  }

  function seen() {
    try { return localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return true; /* storage blocked: it could never stay dismissed */ }
  }

  /* First exposure: a small tip beside the first score this browser shows, once. Non-blocking:
     it goes on "Got it", on a tap anywhere, on a scroll after a moment, or by itself. */
  var tip = null;
  function introduce(anchor, text, gotIt) {
    if (tip || !anchor || seen()) return;
    var a = anchor.getBoundingClientRect();
    if (!a.height || a.bottom < 0 || a.top > innerHeight) return;
    try { localStorage.setItem(SEEN_KEY, '1'); } catch (e) { return; }

    var el = document.createElement('div');
    el.className = 'ffsc-tip';
    el.setAttribute('role', 'status');
    var p = document.createElement('p');
    p.textContent = text;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-btn';
    btn.textContent = gotIt;
    el.appendChild(p);
    el.appendChild(btn);
    document.body.appendChild(el);
    tip = el;

    var GAP = 10, EDGE = 12, w = el.offsetWidth, h = el.offsetHeight;
    var centre = a.left + a.width / 2;
    var left = Math.max(EDGE, Math.min(centre - w / 2, innerWidth - w - EDGE));
    var above = a.top - h - GAP >= EDGE;
    el.style.left = left + 'px';
    el.style.top = (above ? a.top - h - GAP : a.bottom + GAP) + 'px';
    el.style.setProperty('--ffsc-arrow', Math.max(18, Math.min(centre - left, w - 18)) + 'px');
    el.classList.add(above ? 'is-above' : 'is-below');
    requestAnimationFrame(function () { el.classList.add('show'); });

    var shownAt = Date.now();
    var timer = setTimeout(close, TIP_MS);
    function onScroll() { if (Date.now() - shownAt > SCROLL_GRACE_MS) close(); }
    function onPress(e) { if (!el.contains(e.target)) close(); }
    function close() {
      clearTimeout(timer);
      removeEventListener('scroll', onScroll, true);
      removeEventListener('pointerdown', onPress, true);
      removeEventListener('resize', close);
      tip = null;
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 200);
    }
    btn.addEventListener('click', close);
    addEventListener('scroll', onScroll, { capture: true, passive: true });
    addEventListener('pointerdown', onPress, true);
    addEventListener('resize', close);
  }

  // The film's own page spells out what the number is made of, so a browser that has been there needs no tip.
  function explained() {
    try { localStorage.setItem(SEEN_KEY, '1'); } catch (e) {}
  }

  window.FFScore = { value: value, parts: parts, mix: mix, num: num, runtime: runtime, fromOmdb: fromOmdb, seen: seen, introduce: introduce, explained: explained };
})();
