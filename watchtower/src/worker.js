/* Cloudflare Worker entry. Cron only. Visiting the worker URL does not run a check. */

import watchlist from '../watchlist.json' with { type: 'json' };
import { runWatchtower } from './run.js';
import { safeError } from './telegram.js';

const PAGE = [
  'BluntX Watchtower',
  'This address does not run a check. Checks run on a timer, about every 15 minutes.',
  'It is not realtime. Not financial advice. BluntX never asks for keys or seed phrases.'
].join('\n');

export default {
  async scheduled(_event, env) {
    try {
      await runWatchtower({
        env: env,
        now: Date.now(),
        fetchFn: function (url, opts) { return fetch(url, opts); },
        watchlist: watchlist,
        kv: env && env.SNAPSHOT,
        sleep: function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
      });
    } catch (e) {
      console.error('watchtower run failed: ' + safeError(e, env && env.TELEGRAM_BOT_TOKEN));
    }
  },
  async fetch() {
    return new Response(PAGE, {
      status: 200,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store'
      }
    });
  }
};
