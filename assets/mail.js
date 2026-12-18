/* ═══════════════════════════════════════
   Email signups: the Friday digest and "Tell me when it's streaming". SHARED by / (Classic) and
   /cinematic/. Styles in assets/mail.css; the server side is functions/api/mail/.

   window.FFMail
     ready                  Promise<{ alerts, digest }>: which emails are switched on, asked once a
                            session. Off, or unreachable, means nothing is drawn and no space is kept.
     digest(host, o)        the signup block. o: { t, lang, region? }
     notify(host, o)        the button and its one-field form. o: { t, lang, region, film: { type, id },
                            providers? }. providers is TMDB's watch/providers entry for that country:
                            with a subscription, free or ad-supported offer in it nothing is drawn.
     streams(entry)         that test on its own
     relabel()              redraws the words in place after a language switch. A half-typed address,
                            the focus and the caret stay where they are.
     digest() and notify() return { relabel, destroy }. Calling either again on the same host replaces
     what was there. t, lang and region may be functions or values; region is an ISO country code.

   What was typed is kept in memory for as long as the page is open, so a page that rebuilds its film
   details instead of calling relabel() doesn't lose it either. Never stored: localStorage ff_notify
   holds only which titles were asked for (["movie:27205", …]), for the button's wording. A field this
   file filled in itself has value === defaultValue; one somebody typed in doesn't (assets/fresh.js).

   Signing up always ends in "Check your inbox", whether or not the address was on the list already:
   the server doesn't say, so neither can this.

   Loaded with defer in <head>, after account.js. After editing run: node tools/hash-assets.mjs
   ═══════════════════════════════════════ */
(function () {
  'use strict';
  var CONFIG_KEY = 'ff_mail', ASKED_KEY = 'ff_notify', MAX_ASKED = 300, TIMEOUT_MS = 15000;
  // Loose on purpose: the confirmation email is the real test. This only catches slips.
  var ADDRESS = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
  var FIELD_ERRORS = { 'notify.errEmpty': 1, 'notify.errEmail': 1 };
  var ENVELOPE = '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m4 7.5 8 6 8-6"/>', CHECK = '<path d="m5 12.5 4.5 4.5L19 7.5"/>';

  var states = {}, views = [], count = 0, lastUsed = '', signedIn = false;

  function value(x) { return typeof x === 'function' ? x() : x; }

  function el(tag, cls, attrs) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    return e;
  }

  function icon(paths) {
    var s = el('span', 'fm-ico', { 'aria-hidden': 'true' });
    s.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
    return s;
  }

  // "Open {this}": the translated sentence with elements, not markup, put in its gaps.
  function fill(e, text, parts) {
    e.textContent = '';
    text.split(/(\{\w+\})/).forEach(function (bit) {
      var part = parts && parts[bit.slice(1, -1)];
      if (bit) e.appendChild(bit.charAt(0) === '{' && part ? part : document.createTextNode(bit));
    });
  }

  /* ── What is switched on ── */
  function askConfig() {
    try {
      var saved = JSON.parse(sessionStorage.getItem(CONFIG_KEY));
      if (saved) return Promise.resolve(saved);
    } catch (e) { /* blocked or unreadable: ask */ }
    return fetch('/api/mail/config', { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('mail ' + r.status); return r.json(); })
      .then(function (d) {
        var on = { alerts: d.alerts === true, digest: d.digest === true };
        try { sessionStorage.setItem(CONFIG_KEY, JSON.stringify(on)); } catch (e) { /* asked again next page */ }
        return on;
      })
      .catch(function () { return { alerts: false, digest: false }; });   // not saved: the next page asks again
  }
  var ready = askConfig();

  /* ── Which titles were asked for ── */
  function asked() {
    try { var a = JSON.parse(localStorage.getItem(ASKED_KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function remember(key) {
    var list = asked().filter(function (k) { return k !== key; });
    list.push(key);
    try { localStorage.setItem(ASKED_KEY, JSON.stringify(list.slice(-MAX_ASKED))); } catch (e) { /* only the button's wording is lost */ }
  }

  function accountEmail() {
    var user = window.FFAccount && FFAccount.user();
    return (user && user.email) || '';
  }

  function siteLang(o) {
    var code = String(value(o.lang) || 'en').slice(0, 2).toLowerCase();
    return code === 'nb' || code === 'nn' ? 'no' : code;
  }

  // → '' when it went through, else the key of the message to show.
  function send(body) {
    var stop = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (stop) stop.abort(); }, TIMEOUT_MS);
    return fetch('/api/mail/subscribe', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: stop ? stop.signal : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.ok && d.ok === true) return '';
        if (r.status === 400 && d.error === 'email') return 'notify.errEmail';
        if (r.status === 429) return 'notify.errLimit';
        if (r.status === 503 && d.error === 'off') {
          try { sessionStorage.removeItem(CONFIG_KEY); } catch (e) { /* the session ends soon enough */ }
          return 'notify.errOff';
        }
        return 'notify.errServer';
      });
    }, function () { return 'notify.errOffline'; }).then(function (error) { clearTimeout(timer); return error; });
  }

  function problem(email) {
    if (!email) return 'notify.errEmpty';
    return ADDRESS.test(email) && email.length <= 254 ? '' : 'notify.errEmail';
  }

  /* ── One signup: the field and its messages, then the confirmation in their place ──
     state outlives the elements (see the top comment); state.view is the form showing now.
     w: { go, next, label (shown above the field, or hidden), consent(parts) → key, body() → request, onSent } */
  function signup(state, o, w) {
    var t = o.t, id = 'ffMail' + (++count), view = {};
    var box = el('div', 'fm-box'), form = el('form', 'fm-form');
    form.noValidate = true;   // our own messages, in the page's language

    var label = el('label', w.label ? 'fm-label' : 'fx-vh', { for: id });
    var row = el('div', 'fm-row');
    // dir: an address reads left to right in every language.
    var input = el('input', 'fx-field fm-in', { type: 'email', name: 'email', id: id, dir: 'ltr', maxlength: 254, autocomplete: 'email', inputmode: 'email', enterkeyhint: 'send', autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': id + 'e ' + id + 'n' });
    var go = el('button', 'fm-go', { type: 'submit' });
    var error = el('p', 'fx-msg fx-msg--bad fm-err', { id: id + 'e', role: 'alert' });
    var note = el('p', 'fx-msg fm-note', { id: id + 'n' });
    row.appendChild(input);
    row.appendChild(go);
    [label, row, error, note].forEach(function (e) { form.appendChild(e); });

    var done = el('div', 'fm-done', { tabindex: '-1', role: 'group', 'aria-labelledby': id + 'h', 'aria-describedby': id + 'd' });
    var head = el('p', 'fm-done-h', { id: id + 'h' }), next = el('p', 'fm-done-p', { id: id + 'd' });
    var other = el('button', 'fx-link fm-other', { type: 'button' });
    [head, next, other].forEach(function (e) { done.appendChild(e); });

    function prefill() { return w.prefill ? lastUsed || accountEmail() : ''; }
    function setValue(v) { input.defaultValue = v; input.value = v; }   // not typed: see defaultValue in the top comment

    function privacyLink() {
      var a = el('a', 'fm-privacy', { href: '/privacy/', target: '_blank', rel: 'noopener' });   // a new tab: the address stays
      a.textContent = t('notify.privacy');
      return a;
    }
    function address() {
      var b = el('bdi', 'fm-addr', { dir: 'ltr' });
      b.textContent = state.sent;
      return b;
    }

    function words() {
      label.textContent = t('notify.email');
      input.placeholder = t('notify.ph');
      go.textContent = t(state.busy ? 'notify.sending' : w.go);
      var consent = w.consent();
      fill(note, t(consent.key), { privacy: privacyLink(), country: document.createTextNode(consent.country || '') });
      head.textContent = t('notify.inbox');
      fill(next, t(w.next), { email: address() });
      other.textContent = t('notify.other');
      message();
    }
    function message() {
      var text = state.error ? t(state.error) : '', bad = !!FIELD_ERRORS[state.error];
      if (error.textContent !== text) error.textContent = text;   // an alert is read out each time it changes
      input.setAttribute('aria-invalid', bad ? 'true' : 'false');
      row.classList.toggle('fm-bad', bad);
    }
    function show() {
      var want = state.sent ? done : form;
      if (box.firstChild !== want) { box.textContent = ''; box.appendChild(want); }
      // Not [disabled]: that would drop the focus and, on a phone, close and reopen the keyboard.
      if (state.busy) { go.style.minWidth = go.getBoundingClientRect().width + 'px'; go.setAttribute('aria-disabled', 'true'); } else { go.style.minWidth = ''; go.removeAttribute('aria-disabled'); }
      input.readOnly = !!state.busy;
      words();
    }
    // The visitor may have moved on while it was sending. Safari doesn't focus a tapped button, so <body> counts as here.
    function here() { var a = document.activeElement; return !a || a === document.body || box.contains(a); }

    input.addEventListener('input', function () {
      state.value = input.value;
      state.typed = input.value !== input.defaultValue;
      if (!FIELD_ERRORS[state.error]) return;   // nothing wrong has been sent yet: don't nag
      state.error = problem(input.value.trim());
      message();
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (state.busy) return;
      var email = input.value = state.value = input.value.trim();
      state.error = problem(email);
      if (state.error) { message(); input.focus(); return; }
      state.busy = true;
      show();
      var body = w.body();
      body.email = email;
      body.lang = siteLang(o);
      body.region = value(o.region) || undefined;
      send(body).then(function (failed) {
        state.busy = false;
        state.error = failed;
        if (!failed) { state.sent = email; state.value = ''; state.typed = false; w.onSent(email); }
        if (state.view) state.view.settled();   // the form may have been rebuilt meanwhile
      });
    });

    other.addEventListener('click', function () {
      setValue(state.sent);   // selected: type over it, or just mend the slip
      state.sent = '';
      show();
      input.focus();
      input.select();
    });

    view.settled = function () {
      var focus = here();
      show();
      if (!focus) return;
      if (state.sent) {
        box.classList.add('fm-in-now');
        done.focus({ preventScroll: true });
        done.scrollIntoView({ block: 'nearest' });
      } else if (FIELD_ERRORS[state.error]) input.focus();
    };
    view.words = words;
    view.focus = function () { (state.sent ? done : input).focus({ preventScroll: true }); };
    view.account = function () {
      if (state.typed || state.sent || state.busy) return;
      setValue(prefill());
      show();
    };
    view.box = box;

    state.view = view;
    setValue(prefill());
    if (state.typed || state.busy) input.value = state.value;
    show();
    return view;
  }

  /* ── Placing one on the page ── */
  // build(t) → { root, relabel, account }, called once the email kind is known to be on.
  function mount(host, kind, build) {
    if (host.ffMail) host.ffMail.destroy();
    var view = null, gone = false;
    var handle = {
      relabel: function () { if (view) view.relabel(); },
      account: function () { if (view && view.account) view.account(); },
      root: function () { return view && view.root; },
      destroy: function () {
        gone = true;
        if (view && view.root.parentNode) view.root.parentNode.removeChild(view.root);
        if (host.ffMail === handle) host.ffMail = null;
        views = views.filter(function (v) { return v !== handle; });
      },
    };
    host.ffMail = handle;
    views.push(handle);
    ready.then(function (on) {
      if (gone) return;
      if (!on[kind]) { handle.destroy(); return; }
      view = build();
      host.appendChild(view.root);
    });
    return { relabel: handle.relabel, destroy: handle.destroy };
  }

  function stateOf(key) { return states[key] || (states[key] = { value: '', typed: false, error: '', sent: '', busy: false, open: false, view: null }); }

  function digest(host, o) {
    return mount(host, 'digest', function () {
      var t = o.t, root = el('section', 'fm-dig', { 'aria-labelledby': 'ffDigestTitle' });
      var bot = el('img', 'fm-bot', { src: '/assets/ff-bot.webp', alt: '', width: 87, height: 150, loading: 'lazy', decoding: 'async' });
      var text = el('div', 'fm-dig-text'), title = el('h2', 'fx-d fm-dig-h', { id: 'ffDigestTitle' }), line = el('p', 'fm-dig-p');
      text.appendChild(title);
      text.appendChild(line);
      var form = signup(stateOf('digest'), o, {
        go: 'digest.go', next: 'digest.next',
        consent: function () { return { key: 'digest.consent' }; },
        body: function () { return { kind: 'digest' }; },
        onSent: function () {},
      });
      [bot, text, form.box].forEach(function (e) { root.appendChild(e); });
      function words() { title.textContent = t('digest.title'); line.textContent = t('digest.line'); }
      words();
      return { root: root, relabel: function () { words(); form.words(); } };
    });
  }

  function streams(entry) {
    return !!entry && ['flatrate', 'free', 'ads'].some(function (k) { return entry[k] && entry[k].length > 0; });
  }

  function countryName(o) {
    var code = value(o.region);
    if (!code) return '';
    try { return new Intl.DisplayNames([value(o.lang) || 'en'], { type: 'region' }).of(code) || code; } catch (e) { return code; }
  }

  function notify(host, o) {
    if (streams(o.providers)) {
      if (host.ffMail) host.ffMail.destroy();
      return { relabel: function () {}, destroy: function () {} };
    }
    return mount(host, 'alerts', function () {
      var t = o.t, type = o.film.type === 'tv' ? 'tv' : 'movie', key = type + ':' + o.film.id, state = stateOf(key);
      var root = el('div', 'fm-notify'), panelId = 'ffMailPanel' + (++count);
      var button = el('button', 'fx-btn fm-open', { type: 'button', 'aria-controls': panelId }), text = el('span');
      var panel = el('div', 'fm-panel', { id: panelId }), again = el('p', 'fx-msg fm-again');
      var form = signup(state, o, {
        go: 'notify.go', next: 'notify.next', label: true, prefill: true,
        consent: function () { var c = countryName(o); return { key: c ? 'notify.consent' : 'notify.consentAny', country: c }; },
        body: function () { return { kind: 'title', type: type, id: Number(o.film.id) }; },
        onSent: function (email) { lastUsed = email; remember(key); },
      });
      panel.appendChild(again);
      panel.appendChild(form.box);
      root.appendChild(button);
      root.appendChild(panel);

      function words() {
        var was = asked().indexOf(key) >= 0;
        button.textContent = '';
        button.appendChild(icon(was ? CHECK : ENVELOPE));
        button.appendChild(text);
        button.classList.toggle('fm-asked', was);
        text.textContent = t(was ? 'notify.asked' : 'notify.open');
        button.setAttribute('aria-expanded', state.open ? 'true' : 'false');
        panel.hidden = !state.open;
        again.hidden = !was || !!state.sent;
        again.textContent = t('notify.again');
      }
      var settled = form.settled;
      form.settled = function () { words(); settled(); };
      panel.addEventListener('click', function (e) { if (e.target.closest('.fm-other')) words(); });
      button.addEventListener('click', function () {
        state.open = !state.open;
        words();
        if (!state.open) return;
        panel.classList.add('fm-in-now');
        form.focus();
        panel.scrollIntoView({ block: 'nearest' });
      });
      words();
      return { root: root, relabel: function () { words(); form.words(); }, account: function () { form.account(); words(); } };
    });
  }

  // Signed in, out or over to another account: an address nobody typed must be the current one's.
  if (window.FFAccount) FFAccount.onChange(function (user) {
    if (!user && signedIn) {
      lastUsed = '';
      // Signed out, not just a session that ran out: the next person here mustn't see this one's addresses.
      if (!FFStore.meta().owner) for (var k in states) {
        states[k].value = states[k].sent = states[k].error = '';
        states[k].typed = states[k].open = false;
      }
    }
    signedIn = !!user;
    views.forEach(function (v) { v.account(); });
  });

  window.FFMail = {
    ready: ready,
    digest: digest,
    notify: notify,
    streams: streams,
    relabel: function () {
      views = views.filter(function (v) { var root = v.root(); return !root || document.documentElement.contains(root); });   // the page threw the others away
      views.forEach(function (v) { v.relabel(); });
    },
  };
})();
