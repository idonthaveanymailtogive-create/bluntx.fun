/* Alert text. Pure. Every message uses the same shape. */

import { SETTINGS } from './settings.js';
import {
  between, chainLabel, footer, formatSupply, formatTime, formatUsd,
  rawPercent, scannerUrl, severityWord, shorten, signedPercent
} from './text.js';

function head(severity, title) {
  return 'Watchtower · ' + severityWord(severity) + ' · ' + title;
}

function tokenLine(entry) {
  return 'Token: ' + entry.name + ' (' + chainLabel(entry.chain) + ') · ' + shorten(entry.address);
}

function tail(entry, source, whenLabel, whenMs, canMean, settings) {
  return [
    'Source: ' + source + ' · ' + whenLabel + ' ' + formatTime(whenMs),
    'What this can mean: ' + canMean,
    'Check now: ' + scannerUrl(entry, settings),
    footer(settings)
  ];
}

export function sourceLabel(entry, fact) {
  if (fact === 'liquidity') return 'DexScreener (all pools for this token)';
  if (fact === 'supply') {
    if (entry.chain === 'solana') return 'Solana RPC (mint account supply)';
    if (entry.chain === 'base') return 'Base public RPC (totalSupply call)';
    return 'Ethereum public RPC (totalSupply call)';
  }
  if (entry.chain === 'solana') return 'Solana RPC (mint account: mint authority and freeze authority)';
  return 'GoPlus token security (owner address)';
}

function poolBlock(moved, truncated) {
  const lines = [];
  if (moved && moved.length) {
    lines.push('Pools that moved:');
    for (let i = 0; i < moved.length; i++) lines.push('- ' + moved[i]);
  } else {
    lines.push('Pools that moved: none stood out by name. The total above adds up every pool that was returned.');
  }
  if (truncated) lines.push('Some small pools are not named. The total includes every pool DexScreener returned.');
  return lines;
}

export function liquidityMessage(entry, before, after, moved, fromMs, now, settings, truncated) {
  settings = settings || SETTINGS;
  const lines = [
    head(settings.severities.liquidityFell, 'Liquidity fell'),
    tokenLine(entry),
    'Liquidity across all pools: ' + formatUsd(before) + ' → ' + formatUsd(after) + signedPercent(before, after) + ' ' + between(fromMs, now)
  ];
  lines.push.apply(lines, poolBlock(moved, truncated));
  lines.push.apply(lines, tail(
    entry,
    sourceLabel(entry, 'liquidity'),
    'fetched',
    now,
    'liquidity was removed or moved between pools. A launchpad graduation or a pool migration can move liquidity from one pool to another. It does not prove a rug pull.',
    settings
  ));
  return lines.join('\n');
}

export function supplyMessage(entry, before, after, increased, fromMs, now, settings) {
  settings = settings || SETTINGS;
  const severity = increased ? settings.severities.supplyIncreased : settings.severities.supplyDecreased;
  const can = increased
    ? 'new tokens appeared, which can dilute holders. It does not prove a rug pull.'
    : 'the supply went down, which can mean a burn. It does not prove a rug pull.';
  return [
    head(severity, 'Supply changed'),
    tokenLine(entry),
    'Total supply: ' + formatSupply(before.raw, before.decimals) + ' → ' + formatSupply(after.raw, after.decimals) + rawPercent(before.raw, after.raw) + ' ' + between(fromMs, now),
    tail(entry, sourceLabel(entry, 'supply'), 'fetched', now, can, settings).join('\n')
  ].join('\n');
}

function controlTitle(changes) {
  const rank = { low: 0, medium: 1, high: 2 };
  let worst = changes[0];
  for (let i = 1; i < changes.length; i++) {
    if (rank[changes[i].severity] > rank[worst.severity]) worst = changes[i];
  }
  if (worst.kind === 'revoked' || worst.kind === 'reclaimCleared') return 'Control revoked';
  if (worst.kind === 'reclaimable') return 'Control can be taken back';
  return 'Control transferred';
}

function controlCanMean(changes) {
  const high = changes.some(function (c) { return c.severity === 'high'; });
  if (!high) {
    return 'this control was revoked or renounced. That is usually good news, because that holder should no longer be able to use it. It does not prove there is no other control.';
  }
  if (changes.some(function (c) { return c.kind === 'reclaimable'; })) {
    return 'a control looks given up, but the data says it can be taken back. It does not prove a rug pull.';
  }
  return 'control moved to a new address, or a new holder was set. That address may now be able to change the token. It does not prove a theft or a rug pull.';
}

function holderText(holder) {
  return holder ? shorten(holder) : 'none (revoked)';
}

export function controlLines(changes, fromMs, now) {
  const when = between(fromMs, now);
  return changes.map(function (c) {
    if (c.flag && c.kind === 'reclaimable') return 'Ownership: GoPlus now says this control can be taken back ' + when;
    if (c.flag && c.kind === 'reclaimCleared') return 'Ownership: GoPlus no longer says this control can be taken back ' + when;
    if (c.kind === 'reclaimable') return c.label + ': ' + holderText(c.before) + ' → none, but GoPlus says this control can be taken back ' + when;
    if (c.kind === 'revoked') return c.label + ': ' + holderText(c.before) + ' → none (revoked) ' + when;
    if (c.kind === 'granted') return c.label + ': none (revoked) → ' + holderText(c.after) + ' ' + when;
    return c.label + ': ' + holderText(c.before) + ' → ' + holderText(c.after) + ' ' + when;
  });
}

export function controlMessage(entry, changes, fromMs, now, settings) {
  settings = settings || SETTINGS;
  const rank = { low: 0, medium: 1, high: 2 };
  let severity = changes[0].severity;
  for (let i = 1; i < changes.length; i++) {
    if (rank[changes[i].severity] > rank[severity]) severity = changes[i].severity;
  }
  const lines = [head(severity, controlTitle(changes)), tokenLine(entry)];
  lines.push.apply(lines, controlLines(changes, fromMs, now));
  lines.push.apply(lines, tail(entry, sourceLabel(entry, 'control'), 'fetched', now, controlCanMean(changes), settings));
  return lines.join('\n');
}

export function couldntCheckMessage(entry, fact, failures, error, savedLine, now, settings) {
  settings = settings || SETTINGS;
  const name = fact === 'liquidity' ? 'Liquidity' : fact === 'supply' ? 'Total supply' : 'Controls';
  return [
    head(settings.severities.couldntCheck, 'Couldn\'t check'),
    tokenLine(entry),
    name + ': ' + savedLine + ' → not checked',
    sourceLabel(entry, fact) + ' failed ' + failures + ' times in a row. Last error: ' + (error || 'unknown') + '.',
    tail(
      entry,
      sourceLabel(entry, fact),
      'last tried',
      now,
      'the data source was busy or down. It does not prove that something changed, and it does not prove that nothing changed.',
      settings
    ).join('\n')
  ].join('\n');
}

export function savedLine(fact, value) {
  if (!value) return 'none yet';
  if (fact === 'liquidity') return formatUsd(value.usd) + ' (last saved ' + formatTime(value.at) + ')';
  if (fact === 'supply') return formatSupply(value.raw, value.decimals) + ' (last saved ' + formatTime(value.at) + ')';
  const bits = (value.fields || []).map(function (f) { return f.label + ' ' + holderText(f.holder); });
  return (bits.join(', ') || 'none yet') + ' (last saved ' + formatTime(value.at) + ')';
}

export function firstMessage(entry, state, now, settings) {
  settings = settings || SETTINGS;
  const lines = [
    head(settings.severities.firstSnapshot, 'First snapshot saved'),
    tokenLine(entry),
    'First reading saved. Nothing to compare yet, so this is not a change alert.'
  ];
  const liq = state.latest.liquidity;
  const sup = state.latest.supply;
  const ctl = state.latest.control;
  lines.push('Liquidity across all pools: none yet → ' + (liq ? formatUsd(liq.usd) : 'not checked'));
  lines.push('Total supply: none yet → ' + (sup ? formatSupply(sup.raw, sup.decimals) : 'not checked'));
  if (ctl) {
    for (let i = 0; i < ctl.fields.length; i++) {
      lines.push(ctl.fields[i].label + ': none yet → ' + holderText(ctl.fields[i].holder));
    }
    if (ctl.reclaimable) lines.push('GoPlus says ownership can be taken back.');
  } else lines.push('Controls: none yet → not checked');
  const source = [liq && sourceLabel(entry, 'liquidity'), sup && sourceLabel(entry, 'supply'), ctl && sourceLabel(entry, 'control')].filter(Boolean).join('; ');
  lines.push.apply(lines, tail(
    entry,
    source || 'no source returned data',
    'fetched',
    now,
    'this is the first saved reading. It does not prove that nothing changed before this check.',
    settings
  ));
  return lines.join('\n');
}

export function watchlistMessage(validated, now, settings) {
  settings = settings || SETTINGS;
  const max = settings.maxWatchlist;
  return [
    head(settings.severities.watchlist, 'Watchlist needs a look'),
    'The list can hold ' + max + ' tokens. ' + validated.entries.length + ' will be checked. ' + validated.skipped + ' line(s) were skipped (empty, repeated, not Solana/Base/Ethereum, or past the limit).',
    'Source: watchlist.json · fetched ' + formatTime(now),
    'What this can mean: a line in the list could not be used. It does not prove that a token changed.',
    'Check now: ' + scannerUrl(null, settings),
    footer(settings)
  ].join('\n');
}

export function poolMoveLines(beforePools, afterPools, settings) {
  settings = settings || SETTINGS;
  const before = indexPools(beforePools);
  const after = indexPools(afterPools);
  const ids = new Set([...before.keys(), ...after.keys()]);
  const rows = [];
  ids.forEach(function (id) {
    const p = before.get(id);
    const n = after.get(id);
    const bv = p ? p.liquidityUsd : 0;
    const av = n ? n.liquidityUsd : 0;
    if (Math.abs(av - bv) < settings.poolMoveUsd) return;
    const label = (n || p).label || shorten(id);
    let text;
    if (!p) text = label + ': new pool, ' + formatUsd(av);
    else if (!n || av <= 0) text = label + ': ' + formatUsd(bv) + ' → gone';
    else text = label + ': ' + formatUsd(bv) + ' → ' + formatUsd(av);
    rows.push({ delta: Math.abs(av - bv), text: text });
  });
  rows.sort(function (a, b) { return b.delta - a.delta; });
  return rows.slice(0, settings.maxPoolsMentioned).map(function (r) { return r.text; });
}

function indexPools(pools) {
  const map = new Map();
  (pools || []).forEach(function (p) { if (p && p.id) map.set(p.id, p); });
  return map;
}
