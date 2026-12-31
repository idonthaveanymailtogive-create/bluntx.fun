/* Liquidity Analyzer (T09) and Holder Analyzer (T10).
   Reads gather()/score() data already collected by core.js. No extra network calls.
   Missing or failed fields stay Unknown or Not checked. Never filled in as 0, No, or Safe. */
(function (root) {
  'use strict';

  function present(v) { return v !== '' && v != null; }
  function num(v) {
    if (!present(v)) return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function usd(n) {
    if (n == null || !isFinite(n)) return null;
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Number(n).toFixed(n < 1 && n > 0 ? 6 : 0);
  }
  function pct(x) {
    if (x == null || !isFinite(x)) return null;
    return (Math.round(x * 10) / 10) + '%';
  }
  function row(label, value, source, note) {
    return {
      label: label,
      value: value == null || value === '' ? 'Unknown' : String(value),
      source: source || 'Not checked',
      note: note || ''
    };
  }
  function missing(label, source, failed) {
    return row(label, failed ? 'Not checked' : 'Unknown', source || 'Not checked', failed ? 'The source did not answer, so this field was not filled in.' : 'This field was not in the returned data.');
  }

  function liqOf(p) {
    if (!p || !p.liquidity) return null;
    return num(p.liquidity.usd);
  }

  function liquidityReport(d, s) {
    d = d || {};
    s = s || {};
    var rows = [];
    var pairs = Array.isArray(d.pairs) ? d.pairs : null;
    var dexFailed = !!(d.errors && d.errors.dexscreener);
    var gpFailed = !!(d.errors && d.errors.goplus);
    var rugFailed = !!(d.errors && d.errors.rugcheck);

    if (pairs && pairs.length) {
      var total = 0, complete = true, i;
      for (i = 0; i < pairs.length; i++) {
        var one = liqOf(pairs[i]);
        if (one == null) complete = false;
        else total += one;
      }
      rows.push(complete
        ? row('LP depth', usd(total), 'DexScreener', 'Sum of reported pool liquidity for this token on the checked chain.')
        : missing('LP depth', 'DexScreener', false));
      rows.push(row('Pool count', String(pairs.length), 'DexScreener', pairs.length === 1 ? 'One pool was returned for this chain.' : 'Pools returned for this chain.'));
    } else if (d.gp && Array.isArray(d.gp.dex) && d.gp.dex.length) {
      var gpTotal = 0, gpComplete = true, j;
      for (j = 0; j < d.gp.dex.length; j++) {
        var gl = num(d.gp.dex[j].liquidity);
        if (gl == null) gpComplete = false;
        else gpTotal += gl;
      }
      rows.push(gpComplete
        ? row('LP depth', usd(gpTotal), 'GoPlus', 'DexScreener listed no pairs, so pool liquidity comes from the GoPlus pool list.')
        : missing('LP depth', 'GoPlus', false));
      rows.push(row('Pool count', String(d.gp.dex.length), 'GoPlus', 'Pool count from the GoPlus pool list.'));
    } else {
      rows.push(missing('LP depth', dexFailed ? 'DexScreener' : (gpFailed ? 'GoPlus' : 'Not checked'), dexFailed || gpFailed));
      rows.push(missing('Pool count', dexFailed ? 'DexScreener' : (gpFailed ? 'GoPlus' : 'Not checked'), dexFailed || gpFailed));
    }

    var pool = s.pool;
    if (!pairs || !pairs.length) {
      if (d.engine === 'solana' && (rugFailed || !d.rug || d.rugSummary)) {
        rows.push(missing('Liquidity lock status', d.rugSummary ? 'RugCheck (summary only)' : 'RugCheck', true));
      } else if (d.engine === 'goplus' && (gpFailed || !d.gp)) {
        rows.push(missing('Liquidity lock status', 'GoPlus', true));
      } else {
        rows.push(row('Liquidity lock status', 'Not checked', 'Not checked', 'No trading pool was available, so lock status was not checked.'));
      }
    } else if (!pool) {
      rows.push(missing('Liquidity lock status', 'Not checked', false));
    } else if (pool.kind === 'curve') {
      rows.push(row('Liquidity lock status', 'Not checked', 'DexScreener', 'This token still looks like a bonding curve, so there is no pool lock to read.'));
    } else if (pool.kind === 'concentrated') {
      rows.push(row('Liquidity lock status', 'Unknown', d.engine === 'solana' ? 'RugCheck' : 'GoPlus', 'Lock data is not available for this pool type.'));
    } else if (pool.kind === 'lp' && pool.lockPct != null && isFinite(pool.lockPct)) {
      var src = d.engine === 'solana' ? 'RugCheck' : 'GoPlus';
      rows.push(row('Liquidity lock status', pct(pool.lockPct) + ' of LP locked or burned', src, 'Share of LP tokens reported as locked or burned in the main pool.'));
    } else if (d.engine === 'solana' && (rugFailed || !d.rug || d.rugSummary)) {
      rows.push(missing('Liquidity lock status', d.rugSummary ? 'RugCheck (summary only)' : 'RugCheck', true));
    } else if (d.engine === 'goplus' && (!(d.gp && d.gp.lp_holders && d.gp.lp_holders.length))) {
      rows.push(missing('Liquidity lock status', gpFailed ? 'GoPlus' : 'GoPlus', gpFailed || !d.gp));
    } else {
      rows.push(missing('Liquidity lock status', 'Not checked', false));
    }

    return { id: 't09', title: 'Liquidity Analyzer (T09)', rows: rows };
  }

  function holderReport(d, s) {
    d = d || {};
    s = s || {};
    var rows = [];
    var h = s.holders;
    var gpFailed = !!(d.errors && d.errors.goplus);
    var rugFailed = !!(d.errors && d.errors.rugcheck);
    var rpcFailed = !!(d.errors && (d.errors.rpcHolders || d.errors.rpcAccount));

    if (h && h.top10 != null && isFinite(h.top10)) {
      rows.push(row('Top-holder concentration', 'Top 10 wallets hold ' + h.top10.toFixed(1) + '% of supply', h.via || 'Holder lookup', 'Pool, lock and burn wallets are left out when they can be identified.'));
      if (h.top1 != null && isFinite(h.top1)) {
        rows.push(row('Largest wallet', h.top1.toFixed(1) + '% of supply', h.via || 'Holder lookup', 'Largest remaining wallet after pool wallets are left out.'));
      } else {
        rows.push(missing('Largest wallet', h.via || 'Holder lookup', false));
      }
    } else {
      var holderSrc = d.engine === 'solana'
        ? (rpcFailed ? 'Solana RPC' : (rugFailed ? 'RugCheck' : 'Not checked'))
        : (gpFailed ? 'GoPlus' : 'Not checked');
      rows.push(missing('Top-holder concentration', holderSrc, rpcFailed || rugFailed || gpFailed));
      rows.push(missing('Largest wallet', holderSrc, rpcFailed || rugFailed || gpFailed));
    }

    if (d.engine === 'goplus') {
      var g = d.gp;
      if (!g) {
        rows.push(missing('Creator / deployer holdings', 'GoPlus', gpFailed));
        rows.push(missing('Owner holdings', 'GoPlus', gpFailed));
      } else {
        if (present(g.creator_percent)) {
          var cp = num(g.creator_percent);
          rows.push(cp == null
            ? missing('Creator / deployer holdings', 'GoPlus', false)
            : row('Creator / deployer holdings', pct(cp * 100), 'GoPlus', 'Share reported for the creator wallet.'));
        } else rows.push(missing('Creator / deployer holdings', 'GoPlus', false));
        if (present(g.owner_percent)) {
          var op = num(g.owner_percent);
          rows.push(op == null
            ? missing('Owner holdings', 'GoPlus', false)
            : row('Owner holdings', pct(op * 100), 'GoPlus', 'Share reported for the owner wallet.'));
        } else rows.push(missing('Owner holdings', 'GoPlus', false));
      }
      rows.push(row('Linked wallets', 'Not checked', 'Not checked', 'Wallet-link data is only reported for Solana tokens in this checker.'));
    } else if (d.engine === 'solana') {
      var rc = d.rug;
      if (!rc || d.rugSummary) {
        rows.push(missing('Creator / deployer holdings', d.rugSummary ? 'RugCheck (summary only)' : 'RugCheck', true));
        rows.push(missing('Linked wallets', d.rugSummary ? 'RugCheck (summary only)' : 'RugCheck', true));
      } else {
        var creatorPct = null;
        if (rc.creator && rc.creatorBalance != null && rc.token && rc.token.supply) {
          var sup = Number(rc.token.supply) / Math.pow(10, rc.token.decimals || 0);
          if (sup) creatorPct = 100 * Number(rc.creatorBalance) / sup;
        }
        if (creatorPct == null && rc.creator && rc.topHolders) {
          var hit = (rc.topHolders || []).filter(function (x) { return x.owner === rc.creator || x.address === rc.creator; })[0];
          if (hit && hit.pct != null) creatorPct = Number(hit.pct);
        }
        rows.push(creatorPct == null || !isFinite(creatorPct)
          ? missing('Creator / deployer holdings', 'RugCheck', false)
          : row('Creator / deployer holdings', pct(creatorPct), 'RugCheck', 'Share reported for the creator wallet.'));
        if (rc.graphInsidersDetected != null || (rc.insiderNetworks && rc.insiderNetworks.length) || rc.graphInsidersDetected === 0) {
          var n = rc.insiderNetworks && rc.insiderNetworks.length ? rc.insiderNetworks.length : (Number(rc.graphInsidersDetected) || 0);
          rows.push(row('Linked wallets', n ? (n + ' linked-wallet group' + (n === 1 ? '' : 's') + ' reported') : 'No linked-wallet group reported', 'RugCheck', 'This is what RugCheck reported. It is not a finding that the token is fine.'));
        } else {
          rows.push(missing('Linked wallets', 'RugCheck', false));
        }
      }
    } else {
      rows.push(missing('Creator / deployer holdings', 'Not checked', false));
      rows.push(row('Linked wallets', 'Not checked', 'Not checked', 'No linked-wallet source covers this chain.'));
    }

    return { id: 't10', title: 'Holder Analyzer (T10)', rows: rows };
  }

  function contractLabReport(d) {
    d = d || {};
    var g = d.gp;
    var hp = d.hp;
    var cc = hp && hp.contractCode;
    var gpFailed = !!(d.errors && d.errors.goplus) || !g;
    var fields = [];

    function yn(label, raw, yesNote, noNote, source) {
      if (gpFailed && source === 'GoPlus') {
        fields.push({ key: label, value: 'Unknown', source: 'GoPlus', text: 'GoPlus did not return contract data, so this field is Unknown.' });
        return;
      }
      if (!present(raw)) {
        fields.push({ key: label, value: 'Unknown', source: source, text: 'This field was not in the returned data, so it is Unknown.' });
        return;
      }
      var on = raw === '1' || raw === 1 || raw === true;
      fields.push({ key: label, value: on ? 'Yes' : 'No', source: source, text: on ? yesNote : noNote });
    }

    if (d.engine !== 'goplus' || (d.chain !== 'ethereum' && d.chain !== 'base' && d.chain !== 'bsc')) {
      ['Owner', 'Mint', 'Pause', 'Blacklist', 'Tax Change', 'Proxy Upgrade', 'Source Verified'].forEach(function (k) {
        fields.push({ key: k, value: 'Unknown', source: 'Not checked', text: 'Contract Lab reads Ethereum, Base and BNB Chain only.' });
      });
      return { fields: fields };
    }

    if (!g) {
      ['Owner', 'Mint', 'Pause', 'Blacklist', 'Tax Change', 'Proxy Upgrade', 'Source Verified'].forEach(function (k) {
        fields.push({ key: k, value: 'Unknown', source: 'GoPlus', text: 'GoPlus did not return contract data, so this field is Unknown.' });
      });
      return { fields: fields };
    }

    if (!('owner_address' in g)) {
      fields.push({ key: 'Owner', value: 'Unknown', source: 'GoPlus', text: 'The owner field was not in the returned data, so it is Unknown.' });
    } else {
      var owner = String(g.owner_address || '').trim();
      var dead = !owner || /^0x0{40}$/i.test(owner) || /^0x0{36}dead$/i.test(owner);
      if (dead && (g.can_take_back_ownership === '1' || g.hidden_owner === '1')) {
        fields.push({ key: 'Owner', value: 'Yes', source: 'GoPlus', text: 'Ownership looks empty, but GoPlus reports a hidden or reclaimable owner, so owner powers may still apply.' });
      } else if (dead) {
        fields.push({ key: 'Owner', value: 'No', source: 'GoPlus', text: 'GoPlus reports no active owner address. That does not mean every other permission is gone.' });
      } else {
        fields.push({ key: 'Owner', value: 'Yes', source: 'GoPlus', text: 'GoPlus reports an owner address that can still use owner permissions.' });
      }
    }

    yn('Mint', g.is_mintable, 'GoPlus reports that new tokens can be minted.', 'GoPlus reports that minting is not enabled.', 'GoPlus');
    yn('Pause', g.transfer_pausable, 'GoPlus reports that transfers can be paused.', 'GoPlus reports that a pause function is not enabled.', 'GoPlus');
    yn('Blacklist', g.is_blacklisted, 'GoPlus reports that wallets can be blacklisted.', 'GoPlus reports that a blacklist is not enabled.', 'GoPlus');
    yn('Tax Change', g.slippage_modifiable, 'GoPlus reports that buy or sell tax can be changed.', 'GoPlus reports that tax cannot be changed through this flag.', 'GoPlus');

    var proxyKnown = present(g.is_proxy) || !!(cc && (cc.isProxy != null || cc.hasProxyCalls != null));
    if (!proxyKnown) {
      fields.push({ key: 'Proxy Upgrade', value: 'Unknown', source: present(g.is_proxy) ? 'GoPlus' : 'Not checked', text: 'Proxy status was not in the returned data, so it is Unknown.' });
    } else {
      var proxy = (g.is_proxy === '1' || g.is_proxy === 1) || !!(cc && (cc.isProxy || cc.hasProxyCalls));
      var psrc = present(g.is_proxy) ? 'GoPlus' : 'honeypot.is';
      fields.push({
        key: 'Proxy Upgrade',
        value: proxy ? 'Yes' : 'No',
        source: psrc,
        text: proxy ? 'A proxy or upgrade path was reported, so the contract logic may be changeable.' : 'No proxy flag was reported by the sources that answered.'
      });
    }

    var srcKnown = present(g.is_open_source) || !!(cc && (cc.openSource != null || cc.rootOpenSource != null));
    if (!srcKnown) {
      fields.push({ key: 'Source Verified', value: 'Unknown', source: 'Not checked', text: 'Source status was not in the returned data, so it is Unknown.' });
    } else {
      var open = g.is_open_source === '1' || g.is_open_source === 1;
      if (cc && cc.rootOpenSource === false) open = false;
      if (cc && (cc.isProxy || cc.hasProxyCalls) && cc.openSource === false) open = false;
      var ssrc = present(g.is_open_source) ? 'GoPlus' : 'honeypot.is';
      if (cc && present(g.is_open_source)) ssrc = 'GoPlus and honeypot.is';
      fields.push({
        key: 'Source Verified',
        value: open ? 'Yes' : 'No',
        source: ssrc,
        text: open ? 'The sources that answered report published contract source.' : 'Published source was not confirmed. Treat the code as unread.'
      });
    }

    return { fields: fields };
  }

  var api = { liquidityReport: liquidityReport, holderReport: holderReport, contractLabReport: contractLabReport };
  root.BluntXAnalyzers = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
