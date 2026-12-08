/* Contract Lab page. Reads config.js, asks the Worker for published source, then runs analyze.js.
   The Worker address is the only network target. API data is inserted as text, never as HTML. */
(function () {
  'use strict';

  var OFF = "Contract Lab isn't switched on yet";
  var ADDR = /^0x[0-9a-fA-F]{40}$/;
  var chainsApi = window.BluntXContractLabChains;
  var analyzeApi = window.BluntXContractLabAnalyze;
  var busy = false;

  function $(id) { return document.getElementById(id); }

  function configuredWorker() {
    var raw = String((window.BluntXContractLabConfig || {}).WORKER_URL || '').trim();
    if (!raw) return { url: '', reason: 'empty' };
    var u;
    try { u = new URL(raw); } catch (e) { return { url: '', reason: 'bad' }; }
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return { url: '', reason: 'bad' };
    var path = u.pathname.replace(/\/+$/, '');
    if (path === '/source') path = '';
    if (path) return { url: '', reason: 'bad' };
    return { url: u.origin, reason: 'ok' };
  }

  function extractAddress(raw) {
    var m = String(raw || '').match(/0x[0-9a-fA-F]{40}/);
    return m ? m[0] : String(raw || '').trim();
  }

  function chainFromLink(raw) {
    var s = String(raw || '').toLowerCase();
    if (s.indexOf('basescan.org') >= 0) return 'base';
    if (s.indexOf('etherscan.io') >= 0) return 'ethereum';
    return '';
  }

  function notOn(id) {
    var c = chainsApi.get(id);
    if (c && c.comingSoon) return c.name + ' is coming soon. Only Ethereum is switched on for now.';
    return c ? 'That chain is not switched on.' : 'Choose Ethereum.';
  }

  function setLive(text) {
    var el = $('cl-live');
    if (el) el.textContent = text || '';
  }

  function clearReport() {
    var box = $('cl-report');
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    box.hidden = true;
  }

  function showOff(reason) {
    var off = $('cl-off');
    var extra = $('cl-off-extra');
    if (off) off.hidden = false;
    if (!extra) return;
    if (reason === 'bad') extra.textContent = 'The lookup address in the page config is not a plain https link.';
    else extra.textContent = 'The lookup service is not connected. This page cannot read source until a Worker address is added. No key is stored in the page.';
  }

  function hideOff() {
    var off = $('cl-off');
    if (off) off.hidden = true;
  }

  function fillChains(selected) {
    var sel = $('cl-chain');
    if (!sel || !chainsApi) return;
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    chainsApi.enabled().forEach(function (c) {
      var opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      sel.appendChild(opt);
    });
    chainsApi.comingSoon().forEach(function (c) {
      var opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name + ' (coming soon)';
      opt.disabled = true;
      sel.appendChild(opt);
    });
    var chain = chainsApi.get(selected);
    if (chain && chain.enabled) sel.value = chain.id;
    else sel.value = 'ethereum';
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function addSentence(parent, label, text) {
    var p = document.createElement('p');
    var b = document.createElement('strong');
    b.textContent = label;
    p.appendChild(b);
    p.appendChild(document.createTextNode(' ' + text));
    parent.appendChild(p);
  }

  function addLines(parent, lines) {
    (lines || []).forEach(function (line) {
      var pre = el('pre', 'cl-line');
      var loc = el('span', 'cl-line-loc', 'Source line · ' + line.file + ':' + line.line);
      var code = document.createElement('code');
      code.textContent = line.text;
      pre.appendChild(loc);
      pre.appendChild(code);
      parent.appendChild(pre);
    });
  }

  function addBlock(parent, block) {
    var card = el('article', 'cl-card');
    card.appendChild(el('h3', '', block.title));
    addSentence(card, 'Seen.', block.seen);
    addSentence(card, 'What this can mean.', block.canMean);
    addSentence(card, 'What this does not prove.', block.doesNotProve);
    addLines(card, block.lines);
    parent.appendChild(card);
  }

  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try { return d.toLocaleString(); } catch (e) { return iso; }
  }

  function render(data, chain, address, note) {
    var report = analyzeApi.analyze({
      sourceCode: data.sourceCode || '',
      contractName: data.contractName || '',
      compiler: data.compiler || '',
      proxy: data.proxy,
      implementation: data.implementation,
      sourcePublished: !!data.sourcePublished,
      sourceTooLarge: !!data.sourceTooLarge
    });
    var chainInfo = chainsApi.get(chain);
    var box = $('cl-report');
    clearReport();
    box.hidden = false;

    box.appendChild(el('h2', 'cl-block', 'What the source shows'));

    var meta = el('p', 'cl-meta');
    meta.appendChild(el('span', '', (chainInfo ? chainInfo.name : chain) + ' · '));
    var addr = el('span', 'cl-addr', address);
    meta.appendChild(addr);
    box.appendChild(meta);

    var links = el('div', 'cl-links');
    var copy = el('button', 'cl-textbtn', 'Copy address');
    copy.type = 'button';
    copy.addEventListener('click', function () {
      var done = function () { copy.textContent = 'Address copied'; };
      var fail = function () { copy.textContent = 'Select the address above'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(address).then(done, fail);
      else fail();
    });
    links.appendChild(copy);
    var explorer = chainsApi.explorerUrl(chain, address);
    if (explorer) {
      var ext = el('a', '', 'Open the published source');
      ext.href = explorer;
      ext.target = '_blank';
      ext.rel = 'noopener noreferrer';
      links.appendChild(ext);
    }
    var scan = el('a', '', 'Open this address in the Scanner');
    scan.href = '/scanner/#' + chain + ':' + address;
    links.appendChild(scan);
    box.appendChild(links);
    box.appendChild(el('p', 'cl-files', 'The Scanner is a separate check. It is not a review of this source.'));

    if (note) box.appendChild(el('p', 'cl-meta', note));
    if (data.contractName) box.appendChild(el('p', 'cl-meta', 'Name on the explorer: ' + data.contractName));
    if (data.compiler) box.appendChild(el('p', 'cl-meta', 'Compiler on the explorer: ' + data.compiler));
    var fetched = when(data.fetchedAt);
    if (fetched) box.appendChild(el('p', 'cl-meta', 'Fetched ' + fetched + ' on this device.'));
    if (data.cached) box.appendChild(el('p', 'cl-meta', 'Stored copy reused, so the source service was not asked again.'));
    if (report.fileNames && report.fileNames.length) {
      var names = report.fileNames.slice(0, 12);
      var more = report.fileNames.length > 12 ? ' and ' + (report.fileNames.length - 12) + ' more' : '';
      box.appendChild(el('p', 'cl-files', 'Files: ' + names.join(', ') + more));
    }

    addBlock(box, report.verification);
    addBlock(box, report.proxy);

    box.appendChild(el('h2', 'cl-block', 'Powers seen in the source'));
    if (report.powersNote) {
      box.appendChild(el('p', 'cl-files', report.powersNote));
    } else if (!report.powers.length) {
      box.appendChild(el('p', 'cl-files', 'No owner or admin power from this list was seen in the published source. That does not mean the code was cleared.'));
    } else {
      report.powers.forEach(function (block) { addBlock(box, block); });
    }

    var limits = el('section', 'cl-limit');
    limits.appendChild(el('h2', '', 'What this screen cannot know'));
    var ul = document.createElement('ul');
    report.limits.forEach(function (item) {
      ul.appendChild(el('li', '', item));
    });
    limits.appendChild(ul);
    box.appendChild(limits);

    var again = el('section', 'cl-again');
    again.appendChild(el('p', '', 'Not an audit. Automated screening of published source. If nothing is listed, these checks did not see it. That does not mean the code is free of problems.'));
    box.appendChild(again);
    box.appendChild(el('p', 'cl-source', 'Source from Etherscan. Powered by Etherscan.'));
    setLive('');
  }

  async function lookup(chain, address, rawNote) {
    var setup = configuredWorker();
    if (!setup.url) {
      showOff(setup.reason);
      clearReport();
      setLive(OFF);
      return;
    }
    hideOff();
    if (!chainsApi.get(chain) || !chainsApi.get(chain).enabled) {
      clearReport();
      setLive(notOn(chain));
      return;
    }
    if (!ADDR.test(address)) {
      clearReport();
      setLive('That does not look like a contract address. It should start with 0x and have 40 hex characters after it.');
      return;
    }
    if (busy) return;
    busy = true;
    var button = $('cl-go');
    if (button) button.disabled = true;
    clearReport();
    setLive(rawNote ? rawNote + ' Reading published source…' : 'Reading published source…');
    var endpoint = setup.url + '/source?chain=' + encodeURIComponent(chain) + '&address=' + encodeURIComponent(address);
    try {
      var res = await fetch(endpoint, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        credentials: 'omit',
        cache: 'no-store'
      });
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok || !data || data.ok === false) {
        setLive(data && data.error ? data.error : 'The lookup did not return source.');
        return;
      }
      if (data.chain !== chain || String(data.address || '').toLowerCase() !== address.toLowerCase()) {
        setLive('The lookup returned a different contract. Nothing was shown.');
        return;
      }
      render(data, chain, address.toLowerCase(), rawNote);
    } catch (e) {
      setLive('The lookup did not go through. If the Worker uses a custom domain, the page policy still needs that domain. A workers.dev address works as the page is shipped.');
    } finally {
      busy = false;
      if (button) button.disabled = false;
    }
  }

  function writeUrl(chain, address) {
    var next = '/contract-lab/?a=' + encodeURIComponent(address) + '&chain=' + encodeURIComponent(chain);
    try { history.pushState({ a: address, chain: chain }, '', next); } catch (e) {}
  }

  function go(push) {
    var raw = $('cl-address').value;
    var hinted = chainFromLink(raw);
    var chain = hinted || $('cl-chain').value;
    if (hinted) $('cl-chain').value = hinted;
    var address = extractAddress(raw);
    $('cl-address').value = address;
    var note = '';
    if (hinted) note = 'Chain set from the link.';
    if (!configuredWorker().url) {
      showOff(configuredWorker().reason);
      setLive(OFF);
      return;
    }
    if (!ADDR.test(address)) {
      setLive('That does not look like a contract address. It should start with 0x and have 40 hex characters after it.');
      clearReport();
      return;
    }
    if (push) writeUrl(chain, address);
    lookup(chain, address, note);
  }

  function fromQuery(pushNote) {
    var q = new URLSearchParams(location.search);
    var rawChain = (q.get('chain') || '').trim().toLowerCase();
    var rawAddr = q.get('a') || q.get('address') || '';
    var address = extractAddress(rawAddr);
    if (!address && !rawChain) return;
    var note = '';
    var chain = rawChain;
    if (!chain) {
      chain = 'ethereum';
      note = 'Chain was not in the link, so this lookup used Ethereum.';
    }
    fillChains(chain);
    if ($('cl-address') && address) $('cl-address').value = address;
    if (pushNote) note = pushNote;
    if (!configuredWorker().url) {
      showOff(configuredWorker().reason);
      setLive(OFF);
      return;
    }
    var known = chainsApi.get(chain);
    if (!known || !known.enabled) {
      setLive(notOn(chain));
      return;
    }
    if (!ADDR.test(address)) {
      if (rawAddr) setLive('That does not look like a contract address. It should start with 0x and have 40 hex characters after it.');
      return;
    }
    lookup(chain, address, note);
  }

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  ready(function () {
    if (!chainsApi || !analyzeApi) return;
    fillChains('ethereum');
    var setup = configuredWorker();
    if (setup.url) hideOff();
    else showOff(setup.reason);
    var form = $('cl-form');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      go(true);
    });
    window.addEventListener('popstate', function () { fromQuery(''); });
    fromQuery('');
  });
})();
