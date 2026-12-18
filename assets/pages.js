/* ═══════════════════════════════════════
   Puts the side pages (about, ratings, affiliates, contact; privacy's heading and footer) into the
   language chosen on the site: localStorage rk_lang. English is the page's own HTML, so a search
   engine, a visitor with scripts off or a missing translation all get English.

   The text is in /assets/pages-i18n-<language>.js, fetched only for another language, and only that one.

     data-i18n="key"        the element's text. "Write to {mail}" puts its child marked
                            data-slot="mail" in the gap; other children are dropped.
     data-i18n-aria="key"   its aria-label
     data-n="8.7", "50%"    a number, written the way the language writes it
     <time datetime="…">    a date, the same
     data-other             hidden in English, shown in any other language

   Loaded synchronously in <head>. After editing run: node tools/hash-assets.mjs
   ═══════════════════════════════════════ */
(function () {
  'use strict';
  var HTML_LANG = { es: 'es', fr: 'fr', zh: 'zh-CN', ar: 'ar', uk: 'uk', de: 'de', sv: 'sv', no: 'nb' };
  var TEXT = {      // tools/hash-assets.mjs keeps the ?v= current
    es: '/assets/pages-i18n-es.js?v=75be8b1b',
    fr: '/assets/pages-i18n-fr.js?v=d2fec616',
    zh: '/assets/pages-i18n-zh.js?v=d22b8828',
    ar: '/assets/pages-i18n-ar.js?v=8a67476d',
    uk: '/assets/pages-i18n-uk.js?v=4822f95b',
    de: '/assets/pages-i18n-de.js?v=932a3867',
    sv: '/assets/pages-i18n-sv.js?v=d8d49def',
    no: '/assets/pages-i18n-no.js?v=68eaa06a'
  };
  var WAIT_MS = 2500;
  var root = document.documentElement, code = '';
  try { code = localStorage.getItem('rk_lang') || ''; } catch (e) { /* storage blocked: English */ }
  if (!HTML_LANG.hasOwnProperty(code)) return;

  function show() { root.classList.remove('pg-wait'); }

  function fill(el, text) {
    var slots = {};
    el.querySelectorAll('[data-slot]').forEach(function (s) { slots[s.getAttribute('data-slot')] = s; });
    el.textContent = '';
    text.split(/(\{\w+\})/).forEach(function (bit) {
      var slot = bit.charAt(0) === '{' && slots[bit.slice(1, -1)];
      if (bit) el.appendChild(slot || document.createTextNode(bit));
    });
  }

  function apply() {
    var table = window.FF_PAGES && window.FF_PAGES[code];
    if (table) {
      var locale = code === 'ar' ? 'ar-u-nu-latn' : HTML_LANG[code];   // Arabic with the digits the site uses
      root.lang = HTML_LANG[code];
      root.dir = code === 'ar' ? 'rtl' : 'ltr';
      document.querySelectorAll('[data-i18n]').forEach(function (el) {
        var text = table[el.getAttribute('data-i18n')];
        if (text) fill(el, text);
      });
      var h1 = document.querySelector('h1[data-i18n]');
      if (h1) document.title = h1.textContent.replace(/\u00AD/g, '') + ' | FindFilm.ai';
      document.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
        var text = table[el.getAttribute('data-i18n-aria')];
        if (text) el.setAttribute('aria-label', text);
      });
      document.querySelectorAll('[data-n]').forEach(function (el) {
        var raw = el.getAttribute('data-n'), percent = /%$/.test(raw), n = parseFloat(raw), digits = (raw.split('.')[1] || '').replace('%', '').length;
        el.textContent = new Intl.NumberFormat(locale, { style: percent ? 'percent' : 'decimal', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(percent ? n / 100 : n);
      });
      document.querySelectorAll('time[datetime]').forEach(function (el) {
        el.textContent = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(el.getAttribute('datetime')));
      });
      document.querySelectorAll('[data-other]').forEach(function (el) { el.hidden = !table[el.getAttribute('data-i18n')]; });
    }
    show();
  }

  root.classList.add('pg-wait');
  setTimeout(show, WAIT_MS);   // English rather than nothing on a connection that stalls
  var s = document.createElement('script');
  s.src = TEXT[code];
  s.onload = function () { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply); else apply(); };
  s.onerror = show;
  document.head.appendChild(s);
})();
