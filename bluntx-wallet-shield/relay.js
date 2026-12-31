/* Isolated-world relay. Request details stay in the extension on this device. */
(function () {
  'use strict';
  var TO = '*';
  try { TO = window.origin === 'null' ? '*' : location.origin; } catch (e) {}
  var OK = { eth_sendTransaction: 1, eth_signTypedData_v4: 1, eth_signTypedData_v3: 1, eth_signTypedData: 1, eth_sign: 1, personal_sign: 1, eth_signTransaction: 1 };
  var UNS = { readonly: 1, frozen: 1, failed: 1, lying: 1 };
  var good = false, tries = 0, win = [], uw = [];

  function lim(a, n) {
    var t = Date.now();
    while (a.length && t - a[0] >= 10000) a.shift();
    if (a.length >= n) return false;
    a.push(t);
    return true;
  }
  function send(m) { try { chrome.runtime.sendMessage(m); } catch (e) {} }
  function site() {
    try {
      var a = location.ancestorOrigins;
      if (window !== window.top && a && a.length) {
        var o = a[a.length - 1];
        if (o && o !== 'null') return new URL(o).hostname;
      }
    } catch (e) {}
    return location.hostname;
  }
  function post(c, status) {
    try { postMessage({ bxws: 'cfg', enabled: c.enabled !== false, paused: (c.paused || []).indexOf(site()) >= 0, status: status }, TO); } catch (e) {}
  }
  function fail() {
    if (good) return;
    post({ enabled: false }, 'unavailable');
    send({ t: 'cfgfail' });
    if (tries < 3) setTimeout(load, [500, 2000, 5000][tries++]);
  }
  function load() {
    var p;
    try { p = chrome.storage.local.get(['enabled', 'paused']); } catch (e) { return fail(); }
    p.then(function (c) { good = true; post(c, 'ok'); }, fail);
  }
  load();
  try { chrome.storage.onChanged.addListener(load); } catch (e) {}
  addEventListener('message', function (e) {
    try {
      var d = e.data;
      if (e.source !== window || !d || typeof d !== 'object') return;
      if (d.bxws === 'seen') {
        if (typeof d.m === 'string' && OK[d.m] && lim(win, 10)) {
          send({
            t: 'seen',
            m: d.m,
            title: typeof d.title === 'string' ? d.title.slice(0, 120) : 'BluntX cannot read this request',
            detail: typeof d.detail === 'string' ? d.detail.slice(0, 400) : 'BluntX cannot read this request',
            flags: Array.isArray(d.flags) ? d.flags.slice(0, 6).map(function (x) { return String(x).slice(0, 80); }) : []
          });
        }
      } else if (d.bxws === 'unsupported') {
        if (typeof d.k === 'string' && UNS[d.k] && lim(uw, 8)) send({ t: 'uns', k: d.k });
      }
    } catch (err) {}
  });
})();
