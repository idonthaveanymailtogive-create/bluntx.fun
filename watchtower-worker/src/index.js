/* Wrangler entry. Bundles watchlist.json.
   The Cloudflare dashboard quick editor cannot join these files.
   Use Wrangler, or connect this folder from the Cloudflare dashboard.
   See README. The bot token is not in this file. */

import bundledWatchlist from '../watchlist.json' with { type: 'json' };
import { runOnce } from './run.js';

export default {
  async fetch() {
    return new Response(JSON.stringify({
      ok: true,
      service: 'bluntx-watchtower',
      note: 'Checks run on a 15-minute schedule. This page does not list tokens or send alerts.'
    }), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store'
      }
    });
  },
  async scheduled(_event, env) {
    try {
      await runOnce({ env, bundledWatchlist, now: Date.now() });
    } catch {
      console.log('watchtower run failed');
    }
  }
};
