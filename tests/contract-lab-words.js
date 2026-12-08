/* Banned words for Contract Lab copy.
   Our sentences must not say safe, buy, sell, gem, or moon.
   Source lines are quotes of the contract, so they are not scanned.
   The name filter in analyze.js lists those words on purpose, so that file is not scanned as copy.
   Run: node tests/contract-lab-words.js
*/
'use strict';
const fs = require('fs');
const path = require('path');
const lab = require('../contract-lab/analyze.js');

const root = path.join(__dirname, '..');
const BANNED = ['safe', 'buy', 'sell', 'gem', 'moon'];
const MARKS = ['\u2713', '\u2714', '\u2705'];
const COPY = [
  'contract-lab/index.html',
  'contract-lab/contract-lab.js',
  'contract-lab/contract-lab.css',
  'contract-lab/config.js',
  'contract-lab/chains.js',
  'contract-lab-worker/src/index.js'
];

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}

function hits(text) {
  const found = [];
  BANNED.forEach(function (word) {
    const re = new RegExp('\\b' + word + '\\b', 'i');
    if (re.test(text)) found.push(word);
  });
  MARKS.forEach(function (mark) {
    if (text.indexOf(mark) >= 0) found.push(mark);
  });
  return found;
}

console.log('contract lab words');

function visibleHtml(html) {
  const bits = [];
  const attr = /(?:content|placeholder|alt|aria-label|title)="([^"]*)"/gi;
  let m;
  while ((m = attr.exec(html))) bits.push(m[1]);
  bits.push(html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' '));
  return bits.join('\n');
}

COPY.forEach(function (rel) {
  const raw = fs.readFileSync(path.join(root, rel), 'utf8');
  const text = rel.endsWith('.html') ? visibleHtml(raw) : raw;
  const found = hits(text);
  check(rel + ' has no banned words', found.length === 0, found.join(', '));
});

const configJs = fs.readFileSync(path.join(root, 'contract-lab/config.js'), 'utf8');
const workerUrl = (configJs.match(/WORKER_URL:\s*'([^']*)'/) || [])[1];
check('worker url is empty or a public workers.dev address', workerUrl === '' || /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(workerUrl || ''));
check('worker url has no key', !/apikey|secret|key=/i.test(workerUrl || ''));
const toml = fs.readFileSync(path.join(root, 'contract-lab-worker/wrangler.toml'), 'utf8');
check('wrangler has no secret value', !/api[_-]?key\s*=\s*["'][^"']+["']/i.test(toml) && toml.indexOf('ETHERSCAN_API_KEY =') < 0);

const pageJs = fs.readFileSync(path.join(root, 'contract-lab/contract-lab.js'), 'utf8');
check('page does not inject HTML', pageJs.indexOf('innerHTML') < 0 && pageJs.indexOf('insertAdjacentHTML') < 0 && pageJs.indexOf('document.write') < 0);

const html = fs.readFileSync(path.join(root, 'contract-lab/index.html'), 'utf8');
check('banner is on the page', html.indexOf('>Not an audit<') >= 0 && html.indexOf('Automated screening of published source. Not an audit.') >= 0);
check('off state is on the page', html.indexOf("Contract Lab isn't switched on yet") >= 0);
check('menu still says coming soon', html.indexOf('>Contract Lab<') >= 0 && html.indexOf('Coming soon') >= 0);

const dir = path.join(__dirname, 'fixtures', 'contract-lab');
fs.readdirSync(dir).filter(function (n) { return n.endsWith('.sol'); }).forEach(function (name) {
  const src = fs.readFileSync(path.join(dir, name), 'utf8');
  const report = lab.analyze({
    files: [{ name: name, content: src }],
    sourcePublished: true,
    contractName: 'Sample',
    compiler: 'v0.8.24+commit.e11b9ed9',
    proxy: '0'
  });
  const found = hits(lab.collectText(report));
  check(name + ' voice', found.length === 0, found.join(', ') + ' — ' + lab.collectText(report).slice(0, 240));
});

['0', '1', '2'].forEach(function (flag) {
  const report = lab.analyze({ sourceCode: '', sourcePublished: false, proxy: flag, abiStatus: 'not-verified' });
  const found = hits(lab.collectText(report));
  check('unpublished proxy ' + flag + ' voice', found.length === 0, found.join(', '));
});

const big = lab.analyze({ sourceTooLarge: true, sourcePublished: true, proxy: '1', implementation: '0x' + 'ab'.repeat(20) });
check('large source voice', hits(lab.collectText(big)).length === 0, hits(lab.collectText(big)).join(', '));

if (failed) { console.log('\n' + failed + ' failed'); process.exit(1); }
console.log('\nall checks passed');
