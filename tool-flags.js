/* Same-origin per-tool off-switch. Set a tool to false to disable that page independently.
   This file is served from bluntx.fun only. It holds no secrets. */
(function (root) {
  'use strict';
  var FLAGS = {
    'token-checker': true,
    traplight: true,
    markets: true,
    'wallet-shield': true,
    'contract-lab': true
  };
  root.BluntXToolFlags = FLAGS;
  if (typeof module !== 'undefined' && module.exports) module.exports = FLAGS;
})(typeof window !== 'undefined' ? window : globalThis);
