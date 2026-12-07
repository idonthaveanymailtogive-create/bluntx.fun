/* Turn watchlist.json into a clean list. Pure: no network, no files. */

import { SETTINGS } from './settings.js';
import { clean } from './text.js';

const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;
const CHAINS = { solana: 1, ethereum: 1, base: 1 };

export function keyOf(entry) {
  const address = entry.chain === 'solana' ? entry.address : entry.address.toLowerCase();
  return entry.chain + ':' + address;
}

export function parseEntry(item) {
  if (!item || typeof item !== 'object') return null;
  const chain = String(item.chain || '').trim().toLowerCase();
  if (!CHAINS[chain]) return null;
  const address = String(item.address || '').trim();
  if (chain === 'solana' && !SOL.test(address)) return null;
  if (chain !== 'solana' && !EVM.test(address)) return null;
  const name = clean(item.name, SETTINGS.maxNameLength);
  if (!name) return null;
  return { chain: chain, address: address, name: name };
}

export function validateWatchlist(input, settings) {
  const max = (settings || SETTINGS).maxWatchlist;
  const raw = Array.isArray(input) ? input : [];
  const entries = [];
  const seen = new Set();
  let skipped = 0;
  for (let i = 0; i < raw.length; i++) {
    const parsed = parseEntry(raw[i]);
    if (!parsed) { skipped++; continue; }
    const key = keyOf(parsed);
    if (seen.has(key) || entries.length >= max) { skipped++; continue; }
    seen.add(key);
    entries.push(parsed);
  }
  const truncated = raw.length > max;
  const issueKey = (skipped || truncated) ? (entries.length + ':' + skipped + ':' + raw.length) : '';
  return { entries: entries, skipped: skipped, truncated: truncated, issueKey: issueKey };
}
