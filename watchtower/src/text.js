/* Small text helpers. No network. No clock except the timestamp passed in. */

import { CHAIN_LABEL, SETTINGS } from './settings.js';

export function clean(value, max) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function shorten(addr) {
  const s = String(addr || '');
  if (!s) return 'none';
  if (s.length <= 12) return s;
  return s.slice(0, 4) + '…' + s.slice(-4);
}

export function chainLabel(chain) {
  return CHAIN_LABEL[chain] || chain;
}

export function formatTime(ms) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(ms));
  function pick(type) {
    const part = parts.find(function (p) { return p.type === type; });
    return part ? part.value : '';
  }
  return pick('day') + ' ' + pick('month') + ' ' + pick('hour') + ':' + pick('minute') + ' IST';
}

export function formatUsd(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '$0';
  const digits = Math.abs(v) >= 100 || v === 0 ? 0 : 2;
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

export function formatSupply(raw, decimals) {
  if (typeof raw !== 'string' || !/^(0|[1-9]\d*)$/.test(raw)) return String(raw || '0');
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return raw + ' (raw units)';
  const padded = raw.padStart(decimals + 1, '0');
  const whole = padded.slice(0, padded.length - decimals);
  const frac = padded.slice(padded.length - decimals).replace(/0+$/, '').slice(0, 6);
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return frac ? withCommas + '.' + frac : withCommas;
}

export function signedPercent(before, after) {
  if (typeof before !== 'number' || typeof after !== 'number' || !(before > 0)) return '';
  const pct = Math.round(((after - before) / before) * 100);
  return percentWords(pct, before !== after);
}

export function rawPercent(beforeRaw, afterRaw) {
  try {
    const a = BigInt(beforeRaw);
    const b = BigInt(afterRaw);
    if (a <= 0n) return '';
    const pct = Number(((b - a) * 100n) / a);
    if (!Number.isFinite(pct)) return '';
    return percentWords(pct, a !== b);
  } catch (e) {
    return '';
  }
}

function percentWords(pct, changed) {
  if (pct < 0) return ' (−' + Math.abs(pct) + '%)';
  if (pct > 0) return ' (+' + pct + '%)';
  if (changed) return ' (under 1%)';
  return '';
}

export function footer(settings) {
  const minutes = (settings || SETTINGS).checkIntervalMinutes;
  return 'Watchtower checks about every ' + minutes + ' minutes and can miss changes between checks. It is not realtime. No message does not mean nothing changed. Not financial advice. BluntX never asks for keys or seed phrases.';
}

export function scannerUrl(entry, settings) {
  const origin = (settings || SETTINGS).scannerOrigin;
  if (!entry) return origin + '/scanner/';
  return origin + '/scanner/#' + entry.chain + ':' + entry.address;
}

export function severityWord(severity) {
  if (severity === 'high') return 'High';
  if (severity === 'medium') return 'Medium';
  return 'Low';
}

export function between(fromMs, toMs) {
  if (fromMs == null) return 'at ' + formatTime(toMs);
  return 'between ' + formatTime(fromMs) + ' and ' + formatTime(toMs);
}
