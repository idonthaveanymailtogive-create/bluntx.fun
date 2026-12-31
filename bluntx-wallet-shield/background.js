/* Counts requests and keeps the last plain-English explanation on this device. */
'use strict';
var OK = { eth_sendTransaction: 1, eth_signTypedData_v4: 1, eth_signTypedData_v3: 1, eth_signTypedData: 1, eth_sign: 1, personal_sign: 1, eth_signTransaction: 1 };
var UNS = { readonly: 1, frozen: 1, failed: 1, lying: 1 };
var rate = {};
var q = Promise.resolve();

function lim(k) {
  var t = Date.now();
  var a = (rate[k] || []).filter(function (x) { return t - x < 10000; });
  if (a.length >= 30) return false;
  a.push(t);
  rate[k] = a;
  if (Object.keys(rate).length > 200) rate = {};
  return true;
}
function upd(f) {
  q = q.then(function () { return chrome.storage.session.get('st'); }).then(function (r) {
    var s = r.st || { n: 0, u: {}, cf: 0, last: null };
    f(s);
    return chrome.storage.session.set({ st: s });
  }).catch(function () {});
}
chrome.runtime.onMessage.addListener(function (m, s) {
  try {
    if (!m || typeof m !== 'object' || !s || s.id !== chrome.runtime.id || !s.tab) return;
    if (!lim(s.tab.id + ':' + (s.frameId || 0))) return;
    if (m.t === 'seen' && OK[m.m]) {
      upd(function (x) {
        x.n++;
        x.last = {
          method: String(m.m).slice(0, 40),
          title: String(m.title || 'BluntX cannot read this request').slice(0, 120),
          detail: String(m.detail || 'BluntX cannot read this request').slice(0, 400),
          flags: Array.isArray(m.flags) ? m.flags.slice(0, 6).map(function (f) { return String(f).slice(0, 80); }) : []
        };
      });
    } else if (m.t === 'uns' && UNS[m.k]) {
      upd(function (x) { x.u[m.k] = (x.u[m.k] || 0) + 1; });
    } else if (m.t === 'cfgfail') {
      upd(function (x) { x.cf++; });
    }
  } catch (e) {}
});
