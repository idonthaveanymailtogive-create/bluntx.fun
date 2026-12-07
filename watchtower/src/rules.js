/* Change rules. Pure: previous snapshot + new facts in, alerts out.
   Three facts only: liquidity across every pool, total supply, and control.
   No price. No frequency count. No pattern score. No anomaly score. */

import { SETTINGS } from './settings.js';
import { clean } from './text.js';
import { keyOf } from './watchlist.js';
import {
  controlMessage, couldntCheckMessage, firstMessage, liquidityMessage,
  poolMoveLines, savedLine, supplyMessage, watchlistMessage
} from './format.js';

const FACTS = ['liquidity', 'supply', 'control'];

export function sumLiquidity(pools) {
  return round2((pools || []).reduce(function (sum, p) {
    const n = p && Number(p.liquidityUsd);
    return sum + (Number.isFinite(n) && n > 0 ? n : 0);
  }, 0));
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function liquidityRule(baseline, pools, settings) {
  settings = settings || SETTINGS;
  if (!baseline || !(baseline.usd >= settings.minPreviousLiquidityUsd)) return null;
  const after = sumLiquidity(pools);
  if ((baseline.usd - after) / baseline.usd + 1e-12 < settings.liquidityDropFraction) return null;
  return {
    before: baseline.usd,
    after: after,
    fromMs: baseline.at,
    moved: poolMoveLines(baseline.pools, pools, settings),
    truncated: baseline.truncated || (pools || []).length > settings.maxPoolsStored
  };
}

export function supplyRule(baseline, next, settings) {
  settings = settings || SETTINGS;
  if (!baseline || !next || baseline.raw === next.raw) return null;
  let increased = false;
  try { increased = BigInt(next.raw) > BigInt(baseline.raw); }
  catch (e) { return null; }
  return { before: baseline, after: next, fromMs: baseline.at, increased: increased, severity: increased ? settings.severities.supplyIncreased : settings.severities.supplyDecreased };
}

function normHolder(holder, chain) {
  if (holder == null) return null;
  const s = String(holder).trim();
  if (!s) return null;
  if (chain !== 'solana') {
    if (/^0x0{40}$/i.test(s) || /^0x0{36}dead$/i.test(s)) return null;
    return s.toLowerCase();
  }
  return s;
}

export function controlRule(baseline, next, chain, settings) {
  settings = settings || SETTINGS;
  if (!baseline || !next) return null;
  const changes = [];
  const ids = ['mint', 'freeze', 'owner'];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const before = (baseline.fields || []).find(function (f) { return f.id === id; });
    const after = (next.fields || []).find(function (f) { return f.id === id; });
    if (!before || !after) continue;
    const bh = normHolder(before.holder, chain);
    const ah = normHolder(after.holder, chain);
    if (bh === ah) continue;
    let kind;
    let severity;
    if (bh && !ah) {
      if (id === 'owner' && next.reclaimable) {
        kind = 'reclaimable';
        severity = settings.severities.controlReclaimable;
      } else {
        kind = 'revoked';
        severity = settings.severities.controlRevoked;
      }
    } else if (!bh && ah) {
      kind = 'granted';
      severity = settings.severities.controlGranted;
    } else {
      kind = 'transferred';
      severity = settings.severities.controlTransferred;
    }
    changes.push({ id: id, label: after.label, kind: kind, severity: severity, before: before.holder || null, after: after.holder || null });
  }
  const flagged = changes.some(function (c) { return c.kind === 'reclaimable'; });
  if (!!baseline.reclaimable !== !!next.reclaimable && !flagged) {
    if (next.reclaimable) {
      changes.push({ id: 'reclaim', label: 'Ownership', kind: 'reclaimable', severity: settings.severities.controlReclaimable, flag: true, before: null, after: null });
    } else {
      changes.push({ id: 'reclaim', label: 'Ownership', kind: 'reclaimCleared', severity: settings.severities.controlReclaimCleared, flag: true, before: null, after: null });
    }
  }
  if (!changes.length) return null;
  return { changes: changes, fromMs: baseline.at };
}

function emptyToken() {
  return {
    introduced: false,
    baseline: { liquidity: null, supply: null, control: null },
    latest: { liquidity: null, supply: null, control: null },
    failures: { liquidity: 0, supply: 0, control: 0 },
    lastError: { liquidity: '', supply: '', control: '' },
    cooldown: {}
  };
}

function copyToken(prev) {
  const token = emptyToken();
  if (!prev) return token;
  token.introduced = prev.introduced === true;
  FACTS.forEach(function (fact) {
    token.baseline[fact] = prev.baseline && prev.baseline[fact] ? prev.baseline[fact] : null;
    token.latest[fact] = prev.latest && prev.latest[fact] ? prev.latest[fact] : null;
    token.failures[fact] = prev.failures && prev.failures[fact] ? prev.failures[fact] : 0;
    token.lastError[fact] = prev.lastError && prev.lastError[fact] ? prev.lastError[fact] : '';
  });
  token.cooldown = Object.assign({}, prev.cooldown || {});
  return token;
}

function cooling(cooldown, changeType, now, settings) {
  const at = cooldown && cooldown[changeType];
  return typeof at === 'number' && (now - at) < settings.cooldownMs;
}

function storeLiquidity(pools, at, settings) {
  const sorted = (pools || []).slice().sort(function (a, b) { return b.liquidityUsd - a.liquidityUsd; });
  return {
    usd: sumLiquidity(sorted),
    count: sorted.length,
    truncated: sorted.length > settings.maxPoolsStored,
    pools: sorted.slice(0, settings.maxPoolsStored).map(function (p) {
      return { id: p.id, dex: p.dex, label: p.label, liquidityUsd: round2(p.liquidityUsd) };
    }),
    at: at
  };
}

function storeSupply(supply, at) {
  return { raw: supply.raw, decimals: supply.decimals == null ? null : supply.decimals, at: at };
}

function storeControl(control, at) {
  return {
    fields: (control.fields || []).map(function (f) {
      return { id: f.id, label: f.label, holder: f.holder || null };
    }),
    reclaimable: !!control.reclaimable,
    at: at
  };
}

function clipError(error) {
  return clean(error || 'unknown', 160) || 'unknown';
}

export function decide(input) {
  const settings = input.settings || SETTINGS;
  const now = input.now;
  const prev = input.prev && input.prev.version === 1 ? input.prev : null;
  const validated = input.validated;
  const facts = input.facts || {};
  const tokens = {};
  const alerts = [];

  if (validated.issueKey && (!prev || prev.watchlistIssue !== validated.issueKey)) {
    alerts.push({
      id: 'watchlist:notice',
      tokenKey: '',
      changeType: 'watchlist',
      issueKey: validated.issueKey,
      text: watchlistMessage(validated, now, settings)
    });
  }

  validated.entries.forEach(function (entry) {
    const tokenKey = keyOf(entry);
    const prevToken = prev && prev.tokens ? prev.tokens[tokenKey] : null;
    const state = copyToken(prevToken);
    const fact = facts[tokenKey] || {};

    FACTS.forEach(function (name) {
      const reading = fact[name];
      if (!reading || reading.ok !== true) {
        const fails = (state.failures[name] || 0) + 1;
        state.failures[name] = fails;
        state.lastError[name] = clipError(reading && reading.error);
        const changeType = 'couldntCheck:' + name;
        if (fails >= settings.consecutiveFailures && !cooling(state.cooldown, changeType, now, settings)) {
          alerts.push({
            id: tokenKey + '|' + changeType,
            tokenKey: tokenKey,
            changeType: changeType,
            text: couldntCheckMessage(entry, name, fails, state.lastError[name], savedLine(name, state.baseline[name]), now, settings)
          });
        }
        return;
      }

      let latest = null;
      let fullPools = null;
      if (name === 'liquidity') {
        fullPools = reading.pools || [];
        latest = storeLiquidity(fullPools, now, settings);
      } else if (name === 'supply') {
        latest = storeSupply(reading.supply, now);
      } else {
        latest = storeControl(reading.control, now);
      }
      state.latest[name] = latest;
      state.failures[name] = 0;
      state.lastError[name] = '';

      const baseline = state.baseline[name];
      if (cooling(state.cooldown, name, now, settings)) return;

      let change = null;
      if (name === 'liquidity') change = liquidityRule(baseline, fullPools, settings);
      else if (name === 'supply') change = supplyRule(baseline, latest, settings);
      else change = controlRule(baseline, latest, entry.chain, settings);

      if (!change) {
        state.baseline[name] = latest;
        return;
      }
      if (name === 'liquidity') {
        alerts.push({
          id: tokenKey + '|liquidity',
          tokenKey: tokenKey,
          changeType: 'liquidity',
          text: liquidityMessage(entry, change.before, change.after, change.moved, change.fromMs, now, settings, change.truncated)
        });
      } else if (name === 'supply') {
        alerts.push({
          id: tokenKey + '|supply',
          tokenKey: tokenKey,
          changeType: 'supply',
          text: supplyMessage(entry, change.before, change.after, change.increased, change.fromMs, now, settings)
        });
      } else {
        alerts.push({
          id: tokenKey + '|control',
          tokenKey: tokenKey,
          changeType: 'control',
          text: controlMessage(entry, change.changes, change.fromMs, now, settings)
        });
      }
    });

    const any = FACTS.some(function (name) { return !!state.latest[name]; });
    if (any && !state.introduced) {
      alerts.push({
        id: tokenKey + '|first',
        tokenKey: tokenKey,
        changeType: 'first',
        text: firstMessage(entry, state, now, settings)
      });
    }
    tokens[tokenKey] = state;
  });

  return {
    alerts: alerts,
    snapshot: {
      version: 1,
      checkedAt: now,
      watchlistIssue: prev && prev.watchlistIssue ? prev.watchlistIssue : '',
      tokens: tokens
    }
  };
}

export function noteSent(snapshot, sentAlerts, now) {
  const next = structuredClone(snapshot);
  (sentAlerts || []).forEach(function (alert) {
    if (alert.changeType === 'watchlist') {
      next.watchlistIssue = alert.issueKey || next.watchlistIssue;
      return;
    }
    const state = alert.tokenKey && next.tokens[alert.tokenKey];
    if (!state) return;
    if (alert.changeType === 'first') {
      state.introduced = true;
      return;
    }
    state.cooldown[alert.changeType] = now;
    if (alert.changeType === 'liquidity' || alert.changeType === 'supply' || alert.changeType === 'control') {
      if (state.latest[alert.changeType]) state.baseline[alert.changeType] = structuredClone(state.latest[alert.changeType]);
    }
  });
  return next;
}
