/* Turn provider JSON into the small facts the rules compare. Pure. */

import { clean, shorten } from './text.js';

export function isRenouncedEvm(address) {
  const s = String(address || '').trim();
  if (!s) return true;
  return /^0x0{40}$/i.test(s) || /^0x0{36}dead$/i.test(s);
}

export function asRaw(value) {
  if (typeof value === 'bigint') return value.toString(10);
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value)) return value;
  return null;
}

export function parseHexUint(hex) {
  if (typeof hex !== 'string' || !/^0x[0-9a-fA-F]+$/.test(hex)) return null;
  try { return BigInt(hex).toString(10); } catch (e) { return null; }
}

export function parseDexPools(json, tokenAddress) {
  const list = Array.isArray(json) ? json : (json && Array.isArray(json.pairs) ? json.pairs : null);
  if (!list) return { ok: false, error: 'unexpected DexScreener response' };
  const want = String(tokenAddress || '').toLowerCase();
  const pools = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p || typeof p !== 'object') continue;
    const base = p.baseToken && p.baseToken.address ? String(p.baseToken.address).toLowerCase() : '';
    const quote = p.quoteToken && p.quoteToken.address ? String(p.quoteToken.address).toLowerCase() : '';
    if (want && base !== want && quote !== want) continue;
    const id = clean(p.pairAddress, 80);
    if (!id) continue;
    const usd = p.liquidity && Number(p.liquidity.usd);
    const baseSym = clean(p.baseToken && p.baseToken.symbol, 16) || '?';
    const quoteSym = clean(p.quoteToken && p.quoteToken.symbol, 16) || '?';
    const dex = clean(p.dexId, 24) || 'pool';
    pools.push({
      id: id,
      dex: dex,
      label: clean(dex + ' ' + baseSym + '/' + quoteSym + ' · ' + shorten(id), 80),
      liquidityUsd: Number.isFinite(usd) && usd > 0 ? usd : 0
    });
  }
  return { ok: true, pools: pools };
}

export function parseMintAccount(value) {
  if (!value) return { ok: false, error: 'no mint account' };
  const parsed = value.data && value.data.parsed;
  const info = parsed && parsed.info;
  if (!parsed || parsed.type !== 'mint' || !info) return { ok: false, error: 'not a token mint' };
  const raw = asRaw(info.supply);
  const decimals = Number(info.decimals);
  if (raw == null || !Number.isInteger(decimals)) return { ok: false, error: 'mint supply missing' };
  return {
    ok: true,
    supply: { raw: raw, decimals: decimals },
    control: {
      fields: [
        { id: 'mint', label: 'Mint authority', holder: info.mintAuthority ? String(info.mintAuthority) : null },
        { id: 'freeze', label: 'Freeze authority', holder: info.freezeAuthority ? String(info.freezeAuthority) : null }
      ],
      reclaimable: false
    }
  };
}

export function parseEvmSupply(supplyHex, decimalsHex) {
  const raw = parseHexUint(supplyHex);
  if (raw == null) return { ok: false, error: 'totalSupply missing' };
  let decimals = null;
  const decRaw = parseHexUint(decimalsHex);
  if (decRaw != null) {
    const n = Number(decRaw);
    if (Number.isInteger(n) && n >= 0 && n <= 36) decimals = n;
  }
  return { ok: true, supply: { raw: raw, decimals: decimals } };
}

export function parseGoPlus(json, address) {
  if (!json || Number(json.code) !== 1 || !json.result || typeof json.result !== 'object') {
    const limited = json && (json.code === 4029 || json.code === '4029');
    return { ok: false, error: limited ? 'rate-limited (GoPlus)' : 'GoPlus had no result' };
  }
  const want = String(address || '');
  const res = json.result;
  const row = res[want] || res[want.toLowerCase()] || res[want.toUpperCase()];
  if (!row || typeof row !== 'object' || !Object.keys(row).length) {
    return { ok: false, error: 'token not indexed by GoPlus' };
  }
  if (!Object.prototype.hasOwnProperty.call(row, 'owner_address')) {
    return { ok: false, error: 'owner not in GoPlus result' };
  }
  const owner = String(row.owner_address || '').trim();
  const reclaimable = String(row.can_take_back_ownership) === '1' || String(row.hidden_owner) === '1';
  return {
    ok: true,
    control: {
      fields: [
        { id: 'owner', label: 'Owner', holder: isRenouncedEvm(owner) ? null : owner }
      ],
      reclaimable: reclaimable
    }
  };
}
