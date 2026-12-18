/* ═══════════════════════════════════════
   The hero's film stills and example searches, SHARED by / (Classic) and /cinematic/.

   Each example line shows over a still of the film it describes, with a caption that says
   which film it finds. Layout, scrims and the expected markup: hero.css.

   window.FFHero.mount(options) → { current, relabel, pause, resume, setTab }
     root      the .fx-hero section
     input     the search field · overlay: the element laid over it that shows the example
     t(key, vars) · lang() TMDB locale · tab() 'movie' | 'tv'
     onOpen({ type, id, title, year })  the caption was pressed
     reduced   optional: bool or fn. Default: the system's reduced-motion setting
   current()   the example showing now, { q, type, id, title, year }. Enter or "Find it" with an
               empty field searches its q
   relabel()   after a language change (also picks up a tab change)
   pause() / resume()  for anything this file can't see. It waits by itself while the field has
               focus or text, the hero is off screen, the tab is hidden or a layer is open.
   The visitor has a pause button of their own beside the year (WCAG 2.2.2). It holds for the
   visit, in both layouts: sessionStorage ff_hero_paused.

   "This line finds Inception" has to be true. The film lines were checked against
   /api/vibe-search, the TV lines (titles: TV search goes by title) against /api/title-search and
   /api/search. After changing one: node <scratch>/hero/check-lines.mjs, then look at the still in
   both layouts and on a phone. Titles are TMDB's; a language without one gets the English title.

   Also sets html.fx-scrolled once the page is scrolled more than 8px, for the header.

   Loaded in <head> by both documents as ?v=<8-char content hash>; defer is fine.
   After editing: node tools/hash-assets.mjs
   ═══════════════════════════════════════ */
(function () {
  'use strict';
  var IMG = 'https://image.tmdb.org/t/p/';
  var NARROW = '(max-width: 780px)';              // w780 up to here, else w1280
  var PHONE = '(max-width: 768px)';               // = hero.css: the headline under the still
  var PAUSED = 'ff_hero_paused';
  var EVERY = 7000;                               // a line stays this long
  var WARM = 3200;                                // the next still is fetched this long before its turn
  var FADE = 1400, OUT = 240;                     // = --fxh-fade in hero.css · old words out, new words in
  var GIVE_UP = 12000;                            // a still that takes longer is skipped

  // x: which part shows on a phone. y, yc: the height of the crop, left-aligned and centred.
  // lum: how bright the still may be under the words (hero.css).
  // phone, mid: a still or crop of its own on phones and in the centred layout on computers, where
  // the usual one would have the faces under the words. Not on Arabic phones: there the caption
  // stands at the left, clear of them.
  var EXAMPLES = {
    movie: [
      { id: 27205, year: 2010, q: 'hero.q1', img: '/gqby0RhyehP3uRrzmdyUZ0CgPPe.jpg', x: 57, y: 24, yc: 24, lum: 1,
        title: { en: 'Inception', es: 'Origen', zh: '盗梦空间', ar: 'استهلال', uk: 'Початок' } },
      { id: 639, year: 1989, q: 'hero.q2', img: '/vokTgBgS215r2cUv2JWEq3Pls9E.jpg', x: 84, y: 74, yc: 50, lum: 0.9,
        mid: { img: '/UW1qoR5kTNDwEurpZTXESbE4ip.jpg', x: 50, yc: 70 },
        title: { en: 'When Harry Met Sally…', es: 'Cuando Harry encontró a Sally', fr: 'Quand Harry rencontre Sally…', zh: '当哈利遇到莎莉', uk: 'Коли Гаррі зустрів Саллі', de: 'Harry und Sally', sv: 'När Harry träffade Sally…', no: 'Da han møtte henne' } },
      { id: 153, year: 2003, q: 'hero.q3', img: '/rNyd1KsZUUf8K4fk22FJ4MrLabV.jpg', x: 62, y: 30, yc: 32, lum: 1,
        title: { en: 'Lost in Translation', zh: '迷失东京', ar: 'ضائع في الترجمة', uk: 'Труднощі перекладу' } },
      { id: 8392, year: 1988, q: 'hero.q5', img: '/cpRLuwuGTvhgSc6pPJOHUclRXJn.jpg', x: 58, y: 14, yc: 30, lum: 0.85,
        title: { en: 'My Neighbor Totoro', es: 'Mi vecino Totoro', fr: 'Mon voisin Totoro', zh: '龙猫', ar: 'جاري توتورو', uk: 'Мій сусід Тоторо', de: 'Mein Nachbar Totoro', sv: 'Min granne Totoro', no: 'Min nabo Totoro' } },
      { id: 137, year: 1993, q: 'hero.q4', img: '/8B6Zo8q4KtUf6JuQMW2cyUdEWkM.jpg', x: 84, y: 50, yc: 40, lum: 0.85,
        title: { en: 'Groundhog Day', es: 'Atrapado en el tiempo', fr: 'Un jour sans fin', zh: '土拨鼠之日', uk: 'День бабака', de: 'Und täglich grüßt das Murmeltier', sv: 'Måndag hela veckan', no: 'En ny dag truer' } },
      { id: 694, year: 1980, q: 'hero.q6', img: '/peAaGKPSAgMADAkeufEg1xP0i49.jpg', x: 58, y: 78, yc: 76, lum: 1,
        title: { en: 'The Shining', es: 'El resplandor', fr: 'Shining', zh: '闪灵', ar: 'البريق', uk: 'Сяйво', de: 'Shining', no: 'Ondskapens hotell' } },
      { id: 496243, year: 2019, q: 'hero.q7', img: '/uG3m6jBwU8jUkt0jbUOj8Vb2Y11.jpg', x: 62, y: 66, yc: 50, lum: 1,
        title: { en: 'Parasite', es: 'Parásitos', zh: '寄生虫', ar: 'طفيلي', uk: 'Паразити', sv: 'Parasit', no: 'Parasitt' } },
      { id: 567, year: 1954, q: 'hero.q8', img: '/8aEe01VfGtYG2dFy9V5MqyyNPlh.jpg', x: 70, y: 48, yc: 40, lum: 1,
        phone: { x: 95 }, mid: { img: '/v3B24MubkiqRtap07XQxtxvUPBQ.jpg', x: 50, yc: 3 },
        title: { en: 'Rear Window', es: 'La ventana indiscreta', fr: 'Fenêtre sur cour', zh: '后窗', ar: 'النافذة الخلفية', uk: 'Вікно у двір', de: 'Das Fenster zum Hof', sv: 'Fönstret åt gården', no: 'Vinduet mot bakgården' } }
    ],
    tv: [
      { id: 71446, year: 2017, q: 'hero.tv1', img: '/jIyBqePiwlVRgffw1638t7eucNZ.jpg', x: 100, y: 12, yc: 5, lum: 0.9,
        phone: { img: '/1CwGIZEmcX40ciZZPeUQIapVi4w.jpg', y: 10, lum: 0.88 },
        title: { en: 'Money Heist', es: 'La casa de papel', fr: 'La casa de papel', zh: '纸房子', ar: 'بيت الورق', uk: 'Паперовий будинок', de: 'Haus des Geldes', sv: 'La Casa de Papel', no: 'Papirhuset' } },
      { id: 87739, year: 2020, q: 'hero.tv2', img: '/jweDN93wtbUgg2eO8eYTWV6QriS.jpg', x: 96, y: 10, yc: 6, lum: 0.92,
        phone: { img: '/xsjlcr8G0ncj0yub0NPBLjEwlaX.jpg', x: 0, y: 5, lum: 1 },
        title: { en: 'The Queen’s Gambit', es: 'Gambito de dama', fr: 'Le Jeu de la dame', zh: '后翼弃兵', ar: 'مناورة الملكة', uk: 'Ферзевий гамбіт', de: 'Das Damengambit', no: 'Dronninggambit' } },
      { id: 78154, year: 2018, q: 'hero.tv3', img: '/xzrkHnneFlICwdxPtdZBvyG62yl.jpg', x: 88, y: 6, yc: 6, lum: 0.8,
        phone: { img: '/i9EMdXhZk7JMaO3eojlR3nbm6Qq.jpg', x: 100, y: 10, lum: 0.9 },
        title: { en: 'My Brilliant Friend', es: 'La amiga estupenda', fr: 'L’Amie prodigieuse', zh: '我的天才女友', uk: 'Моя геніальна подруга', de: 'Meine geniale Freundin' } },
      { id: 1920, year: 1990, q: 'hero.tv4', img: '/cKnn3ijuhizVMjhBhPHvYjDdKsY.jpg', x: 92, y: 40, yc: 51, lum: 1,
        title: { en: 'Twin Peaks', zh: '双峰', ar: 'توين بيكس', uk: 'Твін-Пікс' } },
      { id: 93405, year: 2021, q: 'hero.tv5', img: '/oaGvjB0DvdhXhOAuADfHb261ZHa.jpg', x: 62, y: 46, yc: 40, lum: 0.85,
        title: { en: 'Squid Game', es: 'El juego del calamar', zh: '鱿鱼游戏', ar: 'لعبة الحبّار', uk: 'Гра в кальмара' } }
    ]
  };

  /* ── The header turns solid once the page moves ── */
  var doc = document.documentElement, scrolled = null;
  function onScroll() {
    var now = window.scrollY > 8;
    if (now !== scrolled) { scrolled = now; doc.classList.toggle('fx-scrolled', now); }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function icon(shape) { return '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="' + shape + '"/></svg>'; }
  var PAUSE = icon('M2.5 1.5h2.4v9H2.5zM7.1 1.5h2.4v9H7.1z'), PLAY = icon('M3 1.2v9.6L10.8 6z');

  function el(tag, cls, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }
  // Resolves once the picture can be painted without a stutter; rejects if it can't be had.
  function decoded(img) {
    return new Promise(function (ok, no) {
      function loaded() {
        if (!img.naturalWidth) return no();
        // A tab in the background decodes nothing until it is shown, so never wait long for that.
        var done = function () { ok(img); };
        setTimeout(done, 800);
        if (img.decode) img.decode().then(done, done); else done();
      }
      setTimeout(no, GIVE_UP);
      if (img.complete) return loaded();
      img.addEventListener('load', loaded);
      img.addEventListener('error', no);
    });
  }
  // The still and crop for this example in this layout, at this width.
  function shotOf(film, root) {
    var phone = window.matchMedia(PHONE).matches;
    var own = phone ? doc.dir !== 'rtl' && film.phone : root.classList.contains('fx-hero--center') && film.mid;
    if (!own) return film;
    var shot = { img: film.img, x: film.x, y: film.y, yc: film.yc, lum: film.lum };
    for (var k in own) shot[k] = own[k];
    if (phone) shot.yc = shot.y;                  // both layouts are the same there
    return shot;
  }
  function fetchStill(film) {
    var img = new Image();
    img.className = 'fxh-still';
    img.alt = '';
    img.decoding = 'async';
    img.src = IMG + (window.matchMedia(NARROW).matches ? 'w780' : 'w1280') + film.img;
    return decoded(img);
  }

  function mount(o) {
    var t = o.t, root = o.root, input = o.input, overlay = o.overlay;
    var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var tab = o.tab && o.tab() === 'tv' ? 'tv' : 'movie';
    var at = { movie: 0, tv: 0 };                 // where each tab's round is
    var dead = {};                                // stills that failed to load
    var film = EXAMPLES[tab][0];                  // what the words say now
    var turn = 0;                                 // a newer change makes older ones stop
    var next = null;                              // the still being fetched for the next turn
    var timer = 0, wordsTimer = 0;
    var held = false, over = false, offscreen = false, paused = false;
    try { paused = sessionStorage.getItem(PAUSED) === '1'; } catch (e) { /* not remembered, then */ }

    /* ── Parts ── */
    var stage = root.querySelector('.fxh-stage');
    var ready = stage && tab === 'movie' && stage.querySelector('img');   // the page's own first frame
    if (!stage) {
      stage = document.createElement('div');
      stage.className = 'fxh-stage';
      stage.setAttribute('aria-hidden', 'true');
      root.insertBefore(stage, root.firstChild);
    }
    var cap = el('div', 'fxh-cap'), open = el('button', 'fxh-film', cap), hold = el('button', 'fxh-hold fx-n', cap);
    open.type = hold.type = 'button';
    var capFinds = el('span', 'fxh-cap-l', open);
    open.appendChild(document.createTextNode(' '));
    var capTitle = el('span', 'fxh-cap-t fx-d', open);
    capTitle.dir = 'auto';                        // "When Harry Met Sally..." keeps its dots at the end in Arabic
    open.appendChild(document.createTextNode(' '));
    var capYear = el('span', 'fxh-cap-y fx-n', open);
    var capOpens = el('span', 'fx-vh', open);
    (root.querySelector('.fx-hero-in') || root).appendChild(cap);

    var line = el('span', 'fxh-line');
    line.dir = 'auto';                            // a Latin title in an Arabic page, and the other way round
    overlay.classList.add('fxh-overlay');
    overlay.setAttribute('aria-hidden', 'true');
    input.classList.add('fxh-input');

    var hint = el('span', 'fx-vh', overlay.parentNode);
    hint.id = (input.id || 'fxh') + 'Example';
    var described = input.getAttribute('aria-describedby');
    input.setAttribute('aria-describedby', (described ? described + ' ' : '') + hint.id);

    /* ── Words ── */
    function title() {
      var code = String(o.lang() || 'en').slice(0, 2);
      return film.title[code === 'nb' ? 'no' : code] || film.title.en;
    }
    function words() {
      var q = t(film.q);
      line.textContent = q;
      if (line.parentNode !== overlay) { overlay.textContent = ''; overlay.appendChild(line); }
      capFinds.textContent = t('hero.finds');
      capTitle.textContent = title();
      capYear.textContent = film.year;
      capOpens.textContent = '. ' + t('hero.open');
      input.placeholder = t(tab === 'tv' ? 'hero.phTv' : 'hero.ph');
      hint.textContent = t('hero.hint', { q: q });
      holdWords();
    }
    function holdWords() {
      hold.innerHTML = paused ? PLAY : PAUSE;
      hold.title = t(paused ? 'hero.play' : 'hero.pause');
      hold.setAttribute('aria-label', hold.title);
    }
    // The old words leave at once; the new ones come in while the stills still dissolve.
    function changeWords() {
      clearTimeout(wordsTimer);
      var fade = function (out) { line.classList.toggle('is-out', out); cap.classList.toggle('is-out', out); };
      if (still()) { words(); fade(false); return; }
      fade(true);
      wordsTimer = setTimeout(function () { words(); fade(false); }, OUT);
    }

    /* ── Stills ── */
    // A new frame goes on top and fades in; what it covers is removed afterwards. So a change in
    // the middle of another never snaps.
    function project(img, f, first) {
      var frame = el('div', 'fxh-frame' + (first ? ' fxh-frame--first' : ''), stage);
      frame.style.setProperty('--x', f.x + '%');
      frame.style.setProperty('--y', f.y + '%');
      frame.style.setProperty('--yc', f.yc + '%');
      frame.style.setProperty('--lum', f.lum);
      frame.appendChild(img);
      void frame.offsetWidth;                     // paint it at 0 first
      frame.classList.add('is-on');
      setTimeout(function () {
        while (frame.parentNode && frame.previousElementSibling) stage.removeChild(frame.previousElementSibling);
      }, still() ? 0 : FADE + 100);
    }
    // The first example from `from` on whose still loads: { i, img }, or null when none does.
    function find(from) {
      var list = EXAMPLES[tab], which = tab, tries = 0;
      function go(i) {
        if (tries++ >= list.length) return Promise.resolve(null);
        var shot = shotOf(list[i], root);
        if (dead[shot.img]) return go((i + 1) % list.length);
        return fetchStill(shot).then(function (img) { return { i: i, img: img, shot: shot, tab: which }; }, function () {
          dead[shot.img] = true;
          return go((i + 1) % list.length);
        });
      }
      return go(from % list.length);
    }
    function change(got, first) {
      turn++;
      next = null;
      at[tab] = got.i;
      var was = film;
      film = EXAMPLES[tab][got.i];
      project(got.img, got.shot, first);
      if (film !== was) changeWords();
    }

    /* ── Turns ── */
    function still() { return typeof o.reduced === 'function' ? !!o.reduced() : o.reduced == null ? motion.matches : !!o.reduced; }
    function saving() { var c = navigator.connection; return !!(c && c.saveData); }
    // Nothing to wait for: these say so when they end.
    function stopped() { return held || paused || document.activeElement === input || over || offscreen || document.hidden || still() || saving(); }
    // These don't, so they are looked at when the time is up.
    function busy() { return !!input.value || !!(window.FFLayers && window.FFLayers.top()); }

    function warm() {
      timer = 0;
      if (stopped()) return;
      if (!busy() && !next) next = find(at[tab] + 1);
      timer = setTimeout(tick, WARM);
    }
    function tick() {
      timer = 0;
      if (stopped()) return;
      if (busy() || !next) return plan();
      var mine = turn;
      next.then(function (got) {
        if (mine !== turn || timer) return;       // the tab changed, or a pause ended and started a new wait
        if (stopped()) return;
        if (!got) return;                         // no still loads at all: keep what is there, stop trying
        if (!busy() && got.i !== at[tab]) change(got);
        plan();
      });
    }
    function plan() {
      hold.hidden = held || still() || saving();  // nothing would change, so there is nothing to pause
      clearTimeout(timer);
      timer = stopped() ? 0 : setTimeout(warm, EVERY - WARM);
    }

    function begin() {                            // the tab's current example, at once
      var mine = ++turn, list = EXAMPLES[tab], had = stage.querySelector('.fxh-frame');
      next = null;
      clearTimeout(timer);
      timer = 0;
      var same = film === list[at[tab]];
      film = list[at[tab]];
      if (same) words(); else changeWords();
      // The old still belongs to another line: if the new one is slow, go dark rather than mislead.
      var dark = had && setTimeout(function () {
        [].forEach.call(stage.querySelectorAll('.fxh-frame'), function (f) { f.classList.remove('is-on'); });
      }, 400);
      find(at[tab]).then(function (got) {
        clearTimeout(dark);
        if (mine !== turn) return;
        if (got) change(got, !had);
        plan();
      });
    }

    /* ── Signals ── */
    input.addEventListener('focus', plan);
    input.addEventListener('blur', plan);
    // Don't swap the film under a finger or a pointer that is about to open it.
    open.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { over = true; plan(); } });
    open.addEventListener('pointerleave', function () { over = open.matches(':focus-visible'); plan(); });
    open.addEventListener('focus', function () { over = open.matches(':focus-visible'); plan(); });
    open.addEventListener('blur', function () { over = false; plan(); });
    hold.addEventListener('click', function () {
      paused = !paused;
      try { if (paused) sessionStorage.setItem(PAUSED, '1'); else sessionStorage.removeItem(PAUSED); } catch (e) { /* this page only */ }
      holdWords();
      plan();
    });
    open.addEventListener('click', function () { var c = current(); o.onOpen({ type: c.type, id: c.id, title: c.title, year: c.year }); });
    document.addEventListener('visibilitychange', plan);
    if (motion.addEventListener) motion.addEventListener('change', plan);
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (seen) { offscreen = !seen[seen.length - 1].isIntersecting; plan(); }).observe(stage);
    }

    /* ── For the page ── */
    function current() {
      return { q: t(film.q).replace(/[\s.…]+$/, ''), type: tab, id: film.id, title: title(), year: film.year };
    }
    function setTab(to) {
      to = to === 'tv' ? 'tv' : 'movie';
      if (to === tab) return;
      tab = to;
      begin();
    }
    function relabel() {
      if (o.tab) setTab(o.tab());
      clearTimeout(wordsTimer);
      line.classList.remove('is-out');
      cap.classList.remove('is-out');
      words();
    }

    if (ready) {
      words();
      decoded(ready).then(plan, function () { dead[film.img] = true; begin(); });
    } else begin();

    return {
      current: current,
      relabel: relabel,
      pause: function () { held = true; plan(); },
      resume: function () { held = false; plan(); },
      setTab: setTab
    };
  }

  window.FFHero = { mount: mount };
})();
