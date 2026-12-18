/* ═══════════════════════════════════════════════════════════════════════════
   Search by voice, photo and song, for /cinematic/. Classic has its own, on the
   same endpoint (openVibeCheck and toggleDesktopVoice in index.html).

     FFInputs.voice({ t, lang, field, button, onStart, onText, onSubmit, onError, onEnd })
         → { start, stop, cancel, relabel, supported, on() }
       t(key, vars)          the page's strings
       lang                  TMDB locale ("uk-UA"), or a function returning it
       field                 the search field. What is heard is written into it, with an
                             `input` event, so the page keeps its own state as if typed
       button                optional: the microphone. Gets its click, its pressed state
                             and its name; hidden where the browser can't listen
       onStart()             the microphone is open
       onText(text, final)   on every word
       onSubmit(text)        the visitor stopped talking (or pressed the button again)
       onError(message)      a sentence for the visitor. It already shows under the
                             search bar; `status: false` leaves that to the page
       onEnd()               the microphone closed, whatever the reason; after onStart only,
                             before onSubmit and onError. For hero.pause() and resume()
       relabel()             after a language change

     FFInputs.photo({ t, lang, onResults })  FFInputs.song({ t, lang, onResults })
         → { close }. Dialogs #inputPhotoOverlay and #inputSongOverlay.
       onResults(r), after the dialog has closed:
         r.kind         'photo' | 'song'
         r.movies       3 to 7 TMDB film rows, best match first, in English
         r.heading      "Films with the mood of your photo", in the page's language
         r.note         "The AI saw: …" or "Matched to Blinding Lights, The Weeknd"; plain text
         r.saw          only what the AI saw (English) or which song it was; may be ''
         r.thumb        photo: a 96px JPEG as a data: address, else ''
         r.reasons      { id: why this film }   r.vibeTags { id: 'Neon Noir' }   r.tags { id: [] }
         r.refinements  up to 4 short follow-up searches   r.message  string or null
       The AI writes English in every language, as it does for the page's own search.
       Not called when the visitor cancels or closes: the request is aborted then.

   Photos are redrawn at 1024px before they are sent. The model looks at far less than
   that, it keeps a 20 MB photo under the server's 6 MB, turns HEIC into JPEG where the
   browser can open it, and leaves the place the photo was taken behind.

   Loaded on first use by FFLazy (assets/layers.js) together with inputs.css.
   After editing: node tools/hash-assets.mjs
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var QUIET = 1200;            // silence after words: the search starts. Classic's value, tuned by hand
  var SILENT = 8000;           // nothing said at all
  var LONGEST = 60000;         // a television in the room never stops talking
  var talking = null;          // the voice search that has the microphone

  function val(x) { return typeof x === 'function' ? x() : x; }
  function touch() { return window.matchMedia('(hover: none) and (pointer: coarse)').matches; }
  function calm() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  /* ═══ VOICE ═══════════════════════════════════════════════════════════════ */

  /* The words of a text with the place each one ends. Chinese has no spaces, so there a
     character counts as a word; otherwise nothing it says would ever look repeated. */
  function words(s) {
    var re = /[㐀-鿿]|[^\s㐀-鿿]+/g, out = [], m, w;
    while ((m = re.exec(s))) {
      w = m[0].toLowerCase().replace(/[^\p{L}\p{M}\p{N}']/gu, '');
      if (w) out.push({ w: w, end: re.lastIndex });
    }
    return out;
  }
  function sameStart(a, b, n) {
    if (a.length < n || b.length < n) return false;
    for (var i = 0; i < n; i++) if (a[i].w !== b[i].w) return false;
    return true;
  }
  function glue(a, b) {
    return a && b && !(/[㐀-鿿。，]$/.test(a) && /^[㐀-鿿。，]/.test(b)) ? a + ' ' + b : a + b;
  }

  /* What this session has heard, rebuilt from nothing on every event: Chrome delivers the
     same result several times, so anything that appends says "film film about film about".
     Safari on iPhone sends the whole sentence so far as a new result each time. A result that
     restates the one before it (all of it, or its opening with another ending) replaces it. */
  function read(e) {
    var parts = [], i, text, prev, next;
    for (i = 0; i < e.results.length; i++) {
      text = (e.results[i][0].transcript || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      next = words(text);
      prev = parts.length ? words(parts[parts.length - 1]) : [];
      if (prev.length && (sameStart(prev, next, prev.length) || sameStart(prev, next, /[㐀-鿿]/.test(text) ? 5 : 3))) parts[parts.length - 1] = text;
      else parts.push(text);
    }
    return parts.reduce(glue, '');
  }

  /* Adds a session to what earlier ones heard. After a restart the list of results is either
     new or begins with the end of the last one, and nothing says which: drop the overlap. */
  function join(base, more) {
    if (!base || !more) return base || more;
    var a = words(base), b = words(more), k = Math.min(a.length, b.length);
    while (k && !sameStart(a.slice(-k), b, k)) k--;
    return glue(base, k ? more.slice(b[k - 1].end).trim() : more);
  }

  function voice(o) {
    var field = o.field, button = o.button, form = field && field.form;
    var state = 'off';                 // off · asking (for permission) · on · ending
    var rec = null, run = 0;           // run goes up with every start and end: late events are dropped
    var before = '', carried = '', heard = '', failed = '', langNow = '';
    var quiet = 0, longest = 0, guard = 0, asking = 0, began = 0, hasty = 0, flashed = 0;
    var bubble = null, overlay = null, placeholder = '';

    function t(key) { return o.t(key); }

    /* ── What shows ── */
    if (o.status !== false && form) {
      form.classList.add('ffin-host');
      bubble = document.createElement('p');
      bubble.className = 'ffin-say';
      bubble.setAttribute('role', 'status');
      bubble.addEventListener('click', function () { if (state === 'off') say(''); });      // it lies over what follows the bar
      form.appendChild(bubble);
    }
    // quietly: for screen readers only; the field and the button show it to everyone else
    function say(text, quietly) {
      if (!bubble) return;
      bubble.classList.toggle('fx-vh', !!quietly);
      bubble.textContent = text || '';
    }
    function name() {
      if (!button) return;
      var label = t(state === 'off' ? 'input.voice' : 'input.voiceStop');
      button.title = label;
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(state !== 'off'));
    }
    // "Listening…" where the example line was: hero.js lays that over the empty field
    function listening(on) {
      overlay = form && form.querySelector('.fxh-overlay');
      if (form) form.classList.toggle('ffin-on', on);
      if (overlay) { if (on) overlay.setAttribute('data-say', t('search.listening')); else overlay.removeAttribute('data-say'); return; }
      if (!field) return;
      if (on) { placeholder = field.placeholder; field.placeholder = t('search.listening'); } else field.placeholder = placeholder;
    }
    function write(text) {
      if (!field || field.value === text) return;
      field.value = text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.scrollLeft = document.dir === 'rtl' ? -field.scrollWidth : field.scrollWidth;      // the newest words
    }
    // One ring per word heard: the button answers the voice, it doesn't pulse by itself
    function flash() {
      if (!button || !button.animate || calm() || Date.now() - flashed < 450) return;
      flashed = Date.now();
      try { button.animate([{ opacity: 0.9, transform: 'scale(0.8)' }, { opacity: 0, transform: 'scale(1.25)' }], { duration: 440, easing: 'ease-out', pseudoElement: '::after' }); } catch (e) { /* no ring in this browser */ }
    }

    /* ── Start and end ── */
    function start() {
      if (state !== 'off') return;
      if (!SR) { fail('input.voiceOff'); return; }
      if (talking) talking.cancel();
      talking = api;
      before = field ? field.value : '';
      carried = heard = failed = '';
      hasty = 0;
      langNow = val(o.lang) || 'en-US';
      state = 'asking';
      say('');
      name();
      // The permission question is easy to miss. Where it was answered before, this never shows.
      asking = setTimeout(function () { if (state === 'asking') say(t('input.voiceAsk')); }, 900);
      listen();
    }

    function listen() {
      var mine = ++run;
      rec = new SR();
      rec.lang = langNow;
      rec.interimResults = true;
      rec.continuous = true;             // a pause for thought is not the end
      rec.maxAlternatives = 1;
      rec.onstart = function () { if (mine === run) opened(); };
      rec.onresult = function (e) { if (mine === run) result(e); };
      rec.onerror = function (e) { if (mine === run) trouble(e.error); };
      rec.onend = function () { if (mine === run) ended(); };
      began = Date.now();
      try { rec.start(); } catch (e) { fail('input.voiceDown'); }
    }

    function opened() {
      if (state !== 'asking') return;    // a restart
      state = 'on';
      clearTimeout(asking);
      if (field) write('');
      listening(true);
      name();
      say(t('search.listening') + ' ' + t('input.voiceHint'), true);
      quiet = setTimeout(finish, SILENT);
      longest = setTimeout(finish, LONGEST);
      if (o.onStart) o.onStart();
    }

    function result(e) {
      if (state !== 'on' && state !== 'ending') return;
      var was = heard;
      heard = read(e);
      hasty = 0;
      if (heard === was) return;         // delivered again: no new words, so it doesn't buy more time
      var text = join(carried, heard);
      write(text);
      flash();
      if (o.onText) o.onText(text, !!e.results[e.results.length - 1].isFinal);
      if (state === 'ending') return;
      clearTimeout(quiet);
      quiet = setTimeout(finish, QUIET);
    }

    // The visitor is done: wait for the last words, then search
    function finish() {
      if (state === 'asking') { cancel(); return; }
      if (state !== 'on') return;
      state = 'ending';
      clearTimeout(quiet);
      var mine = run;
      guard = setTimeout(function () { if (mine === run) done(); }, 1500);    // Safari sometimes never says it stopped
      try { rec.stop(); } catch (e) { done(); }
    }

    function ended() {
      if (failed) { fail(failed); return; }
      if (state === 'ending') { done(); return; }
      if (state === 'asking') { fail('input.voiceDown'); return; }
      // The browser stopped by itself. Go on listening: our own silence timer is still running.
      // Ending at once, again and again, means it can't listen at all.
      if (Date.now() - began < 500 && ++hasty > 3) { fail('input.voiceDown'); return; }
      carried = join(carried, heard);
      heard = '';
      listen();
    }

    function trouble(code) {
      if (code === 'no-speech') { if (!carried && !heard) state = 'ending'; return; }       // onend follows
      var key = { 'not-allowed': touch() ? 'input.voiceDeniedPhone' : 'input.voiceDenied', 'service-not-allowed': 'input.voiceOff', 'audio-capture': 'input.voiceNoMic', 'language-not-supported': 'input.voiceLang', network: 'input.voiceDown' }[code];
      if (!key) return;                  // 'aborted': another tab took the microphone, onend decides
      if (code === 'network' && (carried || heard)) { state = 'ending'; return; }            // search with what we have
      failed = key;
      // onend should follow; a few browsers skip it
      var mine = run;
      guard = setTimeout(function () { if (mine === run) fail(key); }, 400);
    }

    function close() {
      var old = rec;
      run++;
      rec = null;
      [quiet, longest, guard, asking].forEach(clearTimeout);
      var was = state === 'on' || state === 'ending';
      if (was) listening(false);
      state = 'off';
      if (talking === api) talking = null;
      name();
      if (old) try { old.abort(); } catch (e) { /* it had ended */ }
      if (was && o.onEnd) o.onEnd();
    }

    function done() {
      var text = join(carried, heard).trim();
      if (!text) { fail('input.voiceNothing'); return; }
      close();
      say('');
      write(text);
      if (o.onSubmit) o.onSubmit(text);
    }

    function fail(key) {
      var text = t(key);
      close();
      if (field && !field.value) write(before);
      say(text);
      if (o.onError) o.onError(text);
    }

    // keep: the visitor took over the field, so it stays as it is
    function cancel(keep) {
      if (state === 'off') return;
      close();
      say('');
      if (keep !== true) write(before);
    }

    function relabel() {
      var moved = langNow !== (val(o.lang) || 'en-US');
      if (state !== 'off' && moved) { cancel(); start(); } else if (state === 'on') listening(true);
      if (state === 'off') say('');      // a message in the old language
      name();
    }

    /* ── Signals ── */
    // Before the page's own Esc (which may clear the field), after FFLayers' (an open dialog).
    window.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || (state === 'off' && !(bubble && bubble.textContent))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (state === 'off') say(''); else cancel();
    }, true);
    // Opening something else ends it: a trailer must not be taken for the visitor
    document.addEventListener('click', function (e) {
      if (form ? form.contains(e.target) : e.target === field) return;
      if (button && button.contains(e.target)) return;
      if (state === 'off') say(''); else cancel();
    }, true);
    document.addEventListener('visibilitychange', function () { if (document.hidden && state !== 'asking') cancel(); });
    window.addEventListener('pagehide', function () { cancel(); });
    if (field) field.addEventListener('input', function (e) {
      if (!e.isTrusted) return;
      if (state === 'off') say(''); else cancel(true);
    });
    if (form) form.addEventListener('submit', function () { cancel(true); say(''); }, true);
    if (button) {
      button.hidden = !SR;
      button.addEventListener('click', function () { if (state === 'off') start(); else finish(); });
    }

    var api = { start: start, stop: finish, cancel: cancel, relabel: relabel, supported: !!SR, on: function () { return state !== 'off'; } };
    name();
    return api;
  }

  /* ═══ PHOTO AND SONG ══════════════════════════════════════════════════════ */

  var API = '/api/vibe-check';
  var SIDE = 1024;             // longest side sent
  var LIMIT = 45000;           // usual answer: 8 to 15 seconds
  var SLOW = 14000;            // from here on say that it takes long

  var ICON = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    photo: '<path d="M3.5 8h4l1.600-2.500h5.800L16.500 8h4v11h-17z"/><circle cx="12" cy="13" r="3.300"/>'
  };
  function icon(id, size) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[id] + '</svg>';
  }

  var SPOTIFY = /^(?:https?:\/\/)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]+)/i;
  var SHORT = /^(?:https?:\/\/)?(spotify\.link|spotify\.app\.link)\/[\w-]+/i;
  var YOUTUBE = /^(?:https?:\/\/)?(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\//i;

  var OURS = /(^|\/\/|\.)(spotify\.com|youtube\.com|youtu\.be)(\/|$)/i;          // the right site, but no song: its front page, a channel

  /* The song's address from whatever was pasted: "Listen to … https://…", spotify:track:…, a
     link with tracking codes. '' when it is neither Spotify nor YouTube.
     YouTube always goes out as music.youtube.com: the server reads the title from the first
     200,000 characters of a page, and on www.youtube.com it comes after 800,000. */
  function songLink(text) {
    var list = String(text || '').trim().split(/\s+/), i, s, m, u, id;
    for (i = 0; i < list.length; i++) {
      s = list[i].replace(/^[<("'“«]+|[>)"'”».,]+$/g, '');
      if ((m = /^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]+)$/i.exec(s)) || (m = SPOTIFY.exec(s))) return 'https://open.spotify.com/' + m[1].toLowerCase() + '/' + m[2];
      if ((m = SHORT.exec(s))) return m[0].replace(/^(?!https?:)/i, 'https://').replace(/^http:/i, 'https:');
      if (!YOUTUBE.test(s)) continue;
      try { u = new URL(s.replace(/^(?!https?:)/i, 'https://')); } catch (e) { continue; }
      m = /^\/(?:shorts|live|embed|v)\/([\w-]{11})/.exec(u.pathname) || (/youtu\.be$/i.test(u.hostname) && /^\/([\w-]{11})/.exec(u.pathname));
      id = m ? m[1] : u.searchParams.get('v');
      if (id && /^[\w-]{11}$/.test(id)) return 'https://music.youtube.com/watch?v=' + id;
      id = u.searchParams.get('list');
      if (id && /^[\w-]+$/.test(id)) return 'https://music.youtube.com/playlist?list=' + id;
    }
    return '';
  }

  function Trouble(key) { this.key = key; }

  /* The photo as a JPEG of at most SIDE px, upright, plus a small square for the results. */
  function redraw(file) {
    var url = URL.createObjectURL(file), img = new Image();
    var heic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name || '');
    function canvas(w, h, sx, sy, sw, sh) {
      var c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = w; c.height = h;
      g.fillStyle = '#fff';                // what is transparent would turn black, and black has a mood
      g.fillRect(0, 0, w, h);
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      return c;
    }
    return new Promise(function (ok, no) {
      img.onload = ok;
      img.onerror = no;
      img.src = url;
    }).then(function () {
      var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, SIDE / Math.max(w, h)), s = Math.min(w, h);
      if (!w || !h) throw 0;
      var big = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), 0, 0, w, h);
      var thumb = canvas(96, 96, (w - s) / 2, (h - s) / 2, s, s).toDataURL('image/jpeg', 0.8);
      return new Promise(function (ok) { big.toBlob(ok, 'image/jpeg', 0.86); }).then(function (blob) {
        if (!blob) throw 0;
        return { blob: blob, thumb: thumb };
      });
    }).then(function (r) { URL.revokeObjectURL(url); return r; }, function () {
      URL.revokeObjectURL(url);
      throw new Trouble(heic ? 'input.photoHeic' : 'input.photoBad');
    });
  }

  function post(body, json, signal) {
    var opts = { method: 'POST', body: body, signal: signal };
    if (json) opts.headers = { 'Content-Type': 'application/json' };
    return fetch(API, opts).then(function (r) {
      if (r.ok) return r.json();
      throw new Trouble(r.status === 404 ? 'vibe.errFail' : r.status === 413 ? 'input.photoBad' : r.status === 429 ? 'acct.tooMany' : 'input.down');
    });
  }

  function plain(s) {                      // the server passes on what it read in a page's source
    var box = document.createElement('textarea');
    box.innerHTML = String(s || '');
    return box.value.replace(/\s+/g, ' ').trim();
  }
  // The server cuts the description at 140 characters: end at a sentence, else at a word
  function tidy(s) {
    var text = plain(s), m = /^.{30,}?[.!?](?=\s|$)/.exec(text);
    if (m) return m[0];
    return text.length < 138 ? text : text.replace(/[\s,;:]+\S*$/, '') + '…';
  }
  // "Blinding Lights — The Weeknd · After Hours · Song · 2020" → "Blinding Lights, The Weeknd"
  function songName(s) {
    var text = plain(s), at = text.indexOf(' — '), title = at < 0 ? text : text.slice(0, at), by = at < 0 ? '' : text.slice(at + 3), m;
    if ((m = /^Listen to (.+?)(?: - (?:Album|Single|EP|Compilation) by (.+?))? \| Spotify$/i.exec(title)) || (m = /^(.+?) - (?:Album|Single|EP|Compilation) by (.+?) \| Spotify$/i.exec(title))) return m[1] + (m[2] ? ', ' + m[2] : '');
    title = title.replace(/\s*[([][^)\]]*\b(official|lyrics?|audio|video|visualizer)\b[^)\]]*[)\]]/ig, '') || title;
    by = by.indexOf(' · ') > 0 ? by.split(' · ')[0] : by;
    return title + (by && by.length <= 40 && !/[.:•]/.test(by) && title.indexOf(by) < 0 ? ', ' + by : '');
  }

  var made = {};                           // kind → its dialog

  function dialog(kind) {
    var o = null, run = 0, ctl = null, steps = [], photo = null, preview = '', over = 0, opener = null, state = '', sending = '';
    var id = kind === 'photo' ? 'inputPhoto' : 'inputSong';

    var layer = document.createElement('div');
    layer.id = id + 'Overlay';
    layer.className = 'fx-layer ffin';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-labelledby', id + 'Title');
    layer.innerHTML =
      '<div class="fx-box ffin-box">' +
        '<div class="fx-box-head"><h2 class="fx-d" id="' + id + 'Title"></h2><button type="button" class="fx-icbtn" data-do="close">' + icon('close', 22) + '</button></div>' +
        '<form class="fx-scroll ffin-body" novalidate>' +
          (kind === 'photo'
            ? '<p class="ffin-line"></p>' +
              '<div class="ffin-frame"><img alt="" hidden><span class="ffin-scan fx-skel"></span><div class="ffin-drop">' + icon('photo', 30) + '<span></span></div></div>' +
              '<input type="file" accept="image/*" data-file hidden><input type="file" accept="image/*" capture="environment" data-camera hidden>'
            : '<label class="ffin-line" for="' + id + 'Link"></label>' +
              '<input class="fx-field" id="' + id + 'Link" type="text" inputmode="url" dir="ltr" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search" maxlength="500" placeholder="open.spotify.com/track/…" aria-describedby="' + id + 'Bad ' + id + 'Note" data-autofocus>' +
              '<span class="ffin-scan fx-skel"></span>') +
          '<p class="ffin-now" role="status"></p>' +
          '<p class="fx-msg fx-msg--bad" id="' + id + 'Bad" role="alert"></p>' +
          '<div class="ffin-acts"><button type="' + (kind === 'photo' ? 'button' : 'submit') + '" class="fx-btn fx-btn--main" data-do="go"></button><button type="button" class="fx-btn" data-do="other"></button><button type="button" class="fx-btn" data-do="cancel"></button></div>' +
          '<p class="ffin-note" id="' + id + 'Note"></p>' +
        '</form>' +
      '</div>';
    function $(sel) { return layer.querySelector(sel); }
    var ui = {
      title: $('h2'), close: $('[data-do="close"]'), line: $('.ffin-line'), now: $('.ffin-now'), bad: $('[role="alert"]'), note: $('.ffin-note'),
      go: $('[data-do="go"]'), other: $('[data-do="other"]'), cancel: $('[data-do="cancel"]'), form: $('form'),
      frame: $('.ffin-frame'), img: $('img'), file: $('[data-file]'), camera: $('[data-camera]'), drop: $('.ffin-drop span'), link: $('.fx-field')
    };
    if (kind === 'photo') ui.frame.appendChild(ui.now);       // the status sits where a subtitle would
    function t(key, vars) { return o.t(key, vars); }
    function isOpen() { return layer.classList.contains('open'); }

    /* ── States: ready · work · failed. `again`: the same photo can be sent once more ── */
    function show(next, key, again) {
      var had = layer.contains(document.activeElement), phone = touch();
      state = next;
      layer.setAttribute('data-state', next);
      steps.forEach(clearTimeout);
      steps = [];
      ui.bad.textContent = key ? t(key) : '';
      ui.now.textContent = '';
      ui.go.hidden = ui.other.hidden = next === 'work';
      ui.cancel.hidden = next !== 'work';
      if (kind === 'photo') {
        ui.go.setAttribute('data-act', again ? 'again' : 'pick');
        ui.go.textContent = t(again ? 'vibe.retry' : key ? 'input.photoOther' : 'input.photoPick');
        ui.other.setAttribute('data-act', again ? 'pick' : 'camera');
        ui.other.textContent = t(again ? 'input.photoOther' : 'input.photoTake');
        if (!again && !phone) ui.other.hidden = true;
        ui.img.hidden = !preview;
        ui.frame.classList.toggle('is-empty', !preview);
      } else {
        ui.go.textContent = t(key && again ? 'vibe.retry' : 'input.go');
        ui.other.hidden = true;
        ui.link.readOnly = next === 'work';
        if (key && !again) ui.link.setAttribute('aria-invalid', 'true'); else ui.link.removeAttribute('aria-invalid');
      }
      if (!had) return;
      // The pressed button is gone: go to what takes its place
      if (next === 'work') ui.cancel.focus({ preventScroll: true });
      else if (key && !again && ui.link && !phone) { ui.link.focus(); ui.link.select(); }
      else if (key || document.activeElement === document.body || !document.activeElement.getClientRects().length) ui.go.focus({ preventScroll: true });
    }
    function at(ms, key) { steps.push(setTimeout(function () { ui.now.textContent = t(key); }, ms)); }

    function setPreview(blob) {
      if (preview) URL.revokeObjectURL(preview);
      preview = blob ? URL.createObjectURL(blob) : '';
      if (preview) ui.img.src = preview; else if (ui.img) ui.img.removeAttribute('src');
    }

    function stop() {
      run++;
      if (ctl) ctl.abort();
      ctl = null;
    }

    /* ── Sending ── */
    function send(make) {
      stop();
      var mine = run, mineCtl = ctl = new AbortController(), timer;
      show('work');
      ui.now.textContent = t(kind === 'photo' ? 'vibe.ph.scan' : 'input.songRead');
      at(kind === 'photo' ? 4000 : 2000, 'vibe.ph.match');
      at(SLOW, 'input.slow');
      var late = new Promise(function (ok, no) { timer = setTimeout(function () { mineCtl.abort(); no(new Trouble('input.timeout')); }, LIMIT); });
      Promise.race([make(mineCtl.signal, function () { return mine === run; }), late]).then(function (d) {
        clearTimeout(timer);
        if (mine !== run) return;          // cancelled or closed: a late answer has nothing to say
        arrived(d);
      }, function (err) {
        clearTimeout(timer);
        if (mine !== run) return;
        ctl = null;
        var known = err instanceof Trouble, key = known ? err.key : 'cin.errSub';
        var own = /^input\.(photoBad|photoHeic|songNone)$/.test(key);          // trying the same thing again won't help
        if (own) { photo = null; setPreview(null); }
        show('failed', key, !own);
        if (!known) ui.bad.textContent = t('cin.errTitle') + '. ' + t('cin.errSub');
      });
    }

    function arrived(d) {
      var movies = (d && Array.isArray(d.movies) ? d.movies : []).filter(function (m) { return m && m.id; });
      if (!movies.length) { ctl = null; show('failed', 'vibe.errFail', true); return; }
      var song = kind === 'song', saw = song ? songName(d.vibeSource) : tidy(d.vibeSource);
      // The page behind the link couldn't be read, so the AI only saw an address: those films are a guess
      if (song && (!saw || /^https?:/i.test(saw))) { ctl = null; show('failed', 'input.songNone'); return; }
      var reply = {
        kind: kind, movies: movies, saw: saw, thumb: photo && !song ? photo.thumb : '',
        heading: t(song ? 'input.resSong' : 'input.resPhoto'),
        note: saw ? t(song ? 'input.heard' : 'input.saw', { text: '⁨' + saw + '⁩' }) : '',       // isolated: an English sentence in an Arabic page
        reasons: d.reasons || {}, tags: d.tags || {}, vibeTags: d.vibeTags || {}, refinements: d.suggestedRefinements || [], message: d.message || null
      };
      var tell = o.onResults;
      close();
      if (tell) tell(reply);
    }

    function pick(file) {
      if (!file || state === 'work') return;
      if (file.type && !/^image\//i.test(file.type)) { photo = null; setPreview(null); show('failed', 'input.photoBad'); return; }
      photo = null;
      setPreview(null);
      send(function (signal, current) {
        return redraw(file).then(function (r) {
          if (!current()) throw 0;
          photo = r;
          setPreview(r.blob);
          ui.img.hidden = false;
          ui.frame.classList.remove('is-empty');
          return post(form(r.blob), false, signal);
        });
      });
    }
    function form(blob) {
      var fd = new FormData();
      fd.append('type', 'image');
      fd.append('image', blob, 'photo.jpg');
      return fd;
    }
    function search() {
      var url = songLink(ui.link.value);
      var text = ui.link.value.trim();
      if (!url) { show('failed', !text ? 'vibe.errNoLink' : OURS.test(text) ? 'input.songNone' : 'input.songBad'); return; }
      sending = JSON.stringify({ type: 'music', url: url });
      send(function (signal) { return post(sending, true, signal); });
    }

    /* ── Controls ── */
    function choose(input) { input.value = ''; input.click(); }          // emptied: the same file again still counts as a change
    function act(what) {
      if (what === 'pick') choose(ui.file);
      else if (what === 'camera') choose(ui.camera);
      else if (!photo) choose(ui.file);                 // the time ran out before the photo was open
      else send(function (signal) { return post(form(photo.blob), false, signal); });
    }
    layer.addEventListener('click', function (e) {
      if (e.target === layer) { close(); return; }
      var b = e.target.closest('button'), what = b && b.getAttribute('data-do');
      if (what === 'close') close();
      else if (what === 'cancel') { stop(); photo = null; setPreview(null); show('ready'); }
      else if (what && kind === 'photo') act(b.getAttribute('data-act'));
      else if (!b && kind === 'photo' && state !== 'work' && e.target.closest('.ffin-frame')) act('pick');
    });
    ui.form.addEventListener('submit', function (e) { e.preventDefault(); if (kind === 'song' && state !== 'work') search(); });

    if (kind === 'photo') {
      [ui.file, ui.camera].forEach(function (input) { input.addEventListener('change', function () { pick(input.files[0]); }); });
      document.addEventListener('paste', function (e) {
        var file = isOpen() && e.clipboardData && [].filter.call(e.clipboardData.files, function (f) { return /^image\//.test(f.type); })[0];
        if (file) { e.preventDefault(); pick(file); }
      });
      // The whole dialog takes the photo: a near miss would make the browser open the file instead of the page
      layer.addEventListener('dragenter', function (e) { e.preventDefault(); over++; layer.classList.add('is-over'); });
      layer.addEventListener('dragleave', function () { if (--over <= 0) { over = 0; layer.classList.remove('is-over'); } });
      layer.addEventListener('dragover', function (e) { e.preventDefault(); e.dataTransfer.dropEffect = state === 'work' ? 'none' : 'copy'; });
      layer.addEventListener('drop', function (e) {
        e.preventDefault();
        over = 0;
        layer.classList.remove('is-over');
        if (state === 'work') return;
        if (e.dataTransfer.files[0]) pick(e.dataTransfer.files[0]);
        else show('failed', 'input.photoBad');                          // a picture dragged from another site arrives as an address
      });
    } else {
      ui.link.addEventListener('input', function () { if (state === 'failed') show('ready'); });
    }

    /* ── Open and close ── */
    function close() { layer.classList.remove('open'); closed(); }
    // Also when something else took the `open` class away
    function closed() {
      if (!state) return;
      stop();
      state = '';
      steps.forEach(clearTimeout);
      setTimeout(function () { if (!state) { photo = null; setPreview(null); } }, 400);      // once it is out of sight
      if (window.FFLayers) return;
      document.documentElement.classList.remove('fx-locked');
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    }
    function words() {
      ui.title.textContent = t(kind === 'photo' ? 'vibe.photoTip' : 'vibe.musicTip');
      ui.close.setAttribute('aria-label', t('results.close'));
      ui.cancel.textContent = t('acct.cancel');
      ui.line.textContent = t(kind === 'photo' ? 'input.photoLine' : 'vibe.musicPrompt');
      ui.note.textContent = t(kind === 'photo' ? 'input.photoKeep' : 'input.songHow');
      if (ui.drop) ui.drop.textContent = t('input.photoDrop');
    }
    function open(options) {
      if (talking) talking.cancel();
      stop();
      o = options;
      photo = null;
      setPreview(null);
      if (ui.link) ui.link.value = '';
      words();
      ui.form.scrollTop = 0;
      show('ready');
      if (!window.FFLayers) opener = document.activeElement;
      void layer.offsetWidth;              // a layer built this moment would open without its transition
      layer.classList.add('open');
      if (window.FFLayers) return;
      document.documentElement.classList.add('fx-locked');
      (ui.link && !touch() ? ui.link : ui.go).focus({ preventScroll: true });
    }

    document.body.appendChild(layer);
    new MutationObserver(function () { if (!isOpen()) closed(); }).observe(layer, { attributes: true, attributeFilter: ['class'] });
    // A first visit's language can arrive after the dialog is open.
    new MutationObserver(function () { if (!isOpen()) return; words(); if (state === 'ready') show('ready'); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    // Esc, Back, focus and the scroll lock are FFLayers' work. Without it, the basics.
    if (window.FFLayers) window.FFLayers.watch(layer, { id: id, close: close });
    else document.addEventListener('keydown', function (e) {
      if (!isOpen()) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      var list = [].filter.call(layer.querySelectorAll('button, .fx-field'), function (x) { return x.getClientRects().length; });
      var edge = e.shiftKey ? list[0] : list[list.length - 1];
      if (document.activeElement !== edge && layer.contains(document.activeElement)) return;
      e.preventDefault();
      (e.shiftKey ? list[list.length - 1] : list[0]).focus();
    }, true);

    return { open: open, close: close };
  }

  function opens(kind) {
    return function (o) {
      var d = made[kind] || (made[kind] = dialog(kind));
      d.open(o);
      return { close: d.close };
    };
  }

  window.FFInputs = { voice: voice, photo: opens('photo'), song: opens('song') };
})();
