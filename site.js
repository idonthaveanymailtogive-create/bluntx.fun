/* BluntX marketing pages. Theme, menu, and the homepage handoff to the scanner.
   The scanner and Traplight do not load this file. */
(function () {
  'use strict';

  var KEY = 'bluntx-theme';
  var CHAINS = ['solana', 'ethereum', 'base', 'bsc', 'arbitrum', 'polygon', 'optimism', 'avalanche', 'sonic', 'blast', 'linea', 'abstract', 'berachain', 'tron', 'sui', 'ton', 'hyperliquid', 'aptos'];
  var SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  var EVM_RE = /^0x[0-9a-fA-F]{40}$/;
  var TRON_RE = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
  var SUI_RE = /^0x[0-9a-fA-F]{1,64}::\w+::\w+$/;
  var TON_RE = /^(?:[EU]Q[A-Za-z0-9_-]{46}|-?\d:[0-9a-fA-F]{64})$/;
  var LEGACY = {
    'how-it-works': '/how.html',
    'checks': '/how.html',
    'how': '/how.html#scoring',
    'extension': '/extension.html',
    'faq': '/faq.html'
  };

  function storedTheme() {
    try {
      var v = localStorage.getItem(KEY);
      if (v === 'light' || v === 'dark') return v;
    } catch (e) {}
    return null;
  }
  function systemTheme() {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) return 'light';
    } catch (e) {}
    return 'dark';
  }
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f3f4f6' : '#070809');
    var btn = document.getElementById('bx-theme');
    if (btn) btn.setAttribute('aria-label', theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
  }

  applyTheme(storedTheme() || systemTheme());

  function detect(addr) {
    if (EVM_RE.test(addr)) return 'evm';
    if (SUI_RE.test(addr)) return 'sui';
    if (TON_RE.test(addr)) return 'ton';
    if (TRON_RE.test(addr)) return 'tron';
    if (SOL_RE.test(addr)) return 'solana';
    if (/^[A-Za-z0-9_:.\-]{20,140}$/.test(addr)) return 'other';
    return null;
  }
  function extract(text) {
    text = (text || '').trim();
    var m = text.match(/0x[0-9a-fA-F]{1,64}::\w+::\w+/) || text.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/) ||
      text.match(/[EU]Q[A-Za-z0-9_-]{46}/) || text.match(/(?:^|[^1-9A-HJ-NP-Za-km-z])(T[1-9A-HJ-NP-Za-km-z]{33})(?![1-9A-HJ-NP-Za-km-z])/) ||
      text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);
    if (!m) return text;
    return m[1] || m[0];
  }
  function isScanHash(raw) {
    if (!raw || raw.length > 300) return false;
    var body = raw;
    var m = raw.match(/^([a-z]+):(.+)$/);
    if (m && raw.indexOf('0x') !== 0 && CHAINS.indexOf(m[1]) >= 0) body = m[2];
    return !!detect(body);
  }
  function scanUrl(raw) {
    raw = String(raw || '').trim();
    if (!raw) return '/scanner/#mint';
    if (raw.length > 300) return null;
    var chain = '';
    var body = raw;
    var m = raw.match(/^([a-z]+):(.+)$/i);
    if (m && raw.indexOf('0x') !== 0 && CHAINS.indexOf(m[1].toLowerCase()) >= 0) {
      chain = m[1].toLowerCase();
      body = m[2];
    }
    var addr = extract(body);
    if (!detect(addr)) return null;
    return '/scanner/#' + encodeURIComponent(chain ? chain + ':' + addr : addr);
  }

  (function redirectLegacy() {
    var path = location.pathname;
    if (path !== '/' && path !== '/index.html') return;
    if (!location.hash || location.hash === '#') return;
    var raw;
    try { raw = decodeURIComponent(location.hash.slice(1)); } catch (e) { return; }
    if (LEGACY[raw]) { location.replace(LEGACY[raw]); return; }
    if (isScanHash(raw)) location.replace('/scanner/' + location.hash);
  })();

  function onReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  function initTheme() {
    var btn = document.getElementById('bx-theme');
    applyTheme(document.documentElement.getAttribute('data-theme') || 'dark');
    if (btn) {
      btn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        try { localStorage.setItem(KEY, next); } catch (e) {}
        applyTheme(next);
      });
    }
    try {
      var mq = window.matchMedia('(prefers-color-scheme: light)');
      var onChange = function () {
        if (storedTheme()) return;
        applyTheme(mq.matches ? 'light' : 'dark');
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    } catch (e) {}
  }

  function initMenu() {
    var drawer = document.getElementById('bx-drawer');
    var summary = document.getElementById('bx-menu');
    var panel = document.getElementById('bx-panel');
    var scrim = document.getElementById('bx-scrim');
    var closeBtn = document.getElementById('bx-panel-close');
    if (!drawer || !summary || !panel) return;

    function setOpen(next) {
      if (next) drawer.setAttribute('open', '');
      else drawer.removeAttribute('open');
      sync();
    }
    function sync() {
      var open = !!drawer.open;
      summary.setAttribute('aria-expanded', open ? 'true' : 'false');
      summary.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      document.documentElement.classList.toggle('bx-menu-open', open);
    }
    function focusables() {
      return Array.prototype.filter.call(panel.querySelectorAll('a[href], button:not([disabled])'), function (el) {
        return el.offsetParent !== null || el === document.activeElement;
      });
    }
    drawer.addEventListener('toggle', function () {
      sync();
      if (drawer.open && closeBtn) closeBtn.focus();
    });
    if (scrim) scrim.addEventListener('click', function () { setOpen(false); summary.focus(); });
    if (closeBtn) closeBtn.addEventListener('click', function () { setOpen(false); summary.focus(); });
    panel.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a');
      if (a) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (!drawer.open) return;
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); summary.focus(); return; }
      if (e.key !== 'Tab') return;
      var list = focusables();
      if (!list.length) return;
      var first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    window.addEventListener('resize', function () {
      if (drawer.open && window.matchMedia('(min-width: 960px)').matches) setOpen(false);
    });
    sync();
  }

  function initScan() {
    var form = document.getElementById('bx-scan');
    var input = document.getElementById('bx-addr');
    var error = document.getElementById('bx-scan-error');
    if (!form || !input) return;
    function showError(text) {
      if (!error) return;
      error.textContent = text;
      error.hidden = !text;
    }
    input.addEventListener('input', function () { showError(''); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var url = scanUrl(input.value);
      if (!url) { showError('Enter a token address. A contract or mint address is enough.'); input.focus(); return; }
      location.assign(url);
    });
  }

  function norm(p) {
    if (!p) return '/';
    p = p.replace(/index\.html$/, '');
    if (!/\.[a-z0-9]+$/i.test(p) && p.charAt(p.length - 1) !== '/') p += '/';
    return p;
  }
  function markCurrent() {
    var path = norm(location.pathname);
    var links = document.querySelectorAll('[data-bx-menu] a[href]');
    Array.prototype.forEach.call(links, function (a) {
      var href = a.getAttribute('href') || '';
      a.removeAttribute('aria-current');
      if (!href || href.charAt(0) === '#' || href.indexOf('#') !== -1) return;
      var linkPath;
      try {
        var u = new URL(href, location.origin);
        if (u.origin !== location.origin) return;
        linkPath = u.pathname;
      } catch (e) { return; }
      if (norm(linkPath) === path) a.setAttribute('aria-current', 'page');
    });
    // Highlight the tool (and the Tools dropdown button) that holds the current page.
    Array.prototype.forEach.call(document.querySelectorAll('.bx-acc-item'), function (item) {
      var here = !!item.querySelector('a[aria-current="page"]');
      var btn = item.querySelector('.bx-acc-btn');
      if (btn) btn.classList.toggle('is-current', here);
    });
    var dd = document.getElementById('bx-dd-btn');
    if (dd) dd.classList.toggle('is-current', !!document.querySelector('#bx-dd-panel a[aria-current="page"]'));
  }

  // Tools accordion: every tool starts collapsed; opening one closes the others.
  function initAccordion() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-bx-acc]'), function (group) {
      var buttons = group.querySelectorAll('.bx-acc-btn');
      function setOpen(btn, open) {
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        var sub = document.getElementById(btn.getAttribute('aria-controls'));
        if (sub) sub.hidden = !open;
      }
      Array.prototype.forEach.call(buttons, function (btn) {
        setOpen(btn, false);
        btn.addEventListener('click', function () {
          var willOpen = btn.getAttribute('aria-expanded') !== 'true';
          Array.prototype.forEach.call(buttons, function (other) { if (other !== btn) setOpen(other, false); });
          setOpen(btn, willOpen);
        });
      });
    });
  }

  // Desktop: Tools dropdown (click or Enter/Space to open; Escape, outside click or tabbing away closes).
  function initDropdown() {
    var wrap = document.getElementById('bx-dd');
    var btn = document.getElementById('bx-dd-btn');
    var panel = document.getElementById('bx-dd-panel');
    if (!wrap || !btn || !panel) return;
    function setOpen(open) {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      panel.hidden = !open;
    }
    btn.addEventListener('click', function () { setOpen(btn.getAttribute('aria-expanded') !== 'true'); });
    document.addEventListener('click', function (e) {
      if (!wrap.contains(e.target)) setOpen(false);
    });
    wrap.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); setOpen(false); btn.focus(); }
    });
    wrap.addEventListener('focusout', function (e) {
      if (e.relatedTarget && !wrap.contains(e.relatedTarget)) setOpen(false);
    });
  }

  function initScroll() {
    var nav = document.getElementById('bx-nav');
    if (!nav) return;
    function onScroll() { nav.classList.toggle('is-scrolled', window.scrollY > 8); }
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  onReady(function () {
    var yr = document.getElementById('yr');
    if (yr) yr.textContent = String(new Date().getFullYear());
    initTheme();
    initMenu();
    initAccordion();
    initDropdown();
    initScan();
    markCurrent();
    initScroll();
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('/sw.js').catch(function () {});
      });
    }
  });
})();
