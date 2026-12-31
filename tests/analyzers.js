/* T09 / T10 / Contract Lab fail-closed display. Synthetic gather data only. No network.
   The coding agent writes this file and does not run it.
   Tester: node tests/analyzers.js
*/
'use strict';
const A = require('../analyzers.js');
const core = require('../core.js');

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}
function row(report, label) {
  return (report.rows || []).filter(function (r) { return r.label === label; })[0];
}
function field(report, key) {
  return (report.fields || []).filter(function (f) { return f.key === key; })[0];
}

const ADDR = '0x' + 'ab'.repeat(20);
const NOW = Date.UTC(2026, 5, 1);

function evm(mutate) {
  const d = {
    addr: ADDR, chain: 'ethereum', engine: 'goplus',
    sources: { dexscreener: 'ok', goplus: 'ok' },
    errors: {},
    pairs: [{
      chainId: 'ethereum', pairAddress: '0x' + '11'.repeat(20),
      liquidity: { usd: 250000 },
      baseToken: { address: ADDR }, quoteToken: { address: '0x' + '22'.repeat(20) }
    }],
    gp: {
      owner_address: '0x0000000000000000000000000000000000000000',
      is_mintable: '0', transfer_pausable: '0', is_blacklisted: '0',
      slippage_modifiable: '0', is_proxy: '0', is_open_source: '1',
      creator_percent: '0.01', owner_percent: '0',
      holders: [{ address: '0x' + '31'.repeat(20), tag: '', percent: '0.04', is_locked: 0 }],
      lp_holders: [{ address: '0x000000000000000000000000000000000000dead', tag: 'burn', percent: '0.95', is_locked: 1 }],
      dex: [{ liquidity: '250000', pair: '0x' + '11'.repeat(20), liquidity_type: 'UniV2' }]
    }
  };
  if (mutate) mutate(d);
  return d;
}

console.log('— T09 / T10 display —');
(function () {
  const d = evm();
  const s = core.score(d, NOW);
  const liq = A.liquidityReport(d, s);
  const hol = A.holderReport(d, s);
  check('T09 title', liq.title === 'Liquidity Analyzer (T09)');
  check('T10 title', hol.title === 'Holder Analyzer (T10)');
  check('LP depth is present', row(liq, 'LP depth') && /\$/.test(row(liq, 'LP depth').value));
  check('pool count is present', row(liq, 'Pool count') && row(liq, 'Pool count').value === '1');
  check('lock status has a source', row(liq, 'Liquidity lock status') && row(liq, 'Liquidity lock status').source);
  check('top holders have a source', row(hol, 'Top-holder concentration') && row(hol, 'Top-holder concentration').source !== 'Not checked');
})();

(function () {
  const d = evm(function (x) {
    x.pairs = [];
    x.errors.dexscreener = 'HTTP 503';
    delete x.sources.dexscreener;
    delete x.gp.lp_holders;
    delete x.gp.holders;
    delete x.gp.creator_percent;
  });
  const s = { pool: null, holders: null };
  const liq = A.liquidityReport(d, s);
  const hol = A.holderReport(d, s);
  check('missing LP depth is not shown as 0', row(liq, 'LP depth').value !== '0' && row(liq, 'LP depth').value !== '$0');
  check('failed DexScreener LP depth is Not checked or Unknown', /Unknown|Not checked/.test(row(liq, 'LP depth').value));
  check('missing holders are not shown as 0', row(hol, 'Top-holder concentration').value.indexOf('0%') < 0);
  check('missing creator holdings stay Unknown or Not checked', /Unknown|Not checked/.test(row(hol, 'Creator / deployer holdings').value));
})();

console.log('— Contract Lab fail-closed —');
(function () {
  const full = A.contractLabReport(evm());
  check('owner can be No when renounced', field(full, 'Owner').value === 'No');
  check('mint No when flag is 0', field(full, 'Mint').value === 'No');
  check('source Yes when open', field(full, 'Source Verified').value === 'Yes');
  const missing = A.contractLabReport(evm(function (x) {
    delete x.gp.is_mintable;
    delete x.gp.transfer_pausable;
    delete x.gp;
    x.errors.goplus = 'HTTP 503';
  }));
  ['Owner', 'Mint', 'Pause', 'Blacklist', 'Tax Change', 'Proxy Upgrade', 'Source Verified'].forEach(function (k) {
    check(k + ' is Unknown when GoPlus fails', field(missing, k).value === 'Unknown', field(missing, k) && field(missing, k).value);
  });
  check('failed GoPlus is never shown as No', missing.fields.every(function (f) { return f.value !== 'No'; }));
})();

if (failed) { console.log('\n' + failed + ' failed'); process.exit(1); }
console.log('\nall analyzer checks passed');
