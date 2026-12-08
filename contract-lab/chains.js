/* Chains Contract Lab can name.
   enabled: true  → shown on the page and accepted by the Worker.
   enabled: false → listed so a later chain is a small change.
   comingSoon: true → shown on the page as "coming soon" and cannot be chosen.
   Base is off for now: the free Etherscan key covers Ethereum only.
   Later chains:
   set enabled to true here, and add the same id to ALLOWED_CHAINS
   in contract-lab-worker/src/index.js.

   chainId is the Etherscan V2 chainid.
   Etherscan documents source and ABI as available on every chain
   on the free plan. Its chain table still marks some chains as paid
   for other endpoints (Base for those other calls, BNB Chain, HyperEVM).
   This tool only requests source. Leave a chain off until a real lookup works.

   explorerHost is the human block-explorer site, not the API host.
   Confirm the host before enabling a chain that is off. */
(function (root) {
  'use strict';

  var CHAINS = {
    ethereum: {
      id: 'ethereum',
      name: 'Ethereum',
      chainId: 1,
      enabled: true,
      explorerHost: 'etherscan.io',
      source: 'etherscan'
    },
    base: {
      id: 'base',
      name: 'Base',
      chainId: 8453,
      enabled: false,
      comingSoon: true,
      explorerHost: 'basescan.org',
      source: 'etherscan'
    },
    bsc: {
      id: 'bsc',
      name: 'BNB Chain',
      chainId: 56,
      enabled: false,
      explorerHost: 'bscscan.com',
      source: 'etherscan'
    },
    hyperevm: {
      id: 'hyperevm',
      name: 'HyperEVM',
      chainId: 999,
      enabled: false,
      explorerHost: 'hyperevmscan.io',
      source: 'etherscan'
    }
  };

  function list() {
    return Object.keys(CHAINS).map(function (id) { return CHAINS[id]; });
  }

  function get(id) {
    if (!id) return null;
    return CHAINS[String(id).toLowerCase()] || null;
  }

  function enabled() {
    return list().filter(function (c) { return c.enabled; });
  }

  function comingSoon() {
    return list().filter(function (c) { return !c.enabled && c.comingSoon; });
  }

  /* Address page on the human explorer. Hosts come only from this file. */
  function explorerUrl(id, address) {
    var chain = get(id);
    if (!chain || !chain.explorerHost) return '';
    if (!/^0x[0-9a-fA-F]{40}$/.test(address || '')) return '';
    return 'https://' + chain.explorerHost + '/address/' + address + '#code';
  }

  var API = {
    CHAINS: CHAINS,
    list: list,
    get: get,
    enabled: enabled,
    comingSoon: comingSoon,
    explorerUrl: explorerUrl
  };

  root.BluntXContractLabChains = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
