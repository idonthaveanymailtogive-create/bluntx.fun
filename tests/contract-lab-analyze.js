/* Contract Lab source rules. Sample contracts, no network.
   Run: node tests/contract-lab-analyze.js
*/
'use strict';
const fs = require('fs');
const path = require('path');
const lab = require('../contract-lab/analyze.js');

const dir = path.join(__dirname, 'fixtures', 'contract-lab');

let failed = 0;
function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); return; }
  failed++;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
}

function load(name) {
  return fs.readFileSync(path.join(dir, name), 'utf8');
}
function lineOf(src, needle) {
  const lines = src.split(/\n/);
  for (let i = 0; i < lines.length; i++) if (lines[i].indexOf(needle) >= 0) return i + 1;
  return 0;
}
function reportOf(name, extra) {
  const src = load(name);
  return lab.analyze(Object.assign({
    files: [{ name: name, content: src }],
    sourcePublished: true,
    contractName: 'Sample',
    compiler: 'v0.8.24+commit.e11b9ed9',
    proxy: '0'
  }, extra || {}));
}
function ids(report) {
  return (report.powers || []).map(function (p) { return p.id; });
}
function power(report, id) {
  return (report.powers || []).filter(function (p) { return p.id === id; })[0];
}
function hasFields(block) {
  return !!(block && block.seen && block.canMean && block.doesNotProve && /does not prove/i.test(block.doesNotProve));
}

console.log('analyze ' + lab.RULE_VERSION);

const samples = fs.readdirSync(dir).filter(function (n) { return n.endsWith('.sol'); });
samples.forEach(function (name) {
  const src = load(name);
  check(name + ' mask keeps length', lab.maskCode(src).length === src.length, String(lab.maskCode(src).length));
});

{
  const src = load('mint-pause.sol');
  const report = reportOf('mint-pause.sol');
  check('mint pause ids', ['owner-gate', 'mint', 'pause'].every(function (id) { return ids(report).indexOf(id) >= 0; }), ids(report).join(','));
  check('internal helpers are not powers', ids(report).indexOf('initial-supply') < 0);
  const mint = power(report, 'mint');
  check('mint fields', hasFields(mint));
  check('mint line', mint && mint.lines.some(function (l) { return l.line === lineOf(src, 'function mint') && l.text.indexOf('function mint') >= 0; }));
  check('pause line', power(report, 'pause').lines.some(function (l) { return l.text.indexOf('function pause') >= 0; }));
  check('mint says gate', /gate/i.test(mint.seen));
  check('verified wording', report.verification.title === 'Verified' && /published source/i.test(report.verification.seen));
  check('verified does not claim a review', /not that anyone reviewed it/i.test(report.verification.doesNotProve));
}

{
  const report = reportOf('comment-trap.sol');
  check('comments do not create powers', ids(report).length === 0, ids(report).join(','));
  check('comment file is not a proxy', /did not mark this address as a proxy/i.test(report.proxy.seen));
}

{
  const report = reportOf('string-trap.sol');
  check('strings do not create powers', ids(report).length === 0, ids(report).join(','));
}

{
  const src = load('fee-block.sol');
  const report = reportOf('fee-block.sol');
  check('fee and block list', ids(report).indexOf('fee') >= 0 && ids(report).indexOf('block-list') >= 0, ids(report).join(','));
  check('fee line', power(report, 'fee').lines.some(function (l) { return l.line === lineOf(src, 'function setFee') && l.text.indexOf('setFee') >= 0; }));
  check('block line', power(report, 'block-list').lines.some(function (l) { return l.text.indexOf('setBlocked') >= 0; }));
}

{
  const src = load('uups.sol');
  const report = reportOf('uups.sol');
  check('upgrade power', ids(report).indexOf('upgrade') >= 0, ids(report).join(','));
  check('internal authorize is not the upgrade card', power(report, 'upgrade').lines.every(function (l) { return l.text.indexOf('_authorizeUpgrade') < 0 || l.text.indexOf('function upgradeToAndCall') >= 0; }));
  check('upgrade line', power(report, 'upgrade').lines.some(function (l) { return l.line === lineOf(src, 'function upgradeToAndCall'); }));
  check('proxy pattern from source', /UUPS upgrade naming|an upgrade function/i.test(report.proxy.seen));
  check('proxy does not prove an upgrade happened', /does not prove an upgrade has happened/i.test(report.proxy.doesNotProve));
}

{
  const report = reportOf('clean.sol');
  check('plain token has no powers', ids(report).length === 0, ids(report).join(','));
  check('plain token proxy not seen', /No proxy pattern was seen/i.test(report.proxy.seen));
  check('empty list is not a clearance', report.limits.some(function (l) { return /does not mean the code was cleared/i.test(l); }));
  check('not an audit in limits', report.limits.some(function (l) { return l === 'Not an audit.'; }));
}

{
  const report = reportOf('constructor-mint.sol');
  check('constructor mint is initial supply', ids(report).indexOf('initial-supply') >= 0 && ids(report).indexOf('mint') < 0, ids(report).join(','));
  check('initial supply does not prove a later mint', /does not prove more tokens can be created later/i.test(power(report, 'initial-supply').doesNotProve));
}

{
  const report = reportOf('open-mint.sol');
  check('open mint', ids(report).indexOf('mint') >= 0 && ids(report).indexOf('owner-gate') < 0);
  check('open mint says no gate', /No owner or role gate was seen/i.test(power(report, 'mint').seen));
}

{
  const report = reportOf('interface-mint.sol');
  check('interface mint is not a power', ids(report).indexOf('mint') < 0, ids(report).join(','));
}

{
  const report = reportOf('view-fee.sol');
  check('view fee reader is not a fee change', ids(report).indexOf('fee') < 0, ids(report).join(','));
}

{
  const report = reportOf('odd-name.sol');
  const text = lab.collectText(report);
  check('odd names stay out of the voice', !/\b(safe|buy|sell|gem|moon)\b/i.test(text), text);
  check('fee function name still identifiable', /setBuyFee/.test(power(report, 'fee').seen));
  check('banned function name is on the source line', power(report, 'mint').lines.some(function (l) { return l.text.indexOf('function buy') >= 0; }));
}

{
  const report = reportOf('delegate-only.sol');
  check('delegatecall is not sold as an upgrade', /delegatecall/i.test(report.proxy.seen) && /does not prove this address is a proxy/i.test(report.proxy.doesNotProve));
  check('delegatecall alone is not an upgrade power', ids(report).indexOf('upgrade') < 0);
}

{
  const report = reportOf('admin-more.sol');
  ['owner-gate', 'role-admin', 'ownership', 'trading-switch', 'transfer-cap', 'pull-funds', 'balance-edit'].forEach(function (id) {
    check('admin has ' + id, ids(report).indexOf(id) >= 0, ids(report).join(','));
  });
  check('balance edit line', power(report, 'balance-edit').lines.some(function (l) { return l.text.indexOf('balanceOf[account] = amount') >= 0; }));
}

{
  const report = reportOf('user-withdraw.sol');
  check('ungated withdraw is not pull-funds', ids(report).indexOf('pull-funds') < 0, ids(report).join(','));
}

{
  const src = load('multiline-mint.sol');
  const report = reportOf('multiline-mint.sol');
  check('multiline mint line', power(report, 'mint') && power(report, 'mint').lines.some(function (l) {
    return l.line === lineOf(src, 'function mint');
  }));
}

{
  const token = 'contract Token { function mint(address to, uint256 amount) public onlyOwner {} }';
  const own = 'contract Ownable { function transferOwnership(address a) public onlyOwner {} }';
  const inner = JSON.stringify({
    language: 'Solidity',
    sources: {
      'Token.sol': { content: token },
      'Ownable.sol': { content: own }
    }
  });
  const wrapped = '{' + inner + '}';
  const report = lab.analyze({ sourceCode: wrapped, contractName: 'Token', sourcePublished: true, proxy: '0' });
  check('etherscan multi-file unwrap', report.fileNames.indexOf('Token.sol') >= 0 && report.fileNames.indexOf('Ownable.sol') >= 0, report.fileNames.join(','));
  check('multi-file mint and ownership', ids(report).indexOf('mint') >= 0 && ids(report).indexOf('ownership') >= 0, ids(report).join(','));
  check('mint line names its file', power(report, 'mint').lines.some(function (l) { return l.file === 'Token.sol'; }));
}

{
  const report = lab.analyze({
    files: [{ name: 'Token.sol', content: 'contract Token { function ping() external {} }' }],
    sourcePublished: true,
    proxy: '1',
    implementation: '0x' + 'ab'.repeat(20)
  });
  check('explorer proxy without upgrade code', /marks this address as a proxy/i.test(report.proxy.seen) && report.proxy.seen.indexOf('0x' + 'ab'.repeat(20)) >= 0);
  check('missing upgrade function is said', /No upgrade function was seen/i.test(report.proxy.seen));
  check('explorer proxy is not an upgrade power by itself', ids(report).indexOf('upgrade') < 0);
}

{
  const report = lab.analyze({
    sourceCode: '',
    sourcePublished: false,
    abiStatus: 'not-verified',
    proxy: '2',
    implementation: '0x' + 'cd'.repeat(20)
  });
  check('not verified title', report.verification.title === 'Not verified');
  check('minimal proxy wording', /minimal proxy/i.test(report.proxy.seen) && /does not prove the target can be changed/i.test(report.proxy.doesNotProve));
  check('no powers when unpublished', report.powers.length === 0 && /were not read/i.test(report.powersNote));
}

{
  const report = lab.analyze({ sourceTooLarge: true, sourcePublished: true, proxy: '0' });
  check('oversized source is not scanned', /too large/i.test(report.powersNote) && report.powers.length === 0);
}

{
  const reports = samples.map(function (name) { return reportOf(name); });
  reports.push(lab.analyze({ sourceCode: '', sourcePublished: false, proxy: '0' }));
  let blocksOk = true;
  let badId = '';
  reports.forEach(function (report) {
    [report.verification, report.proxy].concat(report.powers).forEach(function (block) {
      if (!hasFields(block)) { blocksOk = false; badId = block && block.id; }
    });
  });
  check('every block has the three sentences', blocksOk, badId);
}

if (failed) { console.log('\n' + failed + ' failed'); process.exit(1); }
console.log('\nall checks passed');
