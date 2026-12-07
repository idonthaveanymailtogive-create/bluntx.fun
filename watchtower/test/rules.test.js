/* Synthetic data only. These tests do not call DexScreener, RPC, GoPlus, or Telegram. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { SETTINGS } from '../src/settings.js';
import { formatTime, shorten } from '../src/text.js';
import { keyOf, validateWatchlist } from '../src/watchlist.js';
import { parseDexPools, parseEvmSupply, parseGoPlus, parseMintAccount, isRenouncedEvm } from '../src/parse.js';
import { controlRule, decide, liquidityRule, noteSent, sumLiquidity, supplyRule } from '../src/rules.js';
import { fetchFacts, requestJson } from '../src/fetchers.js';
import { sendAlerts } from '../src/telegram.js';
import { runWatchtower, SNAPSHOT_KEY } from '../src/run.js';

const T0 = Date.parse('2026-12-07T04:45:00.000Z');
const T1 = Date.parse('2026-12-07T05:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const SOL = { chain: 'solana', address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', name: 'BONK' };
const BASE = { chain: 'base', address: '0x532f27101965dd16442E59d40670FaF5eBB142E4', name: 'BRETT' };
const ETH = { chain: 'ethereum', address: '0x6982508145454Ce325dDbE47a25d4ec3d2311933', name: 'PEPE' };
const MINT_A = 'MintAaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const MINT_B = 'MintBbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const FREEZE_A = 'FrzAaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const OWNER_A = '0x1111111111111111111111111111111111111111';
const OWNER_B = '0x2222222222222222222222222222222222222222';
const ZERO = '0x0000000000000000000000000000000000000000';
const DEAD = '0x000000000000000000000000000000000000dEaD';

function pool(id, usd, label) {
  return { id: id, dex: 'dex', label: label || id, liquidityUsd: usd };
}
function solFact(pools, raw, mint, freeze) {
  return {
    liquidity: { ok: true, pools: pools },
    supply: { ok: true, supply: { raw: raw, decimals: 5 } },
    control: {
      ok: true,
      control: {
        reclaimable: false,
        fields: [
          { id: 'mint', label: 'Mint authority', holder: mint },
          { id: 'freeze', label: 'Freeze authority', holder: freeze }
        ]
      }
    }
  };
}
function evmFact(pools, raw, owner, reclaimable) {
  return {
    liquidity: { ok: true, pools: pools },
    supply: { ok: true, supply: { raw: raw, decimals: 18 } },
    control: {
      ok: true,
      control: {
        reclaimable: !!reclaimable,
        fields: [{ id: 'owner', label: 'Owner', holder: owner }]
      }
    }
  };
}
function factsOf(pairs) {
  const out = {};
  pairs.forEach(function (pair) { out[keyOf(pair[0])] = pair[1]; });
  return out;
}
function run(prev, entries, factPairs, now, send) {
  const validated = validateWatchlist(entries);
  const decision = decide({
    prev: prev,
    validated: validated,
    facts: factsOf(factPairs),
    now: now,
    settings: SETTINGS
  });
  const chosen = send === 'none' ? [] : (send === 'drop-changes' ? decision.alerts.filter(function (alert) {
    return alert.changeType === 'first' || alert.changeType === 'watchlist';
  }) : decision.alerts);
  return { decision: decision, snapshot: noteSent(decision.snapshot, chosen, now) };
}
function ofType(decision, type) {
  return decision.alerts.filter(function (alert) { return alert.changeType === type; });
}
function bodyOf(text) {
  const at = text.indexOf('Watchtower checks about every');
  return text.slice(0, at);
}
function assertShape(text, entry) {
  assert.match(text, /^Watchtower · (High|Medium|Low) · /);
  assert.match(text, /What this can mean:/);
  assert.match(text, /It does not prove/);
  assert.match(text, /Source:/);
  assert.match(text, /15 minutes/);
  assert.match(text, /not realtime/);
  assert.match(text, /No message does not mean nothing changed/);
  assert.match(text, /Not financial advice/);
  assert.match(text, /never asks for keys or seed phrases/);
  if (entry) {
    assert.match(text, new RegExp('Token: ' + entry.name + ' \\('));
    assert.match(text, new RegExp(shorten(entry.address).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.ok(text.includes('https://bluntx.fun/scanner/#' + entry.chain + ':' + entry.address));
  }
  assert.doesNotMatch(bodyOf(text), /price|anomaly|pattern score|frequency|realtime|real-time|\bsafe\b|verified|audited|guaranteed|\bbuy\b|\bsell\b|seed/i);
  assert.doesNotMatch(text, /main pool/i);
}

describe('liquidity across every pool', function () {
  it('sums every pool, not the largest one', function () {
    assert.equal(sumLiquidity([pool('a', 20), pool('b', 30), pool('c', 0)]), 50);
  });

  it('does not alert when a pump pool empties and a new pool holds the liquidity', function () {
    const first = run(null, [SOL], [[SOL, solFact([pool('pump', 50000, 'pump.fun BONK/SOL · pump…1111')], '100', null, null)]], T0);
    const next = run(first.snapshot, [SOL], [[SOL, solFact([
      pool('pump', 0, 'pump.fun BONK/SOL · pump…1111'),
      pool('ray', 48000, 'raydium BONK/SOL · ray1…2222')
    ], '100', null, null)]], T1);
    assert.equal(ofType(next.decision, 'liquidity').length, 0);
  });

  it('alerts when the total really falls, and names the pools that moved', function () {
    const first = run(null, [SOL], [[SOL, solFact([
      pool('pump', 80000, 'pump.fun BONK/SOL · pump…1111'),
      pool('ray', 20000, 'raydium BONK/SOL · ray1…2222')
    ], '100', null, null)]], T0);
    const next = run(first.snapshot, [SOL], [[SOL, solFact([
      pool('pump', 0, 'pump.fun BONK/SOL · pump…1111'),
      pool('ray', 30000, 'raydium BONK/SOL · ray1…2222')
    ], '100', null, null)]], T1);
    const alerts = ofType(next.decision, 'liquidity');
    assert.equal(alerts.length, 1);
    assert.match(alerts[0].text, /Watchtower · High · Liquidity fell/);
    assert.match(alerts[0].text, /Liquidity across all pools: \$100,000 → \$30,000 \(−70%\)/);
    assert.match(alerts[0].text, /between 7 Dec 10:15 IST and 7 Dec 10:30 IST/);
    assert.match(alerts[0].text, /pump\.fun BONK\/SOL · pump…1111: \$80,000 → gone/);
    assert.match(alerts[0].text, /raydium BONK\/SOL · ray1…2222: \$20,000 → \$30,000/);
    assert.match(alerts[0].text, /DexScreener \(all pools for this token\)/);
    assertShape(alerts[0].text, SOL);
  });

  it('alerts at a 50% fall and stays quiet just above half', function () {
    const base = { usd: 100, pools: [pool('a', 100)], at: T0, truncated: false, count: 1 };
    assert.ok(liquidityRule(base, [pool('a', 50)]));
    assert.equal(liquidityRule(base, [pool('a', 50.01)]), null);
    assert.equal(liquidityRule(base, [pool('a', 200)]), null);
    assert.equal(liquidityRule({ usd: 0.5, pools: [], at: T0 }, [pool('a', 0)]), null);
  });
});

describe('supply', function () {
  it('treats an increase as high and a decrease as medium', function () {
    const up = supplyRule({ raw: '1000000', decimals: 0, at: T0 }, { raw: '1500000', decimals: 0, at: T1 });
    const down = supplyRule({ raw: '1000000', decimals: 0, at: T0 }, { raw: '800000', decimals: 0, at: T1 });
    assert.equal(up.severity, 'high');
    assert.equal(down.severity, 'medium');
    assert.equal(supplyRule({ raw: '1000000', decimals: 0, at: T0 }, { raw: '1000000', decimals: 0, at: T1 }), null);
    const first = run(null, [SOL], [[SOL, solFact([pool('a', 1000)], '1000000', null, null)]], T0);
    const next = run(first.snapshot, [SOL], [[SOL, solFact([pool('a', 1000)], '1500000', null, null)]], T1);
    const alert = ofType(next.decision, 'supply')[0];
    assert.match(alert.text, /Watchtower · High · Supply changed/);
    assert.match(alert.text, /Total supply: 10 → 15 \(\+50%\)/);
    assert.match(alert.text, /Solana RPC \(mint account supply\)/);
    assert.match(alert.text, /dilute holders/);
    assertShape(alert.text, SOL);
  });
});

describe('control', function () {
  it('calls a revoke low and usually good news', function () {
    const first = run(null, [SOL], [[SOL, solFact([pool('a', 1000)], '100', MINT_A, null)]], T0);
    const next = run(first.snapshot, [SOL], [[SOL, solFact([pool('a', 1000)], '100', null, null)]], T1);
    const alert = ofType(next.decision, 'control')[0];
    assert.match(alert.text, /Watchtower · Low · Control revoked/);
    assert.match(alert.text, /Mint authority: Mint…aaaa → none \(revoked\)/);
    assert.match(alert.text, /usually good news/);
    assert.match(alert.text, /Solana RPC \(mint account: mint authority and freeze authority\)/);
    assertShape(alert.text, SOL);
  });

  it('calls a transfer high, and does not call mixed news good', function () {
    const first = run(null, [SOL], [[SOL, solFact([pool('a', 1000)], '100', MINT_A, FREEZE_A)]], T0);
    const next = run(first.snapshot, [SOL], [[SOL, solFact([pool('a', 1000)], '100', null, MINT_B)]], T1);
    const alerts = ofType(next.decision, 'control');
    assert.equal(alerts.length, 1);
    assert.match(alerts[0].text, /Watchtower · High · Control transferred/);
    assert.match(alerts[0].text, /Mint authority: Mint…aaaa → none \(revoked\)/);
    assert.match(alerts[0].text, /Freeze authority: FrzA…aaaa → Mint…bbbb/);
    assert.doesNotMatch(alerts[0].text, /usually good news/);
    assert.match(alerts[0].text, /new address/);
    assertShape(alerts[0].text, SOL);
  });

  it('treats a new holder as high, and a fake renounce as high', function () {
    const granted = controlRule(
      { fields: [{ id: 'owner', label: 'Owner', holder: null }], reclaimable: false, at: T0 },
      { fields: [{ id: 'owner', label: 'Owner', holder: OWNER_B }], reclaimable: false, at: T1 },
      'base'
    );
    assert.equal(granted.changes[0].kind, 'granted');
    assert.equal(granted.changes[0].severity, 'high');
    const fake = controlRule(
      { fields: [{ id: 'owner', label: 'Owner', holder: OWNER_A }], reclaimable: false, at: T0 },
      { fields: [{ id: 'owner', label: 'Owner', holder: null }], reclaimable: true, at: T1 },
      'ethereum'
    );
    assert.equal(fake.changes[0].kind, 'reclaimable');
    assert.equal(fake.changes[0].severity, 'high');
    const first = run(null, [ETH], [[ETH, evmFact([pool('a', 1000)], '100', OWNER_A, false)]], T0);
    const next = run(first.snapshot, [ETH], [[ETH, evmFact([pool('a', 1000)], '100', null, true)]], T1);
    const alert = ofType(next.decision, 'control')[0];
    assert.match(alert.text, /Watchtower · High · Control can be taken back/);
    assert.match(alert.text, /can be taken back/);
    assert.doesNotMatch(alert.text, /usually good news/);
    assert.match(alert.text, /GoPlus token security \(owner address\)/);
    assertShape(alert.text, ETH);
  });

  it('treats a zero owner and the dead address as revoked', function () {
    assert.equal(isRenouncedEvm(ZERO), true);
    assert.equal(isRenouncedEvm(DEAD), true);
    assert.equal(isRenouncedEvm(OWNER_A), false);
  });
});

describe('quiet period and failed checks', function () {
  it('sends the first snapshot once, then stays quiet when nothing changes', function () {
    const pools = [pool('a', 1000, 'raydium BONK/SOL · aaaa…bbbb')];
    const first = run(null, [SOL], [[SOL, solFact(pools, '100', null, null)]], T0);
    assert.equal(ofType(first.decision, 'first').length, 1);
    assert.match(ofType(first.decision, 'first')[0].text, /Watchtower · Low · First snapshot saved/);
    assert.match(ofType(first.decision, 'first')[0].text, /none yet → \$1,000/);
    assertShape(ofType(first.decision, 'first')[0].text, SOL);
    const second = run(first.snapshot, [SOL], [[SOL, solFact(pools, '100', null, null)]], T1);
    assert.equal(second.decision.alerts.length, 0);
  });

  it('does not start the 6 hour quiet period until the message is sent', function () {
    const first = run(null, [SOL], [[SOL, solFact([pool('a', 100000)], '100', null, null)]], T0);
    const dropped = run(first.snapshot, [SOL], [[SOL, solFact([pool('a', 10000)], '100', null, null)]], T1, 'drop-changes');
    assert.equal(ofType(dropped.decision, 'liquidity').length, 1);
    assert.equal(dropped.snapshot.tokens[keyOf(SOL)].cooldown.liquidity, undefined);
    assert.equal(dropped.snapshot.tokens[keyOf(SOL)].baseline.liquidity.usd, 100000);
    const retry = run(dropped.snapshot, [SOL], [[SOL, solFact([pool('a', 10000)], '100', null, null)]], T1 + 15 * 60 * 1000);
    assert.equal(ofType(retry.decision, 'liquidity').length, 1);
    assert.match(ofType(retry.decision, 'liquidity')[0].text, /\$100,000 → \$10,000/);
  });

  it('holds a second drop for 6 hours, then compares with the last alerted total', function () {
    const first = run(null, [SOL], [[SOL, solFact([pool('a', 100000)], '100', null, null)]], T0);
    const fell = run(first.snapshot, [SOL], [[SOL, solFact([pool('a', 40000)], '100', null, null)]], T1);
    assert.match(ofType(fell.decision, 'liquidity')[0].text, /\$100,000 → \$40,000/);
    const during = run(fell.snapshot, [SOL], [[SOL, solFact([pool('a', 10000)], '100', null, null)]], T1 + HOUR);
    assert.equal(ofType(during.decision, 'liquidity').length, 0);
    const almost = run(fell.snapshot, [SOL], [[SOL, solFact([pool('a', 10000)], '100', null, null)]], T1 + SETTINGS.cooldownMs - 1);
    assert.equal(ofType(almost.decision, 'liquidity').length, 0);
    const later = run(fell.snapshot, [SOL], [[SOL, solFact([pool('a', 10000)], '100', null, null)]], T1 + SETTINGS.cooldownMs);
    const alert = ofType(later.decision, 'liquidity')[0];
    assert.ok(alert);
    assert.match(alert.text, /\$40,000 → \$10,000 \(−75%\)/);
    assert.equal(later.snapshot.tokens[keyOf(SOL)].baseline.liquidity.usd, 10000);
  });

  it('says could not check only after two failures, then waits 6 hours', function () {
    const ok = solFact([pool('a', 1000)], '100', null, null);
    const bad = {
      liquidity: { ok: false, error: 'rate-limited (HTTP 429)' },
      supply: ok.supply,
      control: ok.control
    };
    const first = run(null, [SOL], [[SOL, ok]], T0);
    const one = run(first.snapshot, [SOL], [[SOL, bad]], T1);
    assert.equal(ofType(one.decision, 'couldntCheck:liquidity').length, 0);
    const two = run(one.snapshot, [SOL], [[SOL, bad]], T1 + HOUR);
    const alert = ofType(two.decision, 'couldntCheck:liquidity')[0];
    assert.match(alert.text, /Watchtower · Medium · Couldn't check/);
    assert.match(alert.text, /\$1,000 \(last saved 7 Dec 10:15 IST\) → not checked/);
    assert.match(alert.text, /failed 2 times in a row/);
    assert.match(alert.text, /Last error: rate-limited \(HTTP 429\)/);
    assert.match(alert.text, /last tried/);
    assertShape(alert.text, SOL);
    const third = run(two.snapshot, [SOL], [[SOL, bad]], T1 + 2 * HOUR);
    assert.equal(ofType(third.decision, 'couldntCheck:liquidity').length, 0);
    const healed = run(two.snapshot, [SOL], [[SOL, solFact([pool('a', 1000)], '100', null, null)]], T1 + 3 * HOUR);
    assert.equal(healed.snapshot.tokens[keyOf(SOL)].failures.liquidity, 0);
    assert.equal(ofType(healed.decision, 'couldntCheck:liquidity').length, 0);
  });
});

describe('watchlist', function () {
  it('keeps 20, drops a 21st, and rejects a bad chain or address', function () {
    const entries = [];
    for (let i = 0; i < 21; i++) {
      entries.push({ chain: 'ethereum', address: '0x' + String(i + 1).padStart(40, '0'), name: 'T' + i });
    }
    entries.push({ chain: 'tron', address: 'T' + '1'.repeat(33), name: 'NOPE' });
    entries.push({ chain: 'solana', address: 'not-an-address', name: 'NOPE' });
    const validated = validateWatchlist(entries);
    assert.equal(validated.entries.length, 20);
    assert.equal(validated.truncated, true);
    assert.ok(validated.skipped >= 3);
    const decision = decide({
      prev: null,
      validated: validated,
      facts: {},
      now: T0,
      settings: SETTINGS
    });
    const notice = ofType(decision, 'watchlist')[0];
    assert.match(notice.text, /Watchtower · Low · Watchlist needs a look/);
    assert.match(notice.text, /20 tokens/);
    assertShape(notice.text, null);
    const again = decide({ prev: noteSent(decision.snapshot, decision.alerts, T0), validated: validated, facts: {}, now: T1, settings: SETTINGS });
    assert.equal(ofType(again, 'watchlist').length, 0);
  });

  it('folds an EVM address to one key', function () {
    const lower = { chain: 'base', address: BASE.address.toLowerCase(), name: 'BRETT' };
    const validated = validateWatchlist([BASE, lower]);
    assert.equal(validated.entries.length, 1);
    assert.equal(keyOf(validated.entries[0]), 'base:' + BASE.address.toLowerCase());
  });
});

describe('parsers and fetching with fake responses', function () {
  it('reads pools, a mint account, totalSupply, and a GoPlus owner', function () {
    const pools = parseDexPools([
      { chainId: 'solana', dexId: 'raydium', pairAddress: 'Pair111111111111111111111111111111111111111', baseToken: { address: SOL.address, symbol: 'BONK' }, quoteToken: { address: 'So11111111111111111111111111111111111111112', symbol: 'SOL' }, liquidity: { usd: 10 }, priceUsd: '1.23' },
      { chainId: 'solana', dexId: 'orca', pairAddress: 'Pair222222222222222222222222222222222222222', baseToken: { address: SOL.address, symbol: 'BONK' }, quoteToken: { symbol: 'USDC', address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' }, liquidity: { usd: 15 } },
      { chainId: 'solana', dexId: 'ignore', pairAddress: 'Other11111111111111111111111111111111111111', baseToken: { address: 'NotTheToken111111111111111111111111111111', symbol: 'NO' }, quoteToken: { address: 'So11111111111111111111111111111111111111112', symbol: 'SOL' }, liquidity: { usd: 999 } }
    ], SOL.address);
    assert.equal(pools.ok, true);
    assert.equal(pools.pools.length, 2);
    assert.equal(sumLiquidity(pools.pools), 25);
    assert.equal(JSON.stringify(pools).includes('1.23'), false);
    const mint = parseMintAccount({ data: { parsed: { type: 'mint', info: { decimals: 5, supply: '1000', mintAuthority: null, freezeAuthority: FREEZE_A } } } });
    assert.equal(mint.supply.raw, '1000');
    assert.equal(mint.control.fields[0].holder, null);
    assert.equal(mint.control.fields[1].holder, FREEZE_A);
    const supply = parseEvmSupply('0x' + (1000n).toString(16), '0x12');
    assert.equal(supply.supply.raw, '1000');
    assert.equal(supply.supply.decimals, 18);
    const owner = parseGoPlus({ code: 1, result: { [ETH.address.toLowerCase()]: { owner_address: ZERO, can_take_back_ownership: '1', hidden_owner: '0' } } }, ETH.address);
    assert.equal(owner.control.fields[0].holder, null);
    assert.equal(owner.control.reclaimable, true);
    assert.equal(parseDexPools({ nope: true }, SOL.address).ok, false);
  });

  it('uses one batched RPC per chain and does not retry a failed DexScreener call', async function () {
    const calls = [];
    async function fake(url, opts) {
      calls.push(String(url) + ' ' + ((opts && opts.method) || 'GET'));
      const u = String(url);
      if (u.includes('token-pairs/')) {
        if (u.includes('solana') && calls.filter(function (c) { return c.includes('token-pairs/v1/solana'); }).length === 1) {
          return { ok: false, status: 429, json: async function () { return {}; } };
        }
        return { ok: true, status: 200, json: async function () { return [{ pairAddress: 'P' + u.slice(-6), dexId: 'dex', baseToken: { address: decodeURIComponent(u.split('/').pop()), symbol: 'T' }, quoteToken: { symbol: 'SOL', address: 'So11111111111111111111111111111111111111112' }, liquidity: { usd: 5 }, priceUsd: '9' }]; } };
      }
      if (u.includes('solanavibestation')) return { ok: false, status: 429, json: async function () { return {}; } };
      if (u.includes('solana-rpc.publicnode.com')) {
        const body = JSON.parse(opts.body);
        assert.equal(body.length, 1);
        assert.equal(body[0].method, 'getAccountInfo');
        return { ok: true, status: 200, json: async function () { return [{ id: 1, result: { value: { data: { parsed: { type: 'mint', info: { decimals: 5, supply: '42', mintAuthority: null, freezeAuthority: null } } } } } }]; } };
      }
      if (u.includes('ethereum-rpc') || u.includes('base-rpc')) {
        const body = JSON.parse(opts.body);
        assert.equal(body.length, 2);
        return { ok: true, status: 200, json: async function () { return [{ id: 's0', result: '0x64' }, { id: 'd0', result: '0x6' }]; } };
      }
      if (u.includes('token_security/1')) {
        return { ok: true, status: 200, json: async function () { return { code: 1, result: { [ETH.address]: { owner_address: OWNER_A, can_take_back_ownership: '0', hidden_owner: '0' } } }; } };
      }
      if (u.includes('token_security/8453')) {
        return { ok: true, status: 200, json: async function () { return { code: 1, result: { [BASE.address.toLowerCase()]: { owner_address: ZERO, hidden_owner: '0', can_take_back_ownership: '0' } } }; } };
      }
      throw new Error('unexpected ' + u);
    }
    const facts = await fetchFacts([SOL, ETH, BASE], fake);
    assert.equal(facts[keyOf(SOL)].liquidity.ok, false);
    assert.equal(facts[keyOf(SOL)].supply.supply.raw, '42');
    assert.equal(facts[keyOf(SOL)].control.control.fields[0].holder, null);
    assert.equal(facts[keyOf(ETH)].supply.supply.raw, '100');
    assert.equal(facts[keyOf(ETH)].supply.supply.decimals, 6);
    assert.equal(facts[keyOf(ETH)].control.control.fields[0].holder, OWNER_A);
    assert.equal(facts[keyOf(BASE)].control.control.fields[0].holder, null);
    assert.equal(facts[keyOf(ETH)].liquidity.pools[0].liquidityUsd, 5);
    assert.equal(JSON.stringify(facts).includes('priceUsd'), false);
    const solDex = calls.filter(function (c) { return c.includes('token-pairs/v1/solana'); });
    assert.equal(solDex.length, 1);
    const solRpc = calls.filter(function (c) { return c.includes('solana'); });
    assert.equal(solRpc.filter(function (c) { return c.includes('POST'); }).length, 2);
    assert.equal(calls.filter(function (c) { return c.includes('api.mainnet-beta.solana.com'); }).length, 0);
  });

  it('refuses a host that is not on the list, before calling fetch', async function () {
    let called = false;
    await assert.rejects(function () {
      return requestJson('https://evil.example/steal', async function () { called = true; });
    }, /blocked host/);
    assert.equal(called, false);
  });
});

describe('telegram', function () {
  it('reads the token from the env argument and never echoes it', async function () {
    const secret = 'test-token-value';
    const seen = [];
    const logs = [];
    const orig = console.error;
    console.error = function (line) { logs.push(String(line)); };
    try {
      const result = await sendAlerts({
        env: { TELEGRAM_BOT_TOKEN: secret, TELEGRAM_CHAT_ID: '-100123' },
        alerts: [{ id: 'a', text: 'one' }, { id: 'b', text: 'two' }],
        fetchFn: async function (url, opts) {
          seen.push({ url: String(url), body: JSON.parse(opts.body) });
          if (seen.length === 1) throw new Error('boom ' + url);
          return { ok: true, status: 200, json: async function () { return { ok: true }; } };
        },
        sleep: async function () {}
      });
      assert.equal(result.sent.length, 1);
      assert.equal(result.failed, 1);
      assert.equal(seen[0].body.chat_id, '-100123');
      assert.equal(seen[0].body.disable_web_page_preview, true);
      assert.equal(seen[0].body.parse_mode, undefined);
      assert.equal(logs.some(function (line) { return line.includes(secret); }), false);
      assert.match(logs.join('\n'), /\(secret\)/);
    } finally {
      console.error = orig;
    }
    const quiet = [];
    console.error = function (line) { quiet.push(String(line)); };
    let called = false;
    try {
      const missing = await sendAlerts({
        env: {},
        alerts: [{ id: 'a', text: 'x' }],
        fetchFn: async function () { called = true; return { ok: true, status: 200 }; }
      });
      assert.equal(missing.sent.length, 0);
      assert.equal(called, false);
    } finally {
      console.error = orig;
    }
  });
});

describe('one snapshot write per run', function () {
  it('writes once, and does not overwrite a snapshot it cannot read', async function () {
    let stored = null;
    let puts = 0;
    const kv = {
      async get() { return stored; },
      async put(_key, value) { puts++; stored = value; }
    };
    const env = { TELEGRAM_BOT_TOKEN: 'test-token-value', TELEGRAM_CHAT_ID: '-1001' };
    async function fake() {
      return { ok: true, status: 200, json: async function () { return { ok: true }; } };
    }
    const first = await runWatchtower({
      env: env, now: T0, fetchFn: fake, watchlist: [], kv: kv, sleep: async function () {}
    });
    assert.equal(first.wrote, true);
    assert.equal(puts, 1);
    assert.equal(JSON.parse(stored).version, 1);
    assert.equal(fake.calls, undefined);
    stored = '{';
    puts = 0;
    const skipped = await runWatchtower({
      env: env, now: T1, fetchFn: fake, watchlist: [], kv: kv, sleep: async function () {}
    });
    assert.equal(skipped.wrote, false);
    assert.equal(puts, 0);
    assert.equal(stored, '{');
  });
});

describe('time and source files', function () {
  it('prints India time', function () {
    assert.equal(formatTime(T0), '7 Dec 10:15 IST');
    assert.equal(formatTime(T1), '7 Dec 10:30 IST');
  });

  it('ships no token, no real KV id, and no price or anomaly rule', function () {
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
    const files = [];
    function walk(dir) {
      fs.readdirSync(dir).forEach(function (name) {
        if (name === 'node_modules' || name === 'test') return;
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) walk(full);
        else files.push(full);
      });
    }
    walk(root);
    const token = /\d{6,}:[A-Za-z0-9_-]{20,}/;
    const kvId = /id\s*=\s*"[0-9a-fA-F]{32}"/;
    files.forEach(function (full) {
      const text = fs.readFileSync(full, 'utf8');
      assert.equal(token.test(text), false, full);
      assert.equal(kvId.test(text), false, full);
    });
    const toml = fs.readFileSync(path.join(root, 'wrangler.toml'), 'utf8');
    assert.match(toml, /REPLACE_WITH_KV_NAMESPACE_ID/);
    assert.match(toml, /SNAPSHOT/);
    assert.match(toml, /\*\/15 \* \* \* \*/);
    const rules = fs.readFileSync(path.join(root, 'src', 'rules.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.equal(/anomaly|priceUsd|frequency/.test(rules), false);
    assert.equal(/fetch\(/.test(rules), false);
    const worker = fs.readFileSync(path.join(root, 'src', 'worker.js'), 'utf8');
    assert.match(worker, /TELEGRAM_BOT_TOKEN/);
    assert.doesNotMatch(worker, /TELEGRAM_BOT_TOKEN\s*=\s*['"]/);
  });
});

describe('worker page', function () {
  it('does not run a check when the worker URL is opened', async function () {
    const worker = (await import('../src/worker.js')).default;
    const res = await worker.fetch(new Request('https://worker.example/'));
    const text = await res.text();
    assert.match(text, /does not run a check/);
    assert.match(text, /never asks for keys/);
    assert.equal(res.status, 200);
  });
});
