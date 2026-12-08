/* One full run against fake HTTP responses. No network, no Telegram account. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runOnce } from '../src/run.js';
import handler from '../src/index.js';

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const DEGEN = '0x4ed4e862860bed51a9570b96d89af5e1b0efefed';
const T0 = Date.UTC(2026, 11, 7, 4, 45, 0);
const TOKEN = 'test-token-not-a-real-secret';
const CHAT = '-100555';

function jsonRes(status, body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, async text() { return text; } };
}

function pair(id, dex, usd, tokenAddress, chain) {
  return {
    chainId: chain,
    dexId: dex,
    pairAddress: id,
    priceUsd: '1.23',
    baseToken: { address: tokenAddress, symbol: 'EX' },
    quoteToken: { address: 'quote', symbol: 'SOL' },
    liquidity: { usd }
  };
}

function mint(supply, mintAuthority, freezeAuthority) {
  return {
    data: {
      parsed: {
        type: 'mint',
        info: { supply: String(supply), decimals: 6, mintAuthority, freezeAuthority }
      }
    },
    owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
  };
}

function memoryKv(raw) {
  return {
    raw: raw == null ? null : raw,
    puts: 0,
    async get(key) { return key === 'snapshot' ? this.raw : null; },
    async put(key, value) {
      if (key !== 'snapshot') throw new Error('unexpected key ' + key);
      this.puts += 1;
      this.raw = value;
    }
  };
}

function harness(seed) {
  const state = Object.assign({
    pools: {},
    mints: {},
    supply: {},
    owners: {},
    dexStatus: 200,
    telegramStatus: 200,
    huge: {}
  }, seed || {});
  const calls = [];
  const messages = [];
  const fetchImpl = async (url, opts) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('api.telegram.org')) {
      messages.push(JSON.parse(opts.body));
      return jsonRes(state.telegramStatus, { ok: state.telegramStatus === 200 });
    }
    if (u.includes('dexscreener.com')) {
      if (state.dexStatus !== 200) return jsonRes(state.dexStatus, {});
      const addr = decodeURIComponent(u.split('/').pop());
      if (state.huge[addr]) {
        return { ok: true, status: 200, async text() { return 'x'.repeat(130000); } };
      }
      return jsonRes(200, state.pools[addr] || []);
    }
    if (u.includes('solana-rpc.publicnode.com')) {
      const addrs = JSON.parse(opts.body).params[0];
      assert.equal(JSON.parse(opts.body).method, 'getMultipleAccounts');
      return jsonRes(200, { result: { value: addrs.map((addr) => state.mints[addr] || null) } });
    }
    if (u.includes('-rpc.publicnode.com')) {
      const batch = JSON.parse(opts.body);
      return jsonRes(200, batch.map((call) => ({
        id: call.id,
        result: String(call.id).endsWith(':decimals') ? '0x6' : (state.supply[call.params[0].to] || '0x0')
      })));
    }
    if (u.includes('gopluslabs.io')) {
      const addr = decodeURIComponent(u.split('contract_addresses=')[1] || '').toLowerCase();
      const row = state.owners[addr] || { owner_address: '', can_take_back_ownership: '0', hidden_owner: '0' };
      return jsonRes(200, { code: 1, result: { [addr]: row } });
    }
    throw new Error('unexpected url ' + u);
  };
  return { state, calls, messages, fetchImpl };
}

function envFor(kv, extra) {
  return Object.assign({
    SNAPSHOT: kv,
    TELEGRAM_BOT_TOKEN: TOKEN,
    TELEGRAM_CHAT_ID: CHAT
  }, extra || {});
}

const list = [
  { chain: 'solana', address: BONK, name: 'BONK' },
  { chain: 'base', address: DEGEN, name: 'DEGEN' }
];

function prime(state) {
  state.pools[BONK] = [pair('pump', 'pumpswap', 12000, BONK, 'solana'), pair('ray', 'raydium', 8000, BONK, 'solana')];
  state.pools[DEGEN] = [pair('basepool', 'uniswap', 20000, DEGEN, 'base')];
  state.mints[BONK] = mint('1000000', null, null);
  state.supply[DEGEN] = '0x0f4240';
  state.owners[DEGEN] = { owner_address: '0x1111111111111111111111111111111111111111', can_take_back_ownership: '0', hidden_owner: '0' };
}

test('the health page does not list tokens or secrets', async () => {
  const res = await handler.fetch();
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, 'bluntx-watchtower');
  assert.equal(JSON.stringify(body).includes(BONK), false);
  assert.equal(JSON.stringify(body).includes('TELEGRAM'), false);
});

test('without the KV binding nothing is fetched and nothing is sent', async () => {
  let called = false;
  const result = await runOnce({
    env: { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT },
    bundledWatchlist: list,
    now: T0,
    fetchImpl: async () => { called = true; return jsonRes(200, []); },
    sleep: async () => {}
  });
  assert.equal(called, false);
  assert.equal(result.sent, 0);
  assert.equal(result.wrote, false);
});

test('a run writes the snapshot once, and a pool move with the same total does not alert', async () => {
  const kv = memoryKv();
  const box = harness();
  prime(box.state);
  const first = await runOnce({
    env: envFor(kv),
    bundledWatchlist: list,
    now: T0,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.equal(first.wrote, true);
  assert.equal(kv.puts, 1);
  assert.equal(first.sent, 0);
  assert.equal(box.calls.filter((url) => url.includes('dexscreener')).length, 2);
  assert.equal(box.calls.filter((url) => url.includes('solana-rpc')).length, 1);
  assert.equal(box.calls.filter((url) => url.includes('base-rpc')).length, 1);
  assert.equal(box.calls.filter((url) => url.includes('goplus')).length, 1);
  assert.equal(box.calls.some((url) => url.includes('api.telegram.org')), false);
  const saved = JSON.parse(kv.raw);
  assert.equal(saved.tokens['solana:' + BONK].liquidity.usd, 20000);
  assert.equal(kv.raw.includes('1.23'), false);
  assert.equal(kv.raw.includes(TOKEN), false);

  box.state.pools[BONK] = [pair('ray', 'raydium', 1000, BONK, 'solana'), pair('orca', 'orca', 19000, BONK, 'solana')];
  const moved = await runOnce({
    env: envFor(kv),
    bundledWatchlist: list,
    now: T0 + 15 * 60 * 1000,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.equal(kv.puts, 2);
  assert.equal(moved.sent, 0);
  assert.equal(JSON.parse(kv.raw).tokens['solana:' + BONK].liquidity.usd, 20000);
});

test('a real drop is sent to the chat id from env, and the bot token stays out of the message', async () => {
  const kv = memoryKv();
  const box = harness();
  prime(box.state);
  await runOnce({ env: envFor(kv), bundledWatchlist: list, now: T0, fetchImpl: box.fetchImpl, sleep: async () => {} });
  box.state.pools[DEGEN] = [pair('basepool', 'uniswap', 3000, DEGEN, 'base')];
  box.state.owners[DEGEN] = { owner_address: '0x2222222222222222222222222222222222222222', can_take_back_ownership: '0', hidden_owner: '0' };
  const second = await runOnce({
    env: envFor(kv),
    bundledWatchlist: list,
    now: T0 + 15 * 60 * 1000,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.equal(second.sent, 2);
  assert.equal(box.messages.length, 2);
  const joined = box.messages.map((msg) => msg.text).join('\n');
  assert.equal(box.messages.every((msg) => msg.chat_id === CHAT), true);
  assert.equal(joined.includes(TOKEN), false);
  assert.match(joined, /Severity: high/);
  assert.match(joined, /Liquidity fell/);
  assert.match(joined, /Control transferred/);
  assert.match(joined, /GoPlus/);
  assert.match(joined, /#base:/);
  assert.equal(/\bprice\b/i.test(joined), false);
  const url = box.calls.filter((item) => item.includes('api.telegram.org')).pop();
  assert.match(url, /\/bot[^/]+\/sendMessage$/);
  assert.equal(JSON.parse(kv.raw).pending.length, 0);
  assert.equal(kv.raw.includes(TOKEN), false);

  box.messages.length = 0;
  box.state.pools[DEGEN] = [pair('basepool', 'uniswap', 500, DEGEN, 'base')];
  const third = await runOnce({
    env: envFor(kv),
    bundledWatchlist: list,
    now: T0 + 30 * 60 * 1000,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.equal(third.sent, 0);
  assert.equal(box.messages.length, 0);
});

test('an empty pool list is a real zero, and a failed or huge reply is not', async () => {
  const kv = memoryKv();
  const box = harness();
  prime(box.state);
  await runOnce({ env: envFor(kv), bundledWatchlist: list, now: T0, fetchImpl: box.fetchImpl, sleep: async () => {} });

  box.state.dexStatus = 500;
  const failed = await runOnce({
    env: envFor(kv),
    bundledWatchlist: list,
    now: T0 + 15 * 60 * 1000,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.equal(failed.sent, 0);
  assert.equal(JSON.parse(kv.raw).tokens['base:' + DEGEN].liquidity.usd, 20000);
  assert.equal(JSON.parse(kv.raw).tokens['base:' + DEGEN].failures.liquidity, 1);

  box.state.dexStatus = 200;
  box.state.huge[DEGEN] = true;
  const huge = await runOnce({
    env: envFor(kv),
    bundledWatchlist: list,
    now: T0 + 30 * 60 * 1000,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.equal(huge.alerts.some((alert) => alert.changeType === 'couldnt_check_liquidity'), true);
  assert.match(huge.snapshot.pending[0] ? box.messages.map((m) => m.text).join('\n') : box.messages.map((m) => m.text).join('\n'), /couldn't check/);
  assert.equal(JSON.parse(kv.raw).tokens['base:' + DEGEN].liquidity.usd, 20000);

  box.state.huge = {};
  box.state.pools[BONK] = [];
  box.state.pools[DEGEN] = [];
  const gone = await runOnce({
    env: envFor(kv),
    bundledWatchlist: [{ chain: 'base', address: DEGEN, name: 'DEGEN' }],
    now: T0 + 45 * 60 * 1000,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.ok(gone.alerts.some((alert) => alert.changeType === 'liquidity' && alert.severity === 'high'));
  assert.match(box.messages.map((msg) => msg.text).join('\n'), /\$20,000 → \$0/);
});

test('a failed send stays pending and is tried on the next run', async () => {
  const kv = memoryKv();
  const box = harness();
  prime(box.state);
  await runOnce({ env: envFor(kv), bundledWatchlist: list, now: T0, fetchImpl: box.fetchImpl, sleep: async () => {} });
  box.state.telegramStatus = 500;
  box.state.pools[DEGEN] = [pair('basepool', 'uniswap', 1000, DEGEN, 'base')];
  const failedSend = await runOnce({
    env: envFor(kv),
    bundledWatchlist: list,
    now: T0 + 15 * 60 * 1000,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.equal(failedSend.sent, 0);
  assert.equal(failedSend.pending, 1);
  assert.equal(kv.raw.includes(TOKEN), false);

  box.state.telegramStatus = 200;
  box.messages.length = 0;
  const retry = await runOnce({
    env: envFor(kv),
    bundledWatchlist: list,
    now: T0 + 30 * 60 * 1000,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.equal(retry.sent, 1);
  assert.match(box.messages[0].text, /Liquidity fell/);
  assert.equal(box.messages[0].text.includes(TOKEN), false);
});

test('telegram sends stop before the free-plan call cap', async () => {
  const kv = memoryKv();
  const box = harness();
  prime(box.state);
  const pending = [];
  for (let i = 0; i < 5; i++) {
    pending.push({
      tokenKey: 'solana:' + BONK,
      changeType: 'note' + i,
      severity: 'low',
      text: 'Waiting note ' + i + '\nNot financial advice. BluntX never asks for keys or seed phrases.'
    });
  }
  kv.raw = JSON.stringify({
    version: 1,
    checkedAt: T0,
    pending,
    tokens: {
      ['solana:' + BONK]: {
        key: 'solana:' + BONK,
        chain: 'solana',
        address: BONK,
        name: 'BONK',
        liquidity: { usd: 20000, pools: [{ id: 'pump', dex: 'pumpswap', label: 'EX/SOL', liquidityUsd: 20000 }], at: T0, source: 'DexScreener (all pools for this token)' },
        supply: { raw: '1000000', decimals: 6, at: T0, source: 'Solana RPC (mint account supply)' },
        controls: { items: [{ id: 'mint', label: 'Mint authority', address: null }, { id: 'freeze', label: 'Freeze authority', address: null }], at: T0, source: 'Solana RPC (mint and freeze authority)' },
        failures: { liquidity: 0, supply: 0, control: 0 },
        cooldowns: {}
      }
    }
  });
  let sleeps = 0;
  const { SETTINGS } = await import('../src/settings.js');
  const result = await runOnce({
    env: envFor(kv),
    bundledWatchlist: [{ chain: 'solana', address: BONK, name: 'BONK' }],
    now: T0 + 15 * 60 * 1000,
    fetchImpl: box.fetchImpl,
    sleep: async () => { sleeps += 1; },
    settings: Object.assign({}, SETTINGS, { maxSubrequests: 4 })
  });
  assert.equal(result.fetches, 4);
  assert.equal(result.sent, 2);
  assert.equal(result.pending, 3);
  assert.equal(sleeps, 1);
  assert.equal(kv.puts, 1);
});

test('only the first 20 rows are fetched, and a bad row is reported once', async () => {
  const many = [];
  for (let i = 1; i <= 21; i++) many.push({ chain: 'ethereum', address: '0x' + i.toString(16).padStart(40, '0'), name: 'T' + i });
  many.unshift({ chain: 'bsc', address: DEGEN, name: 'NO' });
  const kv = memoryKv();
  const box = harness();
  const result = await runOnce({
    env: envFor(kv),
    bundledWatchlist: many,
    now: T0,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  assert.equal(box.calls.filter((url) => url.includes('dexscreener')).length, 20);
  assert.equal(box.calls.filter((url) => url.includes('goplus')).length, 20);
  assert.equal(box.calls.filter((url) => url.includes('ethereum-rpc')).length, 1);
  assert.equal(result.sent, 1);
  assert.match(box.messages[0].text, /Severity: low/);
  assert.match(box.messages[0].text, /bsc|solana, base, or ethereum/);
  assert.match(box.messages[0].text, /left out/);
  assert.match(box.messages[0].text, /never asks for keys/);
});

test('two Base tokens get two GoPlus calls, not one batched call', async () => {
  const other = '0x0000000000000000000000000000000000000002';
  const kv = memoryKv();
  const box = harness();
  box.state.pools[DEGEN] = [pair('a', 'uniswap', 5000, DEGEN, 'base')];
  box.state.pools[other] = [pair('b', 'uniswap', 5000, other, 'base')];
  box.state.supply[DEGEN] = '0x01';
  box.state.supply[other] = '0x01';
  await runOnce({
    env: envFor(kv),
    bundledWatchlist: [
      { chain: 'base', address: DEGEN, name: 'DEGEN' },
      { chain: 'base', address: other, name: 'TWO' }
    ],
    now: T0,
    fetchImpl: box.fetchImpl,
    sleep: async () => {}
  });
  const goplus = box.calls.filter((url) => url.includes('goplus'));
  assert.equal(goplus.length, 2);
  assert.equal(new Set(goplus).size, 2);
});

test('the repo files do not contain a bot token or a real KV id', () => {
  const root = new URL('..', import.meta.url);
  for (const rel of ['src/index.js', 'src/run.js', 'src/settings.js', 'wrangler.toml', 'watchlist.json', 'watchlist.example.json']) {
    const text = fs.readFileSync(new URL(rel, root), 'utf8');
    assert.equal(/\d{6,}:[A-Za-z0-9_-]{20,}/.test(text), false, rel);
    assert.equal(text.includes('AAFake'), false, rel);
  }
  const toml = fs.readFileSync(new URL('wrangler.toml', root), 'utf8');
  assert.match(toml, /REPLACE_WITH_KV_NAMESPACE_ID/);
  assert.match(toml, /REPLACE_WITH_KV_PREVIEW_ID/);
  assert.equal(/\b[0-9a-f]{32}\b/i.test(toml), false);
  assert.equal(fs.readFileSync(new URL('watchlist.json', root), 'utf8').trim(), '[]');
});
