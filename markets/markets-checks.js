/* Markets reliability checks. Pure functions: no network, no DOM.
   Chain format detection is the Scanner's BluntXCore.detect / extract, passed in.
   Thresholds live in SETTINGS only. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BluntXMarkets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* dominantPoolShare: share of this chain's listed liquidity in the largest pool.
     smallLiquidityUsd: largest pool below this is small. Same dollar line the Scanner uses.
     volumeToLiquidity: 24h volume divided by liquidity on the pools that have a volume figure.
     volumeCoverageMin: those pools must cover at least this share of listed liquidity, or the check is not applied.
     youngPoolHours: largest pool younger than this.
     capToLiquidity: market cap or FDV divided by this chain's liquidity.
     staleMs: a fetch older than this is stale. */
  var SETTINGS = Object.freeze({
    dominantPoolShare: 0.9,
    smallLiquidityUsd: 25000,
    volumeToLiquidity: 10,
    volumeCoverageMin: 0.5,
    youngPoolHours: 24,
    capToLiquidity: 50,
    staleMs: 10 * 60 * 1000
  });

  var STATUS = Object.freeze({
    triggered: 'Triggered',
    clear: 'Not triggered',
    unable: 'Unable to assess'
  });

  var FDV_NOTE = 'FDV multiplies the reported price by the full supply figure. The shown value may not be realisable. It is not cash sitting in these pools.';
  var STALE_REASON = 'Data is older than 10 minutes, so this check was not applied.';
  var CHAIN_PREF = { base: 0, ethereum: 1, solana: 2 };

  function num(v) {
    if (v == null || v === '') return null;
    var n = typeof v === 'number' ? v : Number(v);
    return isFinite(n) ? n : null;
  }

  function trimNum(n) {
    return n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  }

  function formatUsd(n) {
    if (n == null || !isFinite(Number(n))) return 'Unavailable';
    var v = Number(n);
    var sign = v < 0 ? '-' : '';
    v = Math.abs(v);
    if (v >= 1e9) return sign + '$' + trimNum(v / 1e9) + 'B';
    if (v >= 1e6) return sign + '$' + trimNum(v / 1e6) + 'M';
    if (v >= 1e5) return sign + '$' + trimNum(v / 1e3) + 'K';
    if (v >= 1e3) return sign + '$' + Math.round(v).toLocaleString('en-US');
    if (v >= 1) return sign + '$' + trimNum(v);
    return sign + '$' + v.toFixed(2);
  }

  function formatPrice(n) {
    if (n == null || !isFinite(Number(n)) || Number(n) < 0) return '\u2014';
    var v = Number(n);
    if (v === 0) return '$0';
    if (v >= 1) return formatUsd(v);
    return '$' + v.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
  }

  function formatCount(n) {
    if (n == null || !isFinite(Number(n))) return 'Unavailable';
    return Math.round(Number(n)).toLocaleString('en-US');
  }

  function formatPct(share) {
    if (share == null || !isFinite(share)) return '\u2014';
    var n = Math.round(share * 10000) / 100;
    var s = n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    return s + '%';
  }

  function formatTimes(n) {
    if (n == null || !isFinite(n)) return '\u2014';
    var r = Math.round(n * 100) / 100;
    return String(r) + ' times';
  }

  function formatAge(createdAt, now) {
    if (createdAt == null || !isFinite(createdAt) || now == null) return '\u2014';
    var h = (now - createdAt) / 36e5;
    if (!isFinite(h) || h < 0) return '\u2014';
    if (h < 1) return Math.max(1, Math.round(h * 60)) + ' min';
    if (h < 48) {
      var rounded = Math.round(h * 10) / 10;
      return String(rounded) + ' h';
    }
    var days = Math.floor(h / 24);
    if (days < 1) days = 1;
    return days + ' day' + (days === 1 ? '' : 's');
  }

  function two(n) { return (n < 10 ? '0' : '') + n; }

  function formatIst(ms) {
    if (ms == null || !isFinite(ms)) return '';
    try {
      var fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      });
      var parts = fmt.formatToParts(new Date(ms));
      var h = '';
      var m = '';
      var i;
      for (i = 0; i < parts.length; i++) {
        if (parts[i].type === 'hour') h = parts[i].value;
        if (parts[i].type === 'minute') m = parts[i].value;
      }
      if (h && m) {
        if (h.length === 1) h = '0' + h;
        if (m.length === 1) m = '0' + m;
        return h + ':' + m;
      }
    } catch (e) { /* use the fixed offset below */ }
    var d = new Date(ms + 330 * 60 * 1000);
    return two(d.getUTCHours()) + ':' + two(d.getUTCMinutes());
  }

  function isStale(fetchedAt, now, settings) {
    settings = settings || SETTINGS;
    if (fetchedAt == null || !isFinite(fetchedAt) || now == null) return false;
    return (now - fetchedAt) > settings.staleMs;
  }

  function sameAddr(a, b) {
    if (!a || !b) return false;
    if (/^0x/i.test(a) && /^0x/i.test(b)) return String(a).toLowerCase() === String(b).toLowerCase();
    return String(a) === String(b);
  }

  function classifyAddress(raw, detect, extract) {
    var text = String(raw == null ? '' : raw).trim();
    if (!text) return { ok: false, code: 'empty' };
    if (text.length > 300) return { ok: false, code: 'long' };
    if (typeof detect !== 'function' || typeof extract !== 'function') return { ok: false, code: 'engine' };
    var addr = extract(text);
    var kind = detect(addr);
    if (!kind || kind === 'other') return { ok: false, code: 'not-address' };
    if (kind !== 'solana' && kind !== 'evm') return { ok: false, code: 'unsupported', kind: kind };
    return { ok: true, addr: addr, kind: kind };
  }

  function chainsFor(kind, choice) {
    var allowed = { auto: 1, solana: 1, base: 1, ethereum: 1 };
    if (!allowed[choice]) return { ok: false, code: 'bad-chain' };
    if (choice === 'auto') {
      if (kind === 'solana') return { ok: true, chains: ['solana'], ambiguous: false };
      if (kind === 'evm') return { ok: true, chains: ['base', 'ethereum'], ambiguous: true };
      return { ok: false, code: 'unsupported' };
    }
    if (choice === 'solana' && kind !== 'solana') return { ok: false, code: 'mismatch' };
    if ((choice === 'base' || choice === 'ethereum') && kind !== 'evm') return { ok: false, code: 'mismatch' };
    return { ok: true, chains: [choice], ambiguous: false };
  }

  function normalizePair(raw, tokenAddress, assumedChain) {
    if (!raw || typeof raw !== 'object') return null;
    var base = raw.baseToken || {};
    var quote = raw.quoteToken || {};
    var tx = (raw.txns && raw.txns.h24) || {};
    var vol = raw.volume || {};
    var liq = raw.liquidity || {};
    var tokenIsBase = tokenAddress ? sameAddr(base.address, tokenAddress) : true;
    var tokenIsQuote = tokenAddress ? (!tokenIsBase && sameAddr(quote.address, tokenAddress)) : false;
    if (tokenAddress && !tokenIsBase && !tokenIsQuote) return null;
    var side = tokenIsBase ? base : quote;
    return {
      chainId: raw.chainId || assumedChain || '',
      dexId: raw.dexId || '',
      url: typeof raw.url === 'string' ? raw.url : '',
      pairAddress: raw.pairAddress || '',
      baseSymbol: base.symbol || '',
      quoteSymbol: quote.symbol || '',
      baseAddress: base.address || '',
      quoteAddress: quote.address || '',
      tokenName: side.name || '',
      tokenSymbol: side.symbol || '',
      tokenIsBase: !!tokenIsBase,
      liquidityUsd: num(liq.usd),
      volumeH24: num(vol.h24),
      buysH24: num(tx.buys),
      sellsH24: num(tx.sells),
      priceUsd: tokenIsBase ? num(raw.priceUsd) : null,
      marketCap: num(raw.marketCap),
      fdv: num(raw.fdv),
      pairCreatedAt: num(raw.pairCreatedAt),
      priceChangeH24: raw.priceChange ? num(raw.priceChange.h24) : null
    };
  }

  function poolUrl(pair) {
    var u = pair && pair.url ? String(pair.url) : '';
    try {
      var x = new URL(u);
      if (x.protocol === 'https:' && x.hostname === 'dexscreener.com') return x.href;
    } catch (e) { /* build from the pair id below */ }
    var chain = pair && pair.chainId ? String(pair.chainId) : '';
    var id = pair && pair.pairAddress ? String(pair.pairAddress) : '';
    if (/^[a-z0-9-]+$/i.test(chain) && /^[A-Za-z0-9]+$/.test(id)) {
      return 'https://dexscreener.com/' + chain + '/' + id;
    }
    return '';
  }

  function byLiquidity(a, b) {
    var av = a.liquidityUsd == null ? -1 : a.liquidityUsd;
    var bv = b.liquidityUsd == null ? -1 : b.liquidityUsd;
    return bv - av;
  }

  function sortPairs(pairs) {
    return (pairs || []).slice().sort(byLiquidity);
  }

  function buildContext(pairs, now) {
    var list = sortPairs(pairs);
    var total = 0;
    var complete = list.length > 0;
    var i;
    for (i = 0; i < list.length; i++) {
      if (list[i].liquidityUsd == null) complete = false;
      else total += list[i].liquidityUsd;
    }
    return {
      pairs: list,
      totalLiq: complete ? total : null,
      liquidityComplete: complete,
      main: list.length ? list[0] : null,
      now: now
    };
  }

  function pack(id, title, status, values, canMean, doesNotMean, reason) {
    return {
      id: id,
      title: title,
      status: status,
      statusLabel: STATUS[status] || STATUS.unable,
      values: values || '',
      canMean: canMean,
      doesNotMean: doesNotMean,
      reason: reason || '',
      fdvNote: ''
    };
  }

  function checkDominantPool(ctx, settings) {
    var title = 'One pool holds nearly all the liquidity';
    var canMean = 'Nearly all of the reported liquidity sits in one pool, so the price is mostly that pool\'s price.';
    var doesNot = 'It does not mean the pool is dishonest, and it does not mean the other pools are wrong.';
    if (!ctx.pairs.length) return pack('dominant-pool', title, 'unable', '', canMean, doesNot, 'No pools were returned for this chain, so this check was not applied.');
    if (!ctx.liquidityComplete) return pack('dominant-pool', title, 'unable', '', canMean, doesNot, 'Liquidity is missing on one or more pools, so this check was not applied.');
    if (ctx.totalLiq <= 0) return pack('dominant-pool', title, 'unable', '', canMean, doesNot, 'Liquidity on this chain is zero, so the share was not applied.');
    var share = ctx.main.liquidityUsd / ctx.totalLiq;
    var status = share >= settings.dominantPoolShare ? 'triggered' : 'clear';
    var values = 'Largest pool is ' + formatUsd(ctx.main.liquidityUsd) + ' of ' + formatUsd(ctx.totalLiq) + ' on this chain (' + formatPct(share) + '). The check applies at ' + formatPct(settings.dominantPoolShare) + ' or more.';
    return pack('dominant-pool', title, status, values, canMean, doesNot, '');
  }

  function checkSmallLiquidity(ctx, settings) {
    var title = 'Liquidity is small, so a small trade can move the price a lot';
    var canMean = 'There is little money in the largest pool, so a modest trade can change the price sharply.';
    var doesNot = 'It does not mean a trade will happen, and it does not mean there is a contract problem.';
    if (!ctx.pairs.length) return pack('small-liquidity', title, 'unable', '', canMean, doesNot, 'No pools were returned for this chain, so this check was not applied.');
    if (!ctx.liquidityComplete || !ctx.main) return pack('small-liquidity', title, 'unable', '', canMean, doesNot, 'Liquidity is missing on one or more pools, so this check was not applied.');
    var status = ctx.main.liquidityUsd < settings.smallLiquidityUsd ? 'triggered' : 'clear';
    var values = 'Largest pool liquidity is ' + formatUsd(ctx.main.liquidityUsd) + '. The check applies under ' + formatUsd(settings.smallLiquidityUsd) + '.';
    return pack('small-liquidity', title, status, values, canMean, doesNot, '');
  }

  function volumeGap(missing, total) {
    return missing + ' of ' + total + ' pools had no 24h volume data.';
  }

  function checkVolumeRatio(ctx, settings) {
    var title = '24h volume is many times the liquidity';
    var canMean = 'Reported volume is many times the money in the pools. That can mean bots or wash trading, or a busy market.';
    var doesNot = 'It does not prove manipulation, and it does not prove the volume is false.';
    if (!ctx.pairs.length) return pack('volume-ratio', title, 'unable', '', canMean, doesNot, 'No pools were returned for this chain, so this check was not applied.');
    var missing = 0;
    var vol = 0;
    var liqCovered = 0;
    var liqKnown = 0;
    var sawLiq = false;
    var i;
    for (i = 0; i < ctx.pairs.length; i++) {
      var p = ctx.pairs[i];
      if (p.liquidityUsd != null) {
        sawLiq = true;
        liqKnown += p.liquidityUsd;
      }
      if (p.volumeH24 == null) {
        missing++;
        continue;
      }
      vol += p.volumeH24;
      if (p.liquidityUsd != null) liqCovered += p.liquidityUsd;
    }
    var total = ctx.pairs.length;
    var gap = missing ? volumeGap(missing, total) : '';
    if (missing === total) {
      return pack('volume-ratio', title, 'unable', '', canMean, doesNot, 'No pools had 24h volume data, so this check was not applied.');
    }
    if (!sawLiq || liqKnown <= 0 || liqCovered <= 0) {
      return pack('volume-ratio', title, 'unable', '', canMean, doesNot, (gap ? gap + ' ' : '') + 'Liquidity is missing on the pools that have a volume figure, so this check was not applied.');
    }
    var coverage = liqCovered / liqKnown;
    if (coverage < settings.volumeCoverageMin) {
      return pack('volume-ratio', title, 'unable', '', canMean, doesNot, gap + ' Those pools cover ' + formatPct(coverage) + ' of listed liquidity, so this check was not applied.');
    }
    var ratio = vol / liqCovered;
    var status = ratio >= settings.volumeToLiquidity ? 'triggered' : 'clear';
    var values = '24h volume ' + formatUsd(vol) + ' over liquidity ' + formatUsd(liqCovered) + ' on the pools with a volume figure is ' + formatTimes(ratio) + '.';
    if (gap) values += ' ' + gap;
    values += ' The check applies at ' + settings.volumeToLiquidity + ' times or more.';
    return pack('volume-ratio', title, status, values, canMean, doesNot, '');
  }

  function checkPoolAge(ctx, settings) {
    var title = 'The main pool is under 24 hours old';
    var canMean = 'The largest pool is new, so the history is short and the numbers can change quickly.';
    var doesNot = 'It does not mean the pool will fail. Age by itself is not a contract finding.';
    if (!ctx.pairs.length) return pack('pool-age', title, 'unable', '', canMean, doesNot, 'No pools were returned for this chain, so this check was not applied.');
    if (!ctx.liquidityComplete || !ctx.main) return pack('pool-age', title, 'unable', '', canMean, doesNot, 'The largest pool could not be identified, so this check was not applied.');
    if (ctx.main.pairCreatedAt == null) return pack('pool-age', title, 'unable', '', canMean, doesNot, 'The largest pool has no creation time, so this check was not applied.');
    var ageH = (ctx.now - ctx.main.pairCreatedAt) / 36e5;
    if (!isFinite(ageH) || ageH < 0) return pack('pool-age', title, 'unable', '', canMean, doesNot, 'The creation time is not usable, so this check was not applied.');
    var status = ageH < settings.youngPoolHours ? 'triggered' : 'clear';
    var values = 'Largest pool age is ' + formatAge(ctx.main.pairCreatedAt, ctx.now) + '. The check applies under ' + settings.youngPoolHours + ' hours.';
    return pack('pool-age', title, status, values, canMean, doesNot, '');
  }

  function checkCapToLiquidity(ctx, settings) {
    var title = 'Market cap or FDV is far above the liquidity';
    var canMean = 'The reported market cap or FDV is many times the money in these pools, so the headline figure is far larger than the pools.';
    var doesNot = 'It does not mean the figure is false, and it does not mean the pools are empty. A large, widely traded asset often looks like this, because the pools contain only a slice of the supply.';
    function withNote(row) { row.fdvNote = FDV_NOTE; return row; }
    if (!ctx.pairs.length) return withNote(pack('cap-to-liquidity', title, 'unable', '', canMean, doesNot, 'No pools were returned for this chain, so this check was not applied.'));
    if (!ctx.liquidityComplete || !ctx.main || ctx.totalLiq == null || ctx.totalLiq <= 0) {
      return withNote(pack('cap-to-liquidity', title, 'unable', '', canMean, doesNot, 'Liquidity on this chain is missing, so this check was not applied.'));
    }
    if (ctx.main.marketCap == null && ctx.main.fdv == null) {
      return withNote(pack('cap-to-liquidity', title, 'unable', '', canMean, doesNot, 'Market cap and FDV were not in the response, so this check was not applied.'));
    }
    var ratios = [];
    if (ctx.main.marketCap != null) ratios.push(ctx.main.marketCap / ctx.totalLiq);
    if (ctx.main.fdv != null) ratios.push(ctx.main.fdv / ctx.totalLiq);
    var ratio = ratios[0];
    var i;
    for (i = 1; i < ratios.length; i++) if (ratios[i] > ratio) ratio = ratios[i];
    var status = ratio >= settings.capToLiquidity ? 'triggered' : 'clear';
    var bits = [];
    bits.push(ctx.main.marketCap == null ? 'Market cap was not in the response' : ('Market cap ' + formatUsd(ctx.main.marketCap) + ' (largest pool)'));
    bits.push(ctx.main.fdv == null ? 'FDV was not in the response' : ('FDV ' + formatUsd(ctx.main.fdv) + ' (largest pool)'));
    bits.push('Liquidity on this chain ' + formatUsd(ctx.totalLiq));
    bits.push('The larger ratio is ' + formatTimes(ratio));
    bits.push('The check applies at ' + settings.capToLiquidity + ' times or more.');
    return withNote(pack('cap-to-liquidity', title, status, bits.join('. ') + (bits[bits.length - 1].charAt(bits[bits.length - 1].length - 1) === '.' ? '' : '.'), canMean, doesNot, ''));
  }

  function forceUnable(check, reason) {
    return {
      id: check.id,
      title: check.title,
      status: 'unable',
      statusLabel: STATUS.unable,
      values: check.values,
      canMean: check.canMean,
      doesNotMean: check.doesNotMean,
      reason: reason,
      fdvNote: check.fdvNote || ''
    };
  }

  function assess(input, settings, now) {
    settings = settings || SETTINGS;
    input = input || {};
    if (now == null) now = Date.now();
    var ctx = buildContext(input.pairs || [], now);
    var stale = input.fetchedAt != null && (now - input.fetchedAt) > settings.staleMs;
    var checks = [
      checkDominantPool(ctx, settings),
      checkSmallLiquidity(ctx, settings),
      checkVolumeRatio(ctx, settings),
      checkPoolAge(ctx, settings),
      checkCapToLiquidity(ctx, settings)
    ];
    var block = input.blockReason || '';
    if (block || stale) {
      var reason = block || STALE_REASON;
      checks = checks.map(function (c) { return forceUnable(c, reason); });
    }
    return {
      stale: stale,
      fetchedAt: input.fetchedAt == null ? null : input.fetchedAt,
      chainId: input.chainId || (ctx.main && ctx.main.chainId) || '',
      pairs: ctx.pairs,
      totalLiq: ctx.totalLiq,
      main: ctx.main,
      checks: checks
    };
  }

  function sumLiq(pairs) {
    var s = 0;
    var i;
    for (i = 0; i < pairs.length; i++) s += pairs[i].liquidityUsd == null ? 0 : pairs[i].liquidityUsd;
    return s;
  }

  function assessAll(input, settings, now) {
    settings = settings || SETTINGS;
    input = input || {};
    if (now == null) now = Date.now();
    var pairs = input.pairs || [];
    var by = {};
    var ids = [];
    var i;
    for (i = 0; i < pairs.length; i++) {
      var id = pairs[i].chainId || 'unknown';
      if (!by[id]) { by[id] = []; ids.push(id); }
      by[id].push(pairs[i]);
    }
    ids.sort(function (a, b) {
      var diff = sumLiq(by[b]) - sumLiq(by[a]);
      if (Math.abs(diff) > 0.5) return diff;
      var pa = CHAIN_PREF[a] == null ? 9 : CHAIN_PREF[a];
      var pb = CHAIN_PREF[b] == null ? 9 : CHAIN_PREF[b];
      return pa - pb;
    });
    var groups = [];
    for (i = 0; i < ids.length; i++) {
      var one = assess({
        pairs: by[ids[i]],
        fetchedAt: input.fetchedAt,
        blockReason: input.blockReason || '',
        chainId: ids[i]
      }, settings, now);
      groups.push(one);
    }
    if (!groups.length) {
      groups.push(assess({
        pairs: [],
        fetchedAt: input.fetchedAt,
        blockReason: input.blockReason || '',
        chainId: input.chainId || ''
      }, settings, now));
    }
    return {
      stale: !!(groups[0] && groups[0].stale),
      fetchedAt: input.fetchedAt == null ? null : input.fetchedAt,
      groups: groups
    };
  }

  return {
    SETTINGS: SETTINGS,
    STATUS: STATUS,
    FDV_NOTE: FDV_NOTE,
    STALE_REASON: STALE_REASON,
    classifyAddress: classifyAddress,
    chainsFor: chainsFor,
    normalizePair: normalizePair,
    poolUrl: poolUrl,
    sortPairs: sortPairs,
    assess: assess,
    assessAll: assessAll,
    checkDominantPool: checkDominantPool,
    checkSmallLiquidity: checkSmallLiquidity,
    checkVolumeRatio: checkVolumeRatio,
    checkPoolAge: checkPoolAge,
    checkCapToLiquidity: checkCapToLiquidity,
    formatUsd: formatUsd,
    formatPrice: formatPrice,
    formatAge: formatAge,
    formatIst: formatIst,
    formatCount: formatCount,
    formatPct: formatPct,
    isStale: isStale,
    signalLab: signalLab
  };

  function signalLab(group, stale) {
    var rows = [];
    function addRow(label, value, source, note) {
      rows.push({
        label: label,
        value: value == null || value === '' ? 'Unavailable' : String(value),
        source: source || 'DexScreener',
        note: note || ''
      });
    }
    if (stale) {
      addRow('Volume-to-liquidity ratio', 'Stale', 'DexScreener', 'Data is older than 10 minutes, so this figure was not applied.');
      addRow('Pool concentration', 'Stale', 'DexScreener', 'Data is older than 10 minutes, so this figure was not applied.');
      addRow('24h price-change structure', 'Stale', 'DexScreener', 'Data is older than 10 minutes, so this figure was not applied.');
      return { title: 'Signal Lab (T07)', beta: true, rows: rows };
    }
    var pairs = (group && group.pairs) || [];
    if (!pairs.length) {
      addRow('Volume-to-liquidity ratio', 'Unavailable', 'DexScreener', 'No pools were returned, so this figure was not applied.');
      addRow('Pool concentration', 'Unavailable', 'DexScreener', 'No pools were returned, so this figure was not applied.');
      addRow('24h price-change structure', 'Unavailable', 'DexScreener', 'No pools were returned, so this figure was not applied.');
      return { title: 'Signal Lab (T07)', beta: true, rows: rows };
    }
    var ctx = buildContext(pairs, Date.now());
    var vol = 0, liqCovered = 0, missingVol = 0, i;
    for (i = 0; i < pairs.length; i++) {
      if (pairs[i].volumeH24 == null) missingVol++;
      else {
        vol += pairs[i].volumeH24;
        if (pairs[i].liquidityUsd != null) liqCovered += pairs[i].liquidityUsd;
      }
    }
    if (missingVol === pairs.length || liqCovered <= 0) {
      addRow('Volume-to-liquidity ratio', 'Unavailable', 'DexScreener', missingVol === pairs.length ? 'No pool had a 24h volume figure.' : 'Liquidity was missing on the pools with a volume figure.');
    } else {
      addRow('Volume-to-liquidity ratio', formatTimes(vol / liqCovered), 'DexScreener', '24h volume divided by liquidity on the pools that have a volume figure. This is a structure reading, not a trade instruction.');
    }
    if (!ctx.liquidityComplete || !ctx.main || ctx.totalLiq == null || ctx.totalLiq <= 0) {
      addRow('Pool concentration', 'Unavailable', 'DexScreener', 'Liquidity is missing on one or more pools, so concentration was not applied.');
    } else {
      var share = ctx.main.liquidityUsd / ctx.totalLiq;
      var concNote = pairs.length === 1
        ? 'Only one pool was returned, so that pool is all of the listed liquidity.'
        : 'Share of listed liquidity in the largest pool.';
      addRow('Pool concentration', formatPct(share) + ' in the largest pool', 'DexScreener', concNote);
    }
    var main = ctx.main;
    if (!main || main.priceChangeH24 == null) {
      addRow('24h price-change structure', 'Unavailable', 'DexScreener', 'The largest pool had no 24h price-change figure.');
    } else {
      var ch = main.priceChangeH24;
      var band = Math.abs(ch) >= 20 ? 'wide 24h move' : Math.abs(ch) >= 8 ? 'moderate 24h move' : 'narrow 24h move';
      addRow('24h price-change structure', (ch > 0 ? '+' : '') + trimNum(ch) + '% · ' + band, 'DexScreener', 'Reported 24h price change on the largest pool. This describes the size of the move. It is not a forecast.');
    }
    return { title: 'Signal Lab (T07)', beta: true, rows: rows };
  }
});
