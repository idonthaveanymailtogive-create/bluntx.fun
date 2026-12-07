/* Reliability checks for Markets. No network.
   Run: node tests/markets-checks.js
*/
'use strict';
const fs = require('fs');
const path = require('path');
const core = require('../core.js');
const M = require('../markets/markets-checks.js');

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}

const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);
const ADDR = '0x6982508145454Ce325dDbE47a25d4ec3d2311933';

function pair(over) {
  return Object.assign({
    chainId: 'ethereum',
    dexId: 'uniswap',
    url: 'https://dexscreener.com/ethereum/abc',
    pairAddress: 'abc',
    baseSymbol: 'EX',
    quoteSymbol: 'WETH',
    baseAddress: ADDR,
    quoteAddress: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    tokenName: 'Example',
    tokenSymbol: 'EX',
    tokenIsBase: true,
    liquidityUsd: 100000,
    volumeH24: 1000,
    buysH24: 3,
    sellsH24: 4,
    priceUsd: 1.25,
    marketCap: 200000,
    fdv: 200000,
    pairCreatedAt: NOW - 10 * 24 * 36e5
  }, over || {});
}

function one(pairs, extra) {
  return M.assess(Object.assign({ pairs: pairs, fetchedAt: NOW, chainId: pairs[0] ? pairs[0].chainId : '' }, extra || {}), M.SETTINGS, NOW);
}
function byId(result, id) {
  return result.checks.filter(function (c) { return c.id === id; })[0];
}

console.log('— thresholds —');
check('dominant share is 90%', M.SETTINGS.dominantPoolShare === 0.9);
check('small liquidity matches the Scanner line', M.SETTINGS.smallLiquidityUsd === 25000);
check('volume multiple is 10', M.SETTINGS.volumeToLiquidity === 10);
check('volume check needs half the liquidity covered', M.SETTINGS.volumeCoverageMin === 0.5);
check('young pool is 24 hours', M.SETTINGS.youngPoolHours === 24);
check('cap multiple is 50', M.SETTINGS.capToLiquidity === 50);
check('stale window is 10 minutes', M.SETTINGS.staleMs === 600000);
check('$25,000 formats in full', M.formatUsd(25000) === '$25,000');
check('IST clock', M.formatIst(Date.UTC(2026, 11, 7, 10, 2, 0)) === '15:32');

console.log('— chain choice —');
const sol = core.detect('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263');
const evm = core.detect(ADDR);
check('Scanner detect: Solana example', sol === 'solana');
check('Scanner detect: Ethereum example', evm === 'evm');
check('Scanner detect: Base example is 0x', core.detect('0x532f27101965dd16442E59d40670FaF5eBB142E4') === 'evm');
check('symbol is not an address', M.classifyAddress('BONK', core.detect, core.extract).code === 'not-address');
check('Solana address on auto reads Solana only', M.chainsFor('solana', 'auto').chains.join() === 'solana');
const both = M.chainsFor('evm', 'auto');
check('0x on auto reads Base and Ethereum', both.ambiguous === true && both.chains.join() === 'base,ethereum');
check('picked Ethereum reads Ethereum only', M.chainsFor('evm', 'ethereum').chains.join() === 'ethereum');
check('picked Base reads Base only', M.chainsFor('evm', 'base').chains.join() === 'base');
check('Solana address cannot be pinned to Ethereum', M.chainsFor('solana', 'ethereum').code === 'mismatch');
check('0x address cannot be pinned to Solana', M.chainsFor('evm', 'solana').code === 'mismatch');
check('other chains are refused', M.chainsFor('evm', 'bsc').code === 'bad-chain');
check('Sui shape is unsupported', M.classifyAddress('0x2::sui::SUI', core.detect, core.extract).code === 'unsupported');

console.log('— five checks —');
const ids = ['dominant-pool', 'small-liquidity', 'volume-ratio', 'pool-age', 'cap-to-liquidity'];
check('five checks in order', one([pair()]).checks.map(function (c) { return c.id; }).join() === ids.join());

const domHit = byId(one([pair({ liquidityUsd: 90 }), pair({ liquidityUsd: 10, pairAddress: 'b' })]), 'dominant-pool');
const domMiss = byId(one([pair({ liquidityUsd: 89 }), pair({ liquidityUsd: 11, pairAddress: 'b' })]), 'dominant-pool');
check('90% in one pool is triggered', domHit.status === 'triggered');
check('89% in one pool is not triggered', domMiss.status === 'clear');
check('dominant check shows the values', domHit.values.indexOf('90%') >= 0 && domHit.canMean && domHit.doesNotMean);

const smallHit = byId(one([pair({ liquidityUsd: 24999 })]), 'small-liquidity');
const smallMiss = byId(one([pair({ liquidityUsd: 25000 })]), 'small-liquidity');
check('under $25,000 is triggered', smallHit.status === 'triggered' && smallHit.values.indexOf('$24,999') >= 0);
check('$25,000 is not triggered', smallMiss.status === 'clear');

const volHit = byId(one([pair({ liquidityUsd: 10000, volumeH24: 100000 })]), 'volume-ratio');
const volMiss = byId(one([pair({ liquidityUsd: 10000, volumeH24: 99999 })]), 'volume-ratio');
check('10 times volume is triggered', volHit.status === 'triggered');
check('just under 10 times is not triggered', volMiss.status === 'clear');
check('a pool with no volume figure at all is unable', byId(one([pair({ volumeH24: null })]), 'volume-ratio').status === 'unable');
(function () {
  var rows = [];
  var n;
  for (n = 0; n < 29; n++) rows.push(pair({ pairAddress: 'p' + n, liquidityUsd: 10000, volumeH24: 1000 }));
  rows.push(pair({ pairAddress: 'gap', liquidityUsd: 100, volumeH24: null }));
  var partial = byId(one(rows), 'volume-ratio');
  check('one missing volume figure does not blank the check', partial.status === 'clear');
  check('the gap is named as 1 of 30', partial.values.indexOf('1 of 30 pools had no 24h volume data.') >= 0);
  var thin = [
    pair({ pairAddress: 'only', liquidityUsd: 49, volumeH24: 1000 }),
    pair({ pairAddress: 'rest', liquidityUsd: 51, volumeH24: null })
  ];
  var tooFew = byId(one(thin), 'volume-ratio');
  check('too little covered liquidity is unable', tooFew.status === 'unable');
  check('the unable check still counts the gap', tooFew.reason.indexOf('1 of 2 pools had no 24h volume data.') >= 0);
})();

const young = byId(one([pair({ pairCreatedAt: NOW - 23 * 36e5 })]), 'pool-age');
const old = byId(one([pair({ pairCreatedAt: NOW - 24 * 36e5 })]), 'pool-age');
check('23h pool is triggered', young.status === 'triggered');
check('24h pool is not triggered', old.status === 'clear');
check('missing age is unable', byId(one([pair({ pairCreatedAt: null })]), 'pool-age').status === 'unable');

const capHit = byId(one([pair({ liquidityUsd: 10000, marketCap: 500000, fdv: 500000 })]), 'cap-to-liquidity');
const capMiss = byId(one([pair({ liquidityUsd: 10000, marketCap: 499999, fdv: 499999 })]), 'cap-to-liquidity');
const capFdv = byId(one([pair({ liquidityUsd: 10000, marketCap: 1000, fdv: 500000 })]), 'cap-to-liquidity');
check('50 times cap is triggered', capHit.status === 'triggered');
check('just under 50 times is not triggered', capMiss.status === 'clear');
check('FDV is used when it is the larger figure', capFdv.status === 'triggered');
check('FDV note is present', capHit.fdvNote.indexOf('realisable') >= 0);
check('missing cap and FDV is unable', byId(one([pair({ marketCap: null, fdv: null })]), 'cap-to-liquidity').status === 'unable');

const stale = one([pair({ liquidityUsd: 90 }), pair({ liquidityUsd: 10, pairAddress: 'b' })], { fetchedAt: NOW - M.SETTINGS.staleMs - 1 });
check('stale data is unable on every check', stale.stale && stale.checks.every(function (c) { return c.status === 'unable' && c.statusLabel === 'Unable to assess'; }));
check('stale check still shows the values it had', byId(stale, 'dominant-pool').values.indexOf('90%') >= 0);
check('exact 10 minutes is not stale yet', M.isStale(NOW - M.SETTINGS.staleMs, NOW, M.SETTINGS) === false);
check('no pools is unable', one([]).checks.every(function (c) { return c.status === 'unable'; }));
check('status words are not a pass mark', M.STATUS.clear === 'Not triggered' && M.STATUS.triggered === 'Triggered');

console.log('— chains stay separate —');
const split = M.assessAll({
  fetchedAt: NOW,
  pairs: [
    pair({ chainId: 'base', liquidityUsd: 100, volumeH24: 10, marketCap: 200, fdv: 200 }),
    pair({ chainId: 'ethereum', liquidityUsd: 1000000, volumeH24: 10, marketCap: 2000000, fdv: 2000000, pairAddress: 'eth' })
  ]
}, M.SETTINGS, NOW);
check('both chains are returned', split.groups.map(function (g) { return g.chainId; }).join() === 'ethereum,base');
const baseGroup = split.groups.filter(function (g) { return g.chainId === 'base'; })[0];
check('Base check does not absorb Ethereum liquidity', byId(baseGroup, 'dominant-pool').values.indexOf('$100') >= 0 && byId(baseGroup, 'dominant-pool').values.indexOf('$1M') < 0);

console.log('— pair rows —');
const raw = {
  chainId: 'ethereum',
  dexId: 'uniswap',
  url: 'https://dexscreener.com/ethereum/pool1',
  pairAddress: 'pool1',
  baseToken: { address: '0x1111111111111111111111111111111111111111', name: 'Other', symbol: 'OTH' },
  quoteToken: { address: ADDR, name: 'Pepe', symbol: 'PEPE' },
  priceUsd: '0.000001936',
  txns: { h24: { buys: 5583, sells: 7360 } },
  volume: { h24: 10 },
  liquidity: { usd: 50 },
  fdv: 10,
  marketCap: 10,
  pairCreatedAt: NOW - 36e5
};
const norm = M.normalizePair(raw, ADDR, 'base');
check('pair keeps its own chain id', norm && norm.chainId === 'ethereum');
check('quote-side price is not shown as the token price', norm && norm.tokenIsBase === false && norm.priceUsd == null && norm.tokenName === 'Pepe');
check('a pair for another token is dropped', M.normalizePair(raw, '0x532f27101965dd16442E59d40670FaF5eBB142E4', 'ethereum') === null);
check('pool link stays on dexscreener', M.poolUrl(norm) === 'https://dexscreener.com/ethereum/pool1');
check('odd link is dropped', M.poolUrl({ url: 'javascript:alert(1)', chainId: '', pairAddress: '' }) === '');
check('trade counts format', M.formatCount(5583) === '5,583');

console.log('— page source locks —');
const root = path.join(__dirname, '..');
const page = ['markets/index.html', 'markets/markets.js', 'markets/markets-checks.js', 'markets/markets.css', 'tools/markets/guide.html', 'tools/markets/status.html', 'tools/markets/suggestions.html'].map(function (rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}).join('\n');
const html = fs.readFileSync(path.join(root, 'markets/index.html'), 'utf8');
check('Ethereum is a chain choice', html.indexOf('value="ethereum"') >= 0 && html.indexOf('>Ethereum<') >= 0);
check('Base and Solana are chain choices', html.indexOf('value="base"') >= 0 && html.indexOf('value="solana"') >= 0 && html.indexOf('value="auto"') >= 0);
check('guide states the thresholds', html.indexOf('90%') >= 0 && html.indexOf('$25,000') >= 0 && html.indexOf('10 times') >= 0 && html.indexOf('24 hours') >= 0 && html.indexOf('50 times') >= 0);
check('Ethereum example address is on the page', html.indexOf('0x6982508145454Ce325dDbE47a25d4ec3d2311933') >= 0);
check('page does not call Ethereum a fallback', !/fallback/i.test(page));
check('no second source and no chart library', !/geckoterminal|lightweight-charts|tradingview/i.test(page));
check('no leaderboard wording', !/\b(chart|charts|gainer|gainers|mover|movers|ranking|rankings|leaderboard)\b/i.test(page));

if (failed) {
  console.log(failed + ' failed');
  process.exit(1);
}
console.log('all markets checks passed');
