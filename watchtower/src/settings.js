/* Watchtower Step 1 thresholds. Edit the numbers here. Nothing else should hard-code them. */

export const SETTINGS = {
  /* Alert when total liquidity across every pool is at most half the last reading. */
  liquidityDropFraction: 0.5,
  /* Ignore a fall that starts below $1, so a few cents of rounding is not an alert. */
  minPreviousLiquidityUsd: 1,
  /* A pool is "moved" when its own liquidity changes by at least this many dollars. */
  poolMoveUsd: 1,
  maxPoolsMentioned: 8,
  maxPoolsStored: 200,
  /* Couldn't-check is sent only after this many failed runs in a row. */
  consecutiveFailures: 2,
  /* Quiet period after a message is actually sent. One per token per change type. */
  cooldownMs: 6 * 60 * 60 * 1000,
  checkIntervalMinutes: 15,
  maxWatchlist: 20,
  maxNameLength: 32,
  scannerOrigin: 'https://bluntx.fun',
  severities: {
    liquidityFell: 'high',
    supplyIncreased: 'high',
    supplyDecreased: 'medium',
    controlRevoked: 'low',
    controlTransferred: 'high',
    controlGranted: 'high',
    controlReclaimable: 'high',
    controlReclaimCleared: 'low',
    couldntCheck: 'medium',
    firstSnapshot: 'low',
    watchlist: 'low'
  }
};

export const SOLANA_RPCS = [
  'https://public.rpc.solanavibestation.com',
  'https://solana-rpc.publicnode.com',
  'https://solana.api.pocket.network',
  'https://api.mainnet-beta.solana.com'
];

export const EVM_RPCS = {
  ethereum: 'https://ethereum-rpc.publicnode.com',
  base: 'https://base-rpc.publicnode.com'
};

export const GOPLUS_CHAIN = { ethereum: '1', base: '8453' };

export const CHAIN_LABEL = { solana: 'Solana', ethereum: 'Ethereum', base: 'Base' };

export const DEX_PAIRS = 'https://api.dexscreener.com/token-pairs/v1/';
export const GOPLUS_SECURITY = 'https://api.gopluslabs.io/api/v1/token_security/';

/* totalSupply() and decimals() selectors. */
export const TOTAL_SUPPLY_DATA = '0x18160ddd';
export const DECIMALS_DATA = '0x313ce567';

export const ALLOWED_HOSTS = [
  'api.dexscreener.com',
  'public.rpc.solanavibestation.com',
  'solana-rpc.publicnode.com',
  'solana.api.pocket.network',
  'api.mainnet-beta.solana.com',
  'ethereum-rpc.publicnode.com',
  'base-rpc.publicnode.com',
  'api.gopluslabs.io'
];
