/* Popup uses textContent only so a hostile page cannot inject formatting. */
'use strict';
function $(i) { return document.getElementById(i); }
function text(id, value) { var n = $(id); if (n) n.textContent = value == null ? '' : String(value); }

chrome.storage.local.get(['enabled', 'paused']).then(async function (c) {
  try {
    var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    var t = tabs[0];
    var h = '';
    try { h = new URL(t.url).hostname; } catch (e) { h = 'Unknown'; }
    var ps = c.paused || [];
    $('on').checked = c.enabled !== false;
    $('pause').checked = ps.indexOf(h) >= 0;
    text('h', h);
    $('on').onchange = function () { chrome.storage.local.set({ enabled: $('on').checked }); };
    $('pause').onchange = function () {
      ps = $('pause').checked ? Array.from(new Set(ps.concat([h]))) : ps.filter(function (x) { return x !== h; });
      chrome.storage.local.set({ paused: ps });
    };
  } catch (e) {}
});

chrome.storage.session.get('st').then(function (r) {
  var s = r.st || { u: {} };
  var k = Object.keys(s.u || {}).reduce(function (a, key) { return a + (s.u[key] || 0); }, 0);
  text('n', 'Signing requests seen: ' + (s.n || 0));
  text('u', 'Unsupported providers: ' + k + (s.cf ? ' | config read failures: ' + s.cf : ''));
  var last = s.last;
  if (!last) {
    text('lt', 'No signing request explained yet.');
    text('ld', '');
    text('lf', '');
    return;
  }
  text('lt', last.title || 'BluntX cannot read this request');
  text('ld', last.detail || 'BluntX cannot read this request');
  text('lf', (last.flags || []).join(' · '));
}).catch(function () {
  text('n', 'Signing requests seen: Unknown');
});
