/* One scheduled run: read the list, fetch facts, compare, send, save once.
   The bot token and chat id are read only from env. */

import { SETTINGS, SOURCES } from './settings.js';
import { capText, formatConfigAlert, oneLine } from './format.js';
import { decideToken } from './decide.js';
import {
  parseDexPairs,
  parseEvmSupplyBatch,
  parseGoPlusOwner,
  parseSolanaAccounts,
  resolveWatchlist,
  validateWatchlist
} from './parse.js';

const SUPPLY_SOURCE = {
  solana: 'Solana RPC (mint account supply)',
  base: 'Base public RPC totalSupply',
  ethereum: 'Ethereum public RPC totalSupply'
};
const CONTROL_SOURCE = {
  solana: 'Solana RPC (mint and freeze authority)',
  base: 'GoPlus (owner address)',
  ethereum: 'GoPlus (owner address)'
};
const LIQUIDITY_SOURCE = 'DexScreener (all pools for this token)';

export async function runOnce({ env, bundledWatchlist, now, fetchImpl, sleep, settings = SETTINGS }) {
  const fetchFn = fetchImpl || globalThis.fetch;
  const pause = sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const clock = typeof now === 'number' ? now : Date.now();
  const kv = env && env.SNAPSHOT;
  if (!kv || typeof kv.get !== 'function' || typeof kv.put !== 'function') {
    console.log('watchtower: SNAPSHOT binding is missing. Nothing was checked and no alert was sent.');
    return { snapshot: null, wrote: false, sent: 0, pending: 0, fetches: 0, alerts: [] };
  }

  const resolved = resolveWatchlist(env, bundledWatchlist);
  const validated = resolved.error
    ? { tokens: [], problems: [resolved.error] }
    : validateWatchlist(resolved.list, settings);
  const previous = await readSnapshot(kv);

  let fetches = 0;
  async function countedFetch(url, opts) {
    if (fetches >= settings.maxSubrequests) {
      const err = new Error('subrequest cap');
      err.code = 'cap';
      throw err;
    }
    fetches += 1;
    return fetchFn(url, opts);
  }

  const facts = validated.tokens.length
    ? await fetchAll(validated.tokens, countedFetch, settings)
    : new Map();

  const nextTokens = {};
  const fresh = [];
  if (previous.tokens && previous.tokens._config) nextTokens._config = previous.tokens._config;

  for (const token of validated.tokens) {
    const current = facts.get(token.key) || emptyFacts(token, clock);
    current.at = clock;
    const result = decideToken({
      token,
      previous: previous.tokens[token.key] || null,
      current,
      now: clock,
      settings
    });
    nextTokens[token.key] = result.state;
    for (const alert of result.alerts) fresh.push(alert);
  }

  const configKey = '_config';
  const configPrev = nextTokens[configKey] || { cooldowns: {} };
  const problems = validated.problems;
  if (problems.length) {
    const cooled = typeof configPrev.cooldowns?.watchlist === 'number'
      && clock - configPrev.cooldowns.watchlist < settings.cooldownMs;
    if (!cooled) {
      fresh.push({
        tokenKey: configKey,
        changeType: 'watchlist',
        severity: 'low',
        text: formatConfigAlert(problems, clock, settings)
      });
    }
  }

  const live = new Set(validated.tokens.map((token) => token.key));
  live.add(configKey);
  const pending = (previous.pending || []).filter((item) => item && live.has(item.tokenKey));
  const queue = mergeQueue(pending, fresh).slice(-40);

  const tg = readTelegram(env);
  const still = [];
  const cooldownUpdates = {};
  let sent = 0;
  let attempts = 0;
  for (const item of queue) {
    if (!tg || fetches >= settings.maxSubrequests) {
      still.push(item);
      continue;
    }
    if (attempts > 0) await pause(1100);
    attempts += 1;
    const ok = await sendTelegram(countedFetch, tg, item.text);
    if (ok) {
      sent += 1;
      if (!cooldownUpdates[item.tokenKey]) cooldownUpdates[item.tokenKey] = {};
      cooldownUpdates[item.tokenKey][item.changeType] = clock;
    } else still.push(item);
  }

  for (const key of Object.keys(cooldownUpdates)) {
    if (!nextTokens[key]) nextTokens[key] = { key, cooldowns: {}, failures: {} };
    nextTokens[key].cooldowns = Object.assign({}, nextTokens[key].cooldowns, cooldownUpdates[key]);
  }

  const snapshot = { version: 1, checkedAt: clock, pending: still.slice(-40), tokens: nextTokens };
  let wrote = false;
  try {
    await kv.put('snapshot', JSON.stringify(snapshot));
    wrote = true;
  } catch {
    console.log('watchtower: snapshot write failed');
  }
  console.log('watchtower checked=' + validated.tokens.length + ' alerts=' + fresh.length + ' sent=' + sent + ' pending=' + still.length);
  return {
    snapshot,
    wrote,
    sent,
    pending: still.length,
    fetches,
    alerts: fresh.map((alert) => ({ tokenKey: alert.tokenKey, changeType: alert.changeType, severity: alert.severity }))
  };
}

async function fetchAll(tokens, fetchFn, settings) {
  const facts = new Map();
  for (const token of tokens) facts.set(token.key, emptyFacts(token, 0));
  const sol = tokens.filter((token) => token.chain === 'solana');
  const evm = tokens.filter((token) => token.chain === 'base' || token.chain === 'ethereum');
  await Promise.all([
    mapLimit(tokens, 4, async (token) => {
      const slot = facts.get(token.key).liquidity;
      try {
        const url = SOURCES.dexscreenerPairs + encodeURIComponent(token.chain) + '/' + encodeURIComponent(token.address);
        const body = await readBody(fetchFn, url, null, settings);
        const parsed = parseDexPairs(body, token);
        if (!parsed.ok) {
          slot.ok = false;
          slot.error = parsed.error;
        } else {
          slot.ok = true;
          slot.error = null;
          slot.usd = parsed.usd;
          slot.pools = parsed.pools;
        }
      } catch (err) {
        slot.ok = false;
        slot.error = shortErr(err);
      }
    }),
    fetchSolana(sol, facts, fetchFn, settings),
    fetchEvm(evm, facts, fetchFn, settings)
  ]);
  return facts;
}

async function fetchSolana(tokens, facts, fetchFn, settings) {
  if (!tokens.length) return;
  try {
    const body = await readBody(fetchFn, SOURCES.solanaRpc, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getMultipleAccounts',
        params: [tokens.map((token) => token.address), { encoding: 'jsonParsed' }]
      })
    }, settings);
    const parsed = parseSolanaAccounts(body, tokens);
    for (const token of tokens) applyChainRow(facts.get(token.key), parsed.get(token.key), 'both');
  } catch (err) {
    for (const token of tokens) {
      const row = facts.get(token.key);
      row.supply.ok = false;
      row.supply.error = shortErr(err);
      row.control.ok = false;
      row.control.error = shortErr(err);
    }
  }
}

async function fetchEvm(tokens, facts, fetchFn, settings) {
  await Promise.all(['ethereum', 'base'].map(async (chain) => {
    const group = tokens.filter((token) => token.chain === chain);
    if (!group.length) return;
    await Promise.all([
      fetchEvmSupply(chain, group, facts, fetchFn, settings),
      mapLimit(group, 3, async (token) => fetchOneGoPlus(token, facts, fetchFn, settings))
    ]);
  }));
}

async function fetchEvmSupply(chain, tokens, facts, fetchFn, settings) {
  try {
    const calls = [];
    for (const token of tokens) {
      calls.push(ethCall(token.key + ':supply', token.address, '0x18160ddd'));
      calls.push(ethCall(token.key + ':decimals', token.address, '0x313ce567'));
    }
    const body = await readBody(fetchFn, SOURCES.evmRpc[chain], {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(calls)
    }, settings);
    const parsed = parseEvmSupplyBatch(body, tokens);
    for (const token of tokens) applyChainRow(facts.get(token.key), parsed.get(token.key), 'supply');
  } catch (err) {
    for (const token of tokens) {
      const supply = facts.get(token.key).supply;
      supply.ok = false;
      supply.error = shortErr(err);
    }
  }
}

async function fetchOneGoPlus(token, facts, fetchFn, settings) {
  const control = facts.get(token.key).control;
  try {
    const url = SOURCES.goplus + SOURCES.goplusChainId[token.chain] + '?contract_addresses=' + encodeURIComponent(token.address);
    const body = await readBody(fetchFn, url, null, settings);
    const parsed = parseGoPlusOwner(body, token);
    if (!parsed.ok) {
      control.ok = false;
      control.error = parsed.error;
    } else {
      control.ok = true;
      control.error = null;
      control.items = parsed.items;
    }
  } catch (err) {
    control.ok = false;
    control.error = shortErr(err);
  }
}

function applyChainRow(slot, row, which) {
  const failed = !row || !row.ok;
  if (which === 'supply' || which === 'both') {
    slot.supply.ok = !failed;
    slot.supply.error = failed ? (row && row.error) || 'check failed' : null;
    if (!failed) {
      slot.supply.raw = row.supply;
      slot.supply.decimals = row.decimals;
    }
  }
  if (which === 'both') {
    slot.control.ok = !failed;
    slot.control.error = failed ? (row && row.error) || 'check failed' : null;
    if (!failed) slot.control.items = row.controls;
  }
}

function ethCall(id, to, data) {
  return { jsonrpc: '2.0', id, method: 'eth_call', params: [{ to, data }, 'latest'] };
}

function emptyFacts(token) {
  return {
    at: 0,
    liquidity: { ok: false, error: 'not fetched', source: LIQUIDITY_SOURCE, usd: null, pools: [] },
    supply: { ok: false, error: 'not fetched', source: SUPPLY_SOURCE[token.chain], raw: null, decimals: null },
    control: { ok: false, error: 'not fetched', source: CONTROL_SOURCE[token.chain], items: [] }
  };
}

async function readBody(fetchFn, url, options, settings) {
  const headers = Object.assign({
    accept: 'application/json',
    'user-agent': 'BluntXWatchtower/1'
  }, (options && options.headers) || {});
  const opts = Object.assign({}, options || {}, { headers });
  if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) opts.signal = AbortSignal.timeout(12000);
  const res = await fetchFn(url, opts);
  if (!res || !res.ok) throw new Error(res && res.status ? 'HTTP ' + res.status : 'no response');
  const advertised = contentLength(res);
  if (advertised != null && advertised > settings.maxResponseChars) throw new Error('response too large');
  const text = await res.text();
  if (text.length > settings.maxResponseChars) throw new Error('response too large');
  try { return JSON.parse(text); } catch { throw new Error('not JSON'); }
}

async function readSnapshot(kv) {
  try {
    const raw = await kv.get('snapshot');
    if (!raw) return { version: 1, tokens: {}, pending: [] };
    const data = JSON.parse(raw);
    if (!data || data.version !== 1 || !data.tokens || typeof data.tokens !== 'object') {
      return { version: 1, tokens: {}, pending: [] };
    }
    if (!Array.isArray(data.pending)) data.pending = [];
    return data;
  } catch {
    return { version: 1, tokens: {}, pending: [] };
  }
}

function readTelegram(env) {
  if (!env) return null;
  const token = typeof env.TELEGRAM_BOT_TOKEN === 'string' ? env.TELEGRAM_BOT_TOKEN.trim() : '';
  const chatId = typeof env.TELEGRAM_CHAT_ID === 'string' ? env.TELEGRAM_CHAT_ID.trim() : '';
  if (!token || !chatId) return null;
  if (token.length > 200 || chatId.length > 80 || /\s/.test(token)) return null;
  return { token, chatId };
}

async function sendTelegram(fetchFn, tg, text) {
  try {
    const res = await fetchFn('https://api.telegram.org/bot' + tg.token + '/sendMessage', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        chat_id: tg.chatId,
        text: capText(text),
        disable_web_page_preview: true
      })
    });
    if (!res || !res.ok) {
      console.log('watchtower: telegram was not sent (HTTP ' + (res && res.status ? res.status : 'no response') + ')');
      return false;
    }
    return true;
  } catch (err) {
    const why = err && err.code === 'cap' ? 'subrequest cap' : 'request failed';
    console.log('watchtower: telegram was not sent (' + why + ')');
    return false;
  }
}

function mergeQueue(pending, fresh) {
  const map = new Map();
  for (const item of pending) {
    if (item && item.tokenKey && item.changeType && item.text) map.set(item.tokenKey + '|' + item.changeType, item);
  }
  for (const item of fresh) map.set(item.tokenKey + '|' + item.changeType, item);
  return [...map.values()];
}

async function mapLimit(items, limit, fn) {
  if (!items.length) return;
  let next = 0;
  const workers = Math.max(1, Math.min(limit, items.length));
  async function worker() {
    for (;;) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: workers }, () => worker()));
}

function contentLength(res) {
  if (!res.headers || typeof res.headers.get !== 'function') return null;
  const n = Number(res.headers.get('content-length'));
  return Number.isFinite(n) ? n : null;
}

function shortErr(err) {
  if (err && err.code === 'cap') return 'subrequest cap';
  return oneLine(err && err.message, 180) || 'check failed';
}
