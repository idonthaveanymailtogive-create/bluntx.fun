/* One cron run: read one snapshot, fetch, compare, send, write one snapshot. */

import { SETTINGS } from './settings.js';
import { validateWatchlist } from './watchlist.js';
import { fetchFacts } from './fetchers.js';
import { decide, noteSent } from './rules.js';
import { sendAlerts } from './telegram.js';

export const SNAPSHOT_KEY = 'snapshot';

export async function runWatchtower(options) {
  const kv = options.kv;
  if (!kv || typeof kv.get !== 'function' || typeof kv.put !== 'function') {
    console.error('watchtower: KV binding SNAPSHOT is missing');
    return { wrote: false };
  }
  const validated = validateWatchlist(options.watchlist, SETTINGS);
  let prev = null;
  let raw = null;
  try {
    raw = await kv.get(SNAPSHOT_KEY);
  } catch (e) {
    console.error('watchtower: could not read the snapshot, so this run was skipped');
    return { wrote: false };
  }
  if (raw) {
    try { prev = JSON.parse(raw); }
    catch (e) {
      console.error('watchtower: snapshot could not be read, so it was not overwritten');
      return { wrote: false };
    }
    if (!prev || prev.version !== 1) {
      console.error('watchtower: snapshot version was not recognised, so it was not overwritten');
      return { wrote: false };
    }
  }
  const facts = await fetchFacts(validated.entries, options.fetchFn);
  const decision = decide({
    prev: prev,
    validated: validated,
    facts: facts,
    now: options.now,
    settings: SETTINGS
  });
  const results = await sendAlerts({
    env: options.env || {},
    alerts: decision.alerts,
    fetchFn: options.fetchFn,
    sleep: options.sleep
  });
  const snapshot = noteSent(decision.snapshot, results.sent, options.now);
  await kv.put(SNAPSHOT_KEY, JSON.stringify(snapshot));
  console.log('watchtower: checked ' + validated.entries.length + ', alerts ' + decision.alerts.length + ', sent ' + results.sent.length);
  return { wrote: true, sent: results.sent.length, alerts: decision.alerts.length };
}
