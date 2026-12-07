/* BluntX Watchtower Step 1.
   Thresholds live here so a later edit does not have to hunt through the rules.
   This file has no tokens, keys, or account ids. */

export const SETTINGS = {
  maxTokens: 20,
  checkIntervalMinutes: 15,
  cooldownMs: 6 * 60 * 60 * 1000,
  failuresBeforeCouldntCheck: 2,
  maxSubrequests: 48,
  maxResponseChars: 120000,
  maxPoolsStored: 30,
  maxPoolsInAlert: 8,
  scannerBase: 'https://bluntx.fun/scanner/#',
  timeZone: 'Asia/Kolkata',
  timeZoneLabel: 'IST',
  chains: ['solana', 'base', 'ethereum'],

  // Liquidity is the sum of every pool. Alert when that sum falls by half or more.
  // Pools moving between each other do not alert if the sum holds up.
  liquidityDropRatio: 0.5,
  // 80% or more, or little money left, is high. A smaller drop past 50% is medium.
  liquidityHighDropRatio: 0.8,
  liquidityHighIfRemainingUsd: 1000,
  // Ignore a drop when the previous sum was only dust.
  minPreviousLiquidityUsd: 1000,
  // Pool lines in the message. The sum still uses every pool, including ones not listed.
  poolMoveMinUsd: 100,
  poolMoveMinRatio: 0.1,

  // Ignore supply wiggles smaller than 0.1%. A rise of 5% or more is high.
  supplyMinChangeRatio: 0.001,
  supplyHighIncreaseRatio: 0.05
};

export const SOURCES = {
  dexscreenerPairs: 'https://api.dexscreener.com/token-pairs/v1/',
  solanaRpc: 'https://solana-rpc.publicnode.com',
  evmRpc: {
    ethereum: 'https://ethereum-rpc.publicnode.com',
    base: 'https://base-rpc.publicnode.com'
  },
  goplus: 'https://api.gopluslabs.io/api/v1/token_security/',
  goplusChainId: { ethereum: '1', base: '8453' }
};

export const CHAIN_LABEL = { solana: 'Solana', base: 'Base', ethereum: 'Ethereum' };
