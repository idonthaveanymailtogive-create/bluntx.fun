/* Pure change rules. No network, no clock, no Telegram.
   Each rule returns a finding or null. It does not decide cooldowns or send anything. */

import { formatSupply, formatUsd } from './format.js';

export function ruleLiquidity(before, after, settings) {
  const beforeUsd = Number(before && before.usd);
  const afterUsd = Number(after && after.usd);
  if (!Number.isFinite(beforeUsd) || !Number.isFinite(afterUsd)) return null;
  if (beforeUsd < settings.minPreviousLiquidityUsd) return null;
  const beforeC = Math.round(beforeUsd * 100);
  const afterC = Math.round(afterUsd * 100);
  if (beforeC <= 0) return null;
  const keep = Math.floor(beforeC * (1 - settings.liquidityDropRatio));
  if (afterC > keep) return null;
  const drop = (beforeC - afterC) / beforeC;
  const severe = drop >= settings.liquidityHighDropRatio || afterUsd <= settings.liquidityHighIfRemainingUsd;
  const pct = drop * 100;
  const rounded = pct >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return {
    changeType: 'liquidity',
    severity: severe ? 'high' : 'medium',
    title: 'Liquidity fell',
    beforeAfter: [
      'Liquidity across all pools: ' + formatUsd(beforeUsd) + ' → ' + formatUsd(afterUsd) + ' (-' + rounded + '%)'
    ],
    poolsMoved: poolLines(before.pools, after.pools, settings),
    canMean: 'liquidity was removed, or it moved to a pool DexScreener does not list',
    doesNotProve: 'a rug pull'
  };
}

export function ruleSupply(before, after, settings) {
  const change = supplyChange(before && before.raw, after && after.raw, settings);
  if (!change) return null;
  const left = formatSupply(before.raw, before.decimals);
  const right = formatSupply(after.raw, after.decimals);
  const pct = formatSignedPct(change.ratio, change.direction);
  return {
    changeType: 'supply',
    severity: change.severity,
    title: 'Total supply changed',
    beforeAfter: ['Total supply: ' + left + ' → ' + right + ' (' + pct + ')'],
    poolsMoved: [],
    canMean: change.direction === 'up' ? 'new tokens were minted' : 'tokens were burned or the supply was reduced',
    doesNotProve: 'a rug pull, or that a burn was fair'
  };
}

export function ruleControl(beforeItems, afterItems) {
  const before = new Map((beforeItems || []).map((item) => [item.id, item]));
  const revoked = [];
  const transferred = [];
  for (const item of afterItems || []) {
    const prev = before.get(item.id);
    if (!prev) continue;
    const from = prev.address || null;
    const to = item.address || null;
    if (from === to) continue;
    const fakeRenounce = !to && !!item.reclaimable;
    const row = { item, from, to, fakeRenounce };
    if (from && !to && !fakeRenounce) revoked.push(row);
    else transferred.push(row);
  }
  const out = [];
  if (revoked.length) {
    out.push({
      changeType: 'control_revoked',
      severity: 'low',
      title: 'Control revoked',
      beforeAfter: revoked.map((row) => controlLine(row)),
      poolsMoved: [],
      canMean: 'that control was given up',
      doesNotProve: 'the token is safe, or that earlier changes were undone'
    });
  }
  if (transferred.length) {
    const fakes = transferred.filter((row) => row.fakeRenounce);
    const rest = transferred.filter((row) => !row.fakeRenounce);
    let canMean = 'a new address now has this control';
    if (fakes.length && !rest.length) {
      canMean = 'control may still exist, because GoPlus says this renounce can be undone or a hidden owner remains';
    } else if (fakes.length && rest.length) {
      canMean = 'a new address now has this control, or a renounce can still be undone';
    }
    out.push({
      changeType: 'control_transferred',
      severity: 'high',
      title: 'Control transferred',
      beforeAfter: transferred.map((row) => controlLine(row)),
      poolsMoved: [],
      canMean,
      doesNotProve: 'a scam'
    });
  }
  return out;
}

export function supplyChange(beforeRaw, afterRaw, settings) {
  let before;
  let after;
  try {
    before = BigInt(beforeRaw);
    after = BigInt(afterRaw);
  } catch {
    return null;
  }
  if (before < 0n || after < 0n || before === after) return null;
  if (before === 0n) return { direction: 'up', ratio: Infinity, severity: 'high' };
  const diff = after > before ? after - before : before - after;
  const ratio = Number((diff * 1000000n) / before) / 1000000;
  if (!(ratio >= settings.supplyMinChangeRatio)) return null;
  const direction = after > before ? 'up' : 'down';
  const severity = direction === 'up' && ratio >= settings.supplyHighIncreaseRatio ? 'high' : 'medium';
  return { direction, ratio, severity };
}

function controlLine(row) {
  const left = row.from || 'none';
  const right = row.to || 'none';
  let line = row.item.label + ': ' + left + ' → ' + right;
  if (row.fakeRenounce) line += ' (GoPlus says ownership can be taken back or a hidden owner remains)';
  return line;
}

function formatSignedPct(ratio, direction) {
  if (!Number.isFinite(ratio)) return direction === 'up' ? 'from zero' : 'to zero';
  const pct = ratio * 100;
  const rounded = pct >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return (direction === 'down' ? '-' : '+') + rounded + '%';
}

function poolLines(beforePools, afterPools, settings) {
  const before = indexPools(beforePools);
  const after = indexPools(afterPools);
  const rows = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const oldPool = before.get(id);
    const newPool = after.get(id);
    const beforeUsd = oldPool ? oldPool.liquidityUsd : 0;
    const afterUsd = newPool ? newPool.liquidityUsd : 0;
    if (oldPool && newPool && beforeUsd === afterUsd) continue;
    const abs = Math.abs(afterUsd - beforeUsd);
    const base = Math.max(beforeUsd, afterUsd);
    const ratio = base > 0 ? abs / base : 0;
    let kind = 'rose';
    if (!oldPool) kind = 'new';
    else if (!newPool) kind = 'gone';
    else if (afterUsd < beforeUsd) kind = 'fell';
    const meaningful = abs >= settings.poolMoveMinUsd && (kind === 'new' || kind === 'gone' || ratio >= settings.poolMoveMinRatio);
    rows.push({ kind, abs, meaningful, oldPool, newPool, beforeUsd, afterUsd });
  }
  let chosen = rows.filter((row) => row.meaningful);
  if (!chosen.length) chosen = rows.slice().sort((a, b) => b.abs - a.abs).slice(0, 3);
  const order = { fell: 0, gone: 1, rose: 2, new: 3 };
  chosen.sort((a, b) => order[a.kind] - order[b.kind] || b.abs - a.abs);
  return chosen.slice(0, settings.maxPoolsInAlert).map(poolLine);
}

function poolLine(row) {
  const pool = row.newPool || row.oldPool;
  const name = pool.dex + ' ' + pool.label;
  if (row.kind === 'new') return 'New: ' + name + ' — ' + formatUsd(row.afterUsd);
  if (row.kind === 'gone') return 'No longer listed: ' + name + ' — was ' + formatUsd(row.beforeUsd);
  if (row.kind === 'fell') return 'Fell: ' + name + ' — ' + formatUsd(row.beforeUsd) + ' → ' + formatUsd(row.afterUsd);
  return 'Rose: ' + name + ' — ' + formatUsd(row.beforeUsd) + ' → ' + formatUsd(row.afterUsd);
}

function indexPools(pools) {
  const map = new Map();
  for (const pool of pools || []) {
    if (pool && pool.id) map.set(pool.id, pool);
  }
  return map;
}
