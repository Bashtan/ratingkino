/* ═══════════════════════════════════════════════════════════════════════════
   One stack for everything that opens above the page: Esc, Back, focus and
   scroll lock. Shared by every page. Loaded in <head>, synchronously and first,
   so its listeners run before the page's own.

     FFLayers.watch(elementOrSelector, {
       id:      'film',                 // default: the element's id
       close:   fn,                     // closes it the way its ✕ does
       open:    'open' | fn(el) → bool, // class name, or a test. Default 'open'
       label:   'text' | fn → text,     // aria-label, unless it has aria-labelledby
       dialog:  true,                   // role, focus moves in, stays in, returns
       lock:    true,                   // the page behind doesn't scroll
       history: true,                   // Back closes it
       url:     fn → string | null      // address while open; null keeps the address
     });
     FFLayers.step(id, undo, url)       // a move inside a layer: Back calls undo()
     FFLayers.top()                     // id of what is on top, or null
     FFLayers.closeAll()
     FFLayers.onBase(fn)                // Forward to an entry whose layer is gone:
                                        // fn(url) may reopen it (or return a promise)

   A page opens and closes its layers exactly as before, by changing a class,
   `hidden` or `style` on the element. This file watches those, keeps `stack`
   (what is open, bottom to top), and makes everything else follow:
     scan()    element states → stack, inert, lock, focus. Before the next paint.
     settle()  stack → browser history. Once, after the tick, so closing one layer
               and opening another is one entry swapped, not two.
   Each entry we add carries its depth as history.state.fx. ✕ and Esc go back
   over the layer's entries; Back arrives as popstate and closes what is above.
   A popstate that was about layers is not passed on to the page's own handlers.

   Popovers (menus, lists): dialog: false, lock: false, history: false.
   A closed layer is inert, so it can't be focused in the same statement that
   opens it: mark the control with data-autofocus instead, or wait a frame.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var root = document.documentElement, H = window.history;
  var native = { push: H.pushState, replace: H.replaceState, go: H.go };
  var CONTROLS = 'a[href], area[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable], [tabindex]';
  var NO_KEYBOARD = /^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/;
  var MOVE_MS = 1500;      // a history move that takes longer isn't coming

  var layers = [];         // everything registered
  var waiting = [];        // registered before its element was parsed or built
  var stack = [];          // open now: { layer, undo + url (a step), at, addr, moved }
  var baseFns = [];

  var at = 0;              // depth of the current history entry: 0 is the page itself
  var shown = null;        // the stack entry the current history entry belongs to
  var home = here();       // the address with nothing open
  var moving = '';         // a history move on its way: 'ours', 'page' or ''
  var moveTimer = 0, timer = 0;
  var lost = null;         // on an entry whose layer is gone: { depth, pending }
  var spare = false;       // the page itself added an entry since we last settled
  var carry = null;        // a replaceState the page meant for the entry we are going back to
  var undoing = false;
  var turn = 0;            // goes up whenever a layer opens or closes

  function here() { return location.pathname + location.search + location.hash; }
  function depth() { var s = H.state; return s && s.fx > 0 ? s.fx | 0 : 0; }
  function report(err) { setTimeout(function () { throw err; }); }   // one broken callback must not break the rest

  // The page's own state with our depth in it. At depth 0 we leave no trace.
  function stamp(state, n) {
    if (!state || typeof state !== 'object') return n ? { fx: n } : state === undefined ? null : state;
    var out = {}, keys = 0;
    for (var k in state) if (k !== 'fx') { out[k] = state[k]; keys++; }
    if (n) out.fx = n;
    return n || keys || !('fx' in state) ? out : null;
  }
  function replace(state, url) { native.replace.call(H, state, '', url); }

  /* ── What is open ── */
  function showing(L) {
    var el = L.el;
    if (!el || !el.isConnected) return false;
    return typeof L.open === 'function' ? !!L.open(el) : el.classList.contains(L.open);
  }
  function rows() { return stack.filter(function (x) { return x.layer.history; }); }
  function modal() {                                 // the topmost dialog
    for (var i = stack.length - 1; i >= 0; i--) if (stack[i].layer.dialog) return stack[i].layer;
    return null;
  }
  // The topmost dialog and the popovers open above it: where focus may be.
  function zones(L) {
    var out = [L.el], past = false;
    stack.forEach(function (x) {
      if (x.layer === L) past = true;
      else if (past && !L.el.contains(x.layer.el)) out.push(x.layer.el);
    });
    return out;
  }
  function inside(list, el) { return list.some(function (z) { return z.contains(el); }); }

  // Closed and opened again within one tick: still open, but a new visit.
  function blinked(L, recs) {
    return typeof L.open === 'string' && recs.some(function (r) {
      return r.target === L.el && r.attributeName === 'class' && (' ' + (r.oldValue || '').replace(/\s+/g, ' ') + ' ').indexOf(' ' + L.open + ' ') < 0;
    });
  }
  function lastChange(L, recs) {
    for (var i = recs.length - 1; i >= 0; i--) if (recs[i].target === L.el) return i;
    return -1;
  }

  // Reads every layer's state and brings the stack and the page in line with it.
  // Safe to call at any time; does nothing when nothing changed.
  function scan(news) {
    var recs = (news || []).concat(mo.takeRecords()), closed = [], opened = [];
    if (waiting.length) waiting = waiting.filter(function (L) { return !mount(L); });

    layers.forEach(function (L) {
      var now = showing(L), again;
      if (!now) L.leaving = false;
      now = now && !L.leaving;
      again = now && L.on && blinked(L, recs);
      if (L.on && (!now || again)) { closed.push(L); L.on = false; }
      if (now && !L.on) { opened.push(L); L.on = true; L.again = again; L.seq = lastChange(L, recs); }
    });
    if (!closed.length && !opened.length) return;
    turn++;

    var focused = document.activeElement;
    var adrift = !focused || focused === document.body || closed.some(function (L) { return L.el.contains(focused); });
    closed.sort(function (a, b) { return place(a) - place(b); });
    opened.sort(function (a, b) { return a.seq - b.seq; });
    opened.forEach(function (L) { L.openers = origin(L); });

    stack = stack.filter(function (x) { return closed.indexOf(x.layer) < 0; });
    opened.forEach(function (L) { stack.push({ layer: L, at: 0 }); dress(L); });

    closed.concat(opened).forEach(function (L) {
      if (!L.el) return;
      if (L.on) L.el.removeAttribute('inert'); else L.el.setAttribute('inert', '');
    });
    lock(stack.some(function (x) { return x.layer.lock; }));
    schedule();

    // A menu left open inside something that closed goes with it.
    var orphans = stack.filter(function (x) {
      var P = x.layer;
      return !P.history && opened.indexOf(P) < 0 && closed.some(function (L) { return L.el.contains(P.el) || (P.openers[0] && L.el.contains(P.openers[0])); });
    });
    orphans.forEach(function (x) { shut(x.layer); });

    var top = modal();
    if (top && opened.indexOf(top) >= 0) enter(top, 8);
    else if (adrift && closed.length) giveBack(closed, top);
    if (orphans.length) scan();
  }
  function place(L) {
    for (var i = 0; i < stack.length; i++) if (stack[i].layer === L) return i;
    return -1;
  }

  // Closes a layer through the page's own closer.
  function shut(L) {
    if (!showing(L)) return;
    L.leaving = true;
    try {
      if (L.close) L.close(L.el);
      else if (typeof L.open === 'string') L.el.classList.remove(L.open);
    } catch (err) { report(err); }
    clearTimeout(L.timer);
    if (!showing(L)) { L.leaving = false; return; }
    // It closes after an animation, or refused to: if it is still open then, it counts again.
    L.timer = setTimeout(function () { L.leaving = false; scan(); }, 1000);
  }

  /* ── Scroll lock (html.fx-locked, ff-ui.css) ── */
  var locked = false, lockY = 0, drift = null;
  // iOS before 16 scrolls the page under a dialog whatever `overflow` says.
  var leaky = 'ontouchstart' in window && !(window.CSS && CSS.supports && CSS.supports('overscroll-behavior', 'contain'));
  function lock(on) {
    if (on === locked) return;
    locked = on;
    if (on) { lockY = window.scrollY; drift = null; }
    root.classList.toggle('fx-locked', on);
    if (leaky) document[on ? 'addEventListener' : 'removeEventListener']('touchmove', holdPage, { passive: false });
    // The phone's keyboard can push the page while a field in the layer has focus.
    // Undo that, but never a scroll the page asked for (the logo goes to the top).
    if (!on && drift !== null && window.scrollY === drift && drift !== lockY) window.scrollTo({ top: lockY, behavior: 'instant' });
  }
  window.addEventListener('scroll', function () {
    if (locked && (leaky || isField(document.activeElement))) drift = window.scrollY;
  }, { passive: true });
  function holdPage(e) {
    if (e.touches.length > 1 || !e.cancelable) return;
    for (var el = e.target; el && el !== document.body && el !== root; el = el.parentElement) {
      if (el.type === 'range') return;
      var cs = getComputedStyle(el);
      if (/auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) return;
      if (/auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) return;
    }
    e.preventDefault();
  }

  /* ── Focus ── */
  var pressed = null, pressedAt = 0, frame = null;
  // The second half of a double click is meant for what the first half hit. If that opened
  // or closed a layer, it would land on the new scrim and close it again, or on a film card
  // under the old one. Same place, within half a second: dropped. (detail 0: the keyboard.)
  var tap = { x: 0, y: 0, at: 0, turn: 0 };
  function echo(e) {
    if (!e.isTrusted || !e.detail || tap.turn === turn || Date.now() - tap.at > 500 || Math.abs(e.clientX - tap.x) > 12 || Math.abs(e.clientY - tap.y) > 12) return false;
    e.preventDefault();                                // a mousedown would also move the focus
    e.stopImmediatePropagation();
    return true;
  }
  window.addEventListener('mousedown', echo, true);
  // Safari doesn't focus a button that is clicked, so the opener is remembered here.
  window.addEventListener('click', function (e) {
    if (echo(e)) { tap.at = Date.now(); return; }
    tap = { x: e.clientX, y: e.clientY, at: Date.now(), turn: turn };
    pressed = e.target && e.target.closest ? e.target.closest(CONTROLS) : null;
    pressedAt = Date.now();
  }, true);

  function isField(el) {
    if (!el || !el.matches) return false;
    return el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && !NO_KEYBOARD.test(el.type));
  }
  function touch() { return window.matchMedia('(pointer: coarse)').matches; }
  function focus(el) { el.focus({ preventScroll: true }); return document.activeElement === el; }
  function reachable(el) {
    return el.isConnected && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  }
  function tabbable(box) {
    return [].filter.call(box.querySelectorAll(CONTROLS), function (el) {
      if (el.tabIndex < 0 || !reachable(el)) return false;
      if (el.type !== 'radio' || !el.name || el.checked) return true;      // Tab stops once per radio group
      var group = [].filter.call(box.querySelectorAll('input[type="radio"]'), function (r) { return r.name === el.name && r.form === el.form; });
      return group[0] === el && !group.some(function (r) { return r.checked; });
    });
  }
  // Scrolled out of sight inside the layer. Measured in layout positions, which a
  // transform doesn't change: a sheet that is still sliding in is off the screen.
  function topOf(el) { for (var y = 0; el; el = el.offsetParent) y += el.offsetTop; return y; }
  function outOfSight(el, box) {
    for (var p = el.parentElement; p && p !== box.parentElement; p = p.parentElement) {
      if (!/auto|scroll/.test(getComputedStyle(p).overflowY)) continue;
      var y = topOf(el) - topOf(p) - p.scrollTop;
      if (y >= p.clientHeight || y + el.offsetHeight <= 0) return true;
    }
    return false;
  }

  // What to focus when a layer closes: the control that opened it. If that sits in
  // another layer (Roulette → film), what opened that one comes next, and so on.
  function origin(L) {
    var el = document.activeElement, owner = null;
    if (!el || el === document.body || L.el.contains(el)) el = Date.now() - pressedAt < 5000 ? pressed : null;
    if (!el || L.el.contains(el)) return L.again ? L.openers : [];
    layers.forEach(function (P) {
      if (P !== L && P.el && P.el.contains(el) && (!owner || owner.el.contains(P.el))) owner = P;
    });
    return [el].concat(owner ? owner.openers : []).filter(function (x, i, all) { return x.isConnected && all.indexOf(x) === i; });
  }

  function enter(L, left) {
    if (modal() !== L || inside(zones(L), document.activeElement)) return;
    var noFields = touch(), el = L.el.querySelector('[autofocus], [data-autofocus]');
    // With reduced motion the contents turn visible one frame after the layer itself.
    if (left && !(el ? reachable(el) : tabbable(L.el).length)) { setTimeout(function () { enter(L, left - 1); }, 60); return; }
    var ok = function (x) { return x.tagName !== 'IFRAME' && !(noFields && isField(x)); };   // a focused field opens the keyboard
    if (!el || !reachable(el) || !ok(el)) {
      el = tabbable(L.el).filter(ok)[0];
      if (!el || outOfSight(el, L.el)) {
        el = L.box || L.el;
        if (!el.hasAttribute('tabindex')) { el.tabIndex = -1; el.style.outline = 'none'; }
      }
    }
    // Some overlays stay invisible for the first frames of their transition.
    if (!focus(el) && left) setTimeout(function () { enter(L, left - 1); }, 60);
  }

  function giveBack(closed, top) {
    var noFields = touch(), allowed = top && zones(top), list = [], el;
    closed.forEach(function (L) { list = list.concat(L.openers); });
    for (var i = 0; i < list.length; i++) {
      if (reachable(list[i]) && !(noFields && isField(list[i])) && (!allowed || inside(allowed, list[i]))) { focus(list[i]); return; }
    }
    if (top) { enter(top, 0); return; }
    el = document.activeElement;
    if (el && el !== document.body && el.blur) el.blur();    // not left typing into something invisible
  }

  function onTab(e) {
    var top = modal();
    if (!top) return;
    var back = e.shiftKey, cur = document.activeElement, areas = zones(top), n = areas.length, i = -1, list, next;
    areas.forEach(function (z, k) { if (z.contains(cur)) i = k; });
    if (i >= 0) {
      // Something further on in the same area: the browser's own Tab is right.
      if (tabbable(areas[i]).some(function (x) { return x !== cur && cur.compareDocumentPosition(x) & (back ? 2 : 4) && !(back && x.contains(cur)); })) return;
    } else i = back ? 0 : n - 1;
    e.preventDefault();
    for (var k = 1; k <= n; k++) {
      list = tabbable(areas[(i + (back ? -k : k) + n * 2) % n]);
      if ((next = list[back ? list.length - 1 : 0])) { next.focus(); return; }
    }
    enter(top, 0);
  }

  // Keys pressed inside an embedded player never reach this page. If Tab walks out
  // of one to the page behind the dialog, bring it back.
  window.addEventListener('blur', function () {
    setTimeout(function () { var el = document.activeElement; frame = el && el.tagName === 'IFRAME' ? el : null; });
  });
  window.addEventListener('pointerdown', function () { frame = null; }, true);
  document.addEventListener('focusin', function (e) {
    var from = frame, top = modal(), list;
    frame = null;
    if (!from || !top || !inside(zones(top), from) || inside(zones(top), e.target)) return;
    list = tabbable(top.el);
    var next = list[e.target.compareDocumentPosition(top.el) & 4 ? list.length - 1 : 0];
    if (next) next.focus();
  });

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) { scan(); onTab(e); return; }
    if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return;    // Esc that cancels a half-typed Chinese word
    scan();
    if (!stack.length) return;
    // Only the top layer hears it: the page has Esc handlers of its own.
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;                                                    // holding Esc closes one
    shut(stack[stack.length - 1].layer);
    scan();
  }, true);

  /* ── History ── */
  function urlOf(x) {
    if (x.undo) return x.url;
    return typeof x.layer.url === 'function' ? x.layer.url() : x.layer.url;
  }
  // The address to put on the i-th open entry when it takes another one's place in
  // the history: its own, else that of what is under it.
  function address(list, i) {
    if (i < 0) return home;
    var x = list[i];
    if (!x.addr) x.own = urlOf(x);
    return (x.own && (x.addr || x.own)) || address(list, i - 1);
  }
  // A shared link opens /?movie=1 itself. The page under the film must not keep that
  // address, or a reload after closing the film opens it again.
  function withoutOwn(url) {
    var now = new URL(location.href), own = {}, drop = [];
    if (!url) return here();
    new URL(url, location.href).searchParams.forEach(function (v, k) { own[k.toLowerCase()] = v; });
    now.searchParams.forEach(function (v, k) { if (own[k.toLowerCase()] === v) drop.push(k); });
    if (!drop.length) return here();
    drop.forEach(function (k) { now.searchParams.delete(k); });
    return now.pathname + now.search + now.hash;
  }

  function schedule() { if (!timer) timer = setTimeout(settle); }

  function settle() {
    timer = 0;
    scan();
    if (moving) return;                                  // its popstate brings us back here
    var list = rows(), want = list.length, top;

    if (lost) {
      if (want <= lost.depth && lost.pending) return;    // a handler is still fetching the film
      if (!want) { at = 0; replace(stamp(H.state, 0), home); }
      lost = null;
    }
    // Entries below a closed one move down: their history entries are put right on arrival.
    list.forEach(function (x, i) {
      var n = i < at ? i + 1 : 0;
      if (x.at !== n) { x.at = n; x.moved = n > 0; }
    });
    if (want < at) { go(want - at); return; }

    if (carry) {
      if (carry.landed) {
        replace(stamp(carry.state, at), carry.url);
        if (at) { shown = list[at - 1]; shown.addr = here(); shown.moved = false; }
      }
      carry = null;
    }
    if (at && list[at - 1] !== shown) {
      replace(stamp(H.state, at), address(list, at - 1));
      wrote(list[at - 1]);
    }
    while (at < want && add(list)) { /* one entry per layer or step */ }
    spare = false;
    if (!at) { home = here(); H.scrollRestoration = 'auto'; }
    if ((top = modal()) && (!document.activeElement || document.activeElement === document.body)) enter(top, 0);   // a step redrew what had focus
  }
  function wrote(x) { shown = x; x.at = at; x.moved = false; x.addr = here(); }

  function add(list) {
    var x = list[at];
    x.own = urlOf(x);
    try {
      if (spare) {                                       // the page added an entry for this layer itself: use that one
        x.own = x.own || here();
        replace(stamp(H.state, at + 1), x.own);
        spare = false;
      } else {
        if (!at) {
          home = withoutOwn(x.own);
          if (home !== here()) replace(H.state, home);
          // Coming back must not scroll: the page never moved, or the logo just sent it to the top.
          H.scrollRestoration = 'manual';
        }
        native.push.call(H, { fx: at + 1 }, '', x.own || undefined);
      }
    } catch (err) { return false; }                      // Safari refuses after 100 entries in a few seconds
    at++;
    wrote(x);
    return true;
  }

  function go(n) {
    moving = 'ours';
    expect();
    native.go.call(H, n);
  }
  function expect() { clearTimeout(moveTimer); moveTimer = setTimeout(stuck, MOVE_MS); }
  // The browser ignored the move. Make do with the entry we are on. Asking again could
  // go back twice and leave the site, if the first move was only late.
  function stuck() {
    moving = '';
    at = Math.min(depth(), rows().length);
    shown = null;
    replace(stamp(H.state, at), at ? undefined : home);
    schedule();
  }

  // The browser is on an entry of depth n.
  function arrive(n, e) {
    var was = at, ours = moving === 'ours', gone, left;
    clearTimeout(moveTimer);
    moving = '';
    lost = null;
    scan();
    at = n;
    if (ours && carry) carry.landed = true;

    gone = stack.filter(function (x) { return x.at > n; });
    var closing = gone.filter(function (x) { return !x.undo; }).map(function (x) { return x.layer; });
    // Menus opened above a layer that closes go too.
    var from = stack.indexOf(gone[0]);
    var menus = closing.length ? stack.slice(from).filter(function (x) { return !x.layer.history; }) : [];
    stack = stack.filter(function (x) { return !(x.undo && gone.indexOf(x) >= 0); });
    left = rows().filter(function (x) { return gone.indexOf(x) < 0; });
    shown = n && left[n - 1] && left[n - 1].at === n && !left[n - 1].moved ? left[n - 1] : null;

    menus.reverse().forEach(function (x) { shut(x.layer); });
    gone.slice().reverse().forEach(function (x) {
      if (!x.undo) { shut(x.layer); return; }
      if (closing.indexOf(x.layer) >= 0) return;         // its layer closes as well: nothing to go back to
      undoing = true;
      try { x.undo(); } catch (err) { report(err); }
      undoing = false;
    });
    scan();

    var stray = !ours && n > was && n > rows().length;
    // The page's own popstate handlers must not act on a move that was about layers.
    if (e && (ours || gone.length || stray)) e.stopImmediatePropagation();
    if (stray) offer();
    schedule();
  }

  // Forward, to an entry whose layer has been closed: the page may open it again.
  function offer() {
    var mine = lost = { depth: rows().length, pending: false }, later = [];
    baseFns.forEach(function (fn) {
      try { var r = fn(here()); if (r && typeof r.then === 'function') later.push(r); } catch (err) { report(err); }
    });
    if (!later.length) return;
    function done() { mine.pending = false; if (lost === mine) schedule(); }
    mine.pending = true;
    Promise.all(later).then(done, done);
  }

  window.addEventListener('popstate', function (e) { arrive(depth(), e); }, true);
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;                            // back from another site, page kept alive
    moving = '';
    if (depth() !== at) arrive(depth()); else schedule();
  });

  // The page may write history too. Its state keeps our depth, so entries stay countable.
  H.replaceState = function (state, title, url) {
    // Closing code often resets the address right after closing. That is meant for the
    // page, but the closed layer's entry is still the current one: repeat it on arrival.
    var open = rows().filter(function (x) { return showing(x.layer); }).length;
    native.replace.call(H, stamp(state, at), title, url);
    if (open < at && !lost) carry = { state: state, url: url };
    else if (shown) shown.addr = here();
    else if (!at) home = here();
  };
  H.pushState = function (state, title, url) {
    if (!at) home = here();
    native.push.call(H, stamp(state, at), title, url);
    spare = true;
    schedule();
  };
  ['back', 'forward', 'go'].forEach(function (name) {
    var fn = H[name];
    H[name] = function (n) {
      if (name !== 'go' || n) { moving = moving || 'page'; expect(); }
      return fn.apply(H, arguments);
    };
  });

  // Reloaded or restored with layers open: nothing is open now, so start clean.
  if (depth()) replace(stamp(H.state, 0));
  H.scrollRestoration = 'auto';                          // may be left over from add()

  /* ── Registering ── */
  var mo = new MutationObserver(scan);

  function dress(L) {
    // Some overlays are only the backdrop, with the dialog proper as their child.
    L.box = L.el.hasAttribute('role') ? L.el : [].filter.call(L.el.children, function (x) { return /dialog$/.test(x.getAttribute('role')); })[0] || L.el;
    if (L.dialog) {
      if (!L.box.hasAttribute('role')) L.box.setAttribute('role', 'dialog');
      L.box.setAttribute('aria-modal', 'true');
    }
    var text = typeof L.label === 'function' ? L.label() : L.label;
    if (text && !L.box.hasAttribute('aria-labelledby')) L.box.setAttribute('aria-label', text);
  }
  function mount(L) {
    L.el = typeof L.target === 'string' ? document.querySelector(L.target) : L.target;
    if (!L.el) return false;
    if (!L.id) L.id = L.el.id;
    layers.push(L);
    dress(L);
    if (!showing(L)) L.el.setAttribute('inert', '');
    mo.observe(L.el, { attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'hidden'] });
    return true;
  }
  function watch(target, o) {
    o = o || {};
    var L = {
      target: target, id: o.id || (typeof target === 'string' ? '' : target.id), open: o.open || 'open', close: o.close, label: o.label, url: o.url,
      dialog: o.dialog !== false, lock: o.lock !== false, history: o.history !== false, openers: [], on: false
    };
    var old = layers.concat(waiting).filter(function (x) { return L.id ? x.id === L.id : x.target === target; })[0];
    if (old) {
      // Registered again, perhaps on every open: the latest options count.
      var el = typeof target === 'string' ? document.querySelector(target) : target;
      if (old.el && old.el === el) {
        ['open', 'close', 'label', 'url', 'dialog', 'lock', 'history'].forEach(function (k) { old[k] = L[k]; });
        dress(old);
        scan();
        return;
      }
      // The module built a new element: forget the old one.
      var other = function (x) { return x !== old; };
      layers = layers.filter(other);
      waiting = waiting.filter(other);
      stack = stack.filter(function (x) { return x.layer !== old; });
      lock(stack.some(function (x) { return x.layer.lock; }));
      schedule();
    }
    if (!mount(L)) waiting.push(L);
    scan();
  }
  function ready() {
    scan();
    mo.observe(document.body, { childList: true });      // layers built later, or removed while open
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();

  window.FFLayers = {
    watch: watch,
    step: function (id, undo, url) {
      if (undoing) return;                               // redrawing the previous film is not a new step
      scan();
      var L = layers.filter(function (x) { return x.id === id; })[0];
      if (!L || !L.on || !L.history) return;
      stack.push({ layer: L, undo: undo || function () {}, url: url || null, at: 0 });
      schedule();
    },
    top: function () { scan(); return stack.length ? stack[stack.length - 1].layer.id : null; },
    closeAll: function () {
      scan();
      stack.slice().reverse().forEach(function (x) { if (!x.undo) shut(x.layer); });
      scan();
    },
    onBase: function (fn) { baseFns.push(fn); }
  };

  /* ── Code that loads on first use ──
     window.FF_LAZY = { roulette: { js, css } }; FFLazy.get('roulette') resolves with
     window.FFRoulette (shareCard → FFShareCard). A failed load is tried again next time. */
  var loads = {};
  function load(tag, attrs) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement(tag);
      for (var k in attrs) el[k] = attrs[k];
      el.onload = resolve;
      el.onerror = function () { el.remove(); reject(new Error('could not load ' + (attrs.src || attrs.href))); };
      document.head.appendChild(el);
    });
  }
  window.FFLazy = {
    get: function (name) {
      var files = (window.FF_LAZY || {})[name], key = 'FF' + name.charAt(0).toUpperCase() + name.slice(1);
      if (!files) return Promise.reject(new Error('FF_LAZY has no ' + name));
      if (!loads[name]) {
        loads[name] = Promise.all([
          files.css && load('link', { rel: 'stylesheet', href: files.css }),
          window[key] || load('script', { src: files.js })
        ]).then(function () { return window[key]; });
        loads[name].catch(function () { delete loads[name]; });
      }
      return loads[name];
    }
  };
})();
