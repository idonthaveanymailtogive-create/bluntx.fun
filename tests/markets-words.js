/* Scan the Markets page for investment-advice wording.
   Run: node tests/markets-words.js

   Reads the Markets page, its check script, its stylesheet, and
   tools/markets/guide.html, status.html and suggestions.html.
   HTML tags are removed first, so an attribute
   such as target="_blank" is not treated as copy. The CSS viewport token
   safe-area is removed before the scan. The word list lives in this file.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FILES = [
  'markets/index.html',
  'markets/markets.js',
  'markets/markets-checks.js',
  'markets/markets.css',
  'tools/markets/guide.html',
  'tools/markets/status.html',
  'tools/markets/suggestions.html'
];

const BANNED = [
  { label: 'buy', re: /\bbuy\b/i },
  { label: 'sell', re: /\bsell\b/i },
  { label: 'hold', re: /\bhold\b/i },
  { label: 'holding', re: /\bholding\b/i },
  { label: 'entry', re: /\bentry\b/i },
  { label: 'enter', re: /\benter\b/i },
  { label: 'exit', re: /\bexit\b/i },
  { label: 'target', re: /\btarget\b/i },
  { label: 'gem', re: /\bgem\b/i },
  { label: 'gems', re: /\bgems\b/i },
  { label: 'moon', re: /\bmoon\b/i },
  { label: 'moons', re: /\bmoons\b/i },
  { label: 'moonshot', re: /\bmoonshot\b/i },
  { label: 'mooning', re: /\bmooning\b/i },
  { label: 'ape', re: /\bape\b/i },
  { label: 'aping', re: /\baping\b/i },
  { label: 'lambo', re: /\blambo\b/i },
  { label: 'bullish', re: /\bbullish\b/i },
  { label: 'bearish', re: /\bbearish\b/i },
  { label: 'shill', re: /\bshill\b/i },
  { label: 'guaranteed', re: /\bguaranteed\b/i },
  { label: 'guarantee', re: /\bguarantee\b/i },
  { label: 'safe', re: /\bsafe\b/i },
  { label: 'audited', re: /\baudited\b/i },
  { label: 'verified', re: /\bverified\b/i },
  { label: '100x', re: /\b100x\b/i },
  { label: '1000x', re: /\b1000x\b/i },
  { label: '10x', re: /\b10x\b/i },
  { label: 'green tick', re: /green tick/i },
  { label: 'checkmark', re: /checkmark/i }
];

const TICKS = /[✓✔✅☑]/;
const REQUIRED = [
  'How far to trust these numbers',
  'Risks to look into',
  'Not financial advice',
  'BluntX never asks for keys',
  'Stale, refresh',
  'Beta, last updated 7 December 2026',
  'Data from DexScreener, fetched',
  'What this can mean',
  'What this does not mean',
  '24h buys / sells',
  'Unable to assess',
  'Guide',
  'realisable'
];

function prepareLine(line) {
  return line.replace(/safe-area/g, ' ');
}

function htmlText(src) {
  return src.replace(/<[^>]*>/g, ' ');
}

function scan(text) {
  const hits = [];
  text.split(/\n/).forEach(function (line, i) {
    const prepared = prepareLine(line);
    BANNED.forEach(function (item) {
      if (item.re.test(prepared)) hits.push((i + 1) + ' ' + item.label);
    });
    if (TICKS.test(prepared)) hits.push((i + 1) + ' tick mark');
  });
  return hits;
}

function scanFile(rel) {
  const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const text = rel.endsWith('.html') ? htmlText(raw) : raw;
  return scan(text).map(function (hit) { return rel + ':' + hit; });
}

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}

console.log('— wording fixtures —');
check('buy is caught', scan('please buy this').length === 1);
check('buys is allowed', scan('24h buys / sells').length === 0);
check('sells is allowed', scan('sells count').length === 0);
check('safe-area is allowed', scan('env(safe-area-inset-bottom)').length === 0);
check('the word safe is caught', scan('this is safe').length === 1);
check('a blank target attribute is not copy', scan(htmlText('<a target="_blank" rel="noopener noreferrer">DexScreener</a>')).length === 0);
check('a tick mark is caught', scan('done ✓').length === 1);

console.log('— Markets page —');
const hits = [];
let combined = '';
FILES.forEach(function (rel) {
  const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  combined += (rel.endsWith('.html') ? htmlText(raw) : raw) + '\n';
  scanFile(rel).forEach(function (hit) { hits.push(hit); });
});
check('no banned wording', hits.length === 0, hits.join(' | '));
REQUIRED.forEach(function (phrase) {
  check('has “' + phrase + '”', combined.indexOf(phrase) >= 0);
});

if (failed) {
  console.log(failed + ' failed');
  process.exit(1);
}
console.log('markets wording check passed');
