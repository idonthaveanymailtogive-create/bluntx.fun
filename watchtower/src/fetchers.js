/* One attempt per source per run. A different Solana host is a fallback, not a retry loop.
   Callers pass fetch in, so tests never touch the network. */

import {
  ALLOWED_HOSTS, DEX_PAIRS, DECIMALS_DATA, EVM_RPCS, GOPLUS_CHAIN,
  GOPLUS_SECURITY, SOLANA_RPCS, TOTAL_SUPPLY_DATA
} from './settings.js';
import { keyOf } from './watchlist.js';
import { parseDexPools, parseEvmSupply, parseGoPlus, parseMintAccount } from './parse.js';

const ALLOWED = new Set(ALLOWED_HOSTS);

export async function requestJson(url, fetchFn, options) {
  let host = '';
  try { host = new URL(url).host; } catch (e) { throw new Error('bad url'); }
  if (!ALLOWED.has(host)) throw new Error('blocked host');
  const res = await fetchFn(url, {
    method: (options && options.method) || 'GET',
    headers: Object.assign({
      accept: 'application/json',
      'user-agent': 'BluntX-Watchtower'
    }, (options && options.headers) || {}),
    body: options ? options.body : undefined,
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined
  });
  if (!res || !res.ok) {
    const status = res && res.status;
    throw new Error(status === 429 ? 'rate-limited (HTTP 429)' : ('HTTP ' + (status || 'error')));
  }
  try { return await res.json(); }
  catch (e) { throw new Error('bad JSON'); }
}

function blankFact() {
  return {
    liquidity: { ok: false, error: 'not checked' },
    supply: { ok: false, error: 'not checked' },
    control: { ok: false, error: 'not checked' }
  };
}

function fail(facts, entries, names, error) {
  const message = error && error.message ? error.message : 'request failed';
  entries.forEach(function (entry) {
    const row = facts[keyOf(entry)];
    names.forEach(function (name) { row[name] = { ok: false, error: message }; });
  });
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  const n = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: n }, function () { return worker(); }));
  return out;
}

async function fetchLiquidity(entries, fetchFn, facts) {
  await mapLimit(entries, 4, async function (entry) {
    const row = facts[keyOf(entry)];
    try {
      const json = await requestJson(DEX_PAIRS + entry.chain + '/' + encodeURIComponent(entry.address), fetchFn);
      const parsed = parseDexPools(json, entry.address);
      row.liquidity = parsed.ok ? { ok: true, pools: parsed.pools } : { ok: false, error: parsed.error };
    } catch (e) {
      row.liquidity = { ok: false, error: e.message || 'DexScreener failed' };
    }
  });
}

function rpcBody(calls) {
  return JSON.stringify(calls);
}

async function postBatch(urls, body, fetchFn) {
  let last = new Error('RPC failed');
  for (let i = 0; i < urls.length; i++) {
    try {
      const json = await requestJson(urls[i], fetchFn, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: body
      });
      if (Array.isArray(json)) return json;
      if (json && typeof json === 'object' && json.result !== undefined) return [json];
      last = new Error((json && json.error && json.error.message) || 'RPC batch was rejected');
    } catch (e) { last = e; }
  }
  throw last;
}

async function fetchSolana(entries, fetchFn, facts) {
  if (!entries.length) return;
  const calls = entries.map(function (entry, i) {
    return {
      jsonrpc: '2.0',
      id: i + 1,
      method: 'getAccountInfo',
      params: [entry.address, { encoding: 'jsonParsed' }]
    };
  });
  let batch;
  try {
    batch = await postBatch(SOLANA_RPCS, rpcBody(calls), fetchFn);
  } catch (e) {
    fail(facts, entries, ['supply', 'control'], e);
    return;
  }
  const byId = new Map();
  batch.forEach(function (item) { if (item && item.id != null) byId.set(Number(item.id), item); });
  entries.forEach(function (entry, i) {
    const row = facts[keyOf(entry)];
    const item = byId.get(i + 1);
    if (!item) {
      row.supply = { ok: false, error: 'missing from RPC response' };
      row.control = { ok: false, error: 'missing from RPC response' };
      return;
    }
    if (item.error) {
      const message = item.error.message || 'RPC error';
      row.supply = { ok: false, error: message };
      row.control = { ok: false, error: message };
      return;
    }
    const parsed = parseMintAccount(item.result && item.result.value);
    if (!parsed.ok) {
      row.supply = { ok: false, error: parsed.error };
      row.control = { ok: false, error: parsed.error };
      return;
    }
    row.supply = { ok: true, supply: parsed.supply };
    row.control = { ok: true, control: parsed.control };
  });
}

async function fetchEvmSupply(entries, fetchFn, facts) {
  const chains = ['ethereum', 'base'];
  for (let c = 0; c < chains.length; c++) {
    const chain = chains[c];
    const group = entries.filter(function (e) { return e.chain === chain; });
    if (!group.length) continue;
    const calls = [];
    group.forEach(function (entry, i) {
      calls.push({ jsonrpc: '2.0', id: 's' + i, method: 'eth_call', params: [{ to: entry.address, data: TOTAL_SUPPLY_DATA }, 'latest'] });
      calls.push({ jsonrpc: '2.0', id: 'd' + i, method: 'eth_call', params: [{ to: entry.address, data: DECIMALS_DATA }, 'latest'] });
    });
    let batch;
    try {
      batch = await postBatch([EVM_RPCS[chain]], rpcBody(calls), fetchFn);
    } catch (e) {
      fail(facts, group, ['supply'], e);
      continue;
    }
    const byId = new Map();
    batch.forEach(function (item) { if (item && item.id != null) byId.set(String(item.id), item); });
    group.forEach(function (entry, i) {
      const row = facts[keyOf(entry)];
      const supplyItem = byId.get('s' + i);
      const decimalsItem = byId.get('d' + i);
      if (!supplyItem || supplyItem.error || !supplyItem.result) {
        row.supply = { ok: false, error: (supplyItem && supplyItem.error && supplyItem.error.message) || 'totalSupply missing' };
        return;
      }
      const parsed = parseEvmSupply(supplyItem.result, decimalsItem && !decimalsItem.error ? decimalsItem.result : null);
      row.supply = parsed.ok ? { ok: true, supply: parsed.supply } : { ok: false, error: parsed.error };
    });
  }
}

async function fetchOwners(entries, fetchFn, facts) {
  const chains = ['ethereum', 'base'];
  for (let c = 0; c < chains.length; c++) {
    const chain = chains[c];
    const group = entries.filter(function (e) { return e.chain === chain; });
    if (!group.length) continue;
    const url = GOPLUS_SECURITY + GOPLUS_CHAIN[chain] + '?contract_addresses=' + group.map(function (e) { return e.address; }).join(',');
    let json;
    try { json = await requestJson(url, fetchFn); }
    catch (e) {
      fail(facts, group, ['control'], e);
      continue;
    }
    group.forEach(function (entry) {
      const parsed = parseGoPlus(json, entry.address);
      facts[keyOf(entry)].control = parsed.ok ? { ok: true, control: parsed.control } : { ok: false, error: parsed.error };
    });
  }
}

export async function fetchFacts(entries, fetchFn) {
  const facts = {};
  (entries || []).forEach(function (entry) { facts[keyOf(entry)] = blankFact(); });
  if (!entries || !entries.length) return facts;
  await fetchLiquidity(entries, fetchFn, facts);
  await fetchSolana(entries.filter(function (e) { return e.chain === 'solana'; }), fetchFn, facts);
  await fetchEvmSupply(entries.filter(function (e) { return e.chain !== 'solana'; }), fetchFn, facts);
  await fetchOwners(entries.filter(function (e) { return e.chain !== 'solana'; }), fetchFn, facts);
  return facts;
}
