/* Local EVM signing-request decoder. Nothing is sent off the device. */
(function (root) {
  'use strict';
  var UNREADABLE = 'BluntX cannot read this request';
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
    return w === UNLIMITED || w.replace(/^0+/, '') === UNLIMITED;
  }
  function short(a) {
    if (!a) return 'Unknown';
    a = String(a);
    return a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : a;
  }
  function unread() { return { ok: false, title: UNREADABLE, detail: UNREADABLE, flags: [] }; }

  function decodeCalldata(data) {
    var h = hex(data);
    if (h == null || h.length < 8) return unread();
    var sel = h.slice(0, 8);
    if (sel === '095ea7b3') {
      var spender = addrFromWord(word(h, 0));
      var amount = word(h, 1);
      if (!spender || !amount) return unread();
      var unlimited = isUnlimited(amount);
      return {
        ok: true, kind: 'approve', title: 'Token approval',
        detail: 'This request asks to let ' + short(spender) + ' spend tokens from this wallet' + (unlimited ? '. The amount is unlimited.' : '.'),
        flags: unlimited ? ['Unlimited amount'] : [], unlimited: unlimited
      };
    }
    if (sel === 'a22cb465') {
      var op = addrFromWord(word(h, 0));
      var approved = word(h, 1);
      if (!op || !approved) return unread();
      var all = approved.replace(/^0+/, '') === '1';
      return {
        ok: true, kind: 'setApprovalForAll', title: 'setApprovalForAll',
        detail: all
          ? 'This request asks to let ' + short(op) + ' move every NFT in this collection from this wallet (approve-all).'
          : 'This request asks to turn off approve-all for ' + short(op) + ' on this NFT collection.',
        flags: ['Approve-all for NFTs']
      };
    }
    if (sel === '39509351') {
      var sp = addrFromWord(word(h, 0));
      if (!sp || !word(h, 1)) return unread();
      return { ok: true, kind: 'increaseAllowance', title: 'increaseAllowance', detail: 'This request asks to raise the token allowance for ' + short(sp) + '.', flags: [] };
    }
    if (sel === 'a9059cbb') {
      var to = addrFromWord(word(h, 0));
      if (!to || !word(h, 1)) return unread();
      return { ok: true, kind: 'transfer', title: 'Transfer', detail: 'This request asks to transfer tokens to ' + short(to) + '.', flags: [] };
    }
    if (sel === 'd505accf') {
      return { ok: true, kind: 'permit', title: 'Permit', detail: 'This request is a Permit call: a signature that can set a token allowance without a separate approve transaction.', flags: ['Permit signature'] };
    }
    return unread();
  }

  function typedKind(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var primary = String(obj.primaryType || '');
    var domain = obj.domain || {};
    var name = String(domain.name || '');
    var verifying = String(domain.verifyingContract || '').toLowerCase();
    if (/permit2/i.test(name) || /permit2/i.test(primary) || verifying === '0x000000000022d473030f116ddee9f6b43ac78ba3') return 'Permit2';
    if (/permit/i.test(primary)) return 'Permit';
    return null;
  }

  function decodeTyped(raw) {
    var obj = raw;
    if (typeof raw === 'string') {
      try { obj = JSON.parse(raw); } catch (e) { return unread(); }
    }
    var kind = typedKind(obj);
    if (kind === 'Permit2') return { ok: true, kind: 'Permit2', title: 'Permit2 signature', detail: 'This typed-data request is a Permit2 signature, which can grant token spending rights.', flags: ['Permit2 signature'] };
    if (kind === 'Permit') return { ok: true, kind: 'Permit', title: 'Permit signature', detail: 'This typed-data request is a Permit signature, which can set a token allowance.', flags: ['Permit signature'] };
    return unread();
  }

  function decodeRpc(obj) {
    try {
      var method = String((obj && obj.method) || '');
      var params = (obj && obj.params) || [];
      if (method === 'eth_sendTransaction' || method === 'eth_signTransaction') {
        var tx = params[0] || {};
        return tx.data ? decodeCalldata(tx.data) : unread();
      }
      if (method === 'eth_signTypedData' || method === 'eth_signTypedData_v3' || method === 'eth_signTypedData_v4') {
        return decodeTyped(params[1] != null ? params[1] : params[0]);
      }
      return unread();
    } catch (e) {
      return unread();
    }
  }

  function explainProviderRequest(req) {
    try { return decodeRpc(req); } catch (e) { return unread(); }
  }

  var api = { UNREADABLE: UNREADABLE, decodeCalldata: decodeCalldata, decodeTyped: decodeTyped, decodeRpc: decodeRpc, explainProviderRequest: explainProviderRequest };
  root.BluntXWalletDecode = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
