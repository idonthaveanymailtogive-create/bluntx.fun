/* Pass-through wallet wrapper. A fault here must never block, change, or delay the original request. */
(function () {
  'use strict';
  try {
    if (window.__bxws) return;
    Object.defineProperty(window, '__bxws', { value: 1 });
  } catch (e) { return; }

  var H = { eth_sendTransaction: 1, eth_signTypedData_v4: 1, eth_signTypedData_v3: 1, eth_signTypedData: 1, eth_sign: 1, personal_sign: 1, eth_signTransaction: 1 };
  var cfg = { enabled: true, paused: false };
  var ours = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  var recs = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  var refs = [];
  var depth = 0;

  function origin() {
    try { return window.origin === 'null' ? '*' : location.origin; } catch (e) { return '*'; }
  }
  function explain(req) {
    try {
      if (window.BluntXWalletDecode && window.BluntXWalletDecode.explainProviderRequest) {
        return window.BluntXWalletDecode.explainProviderRequest(req);
      }
    } catch (e) {}
    return { ok: false, title: 'BluntX cannot read this request', detail: 'BluntX cannot read this request', flags: [] };
  }
  function note(req) {
    try {
      var explained = explain(req);
      postMessage({
        bxws: 'seen',
        m: req && req.method,
        title: explained.title,
        detail: explained.detail,
        flags: explained.flags || []
      }, origin());
    } catch (e) {}
  }
  function report(k) {
    try { postMessage({ bxws: 'unsupported', k: k }, origin()); } catch (e) {}
  }

  try {
    addEventListener('message', function (e) {
      try {
        var d = e.data;
        if (e.source === window && d && d.bxws === 'cfg') cfg = { enabled: d.enabled !== false, paused: !!d.paused };
      } catch (err) {}
    });
  } catch (e) {}

  function mk(original) {
    var wrapped = function (req) {
      try {
        if (!depth && cfg.enabled && !cfg.paused && req && H[req.method]) note(req);
      } catch (e) {}
      depth++;
      try { return original.apply(this, arguments); }
      finally { depth--; }
    };
    try { if (ours) ours.add(wrapped); } catch (e) {}
    return wrapped;
  }

  function pdesc(p) {
    try {
      for (var o = Object.getPrototypeOf(p); o; o = Object.getPrototypeOf(o)) {
        var d = Object.getOwnPropertyDescriptor(o, 'request');
        if (d) return d;
      }
    } catch (e) {}
    return null;
  }
  function bad(p, k) {
    try { if (recs) recs.set(p, { bad: 1 }); } catch (e) {}
    report(k);
  }
  function wrap(p) {
    try {
      if (!p || (typeof p !== 'object' && typeof p !== 'function')) return;
      var r = recs ? recs.get(p) : null;
      if (r && r.bad) return;
      var own = Object.getOwnPropertyDescriptor(p, 'request');
      var d = own || pdesc(p);
      if (!d) return;
      if (d.get) {
        if (r && own && own.get === r.g) return;
        if (own && !own.configurable) return bad(p, 'readonly');
        var cache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
        var g = function () {
          var f = d.get.call(this);
          try {
            if (typeof f !== 'function' || (ours && ours.has(f))) return f;
            var x = cache ? cache.get(f) : null;
            if (!x) { x = mk(f); if (cache) cache.set(f, x); }
            return x;
          } catch (e) { return f; }
        };
        try {
          Object.defineProperty(p, 'request', { get: g, set: d.set, enumerable: d.enumerable, configurable: d.configurable });
          if (Object.getOwnPropertyDescriptor(p, 'request').get !== g) throw 0;
        } catch (e) { return bad(p, Object.isFrozen(p) ? 'frozen' : 'failed'); }
        if (!r) refs.push(typeof WeakRef !== 'undefined' ? new WeakRef(p) : { deref: function () { return p; } });
        try { if (recs) recs.set(p, { g: g }); } catch (e) {}
        return;
      }
      var f = p.request;
      if (typeof f !== 'function') return;
      if (r && (f === r.w || (ours && ours.has(f)))) return;
      var w = mk(f);
      var lying = 0;
      try {
        if (own) Object.defineProperty(p, 'request', { value: w });
        else Object.defineProperty(p, 'request', { value: w, writable: d.writable, enumerable: d.enumerable, configurable: d.configurable });
        if (p.request !== w) { lying = 1; throw 0; }
      } catch (e) {
        return bad(p, lying ? 'lying' : Object.isFrozen(p) ? 'frozen' : own && !own.configurable && !own.writable ? 'readonly' : 'failed');
      }
      if (!r) refs.push(typeof WeakRef !== 'undefined' ? new WeakRef(p) : { deref: function () { return p; } });
      try { if (recs) recs.set(p, { w: w }); } catch (e) {}
    } catch (e) {}
  }
  function scan() {
    try { wrap(window.ethereum); var ps = window.ethereum && window.ethereum.providers; if (Array.isArray(ps)) ps.forEach(wrap); } catch (e) {}
    for (var i = 0; i < refs.length; i++) {
      var p = refs[i].deref();
      if (p) try { wrap(p); } catch (e) {}
    }
  }
  try { addEventListener('eip6963:announceProvider', function (e) { try { wrap(e.detail && e.detail.provider); } catch (err) {} }); } catch (e) {}
  try { addEventListener('ethereum#initialized', scan); } catch (e) {}
  scan();
  var t0 = Date.now();
  var slow = 0;
  var iv = setInterval(tick, 50);
  function tick() {
    try { scan(); } catch (e) {}
    var elapsed = Date.now() - t0;
    if (elapsed >= 30000) clearInterval(iv);
    else if (elapsed >= 5000 && !slow) { slow = 1; clearInterval(iv); iv = setInterval(tick, 250); }
  }
})();
