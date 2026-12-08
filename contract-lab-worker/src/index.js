/* BluntX Contract Lab lookup.
   One read-only Etherscan V2 call: contract.getsourcecode.
   The API key is env.ETHERSCAN_API_KEY (a Worker secret). It is never returned.
   Phone setup can paste this file into the Cloudflare editor.
   Defaults apply when wrangler vars are not set. */

export const ALLOWED_CHAINS = {
  ethereum: { chainId: 1, name: 'Ethereum', explorerHost: 'etherscan.io' }
};

/* Not accepted yet. To add one: copy it into ALLOWED_CHAINS and set enabled: true
   in contract-lab/chains.js. Check the plan on that chain first.
   Base is 8453 (coming soon: the free key does not cover it). BNB Chain is 56. HyperEVM is 999. */
export const LATER_CHAINS = {
  base: { chainId: 8453, name: 'Base', explorerHost: 'basescan.org' },
  bsc: { chainId: 56, name: 'BNB Chain', explorerHost: 'bscscan.com' },
  hyperevm: { chainId: 999, name: 'HyperEVM', explorerHost: 'hyperevmscan.io' }
};

const ETHERSCAN = 'https://api.etherscan.io/v2/api';
const UPSTREAM_LIMIT = 8;
const UPSTREAM_WINDOW_MS = 60_000;
const MIN_GAP_MS = 400;
const MAX_SOURCE = 800_000;
const DEFAULT_ORIGIN = 'https://bluntx.fun';
const DEFAULT_CACHE_SECONDS = 21_600;
const DEFAULT_NEGATIVE_SECONDS = 600;

const liveBuckets = new Map();
const liveGate = { nextAt: 0 };

export function cacheKeyUrl(chain, address) {
  return 'https://bluntx.fun/contract-lab-cache/v1/' + chain + '/' + address;
}

export function etherscanUrl(chainId, address, apiKey) {
  const u = new URL(ETHERSCAN);
  u.searchParams.set('chainid', String(chainId));
  u.searchParams.set('module', 'contract');
  u.searchParams.set('action', 'getsourcecode');
  u.searchParams.set('address', address);
  u.searchParams.set('apikey', apiKey);
  return u.toString();
}

export function mapUpstreamError(raw) {
  const s = String(raw || '').toLowerCase();
  if (s.includes('rate limit') || s.includes('max rate')) {
    return 'The source service is busy. Wait a minute and try again.';
  }
  if (s.includes('invalid api') || (s.includes('api key') && (s.includes('missing') || s.includes('invalid')))) {
    return 'The lookup service rejected its key. The key is set in Cloudflare, not on the page.';
  }
  if (s.includes('paid') || s.includes('plan') || s.includes('free api') || s.includes('not supported')) {
    return 'The source service refused this chain on the current plan.';
  }
  return 'The source service did not return source.';
}

export function takeUpstream(buckets, gate, ip, now) {
  if (buckets.size > 500) buckets.clear();
  if (now < gate.nextAt) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((gate.nextAt - now) / 1000)) };
  }
  let b = buckets.get(ip);
  if (!b || now - b.start >= UPSTREAM_WINDOW_MS) b = { start: now, count: 0 };
  if (b.count >= UPSTREAM_LIMIT) {
    const retry = Math.ceil((b.start + UPSTREAM_WINDOW_MS - now) / 1000);
    return { ok: false, retryAfter: Math.max(1, retry) };
  }
  b.count += 1;
  buckets.set(ip, b);
  gate.nextAt = now + MIN_GAP_MS;
  return { ok: true };
}

function clip(s, n) {
  s = String(s || '').replace(/[\u0000-\u001f]/g, '').trim();
  if (s.length > n) s = s.slice(0, n);
  return s;
}

function scrub(value, key) {
  if (!key) return value;
  return String(value).split(key).join('');
}

function allowedOrigin(env) {
  const raw = String((env && env.ALLOWED_ORIGIN) || DEFAULT_ORIGIN).trim();
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return DEFAULT_ORIGIN;
    return u.origin;
  } catch (e) {
    return DEFAULT_ORIGIN;
  }
}

function corsHeaders(origin, allow) {
  if (!allow) return { 'Vary': 'Origin' };
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function json(status, body, allow, extra) {
  const headers = Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }, corsHeaders(null, allow), extra || {});
  return new Response(JSON.stringify(body), { status: status, headers: headers });
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
}

function parseLookup(url) {
  const chain = String(url.searchParams.get('chain') || '').toLowerCase().trim();
  const address = String(url.searchParams.get('address') || url.searchParams.get('a') || '').trim();
  if (!chain || chain.length > 32) return { error: 'Choose Ethereum.' };
  if (!ALLOWED_CHAINS[chain]) {
    if (chain === 'base') return { error: 'Base is coming soon. Only Ethereum is switched on for now.' };
    if (LATER_CHAINS[chain]) return { error: 'That chain is not switched on.' };
    return { error: 'Choose Ethereum.' };
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return { error: 'That does not look like a contract address. It should start with 0x and have 40 hex characters after it.' };
  }
  return { chain: chain, address: address.toLowerCase(), spec: ALLOWED_CHAINS[chain] };
}

function interpret(data) {
  if (!data || typeof data !== 'object') return { error: 'The source service did not return source.' };
  const status = String(data.status || '');
  const message = String(data.message || '');
  if (status === '0' || message.toLowerCase() === 'notok') {
    const raw = typeof data.result === 'string' ? data.result : message;
    return { error: mapUpstreamError(raw) };
  }
  const row = Array.isArray(data.result) ? data.result[0] : null;
  if (!row || typeof row !== 'object') return { error: 'The source service did not return source.' };
  const abi = String(row.ABI || '');
  let source = String(row.SourceCode || '');
  const published = source.trim().length > 0 && abi !== 'Contract source code not verified';
  const proxy = row.Proxy === '1' || row.Proxy === '2' ? String(row.Proxy) : '0';
  const impl = /^0x[0-9a-fA-F]{40}$/.test(String(row.Implementation || '').trim())
    ? String(row.Implementation).trim().toLowerCase()
    : '';
  let tooLarge = false;
  if (source.length > MAX_SOURCE) {
    source = '';
    tooLarge = true;
  }
  return {
    sourcePublished: published && !tooLarge,
    sourceTooLarge: tooLarge,
    sourceCode: published ? source : '',
    contractName: clip(row.ContractName, 120),
    compiler: clip(row.CompilerVersion, 80),
    proxy: proxy,
    implementation: impl
  };
}

export async function handleRequest(request, env, deps) {
  env = env || {};
  deps = deps || {};
  const fetchImpl = deps.fetch || fetch;
  const cachesImpl = deps.caches || (typeof caches !== 'undefined' ? caches : null);
  const nowFn = deps.now || Date.now;
  const buckets = deps.buckets || liveBuckets;
  const gate = deps.gate || liveGate;
  const allow = allowedOrigin(env);
  const origin = request.headers.get('Origin');
  const originOk = !origin || origin === allow;

  if (request.method === 'OPTIONS') {
    if (origin && origin !== allow) return json(403, { ok: false, error: 'This lookup only answers the BluntX site.' }, null);
    return new Response(null, { status: 204, headers: corsHeaders(origin, origin === allow ? allow : null) });
  }
  if (request.method !== 'GET') {
    return json(405, { ok: false, error: 'This lookup only answers GET.' }, originOk ? allow : null);
  }

  let url;
  try { url = new URL(request.url); } catch (e) {
    return json(400, { ok: false, error: 'The lookup link was not readable.' }, originOk ? allow : null);
  }
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (path === '/') {
    return json(200, {
      ok: true,
      service: 'contract-lab',
      chains: Object.keys(ALLOWED_CHAINS)
    }, originOk ? allow : null);
  }

  if (path !== '/source') {
    return json(404, { ok: false, error: 'This lookup path is not available.' }, originOk ? allow : null);
  }

  /* /source is for the page on bluntx.fun. A bare browser visit has no Origin and is refused. */
  if (origin !== allow) {
    return json(403, { ok: false, error: 'This lookup only answers the BluntX site.' }, null);
  }

  const lookup = parseLookup(url);
  if (lookup.error) return json(400, { ok: false, error: lookup.error }, allow);

  const keyUrl = cacheKeyUrl(lookup.chain, lookup.address);
  const cache = cachesImpl && cachesImpl.default;
  if (cache) {
    try {
      const hit = await cache.match(new Request(keyUrl));
      if (hit) {
        const data = await hit.json();
        data.cached = true;
        return json(200, data, allow);
      }
    } catch (e) { /* miss, ask upstream */ }
  }

  const apiKey = String(env.ETHERSCAN_API_KEY || '').trim();
  if (!apiKey) {
    return json(503, { ok: false, error: 'The lookup service is not finished yet. Its key is missing.' }, allow);
  }

  const now = nowFn();
  const slot = takeUpstream(buckets, gate, clientIp(request), now);
  if (!slot.ok) {
    return json(429, { ok: false, error: 'Too many new lookups. Wait a minute and try again.' }, allow);
  }

  const upstream = etherscanUrl(lookup.spec.chainId, lookup.address, apiKey);
  let res;
  try {
    res = await fetchImpl(upstream, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cf: { cacheTtl: 0, cacheEverything: false }
    });
  } catch (e) {
    return json(502, { ok: false, error: 'The source service did not answer.' }, allow);
  }
  if (!res || !res.ok) {
    return json(502, { ok: false, error: 'The source service did not answer.' }, allow);
  }

  let data;
  try { data = await res.json(); } catch (e) {
    return json(502, { ok: false, error: 'The source service did not return source.' }, allow);
  }

  const read = interpret(data);
  if (read.error) return json(502, { ok: false, error: read.error }, allow);

  if (read.sourceCode && read.sourceCode.includes(apiKey)) {
    read.sourceCode = scrub(read.sourceCode, apiKey);
  }

  const positive = read.sourcePublished && !read.sourceTooLarge;
  const ttl = positive
    ? Number(env.CACHE_SECONDS || DEFAULT_CACHE_SECONDS)
    : Number(env.NEGATIVE_CACHE_SECONDS || DEFAULT_NEGATIVE_SECONDS);
  const body = {
    ok: true,
    chain: lookup.chain,
    chainId: lookup.spec.chainId,
    chainName: lookup.spec.name,
    address: lookup.address,
    contractName: read.contractName,
    compiler: read.compiler,
    proxy: read.proxy,
    implementation: read.implementation,
    sourcePublished: read.sourcePublished,
    sourceTooLarge: read.sourceTooLarge,
    sourceCode: read.sourceCode,
    fetchedAt: new Date(now).toISOString(),
    cached: false,
    explorerUrl: 'https://' + lookup.spec.explorerHost + '/address/' + lookup.address + '#code'
  };

  const packed = JSON.stringify(body);
  if (packed.includes(apiKey)) {
    return json(502, { ok: false, error: 'The lookup stopped because the reply was not clean.' }, allow);
  }

  if (cache && Number.isFinite(ttl) && ttl > 0) {
    try {
      const stored = new Response(packed, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=' + String(Math.floor(ttl))
        }
      });
      await cache.put(new Request(keyUrl), stored);
    } catch (e) { /* serving still works if the cache does not */ }
  }

  return json(200, body, allow);
}

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, env, {});
  }
};
