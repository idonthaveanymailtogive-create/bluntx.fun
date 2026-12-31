/* Contract Lab (T05). Reuses core.js gather() and BluntXAnalyzers.contractLabReport().
   Fail closed: missing fields stay Unknown. No code upload. */
(function () {
  'use strict';

  var CHAINS = { ethereum: 1, base: 1, bsc: 1 };
  var EVM_RE = /^0x[0-9a-fA-F]{40}$/;

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }

  function show(out, nodes) {
    out.replaceChildren.apply(out, nodes);
  }

  function unknownAll(reason) {
    return ['Owner', 'Mint', 'Pause', 'Blacklist', 'Tax Change', 'Proxy Upgrade', 'Source Verified'].map(function (k) {
      return { key: k, value: 'Unknown', source: 'Not checked', text: reason };
    });
  }

  function renderFields(out, addr, chain, fields, extra) {
    var frag = document.createDocumentFragment();
    frag.appendChild(el('p', { class: 'cl-addr', text: chain + ' · ' + addr }));
    if (extra) frag.appendChild(el('p', { class: 'hint', text: extra }));
    var list = el('div', { class: 'cl-fields' });
    fields.forEach(function (f) {
      list.appendChild(el('article', { class: 'cl-field' }, [
        el('h3', { text: f.key }),
        el('p', { class: 'cl-val', text: f.value }),
        el('p', { class: 'cl-src', text: 'Source: ' + f.source }),
        el('p', { text: f.text })
      ]));
    });
    frag.appendChild(list);
    frag.appendChild(el('p', { class: 'disclaimer', text: 'These labels help you check contract permissions. Unknown means the field was missing or a provider failed. Not financial advice.' }));
    out.replaceChildren(frag);
  }

  async function run() {
    var input = document.getElementById('cl-addr');
    var sel = document.getElementById('cl-chain');
    var out = document.getElementById('cl-out');
    var btn = document.getElementById('cl-go');
    if (!input || !sel || !out) return;
    var raw = String(input.value || '').trim();
    var chain = sel.value;
    if (!CHAINS[chain]) chain = 'ethereum';
    if (!EVM_RE.test(raw)) {
      show(out, [el('p', { class: 'err', text: 'Paste a contract address on Ethereum, Base, or BNB Chain (0x followed by 40 hex characters).' })]);
      return;
    }
    if (!window.BluntXCore || !window.BluntXAnalyzers) {
      renderFields(out, raw, chain, unknownAll('This page could not load its checker, so every field is Unknown.'), '');
      return;
    }
    btn.disabled = true;
    show(out, [el('p', { class: 'loading', text: 'Checking public contract data…' })]);
    try {
      var d = await window.BluntXCore.gather(raw, chain, { rpcMode: 'always' });
      var report = window.BluntXAnalyzers.contractLabReport(d);
      renderFields(out, raw, window.BluntXCore.chainName(d.chain || chain), report.fields, '');
    } catch (e) {
      renderFields(out, raw, chain, unknownAll('A provider failed, so every field is Unknown.'), '');
    } finally {
      btn.disabled = false;
    }
  }

  function init() {
    var form = document.getElementById('cl-form');
    if (!form) return;
    form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
    try {
      var q = new URLSearchParams(location.search);
      var a = q.get('a');
      var c = q.get('chain');
      if (c && CHAINS[c]) document.getElementById('cl-chain').value = c;
      if (a) { document.getElementById('cl-addr').value = a; run(); }
    } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
