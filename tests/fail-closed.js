/* Fail-closed Token Checker regressions for findings A1, A2 and A3.
   Uses made-up gather() data only. Does not call the network.
   The coding agent writes this file and does not run it.
   Tester: node tests/fail-closed.js
*/
'use strict';
const fs = require('fs');
const path = require('path');
const core = require('../core.js');

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}

function bandOf(s) {
  if (!s || s.verdict === 'error') return 'error';
  if (s.verdict === 'green') return 'Low';
  if (s.verdict === 'yellow') return 'Caution';
  if (s.verdict === 'red') return 'High';
  return s.verdict;
}
function rank(s) {
  if (!s || s.verdict === 'error') return -1;
  if (s.verdict === 'green') return 0;
  if (s.verdict === 'yellow') return 1;
  return 2;
}
function textOf(s) {
  return ((s && s.reasons) || []).map(function (r) { return r.text; }).join('\n');
}
function titleOf(s) {
  return core.title(s).join(' | ');
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }

const NOW = Date.UTC(2026, 5, 1);
const ADDR = '0x' + 'ab'.repeat(20);
const SOL = 'So11111111111111111111111111111111111111112';

function pair(chain, addr, quoteSym) {
  return {
    chainId: chain, dexId: chain === 'solana' ? 'raydium' : 'uniswap',
    pairAddress: chain === 'solana' ? 'Pair1111111111111111111111111111111111111' : '0x' + '11'.repeat(20),
    labels: ['v2'],
    baseToken: { address: addr, symbol: 'TEST', name: 'Test' },
    quoteToken: { address: chain === 'solana' ? SOL : '0x' + '22'.repeat(20), symbol: quoteSym, name: quoteSym },
    liquidity: { usd: 250000 }, fdv: 2000000, marketCap: 2000000, priceUsd: '1',
    pairCreatedAt: NOW - 400 * 864e5, volume: { h24: 80000 },
    txns: { h24: { buys: 40, sells: 35 }, h1: { buys: 3, sells: 2 } },
    priceChange: { h1: 0, h6: 0 }
  };
}

function goPlusClean(extra) {
  return Object.assign({
    token_name: 'Test', token_symbol: 'TEST', is_open_source: '1', is_honeypot: '0',
    owner_address: '0x0000000000000000000000000000000000000000',
    buy_tax: '0', sell_tax: '0', is_mintable: '0', hidden_owner: '0',
    owner_change_balance: '0', can_take_back_ownership: '0',
    is_proxy: '0', holder_count: '1200',
    holders: [
      { address: '0x' + '31'.repeat(20), tag: '', is_contract: 0, percent: '0.04', is_locked: 0 },
      { address: '0x' + '32'.repeat(20), tag: '', is_contract: 0, percent: '0.03', is_locked: 0 }
    ],
    lp_holders: [
      { address: '0x000000000000000000000000000000000000dead', tag: 'burn', percent: '0.95', is_locked: 1, is_contract: 0 }
    ],
    dex: [{ liquidity: '250000', pair: '0x' + '11'.repeat(20), name: 'UniswapV2', liquidity_type: 'UniV2' }]
  }, extra || {});
}

function hpOk() {
  return {
    simulationSuccess: true,
    honeypotResult: { isHoneypot: false },
    simulationResult: { buyTax: 0, sellTax: 0, transferTax: 0 },
    contractCode: { openSource: true, rootOpenSource: true, isProxy: false, hasProxyCalls: false },
    summary: { risk: 'low', flags: [] }
  };
}

function evmToken(chain, mutate) {
  const d = {
    addr: ADDR, mint: ADDR, kind: 'evm', chain: chain, engine: 'goplus',
    sources: { dexscreener: 'ok', goplus: 'ok', honeypot: 'ok', goplusCreator: 'ok' },
    errors: {},
    pairs: [pair(chain, ADDR, chain === 'bsc' ? 'WBNB' : 'WETH')],
    gp: goPlusClean(),
    hp: hpOk(),
    creatorSec: {
      cybercrime: '0', stealing_attack: '0', sanctioned: '0', phishing_activities: '0',
      number_of_malicious_contracts_created: '0', honeypot_related_address: '0'
    }
  };
  if (chain !== 'ethereum' && chain !== 'bsc' && chain !== 'base') {
    delete d.hp;
    delete d.sources.honeypot;
  }
  if (mutate) mutate(d);
  return d;
}

function rugFull() {
  return {
    mint: SOL, creator: 'Creator111111111111111111111111111111111',
    creatorTokens: [], graphInsidersDetected: 0, markets: [],
    risks: [], rugged: false, lockers: {},
    token: { supply: 1000000000, decimals: 9 },
    verification: { jup_strict: true, jup_verified: true }
  };
}

function solToken(mutate) {
  const d = {
    addr: SOL, mint: SOL, kind: 'solana', chain: 'solana', engine: 'solana',
    sources: { dexscreener: 'ok', rpcAccount: 'ok', rugcheck: 'ok' },
    errors: {},
    pairs: [pair('solana', SOL, 'USDC')],
    mintAuthority: null, freezeAuthority: null, authoritiesKnown: true, ext: {},
    supply: { uiAmount: 1000000000, uiAmountString: '1000000000' },
    largest: [
      { address: 'Hold1111111111111111111111111111111111111', owner: 'Own11111111111111111111111111111111111111', uiAmount: 40000000, uiAmountString: '40000000' }
    ],
    rug: rugFull()
  };
  if (mutate) mutate(d);
  return d;
}

function score(d) { return core.score(d, NOW); }

console.log('core ' + core.VERSION);
console.log('— A1: honeypot.is fails and GoPlus has no honeypot field —');
(function () {
  const full = score(evmToken('ethereum'));
  check('full Ethereum data can be Low risk', full.verdict === 'green', bandOf(full) + ' ' + full.points);

  const a1 = score(evmToken('ethereum', function (d) {
    delete d.hp;
    delete d.gp.is_honeypot;
    d.errors.honeypot = 'HTTP 503';
    delete d.sources.honeypot;
  }));
  const t = textOf(a1);
  check('A1 is never Low risk', a1.verdict !== 'green', bandOf(a1));
  check('A1 uses Caution: not enough data', a1.lowData === true && /^Caution: not enough data/.test(titleOf(a1)), titleOf(a1));
  check('A1 names the failed sell simulation', /sell simulation/i.test(titleOf(a1) + '\n' + t), titleOf(a1));
  check('A1 does not treat missing honeypot as no', !/GoPlus reports no honeypot behaviour/.test(t), t);
  check('A1 says honeypot status is unknown', /unknown/i.test(t), t);
  check('A1 is not greener than full data', rank(a1) >= rank(full), bandOf(a1) + ' vs ' + bandOf(full));
  check('A1 confidence is lower than full data', a1.confidence.pct < full.confidence.pct, a1.confidence.pct + ' vs ' + full.confidence.pct);
})();

console.log('— A2: honeypot.is fails but GoPlus answers no —');
(function () {
  const full = score(evmToken('ethereum'));
  const a2 = score(evmToken('ethereum', function (d) {
    delete d.hp;
    d.errors.honeypot = 'HTTP 503';
    delete d.sources.honeypot;
  }));
  const t = textOf(a2);
  check('A2 is never Low risk', a2.verdict !== 'green', bandOf(a2));
  check('A2 uses Caution: not enough data', a2.lowData === true && /Caution: not enough data/.test(titleOf(a2)), titleOf(a2));
  check('A2 report says the sell simulation failed', /sell simulation failed|could not simulate a sale/i.test(t), t);
  check('A2 title names the sell simulation check', /sell simulation/i.test(titleOf(a2)), titleOf(a2));
  check('A2 confidence includes sell simulation as missing', (a2.confidence.missing || []).indexOf('sell simulation') >= 0, JSON.stringify(a2.confidence.missing));
  check('A2 confidence is lower than full data', a2.confidence.pct < full.confidence.pct, a2.confidence.pct + ' vs ' + full.confidence.pct);
  check('A2 is not greener than full data', rank(a2) >= rank(full));
  const sellArea = (a2.confidence.areas || []).filter(function (x) { return x.key === 'sell'; })[0];
  check('A2 sell simulation is visible in the confidence report', sellArea && sellArea.state === 'missing', sellArea && sellArea.state);
})();

console.log('— A2 on Base and BSC —');
['base', 'bsc'].forEach(function (chain) {
  const full = score(evmToken(chain));
  const miss = score(evmToken(chain, function (d) {
    delete d.hp;
    d.errors.honeypot = 'timeout';
    delete d.sources.honeypot;
  }));
  check(chain + ' full data can be Low risk', full.verdict === 'green', bandOf(full) + ' ' + full.points);
  check(chain + ' failed sell simulation is never Low risk', miss.verdict !== 'green', bandOf(miss));
  check(chain + ' failed sell simulation is not greener than full data', rank(miss) >= rank(full));
});

console.log('— missing honeypot or tax fields —');
(function () {
  const fullEth = score(evmToken('ethereum'));
  const noTax = score(evmToken('ethereum', function (d) {
    delete d.gp.buy_tax;
    delete d.gp.sell_tax;
    d.hp.simulationResult = {};
  }));
  check('missing tax fields are never Low risk', noTax.verdict !== 'green', bandOf(noTax));
  check('missing tax fields are reported as unknown', /tax is unknown/i.test(textOf(noTax)), textOf(noTax));
  check('missing tax is not greener than full data', rank(noTax) >= rank(fullEth));

  const arbFull = score(evmToken('arbitrum'));
  check('other EVM with GoPlus honeypot field can be Low risk', arbFull.verdict === 'green', bandOf(arbFull) + ' ' + arbFull.points);
  const arbMissing = score(evmToken('arbitrum', function (d) { delete d.gp.is_honeypot; }));
  check('other EVM missing GoPlus honeypot field is never Low risk', arbMissing.verdict !== 'green', bandOf(arbMissing));
  check('other EVM missing field is not treated as no honeypot', !/GoPlus reports no honeypot behaviour/.test(textOf(arbMissing)), textOf(arbMissing));
  check('other EVM missing field is not greener than full data', rank(arbMissing) >= rank(arbFull));
})();

console.log('— A3: Solana RugCheck missing or failed —');
(function () {
  const full = score(solToken());
  check('full Solana data can be Low risk', full.verdict === 'green', bandOf(full) + ' ' + full.points);

  const missing = score(solToken(function (d) {
    delete d.rug;
    d.errors.rugcheck = 'HTTP 503';
    delete d.sources.rugcheck;
  }));
  check('A3 missing RugCheck is never Low risk', missing.verdict !== 'green', bandOf(missing) + ' conf ' + missing.confidence.level);
  check('A3 uses Caution: not enough data', missing.lowData === true && /Caution: not enough data/.test(titleOf(missing)), titleOf(missing));
  check('A3 names the RugCheck report', /RugCheck report/i.test(titleOf(missing) + '\n' + textOf(missing)), titleOf(missing));
  check('A3 is not greener than full data', rank(missing) >= rank(full));

  const failedRug = score(solToken(function (d) {
    delete d.rug;
    d.errors.rugcheck = 'no report';
    delete d.sources.rugcheck;
  }));
  check('A3 failed RugCheck is never Low risk', failedRug.verdict !== 'green', bandOf(failedRug));

  const summary = score(solToken(function (d) {
    d.rugSummary = true;
    d.rug = { risks: [], score: 1 };
    d.sources.rugcheck = 'summary only (full report rate-limited)';
  }));
  check('A3 RugCheck summary only is never Low risk', summary.verdict !== 'green', bandOf(summary));
})();

console.log('— providers switched off one at a time and together —');
(function () {
  const full = score(evmToken('ethereum'));
  const cases = [
    ['GoPlus off', function (d) { delete d.gp; d.errors.goplus = 'HTTP 503'; delete d.sources.goplus; d.engine = 'goplus'; }],
    ['honeypot.is off', function (d) { delete d.hp; d.errors.honeypot = 'HTTP 503'; delete d.sources.honeypot; }],
    ['DexScreener off', function (d) { d.pairs = []; d.errors.dexscreener = 'HTTP 503'; delete d.sources.dexscreener; }],
    ['GoPlus and honeypot.is off', function (d) {
      delete d.gp; delete d.hp;
      d.errors.goplus = 'HTTP 503'; d.errors.honeypot = 'HTTP 503';
      delete d.sources.goplus; delete d.sources.honeypot;
    }],
    ['all contract providers off', function (d) {
      delete d.gp; delete d.hp; d.pairs = [];
      d.errors.goplus = 'HTTP 503'; d.errors.honeypot = 'HTTP 503'; d.errors.dexscreener = 'HTTP 503';
      d.sources = {};
    }]
  ];
  cases.forEach(function (c) {
    let s;
    try { s = score(evmToken('ethereum', c[1])); }
    catch (e) { check(c[0] + ' scores', false, e && e.message); return; }
    if (s.verdict === 'error') {
      check(c[0] + ' does not turn greener than full data', true);
      return;
    }
    if (c[0] !== 'DexScreener off') check(c[0] + ' is never Low risk', s.verdict !== 'green', bandOf(s));
    check(c[0] + ' is not greener than full data', rank(s) >= rank(full), bandOf(s) + ' vs ' + bandOf(full));
    check(c[0] + ' confidence is not higher than full data', s.confidence.pct <= full.confidence.pct, s.confidence.pct + ' vs ' + full.confidence.pct);
  });

  const solFull = score(solToken());
  const solCases = [
    ['RugCheck off', function (d) { delete d.rug; d.errors.rugcheck = 'HTTP 503'; delete d.sources.rugcheck; }],
    ['DexScreener off on Solana', function (d) { d.pairs = []; d.errors.dexscreener = 'HTTP 503'; }],
    ['RugCheck and DexScreener off', function (d) {
      delete d.rug; d.pairs = [];
      d.errors.rugcheck = 'HTTP 503'; d.errors.dexscreener = 'HTTP 503';
    }]
  ];
  solCases.forEach(function (c) {
    let s;
    try { s = score(solToken(c[1])); }
    catch (e) { check(c[0] + ' scores', false, e && e.message); return; }
    if (s.verdict === 'error') {
      check(c[0] + ' does not turn greener than full data', true);
      return;
    }
    if (c[0] !== 'DexScreener off on Solana') check(c[0] + ' is never Low risk', s.verdict !== 'green', bandOf(s));
    check(c[0] + ' is not greener than full data', rank(s) >= rank(solFull), bandOf(s) + ' vs ' + bandOf(solFull));
  });
})();

console.log('— saved Low fixtures stay no greener when required data is removed —');
(function () {
  const dir = path.join(__dirname, 'fixtures');
  [
    { id: 'pepe', kind: 'evm' },
    { id: 'brett', kind: 'evm' },
    { id: 'bonk', kind: 'solana' }
  ].forEach(function (t) {
    const file = path.join(dir, t.id + '.json');
    if (!fs.existsSync(file)) { check(t.id + ' fixture present', false, file); return; }
    const fx = JSON.parse(fs.readFileSync(file, 'utf8'));
    const full = core.score(fx.data, fx.gatheredAt);
    const stripped = clone(fx.data);
    if (t.kind === 'evm') {
      delete stripped.hp;
      stripped.errors = stripped.errors || {};
      stripped.errors.honeypot = 'HTTP 503';
    } else {
      delete stripped.rug;
      stripped.errors = stripped.errors || {};
      stripped.errors.rugcheck = 'HTTP 503';
    }
    const miss = core.score(stripped, fx.gatheredAt);
    check(t.id + ' missing required data is never Low risk', miss.verdict !== 'green', bandOf(miss));
    check(t.id + ' missing required data is not greener than the full fixture', rank(miss) >= rank(full), bandOf(miss) + ' vs ' + bandOf(full));
  });
})();

console.log('— site core.js matches the extension copy —');
(function () {
  const site = fs.readFileSync(path.join(__dirname, '..', 'core.js'));
  const zipPath = path.join(__dirname, '..', 'bluntx-extension.zip');
  check('extension zip is present', fs.existsSync(zipPath), zipPath);
  if (!fs.existsSync(zipPath)) return;
  const { execFileSync } = require('child_process');
  let zipped;
  try { zipped = execFileSync('unzip', ['-p', zipPath, 'bluntx-extension/core.js']); }
  catch (e) { check('extension zip contains core.js', false, e && e.message); return; }
  check('extension core.js is byte-for-byte the site core.js', Buffer.compare(site, zipped) === 0);
})();

if (failed) { console.log('\n' + failed + ' failed'); process.exit(1); }
console.log('\nall fail-closed checks passed');
