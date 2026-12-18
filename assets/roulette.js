/* ═══════════════════════════════════════════════════════════════════════════
   Movie Roulette ("Pick 1 for me"). SHARED by / (Classic) and /cinematic/.

   A dialog with four optional locks (mood, length, streaming services, films or
   series) and a strip of real posters that runs through a gate and stops on one.

     FFRoulette.open({ t, lang, tab, onOpen(film), region })
       t(key, vars)   the page's strings
       lang           TMDB locale ("uk-UA"), or a function returning it
       tab            'movie' | 'tv', or a function: what the page is showing
       onOpen(film)   "See this film", after the dialog has closed
       region         optional country code (or function). Without it /api/geo-lang is asked
     FFRoulette.close()

   How a spin works. The pick is chosen, checked and its posters decoded BEFORE the
   strip moves (prepare), so the strip is built around the film it stops on and the
   name shown under it can't be another one. The next spin is prepared as soon as one
   lands. Only transform and opacity move.

   Films come from TMDB /discover through our proxy. One OMDb lookup per landed film
   (about 1,000 a day for the whole site), never for the pool.

   Loaded on first use by FFLazy (assets/layers.js) together with roulette.css.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var API = '/api/tmdb', IMG = 'https://image.tmdb.org/t/p/';
  var SAVED = 'ff_roul_services';                 // [{ id, name, logo }], the only thing kept between visits
  var SPIN_MS = 1600, EASE = 'cubic-bezier(0.18, 0.62, 0.1, 1)';
  var RUN = 20;                                   // posters that fly past before the pick
  var FEW = 12;                                   // fewer matches than this: widen the quality bar

  /* ── Moods ──
     Genres alone don't make a mood ("comedy" includes Pulp Fiction), so each one leans on
     TMDB's keywords, many of which are moods themselves: 325784 comforting, 316832 tense,
     320420 hilarious, 324429 romantic. Tuned on the first 40 results of each (2026-12-17).
     Comma = and, | = or. A mood can have several searches; `not` drops a title by hand. */
  var MOODS = {
    cozy: {
      movie: [{ with_genres: '35|10751|16|10749', with_keywords: '325784|319357|194088|275276|324713|288816|325820|1918|10637', without_genres: '27,53,80,10752,28,878,37,99', votes: 200, score: 6.5 }],
      tv: [{ with_genres: '35|10751|16|18', with_keywords: '325784|319357|194088|275276|324713|288816|325820|1918|10637|167696', without_genres: '80,9648,10768,10759,10764,10767,99,10762,10765', without_keywords: '161919,13072,10123', votes: 60, score: 7 }]
    },
    funny: {
      movie: [{ with_genres: '35', with_keywords: '320420|319397|288816|325765', without_genres: '27,18,10749', votes: 200, score: 6.3 }],
      tv: [{ with_genres: '35', with_keywords: '320420|319397|325765|210605|193171', without_genres: '18,10762,10764,10767,99,10766', votes: 100, score: 7 }]
    },
    tense: {
      movie: [{ with_genres: '53', with_keywords: '316832|288394|314730|319190|12565', without_genres: '35,16,28,878,14', without_keywords: '10292', votes: 200, score: 6.7 }],
      tv: [{ with_genres: '80|9648|18', with_keywords: '316832|288394|314730|319190|12565', without_genres: '35,16,10751,10762,10764,10766,10765', votes: 100, score: 7.2 }]
    },
    mind: {
      movie: [
        { with_genres: '878|9648|53', with_keywords: '3307|9887|10854|3972|231173|14779|234868|2117|174089|321059|262522|243230|151022|186760|208757|260150|220800|2423|346773', without_genres: '10751,35,27,16', without_keywords: '9715,180547', votes: 150, score: 6.5 },
        { with_genres: '9648', with_keywords: '275311|11469|1453|3298', without_genres: '10751,35,28,16', votes: 400, score: 6.8 }
      ],
      tv: [{ with_genres: '10765|9648', with_keywords: '3307|9887|10854|3972|231173|14779|234868|174089|321059|243230|298544|151022|186760|208757|260150|220800|2423|9820|12446|175629|33465', without_genres: '35,10751,10762,16,10759,10766', without_keywords: '9715,9840,325821,193400', votes: 60, score: 7.1 }]
    },
    romantic: {
      movie: [{ with_genres: '10749', with_keywords: '324429|13072', without_genres: '27,53,28,80,16,10751,878', votes: 200, score: 6.5 }],
      tv: [{ with_keywords: '324429|13072|9673|9840', without_genres: '80,9648,10759,10762,10764,10767,99,10765,16', votes: 60, score: 7.2, not: [241259] }]
    },
    epic: {
      movie: [{ with_genres: '12|10752|36', without_genres: '35,16,10751,27,99,53,80', without_keywords: '9715,470,818,10873', 'with_runtime.gte': 130, votes: 300, score: 7, not: [5915, 1578, 8358, 446354, 399404, 545611] }],
      // An epic under two hours is another kind of film: adventure and war with action in it.
      short: [
        { with_genres: '28,12', without_genres: '35,16,10751,80,53,27', without_keywords: '9715,470', votes: 400, score: 6.7, not: [447404, 445651, 4643, 211387, 1011477] },
        { with_genres: '28,10752', without_genres: '35,16,10751,80,27,99', without_keywords: '9715,470', votes: 300, score: 6.8 }
      ],
      tv: [{ with_genres: '10765|10768|10759', with_keywords: '377433|188270|291153|325775|207372|9725|1938|12995|15126|161257|5049|15060|225356', without_genres: '35,16,10751,10762,10764,80,9648', without_keywords: '9715', votes: 80, score: 7.2, not: [61664] }]
    }
  };
  var ANY = {
    movie: [{ votes: 1000, score: 7 }],
    tv: [{ without_genres: '10762,10763,10764,10766,10767', votes: 300, score: 7.5 }]
  };
  var MOOD_IDS = Object.keys(MOODS), TIMES = [90, 120], TYPES = ['movie', 'tv', 'both'];

  // The services people mean when they say "streaming". TMDB's own order puts a few
  // resellers above them. The list is still the visitor's country's.
  var MAJOR = [8, 9, 119, 337, 1899, 350, 15, 386, 531, 2303, 1773];
  // These only sell or rent: nothing on them is "included".
  var STORES = [2, 3, 7, 10, 20, 35, 58, 61, 68, 130, 133, 192, 423, 426, 2784];
  var RESOLD = /(amazon|apple tv|roku premium) channel\s*$|with ads\s*$|^justwatch/i;

  var ICON = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    down: '<path d="M7 10l5 5 5-5"/>',
    save: '<path d="M6 4h12v16.500l-6-4.500-6 4.500z"/>'
  };
  function icon(name, size) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + '</svg>';
  }

  var o = null, ui = null;                        // the page's options, our elements
  var locks = { mood: null, time: 0, type: 'movie', services: readSaved() };
  var typeChosen = false;
  var visit = 0;                                  // goes up on close and on every lock change: older replies are dropped
  var view = 'closed';                            // loading ready spinning landed empty spent failed
  var pool = null, pools = {}, had = {};          // had: every pick shown since the page loaded
  var side = 3;                                   // posters kept on each side of the gate (measure)
  var tiles = [], next = null, landed = null, offer = null;
  var queued = false;                             // Spin was pressed while the films were loading
  var motion = null, motionTimer = 0, openTray = null, trayBefore = '', allServices = false;
  var country = null, services = {};              // promises
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ── Small things ── */
  function val(x) { return typeof x === 'function' ? x() : x; }
  function t(key, vars) { return o.t(key, vars); }
  function lang() { return val(o.lang) || 'en-US'; }
  function locale() { return lang() + '-u-nu-latn'; }          // Arabic with the digits the rest of the site uses
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function shuffled(list) {
    var a = list.slice(), i, j, x;
    for (i = a.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  }
  function wait(ms) { return new Promise(function (done) { setTimeout(done, ms); }); }
  function keyOf(f) { return f.type + ':' + f.id; }
  function yearOf(f) { return String(f.release_date || f.first_air_date || '').slice(0, 4); }
  function listOf(names) {
    if (document.documentElement.dir === 'rtl') names = names.map(function (n) { return '\u2068' + n + '\u2069'; });   // "Apple TV+", not "+Apple TV"
    try { return new Intl.ListFormat(locale(), { type: 'conjunction' }).format(names); } catch (e) { return names.join(', '); }
  }
  function countryName(code) {
    try { return new Intl.DisplayNames([lang()], { type: 'region' }).of(code) || code; } catch (e) { return code; }
  }
  // The first whole sentence reads better than three cut off in the middle.
  function firstSentence(text) {
    var s = String(text || '').trim(), out = '';
    try {
      var parts = Array.from(new Intl.Segmenter(lang(), { granularity: 'sentence' }).segment(s), function (x) { return x.segment; });
      while (parts.length && out.length < 40) out += parts.shift();    // "Dr." is not a sentence
    } catch (e) { out = s; }
    return out.trim();
  }

  function get(path, params) {
    var query = Object.keys(params || {}).filter(function (k) { return params[k] !== '' && params[k] != null; })
      .map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    var stop = window.AbortController && new AbortController(), timer = stop && setTimeout(function () { stop.abort(); }, 12000);
    return fetch(path + (query ? '?' + query : ''), stop ? { signal: stop.signal } : {}).then(function (r) {
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return r.json();
    }).then(function (d) { clearTimeout(timer); return d; }, function (e) { clearTimeout(timer); throw e; });
  }

  /* ── Country and services ── */
  function region() {
    var given = val(o.region);
    if (/^[A-Z]{2}$/.test(given || '')) return Promise.resolve(given);
    country = country || get('/api/geo-lang').then(function (d) { return /^[A-Z]{2}$/.test(d.country || '') && d.country !== 'XX' ? d.country : 'US'; })
      .catch(function () { country = null; return 'US'; });
    return country;
  }

  function readSaved() {
    try {
      return JSON.parse(localStorage.getItem(SAVED) || '[]').filter(function (s) { return s && s.id > 0 && s.name; });
    } catch (e) { return []; }
  }
  function saveServices() {
    try {
      if (locks.services.length) localStorage.setItem(SAVED, JSON.stringify(locks.services)); else localStorage.removeItem(SAVED);
    } catch (e) { /* storage blocked: they last for this visit */ }
  }

  // What streams in this country: the big ones, then TMDB's order, then resold channels.
  function loadServices() {
    return region().then(function (cc) {
      var key = cc + lang();
      services[key] = services[key] || get(API + '/watch/providers/movie', { language: lang(), watch_region: cc }).then(function (d) {
        var list = (d.results || []).filter(function (p) { return STORES.indexOf(p.provider_id) < 0; }).map(function (p) {
          var order = (p.display_priorities || {})[cc];
          return {
            id: p.provider_id, name: p.provider_name, logo: p.logo_path,
            rank: (MAJOR.indexOf(p.provider_id) >= 0 ? 0 : RESOLD.test(p.provider_name) ? 2e4 : 1e4) + (order == null ? 999 : order)
          };
        });
        return { region: cc, list: list.sort(function (a, b) { return a.rank - b.rank; }) };
      }).catch(function (e) { delete services[key]; throw e; });
      return services[key];
    });
  }

  /* ── The pool: what the locks leave to choose from ── */
  function types(l) { return l.type === 'both' ? ['movie', 'tv'] : [l.type]; }

  function searches(l, type) {
    var mood = l.mood && MOODS[l.mood];
    if (!mood) return ANY[type];
    return type === 'movie' && l.time && mood.short ? mood.short : mood[type];
  }

  function queryFor(search, l, cc, loose) {
    var q = { language: lang(), include_adult: 'false', sort_by: 'vote_count.desc' };
    Object.keys(search).forEach(function (k) { if (!/^(votes|score|not)$/.test(k)) q[k] = search[k]; });
    q['vote_count.gte'] = loose ? Math.max(20, Math.round(search.votes / 8)) : search.votes;
    q['vote_average.gte'] = loose ? Math.max(5.8, search.score - 0.8) : search.score;
    if (l.time) q['with_runtime.lte'] = l.time - 1;
    if (l.services.length) {
      q.watch_region = cc;
      q.with_watch_providers = l.services.map(function (s) { return s.id; }).join('|');
      q.with_watch_monetization_types = 'flatrate';
    }
    return q;
  }

  function add(p, src, results) {
    (results || []).forEach(function (r) {
      if (!r || !r.poster_path || r.softcore || (src.not && src.not.indexOf(r.id) >= 0)) return;
      var f = {
        type: src.type, id: r.id, title: r.title || r.name || r.original_title || r.original_name || '',
        poster_path: r.poster_path, backdrop_path: r.backdrop_path || null, overview: r.overview || '',
        vote_average: r.vote_average || 0, vote_count: r.vote_count || 0, genre_ids: r.genre_ids || []
      };
      if (src.type === 'tv') { f.name = f.title; f.first_air_date = r.first_air_date || ''; } else f.release_date = r.release_date || '';
      f.year = yearOf(f);
      if (p.known[keyOf(f)]) return;
      p.known[keyOf(f)] = true;
      p.films.push(f);
    });
  }

  function searchAll(l, cc, loose) {
    var jobs = [];
    types(l).forEach(function (type) {
      searches(l, type).forEach(function (s) { jobs.push({ type: type, not: s.not, q: queryFor(s, l, cc, loose), pages: 0, got: { 1: true } }); });
    });
    return Promise.all(jobs.map(function (src) {
      return get(API + '/discover/' + src.type, Object.assign({ page: 1 }, src.q)).then(function (d) {
        src.pages = Math.min(d.total_pages || 0, 100);
        src.total = d.total_results || 0;
        src.first = d.results;
        return src;
      }, function () { return null; });
    })).then(function (all) {
      var ok = all.filter(Boolean);
      if (!ok.length) throw new Error('discover');
      return { srcs: ok, total: ok.reduce(function (n, s) { return n + s.total; }, 0) };
    });
  }

  // TMDB's lists have the original title where a translation is missing: not for readers who can't read it.
  function readable(p) {
    var T = window.FFTitles;
    return T ? T.localize(p.films.filter(function (f) { return T.odd(f.title, lang()); }), lang()) : Promise.resolve();
  }

  function poolFor(l) {
    var ids = l.services.map(function (s) { return s.id; }).sort().join('.');
    var key = [lang(), l.mood, l.time, l.type, ids, ids && val(o.region)].join('/');
    if (!pools[key]) {
      pools[key] = (ids ? region() : Promise.resolve('')).then(function (cc) {
        if (ids && !country && !val(o.region)) delete pools[key];            // the country is a guess: look it up again next time
        return searchAll(l, cc, false).then(function (strict) {
          return strict.total >= FEW ? strict : searchAll(l, cc, true);      // good films first, decent ones rather than none
        }).then(function (found) {
          var p = { region: cc, locks: l, srcs: found.srcs, films: [], known: {} };
          found.srcs.forEach(function (src) { add(p, src, src.first); src.first = null; });
          return readable(p).then(function () { return p; });
        });
      });
      pools[key].catch(function () { delete pools[key]; });
    }
    return pools[key];
  }

  // One more page, from anywhere in the results: page 1 is what everyone has seen.
  function grow(p) {
    var open = [];
    p.srcs.forEach(function (src) {
      for (var n = 2; n <= src.pages; n++) if (!src.got[n]) open.push([src, n]);
    });
    if (!open.length) return Promise.resolve(false);
    var one = open[Math.floor(Math.random() * open.length)], src = one[0];
    src.got[one[1]] = true;
    return get(API + '/discover/' + src.type, Object.assign({ page: one[1] }, src.q))
      .then(function (d) { add(p, src, d.results); return readable(p).then(function () { return true; }); }, function () { src.got[one[1]] = false; p.broken = (p.broken || 0) + 1; return p.broken < 3; });
  }

  function rated(f) {
    try { return !!window.FFStore && FFStore.reviewsFor(f.id, f.type).length > 0; } catch (e) { return false; }
  }
  function choices(p) { return p.films.filter(function (f) { return !had[keyOf(f)] && !rated(f); }); }

  // Films and series get an even chance, whichever has more results.
  function draw(p, n) {
    var left = choices(p), kinds = shuffled(types(p.locks)), out = [];
    kinds.forEach(function (type, i) {
      if (i === 0 || !out.length) out = shuffled(left.filter(function (f) { return f.type === type; }));
    });
    return out.slice(0, n);
  }

  function more(p) {
    if (choices(p).length) return Promise.resolve(true);
    return grow(p).then(function (grew) {
      if (grew) return more(p);
      if (p.broken) { p.broken = 0; throw new Error('discover'); }   // not "nothing left": the network
      return choices(p).length > 0;
    });
  }

  /* ── The pick ── */
  // In English on purpose: TMDB keeps a running time per language, often some minutes off, and the film's
  // own page shows the English one. Title and plot in the visitor's language came with the search.
  function details(f) {
    return get(API + '/' + f.type + '/' + f.id, { language: 'en-US', append_to_response: 'external_ids,watch/providers' }).catch(function () { return null; });
  }
  function runtimeOf(f, d) {
    if (f.type === 'movie') return d.runtime || 0;
    return (d.episode_run_time || [])[0] || (d.last_episode_to_air && d.last_episode_to_air.runtime) || 0;
  }
  // Where it can be watched without paying extra. TMDB's filter alone lets through films a
  // service only rents, and some runtimes that contradict its own film page.
  function included(p, d) {
    var here = ((d['watch/providers'] || {}).results || {})[p.region] || {}, ids = {};
    ['flatrate', 'free', 'ads'].forEach(function (k) { (here[k] || []).forEach(function (x) { ids[x.provider_id] = true; }); });
    return p.locks.services.filter(function (s) { return ids[s.id]; });
  }
  function fits(p, f, d) {
    if (!d) return true;                          // couldn't check: trust the search
    var min = runtimeOf(f, d);
    if (p.locks.time && (min >= p.locks.time || (!min && f.type === 'movie'))) return false;
    return !p.locks.services.length || included(p, d).length > 0;
  }

  // → { film, d } or null when nothing is left
  function choose(p, tries) {
    tries = tries || 0;
    if (tries > 24) return Promise.resolve(null);
    return more(p).then(function (any) {
      if (!any) return null;
      var batch = draw(p, tries ? 4 : 1);
      return Promise.all(batch.map(details)).then(function (all) {
        var hit = -1;
        batch.forEach(function (f, i) {
          if (!fits(p, f, all[i])) p.films.splice(p.films.indexOf(f), 1);
          else if (hit < 0) hit = i;
        });
        return hit < 0 ? choose(p, tries + batch.length) : { film: batch[hit], d: all[hit] };
      });
    });
  }

  /* ── The strip ── */
  function Tile(film, sharp) {
    var el = document.createElement('div'), img, name;
    el.className = 'roul-tile';
    this.film = film;
    this.el = el;
    this.ready = Promise.resolve();
    if (!film) { el.className += ' fx-skel'; return; }
    name = document.createElement('span');        // shows until the poster does, and when there isn't one
    name.textContent = film.title;
    el.appendChild(name);
    img = new Image();
    img.alt = '';
    img.width = 342; img.height = 513;
    img.src = IMG + (sharp ? 'w342' : 'w185') + film.poster_path;
    el.appendChild(img);
    this.ready = img.decode().then(function () { img.decoding = 'sync'; film.cached = true; }, function () { img.remove(); });
  }

  function put(list, keep) {
    if (!keep) { ui.track.textContent = ''; tiles = []; }
    list.forEach(function (x) { tiles.push(x); ui.track.appendChild(x.el); });
  }
  // The gate's place on the strip. In CSS (--i), so a resized window keeps the film in the gate.
  function rest(i) { ui.track.style.setProperty('--i', i); }
  function measure() {                            // enough to reach both edges, and one to spare
    var w = tiles.length > 1 ? Math.abs(tiles[1].el.getBoundingClientRect().left - tiles[0].el.getBoundingClientRect().left) : 0;
    if (w) side = Math.max(3, Math.ceil(ui.gate.clientWidth / 2 / w) + 1);
  }
  function trackX() { return new DOMMatrixReadOnly(getComputedStyle(ui.track).transform).m41; }

  // Posters for the run: mostly ones already downloaded, and never two of the same side by side.
  function extras(n, avoid) {
    var all = shuffled(pool.films.filter(function (f) { return f !== avoid && !(landed && f === landed.film); })), out = [], i;
    var warm = all.filter(function (f) { return f.cached; }), cold = all.filter(function (f) { return !f.cached; });
    if (warm.length >= 12) all = shuffled(warm.slice(0, n).concat(cold.slice(0, 6)));
    if (!all.length) all = [avoid || pool.films[0]];
    for (i = 0; i < n; i++) out.push(all[i % all.length]);
    return out;
  }
  function sharp(f) { return new Tile(f, true); }

  function skeleton() {
    put([0, 1].map(function () { return new Tile(null); }));
    measure();
    while (tiles.length < side * 2 + 1) put([new Tile(null)], true);
    rest(side);
  }
  // Before the first spin a dimmed poster rests in the grey frame: no amber, so nothing is chosen yet.
  function idleStrip() { put(extras(side * 2 + 1, null).map(sharp)); rest(side); }

  // The whole next spin, ready to run: the pick, and the strip that ends on it.
  function prepare() {
    var run = visit, p = pool, hit;
    return choose(p).then(function (x) {
      if (run !== visit || !x) return null;
      hit = x;
      var variety = {};
      p.films.forEach(function (f) { variety[f.poster_path] = true; });
      hit.instant = still.matches || Object.keys(variety).length < 4;        // three posters going round isn't a spin
      measure();
      var near = extras(side * 2, hit.film);
      var before = hit.instant ? near.slice(side).map(sharp)
        : extras(RUN - 2, hit.film).map(function (f) { return new Tile(f); }).concat(near.slice(side, side + 2).map(sharp));
      hit.tile = sharp(hit.film);
      hit.strip = before.concat(hit.tile, near.slice(0, side).map(sharp));
      if (!hit.instant) { hit.index = tiles.length + before.length; put(hit.strip, true); }
      if (choices(p).length < 10) grow(p);
      return Promise.race([Promise.all(hit.strip.map(function (x) { return x.ready; })), wait(6000)]).then(function () { return hit; });
    });
  }

  // Prepared before it is asked for. If that failed, pressing Spin tries again.
  function ahead(promise) {
    next = promise;
    promise.catch(function () { if (next === promise && view !== 'spinning') next = null; });
  }

  /* ── Spinning ── */
  function spin() {
    if (view === 'spinning') return;
    if (openTray) closeTray(true);                // may change a lock, and load its films first
    if (view === 'loading') { queued = true; say(t('roul.wait')); return; }
    if (view !== 'ready' && view !== 'landed') return;
    var run = visit;
    show('spinning');
    landed = null;
    var slow = setTimeout(function () { if (run === visit && view === 'spinning') say(t('roul.wait')); }, 500);
    (next || (next = prepare())).then(function (hit) {
      clearTimeout(slow);
      if (run !== visit || !isOpen()) return;
      next = null;
      if (!hit) { nothing(); return; }
      say('');
      if (hit.instant) { put(hit.strip); settle(hit); return; }
      var from = trackX();
      rest(hit.index);
      motion = ui.track.animate([{ transform: 'translate3d(' + from + 'px, 0, 0)' }, { transform: 'translate3d(' + trackX() + 'px, 0, 0)' }], { duration: SPIN_MS, easing: EASE });
      motion.onfinish = function () { settle(hit); };
      motionTimer = setTimeout(function () { settle(hit); }, SPIN_MS + 500);  // a tab in the background may never say it finished
    }, function () { clearTimeout(slow); if (run === visit) fail(); });
  }

  function halt() {
    clearTimeout(motionTimer);
    if (motion) { motion.onfinish = null; motion.cancel(); motion = null; }
  }

  function settle(hit) {
    if (landed === hit || !isOpen() || view !== 'spinning') return;
    halt();
    var i = tiles.indexOf(hit.tile), keep = Math.min(i, side);
    tiles.splice(0, i - keep).forEach(function (x) { x.el.remove(); });       // what flew past, in the same frame as the shift back
    rest(keep);
    hit.tile.el.classList.add('is-hit');
    had[keyOf(hit.film)] = true;
    landed = hit;
    show('landed');
    announce(t('roul.landed', { title: hit.film.title, year: hit.film.year }).replace(/[\s,،，]+$/, ''));
    score(hit);
    var run = visit;
    setTimeout(function () { if (run === visit && view === 'landed' && !next) ahead(prepare()); }, still.matches ? 0 : 300);
  }

  // The FindFilm score, for the film it stopped on and no other.
  function score(hit) {
    var d = hit.d, imdb = d && (d.imdb_id || (d.external_ids || {}).imdb_id);
    if (!imdb || !window.FFScore) return;
    get('/api/omdb', { i: imdb, plot: 'short' }).then(function (od) {
      var r = FFScore.fromOmdb(od && od.Response === 'True' ? od : null);
      if (!r || landed !== hit) return;
      hit.score = Number(FFScore.value(r).toFixed(1));
      paintResult();
    }).catch(function () { /* no score is fine */ });
  }

  /* ── Nothing left, or nothing at all ── */
  function lockName(key, l) {
    if (key === 'mood') return t('roul.mood.' + (l.mood || 'any'));
    if (key === 'time') return t('roul.time.' + (l.time || 'any'));
    if (key === 'type') return t('roul.type.' + l.type);
    if (!l.services.length) return t('roul.svc.any');
    return l.services[0].name + (l.services.length > 1 ? ' +' + (l.services.length - 1) : '');
  }
  function without(key) {
    var l = { mood: locks.mood, time: locks.time, type: locks.type, services: locks.services };
    if (key === 'mood') l.mood = null;
    if (key === 'time') l.time = 0;
    if (key === 'services') l.services = [];
    if (key === 'type') l.type = 'both';
    return l;
  }
  function active() {
    return ['mood', 'time', 'services'].filter(function (k) { return k === 'services' ? locks.services.length : locks[k]; });
  }

  // Which one lock is in the way? Ask what each would leave if it were dropped.
  function nothing() {
    var run = visit, spent = pool.films.some(function (f) { return had[keyOf(f)] || rated(f); }), on = active();
    var ask = on.concat(locks.type !== 'both' ? ['type'] : []);
    if (!spent && !on.length) { fail(); return; }
    Promise.all(ask.map(function (key) {
      return poolFor(without(key)).then(function (p) {
        return { key: key, n: p.srcs.reduce(function (n, s) { return n + s.total; }, 0) };
      }).catch(function () { return { key: key, n: 0 }; });
    })).then(function (all) {
      if (run !== visit) return;
      var best = null;
      all.forEach(function (x) { if (x.key !== 'type' && x.n && (!best || x.n > best.n)) best = x; });
      if (!best) best = all.filter(function (x) { return x.key === 'type' && x.n; })[0] || null;
      offer = best && best.key;
      show(spent ? 'spent' : 'empty');
      announce(ui.msg.textContent);
    });
  }
  function drop() {
    if (!offer) return;
    var l = without(offer);
    if (offer === 'type') typeChosen = true;
    setLocks(l);
    if (document.activeElement !== ui.spin) ui.spin.focus({ preventScroll: true });
  }
  function startOver() {
    pool.films.forEach(function (f) { delete had[keyOf(f)]; });
    if (!choices(pool).length) return;            // they have rated every one of them
    restart();
    ui.spin.focus({ preventScroll: true });
  }
  function fail() {
    next = null;
    show('failed');
    announce(ui.msg.textContent);
  }

  /* ── Locks ── */
  function setLocks(l) {
    locks = l;
    saveServices();
    paintLocks();
    restart();
  }
  // New films for the strip. Drops whatever was on its way for the old ones.
  function restart() {
    var run = ++visit;
    halt();
    next = landed = offer = null;
    queued = false;
    skeleton();
    show('loading');
    poolFor(locks).then(function (p) {
      if (run !== visit) return;
      pool = p;
      if (!p.films.length) { nothing(); return; }
      idleStrip();
      show('ready');
      // Two more pages from deeper in the list before choosing, or the first pick is always a blockbuster.
      var deeper = Promise.all([grow(p), grow(p)]);
      ahead(Promise.race([deeper, wait(1500)]).then(function () { return run === visit ? prepare() : null; }));
      if (queued) spin();
    }, function () { if (run === visit) fail(); });
  }

  /* ── The options of a lock, shown over the gate ── */
  function chip(attr, on, html, extra) {
    return '<button type="button" class="fx-chip' + (extra || '') + '" ' + attr + ' aria-pressed="' + !!on + '">' + html + '</button>';
  }
  function showTray(key) {
    if (view === 'spinning') return;
    if (openTray) { var same = openTray === key; closeTray(true); if (same || view === 'spinning') return; }
    openTray = key;
    allServices = false;
    trayBefore = JSON.stringify(locks);
    ui.tray.setAttribute('aria-label', t('roul.a.' + key, { value: '' }).replace(/[\s:：]+$/, ''));
    ui.tray.hidden = false;
    paintLocks();
    if (key === 'services') { trayServices(true); return; }
    var html = '';
    if (key === 'mood') html = [null].concat(MOOD_IDS).map(function (id) { return chip('data-mood="' + (id || '') + '"', locks.mood === id, esc(t('roul.mood.' + (id || 'any')))); }).join('');
    if (key === 'time') html = [0].concat(TIMES).map(function (n) { return chip('data-time="' + n + '"', locks.time === n, esc(t('roul.time.' + (n || 'any')))); }).join('');
    if (key === 'type') html = TYPES.map(function (id) { return chip('data-type="' + id + '"', locks.type === id, esc(t('roul.type.' + id))); }).join('');
    ui.tray.innerHTML = '<div class="roul-opts">' + html + '</div>';
    focusOption();
  }
  function focusOption() {
    setTimeout(function () {                      // FFLayers keeps a closed layer inert until it has seen it open
      var el = openTray && (ui.tray.querySelector('[aria-pressed="true"]') || ui.tray.querySelector('button'));
      if (el) el.focus({ preventScroll: true });
    });
  }
  // keepFocus: the visitor has moved on to another control
  function closeTray(keepFocus) {
    if (!openTray) return;
    var key = openTray, changed = trayBefore !== JSON.stringify(locks);
    openTray = null;
    ui.tray.hidden = true;
    ui.tray.textContent = '';
    paintLocks();
    if (!keepFocus) ui.locks.querySelector('[data-lock="' + key + '"]').focus({ preventScroll: true });
    if (changed) setLocks(locks);
  }

  function chosen(id) { return locks.services.some(function (s) { return s.id === id; }); }
  function serviceChip(s) {
    return chip('data-service="' + s.id + '"', chosen(s.id), (s.logo ? '<img src="' + IMG + 'w92' + esc(s.logo) + '" alt="" width="24" height="24" loading="lazy" decoding="async">' : '') + '<span>' + esc(s.name) + '</span>', ' roul-svc');
  }
  function trayServices(first) {
    var run = visit;
    if (first) ui.tray.innerHTML = '<div class="roul-opts" aria-hidden="true">' + [0, 1, 2, 3, 4, 5, 6, 7].map(function () { return '<span class="roul-wait fx-skel"></span>'; }).join('') + '</div>';
    loadServices().then(function (d) {
      if (run !== visit || openTray !== 'services') return;
      if (!d.list.length) { ui.tray.innerHTML = '<p class="roul-tray-note">' + esc(t('roul.svc.none')) + '</p><div class="roul-opts">' + doneButton() + '</div>'; focusOption(); return; }
      var top = d.list.slice(0, 8), rest = d.list.slice(8);
      // Whatever is chosen is always in sight, also from another country's list.
      locks.services.forEach(function (s) { if (!top.some(function (x) { return x.id === s.id; })) top.push(s); });
      ui.tray.innerHTML = '<p class="roul-tray-note">' + esc(t('roul.svc.in', { region: countryName(d.region) })) + '</p>' +
        '<div class="roul-opts">' + chip('data-service="0"', !locks.services.length, esc(t('roul.svc.any'))) + top.map(serviceChip).join('') +
        (rest.length ? '<button type="button" class="fx-chip" data-more aria-expanded="false">' + esc(t('roul.svc.more')) + icon('down', 16) + '</button>' : '') + '</div>' +
        '<div class="roul-rest" hidden></div>' +
        '<div class="roul-tray-foot"><span class="roul-credit">' + esc(t('roul.credit')) + '</span>' + doneButton() + '</div>';
      if (first) focusOption();
    }, function () {
      if (run !== visit || openTray !== 'services') return;
      ui.tray.innerHTML = '<p class="roul-tray-note">' + esc(t('roul.svc.fail')) + '</p><div class="roul-opts"><button type="button" class="fx-btn" data-again>' + esc(t('roul.retry')) + '</button>' + doneButton() + '</div>';
      focusOption();
    });
  }
  function doneButton() { return '<button type="button" class="fx-btn roul-done" data-done>' + esc(t('roul.svc.done')) + '</button>'; }

  function moreServices(btn) {
    var box = ui.tray.querySelector('.roul-rest');
    allServices = !allServices;
    btn.setAttribute('aria-expanded', allServices);
    box.hidden = !allServices;
    if (!allServices || box.firstChild) return;
    loadServices().then(function (d) {
      if (!box.isConnected) return;
      var rest = d.list.slice(8);
      box.innerHTML = (rest.length > 16 ? '<input class="fx-field" type="search" autocomplete="off" enterkeyhint="search" aria-label="' + esc(t('roul.svc.find')) + '" placeholder="' + esc(t('roul.svc.find')) + '">' : '') +
        '<div class="roul-opts">' + rest.map(serviceChip).join('') + '</div><p class="roul-tray-note" role="status"></p>';
      var field = box.querySelector('input'), note = box.querySelector('p');
      if (field) field.addEventListener('input', function () {
        var q = field.value.trim().toLowerCase(), any = false;
        box.querySelectorAll('.roul-svc').forEach(function (b) {
          var ok = b.textContent.toLowerCase().indexOf(q) >= 0;
          b.hidden = !ok;
          any = any || ok;
        });
        note.textContent = any ? '' : t('roul.svc.noMatch', { name: field.value.trim() });
      });
      var y = btn.offsetTop - 8;                  // the list starts where the visitor is looking
      ui.tray.scrollTo({ top: y, behavior: still.matches ? 'auto' : 'smooth' });
    });
  }

  function toggleService(id) {
    loadServices().then(function (d) {
      var s = locks.services.concat(d.list).filter(function (x) { return x.id === id; })[0];
      locks.services = !id ? [] : chosen(id) ? locks.services.filter(function (x) { return x.id !== id; }) : locks.services.concat({ id: s.id, name: s.name, logo: s.logo });
      ui.tray.querySelectorAll('[data-service]').forEach(function (b) {
        var n = Number(b.dataset.service);
        b.setAttribute('aria-pressed', n ? chosen(n) : !locks.services.length);
      });
      paintLocks();
    });
  }

  function trayClick(e) {
    var b = e.target.closest('button'), d = b && b.dataset;
    if (!b) return;
    if ('mood' in d) locks.mood = d.mood || null;
    else if ('time' in d) locks.time = Number(d.time);
    else if ('type' in d) { locks.type = d.type; typeChosen = true; }
    else if ('service' in d) { toggleService(Number(d.service)); return; }
    else if ('more' in d) { moreServices(b); return; }
    else if ('again' in d) { trayServices(true); return; }
    closeTray();
  }

  /* ── Drawing ── */
  function build() {
    var el = document.createElement('div');
    el.id = 'rouletteOverlay';
    el.className = 'fx-layer roul';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'roulTitle');
    el.innerHTML =
      '<div class="fx-box roul-box">' +
        '<div class="fx-box-head"><h2 class="fx-d" id="roulTitle"></h2><button type="button" class="fx-icbtn" data-do="close">' + icon('close', 22) + '</button></div>' +
        '<div class="fx-scroll roul-main">' +
          '<div class="roul-locks" role="group">' + ['mood', 'time', 'services', 'type'].map(function (key) {
            return '<button type="button" class="fx-chip roul-lock" data-lock="' + key + '" aria-controls="roulTray"><span></span>' + icon('down', 16) + '</button>';
          }).join('') + '</div>' +
          '<div class="roul-stage">' +
            '<div class="roul-gate" aria-hidden="true"><div class="roul-track"></div><i class="roul-shade"></i><i class="roul-shade roul-shade--end"></i><i class="roul-shade roul-shade--lid"></i><i class="roul-frame"></i></div>' +
            '<div class="roul-out">' +
              '<div class="roul-text"></div>' +
              '<button type="button" class="fx-icbtn roul-save" data-do="save" hidden>' + icon('save', 22) + '</button>' +
              '<div class="roul-acts">' +
                '<button type="button" class="fx-btn" data-do="over" hidden></button>' +
                '<button type="button" class="fx-btn" data-do="spin" data-autofocus></button>' +
                '<button type="button" class="fx-btn fx-btn--main" data-do="main" hidden></button>' +
              '</div>' +
            '</div>' +
            '<div class="roul-tray" id="roulTray" role="group" hidden></div>' +
          '</div>' +
        '</div>' +
        '<p class="fx-vh" role="status"></p>' +
      '</div>';
    document.body.appendChild(el);
    function q(s) { return el.querySelector(s); }
    ui = {
      el: el, title: q('h2'), close: q('[data-do="close"]'), locks: q('.roul-locks'), gate: q('.roul-gate'), track: q('.roul-track'),
      out: q('.roul-out'), text: q('.roul-text'), save: q('.roul-save'), over: q('[data-do="over"]'), spin: q('[data-do="spin"]'), main: q('[data-do="main"]'), tray: q('.roul-tray'), live: q('[role="status"]')
    };
    el.addEventListener('click', function (e) {
      if (e.target === el) { close(); return; }
      if (ui.tray.contains(e.target)) { trayClick(e); return; }
      var lock = e.target.closest('[data-lock]'), btn = e.target.closest('[data-do]'), act = btn && btn.dataset.do;
      if (lock) { showTray(lock.dataset.lock); return; }
      if (act === 'close') close();
      else if (act === 'spin') spin();
      else if (act === 'save') { if (landed) window.FFWatchlist.toggle(landed.film.id, landed.film.type); }
      else if (act === 'over') startOver();
      else if (act === 'main' && e.detail < 2) {   // the film can land under the second click of a double one on Spin
        if (view === 'landed') see(); else if (view === 'failed') restart(); else drop();
      } else if (view === 'landed' && e.target.closest('.roul-tile.is-hit')) see();
      else if (openTray) closeTray(true);         // a tap beside the options
    });
    if (window.FFWatchlist) FFWatchlist.onChange(paintSave);
    guard(el);
  }

  function isOpen() { return !!ui && ui.el.classList.contains('open'); }

  function paintLocks() {
    ui.locks.querySelectorAll('button').forEach(function (b) {
      var key = b.dataset.lock, name = lockName(key, locks);
      var full = key === 'services' && locks.services.length ? listOf(locks.services.map(function (s) { return s.name; })) : name;
      b.firstChild.textContent = name;
      b.classList.toggle('is-set', active().indexOf(key) >= 0);
      b.setAttribute('aria-expanded', openTray === key);
      b.setAttribute('aria-label', t('roul.a.' + key, { value: full }));
    });
  }

  function say(text) { if (ui.msg) ui.msg.textContent = text; }
  function announce(text) { ui.live.textContent = ''; setTimeout(function () { if (ui && isOpen()) ui.live.textContent = text; }, 60); }

  function button(el, text) { el.hidden = !text; if (text) el.textContent = text; }

  // One place decides what every state shows. The main (amber) button is the only one of its view.
  function show(state) {
    var kept = ui.out.contains(document.activeElement) ? document.activeElement : null;
    view = state;
    ui.el.dataset.view = state;
    ui.gate.classList.toggle('is-landed', state === 'landed');
    ui.msg = null;
    if (state === 'landed') paintResult();
    else {
      var words = '';
      if (state === 'ready' || state === 'loading') words = t('roul.hint');
      if (state === 'failed') words = t('roul.fail');
      if (state === 'spent') words = t('roul.spent');
      if (state === 'empty') words = t('roul.empty', { locks: active().concat(locks.type === 'both' ? [] : ['type']).map(function (k) { return lockName(k, locks); }).join(/^zh/.test(lang()) ? '、' : /^ar/.test(lang()) ? '، ' : ', ') });
      if ((state === 'empty' || state === 'spent') && offer && offer !== 'type') words += (/^zh/.test(lang()) ? '' : ' ') + t('roul.emptyTip', { lock: lockName(offer, locks) });
      ui.text.innerHTML = '<p class="roul-msg"></p>';
      ui.msg = ui.text.firstChild;
      say(words);
      paintSave();
    }
    var again = state === 'spinning' || state === 'landed';
    var dead = state === 'empty' || state === 'spent' || state === 'failed';
    button(ui.spin, dead ? '' : t(again ? 'roul.again' : 'roul.spin'));
    ui.spin.classList.toggle('fx-btn--main', !again);
    ui.spin.setAttribute('aria-disabled', state === 'spinning');
    ui.locks.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-disabled', state === 'spinning'); });
    button(ui.over, state === 'spent' && pool.films.some(function (f) { return had[keyOf(f)] && !rated(f); }) ? t('roul.restart') : '');
    button(ui.main, state === 'landed' ? t(landed.film.type === 'tv' ? 'roul.seeTv' : 'roul.see') :
      state === 'spinning' ? ui.main.textContent || t('roul.see') :
      state === 'failed' ? t('roul.retry') :
      dead && offer ? t(offer === 'type' ? 'roul.dropType' : 'roul.drop', { lock: offer === 'type' ? '' : lockName(offer, locks) }) : '');
    ui.main.setAttribute('aria-disabled', state === 'spinning');
    // The button that had focus is gone: its replacement takes it.
    if (kept && !kept.getClientRects().length) [ui.main, ui.over, ui.spin].some(function (b) { if (b.hidden) return false; b.focus({ preventScroll: true }); return true; });
  }

  function paintResult() {
    var f = landed.film, d = landed.d, min = d ? runtimeOf(f, d) : 0, on = pool.locks.services.length && d ? included(pool, d) : [];
    var own = f.overview || /^en/.test(lang()), plot = firstSentence(f.overview || (d && d.overview));   // no plot in this language: the English one
    var facts = [];
    if (f.type === 'tv') facts.push('<span class="fx-word">' + esc(t('roul.tv')) + '</span>');
    if (f.year) facts.push('<span>' + esc(f.year) + '</span>');
    if (min) facts.push('<span>' + esc(FFScore.runtime(min, locale())) + '</span>');
    if (landed.score) facts.push('<b' + (landed.score >= 8 ? ' class="fx-top"' : '') + '><span class="fx-vh">' + esc(t('roul.score')) + ' </span>' + FFScore.num(landed.score, locale()) + '</b>');
    ui.text.innerHTML = '<h3 class="fx-d roul-name' + (f.title.length > 28 ? ' is-long' : '') + '"><bdi>' + esc(f.title) + '</bdi></h3>' +
      '<div class="fx-facts">' + facts.join('') + '</div>' +
      (plot ? '<p class="roul-plot"' + (own ? '' : ' lang="en" dir="ltr"') + '>' + esc(plot) + '</p>' : '') +
      (on.length ? '<p class="roul-on">' + on.slice(0, 3).map(function (s) { return s.logo ? '<img src="' + IMG + 'w92' + esc(s.logo) + '" alt="" width="20" height="20">' : ''; }).join('') +
        '<span>' + esc(t('roul.on', { service: listOf(on.slice(0, 3).map(function (s) { return s.name; })) })) + '</span><span class="roul-credit">' + esc(t('roul.credit')) + '</span></p>' : '');
    paintSave();
  }
  function paintSave() {
    if (!ui) return;
    ui.save.hidden = view !== 'landed' || !window.FFWatchlist;
    if (!ui.save.hidden) ui.save.setAttribute('aria-pressed', FFWatchlist.has(landed.film.id, landed.film.type));
  }

  /* ── Open, close ── */
  function see() {
    var f = landed && landed.film, opts = o, out = {};
    if (!f) return;
    Object.keys(f).forEach(function (k) { if (k !== 'cached') out[k] = f[k]; });
    if (!out.overview && landed.d) out.overview = landed.d.overview || '';
    close();
    if (opts.onOpen) opts.onOpen(out);
  }

  function open(options) {
    if (isOpen()) return;
    o = options;
    if (!ui) build();
    if (!typeChosen) locks.type = val(o.tab) === 'tv' ? 'tv' : 'movie';
    begin();
    ui.el.classList.add('open');
    if (!managed) hold();
  }
  function begin() {
    ui.title.textContent = t('roul.title');
    ui.close.setAttribute('aria-label', t('roul.close'));
    ui.save.setAttribute('aria-label', t('roul.save'));
    ui.save.title = t('roul.save');
    ui.locks.setAttribute('aria-label', t('roul.locks'));
    ui.live.textContent = '';
    ui.tray.hidden = true;
    openTray = null;
    paintLocks();
    restart();
  }

  function close() {
    if (!isOpen()) return;
    ui.el.classList.remove('open');
    closed();
  }
  // Also runs when the page takes .open away itself (Classic's logo does).
  function closed() {
    if (view === 'closed') return;
    visit++;
    view = ui.el.dataset.view = 'closed';
    halt();
    next = landed = null;
    ui.live.textContent = '';
    if (openTray) { openTray = null; ui.tray.hidden = true; saveServices(); }
    if (!managed) release();
  }

  /* ── Esc, Back, focus and scroll lock: FFLayers does it. Without it, the basics. ── */
  var managed = false, opener = null;
  function guard(el) {
    new MutationObserver(function () { if (!isOpen()) closed(); }).observe(el, { attributes: true, attributeFilter: ['class'] });
    // A first visit's language can arrive after the dialog is open: begin again, in that language.
    var was = document.documentElement.lang;
    new MutationObserver(function () {
      var now = document.documentElement.lang, same = now === was;
      was = now;
      if (!same && isOpen()) begin();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    if (window.FFLayers) {
      managed = true;
      FFLayers.watch(el, { id: 'roulette', close: close });
      FFLayers.watch(ui.tray, { id: 'rouletteTray', close: function () { closeTray(); }, open: function (x) { return !x.hidden && isOpen(); }, dialog: false, lock: false, history: false });
      return;
    }
    document.addEventListener('keydown', function (e) {
      if (!isOpen()) return;
      if (e.key === 'Escape') { e.stopPropagation(); if (openTray) closeTray(); else close(); return; }
      if (e.key !== 'Tab') return;
      var list = [].filter.call(el.querySelectorAll('button, input'), function (x) { return x.getClientRects().length; });
      var edge = e.shiftKey ? list[0] : list[list.length - 1];
      if (document.activeElement !== edge && el.contains(document.activeElement)) return;
      e.preventDefault();
      (e.shiftKey ? list[list.length - 1] : list[0]).focus();
    }, true);
  }
  function hold() {
    opener = document.activeElement;
    document.documentElement.classList.add('fx-locked');
    ui.spin.focus({ preventScroll: true });
  }
  function release() {
    document.documentElement.classList.remove('fx-locked');
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  window.FFRoulette = { open: open, close: close };
})();
