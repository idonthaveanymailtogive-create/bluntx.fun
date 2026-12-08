/* Compare one token with the last saved snapshot.
   Pure: pass in the old row, the new facts, and the clock. */

import { SETTINGS } from './settings.js';
import { formatAlert, formatSupply, formatUsd, formatWhen } from './format.js';
import { ruleControl, ruleLiquidity, ruleSupply } from './rules.js';
import { trimPools } from './parse.js';

export function decideToken({ token, previous, current, now, settings = SETTINGS }) {
  const prev = previous || {};
  const state = {
    key: token.key,
    chain: token.chain,
    address: token.address,
    name: token.name,
    liquidity: prev.liquidity || null,
    supply: prev.supply || null,
    controls: prev.controls || null,
    failures: {
      liquidity: count(prev.failures && prev.failures.liquidity),
      supply: count(prev.failures && prev.failures.supply),
      control: count(prev.failures && prev.failures.control)
    },
    cooldowns: Object.assign({}, prev.cooldowns || {})
  };
  const alerts = [];

  consider(state, alerts, {
    token,
    now,
    settings,
    fact: 'liquidity',
    changeType: 'liquidity',
    couldntType: 'couldnt_check_liquidity',
    current: current.liquidity,
    hasBaseline: !!(prev.liquidity && Number.isFinite(prev.liquidity.usd)),
    measure() {
      return ruleLiquidity(prev.liquidity, {
        usd: current.liquidity.usd,
        pools: current.liquidity.pools
      }, settings);
    },
    save() {
      state.liquidity = {
        usd: current.liquidity.usd,
        pools: trimPools(current.liquidity.pools, settings),
        at: current.at,
        source: current.liquidity.source
      };
    },
    couldntLines() {
      const last = prev.liquidity && Number.isFinite(prev.liquidity.usd) ? formatUsd(prev.liquidity.usd) : 'none saved yet';
      return [
        'Check: liquidity',
        'Last error: ' + (current.liquidity.error || 'check failed'),
        'Liquidity across all pools: ' + last + " → couldn't check"
      ];
    }
  });

  consider(state, alerts, {
    token,
    now,
    settings,
    fact: 'supply',
    changeType: 'supply',
    couldntType: 'couldnt_check_supply',
    current: current.supply,
    hasBaseline: !!(prev.supply && prev.supply.raw != null),
    measure() {
      return ruleSupply(prev.supply, {
        raw: current.supply.raw,
        decimals: current.supply.decimals
      }, settings);
    },
    save() {
      state.supply = {
        raw: String(current.supply.raw),
        decimals: current.supply.decimals,
        at: current.at,
        source: current.supply.source
      };
    },
    couldntLines() {
      const last = prev.supply && prev.supply.raw != null ? formatSupply(prev.supply.raw, prev.supply.decimals) : 'none saved yet';
      return [
        'Check: total supply',
        'Last error: ' + (current.supply.error || 'check failed'),
        'Total supply: ' + last + " → couldn't check"
      ];
    }
  });

  consider(state, alerts, {
    token,
    now,
    settings,
    fact: 'control',
    changeType: null,
    couldntType: 'couldnt_check_control',
    current: current.control,
    hasBaseline: !!(prev.controls && Array.isArray(prev.controls.items)),
    measure() {
      return ruleControl(prev.controls.items, current.control.items);
    },
    save() {
      state.controls = {
        items: (current.control.items || []).map((item) => ({
          id: item.id,
          label: item.label,
          address: item.address || null,
          reclaimable: !!item.reclaimable
        })),
        at: current.at,
        source: current.control.source
      };
    },
    couldntLines() {
      const last = prev.controls && prev.controls.items && prev.controls.items.length
        ? prev.controls.items.map((item) => item.label + ' ' + (item.address || 'none')).join('; ')
        : 'none saved yet';
      return [
        'Check: control',
        'Last error: ' + (current.control.error || 'check failed'),
        'Controls: ' + last + " → couldn't check"
      ];
    }
  });

  return { state, alerts };
}

function consider(state, alerts, spec) {
  const settings = spec.settings;
  if (!spec.current || !spec.current.ok) {
    state.failures[spec.fact] += 1;
    if (state.failures[spec.fact] < settings.failuresBeforeCouldntCheck) return;
    if (cooling(state.cooldowns, spec.couldntType, spec.now, settings)) return;
    const beforeAt = baselineAt(state, spec.fact);
    alerts.push(toAlert(spec.token, {
      changeType: spec.couldntType,
      severity: 'low',
      title: "Couldn't check",
      beforeAfter: spec.couldntLines(),
      poolsMoved: [],
      canMean: 'the data source was down, busy, or rate-limited',
      doesNotProve: 'that anything on the token changed',
      source: (spec.current && spec.current.source) || 'unknown'
    }, beforeAt, spec.now, settings));
    return;
  }
  state.failures[spec.fact] = 0;
  if (!spec.hasBaseline) {
    spec.save();
    return;
  }
  // Read the previous time before save() replaces the saved row.
  const beforeAt = baselineAt(state, spec.fact);
  const found = spec.measure();
  const list = Array.isArray(found) ? found : (found ? [found] : []);
  const fresh = list.filter((finding) => !cooling(state.cooldowns, finding.changeType, spec.now, settings));
  // A cooled-off change stays unsaved, so it can still send when the 6 hours are up.
  if (list.length && !fresh.length) return;
  spec.save();
  for (const finding of fresh) {
    alerts.push(toAlert(spec.token, Object.assign({ source: spec.current.source }, finding), beforeAt, spec.now, settings));
  }
}

function baselineAt(state, fact) {
  if (fact === 'liquidity') return state.liquidity && state.liquidity.at;
  if (fact === 'supply') return state.supply && state.supply.at;
  return state.controls && state.controls.at;
}

function toAlert(token, finding, beforeAt, now, settings) {
  const fetched = formatWhen(now, settings);
  const between = beforeAt
    ? formatWhen(beforeAt, settings) + ' and ' + fetched
    : 'the last saved check and ' + fetched;
  return {
    tokenKey: token.key,
    changeType: finding.changeType,
    severity: finding.severity,
    text: formatAlert(token, finding, { between, fetched }, settings)
  };
}

function cooling(cooldowns, type, now, settings) {
  const at = cooldowns && cooldowns[type];
  return typeof at === 'number' && now - at < settings.cooldownMs;
}

function count(n) {
  return Number.isInteger(n) && n > 0 ? n : 0;
}
