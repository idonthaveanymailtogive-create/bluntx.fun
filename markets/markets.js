/* Markets page. Calls DexScreener token-pairs from the browser.
   Address shape comes from BluntXCore.detect and BluntXCore.extract. */
(function () {
  'use strict';

  var M = typeof BluntXMarkets !== 'undefined' ? BluntXMarkets : null;
  var CORE = typeof BluntXCore !== 'undefined' ? BluntXCore : null;

  var DEX_LABELS = {
    raydium: 'Raydium',
    orca: 'Orca',
    meteora: 'Meteora',
    uniswap: 'Uniswap',
    aerodrome: 'Aerodrome',
    pancakeswap: 'PancakeSwap',
    sushiswap: 'SushiSwap',
    pumpfun: 'pump.fun',
    pumpswap: 'PumpSwap',
    fluxbeam: 'FluxBeam'
  };

  var CHOICES = { auto: 1, solana: 1, base: 1, ethereum: 1 };
  var state = null;
  var requestId = 0;
  var lastStale = false;

  function onReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        if (key === 'text') node.textContent = attrs[key];
        else if (key === 'className') node.className = attrs[key];
        else node.setAttribute(key, attrs[key]);
      });
    }
    return node;
  }

  function add(parent, node) { if (node) parent.appendChild(node); return node; }

  function p(text, className) {
    return el('p', { className: className || '', text: text });
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function chainLabel(id) {
    if (CORE && CORE.chainName) return CORE.chainName(id);
    if (id === 'solana') return 'Solana';
    if (id === 'base') return 'Base';
    if (id === 'ethereum') return 'Ethereum';
    if (!id) return 'Unknown';
    return id.charAt(0).toUpperCase() + id.slice(1);
  }

  function dexLabel(id) {
    var raw = String(id || '').trim();
    var key = raw.toLowerCase();
    if (!key) return { text: 'Unknown DEX', title: '' };
    if (DEX_LABELS[key]) return { text: DEX_LABELS[key], title: '' };
    // Some pools name the DEX with a contract address. Show a short form; the full value stays on the cell.
    if (/^0x[0-9a-f]{8,}$/.test(key)) {
      var text = raw.length <= 13 ? raw : raw.slice(0, 6) + '\u2026' + raw.slice(-4);
      return { text: text, title: raw };
    }
    return {
      text: key.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, function (ch) { return ch.toUpperCase(); }),
      title: ''
    };
  }

  function tokenTitle(group) {
    var main = group && group.main;
    if (!main || !main.tokenName) return 'Name not in this response';
    return main.tokenSymbol ? (main.tokenName + ' (' + main.tokenSymbol + ')') : main.tokenName;
  }

  function scannerHref(chain, addr) {
    if (!addr || !chain) return '/scanner/';
    return '/scanner/#' + chain + ':' + addr;
  }

  function messageFor(code) {
    if (code === 'empty') return 'Paste a token address.';
    if (code === 'long') return 'That is too long to be a token address.';
    if (code === 'not-address') return 'Paste a token address. Markets does not look up a name or a symbol.';
    if (code === 'unsupported') return 'This address is not a Solana or 0x address. Markets reads Solana, Base and Ethereum.';
    if (code === 'bad-chain') return 'Markets reads Solana, Base and Ethereum.';
    if (code === 'engine') return 'This page could not load its checks. Refresh and try again.';
    if (code === 'mismatch') return '';
    return 'Paste a token address.';
  }

  function mismatchMessage(kind) {
    if (kind === 'solana') return 'This is a Solana address. Set the chain to Solana or Auto-detect.';
    return 'This is an 0x address. Set the chain to Base, Ethereum or Auto-detect.';
  }

  function fetchPairs(chain, addr) {
    return new Promise(function (resolve, reject) {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (ctrl) ctrl.abort();
        else reject(new Error('timed out'));
      }, 12000);
      var url = 'https://api.dexscreener.com/token-pairs/v1/' + encodeURIComponent(chain) + '/' + encodeURIComponent(addr);
      var opts = { headers: { accept: 'application/json' } };
      if (ctrl) opts.signal = ctrl.signal;
      fetch(url, opts).then(function (res) {
        clearTimeout(timer);
        if (!res.ok) throw new Error(res.status === 429 ? 'rate-limited' : ('HTTP ' + res.status));
        return res.json();
      }).then(function (data) {
        if (!Array.isArray(data)) throw new Error('unexpected response');
        resolve(data);
      }).catch(function (err) {
        clearTimeout(timer);
        if (err && err.name === 'AbortError') reject(new Error('timed out'));
        else reject(err instanceof Error ? err : new Error('failed'));
      });
    });
  }

  function cleanError(err) {
    var msg = err && err.message ? String(err.message) : 'failed';
    if (msg === 'rate-limited' || msg === 'timed out' || msg === 'unexpected response') return msg;
    if (msg.indexOf('HTTP ') === 0 && msg.length < 20) return msg;
    return 'failed';
  }

  function writeUrl(addr, choice) {
    var path = location.pathname;
    if (/index\.html$/.test(path)) path = path.replace(/index\.html$/, '');
    if (path.charAt(path.length - 1) !== '/') path += '/';
    var q = '?a=' + encodeURIComponent(addr);
    if (choice && choice !== 'auto') q += '&chain=' + encodeURIComponent(choice);
    if ((path + location.search) !== (path + q) && (location.pathname + location.search) !== (path + q)) {
      history.replaceState(null, '', path + q);
    } else if (location.search !== q) {
      history.replaceState(null, '', path + q);
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      document.body.appendChild(area);
      area.select();
      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(area);
        if (ok) resolve();
        else reject(new Error('copy'));
      } catch (err) {
        document.body.removeChild(area);
        reject(err);
      }
    });
  }

  function sourceLine(fetchedAt, stale) {
    if (fetchedAt == null) return 'Source: DexScreener. No data fetched yet.';
    var line = 'Source: DexScreener token-pairs. Fetched ' + M.formatIst(fetchedAt) + ' IST.';
    if (stale) line += ' Stale, refresh';
    return line;
  }

  function headerLine(fetchedAt, stale) {
    var line = 'Data from DexScreener, fetched ' + M.formatIst(fetchedAt) + ' IST';
    if (stale) line += '. Stale, refresh';
    return line;
  }

  function updateBar(fetchedAt, stale) {
    var line = document.getElementById('mk-bar-line');
    if (!line) return;
    if (fetchedAt == null) line.textContent = 'Source: DexScreener. No data fetched yet.';
    else line.textContent = 'Source: DexScreener. Fetched ' + M.formatIst(fetchedAt) + ' IST.' + (stale ? ' Stale, refresh' : '');
  }

  function renderCheck(list, check) {
    var item = el('li', { className: 'mk-check' + (check.status === 'triggered' ? ' is-triggered' : '') });
    add(item, el('h3', { text: check.title }));
    add(item, el('p', { className: 'mk-state', text: check.statusLabel }));
    if (check.reason) add(item, p(check.reason, 'mk-reason'));
    if (check.values) add(item, p(check.values, 'mk-values'));
    var can = el('p', { className: 'mk-mean' });
    add(can, el('b', { text: 'What this can mean. ' }));
    can.appendChild(document.createTextNode(check.canMean));
    add(item, can);
    var does = el('p', { className: 'mk-mean' });
    add(does, el('b', { text: 'What this does not mean. ' }));
    does.appendChild(document.createTextNode(check.doesNotMean));
    add(item, does);
    if (check.fdvNote) add(item, p(check.fdvNote, 'mk-fdv'));
    list.appendChild(item);
  }

  function renderTable(pairs, now) {
    var table = el('table', { className: 'mk-table' });
    add(table, el('caption', { text: 'Pools, largest liquidity first. Each row names its chain.' }));
    var head = document.createElement('thead');
    var hr = document.createElement('tr');
    var labels = ['Chain', 'DEX', 'Pair', 'Liquidity', '24h volume', '24h buys / sells', 'Age', 'Price', 'Pool page'];
    labels.forEach(function (label) {
      var th = el('th', { text: label });
      th.setAttribute('scope', 'col');
      hr.appendChild(th);
    });
    head.appendChild(hr);
    table.appendChild(head);
    var body = document.createElement('tbody');
    pairs.forEach(function (pair) {
      var tr = document.createElement('tr');
      var pairName = (pair.baseSymbol || 'Token') + ' / ' + (pair.quoteSymbol || 'Token');
      var tx = M.formatCount(pair.buysH24) + ' / ' + M.formatCount(pair.sellsH24);
      var href = M.poolUrl(pair);
      var dex = dexLabel(pair.dexId);
      var cells = [
        { text: chainLabel(pair.chainId), title: '' },
        dex,
        { text: pairName, title: '' },
        { text: M.formatUsd(pair.liquidityUsd), title: '' },
        { text: M.formatUsd(pair.volumeH24), title: '' },
        { text: tx, title: '' },
        { text: M.formatAge(pair.pairCreatedAt, now), title: '' },
        { text: pair.tokenIsBase ? M.formatPrice(pair.priceUsd) : 'Unavailable', title: '' }
      ];
      cells.forEach(function (cell, i) {
        var td = document.createElement('td');
        td.setAttribute('data-label', labels[i]);
        var val = el('span', { className: 'mk-cell', text: cell.text });
        if (cell.title) val.setAttribute('title', cell.title);
        td.appendChild(val);
        tr.appendChild(td);
      });
      var linkTd = document.createElement('td');
      linkTd.setAttribute('data-label', 'Pool page');
      if (href) {
        var a = el('a', { text: 'DexScreener' });
        a.href = href;
        a.rel = 'noopener noreferrer';
        linkTd.appendChild(a);
      } else {
        linkTd.textContent = 'Unavailable';
      }
      tr.appendChild(linkTd);
      body.appendChild(tr);
    });
    table.appendChild(body);
    return table;
  }

  function render(now) {
    now = now || Date.now();
    var out = document.getElementById('mk-out');
    var idle = document.getElementById('mk-idle');
    if (!out) return;
    if (!state) {
      out.hidden = true;
      if (idle) idle.hidden = false;
      updateBar(null, false);
      return;
    }
    if (idle) idle.hidden = true;
    out.hidden = false;
    out.removeAttribute('aria-busy');
    clear(out);

    var stale = state.fetchedAt != null && M.isStale(state.fetchedAt, now, M.SETTINGS);
    lastStale = stale;
    updateBar(state.fetchedAt, stale);

    if (state.banner) add(out, p(state.banner, 'mk-banner'));

    if (state.addr) {
      var head = el('header', { className: 'mk-token' });
      if (state.groups && state.groups.length === 1 && state.groups[0].pairs.length) {
        add(head, el('h2', { className: 'mk-name', text: tokenTitle(state.groups[0]) }));
        add(head, p(chainLabel(state.groups[0].chainId), 'mk-chain'));
      } else if (state.groups && state.groups.length > 1) {
        add(head, el('h2', { className: 'mk-name', text: 'Each chain is a different token' }));
        add(head, p(state.groups.map(function (g) { return chainLabel(g.chainId); }).join(' and '), 'mk-chain'));
      } else if (state.queried && state.queried.length) {
        add(head, el('h2', { className: 'mk-name', text: 'No token name in this response' }));
        add(head, p(state.queried.map(chainLabel).join(' and '), 'mk-chain'));
      }
      var addrRow = el('p', { className: 'mk-addr' });
      add(addrRow, el('span', { text: state.addr }));
      var copyBtn = el('button', { type: 'button', className: 'mk-copy', text: 'Copy' });
      copyBtn.setAttribute('aria-label', 'Copy address');
      copyBtn.addEventListener('click', function () {
        copyText(state.addr).then(function () {
          copyBtn.textContent = 'Copied';
          setTimeout(function () { copyBtn.textContent = 'Copy'; }, 1600);
        }).catch(function () {
          copyBtn.textContent = 'Copy failed';
          setTimeout(function () { copyBtn.textContent = 'Copy'; }, 1600);
        });
      });
      addrRow.appendChild(copyBtn);
      head.appendChild(addrRow);
      if (state.fetchedAt != null) add(head, p(headerLine(state.fetchedAt, stale), 'mk-fetched'));
      var refresh = el('button', { type: 'button', className: 'mk-refresh', text: 'Refresh' });
      refresh.addEventListener('click', function () { run(); });
      head.appendChild(refresh);
      out.appendChild(head);
    }

    (state.notes || []).forEach(function (text) { add(out, p(text, 'mk-note')); });

    if (state.pairs && state.pairs.length) {
      var pools = el('section', { className: 'mk-panel', id: 'mk-pools' });
      add(pools, el('h2', { text: 'Pools' }));
      if (state.fetchedAt != null) add(pools, p(sourceLine(state.fetchedAt, stale), 'mk-source'));
      add(pools, p('Price is shown when this token is the base of the pool.', 'mk-note'));
      if (state.pairs.length === 1) add(pools, p('One pool was returned for this lookup. Treat the figures as a single-pool reading.', 'mk-note'));
      pools.appendChild(renderTable(M.sortPairs(state.pairs), now));
      out.appendChild(pools);
    }

    if (state.viewGroups && state.viewGroups.length && M.signalLab) {
      var lab = el('section', { className: 'mk-panel', id: 'mk-signal' });
      add(lab, el('h2', { text: 'Signal Lab (T07)' }));
      add(lab, p('Beta. Read-only market structure from DexScreener. These figures help you check how the listed pools look. They are not a trade instruction.', 'mk-note'));
      if (stale) add(lab, p('Stale, refresh. Signal Lab figures are not applied while the fetch is stale.', 'mk-banner'));
      (state.viewGroups || []).forEach(function (group) {
        var block = el('div', { className: 'mk-group' });
        add(block, el('h3', { text: (group.chainId ? chainLabel(group.chainId) : 'This lookup') + ' structure' }));
        var report = M.signalLab(group, stale);
        (report.rows || []).forEach(function (row) {
          var item = el('article', { className: 'mk-signal-row' });
          add(item, el('h3', { text: row.label }));
          add(item, el('p', { className: 'mk-state', text: row.value }));
          add(item, p('Source: ' + row.source, 'mk-source'));
          if (row.note) add(item, p(row.note, 'mk-note'));
          block.appendChild(item);
        });
        lab.appendChild(block);
      });
      out.appendChild(lab);
    }

    if (state.viewGroups && state.viewGroups.length) {
    var trust = el('section', { className: 'mk-panel mk-trust', id: 'mk-trust' });
    add(trust, el('h2', { text: 'How far to trust these numbers' }));
    var lead = state.groups && state.groups.length > 1
      ? 'Checks are separate for each chain. The same address on two chains is not the same token. Triggered means the condition was met. It is not a verdict.'
      : 'These checks use this chain\'s pools only. Triggered means the condition was met. It is not a verdict.';
    add(trust, p(lead, 'mk-note'));
    if (state.fetchedAt != null) add(trust, p(sourceLine(state.fetchedAt, stale), 'mk-source'));
    (state.viewGroups || []).forEach(function (group) {
      var block = el('div', { className: 'mk-group' });
      var chainText = group.chainId ? chainLabel(group.chainId) : (state.queried || []).map(chainLabel).join(' and ');
      var label = chainText + ' · ' + tokenTitle(group);
      if (group.pairs && group.pairs.length) {
        label += ' · ' + group.pairs.length + (group.pairs.length === 1 ? ' pool' : ' pools');
      }
      add(block, el('h3', { text: label }));
      var list = el('ol', { className: 'mk-checks' });
      (group.checks || []).forEach(function (check) {
        var shown = check;
        if (stale) {
          shown = {
            id: check.id,
            title: check.title,
            status: 'unable',
            statusLabel: 'Unable to assess',
            values: check.values,
            canMean: check.canMean,
            doesNotMean: check.doesNotMean,
            reason: M.STALE_REASON,
            fdvNote: check.fdvNote || ''
          };
        }
        renderCheck(list, shown);
      });
      block.appendChild(list);
      trust.appendChild(block);
    });
    out.appendChild(trust);
    }

    if (state.addr && state.queried && state.queried.length) {
      var risks = el('section', { className: 'mk-risks', id: 'mk-risks' });
      add(risks, el('h2', { text: 'Risks to look into' }));
      add(risks, p('Pool numbers are not a contract check. The Scanner report is separate from the market data on this page.', 'mk-note'));
      var links = el('p', { className: 'mk-risk-links' });
      state.queried.forEach(function (chain) {
        var a = el('a', { text: state.queried.length > 1 ? ('Open the Scanner report on ' + chainLabel(chain)) : 'Open the Scanner report for this address' });
        a.href = scannerHref(chain, state.addr);
        links.appendChild(a);
      });
      risks.appendChild(links);
      out.appendChild(risks);
    }
  }

  function watchStale() {
    if (!state || state.fetchedAt == null) return;
    var stale = M.isStale(state.fetchedAt, Date.now(), M.SETTINGS);
    if (stale !== lastStale) render(Date.now());
  }

  function run() {
    var input = document.getElementById('mk-address');
    var select = document.getElementById('mk-chain');
    var go = document.getElementById('mk-go');
    var out = document.getElementById('mk-out');
    if (!input || !select || !M || !CORE) {
      state = { banner: 'This page could not load its checks. Refresh and try again.', addr: '', notes: [], pairs: [], viewGroups: [], queried: [] };
      render(Date.now());
      return;
    }
    var choice = CHOICES[select.value] ? select.value : 'auto';
    var found = M.classifyAddress(input.value, CORE.detect, CORE.extract);
    if (!found.ok) {
      state = { banner: messageFor(found.code), addr: '', notes: [], pairs: [], viewGroups: [], queried: [], fetchedAt: null };
      render(Date.now());
      return;
    }
    var plan = M.chainsFor(found.kind, choice);
    if (!plan.ok) {
      state = {
        banner: plan.code === 'mismatch' ? mismatchMessage(found.kind) : messageFor(plan.code),
        addr: found.addr,
        notes: [],
        pairs: [],
        viewGroups: [],
        queried: [],
        fetchedAt: null
      };
      render(Date.now());
      return;
    }
    input.value = found.addr;
    writeUrl(found.addr, choice);
    var id = ++requestId;
    if (go) go.disabled = true;
    if (out) {
      out.hidden = false;
      out.setAttribute('aria-busy', 'true');
      clear(out);
      out.appendChild(p('Loading pools from DexScreener.', 'mk-loading'));
    }
    var idle = document.getElementById('mk-idle');
    if (idle) idle.hidden = true;

    Promise.all(plan.chains.map(function (chain) {
      return fetchPairs(chain, found.addr).then(function (rows) {
        return { chain: chain, rows: rows, error: '' };
      }, function (err) {
        return { chain: chain, rows: null, error: cleanError(err) };
      });
    })).then(function (attempts) {
      if (id !== requestId) return;
      var notes = [];
      var pairs = [];
      var problems = 0;
      var fetchedAt = Date.now();
      attempts.forEach(function (attempt) {
        if (attempt.error) {
          problems += 1;
          notes.push(chainLabel(attempt.chain) + ' could not be checked (' + attempt.error + ').');
          return;
        }
        if (attempt.rows.length === 30) {
          notes.push(chainLabel(attempt.chain) + ': the response included 30 pools. DexScreener did not send a further page, so this token may have more pools.');
        }
        var kept = 0;
        attempt.rows.forEach(function (row) {
          var norm = M.normalizePair(row, found.addr, attempt.chain);
          if (!norm) return;
          kept += 1;
          pairs.push(norm);
        });
        var dropped = attempt.rows.length - kept;
        if (dropped > 0) notes.push(chainLabel(attempt.chain) + ': ' + dropped + ' rows did not include this address and were left out.');
        if (!attempt.rows.length) notes.push(chainLabel(attempt.chain) + ' returned no pools.');
      });
      if (plan.ambiguous) {
        notes.unshift('Auto-detect read Base and Ethereum. Each pool is marked with its chain.');
      }
      var allFailed = problems === attempts.length;
      var report = M.assessAll({
        pairs: allFailed ? [] : pairs,
        fetchedAt: allFailed ? null : fetchedAt,
        blockReason: allFailed ? 'DexScreener did not return pool data, so this check was not applied.' : '',
        chainId: plan.chains.length === 1 ? plan.chains[0] : ''
      }, M.SETTINGS, fetchedAt);
      if (!allFailed && !pairs.length && plan.chains.length === 1) {
        report = M.assessAll({ pairs: [], fetchedAt: fetchedAt, chainId: plan.chains[0] }, M.SETTINGS, fetchedAt);
      }
      var viewGroups = report.groups.filter(function (group) { return group.pairs.length || plan.chains.length === 1 || allFailed; });
      if (!viewGroups.length) viewGroups = report.groups;
      state = {
        banner: allFailed ? 'Unable to assess. DexScreener did not return pool data.' : '',
        addr: found.addr,
        notes: notes,
        pairs: pairs,
        viewGroups: viewGroups,
        groups: report.groups.filter(function (group) { return group.pairs.length; }),
        queried: plan.chains,
        fetchedAt: allFailed ? null : fetchedAt
      };
      if (!pairs.length && !allFailed) {
        notes.push('If this is a pool address, paste the token address. Markets does not look up a name or a symbol.');
      }
      render(fetchedAt);
    }).catch(function () {
      if (id !== requestId) return;
      state = {
        banner: 'Unable to assess. DexScreener did not return pool data.',
        addr: found.addr,
        notes: [],
        pairs: [],
        viewGroups: M.assessAll({
          pairs: [],
          fetchedAt: null,
          blockReason: 'DexScreener did not return pool data, so this check was not applied.',
          chainId: plan.chains[0] || ''
        }).groups,
        groups: [],
        queried: plan.chains,
        fetchedAt: null
      };
      render(Date.now());
    }).then(function () {
      if (id === requestId && go) go.disabled = false;
    });
  }

  onReady(function () {
    var form = document.getElementById('mk-form');
    var input = document.getElementById('mk-address');
    var select = document.getElementById('mk-chain');
    if (!form || !input || !select) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      run();
    });
    Array.prototype.forEach.call(document.querySelectorAll('.ex'), function (btn) {
      btn.addEventListener('click', function () {
        input.value = btn.getAttribute('data-address') || '';
        var chain = btn.getAttribute('data-chain') || 'auto';
        if (CHOICES[chain]) select.value = chain;
        run();
      });
    });
    var params;
    try { params = new URLSearchParams(location.search); } catch (e) { params = null; }
    if (params) {
      var choice = params.get('chain') || 'auto';
      if (CHOICES[choice]) select.value = choice;
      var initial = params.get('a');
      if (initial) {
        input.value = initial;
        run();
      }
    }
    setInterval(watchStale, 15000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) watchStale();
    });
  });
})();
