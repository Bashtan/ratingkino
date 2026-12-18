/* ═══════════════════════════════════════
   Tonight's Three — SHARED by / (Classic) and /cinematic/.

   One Safe Bet, one Surprise, one Comfort Pick, from POST /api/tonight (the rules are in
   functions/_lib/tonight.js). The picks stay the same all evening unless the visitor asks for
   three others. Films they've already rated are skipped.

   Each film is a pane with its still behind it. The pane is a .ff3-card button that opens the
   film; the bookmark lies over it as a sibling, because a button can't hold a button.

   window.FFTonight.mount(host, options) → { load, refresh, relabel, shownIds }
   options: t(key, vars) · lang() TMDB locale · onOpen(row, element) · onPersonal(bool) ·
            onEmpty() no picks to show · genreId(name) optional, for a page that knows its
            genre names in the current language · actions optional, an element (the page's
            heading row) that takes the "Show me three others" button · onSaved(row, saved)
            optional, for a page that confirms a saved film its own way

   Needs FFStore, FFWatchlist, FFScore and FFTitles. Styles: /assets/ff-ui.css, /assets/tonight.css.
   Loaded synchronously in <head> by both documents as ?v=<8-char content hash>.
   After editing run: node tools/hash-assets.mjs
   ═══════════════════════════════════════ */
(function () {
  'use strict';
  var ROLES = ['safe', 'surprise', 'comfort'];
  var TASTE_KEY = 'rk_taste_v1', TASTE_MIN = 3;   // Classic's rule for "we know your taste"
  var SHUFFLE_KEY = 'ff_t3_shuffle';
  var IMG = 'https://image.tmdb.org/t/p/';
  var IDS = { Action: 28, Adventure: 12, Animation: 16, Comedy: 35, Crime: 80, Drama: 18, Family: 10751, Fantasy: 14, History: 36, Horror: 27, Music: 10402, Mystery: 9648, Romance: 10749, 'Science Fiction': 878, Thriller: 53, War: 10752, Western: 37 };
  var TIMEOUT_MS = 20000;   // a first visit of the day picks the films while we wait
  var HOLD_MS = 1200;       // how long new panes wait for their translation and stills before showing anyway
  var FADE_MS = 360;        // a little over --ff-slow
  var LONG_TITLE = 22;      // characters; longer titles are set smaller
  var BOOKMARK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12v16.500l-6-4.500-6 4.500z"/></svg>';

  // A phone's pane shows less than half of a still's width. Where its middle would cut a face, look here
  // instead: the first five letters of the still's path, then the place from the left in percent.
  // Made by tools/vibe/tonight-focus.mjs; a still that isn't listed shows its middle.
  var FOCUS = {};
  (
    '1Onam82 1e0KD94 26O2J33 32V4u73 3NfM039 3RFmT79 3czpq81 3zCPI33 4Bb1k83 4DUoP21 4W6RY99 4kix616 5bN0640 5uf2K98 620hn78 6WRrG30 6aRuA82 6cwkM05 6gI1d24 ' +
    '6n53U65 6qgSK42 73aKT17 7Wev994 7j1UK21 87wqe18 8AqWE60 8IGO880 8sNiA76 9BBTo14 9UAKA20 9iz9N80 aH63T86 aOzTr13 aqrDU94 b3tos81 bBVLX84 bVGHS80 ' +
    'bXdCp45 c7VbR91 cWczN85 caKZW83 cbuX479 ch3lD15 d84M621 dcyPj21 eCyna76 en97163 f3ATw85 f9F4m18 fAccm57 fEzY132 fRGxZ77 fUmbO81 gOgBp90 gXWzB83 ' +
    'gZbcm80 gfTIQ83 gxfvt39 hCJFW87 hND7x84 hTc5577 hUn1341 hiKmp77 hiazL72 i1oWU68 iSskY10 ithoU81 jB5zH90 jOGRt81 jehzP87 jvnKe85 jwBs456 jwt1589 ' +
    'kEA3i71 lBDOP39 lTyik64 lpTXH85 lvOLi91 mufF171 nJSPk83 nOmIM05 nv0Wu16 oG9dc76 oJdr023 oiPUc05 otugS82 pTwF958 pgG6t27 qQz3D85 qc9zR36 qqHQs01 ' +
    'qrAwM81 rHJX924 rIrDw76 rTVUx85 rbZvG02 rfkIe69 rj58W35 rwf5S83 s8yph78 sGEqH91 sZhY088 sqkSV14 sv2Vn99 tOkSe00 u5IhD00 uI22J75 uLtVb73 uOLcJ58 ' +
    'uU1Mt99 uyYwh22 vr4HG93 vyrCn80 wFN8l12 wJD1V69 wxY5617 xLzkW44 y5tad76 yDouu77 zeoaH97 zh6Id85 zoVeI85 zoz4v64 zqkmT74'
  ).split(' ').forEach(function (f) { FOCUS[f.slice(0, 5)] = f.slice(5); });

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function stored(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function rated(id) { return window.FFStore.reviewsFor(id, 'movie').length > 0; }
  function isSaved(id) { return !!window.FFWatchlist && window.FFWatchlist.has(id, 'movie'); }
  function element(tag, cls) { var el = document.createElement(tag); el.className = cls; return el; }
  // Resolves when p does, or after ms if p is slow.
  function within(ms, p) { return Promise.race([p, new Promise(function (r) { setTimeout(r, ms); })]); }
  // One line, not the whole plot: its first sentence. A word of three letters or more has to
  // come before the full stop, so "Mr. Bennet" and "6. Juni" don't end it.
  function firstSentence(text) {
    text = text.trim();      // Chinese texts on TMDB begin with two full-width spaces
    var m = /^[\s\S]{30,170}?(?:[。！？]|[^\s.]{3}[.!?؟…](?=\s|$))/.exec(text);
    return m ? m[0] : text;
  }

  // So that a screen reader reads English as English on a page in another language
  function markEnglish(el, yes) { if (yes) el.lang = 'en'; else el.removeAttribute('lang'); }
  // An English title or service on the Arabic page keeps its own direction: "Monsters, Inc." not ".Monsters, Inc"
  function isolated(text) { return document.documentElement.dir === 'rtl' && text ? '\u2068' + text + '\u2069' : text; }

  function mount(host, options) {
    var t = options.t, sets = null, day = '', offset = 0, shown = [], pending = null;
    var local = {};                     // the translations that arrived, by language and film
    var run = 0, painted = '';          // the newest repaint wins; what is on screen already isn't drawn again

    var stage = element('div', 'ff3-stage');
    var foot = element('div', 'ff3-foot');
    var credit = element('span', 'ff3-credit');
    var shuffle = element('button', 'fx-link ff3-shuffle ff3-wait');
    var live = element('p', 'fx-vh');
    shuffle.type = 'button';
    live.setAttribute('role', 'status');
    foot.appendChild(credit);
    (options.actions || foot).appendChild(shuffle);
    // The button holds its place from the start, so the heading row doesn't move when the films arrive.
    shuffle.textContent = t('t3.shuffle');

    // The visitor's two strongest genres, once there's enough to go on.
    function taste() {
      var p = stored(TASTE_KEY, {});
      if (!p.genres || (p.total || 0) < TASTE_MIN) return [];
      return Object.keys(p.genres).sort(function (a, b) { return p.genres[b] - p.genres[a]; })
        .map(function (name) { return Number((options.genreId && options.genreId(name)) || IDS[name]); })
        .filter(function (id) { return Object.keys(IDS).some(function (k) { return IDS[k] === id; }); })
        .slice(0, 2);
    }

    function wordsKey(m) { return options.lang() + ':' + m.id; }
    function titleOf(m) { return (local[wordsKey(m)] || {}).title || m.title; }
    function whyOf(m) { return (local[wordsKey(m)] || {}).why || m.why || ''; }
    // A title that is the same in English may be this language's own ("Inception" in Norwegian, "Parasite" in French).
    // It isn't when there is no plot in this language either, or when the language doesn't use these letters.
    function englishTitle(m) {
      var d = local[wordsKey(m)], lang = options.lang() || 'en';
      return !/^en/.test(lang) && (!d || (d.same && (!d.why || (/^(uk|zh|ar)/.test(lang) && /[a-z]/i.test(d.title)))));
    }
    function englishWhy(m) { return !/^en/.test(options.lang() || 'en') && !(local[wordsKey(m)] || {}).why; }

    // The index is in English: another language gets the title and plot from TMDB (assets/titles.js).
    function translate(films) {
      var lang = options.lang();
      if (!lang || /^en/.test(lang) || !window.FFTitles) return Promise.resolve();
      var rows = films.map(function (m) { return { id: m.id, type: 'movie', title: m.title }; });
      return window.FFTitles.localize(rows, lang, { wait: TIMEOUT_MS }).then(function () {
        films.forEach(function (m) {
          var d = window.FFTitles.info('movie', m.id, lang);
          if (d) local[lang + ':' + m.id] = { title: d.title, same: d.title === d.title_en, why: d.overview && firstSentence(d.overview) };
        });
      });
    }

    function img(cls, small, large, path, sizes) {
      var x = FOCUS[path.slice(1, 6)];
      return '<img class="ff3-still' + cls + '"' + (x ? ' style="--ff3-x:' + x + '%"' : '') + ' src="' + IMG + 'w' + small + esc(path) + '" srcset="' + IMG + 'w' + small + esc(path) + ' ' + small + 'w, ' + IMG + 'w' + large + esc(path) + ' ' + large + 'w" sizes="' + sizes + '" alt="" decoding="async">';
    }
    // sizes: the panes crop the sides off, so a still is drawn wider than its pane. Phones are told a
    // little less than the truth, which keeps most of them on the 50 KB file.
    function still(m) {
      var path = m.backdrop || m.backdrop_path;
      return path ? img('', 780, 1280, path, '(max-width: 600px) 390px, 700px') : poster(m);
    }
    function poster(m) {
      return m.poster_path ? img(' ff3-still--poster', 500, 780, m.poster_path, '(max-width: 860px) 82vw, 33vw') : '';
    }

    function pane(role, m) {
      var score = Number(m.vote_average || 0).toFixed(1);
      var facts = [(m.release_date || '').slice(0, 4), m.runtime ? FFScore.runtime(m.runtime, options.lang()) : ''].filter(Boolean)
        .map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') +
        (Number(score) ? '<b' + (Number(score) >= 8 ? ' class="fx-top"' : '') + '>' + FFScore.num(score, options.lang()) + '</b>' : '');
      return '<div class="ff3-pane">' +
        '<button class="ff3-card ff3-' + role + '" type="button" data-id="' + m.id + '">' + still(m) +
          '<span class="ff3-role">' + esc(t('t3.' + role)) + '</span>' +
          '<span class="ff3-body">' +
            '<span class="ff3-title fx-d"></span>' +
            '<span class="ff3-facts fx-facts">' + facts + '</span>' +
            '<span class="ff3-why"></span>' +
            (m.stream ? '<span class="ff3-stream">' + esc(t('t3.on', { service: isolated(m.stream.name) })) + '</span>' : '') +
          '</span></button>' +
        '<button class="ff3-save fx-icbtn" type="button" data-save="' + m.id + '">' + BOOKMARK + '</button></div>';
    }

    // The words that depend on the translation, and the bookmarks. Runs again when either changes.
    function dress(root) {
      root.querySelectorAll('.ff3-card').forEach(function (card) {
        var m = film(card.dataset.id), title = card.querySelector('.ff3-title'), why = card.querySelector('.ff3-why');
        if (!m) return;
        title.textContent = isolated(titleOf(m));
        markEnglish(title, englishTitle(m));
        title.classList.toggle('is-long', titleOf(m).length > LONG_TITLE);
        why.textContent = isolated(whyOf(m));
        markEnglish(why, englishWhy(m));
        why.hidden = !whyOf(m);
      });
      dressSaves(root);
    }
    function dressSaves(root) {
      root.querySelectorAll('.ff3-save').forEach(function (btn) {
        var m = film(btn.dataset.save), on = isSaved(btn.dataset.save);
        btn.classList.toggle('is-on', on);
        if (m) btn.setAttribute('aria-label', t(on ? 'cin.wlRemoveTitle' : 'cin.wlAddTitle', { title: titleOf(m) }));
      });
    }

    // No still, or one that won't load: the poster. No poster either: a plain card, the title does the work.
    // Resolves once the pane has its final picture.
    function settle(card) {
      return new Promise(function (done) {
        var el = card.querySelector('.ff3-still');
        function plain() {
          if (el) el.remove();
          card.classList.add('ff3-plain');
          done();
        }
        function watch() {
          if (!el) { plain(); return; }
          function ready() { el.classList.add('is-in'); done(); }
          el.onload = function () { (el.decode ? el.decode() : Promise.resolve()).then(ready, ready); };
          el.onerror = function () {
            var next = el.classList.contains('ff3-still--poster') ? '' : poster(film(card.dataset.id) || {});
            if (!next) { plain(); return; }
            el.insertAdjacentHTML('beforebegin', next);
            el.remove();
            el = card.querySelector('.ff3-still');
            watch();
          };
        }
        watch();
      });
    }

    // Any film of today's, also one that has just left the screen.
    function film(id) {
      var hit = null;
      (sets || []).forEach(function (s) { ROLES.forEach(function (r) { if (String(s[r].id) === String(id)) hit = s[r]; }); });
      return hit;
    }

    function choose() {
      return ROLES.map(function (role) {
        var all = sets.map(function (s) { return s[role]; });
        var fresh = all.filter(function (m) { return !rated(m.id); });
        var list = fresh.length ? fresh : all;
        return { role: role, m: list[offset % list.length] };
      });
    }

    function build() {
      if (stage.parentNode === host) return;
      host.textContent = '';
      host.appendChild(stage);
      host.appendChild(foot);
      host.appendChild(live);
    }

    function skeleton() {
      build();
      painted = '';
      run += 1;
      shuffle.hidden = false;
      shuffle.classList.add('ff3-wait');
      credit.textContent = '';
      stage.setAttribute('aria-busy', 'true');
      stage.innerHTML = '<div class="ff3-cards" aria-hidden="true">' + ROLES.map(function () { return '<div class="ff3-pane fx-skel"></div>'; }).join('') + '</div>';
    }

    // Puts `cards` in place of what is there; `fade` lays them over it and fades them in.
    function swap(cards, fade) {
      while (stage.children.length > 1) stage.removeChild(stage.firstChild);
      var old = stage.firstChild, spot = -1;
      if (old && old.contains(document.activeElement)) spot = [].indexOf.call(old.querySelectorAll('button'), document.activeElement);
      if (old && fade && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        old.inert = true;
        old.setAttribute('aria-hidden', 'true');
        cards.classList.add('is-new');
        stage.appendChild(cards);
        void cards.offsetWidth;          // the fade needs a starting point
        cards.classList.remove('is-new');
        setTimeout(function () { old.remove(); }, FADE_MS);
      } else {
        stage.textContent = '';
        stage.appendChild(cards);
      }
      // Someone on the second film's bookmark stays on the second film's bookmark.
      var next = spot < 0 ? null : cards.querySelectorAll('button')[spot];
      if (next) next.focus({ preventScroll: true });
    }

    function paint(asked) {
      shown = choose();
      var key = options.lang() + '|' + shown.map(function (p) { return p.m.id; }).join();
      if (key === painted) return;
      painted = key;
      var mine = run += 1;
      if (asked) stage.setAttribute('aria-busy', 'true');     // the old three dim at once: the press was felt
      var cards = element('div', 'ff3-cards');
      cards.innerHTML = shown.map(function (p) { return pane(p.role, p.m); }).join('');
      var stills = [].map.call(cards.querySelectorAll('.ff3-card'), settle);
      var said = translate(shown.map(function (p) { return p.m; }));
      said.then(function () { if (mine === run) dress(cards); });     // also when it comes after the wait is over
      // "Three others" arrive finished. The first three don't wait for pictures, only for their own language.
      within(HOLD_MS, asked ? Promise.all(stills.concat(said)) : said).then(function () {
        if (mine !== run) return;
        dress(cards);
        stage.removeAttribute('aria-busy');
        swap(cards, asked);
        credit.textContent = shown.some(function (p) { return p.m.stream; }) ? t('t3.credit') : '';
        shuffle.textContent = t('t3.shuffle');
        shuffle.classList.remove('ff3-wait');
        shuffle.hidden = sets.length < 2;
        if (asked) live.textContent = shown.map(function (p) { return t('t3.' + p.role) + ': ' + titleOf(p.m); }).join('. ');
      });
    }

    shuffle.addEventListener('click', function () {
      if (!sets) return;
      offset += 1;
      try { localStorage.setItem(SHUFFLE_KEY, JSON.stringify({ day: day, n: offset })); } catch (err) { /* blocked: it just won't survive a reload */ }
      paint(true);
    });

    stage.addEventListener('click', function (e) {
      var save = e.target.closest('.ff3-save'), card = e.target.closest('.ff3-card');
      var m = film(save ? save.dataset.save : card && card.dataset.id);
      if (!m) return;
      if (!save) { options.onOpen(m, card); return; }
      if (!window.FFWatchlist) return;
      var on = window.FFWatchlist.toggle(m.id, 'movie');     // the listener below repaints every bookmark
      if (options.onSaved) options.onSaved(m, on);
      else live.textContent = t(on ? 'cin.wlAdded' : 'cin.wlRemoved', { title: titleOf(m) });
    });
    // Also a change made in the film's details, the drawer, another tab or another device.
    if (window.FFWatchlist) window.FFWatchlist.onChange(function () { dressSaves(stage); });

    function load() {
      var now = today();
      if (sets && day === now) { paint(); return Promise.resolve(); }
      if (pending) return pending;
      skeleton();
      var ctl = new AbortController();
      var timer = setTimeout(function () { ctl.abort(); }, TIMEOUT_MS);
      pending = fetch('/api/tonight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ genres: taste(), day: now }),
        signal: ctl.signal,
      }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (d) {
        clearTimeout(timer);
        pending = null;
        if (!d || !d.sets || !d.sets.length) {
          sets = null;
          shown = [];
          host.textContent = '';
          shuffle.hidden = true;
          if (options.onEmpty) options.onEmpty();
          return;
        }
        sets = d.sets;
        day = now;
        var saved = stored(SHUFFLE_KEY, {});
        offset = saved.day === day ? saved.n || 0 : 0;
        if (options.onPersonal) options.onPersonal(!!d.personal);
        paint();
      });
      return pending;
    }

    return {
      load: load,
      refresh: function () { sets = null; return load(); },   // the visitor's taste just changed
      relabel: function () {                                  // the page's language just changed
        shuffle.textContent = t('t3.shuffle');
        painted = '';
        if (sets) paint();
      },
      shownIds: function () { return shown.map(function (p) { return p.m.id; }); },
    };
  }

  window.FFTonight = { mount: mount };
})();
