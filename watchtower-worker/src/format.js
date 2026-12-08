/* Turn a finding into the alert text. No network. */

import { CHAIN_LABEL, SETTINGS } from './settings.js';

export function formatUsd(n) {
  if (!Number.isFinite(n)) return 'unknown';
  const abs = Math.abs(n);
  const digits = abs >= 100 ? 0 : 2;
  const rounded = abs >= 100 ? Math.round(n) : Math.round(n * 100) / 100;
  return '$' + rounded.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function formatSupply(raw, decimals) {
  let value;
  try { value = BigInt(raw); } catch { return String(raw); }
  const neg = value < 0n;
  if (neg) value = -value;
  const places = Number(decimals);
  let text;
  if (!Number.isInteger(places) || places <= 0 || places > 36) {
    text = addCommas(value.toString());
  } else {
    const digits = value.toString().padStart(places + 1, '0');
    const whole = digits.slice(0, digits.length - places);
    const frac = digits.slice(digits.length - places).replace(/0+$/, '').slice(0, 4);
    text = addCommas(whole) + (frac ? '.' + frac : '');
  }
  return (neg ? '-' : '') + text;
}

export function formatWhen(ms, settings = SETTINGS) {
  const when = new Date(ms);
  const opts = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  const local = new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: settings.timeZone }, opts)).format(when);
  const utc = new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'UTC' }, opts)).format(when);
  return local + ' ' + settings.timeZoneLabel + ' (' + utc + ' UTC)';
}

export function formatAlert(token, finding, times, settings = SETTINGS) {
  const lines = [
    'Watchtower · ' + finding.title,
    'Severity: ' + finding.severity,
    '',
    'Token: ' + (token.name || 'Token') + ' (' + (CHAIN_LABEL[token.chain] || token.chain) + ')',
    'Address: ' + token.address,
    ''
  ];
  for (const line of finding.beforeAfter || []) lines.push(line);
  if (finding.poolsMoved && finding.poolsMoved.length) {
    lines.push('Pools that moved:');
    for (const line of finding.poolsMoved) lines.push('- ' + line);
  }
  lines.push('Between: ' + times.between);
  lines.push('Source: ' + finding.source + ' · fetched ' + times.fetched);
  lines.push('');
  lines.push('What this can mean: ' + finding.canMean + '.');
  lines.push('It does not prove ' + finding.doesNotProve + '.');
  lines.push('');
  lines.push('Check now: ' + settings.scannerBase + token.chain + ':' + token.address);
  lines.push('');
  lines.push(footer(settings));
  return lines.join('\n');
}

export function formatConfigAlert(problems, now, settings = SETTINGS) {
  return [
    'Watchtower · Watchlist problem',
    'Severity: low',
    '',
    'Before: the watchlist that was saved',
    'After: some rows were skipped',
    ...problems.map((line) => '- ' + line),
    'Between: this run only',
    'Source: watchlist · fetched ' + formatWhen(now, settings),
    '',
    'What this can mean: those tokens are not being checked.',
    'It does not prove anything changed on a token.',
    '',
    'Check now: https://bluntx.fun/scanner/',
    '',
    footer(settings)
  ].join('\n');
}

export function footer(settings = SETTINGS) {
  return [
    'Watchtower checks every ' + settings.checkIntervalMinutes + ' minutes and can miss changes in between. This is not a real-time alert.',
    'Not financial advice. BluntX never asks for keys or seed phrases.'
  ].join('\n');
}

export function oneLine(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function capText(text) {
  if (text.length <= 3900) return text;
  return text.slice(0, 3300) + '\n…\n' + text.slice(-500);
}

function addCommas(intStr) {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
