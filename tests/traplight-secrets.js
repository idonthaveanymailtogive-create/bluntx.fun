/* Traplight secret-paste guard. Made-up values only. Does not call the network.
   The coding agent writes this file and does not run it.
   Tester: node tests/traplight-secrets.js
*/
'use strict';
const secrets = require('../traplight-secrets.js');
require('../traplight-bip39.js');

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}

const seed12 = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const seed24 = seed12 + ' ' + seed12;
const hexKey = '0x' + 'ab'.repeat(32);
const hexBare = 'cd'.repeat(32);
const sol = '1'.repeat(88);
const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

console.log('— Traplight secret paste —');
check('12-word seed is detected', !!(secrets.detectSecret(seed12) && secrets.detectSecret(seed12).kind === 'seed'));
check('24-word seed is detected', !!(secrets.detectSecret(seed24) && secrets.detectSecret(seed24).kind === 'seed'));
check('0x private key is detected', !!(secrets.detectSecret(hexKey) && secrets.detectSecret(hexKey).kind === 'hex-key'));
check('bare 64-char hex key is detected', !!(secrets.detectSecret(hexBare) && secrets.detectSecret(hexBare).kind === 'hex-key'));
check('Solana base58 secret is detected', !!(secrets.detectSecret(sol) && secrets.detectSecret(sol).kind === 'solana-key'));
check('Solana mint is not treated as a secret', secrets.detectSecret(mint) == null);
check('ordinary phishing text is not a secret', secrets.detectSecret('URGENT: confirm your password at http://bit.ly/x') == null);
check('warning text does not repeat a seed', String((secrets.detectSecret(seed12) || {}).message || '').indexOf('abandon') < 0);

if (failed) { console.log('\n' + failed + ' failed'); process.exit(1); }
console.log('\nall Traplight secret checks passed');
