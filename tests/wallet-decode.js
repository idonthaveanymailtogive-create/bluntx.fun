/* Wallet Shield decoder fixtures. No network.
   The coding agent writes this file and does not run it.
   Tester: node tests/wallet-decode.js
*/
'use strict';
const D = require('../wallet-decode.js');

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}

const spender = '11'.repeat(20);
const unlimited = '0x095ea7b3' + '0'.repeat(24) + spender + 'f'.repeat(64);
const limited = '0x095ea7b3' + '0'.repeat(24) + spender + '0'.repeat(63) + '1';
const approveAll = '0xa22cb465' + '0'.repeat(24) + spender + '0'.repeat(63) + '1';
const increase = '0x39509351' + '0'.repeat(24) + spender + '0'.repeat(63) + '2';
const transfer = '0xa9059cbb' + '0'.repeat(24) + spender + '0'.repeat(63) + '3';
const unknown = '0xdeadbeef' + '0'.repeat(64);

console.log('— Wallet Shield decoder —');
const u = D.decodeCalldata(unlimited);
check('unlimited approve is read', u.ok && u.kind === 'approve' && u.unlimited === true);
check('unlimited approve is flagged', (u.flags || []).indexOf('Unlimited amount') >= 0);
check('limited approve is read', D.decodeCalldata(limited).kind === 'approve' && D.decodeCalldata(limited).unlimited === false);
check('setApprovalForAll is read', D.decodeCalldata(approveAll).kind === 'setApprovalForAll');
check('increaseAllowance is read', D.decodeCalldata(increase).kind === 'increaseAllowance');
check('transfer is read', D.decodeCalldata(transfer).kind === 'transfer');
check('unknown selector is unreadable', D.decodeCalldata(unknown).title === 'BluntX cannot read this request');
check('Permit typed data is read', D.decodeTyped({ primaryType: 'Permit', domain: { name: 'USD Coin' } }).kind === 'Permit');
check('Permit2 typed data is read', D.decodeTyped({ primaryType: 'PermitSingle', domain: { name: 'Permit2', verifyingContract: '0x000000000022D473030F116dDEE9F6B43aC78BA3' } }).kind === 'Permit2');
check('personal_sign stays unreadable', D.decodeRequest({ method: 'personal_sign', params: ['0x6869', '0x' + spender] }).title === 'BluntX cannot read this request');
check('empty paste is unreadable', D.decodeRequest('').ok === false);

if (failed) { console.log('\n' + failed + ' failed'); process.exit(1); }
console.log('\nall Wallet Shield decoder checks passed');
