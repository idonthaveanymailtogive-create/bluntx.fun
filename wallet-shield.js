/* Wallet Shield web page: Check My Safety (T03) and Check an Address (T06).
   Signing-request paste stays on this device. Address checks call GoPlus only. */
(function () {
  'use strict';

  var EVM_RE = /^0x[0-9a-fA-F]{40}$/;
  var CHAINS = { ethereum: '1', base: '8453', bsc: '56' };
  var FLAGS = [
    ['phishing_activities', 'Phishing'],
    ['stealing_attack', 'Stealing / drainer'],
    ['blacklist_doubt', 'Blacklist doubt'],
    ['honeypot_related_address', 'Honeypot-related'],
    ['cybercrime', 'Cybercrime'],
    ['money_laundering', 'Money laundering'],
    ['financial_crime', 'Financial crime'],
    ['darkweb_transactions', 'Darkweb transactions'],
    ['sanctioned', 'Sanctioned'],
    ['malicious_mining_activities', 'Malicious mining'],
    ['mixer', 'Mixer'],
    ['fake_kyc', 'Fake KYC'],
    ['blackmail_activities', 'Blackmail'],
    ['contract_address', 'Contract address']
  ];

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

  function explainPaste() {
    var input = document.getElementById('ws-req');
    var out = document.getElementById('ws-req-out');
    if (!input || !out) return;
    var decoder = window.BluntXWalletDecode;
    if (!decoder) {
      out.replaceChildren(el('p', { text: 'BluntX cannot read this request' }));
      return;
    }
    var result = decoder.decodeRequest(input.value);
    var kids = [
      el('p', { class: 'cl-val', text: result.title }),
      el('p', { text: result.detail })
    ];
    (result.flags || []).forEach(function (f) { kids.push(el('p', { class: 'cl-src', text: f })); });
    kids.push(el('p', { class: 'hint', text: 'This explanation stays in your browser. Wallet request details never leave the device.' }));
    out.replaceChildren.apply(out, kids);
  }

  function flagValue(result, key) {
    if (!result || !(key in result)) return 'Unknown';
    var v = result[key];
    if (v === '1' || v === 1 || v === true) return 'Yes';
    if (v === '0' || v === 0 || v === false) return 'No';
    return 'Unknown';
  }

  async function checkAddress() {
    var input = document.getElementById('ws-addr');
    var sel = document.getElementById('ws-chain');
    var out = document.getElementById('ws-addr-out');
    var btn = document.getElementById('ws-addr-go');
    if (!input || !sel || !out) return;
    var addr = String(input.value || '').trim();
    var chain = sel.value;
    if (!EVM_RE.test(addr) || !CHAINS[chain]) {
      out.replaceChildren(el('p', { text: 'Paste a public EVM address and pick Ethereum, Base, or BNB Chain.' }));
      return;
    }
    btn.disabled = true;
    out.replaceChildren(el('p', { text: 'Checking public address flags…' }));
    try {
      var url = 'https://api.gopluslabs.io/api/v1/address_security/' + addr + '?chain_id=' + CHAINS[chain];
      var res = await fetch(url, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var body = await res.json();
      if (!body || body.code !== 1 || !body.result) throw new Error('no result');
      var list = el('div', { class: 'cl-fields' });
      FLAGS.forEach(function (pair) {
        var val = flagValue(body.result, pair[0]);
        list.appendChild(el('article', { class: 'cl-field' }, [
          el('h3', { text: pair[1] }),
          el('p', { class: 'cl-val', text: val }),
          el('p', { class: 'cl-src', text: 'Source: GoPlus address security' }),
          el('p', { text: val === 'Unknown' ? 'This flag was missing, so it is Unknown.' : (val === 'Yes' ? 'GoPlus reported this flag for the address.' : 'GoPlus did not report this flag. That is not a guarantee.') })
        ]));
      });
      out.replaceChildren(
        el('p', { class: 'cl-addr', text: chain + ' · ' + addr }),
        list,
        el('p', { class: 'hint', text: 'Read-only public flags. No wallet connection. GoPlus receives the address and your IP. Unknown means the check failed or the flag was missing.' })
      );
    } catch (e) {
      var fail = el('div', { class: 'cl-fields' });
      FLAGS.forEach(function (pair) {
        fail.appendChild(el('article', { class: 'cl-field' }, [
          el('h3', { text: pair[1] }),
          el('p', { class: 'cl-val', text: 'Unknown' }),
          el('p', { class: 'cl-src', text: 'Source: GoPlus address security' }),
          el('p', { text: 'The lookup failed, so this flag is Unknown.' })
        ]));
      });
      out.replaceChildren(fail);
    } finally {
      btn.disabled = false;
    }
  }

  function init() {
    var reqBtn = document.getElementById('ws-req-go');
    var addrForm = document.getElementById('ws-addr-form');
    if (reqBtn) reqBtn.addEventListener('click', explainPaste);
    if (addrForm) addrForm.addEventListener('submit', function (e) { e.preventDefault(); checkAddress(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
