/* Synthetic checks for the three rules. No network. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS } from '../src/settings.js';
import { ruleControl, ruleLiquidity, ruleSupply } from '../src/rules.js';
import { decideToken } from '../src/decide.js';
import { parseDexPairs, parseEvmSupplyBatch, parseGoPlusOwner, parseSolanaAccounts, resolveWatchlist, validateWatchlist } from '../src/parse.js';
import { formatSupply } from '../src/format.js';

const T0 = Date.UTC(2026, 11, 7, 4, 45, 0);
const T1 = Date.UTC(2026, 11, 7, 5, 0, 0);
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const DEGEN = '0x4ed4e862860bed51a9570b96d89af5e1b0efefed';

function token(chain, address, name) {
  const addr = chain === 'solana' ? address : address.toLowerCase();
  return { key: chain + ':' + addr, chain, address: addr, name: name || 'EXAMPLE' };
}

function pool(id, dex, label, usd) {
  return { id, dex, label, liquidityUsd: usd };
}

function row(overrides) {
  const base = {
    at: T1,
    liquidity: { ok: true, error: null, source: 'DexScreener (all pools for this token)', usd: 20000, pools: [pool('a', 'raydium', 'EX/SOL', 20000)] },
    supply: { ok: true, error: null, source: 'Solana RPC (mint account supply)', raw: '1000000', decimals: 6 },
    control: {
      ok: true,
      error: null,
      source: 'Solana RPC (mint and freeze authority)',
      items: [
        { id: 'mint', label: 'Mint authority', address: null },
        { id: 'freeze', label: 'Freeze authority', address: null }
      ]
    }
  };
  return Object.assign(base, overrides || {});
}

function savedFrom(current, at) {
  return {
    liquidity: { usd: current.liquidity.usd, pools: current.liquidity.pools, at, source: current.liquidity.source },
    supply: { raw: current.supply.raw, decimals: current.supply.decimals, at, source: current.supply.source },
    controls: { items: current.control.items, at, source: current.control.source },
    failures: { liquidity: 0, supply: 0, control: 0 },
    cooldowns: {}
  };
}

function mustSay(text) {
  for (const bit of [
    'Severity: ',
    '→',
    'What this can mean:',
    'It does not prove ',
    'Source:',
    'Between:',
    'https://bluntx.fun/scanner/#',
    'every 15 minutes',
    'not a real-time alert',
    'Not financial advice',
    'never asks for keys'
  ]) {
    assert.ok(text.includes(bit), 'missing: ' + bit + '\n' + text);
  }
  assert.match(text, /Severity: (high|medium|low)\n/);
  assert.equal(/\bprice\b/i.test(text), false);
  assert.equal(/\bguaranteed\b/i.test(text), false);
  assert.equal(/\baudited\b/i.test(text), false);
  assert.equal(/\bverified\b/i.test(text), false);
  assert.equal(/\bbuy\b/i.test(text), false);
  assert.equal(/\bsell\b/i.test(text), false);
}

test('liquidity sums every pool, so a move between pools is not a drop', () => {
  const before = { usd: 20000, pools: [pool('pump', 'pumpswap', 'EX/SOL', 12000), pool('ray', 'raydium', 'EX/SOL', 8000)] };
  const moved = { usd: 20000, pools: [pool('ray', 'raydium', 'EX/SOL', 2000), pool('orc', 'orca', 'EX/SOL', 18000)] };
  assert.equal(ruleLiquidity(before, moved, SETTINGS), null);

  const partial = { usd: 19000, pools: [pool('meteora', 'meteora', 'EX/SOL', 19000)] };
  assert.equal(ruleLiquidity(before, partial, SETTINGS), null);
});

test('a real drop names the pools that fell, rose, appeared, or vanished', () => {
  const before = { usd: 20000, pools: [pool('pump', 'pumpswap', 'EX/SOL', 15000), pool('ray', 'raydium', 'EX/SOL', 5000)] };
  const after = { usd: 8000, pools: [pool('ray', 'raydium', 'EX/SOL', 1000), pool('orc', 'orca', 'EX/USDC', 7000)] };
  const found = ruleLiquidity(before, after, SETTINGS);
  assert.equal(found.severity, 'medium');
  assert.ok(found.poolsMoved.some((line) => line.startsWith('Fell: raydium')));
  assert.ok(found.poolsMoved.some((line) => line.startsWith('No longer listed: pumpswap')));
  assert.ok(found.poolsMoved.some((line) => line.startsWith('New: orca')));
  assert.match(found.beforeAfter[0], /\$20,000 → \$8,000/);
});

test('liquidity thresholds: under 50% quiet, 50% medium, 80% or a thin remainder high, dust quiet', () => {
  const before = { usd: 10000, pools: [pool('a', 'raydium', 'EX/SOL', 10000)] };
  assert.equal(ruleLiquidity(before, { usd: 6000, pools: [pool('a', 'raydium', 'EX/SOL', 6000)] }, SETTINGS), null);
  assert.equal(ruleLiquidity(before, { usd: 5000, pools: [pool('a', 'raydium', 'EX/SOL', 5000)] }, SETTINGS).severity, 'medium');
  assert.equal(ruleLiquidity(before, { usd: 2000, pools: [pool('a', 'raydium', 'EX/SOL', 2000)] }, SETTINGS).severity, 'high');
  const thin = { usd: 2000, pools: [pool('a', 'raydium', 'EX/SOL', 2000)] };
  assert.equal(ruleLiquidity(thin, { usd: 800, pools: [pool('a', 'raydium', 'EX/SOL', 800)] }, SETTINGS).severity, 'high');
  assert.equal(ruleLiquidity({ usd: 900, pools: [] }, { usd: 100, pools: [] }, SETTINGS), null);
});

test('the main pool can be flat while the sum of the other pools falls', () => {
  const before = { usd: 12000, pools: [pool('main', 'raydium', 'EX/SOL', 6000), pool('other', 'orca', 'EX/USDC', 6000)] };
  const after = { usd: 6000, pools: [pool('main', 'raydium', 'EX/SOL', 6000)] };
  const found = ruleLiquidity(before, after, SETTINGS);
  assert.equal(found.severity, 'medium');
  assert.ok(found.poolsMoved.some((line) => line.includes('orca')));
});

test('supply change thresholds', () => {
  const same = { raw: '1000000', decimals: 6 };
  assert.equal(ruleSupply(same, { raw: '1000000', decimals: 6 }, SETTINGS), null);
  assert.equal(ruleSupply({ raw: '100000', decimals: 0 }, { raw: '100050', decimals: 0 }, SETTINGS), null);
  const small = ruleSupply({ raw: '100000', decimals: 0 }, { raw: '101000', decimals: 0 }, SETTINGS);
  assert.equal(small.severity, 'medium');
  assert.match(small.beforeAfter[0], /\+1%/);
  const big = ruleSupply({ raw: '100000', decimals: 0 }, { raw: '106000', decimals: 0 }, SETTINGS);
  assert.equal(big.severity, 'high');
  assert.match(big.canMean, /minted/);
  const down = ruleSupply({ raw: '100000', decimals: 0 }, { raw: '80000', decimals: 0 }, SETTINGS);
  assert.equal(down.severity, 'medium');
  assert.match(down.canMean, /burned/);
  const minted = ruleSupply({ raw: '0', decimals: 0 }, { raw: '10', decimals: 0 }, SETTINGS);
  assert.equal(minted.severity, 'high');
  assert.match(minted.beforeAfter[0], /from zero/);
});

test('formatSupply uses decimals and does not use price', () => {
  assert.equal(formatSupply('1000000000000000000', 18), '1');
  assert.equal(formatSupply('1500000', 6), '1.5');
  assert.equal(formatSupply('1000', 0), '1,000');
});

test('revoked control is low, a new address is high, and a fake renounce is high', () => {
  const mint = { id: 'mint', label: 'Mint authority', address: 'MintA' };
  const freeze = { id: 'freeze', label: 'Freeze authority', address: 'FreezeA' };
  const both = ruleControl(
    [mint, freeze],
    [{ ...mint, address: null }, { ...freeze, address: 'FreezeB' }]
  );
  assert.deepEqual(both.map((item) => item.severity).sort(), ['high', 'low']);
  assert.equal(both.find((item) => item.severity === 'low').changeType, 'control_revoked');
  assert.equal(both.find((item) => item.severity === 'high').changeType, 'control_transferred');
  assert.match(both.find((item) => item.severity === 'low').beforeAfter[0], /Mint authority: MintA → none/);
  assert.match(both.find((item) => item.severity === 'high').beforeAfter[0], /FreezeA → FreezeB/);

  const clean = ruleControl(
    [{ id: 'owner', label: 'Contract owner', address: '0x1111111111111111111111111111111111111111' }],
    [{ id: 'owner', label: 'Contract owner', address: null, reclaimable: false }]
  );
  assert.equal(clean[0].severity, 'low');
  assert.match(clean[0].doesNotProve, /safe/);

  const fake = ruleControl(
    [{ id: 'owner', label: 'Contract owner', address: '0x1111111111111111111111111111111111111111' }],
    [{ id: 'owner', label: 'Contract owner', address: null, reclaimable: true }]
  );
  assert.equal(fake[0].severity, 'high');
  assert.match(fake[0].beforeAfter[0], /taken back/);
  assert.match(fake[0].canMean, /hidden owner/);

  const granted = ruleControl(
    [{ id: 'mint', label: 'Mint authority', address: null }],
    [{ id: 'mint', label: 'Mint authority', address: 'MintNew' }]
  );
  assert.equal(granted[0].severity, 'high');
  assert.match(granted[0].beforeAfter[0], /none → MintNew/);

  assert.deepEqual(ruleControl(
    [{ id: 'owner', label: 'Contract owner', address: '0xabc' }],
    [{ id: 'owner', label: 'Contract owner', address: '0xabc' }]
  ), []);
  assert.deepEqual(ruleControl(
    [{ id: 'mint', label: 'Mint authority', address: null }],
    [{ id: 'mint', label: 'Mint authority', address: null }]
  ), []);
});

test('parsers keep supply and owner, and drop price', () => {
  const dex = parseDexPairs([
    {
      chainId: 'solana',
      dexId: 'raydium',
      pairAddress: 'pair1',
      priceUsd: '9.99',
      baseToken: { address: BONK, symbol: 'BONK' },
      quoteToken: { address: 'So11111111111111111111111111111111111111112', symbol: 'SOL' },
      liquidity: { usd: 4000 }
    },
    {
      chainId: 'solana',
      dexId: 'orca',
      pairAddress: 'pair2',
      priceUsd: '9.99',
      baseToken: { address: BONK, symbol: 'BONK' },
      quoteToken: { address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC' },
      liquidity: { usd: 1500 }
    },
    {
      chainId: 'ethereum',
      dexId: 'uniswap',
      pairAddress: 'other',
      baseToken: { address: DEGEN, symbol: 'NO' },
      quoteToken: { address: '0x1', symbol: 'WETH' },
      liquidity: { usd: 999999 }
    }
  ], token('solana', BONK));
  assert.equal(dex.ok, true);
  assert.equal(dex.usd, 5500);
  assert.equal(JSON.stringify(dex).includes('9.99'), false);
  assert.equal(JSON.stringify(dex).includes('price'), false);

  const sol = parseSolanaAccounts({
    result: {
      value: [{
        owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        data: { parsed: { type: 'mint', info: { supply: '5000', decimals: 6, mintAuthority: null, freezeAuthority: 'FreezeMe' } } }
      }]
    }
  }, [token('solana', BONK)]);
  const mint = sol.get('solana:' + BONK);
  assert.equal(mint.supply, '5000');
  assert.equal(mint.controls[0].address, null);
  assert.equal(mint.controls[1].address, 'FreezeMe');
  assert.equal(JSON.stringify(mint).includes('Tokenkeg'), false);

  const evm = parseEvmSupplyBatch([
    { id: 'ethereum:' + DEGEN + ':supply', result: '0x0f4240' },
    { id: 'ethereum:' + DEGEN + ':decimals', result: '0x12' }
  ], [token('ethereum', DEGEN)]);
  assert.equal(evm.get('ethereum:' + DEGEN).supply, '1000000');
  assert.equal(evm.get('ethereum:' + DEGEN).decimals, 18);
  const reverted = parseEvmSupplyBatch([{ id: 'ethereum:' + DEGEN + ':supply', result: '0x' }], [token('ethereum', DEGEN)]);
  assert.equal(reverted.get('ethereum:' + DEGEN).ok, false);

  const dead = '0x000000000000000000000000000000000000dead';
  const owner = parseGoPlusOwner({
    code: 1,
    result: { [DEGEN.toUpperCase()]: { owner_address: dead, can_take_back_ownership: '1', hidden_owner: '0' } }
  }, token('base', DEGEN));
  assert.equal(owner.ok, true);
  assert.equal(owner.items[0].address, null);
  assert.equal(owner.items[0].reclaimable, true);

  const mixed = parseGoPlusOwner({
    code: 1,
    result: { [DEGEN]: { owner_address: '0xABCD' + '11'.repeat(18), can_take_back_ownership: '0', hidden_owner: '0' } }
  }, token('ethereum', DEGEN));
  const again = parseGoPlusOwner({
    code: 1,
    result: { [DEGEN]: { owner_address: ('0xabcd' + '11'.repeat(18)), can_take_back_ownership: '0', hidden_owner: '0' } }
  }, token('ethereum', DEGEN));
  assert.equal(mixed.items[0].address, again.items[0].address);
  assert.deepEqual(ruleControl(mixed.items, again.items), []);
});

test('watchlist accepts Solana, Base, and Ethereum, and stops at 20', () => {
  const good = validateWatchlist([
    { chain: 'Solana', address: BONK, name: 'BONK\nname' },
    { chain: 'base', address: DEGEN, name: 'DEGEN' },
    { chain: 'ethereum', address: '0x6982508145454Ce325dDbE47a25d4ec3d2311933', name: 'PEPE' }
  ]);
  assert.equal(good.problems.length, 0);
  assert.equal(good.tokens[0].name, 'BONK name');
  assert.equal(good.tokens[2].chain, 'ethereum');
  assert.equal(good.tokens[2].address, '0x6982508145454ce325ddbe47a25d4ec3d2311933');

  const bad = validateWatchlist([
    { chain: 'bsc', address: DEGEN, name: 'NO' },
    { chain: 'solana', address: 'short', name: 'NO' },
    { chain: 'solana', address: BONK, name: 'A' },
    { chain: 'solana', address: BONK, name: 'B' }
  ]);
  assert.ok(bad.problems.some((line) => /solana, base, or ethereum/.test(line)));
  assert.ok(bad.problems.some((line) => /does not look like/.test(line)));
  assert.equal(bad.tokens.length, 1);

  const many = [];
  for (let i = 1; i <= 21; i++) many.push({ chain: 'ethereum', address: '0x' + i.toString(16).padStart(40, '0'), name: 'T' + i });
  const capped = validateWatchlist(many);
  assert.equal(capped.tokens.length, 20);
  assert.ok(capped.problems.some((line) => /left out/.test(line)));

  const fromPhone = resolveWatchlist({
    WATCHLIST_JSON: '[{\u201cchain\u201d:\u201csolana\u201d,\u201caddress\u201d:\u201c' + BONK + '\u201d,\u201cname\u201d:\u201cBONK\u201d}]'
  }, [{ chain: 'base' }]);
  assert.equal(fromPhone.error, null);
  assert.equal(fromPhone.list.length, 1);
  const broken = resolveWatchlist({ WATCHLIST_JSON: '{not json' }, []);
  assert.match(broken.error, /not valid JSON/);
  assert.deepEqual(resolveWatchlist({}, [{ chain: 'solana' }]).list, [{ chain: 'solana' }]);
});

test('alerts use the plan wording, and a first look does not alert', () => {
  const tok = token('solana', BONK, 'EXAMPLE');
  const first = row();
  const baseline = decideToken({ token: tok, previous: null, current: first, now: T0, settings: SETTINGS });
  assert.equal(baseline.alerts.length, 0);
  assert.equal(baseline.state.liquidity.usd, 20000);

  const dropped = row({
    liquidity: {
      ok: true,
      source: 'DexScreener (all pools for this token)',
      usd: 4000,
      pools: [pool('a', 'raydium', 'EX/SOL', 1000), pool('b', 'meteora', 'EX/USDC', 3000)]
    }
  });
  const hit = decideToken({ token: tok, previous: savedFrom(first, T0), current: dropped, now: T1, settings: SETTINGS });
  assert.equal(hit.alerts.length, 1);
  assert.equal(hit.alerts[0].severity, 'high');
  mustSay(hit.alerts[0].text);
  assert.match(hit.alerts[0].text, /10:15/);
  assert.match(hit.alerts[0].text, /10:30/);
  assert.match(hit.alerts[0].text, /IST/);
  assert.match(hit.alerts[0].text, /UTC/);
  assert.match(hit.alerts[0].text, /#solana:/);
  assert.match(hit.alerts[0].text, /Fell: raydium/);
  assert.match(hit.alerts[0].text, /Rose: meteora|New: meteora/);
});

test('two failures say could not check; one failure stays quiet and does not zero the old number', () => {
  const tok = token('ethereum', DEGEN, 'DEGEN');
  const ok = row();
  ok.control.source = 'GoPlus (owner address)';
  ok.supply.source = 'Ethereum public RPC totalSupply';
  let state = savedFrom(ok, T0);
  const failed = row({
    liquidity: { ok: false, error: 'HTTP 429', source: 'DexScreener (all pools for this token)', usd: null, pools: [] }
  });
  const once = decideToken({ token: tok, previous: state, current: failed, now: T1, settings: SETTINGS });
  assert.equal(once.alerts.length, 0);
  assert.equal(once.state.failures.liquidity, 1);
  assert.equal(once.state.liquidity.usd, 20000);

  const twice = decideToken({ token: tok, previous: once.state, current: failed, now: T1 + 15 * 60 * 1000, settings: SETTINGS });
  assert.equal(twice.alerts.length, 1);
  assert.equal(twice.alerts[0].severity, 'low');
  assert.equal(twice.alerts[0].changeType, 'couldnt_check_liquidity');
  mustSay(twice.alerts[0].text);
  assert.match(twice.alerts[0].text, /HTTP 429/);
  assert.match(twice.alerts[0].text, /couldn't check/);
  assert.match(twice.alerts[0].text, /\$20,000 → couldn't check/);
  assert.equal(twice.state.liquidity.usd, 20000);

  const back = decideToken({
    token: tok,
    previous: twice.state,
    current: row({ liquidity: { ok: true, source: 'DexScreener (all pools for this token)', usd: 19000, pools: [pool('a', 'raydium', 'EX/SOL', 19000)] } }),
    now: T1 + 30 * 60 * 1000,
    settings: SETTINGS
  });
  assert.equal(back.state.failures.liquidity, 0);
  assert.equal(back.alerts.length, 0);
});

test('cool-down is per change type and the suppressed change is kept for later', () => {
  const tok = token('base', DEGEN, 'DEGEN');
  const previous = savedFrom(row(), T0);
  previous.cooldowns = { liquidity: T1 - 60 * 1000 };
  const dropped = row({
    liquidity: { ok: true, source: 'DexScreener (all pools for this token)', usd: 4000, pools: [pool('a', 'raydium', 'EX/SOL', 4000)] },
    supply: { ok: true, source: 'Base public RPC totalSupply', raw: '2000000', decimals: 6 }
  });
  const cooled = decideToken({ token: tok, previous, current: dropped, now: T1, settings: SETTINGS });
  assert.ok(cooled.alerts.every((alert) => alert.changeType !== 'liquidity'));
  assert.equal(cooled.state.liquidity.usd, 20000);
  assert.ok(cooled.alerts.some((alert) => alert.changeType === 'supply' && alert.severity === 'high'));

  previous.cooldowns = { liquidity: T1 - SETTINGS.cooldownMs };
  const later = decideToken({ token: tok, previous, current: dropped, now: T1, settings: SETTINGS });
  assert.ok(later.alerts.some((alert) => alert.changeType === 'liquidity'));
});
