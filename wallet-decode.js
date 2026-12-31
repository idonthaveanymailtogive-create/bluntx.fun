/* Local EVM signing-request decoder. Nothing is sent off the device.
   Unknown shapes return "BluntX cannot read this request". */
(function (root) {
  'use strict';

  var UNREADABLE = 'BluntX cannot read this request';
  var MAX = 20000;
  var UNLIMITED = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';

  function hex(s) {
    s = String(s || '').trim().toLowerCase();
    if (s.indexOf('0x') === 0) s = s.slice(2);
    return /^[0-9a-f]*$/.test(s) ? s : null;
  }
  function word(data, i) {
    var start = 8 + i * 64;
    if (!data || data.length < start + 64) return null;
    return data.slice(start, start + 64);
  }
  function addrFromWord(w) {
    if (!w || w.length !== 64) return null;
    return '0x' + w.slice(24);
  }
  function isUnlimited(w) {
    if (!w) return false;
    return w.replace(/^0+/, '') === UNLIMITED || w === UNLIMITED;
  }
  function short(a) {
    if (!a) return 'Unknown';
    a = String(a);
    return a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : a;
  }

  function decodeCalldata(data) {
    var h = hex(data);
    if (h == null) return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
    if (h.length < 8) return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
    var sel = h.slice(0, 8);
    var flags = [];
    if (sel === '095ea7b3') {
      var spender = addrFromWord(word(h, 0));
      var amount = word(h, 1);
      if (!spender || !amount) return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
      var unlimited = isUnlimited(amount);
      if (unlimited) flags.push('Unlimited amount');
      return {
        ok: true,
        kind: 'approve',
        title: 'Token approval',
        detail: 'This request asks to let ' + short(spender) + ' spend tokens from this wallet' + (unlimited ? '. The amount is unlimited.' : '.'),
        flags: flags,
        spender: spender,
        unlimited: unlimited
      };
    }
    if (sel === 'a22cb465') {
      var op = addrFromWord(word(h, 0));
      var approved = word(h, 1);
      if (!op || !approved) return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
      var all = approved.replace(/^0+/, '') === '1';
      flags.push('Approve-all for NFTs');
      return {
        ok: true,
        kind: 'setApprovalForAll',
        title: 'setApprovalForAll',
        detail: all
          ? 'This request asks to let ' + short(op) + ' move every NFT in this collection from this wallet (approve-all).'
          : 'This request asks to turn off approve-all for ' + short(op) + ' on this NFT collection.',
        flags: flags,
        operator: op,
        approved: all
      };
    }
    if (sel === '39509351') {
      var sp = addrFromWord(word(h, 0));
      var added = word(h, 1);
      if (!sp || !added) return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
      return {
        ok: true,
        kind: 'increaseAllowance',
        title: 'increaseAllowance',
        detail: 'This request asks to raise the token allowance for ' + short(sp) + '.',
        flags: flags,
        spender: sp
      };
    }
    if (sel === 'a9059cbb') {
      var to = addrFromWord(word(h, 0));
      var amt = word(h, 1);
      if (!to || !amt) return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
      return {
        ok: true,
        kind: 'transfer',
        title: 'Transfer',
        detail: 'This request asks to transfer tokens to ' + short(to) + '.',
        flags: flags,
        to: to
      };
    }
    if (sel === 'd505accf') {
      return {
        ok: true,
        kind: 'permit',
        title: 'Permit',
        detail: 'This request is a Permit call: a signature that can set a token allowance without a separate approve transaction.',
        flags: ['Permit signature']
      };
    }
    return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
  }

  function typedKind(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var primary = String(obj.primaryType || '');
    var domain = obj.domain || {};
    var name = String(domain.name || '');
    var verifying = String(domain.verifyingContract || '').toLowerCase();
    if (/permit2/i.test(name) || /permit2/i.test(primary) || verifying === '0x000000000022d473030f116ddee9f6b43ac78ba3') {
      return 'Permit2';
    }
    if (/^permit$/i.test(primary) || /permit/i.test(primary)) return 'Permit';
    return null;
  }

  function decodeTyped(raw) {
    var obj = raw;
    if (typeof raw === 'string') {
      try { obj = JSON.parse(raw); } catch (e) { return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] }; }
    }
    var kind = typedKind(obj);
    if (kind === 'Permit2') {
      return { ok: true, kind: 'Permit2', title: 'Permit2 signature', detail: 'This typed-data request is a Permit2 signature, which can grant token spending rights.', flags: ['Permit2 signature'] };
    }
    if (kind === 'Permit') {
      return { ok: true, kind: 'Permit', title: 'Permit signature', detail: 'This typed-data request is a Permit signature, which can set a token allowance.', flags: ['Permit signature'] };
    }
    return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
  }

  function decodeRequest(input) {
    var text = input;
    if (text && typeof text === 'object') {
      if (text.method || text.params) return decodeRpc(text);
      if (text.primaryType || text.types) return decodeTyped(text);
      if (text.data) return decodeCalldata(text.data);
    }
    var s = String(text == null ? '' : text).trim();
    if (!s) return { ok: false, title: UNREADABLE, detail: 'Paste a signing request, calldata, or EIP-712 typed data.', flags: [] };
    if (s.length > MAX) return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
    if (s.charAt(0) === '{') {
      try {
        var obj = JSON.parse(s);
        if (obj.method || obj.params) return decodeRpc(obj);
        return decodeTyped(obj);
      } catch (e) {
        return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
      }
    }
    if (/^0x[0-9a-fA-F]+$/.test(s) || /^[0-9a-fA-F]+$/.test(s)) return decodeCalldata(s);
    return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
  }

  function decodeRpc(obj) {
    var method = String(obj.method || '');
    var params = obj.params || [];
    if (method === 'eth_sendTransaction' || method === 'eth_signTransaction') {
      var tx = params[0] || {};
      if (tx.data) return decodeCalldata(tx.data);
      return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
    }
    if (method === 'eth_signTypedData' || method === 'eth_signTypedData_v3' || method === 'eth_signTypedData_v4') {
      var typed = params[1] != null ? params[1] : params[0];
      return decodeTyped(typed);
    }
    if (method === 'personal_sign' || method === 'eth_sign') {
      return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
    }
    if (!method && (obj.primaryType || obj.types)) return decodeTyped(obj);
    return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
  }

  function explainProviderRequest(req) {
    try {
      if (!req || typeof req !== 'object') return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
      return decodeRpc(req);
    } catch (e) {
      return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] };
    }
  }

  var api = {
    UNREADABLE: UNREADABLE,
    decodeCalldata: decodeCalldata,
    decodeTyped: decodeTyped,
    decodeRequest: decodeRequest,
    explainProviderRequest: explainProviderRequest
  };
  root.BluntXWalletDecode = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
