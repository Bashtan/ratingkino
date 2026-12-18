/* ═══════════════════════════════════════
   The Share Card: a picture of the film (poster, title, score) to send or post, and the link to it.
   SHARED by / (Classic, at the top of its #sharePanel) and /cinematic/ (its own dialog). Styles in
   assets/share-card.css.

   window.FFShareCard
     mount(host, o)   draws the preview, the wide/tall switch and the buttons into host
                      → { destroy() }. Mounting again on the same host replaces what was there.
     open(o)          the same in a dialog, #shareCardOverlay → { close() }
     o: { t, lang, film: { type: 'movie'|'tv', id, title, year } }. t(key, vars) and lang() (a TMDB
     locale such as uk-UA) come from the page.

   The picture is /og/v3/<type>/<id>.jpg, or …-tall.jpg (functions/og/[[path]].js). Its first draw
   takes a few seconds, so there is a skeleton; the link can be copied from the first moment, and
   still can when the picture fails. The link is the film's normal address, whatever the card's shape
   or language: the app it is pasted into makes its own preview, from the wide English card.

   Loaded on first use by FFLazy. After editing run: node tools/hash-assets.mjs
   ═══════════════════════════════════════ */
(function () {
  'use strict';
  var CARD = '/og/v3/';                      // CARD_VERSION in functions/og/[[path]].js
  var CARD_LANGS = /^(es|fr|uk|de|sv|no)$/;  // the rest get the English card: its LANGS
  var TIMEOUT_MS = 25000, SAID_MS = 2400, CLOSE_MS = 340;
  var ICON = {
    link:  '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4L12 18.4"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    save:  '<path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14"/>',
    share: '<path d="M12 15V4m0 0L8 8m4-4 4 4M7 11.5H5.5v8h13v-8H17"/>',
    wide:  '<rect x="3" y="7" width="18" height="10" rx="1.5"/>',
    tall:  '<rect x="7" y="3" width="10" height="18" rx="1.5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>'
  };

  function el(tag, cls, attrs) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    return e;
  }

  function svg(name) {
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + '</svg>';
  }

  function button(cls, icon, text) {
    var b = el('button', cls, { type: 'button' });
    b.innerHTML = svg(icon);
    var s = el('span');
    s.textContent = text;
    b.appendChild(s);
    return b;
  }

  function linkTo(film) {
    return location.origin + '/?' + (film.type === 'tv' ? 'TVShows' : 'movie') + '=' + film.id;
  }

  function cardUrl(film, shape, locale) {
    var code = String(locale || '').slice(0, 2).toLowerCase();
    if (code === 'nb') code = 'no';          // TMDB's name for Norwegian
    return CARD + (film.type === 'tv' ? 'tv' : 'movie') + '/' + film.id + (shape === 'tall' ? '-tall' : '') + '.jpg' + (CARD_LANGS.test(code) ? '?lang=' + code : '');
  }

  // → the picture as a Blob. A title with no card answers with a redirect to the site's own image:
  // followed, it would pass for a card, so it isn't.
  var pictures = {};
  function picture(url) {
    if (pictures[url]) return pictures[url];
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, TIMEOUT_MS);
    var p = fetch(url, { redirect: 'manual', signal: ctl.signal }).then(function (r) {
      if (!r.ok) throw new Error('card: ' + (r.status || 'none'));
      return r.blob();
    });
    var done = function () { clearTimeout(timer); };
    p.then(done, function () { done(); delete pictures[url]; });   // a failure can be tried again
    return (pictures[url] = p);
  }

  function copyText(text, host) {
    var old = function () {
      var ta = el('textarea', 'fx-vh', { readonly: '', tabindex: '-1' }), back = document.activeElement;
      ta.value = text;
      host.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { /* no clipboard at all */ }
      ta.remove();
      if (back && back.focus) back.focus({ preventScroll: true });
      if (!ok) throw new Error('copy');
    };
    if (!navigator.clipboard || !navigator.clipboard.writeText) return new Promise(function (ok) { old(); ok(); });
    return navigator.clipboard.writeText(text).catch(old);
  }

  function mount(host, o) {
    if (host._shareCard) host._shareCard.destroy();
    var t = o.t, film = o.film, link = linkTo(film);
    var name = film.title + (film.year ? ' (' + film.year + ')' : '');
    var shape = 'wide', blob = null, shown = '', dead = false, saidTimer = 0;

    var root = el('div', 'fsc');
    var stage = el('div', 'fsc-stage');
    var frame = el('div', 'fsc-frame');
    var img = el('img', '', { alt: t('card.alt', { title: name }), width: 1200, height: 630, decoding: 'async' });
    var wait = el('p', 'fsc-wait');
    var fail = el('div', 'fsc-fail');
    var failText = el('p');
    var retry = el('button', 'fx-link', { type: 'button' });
    wait.textContent = t('card.drawing');
    failText.textContent = t('card.fail');
    retry.textContent = t('card.retry');
    fail.appendChild(failText);
    fail.appendChild(retry);
    frame.appendChild(img);
    frame.appendChild(wait);
    frame.appendChild(fail);
    stage.appendChild(frame);

    var shapes = el('div', 'fsc-shapes', { role: 'group', 'aria-label': t('card.shape') });
    var wide = button('fx-chip', 'wide', t('card.wide')), tall = button('fx-chip', 'tall', t('card.tall'));
    var hint = el('span', 'fsc-hint');
    shapes.appendChild(wide);
    shapes.appendChild(tall);
    shapes.appendChild(hint);

    var acts = el('div', 'fsc-acts');
    var copy = button('fx-btn fx-btn--main', 'link', t('card.copy'));
    var copied = button('', 'check', t('card.copied'));   // only its contents are used
    var save = button('fx-btn', 'save', t('card.save'));
    var share = navigator.share ? button('fx-btn', 'share', t('card.share')) : null;
    // Both labels share one cell, so the button keeps its width when it says "Link copied".
    var two = el('span', 'fsc-two'), before = el('span'), after = el('span', '', { 'aria-hidden': 'true' });
    before.innerHTML = copy.innerHTML;
    after.innerHTML = copied.innerHTML;
    two.appendChild(before);
    two.appendChild(after);
    copy.innerHTML = '';
    copy.appendChild(two);
    var pair = el('div', 'fsc-acts-2');
    pair.appendChild(save);
    if (share) pair.appendChild(share);
    acts.appendChild(copy);
    acts.appendChild(pair);

    var msg = el('p', 'fx-msg fsc-msg', { hidden: '' });
    var field = el('input', 'fx-field fsc-link', { type: 'text', readonly: '', dir: 'ltr', hidden: '', 'aria-label': t('card.link') });
    field.value = link;
    var live = el('div', 'fx-vh', { role: 'status' });

    [stage, shapes, acts, msg, field, live].forEach(function (e) { root.appendChild(e); });
    host.textContent = '';
    host.appendChild(root);

    function say(text) { live.textContent = ''; live.textContent = text; }

    function show(state) {
      root.setAttribute('data-state', state);
      frame.classList.toggle('fx-skel', state === 'wait');
      if (state === 'wait') img.removeAttribute('src');
      save.disabled = state !== 'ready';
      // While the picture is on its way Share would go out without it.
      if (share) share.disabled = state === 'wait';
    }

    function draw() {
      var mine = cardUrl(film, shape, o.lang && o.lang()), asked = shape;
      blob = null;
      show('wait');
      picture(mine).then(function (b) {
        if (dead || asked !== shape) return;
        var url = URL.createObjectURL(b), old = shown;
        img.onload = function () {
          if (old) URL.revokeObjectURL(old);
          if (asked !== shape) return;
          blob = b;
          show('ready');
        };
        img.onerror = function () { broken(asked); };
        shown = url;
        img.src = url;
      }, function () { broken(asked); });
    }

    function broken(asked) {
      if (dead || asked !== shape) return;
      show('fail');
      say(t('card.fail'));
    }

    function setShape(next) {
      if (next === shape && root.hasAttribute('data-shape')) return;
      shape = next;
      root.setAttribute('data-shape', shape);
      wide.setAttribute('aria-pressed', String(shape === 'wide'));
      tall.setAttribute('aria-pressed', String(shape === 'tall'));
      hint.textContent = t(shape === 'tall' ? 'card.tallHint' : 'card.wideHint');
      img.setAttribute('width', shape === 'tall' ? 1080 : 1200);
      img.setAttribute('height', shape === 'tall' ? 1920 : 630);
      draw();
    }

    // The app the link is pasted into asks for the wide English card within seconds: have it ready.
    function warm() { picture(cardUrl(film, 'wide', 'en')).catch(function () { /* it will draw its own */ }); }

    function problem(key) {
      copy.classList.remove('is-said');
      msg.textContent = t(key);
      msg.hidden = field.hidden = false;
      say(t(key));
    }

    function onCopy() {
      warm();
      copyText(link, root).then(function () {
        if (dead) return;
        msg.hidden = field.hidden = true;
        copy.classList.add('is-said');
        say(t('card.copied'));
        clearTimeout(saidTimer);
        saidTimer = setTimeout(function () { copy.classList.remove('is-said'); }, SAID_MS);
      }, function () {
        if (dead) return;
        problem('card.copyFail');
        field.focus();
        field.select();
      });
    }

    function fileName() {
      return (name + (shape === 'tall' ? ' tall' : '')).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim() + ' findfilm.ai.jpg';
    }

    function onSave() {
      if (!blob) return;
      var a = el('a', '', { href: shown, download: fileName() });
      root.appendChild(a);   // Firefox only follows a link that is in the page
      a.click();
      a.remove();
    }

    function onShare() {
      warm();
      var data = { title: name, text: name, url: link };
      if (blob && navigator.canShare) {
        var withFile = { title: name, text: name, url: link, files: [new File([blob], fileName(), { type: 'image/jpeg' })] };
        if (navigator.canShare(withFile)) data = withFile;
      }
      navigator.share(data).catch(function (e) {
        // AbortError: they closed the sheet. InvalidStateError: pressed twice, and the first sheet is still open.
        if (!dead && e && !/^(Abort|InvalidState)Error$/.test(e.name)) problem('card.shareFail');
      });
    }

    wide.addEventListener('click', function () { setShape('wide'); });
    tall.addEventListener('click', function () { setShape('tall'); });
    retry.addEventListener('click', function () { (shape === 'tall' ? tall : wide).focus(); draw(); });
    copy.addEventListener('click', onCopy);
    save.addEventListener('click', function (e) { if (e.detail < 2) onSave(); });   // a double click is one picture
    if (share) share.addEventListener('click', onShare);
    field.addEventListener('focus', function () { field.select(); });
    setShape(o.shape === 'tall' ? 'tall' : 'wide');

    var card = {
      redraw: function () { mount(host, { t: t, lang: o.lang, film: film, shape: shape }); },
      destroy: function () {
        if (dead) return;
        dead = true;
        clearTimeout(saidTimer);
        if (shown) URL.revokeObjectURL(shown);
        if (host._shareCard === card) host._shareCard = null;
        root.remove();
      }
    };
    host._shareCard = card;
    return card;
  }

  // A first visit's language can arrive after the card is on the screen.
  var language = document.documentElement.lang;
  new MutationObserver(function () {
    if (document.documentElement.lang === language) return;
    language = document.documentElement.lang;
    if (layer && layer.classList.contains('open')) words();
    [].forEach.call(document.querySelectorAll('.fsc'), function (root) { if (root.parentNode._shareCard) root.parentNode._shareCard.redraw(); });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  /* ── In a dialog of its own ─────────────────────────────────────────────── */

  var layer = null, body = null, heading = null, closeBtn = null, opts = null, closeTimer = 0;

  function build() {
    layer = el('div', 'fx-layer', { id: 'shareCardOverlay' });
    var box = el('div', 'fx-box fsc-box'), head = el('div', 'fx-box-head');
    heading = el('h2', 'fx-d', { id: 'shareCardTitle' });
    closeBtn = el('button', 'fx-icbtn', { type: 'button' });
    closeBtn.innerHTML = svg('close');
    body = el('div', 'fx-scroll fsc-body');
    head.appendChild(heading);
    head.appendChild(closeBtn);
    box.appendChild(head);
    box.appendChild(body);
    layer.appendChild(box);
    layer.setAttribute('aria-labelledby', 'shareCardTitle');
    closeBtn.addEventListener('click', close);
    layer.addEventListener('click', function (e) { if (e.target === layer) close(); });
    document.body.appendChild(layer);
    // Esc, Back, focus and the scroll lock: assets/layers.js.
    if (window.FFLayers) window.FFLayers.watch(layer, { id: 'shareCard', close: close, open: 'open', dialog: true, lock: true });
  }

  function close() {
    if (!layer) return;
    layer.classList.remove('open');
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () { if (body._shareCard) body._shareCard.destroy(); }, CLOSE_MS);   // once it is out of sight
  }

  function words() {
    heading.textContent = opts.t(opts.film.type === 'tv' ? 'card.headingTv' : 'card.heading');
    closeBtn.setAttribute('aria-label', opts.t('card.close'));
  }

  function open(o) {
    if (!layer) build();
    clearTimeout(closeTimer);
    opts = o;
    words();
    mount(body, o);
    body.scrollTop = 0;
    layer.offsetWidth;   // a layer built this moment would otherwise open without its transition
    layer.classList.add('open');
    return { close: close };
  }

  window.FFShareCard = { mount: mount, open: open };
})();
