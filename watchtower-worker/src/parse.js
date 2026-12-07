/* Turn raw API JSON into the small facts the rules compare. No network. */

import { CHAIN_LABEL, SETTINGS } from './settings.js';
import { oneLine } from './format.js';

const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
const DEAD_RE = /^(?:0x0{40}|0x0{36}dead)$/i;

export function resolveWatchlist(env, bundled) {
  const raw = env && env.WATCHLIST_JSON;
  if (raw == null || String(raw).trim() === '') {
    return { list: Array.isArray(bundled) ? bundled : [], from: 'file', error: null };
  }
  try {
    const cleaned = String(raw).replace(/[\u201c\u201d]/g, '"').trim();
    const parsed = JSON.parse(cleaned);
    if (!Array.isArray(parsed)) {
      return {
        list: [],
        from: 'env',
        error: 'WATCHLIST_JSON must be a list, like [ {"chain":"solana","address":"...","name":"BONK"} ].'
      };
    }
    return { list: parsed, from: 'env', error: null };
  } catch {
    return {
      list: [],
      from: 'env',
      error: 'WATCHLIST_JSON is not valid JSON. Use straight double quotes, and no comma after the last item.'
    };
  }
}

export function validateWatchlist(list, settings = SETTINGS) {
  const problems = [];
  const tokens = [];
  const seen = new Set();
  if (!Array.isArray(list)) return { tokens, problems: ['Watchlist must be a list.'] };
  list.forEach((row, index) => {
    const n = index + 1;
    if (!row || typeof row !== 'object') {
      problems.push('Row ' + n + ' is not an object.');
      return;
    }
    const chain = String(row.chain || '').trim().toLowerCase();
    if (settings.chains.indexOf(chain) < 0) {
      problems.push('Row ' + n + ': chain must be solana, base, or ethereum.');
      return;
    }
    const rawAddr = String(row.address || '').trim();
    const address = chain === 'solana' ? rawAddr : rawAddr.toLowerCase();
    const addressOk = chain === 'solana' ? SOL_RE.test(address) : EVM_RE.test(address);
    if (!addressOk) {
      problems.push('Row ' + n + ': that does not look like a ' + chain + ' address.');
      return;
    }
    const key = chain + ':' + address;
    if (seen.has(key)) {
      problems.push('Row ' + n + ': duplicate of a token already on the list.');
      return;
    }
    if (tokens.length >= settings.maxTokens) {
      problems.push('Row ' + n + ': only ' + settings.maxTokens + ' tokens are checked. This one was left out.');
      return;
    }
    seen.add(key);
    const name = oneLine(row.name, 32);
    tokens.push({
      key,
      chain,
      address,
      name: name || shortAddr(address),
      chainLabel: CHAIN_LABEL[chain]
    });
  });
  return { tokens, problems };
}

export function parseDexPairs(list, token) {
  if (!Array.isArray(list)) return { ok: false, error: 'DexScreener did not return a list' };
  const byId = new Map();
  for (const pair of list) {
    if (!pair || typeof pair !== 'object') continue;
    if (pair.chainId && pair.chainId !== token.chain) continue;
    if (!involvesToken(pair, token)) continue;
    const usd = Number(pair.liquidity && pair.liquidity.usd);
    const liquidityUsd = Number.isFinite(usd) && usd > 0 ? usd : 0;
    const id = oneLine(pair.pairAddress, 80);
    if (!id) {
      if (liquidityUsd > 0) return { ok: false, error: 'a pool had no address' };
      continue;
    }
    const next = {
      id,
      dex: cleanDex(pair.dexId),
      label: cleanSymbol(pair.baseToken) + '/' + cleanSymbol(pair.quoteToken),
      liquidityUsd
    };
    const prev = byId.get(id);
    if (!prev || next.liquidityUsd > prev.liquidityUsd) byId.set(id, next);
  }
  const pools = [...byId.values()];
  const usd = pools.reduce((sum, pool) => sum + pool.liquidityUsd, 0);
  return { ok: true, usd, pools };
}

export function parseSolanaAccounts(body, tokens) {
  if (!body || body.error) {
    const msg = body && body.error && body.error.message ? oneLine(body.error.message, 180) : 'RPC error';
    return failAll(tokens, msg);
  }
  const value = body.result && body.result.value;
  if (!Array.isArray(value) || value.length !== tokens.length) return failAll(tokens, 'unexpected mint response');
  const out = new Map();
  tokens.forEach((token, i) => {
    const parsed = value[i] && value[i].data && value[i].data.parsed;
    const info = parsed && parsed.info;
    if (!parsed || parsed.type !== 'mint' || !info || info.supply == null) {
      out.set(token.key, { ok: false, error: 'not a token mint' });
      return;
    }
    const supply = String(info.supply);
    if (!/^\d+$/.test(supply)) {
      out.set(token.key, { ok: false, error: 'supply was not a number' });
      return;
    }
    const decimals = Number(info.decimals);
    out.set(token.key, {
      ok: true,
      supply,
      decimals: Number.isInteger(decimals) ? decimals : null,
      controls: [
        { id: 'mint', label: 'Mint authority', address: info.mintAuthority ? String(info.mintAuthority) : null },
        { id: 'freeze', label: 'Freeze authority', address: info.freezeAuthority ? String(info.freezeAuthority) : null }
      ]
    });
  });
  return out;
}

export function parseEvmSupplyBatch(body, tokens) {
  const rows = Array.isArray(body) ? body : (body && Array.isArray(body.result) ? body.result : null);
  if (!rows) return failAll(tokens, 'unexpected supply response');
  const byId = new Map();
  for (const row of rows) {
    if (row && row.id != null) byId.set(String(row.id), row);
  }
  const out = new Map();
  for (const token of tokens) {
    const supplyRow = byId.get(token.key + ':supply');
    const decRow = byId.get(token.key + ':decimals');
    if (!supplyRow || supplyRow.error || supplyRow.result == null) {
      const msg = supplyRow && supplyRow.error && supplyRow.error.message;
      out.set(token.key, { ok: false, error: oneLine(msg || 'totalSupply failed', 180) });
      continue;
    }
    let raw;
    try {
      const hex = String(supplyRow.result);
      if (!/^0x[0-9a-fA-F]+$/.test(hex)) throw new Error('bad');
      raw = BigInt(hex).toString(10);
    } catch {
      out.set(token.key, { ok: false, error: 'totalSupply was not a number' });
      continue;
    }
    let decimals = null;
    if (decRow && !decRow.error && typeof decRow.result === 'string' && /^0x[0-9a-fA-F]+$/.test(decRow.result)) {
      try {
        const places = Number(BigInt(decRow.result));
        if (Number.isInteger(places) && places >= 0 && places <= 36) decimals = places;
      } catch { /* show the raw supply if decimals is missing */ }
    }
    out.set(token.key, { ok: true, supply: raw, decimals });
  }
  return out;
}

export function parseGoPlusOwner(body, token) {
  if (!body || body.code === 4029) return { ok: false, error: 'rate-limited' };
  if (body.code !== 1 || !body.result || typeof body.result !== 'object') {
    return { ok: false, error: oneLine((body && body.message) || 'token not indexed', 180) };
  }
  const want = token.address.toLowerCase();
  let row = null;
  for (const key of Object.keys(body.result)) {
    if (String(key).toLowerCase() === want) {
      row = body.result[key];
      break;
    }
  }
  if (!row || typeof row !== 'object') return { ok: false, error: 'token not indexed' };
  if (!Object.prototype.hasOwnProperty.call(row, 'owner_address')) {
    return { ok: false, error: 'owner not in the result' };
  }
  return {
    ok: true,
    items: [{
      id: 'owner',
      label: 'Contract owner',
      address: normalizeOwner(row.owner_address),
      reclaimable: flagOn(row.can_take_back_ownership) || flagOn(row.hidden_owner)
    }]
  };
}

export function trimPools(pools, settings = SETTINGS) {
  const sorted = (pools || []).slice().sort((a, b) => b.liquidityUsd - a.liquidityUsd);
  const big = sorted.filter((pool) => pool.liquidityUsd >= settings.poolMoveMinUsd);
  return (big.length ? big : sorted).slice(0, settings.maxPoolsStored).map((pool) => ({
    id: pool.id,
    dex: pool.dex,
    label: pool.label,
    liquidityUsd: pool.liquidityUsd
  }));
}

function involvesToken(pair, token) {
  const base = pair.baseToken && pair.baseToken.address ? String(pair.baseToken.address) : '';
  const quote = pair.quoteToken && pair.quoteToken.address ? String(pair.quoteToken.address) : '';
  if (!base && !quote) return true;
  if (token.chain === 'solana') return base === token.address || quote === token.address;
  const want = token.address.toLowerCase();
  return base.toLowerCase() === want || quote.toLowerCase() === want;
}

function normalizeOwner(addr) {
  const text = String(addr || '').trim();
  if (!text || DEAD_RE.test(text)) return null;
  return text.toLowerCase();
}

function flagOn(value) {
  return value === '1' || value === 1 || value === true;
}

function cleanDex(id) {
  const text = String(id || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
  return text || 'pool';
}

function cleanSymbol(token) {
  return oneLine(token && token.symbol, 12) || '?';
}

function shortAddr(address) {
  if (!address || address.length < 12) return address || 'Token';
  return address.slice(0, 4) + '…' + address.slice(-4);
}

function failAll(tokens, error) {
  const out = new Map();
  for (const token of tokens) out.set(token.key, { ok: false, error });
  return out;
}
