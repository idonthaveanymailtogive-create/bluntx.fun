/* Contract Lab Worker: allowlist, cache, CORS, and no key in the reply.
   Run: node tests/contract-lab-worker.mjs
*/
import { createRequire } from 'module';
import {
  handleRequest,
  ALLOWED_CHAINS,
  LATER_CHAINS,
  etherscanUrl,
  cacheKeyUrl,
  mapUpstreamError,
  takeUpstream
} from '../contract-lab-worker/src/index.js';

const require = createRequire(import.meta.url);
const chains = require('../contract-lab/chains.js');

const KEY = 'etherscan-test-key-not-real';
let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}

function req(path, headers) {
  return new Request('https://worker.test' + path, { method: 'GET', headers: headers || {} });
}

function memoryCache() {
  const store = new Map();
  return {
    default: {
      async match(request) {
        return store.get(request.url) || undefined;
      },
      async put(request, response) {
        store.set(request.url, response.clone());
      }
    }
  };
}

function harness(fetchImpl, extra) {
  const calls = [];
  const buckets = new Map();
  const gate = { nextAt: 0 };
  let now = 1_700_000_000_000;
  const deps = {
    fetch: async function (url, init) {
      calls.push(String(url));
      if (fetchImpl) return fetchImpl(url, init, calls);
      return new Response(JSON.stringify({ status: '1', message: 'OK', result: [sampleRow()] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    },
    caches: memoryCache(),
    buckets: buckets,
    gate: gate,
    now: function () { return now; }
  };
  return {
    calls: calls,
    deps: Object.assign(deps, extra || {}),
    advance: function (ms) { now += ms; },
    env: { ETHERSCAN_API_KEY: KEY, ALLOWED_ORIGIN: 'https://bluntx.fun' }
  };
}

function sampleRow(over) {
  return Object.assign({
    SourceCode: 'contract Token { function ping() external {} }',
    ABI: '[]',
    ContractName: 'Token',
    CompilerVersion: 'v0.8.24+commit.e11b9ed9',
    Proxy: '0',
    Implementation: ''
  }, over || {});
}

async function bodyOf(res) {
  return JSON.parse(await res.text());
}

console.log('worker allowlist');

chains.enabled().forEach(function (c) {
  const got = ALLOWED_CHAINS[c.id];
  check('enabled ' + c.id + ' is allowed', !!got && got.chainId === c.chainId, JSON.stringify(got));
});
chains.list().filter(function (c) { return !c.enabled; }).forEach(function (c) {
  check('disabled ' + c.id + ' is not allowed', !ALLOWED_CHAINS[c.id] && LATER_CHAINS[c.id] && LATER_CHAINS[c.id].chainId === c.chainId);
});

{
  const url = etherscanUrl(8453, '0x' + 'ab'.repeat(20), KEY);
  const u = new URL(url);
  check('upstream is getsourcecode only', u.searchParams.get('module') === 'contract' && u.searchParams.get('action') === 'getsourcecode' && u.searchParams.get('chainid') === '8453');
  check('cache key has no secret', cacheKeyUrl('ethereum', '0x' + 'ab'.repeat(20)).indexOf(KEY) < 0 && cacheKeyUrl('ethereum', '0xabc').indexOf('apikey') < 0);
}

{
  const h = harness();
  const res = await handleRequest(req('/source?chain=ethereum&address=0x' + 'ab'.repeat(20), { Origin: 'https://bluntx.fun' }), h.env, h.deps);
  const body = await bodyOf(res);
  const packed = JSON.stringify(body);
  check('lookup status', res.status === 200 && body.ok && body.chain === 'ethereum' && body.sourcePublished === true, packed.slice(0, 180));
  check('reply has no key', packed.indexOf(KEY) < 0);
  check('one upstream call', h.calls.length === 1 && h.calls[0].indexOf('action=getsourcecode') >= 0 && h.calls[0].indexOf('module=contract') >= 0);
  check('cors for the site', res.headers.get('access-control-allow-origin') === 'https://bluntx.fun');
  const again = await handleRequest(req('/source?chain=ethereum&address=0x' + 'ab'.repeat(20), { Origin: 'https://bluntx.fun' }), h.env, h.deps);
  const againBody = await bodyOf(again);
  check('second view is cached', againBody.cached === true && h.calls.length === 1);
}

{
  const h = harness();
  const res = await handleRequest(req('/source?chain=bsc&address=0x' + 'ab'.repeat(20), { Origin: 'https://bluntx.fun' }), h.env, h.deps);
  const body = await bodyOf(res);
  check('bnb is refused', res.status === 400 && /not switched on/i.test(body.error) && h.calls.length === 0, body.error);
  const hyper = await handleRequest(req('/source?chain=hyperevm&address=0x' + 'ab'.repeat(20), { Origin: 'https://bluntx.fun' }), h.env, h.deps);
  check('hyperevm is refused', hyper.status === 400 && h.calls.length === 0);
}

{
  const h = harness();
  const res = await handleRequest(req('/source?chain=ethereum&address=0xnope', { Origin: 'https://bluntx.fun' }), h.env, h.deps);
  check('bad address', res.status === 400 && h.calls.length === 0);
  const other = await handleRequest(req('/account?module=proxy&action=eth_call', { Origin: 'https://bluntx.fun' }), h.env, h.deps);
  check('other paths are closed', other.status === 404 && h.calls.length === 0);
}

{
  const h = harness();
  const res = await handleRequest(req('/source?chain=ethereum&address=0x' + '11'.repeat(20), { Origin: 'https://evil.example' }), h.env, h.deps);
  check('other sites are refused', res.status === 403 && h.calls.length === 0);
  const bare = await handleRequest(req('/source?chain=ethereum&address=0x' + '11'.repeat(20)), h.env, h.deps);
  check('address-bar source call is refused', bare.status === 403 && h.calls.length === 0);
  const health = await handleRequest(req('/'), h.env, h.deps);
  const healthBody = await bodyOf(health);
  check('home answers without the key', health.status === 200 && healthBody.service === 'contract-lab' && JSON.stringify(healthBody).indexOf(KEY) < 0 && h.calls.length === 0);
}

{
  const h = harness();
  h.env = { ALLOWED_ORIGIN: 'https://bluntx.fun' };
  const res = await handleRequest(req('/source?chain=ethereum&address=0x' + '22'.repeat(20), { Origin: 'https://bluntx.fun' }), h.env, h.deps);
  const body = await bodyOf(res);
  check('missing key', res.status === 503 && /key is missing/i.test(body.error) && h.calls.length === 0, body.error);
}

{
  const h = harness(async function () {
    return new Response(JSON.stringify({ status: '0', message: 'NOTOK', result: 'Max rate limit reached' }), { status: 200 });
  });
  const res = await handleRequest(req('/source?chain=ethereum&address=0x' + '33'.repeat(20), { Origin: 'https://bluntx.fun' }), h.env, h.deps);
  const body = await bodyOf(res);
  check('rate message is plain', res.status === 502 && body.error === mapUpstreamError('Max rate limit reached') && body.error.indexOf(KEY) < 0, body.error);
}

{
  const h = harness();
  let last = 0;
  for (let i = 0; i < 8; i++) {
    const address = '0x' + (i + 1).toString(16).padStart(40, '0');
    const res = await handleRequest(req('/source?chain=ethereum&address=' + address, { Origin: 'https://bluntx.fun', 'CF-Connecting-IP': '203.0.113.9' }), h.env, h.deps);
    last = res.status;
    h.advance(500);
  }
  const blocked = await handleRequest(req('/source?chain=ethereum&address=0x' + '44'.repeat(20), { Origin: 'https://bluntx.fun', 'CF-Connecting-IP': '203.0.113.9' }), h.env, h.deps);
  check('eight new lookups then a pause', last === 200 && blocked.status === 429, 'last ' + last + ' blocked ' + blocked.status);
}

{
  const buckets = new Map();
  const gate = { nextAt: 0 };
  const first = takeUpstream(buckets, gate, '1.2.3.4', 1000);
  const fast = takeUpstream(buckets, gate, '1.2.3.4', 1000);
  check('gap under the free per-second cap', first.ok === true && fast.ok === false);
}

{
  const opt = new Request('https://worker.test/source', {
    method: 'OPTIONS',
    headers: { Origin: 'https://bluntx.fun', 'Access-Control-Request-Method': 'GET' }
  });
  const h = harness();
  const res = await handleRequest(opt, h.env, h.deps);
  check('preflight', res.status === 204 && res.headers.get('access-control-allow-origin') === 'https://bluntx.fun' && h.calls.length === 0);
}

if (failed) { console.log('\n' + failed + ' failed'); process.exit(1); }
console.log('\nall checks passed');
