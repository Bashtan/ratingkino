/* ═══════════════════════════════════════
   The Vibe Dial — SHARED by / (Classic) and /cinematic/.

   "Set the mood": three sliders with 5 stops each (Cozy ↔ Intense, Funny ↔ Serious,
   Familiar ↔ Experimental). Native range inputs, so keyboards, screen readers and
   Arabic's right-to-left all work. The page runs the search (POST /api/vibe-dial).

   FFDial.mount(host, { t, toggleHost, toggleClass, onChange(dial), onReset(), onSee() })
     t          the page's translator
     toggleHost the row of chips the "Set the mood" button joins (it's first in the row);
     toggleClass that row's chip class. The panel opens in host, under the row
     onChange   a slider was let go; dial = { mood, tone, novelty }, -2 to 2, not all 0
     onReset    every slider is back in the middle
     onSee      "See the films" was pressed (for phones, where the results are below the fold)
   FFDial: value · summary · isSet · reset({silent}) · setVisible · setSee · relabel · placeToggle

   Needs /assets/ff-ui.css and /assets/dial.css.
   Loaded synchronously in <head> by both documents as ?v=<8-char content hash>.
   After editing run: node tools/hash-assets.mjs
   ═══════════════════════════════════════ */
(function () {
  'use strict';
  var AXES = [
    { key: 'mood',    neg: 'dial.cozy',     pos: 'dial.intense' },
    { key: 'tone',    neg: 'dial.funny',    pos: 'dial.serious' },
    { key: 'novelty', neg: 'dial.familiar', pos: 'dial.experimental' },
  ];
  var SETTLE_MS = 120;   // a held arrow key sends many changes: search once it rests
  var ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 6h9.500M17.500 6H21M3 12h2M10 12h11M3 18h10.500M18.500 18H21"/><circle cx="15" cy="6" r="2.500"/><circle cx="7.500" cy="12" r="2.500"/><circle cx="16" cy="18" r="2.500"/></svg>';

  var root, panel, toggle, resetBtn, seeBtn, opts, timer = 0, ranges = {};

  function value() {
    var d = {};
    AXES.forEach(function (a) { d[a.key] = Number(ranges[a.key].value); });
    return d;
  }
  function isSet() {
    var d = value();
    return AXES.some(function (a) { return d[a.key] !== 0; });
  }
  // "Cozy, Funny": the end each moved slider leans to.
  function summary() {
    var d = value();
    var ends = AXES.filter(function (a) { return d[a.key]; }).map(function (a) { return opts.t(d[a.key] < 0 ? a.neg : a.pos); });
    return ends.join(/[\u0600-\u06ff]/.test(ends[0]) ? '\u060c ' : /[\u4e00-\u9fff]/.test(ends[0]) ? '\u3001' : ', ');   // Arabic and Chinese have their own comma
  }
  function paint() {
    AXES.forEach(function (a) {
      var input = ranges[a.key], v = Number(input.value), row = input.parentNode;
      row.querySelector('[data-end="neg"]').classList.toggle('on', v < 0);
      row.querySelector('[data-end="pos"]').classList.toggle('on', v > 0);
      // Steps to each side of the middle: the stylesheet fills the track between the middle and the thumb.
      input.style.setProperty('--neg', Math.max(0, -v));
      input.style.setProperty('--pos', Math.max(0, v));
      input.setAttribute('aria-valuetext', v === 0 ? opts.t(a.neg) + ' – ' + opts.t(a.pos) : opts.t(v < 0 ? a.neg : a.pos) + ' ' + Math.abs(v) + '/2');
    });
    resetBtn.hidden = !isSet();
    toggle.classList.toggle('on', isSet());
  }
  function settled() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (isSet()) opts.onChange(value());
      else { setSee(false); opts.onReset(); }
    }, SETTLE_MS);
  }
  function relabel() {
    toggle.querySelector('span').textContent = opts.t('dial.open');
    resetBtn.textContent = opts.t('dial.reset');
    seeBtn.textContent = opts.t('dial.see');
    AXES.forEach(function (a) {
      var input = ranges[a.key], row = input.parentNode;
      row.querySelector('[data-end="neg"]').textContent = opts.t(a.neg);
      row.querySelector('[data-end="pos"]').textContent = opts.t(a.pos);
      input.setAttribute('aria-label', opts.t(a.neg) + ' – ' + opts.t(a.pos));
    });
    paint();
  }
  function reset(o) {
    AXES.forEach(function (a) { ranges[a.key].value = '0'; });
    paint();
    clearTimeout(timer);
    setSee(false);
    if (!(o && o.silent)) opts.onReset();
  }
  function setSee(on) { seeBtn.hidden = !on; }
  function setVisible(on) {
    root.hidden = toggle.hidden = !on;
    if (!on) { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); }
  }
  // Puts the button first in a chip row; for a page that rebuilds that row.
  function placeToggle(row) {
    if (toggle) row.insertBefore(toggle, row.firstChild);
  }

  function mount(host, options) {
    opts = options;
    root = host;
    root.classList.add('ffd');
    root.innerHTML =
      '<button class="ffd-toggle fx-chip ' + options.toggleClass + '" type="button" aria-expanded="false" aria-controls="ffdPanel">' + ICON + '<span></span></button>' +
      '<div class="ffd-panel" id="ffdPanel" hidden>' +
        AXES.map(function (a) {
          return '<div class="ffd-row"><span class="ffd-end" data-end="neg"></span>' +
            '<input class="ffd-range" type="range" min="-2" max="2" step="1" value="0" data-axis="' + a.key + '">' +
            '<span class="ffd-end" data-end="pos"></span></div>';
        }).join('') +
        '<div class="ffd-foot"><button class="ffd-see fx-btn" type="button" hidden></button><button class="ffd-reset fx-btn" type="button" hidden></button></div>' +
      '</div>';
    panel = root.querySelector('.ffd-panel');
    toggle = root.querySelector('.ffd-toggle');
    resetBtn = root.querySelector('.ffd-reset');
    seeBtn = root.querySelector('.ffd-see');
    placeToggle(options.toggleHost);
    root.querySelectorAll('.ffd-range').forEach(function (input) {
      ranges[input.dataset.axis] = input;
      input.addEventListener('input', paint);
      input.addEventListener('change', settled);
    });
    toggle.addEventListener('click', function () {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    resetBtn.addEventListener('click', function () { reset(); });
    seeBtn.addEventListener('click', function () { opts.onSee(); });
    relabel();
  }

  window.FFDial = { mount: mount, value: value, summary: summary, isSet: isSet, reset: reset, setVisible: setVisible, setSee: setSee, relabel: relabel, placeToggle: placeToggle };
})();
