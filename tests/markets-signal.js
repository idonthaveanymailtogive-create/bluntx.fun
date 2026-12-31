/* Markets edge cases and Signal Lab (T07). No network.
   The coding agent writes this file and does not run it.
   Tester: node tests/markets-signal.js
*/
'use strict';
const M = require('../markets/markets-checks.js');

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}

const NOW = Date.UTC(2026, 11, 31, 12, 0, 0);
function pair(over) {
  return Object.assign({
    chainId: 'ethereum', dexId: 'uniswap', pairAddress: 'abc',
    liquidityUsd: 100000, volumeH24: 1000, priceChangeH24: 3,
    buysH24: 3, sellsH24: 4, priceUsd: 1.25, marketCap: 200000, fdv: 200000,
    pairCreatedAt: NOW - 10 * 24 * 36e5, tokenIsBase: true
  }, over || {});
}

console.log('— Markets edge cases —');
check('missing volume formats as Unavailable', M.formatUsd(null) === 'Unavailable');
check('missing count formats as Unavailable', M.formatCount(null) === 'Unavailable');
const one = M.assess({ pairs: [pair()], fetchedAt: NOW, chainId: 'ethereum' }, M.SETTINGS, NOW);
check('single pool can be assessed', one.pairs.length === 1);
const noVol = M.assess({ pairs: [pair({ volumeH24: null })], fetchedAt: NOW, chainId: 'ethereum' }, M.SETTINGS, NOW);
check('missing volume is unable, not zero', noVol.checks.filter(function (c) { return c.id === 'volume-ratio'; })[0].status === 'unable');
const stale = M.assess({ pairs: [pair()], fetchedAt: NOW - M.SETTINGS.staleMs - 1, chainId: 'ethereum' }, M.SETTINGS, NOW);
check('stale checks stay unable', stale.stale && stale.checks.every(function (c) { return c.status === 'unable'; }));

console.log('— Signal Lab —');
const lab = M.signalLab(one, false);
check('Signal Lab title', lab.title === 'Signal Lab (T07)');
check('Signal Lab has three rows', lab.rows.length === 3);
check('volume ratio is present', /times/.test(lab.rows[0].value));
const staleLab = M.signalLab(one, true);
check('stale Signal Lab is labelled Stale', staleLab.rows.every(function (r) { return r.value === 'Stale'; }));
const emptyLab = M.signalLab({ pairs: [] }, false);
check('empty Signal Lab is Unavailable', emptyLab.rows.every(function (r) { return r.value === 'Unavailable'; }));
const missVol = M.signalLab(noVol, false);
check('missing volume ratio is Unavailable', missVol.rows[0].value === 'Unavailable');
const missPx = M.signalLab(M.assess({ pairs: [pair({ priceChangeH24: null })], fetchedAt: NOW, chainId: 'ethereum' }, M.SETTINGS, NOW), false);
check('missing 24h change is Unavailable', missPx.rows[2].value === 'Unavailable');

if (failed) { console.log('\n' + failed + ' failed'); process.exit(1); }
console.log('\nall Markets Signal Lab checks passed');
