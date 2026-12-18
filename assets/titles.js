/* ═══════════════════════════════════════
   Film titles in the visitor's language: SHARED by / (Classic) and /cinematic/.

   Our index, the nightly lists and the AI's picks carry English titles and posters, and TMDB's own
   lists give the original title where a translation is missing. GET /api/titles has the right ones
   (functions/_lib/titles.js).

   window.FFTitles
     localize(rows, lang, { wait, late })  → Promise of the same array, its rows changed in place: title
         (and name, if the row has one), poster_path / poster where that language has a poster of its
         own, and two notes of what was there before, titleEn and posterEn. It never rejects, and
         resolves after `wait` ms (900) at the latest; answers that come later serve the next call.
         late(rows), optional, is called at most once, if such answers then changed a row: draw again.
         lang is ours or TMDB's: 'uk', 'uk-UA'. A row's type is row.type or row.media_type, else a film.
         For English, rows changed earlier get their English title back and the rest stay as they are.
     odd(title, lang)  → true when the title has letters that readers of lang can't read (기생충 on a
         Norwegian page). For TMDB's own lists: localize only those rows.
     needs(row, lang)  → true when one of TMDB's own rows has no title in lang: odd letters, or the original
         title of a film that is neither English nor in lang ("Cidade de Deus" on an Arabic page). The row
         keeps original_title / original_name and original_language as TMDB sent them.
     info(type, id, lang)  → { title, title_en, poster_path, overview } if it is known already, else null.

   Loaded synchronously in <head> by both documents, after closest.js. After editing run:
     node tools/hash-assets.mjs
   ═══════════════════════════════════════ */
(function () {
  'use strict';
  var MAX_IDS = 40, WAIT_MS = 900, GIVE_UP_MS = 8000;
  var OURS = /^(es|fr|zh|ar|uk|de|sv|no)$/;
  var READS = { uk: 'Cyrillic', zh: 'Han', ar: 'Arabic' };   // besides Latin; as in functions/_lib/titles.js
  var known = {};     // 'movie/27205/uk' → the answer; null when there is none
  var asked = {};     // the same → the request it is in
  var newest = new WeakMap();   // row → the language it was last asked for: a slow answer for the one before loses

  function code(lang) {
    var c = String(lang || '').slice(0, 2).toLowerCase();
    return c === 'nb' ? 'no' : c;
  }

  function odd(title, lang) {
    var own = READS[code(lang)];
    return new RegExp('[^\\P{L}\\p{Script=Latin}\\p{Script=Common}\\p{Script=Inherited}' + (own ? '\\p{Script=' + own + '}' : '') + ']', 'u').test(String(title || ''));
  }

  function needs(row, lang) {
    if (!row) return false;
    var title = row.title || row.name, from = String(row.original_language || ''), to = code(lang);
    if (odd(title, to)) return true;
    from = from === 'nb' ? 'no' : from === 'cn' ? 'zh' : from;
    return !!from && from !== 'en' && from !== to && !!title && title === (row.original_title || row.original_name);
  }

  function typeOf(row) {
    var type = row.type || row.media_type || (row.isTV ? 'tv' : 'movie');
    return type === 'tv' || type === 'movie' ? type : '';
  }

  // One request for up to MAX_IDS films of one type. Never rejects.
  function ask(type, ids, to, again) {
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, GIVE_UP_MS);
    var request = fetch('/api/titles?type=' + type + '&lang=' + to + '&ids=' + ids.join(','), { signal: ctl.signal })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (d) {
        clearTimeout(timer);
        var missing = [];
        ids.forEach(function (id) {
          var key = type + '/' + id + '/' + to, hit = d && d.titles && d.titles[id];
          delete asked[key];
          if (hit) known[key] = hit;
          else if (d && d.titles && !d.partial) known[key] = null;    // no such film: don't ask again
          else if (d && d.partial) missing.push(id);
        });
        // TMDB was too slow for some the first time. The server has gone on fetching them.
        return missing.length && !again ? ask(type, missing, to, true) : null;
      });
    ids.forEach(function (id) { asked[type + '/' + id + '/' + to] = request; });
    return request;
  }

  // The path in "/abc.jpg" or ".../t/p/w500/abc.jpg", and the same address with another one in it.
  var FULL = /^(.*\/t\/p\/\w+)(\/[^/?#]+)/;
  function pathOf(poster) { return (FULL.exec(poster) || [])[2] || poster; }
  function swap(poster, path) { var m = FULL.exec(poster); return m ? m[1] + path : path; }

  function write(row, hit) {
    var now = row.poster_path || row.poster;
    if (!row.titleEn) row.titleEn = (hit && hit.title_en) || row.title || row.name;
    if (!row.posterEn && typeof now === 'string') row.posterEn = pathOf(now);
    row.title = (hit && hit.title) || row.titleEn;
    if (row.name) row.name = row.title;
    var path = (hit && hit.poster_path) || row.posterEn;
    if (!path) return;
    if (row.poster_path) row.poster_path = swap(row.poster_path, path);
    if (row.poster) row.poster = swap(row.poster, path);
  }

  function localize(rows, lang, options) {
    var to = code(lang), wait = options && options.wait >= 0 ? options.wait : WAIT_MS;
    var list = [], need = { movie: [], tv: [] }, waiting = [];
    function finish() {
      var changed = false;
      list.forEach(function (x) {
        if (newest.get(x.row) !== to) return;
        var hit = to === 'en' ? null : known[x.key], was = x.row.title;
        // No answer: the row stays as it is, unless it still speaks the language before this one.
        try { if (hit || x.row.titleEn) write(x.row, hit); } catch (e) { /* a frozen row keeps its title */ }
        if (x.row.title !== was) changed = true;
      });
      return changed;
    }
    try {
      if (!OURS.test(to) && to !== 'en') return Promise.resolve(rows);
      (rows || []).forEach(function (row) {
        var type = row && typeOf(row), id = row && Number(row.id);
        if (!type || !(id > 0) || id % 1) return;
        var key = type + '/' + id + '/' + to;
        list.push({ row: row, key: key });
        newest.set(row, to);
        if (to === 'en' || key in known) return;
        if (asked[key]) { if (waiting.indexOf(asked[key]) < 0) waiting.push(asked[key]); }
        else if (need[type].indexOf(id) < 0) need[type].push(id);
      });
      ['movie', 'tv'].forEach(function (type) {
        // In one order, so that the same shelf is the same address, which the browser and the edge remember.
        need[type].sort(function (a, b) { return a - b; });
        for (var i = 0; i < need[type].length; i += MAX_IDS) waiting.push(ask(type, need[type].slice(i, i + MAX_IDS), to));
      });
      if (!waiting.length) { finish(); return Promise.resolve(rows); }
      return new Promise(function (done) {
        var over = false, late = options && options.late;
        function end() {
          if (over) return;
          over = true;
          clearTimeout(timer);
          finish();
          done(rows);
        }
        var timer = setTimeout(end, wait);
        Promise.all(waiting).then(function () {
          if (!over) end();
          else if (late && finish()) late(rows);
        });
      });
    } catch (e) {
      return Promise.resolve(rows);
    }
  }

  function info(type, id, lang) {
    return known[type + '/' + id + '/' + code(lang)] || null;
  }

  window.FFTitles = { localize: localize, odd: odd, needs: needs, info: info };
})();
