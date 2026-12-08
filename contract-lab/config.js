/* Contract Lab lookup address.
   Leave WORKER_URL as an empty string until the Cloudflare Worker exists.
   The page then says Contract Lab isn't switched on yet.
   Paste the Worker origin only, for example:
   https://bluntx-contract-lab.your-name.workers.dev
   No API key goes in this file. The key stays in the Worker secret. */
(function (root) {
  'use strict';
  root.BluntXContractLabConfig = {
    WORKER_URL: 'https://bluntx-contract-lab.bluntxfun.workers.dev'
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
