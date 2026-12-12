/* Contract Lab source screen. No network. No DOM.
   Reads published Solidity and reports what the text shows.
   Each finding says what was seen, what it can mean, and what it does not prove.
   Rule set: contract-lab-1 */
(function (root) {
  'use strict';

  var RULE_VERSION = 'contract-lab-1';
  var BANNED_NAME = /^(safe|safer|safest|buy|sell|gem|moon)$/i;

  function maskCode(src) {
    src = String(src || '');
    var out = new Array(src.length);
    var i = 0;
    var n = src.length;
    var state = 'code';
    var quote = '';
    while (i < n) {
      var c = src.charAt(i);
      var next = i + 1 < n ? src.charAt(i + 1) : '';
      if (state === 'code') {
        if (c === '/' && next === '/') {
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
          state = 'line';
          continue;
        }
        if (c === '/' && next === '*') {
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
          state = 'block';
          continue;
        }
        if (c === '"' || c === "'") {
          out[i] = ' ';
          quote = c;
          i += 1;
          state = 'string';
          continue;
        }
        out[i] = c;
        i += 1;
        continue;
      }
      if (state === 'line') {
        if (c === '\n') {
          out[i] = '\n';
          i += 1;
          state = 'code';
          continue;
        }
        out[i] = ' ';
        i += 1;
        continue;
      }
      if (state === 'block') {
        if (c === '*' && next === '/') {
          out[i] = ' ';
          out[i + 1] = ' ';
          i += 2;
          state = 'code';
          continue;
        }
        out[i] = c === '\n' ? '\n' : ' ';
        i += 1;
        continue;
      }
      if (c === '\\') {
        out[i] = ' ';
        if (i + 1 < n) {
          out[i + 1] = src.charAt(i + 1) === '\n' ? '\n' : ' ';
          i += 2;
        } else {
          i += 1;
        }
        continue;
      }
      if (c === quote) {
        out[i] = ' ';
        i += 1;
        state = 'code';
        continue;
      }
      out[i] = c === '\n' ? '\n' : ' ';
      i += 1;
    }
    return out.join('');
  }

  function skipWs(st) {
    var s = st.src;
    while (st.i < st.n) {
      var c = s.charAt(st.i);
      if (c === ' ' || c === '\t' || c === '\r') { st.i += 1; continue; }
      if (c === '\n') { st.line += 1; st.i += 1; continue; }
      break;
    }
  }

  function readIdent(st) {
    var s = st.src;
    if (!/[A-Za-z_]/.test(s.charAt(st.i) || '')) return '';
    var start = st.i;
    st.i += 1;
    while (st.i < st.n && /[A-Za-z0-9_]/.test(s.charAt(st.i))) st.i += 1;
    return s.slice(start, st.i);
  }

  function skipParens(st) {
    var s = st.src;
    if (s.charAt(st.i) !== '(') return;
    var depth = 0;
    while (st.i < st.n) {
      var c = s.charAt(st.i);
      if (c === '\n') { st.line += 1; st.i += 1; continue; }
      if (c === '(') { depth += 1; st.i += 1; continue; }
      if (c === ')') {
        depth -= 1;
        st.i += 1;
        if (depth === 0) return;
        continue;
      }
      st.i += 1;
    }
  }

  function skipBraceBlock(st) {
    var s = st.src;
    while (st.i < st.n) {
      var c = s.charAt(st.i);
      if (c === '\n') { st.line += 1; st.i += 1; continue; }
      if (c === '{') break;
      if (c === ';') { st.i += 1; return; }
      st.i += 1;
    }
    if (s.charAt(st.i) !== '{') return;
    st.depth += 1;
    st.i += 1;
    var open = st.depth;
    while (st.i < st.n) {
      var ch = s.charAt(st.i);
      if (ch === '\n') { st.line += 1; st.i += 1; continue; }
      if (ch === '{') { st.depth += 1; st.i += 1; continue; }
      if (ch === '}') {
        st.depth -= 1;
        st.i += 1;
        if (st.depth < open) return;
        continue;
      }
      st.i += 1;
    }
  }

  function readRegion(st, regions, kind, startLine) {
    skipWs(st);
    var name = readIdent(st);
    var paren = 0;
    while (st.i < st.n) {
      var c = st.src.charAt(st.i);
      if (c === '\n') { st.line += 1; st.i += 1; continue; }
      if (c === '(') { paren += 1; st.i += 1; continue; }
      if (c === ')') { paren = Math.max(0, paren - 1); st.i += 1; continue; }
      if (paren === 0 && c === ';') { st.i += 1; return; }
      if (paren === 0 && c === '{') {
        st.depth += 1;
        st.i += 1;
        regions.push({ kind: kind, name: name, bodyDepth: st.depth, line: startLine });
        return;
      }
      st.i += 1;
    }
  }

  function readFunction(st, region, startLine, isConstructor) {
    var name = isConstructor ? 'constructor' : '';
    if (!isConstructor) {
      skipWs(st);
      if (st.src.charAt(st.i) !== '(') name = readIdent(st);
    }
    skipWs(st);
    if (st.src.charAt(st.i) !== '(') return null;
    skipParens(st);

    var visibility = '';
    var mutability = '';
    var modifiers = [];
    while (st.i < st.n) {
      skipWs(st);
      var c = st.src.charAt(st.i);
      if (c === '{' || c === ';') break;
      if (!/[A-Za-z_]/.test(c || '')) { st.i += 1; continue; }
      var ident = readIdent(st);
      skipWs(st);
      if (st.src.charAt(st.i) === '(') skipParens(st);
      if (ident === 'public' || ident === 'external' || ident === 'internal' || ident === 'private') {
        if (!visibility) visibility = ident;
        continue;
      }
      if (ident === 'view' || ident === 'pure' || ident === 'constant') {
        mutability = ident === 'constant' ? 'view' : ident;
        continue;
      }
      if (ident === 'payable' || ident === 'returns' || ident === 'virtual' || ident === 'override' || ident === 'immutable') continue;
      if (ident) modifiers.push(ident);
    }

    var bodyMasked = '';
    var bodyStartLine = 0;
    var endLine = st.line;
    skipWs(st);
    if (st.src.charAt(st.i) === ';') {
      endLine = st.line;
      st.i += 1;
    } else if (st.src.charAt(st.i) === '{') {
      var bodyStart = st.i + 1;
      bodyStartLine = st.line;
      st.depth += 1;
      st.i += 1;
      var open = st.depth;
      while (st.i < st.n) {
        var ch = st.src.charAt(st.i);
        if (ch === '\n') { st.line += 1; st.i += 1; continue; }
        if (ch === '{') { st.depth += 1; st.i += 1; continue; }
        if (ch === '}') {
          st.depth -= 1;
          st.i += 1;
          if (st.depth < open) { endLine = st.line; break; }
          continue;
        }
        st.i += 1;
      }
      bodyMasked = st.src.slice(bodyStart, Math.max(bodyStart, st.i - 1));
    }

    if (!region || region.kind !== 'contract') return null;
    return {
      name: name || 'function',
      isConstructor: !!isConstructor,
      visibility: visibility || 'unspecified',
      mutability: mutability,
      modifiers: modifiers,
      startLine: startLine,
      endLine: endLine,
      bodyStartLine: bodyStartLine,
      bodyMasked: bodyMasked,
      regionName: region.name || ''
    };
  }

  function parseSolidity(content) {
    var masked = maskCode(content);
    var st = { src: masked, i: 0, n: masked.length, line: 1, depth: 0 };
    var regions = [];
    var functions = [];
    while (st.i < st.n) {
      var c = st.src.charAt(st.i);
      if (c === '\n') { st.line += 1; st.i += 1; continue; }
      if (c === ' ' || c === '\t' || c === '\r') { st.i += 1; continue; }
      if (c === '{') { st.depth += 1; st.i += 1; continue; }
      if (c === '}') {
        st.depth -= 1;
        while (regions.length && regions[regions.length - 1].bodyDepth > st.depth) regions.pop();
        st.i += 1;
        continue;
      }
      if (!/[A-Za-z_]/.test(c)) { st.i += 1; continue; }
      var startLine = st.line;
      var word = readIdent(st);
      var region = regions.length ? regions[regions.length - 1] : null;
      if (word === 'abstract') {
        var saveI = st.i;
        var saveLine = st.line;
        skipWs(st);
        var nxt = readIdent(st);
        if (nxt === 'contract') readRegion(st, regions, 'contract', startLine);
        else { st.i = saveI; st.line = saveLine; }
        continue;
      }
      if (word === 'contract' || word === 'interface' || word === 'library') {
        readRegion(st, regions, word === 'contract' ? 'contract' : word, startLine);
        continue;
      }
      if (word === 'function') {
        var fn = readFunction(st, region, startLine, false);
        if (fn) functions.push(fn);
        continue;
      }
      if (word === 'constructor') {
        var ctor = readFunction(st, region, startLine, true);
        if (ctor) functions.push(ctor);
        continue;
      }
      if (word === 'assembly') {
        skipWs(st);
        skipBraceBlock(st);
      }
    }
    return functions;
  }

  function clip(s, n) {
    s = String(s || '').replace(/[\u0000-\u001f]/g, '').trim();
    if (s.length > n) s = s.slice(0, n);
    return s;
  }

  function cleanFileName(name) {
    var s = clip(name, 160);
    return s || 'Contract.sol';
  }

  function excerpt(line) {
    var t = String(line || '').replace(/\t/g, ' ').trim();
    if (t.length > 180) t = t.slice(0, 177) + '...';
    return t;
  }

  function lineFromIndex(text, index, startLine) {
    var line = startLine || 1;
    var n = Math.min(index, text.length);
    for (var i = 0; i < n; i++) if (text.charAt(i) === '\n') line += 1;
    return line;
  }

  function voiceOk(s) {
    return !/\b(safe|buy|sell|gem|moon)\b/i.test(String(s || ''));
  }

  function isCallable(fn) {
    return fn.visibility === 'public' || fn.visibility === 'external' || fn.visibility === 'unspecified';
  }

  function isWrite(fn) {
    return fn.mutability !== 'view' && fn.mutability !== 'pure';
  }

  var GATE_MOD = /^(onlyOwner|onlyAdmin|onlyRole|onlyMinter|onlyPauser|onlyGovernance|onlyOperator|onlyProxy)$/i;

  function isGated(fn) {
    if (fn.modifiers.some(function (m) { return GATE_MOD.test(m); })) return true;
    var b = fn.bodyMasked || '';
    if (/\b_checkOwner\s*\(/.test(b)) return true;
    if (/msg\.sender\s*==\s*_?owner\b/.test(b)) return true;
    if (/_?owner\s*==\s*msg\.sender\b/.test(b)) return true;
    if (/msg\.sender\s*==\s*admin\b/.test(b)) return true;
    if (/admin\s*==\s*msg\.sender\b/.test(b)) return true;
    return false;
  }

  function loc(fn) {
    return fn.file + ' line ' + fn.startLine;
  }

  function namePhrase(fn) {
    if (!fn.name || BANNED_NAME.test(fn.name)) return 'a function (the name is on the source line)';
    if (fn.visibility === 'external') return 'an external function named ' + fn.name;
    if (fn.visibility === 'public') return 'a public function named ' + fn.name;
    if (fn.visibility === 'unspecified') return 'a function named ' + fn.name;
    return 'a function named ' + fn.name;
  }

  function listFns(fns) {
    var bits = fns.slice(0, 8).map(function (fn) {
      if (!fn.name || BANNED_NAME.test(fn.name)) return 'a function at ' + loc(fn);
      return fn.name + ' at ' + loc(fn);
    });
    var more = fns.length > 8 ? ' ' + (fns.length - 8) + ' more are not listed here.' : '';
    return { bits: bits, more: more };
  }

  function gateSentence(fns) {
    var gated = fns.some(isGated);
    var open = fns.some(function (fn) { return !isGated(fn); });
    if (fns.length === 1) {
      return gated ? ' An owner or role gate is on it.' : ' No owner or role gate was seen on it.';
    }
    if (gated && open) return ' Some of them have an owner or role gate, and some do not.';
    if (gated) return ' An owner or role gate is on them.';
    return ' No owner or role gate was seen on them.';
  }

  function pushLine(out, seen, fn, lineNo) {
    if (!lineNo || lineNo < 1) return;
    var text = excerpt(fn.lines[lineNo - 1]);
    if (!text) return;
    var key = fn.file + ':' + lineNo + ':' + text;
    if (seen[key]) return;
    seen[key] = true;
    out.push({ file: fn.file, line: lineNo, text: text });
  }

  function linesFor(fns, bodyRe) {
    var out = [];
    var seen = {};
    fns.forEach(function (fn) {
      pushLine(out, seen, fn, fn.startLine);
      if (!bodyRe || !fn.bodyMasked) return;
      var re = new RegExp(bodyRe.source, bodyRe.flags);
      var m = re.exec(fn.bodyMasked);
      if (!m) return;
      var line = lineFromIndex(fn.bodyMasked, m.index, fn.bodyStartLine || fn.startLine);
      pushLine(out, seen, fn, line);
    });
    return out.slice(0, 8);
  }

  function card(id, title, seen, canMean, doesNotProve, lines) {
    return {
      id: id,
      title: title,
      seen: seen,
      canMean: canMean,
      doesNotProve: doesNotProve,
      lines: lines || []
    };
  }

  function isMintName(name) {
    return /^mint(?:To|Batch|For|Tokens)?$/i.test(name || '');
  }

  function isFeeName(name) {
    return /^(?:_)?(?:set|update|change|adjust)(?:[A-Za-z0-9_]*)?(?:Fee|Fees|Tax|Taxes)$/i.test(name || '');
  }

  function isPauseName(name) {
    return /^(?:un)?pause$/i.test(name || '') || /^setPaused$/i.test(name || '');
  }

  function isBlockName(name) {
    return /^(?:blacklist|blackList|blocklist|blockList|isBlacklisted|setBlacklist|setBlocked|addBot|setBot|isBot|antiBot|setIsBlacklisted)$/i.test(name || '');
  }

  function isCapName(name) {
    return /^(?:set|update|change)(?:[A-Za-z0-9_]*)?(?:MaxTx|MaxWallet|MaxTransaction|MaxTransfer)(?:[A-Za-z0-9_]*)?$/i.test(name || '');
  }

  function isTradingName(name) {
    return /^(?:enable|disable|open|start|set)Trading(?:Enabled)?$/i.test(name || '') || /^setTradingEnabled$/i.test(name || '');
  }

  function isUpgradeName(name) {
    return /^upgradeTo(?:AndCall)?$/i.test(name || '');
  }

  function isRescueName(name) {
    return /^(?:rescue|sweep|drain|recover|claimStuck)[A-Za-z0-9_]*$/i.test(name || '');
  }

  function isWithdrawName(name) {
    return /^withdraw[A-Za-z0-9_]*$/i.test(name || '');
  }

  function isRoleName(name) {
    return /^(?:grantRole|revokeRole|renounceRole)$/.test(name || '');
  }

  function isOwnershipName(name) {
    return /^(?:transferOwnership|renounceOwnership)$/.test(name || '');
  }

  function surface(fn) {
    return isCallable(fn) && isWrite(fn) && !fn.isConstructor;
  }

  var MINT_BODY = /\b_mint\s*\(/;
  var PAUSE_BODY = /\b_un?pause\s*\(/;
  var UPGRADE_BODY = /\bupgradeTo(?:AndCall)?\s*\(/;
  var BALANCE_SET = /(?:_balances|balances|balanceOf)\s*\[[^\]]+\]\s*=(?!=)/;

  function buildPowers(fns) {
    var powers = [];
    var live = fns.filter(surface);

    var gated = live.filter(isGated);
    if (gated.length) {
      var listed = listFns(gated);
      powers.push(card(
        'owner-gate',
        'Owner gate',
        'These functions have an owner or role gate: ' + listed.bits.join('; ') + '.' + listed.more,
        'One account, or a small set of accounts, may be able to call the gated functions.',
        'It does not prove which account that is, or whether the gate was given up after deploy.',
        linesFor(gated)
      ));
    }

    var roles = live.filter(function (fn) {
      return isRoleName(fn.name) || fn.modifiers.some(function (m) { return /^onlyRole$/i.test(m); });
    });
    if (roles.length) {
      var roleList = listFns(roles);
      powers.push(card(
        'role-admin',
        'Role admin',
        'The source names roles on ' + roleList.bits.join('; ') + '.' + roleList.more,
        'Named roles may be able to call gated functions, and an admin may be able to grant those roles.',
        'It does not prove which accounts hold a role, or what each role can do on the chain right now.',
        linesFor(roles)
      ));
    }

    var owners = live.filter(function (fn) { return isOwnershipName(fn.name); });
    if (owners.length) {
      var ownList = listFns(owners);
      powers.push(card(
        'ownership',
        'Ownership change',
        'The source has ' + ownList.bits.join('; ') + '.' + ownList.more + gateSentence(owners),
        'The account that passes the owner gate may be able to name a new owner, or to drop the owner.',
        'It does not prove who the owner is, or that the owner was changed.',
        linesFor(owners)
      ));
    }

    var mints = live.filter(function (fn) {
      return isMintName(fn.name) || MINT_BODY.test(fn.bodyMasked || '');
    });
    if (mints.length) {
      var one = mints.length === 1;
      var mintSeen = one
        ? 'The source has ' + namePhrase(mints[0]) + ' in ' + loc(mints[0]) + '.' + gateSentence(mints)
        : 'The source has ' + mints.length + ' functions that can create tokens: ' + listFns(mints).bits.join('; ') + '.' + listFns(mints).more + gateSentence(mints);
      var mintMode = mints.every(isGated) ? 'gated' : (mints.some(isGated) ? 'mixed' : 'open');
      var mintMean = mintMode === 'gated'
        ? 'An account that passes the gate may be able to create tokens.'
        : mintMode === 'open'
          ? 'A caller may be able to create tokens. No owner or role gate was seen on this function.'
          : 'Some of these functions are gated and some are not. A caller, or an account that passes a gate, may be able to create tokens.';
      powers.push(card(
        'mint',
        'Mint',
        mintSeen,
        mintMean,
        'It does not prove tokens were created, who can call it today, or that the supply can change right now.',
        linesFor(mints, MINT_BODY)
      ));
    }

    var initial = fns.filter(function (fn) {
      return fn.isConstructor && MINT_BODY.test(fn.bodyMasked || '');
    });
    if (initial.length) {
      powers.push(card(
        'initial-supply',
        'Initial supply',
        'The constructor calls _mint in ' + loc(initial[0]) + '. That runs when the contract is deployed, not as a later call.',
        'Tokens may be created once, when the contract is deployed.',
        'It does not prove more tokens can be created later, and it does not prove the amount.',
        linesFor(initial, MINT_BODY)
      ));
    }

    var pauses = live.filter(function (fn) {
      return isPauseName(fn.name) || PAUSE_BODY.test(fn.bodyMasked || '');
    });
    if (pauses.length) {
      var pauseList = listFns(pauses);
      powers.push(card(
        'pause',
        'Pause',
        'The source has ' + (pauses.length === 1 ? namePhrase(pauses[0]) + ' in ' + loc(pauses[0]) : pauseList.bits.join('; ')) + '.' + gateSentence(pauses),
        'Transfers or other actions may be stoppable by an account that can call this.',
        'It does not prove the contract is paused, or that pausing is the only control.',
        linesFor(pauses, PAUSE_BODY)
      ));
    }

    var blocks = live.filter(function (fn) { return isBlockName(fn.name); });
    if (blocks.length) {
      var blockList = listFns(blocks);
      powers.push(card(
        'block-list',
        'Block list',
        'The source has ' + (blocks.length === 1 ? namePhrase(blocks[0]) + ' in ' + loc(blocks[0]) : blockList.bits.join('; ')) + '.' + gateSentence(blocks),
        'An account on a list may be blocked from using the contract.',
        'It does not prove anyone is on the list, or that the list is in use.',
        linesFor(blocks)
      ));
    }

    var fees = live.filter(function (fn) { return isFeeName(fn.name); });
    if (fees.length) {
      var feeList = listFns(fees);
      powers.push(card(
        'fee',
        'Fee change',
        'The source has ' + (fees.length === 1 ? namePhrase(fees[0]) + ' in ' + loc(fees[0]) : feeList.bits.join('; ')) + '.' + gateSentence(fees),
        'A fee the contract charges may be changeable.',
        'It does not prove the current fee, that a fee is charged, or that a change would be harmful.',
        linesFor(fees)
      ));
    }

    var caps = live.filter(function (fn) { return isCapName(fn.name); });
    if (caps.length) {
      var capList = listFns(caps);
      powers.push(card(
        'transfer-cap',
        'Transfer cap',
        'The source has ' + (caps.length === 1 ? namePhrase(caps[0]) + ' in ' + loc(caps[0]) : capList.bits.join('; ')) + '.' + gateSentence(caps),
        'A per-transfer cap, or a cap on what one account can hold, may be changeable.',
        'It does not prove a cap is in place right now.',
        linesFor(caps)
      ));
    }

    var trades = live.filter(function (fn) { return isTradingName(fn.name); });
    if (trades.length) {
      var tradeList = listFns(trades);
      powers.push(card(
        'trading-switch',
        'Trading switch',
        'The source has ' + (trades.length === 1 ? namePhrase(trades[0]) + ' in ' + loc(trades[0]) : tradeList.bits.join('; ')) + '.' + gateSentence(trades),
        'Transfers may be blocked until this is called, or blocked again later.',
        'It does not prove transfers are blocked, or what the switch controls.',
        linesFor(trades)
      ));
    }

    var upgrades = live.filter(function (fn) {
      return isUpgradeName(fn.name) || UPGRADE_BODY.test(fn.bodyMasked || '');
    });
    if (upgrades.length) {
      var upList = listFns(upgrades);
      powers.push(card(
        'upgrade',
        'Upgrade',
        'The source has ' + (upgrades.length === 1 ? namePhrase(upgrades[0]) + ' in ' + loc(upgrades[0]) : upList.bits.join('; ')) + '.' + gateSentence(upgrades),
        'The code this contract runs may be replaceable.',
        'It does not prove an upgrade has happened, who can upgrade, or that a new version would be harmful.',
        linesFor(upgrades, UPGRADE_BODY)
      ));
    }

    var pulls = live.filter(function (fn) {
      if (isRescueName(fn.name)) return true;
      return isWithdrawName(fn.name) && isGated(fn);
    });
    if (pulls.length) {
      var pullList = listFns(pulls);
      powers.push(card(
        'pull-funds',
        'Pull funds out',
        'The source has ' + (pulls.length === 1 ? namePhrase(pulls[0]) + ' in ' + loc(pulls[0]) : pullList.bits.join('; ')) + '.' + gateSentence(pulls),
        'Tokens or the native coin held by the contract may be sendable to another account.',
        'It does not prove any funds are held, or who can call this today.',
        linesFor(pulls)
      ));
    }

    var edits = live.filter(function (fn) {
      if (!isGated(fn)) return false;
      if (/^(transfer|transferFrom|_transfer|_update|_mint)$/i.test(fn.name || '')) return false;
      return BALANCE_SET.test(fn.bodyMasked || '');
    });
    if (edits.length) {
      var editList = listFns(edits);
      powers.push(card(
        'balance-edit',
        'Balance edit',
        'The source writes a stored balance in ' + (edits.length === 1 ? namePhrase(edits[0]) + ' at ' + loc(edits[0]) : editList.bits.join('; ')) + '.' + gateSentence(edits),
        'A stored balance may be overwritten by this function.',
        'It does not prove a balance was changed, or that this is separate from an ordinary transfer.',
        linesFor(edits, BALANCE_SET)
      ));
    }

    var order = ['owner-gate', 'role-admin', 'ownership', 'mint', 'initial-supply', 'pause', 'block-list', 'fee', 'transfer-cap', 'trading-switch', 'upgrade', 'pull-funds', 'balance-edit'];
    powers.sort(function (a, b) { return order.indexOf(a.id) - order.indexOf(b.id); });
    return powers;
  }

  var PROXY_RULES = [
    { id: 'erc1967', re: /\bERC1967(?:Proxy|Utils)?\b/, rank: 3, label: 'ERC-1967 naming' },
    { id: 'uups', re: /\bUUPSUpgradeable\b/, rank: 3, label: 'UUPS upgrade naming' },
    { id: 'transparent', re: /\bTransparentUpgradeableProxy\b/, rank: 3, label: 'transparent proxy naming' },
    { id: 'beacon', re: /\b(?:BeaconProxy|UpgradeableBeacon)\b/, rank: 3, label: 'beacon proxy naming' },
    { id: 'upgrade', re: /\bupgradeTo(?:AndCall)?\s*\(/, rank: 3, label: 'an upgrade function' },
    { id: 'delegate', re: /\bdelegatecall\b/, rank: 1, label: 'delegatecall' }
  ];

  function proxyHits(fileName, content) {
    var masked = maskCode(content);
    var rawLines = String(content || '').split(/\n/);
    var maskLines = masked.split(/\n/);
    var hits = [];
    var seen = {};
    maskLines.forEach(function (line, idx) {
      PROXY_RULES.forEach(function (rule) {
        if (!rule.re.test(line)) return;
        var text = excerpt(rawLines[idx]);
        var key = rule.id + ':' + fileName + ':' + (idx + 1);
        if (seen[key]) return;
        seen[key] = true;
        hits.push({ id: rule.id, rank: rule.rank, label: rule.label, file: fileName, line: idx + 1, text: text });
      });
    });
    return hits;
  }

  function proxyFlag(v) {
    var s = String(v == null ? '' : v).trim();
    if (s === '1' || s === '2') return s;
    return '0';
  }

  function cleanAddr(v) {
    var s = String(v || '').trim();
    return /^0x[0-9a-fA-F]{40}$/.test(s) ? s : '';
  }

  function uniqueLabels(hits) {
    var labels = [];
    hits.forEach(function (h) {
      if (labels.indexOf(h.label) < 0) labels.push(h.label);
    });
    return labels;
  }

  function proxyLines(hits) {
    var out = [];
    var seen = {};
    hits.forEach(function (h) {
      var key = h.file + ':' + h.line + ':' + h.text;
      if (seen[key] || !h.text) return;
      seen[key] = true;
      out.push({ file: h.file, line: h.line, text: h.text });
    });
    return out.slice(0, 6);
  }

  function buildProxy(flag, impl, hits, published) {
    var strong = hits.filter(function (h) { return h.rank >= 3; });
    var weak = hits.filter(function (h) { return h.rank === 1; });
    var lines = proxyLines(strong.length ? strong : weak);
    var labels = uniqueLabels(strong);

    if (!published && flag === '0' && !strong.length && !weak.length) {
      return card(
        'proxy',
        'Proxy',
        'There is no published source, and the block explorer did not mark this address as a proxy.',
        'This screen cannot tell from source whether calls are forwarded.',
        'It does not prove the address is a proxy, and it does not prove it is not.',
        []
      );
    }

    if (flag === '2' && !strong.length) {
      var minimal = 'The block explorer marks this address as a minimal proxy.';
      if (impl) minimal += ' Implementation address it lists: ' + impl + '.';
      return card(
        'proxy',
        'Proxy',
        minimal,
        'This address may be a short forwarder, with the code it runs living at another address. A minimal proxy is often fixed when it is deployed.',
        'It does not prove the target can be changed, and it does not prove the target code is free of problems.',
        lines
      );
    }

    if (flag === '1' || strong.length) {
      var parts = [];
      if (flag === '1') {
        parts.push('The block explorer marks this address as a proxy.');
        parts.push(impl ? 'Implementation address it lists: ' + impl + '.' : 'It did not list an implementation address.');
      } else if (flag === '2') {
        parts.push('The block explorer marks this address as a minimal proxy, and the published source also shows upgrade code.');
        if (impl) parts.push('Implementation address it lists: ' + impl + '.');
      }
      if (labels.length) parts.push('The published source shows ' + labels.join(', ') + '.');
      else if (published && flag === '1') parts.push('No upgrade function was seen in the published source. The upgrade code may live in a file that was not published.');
      return card(
        'proxy',
        'Proxy',
        parts.join(' '),
        'Calls may be forwarded to other code, and that code may be replaceable.',
        'It does not prove an upgrade has happened, who can replace the code, or that a replacement would be harmful. This screen does not read the proxy storage slot.',
        lines
      );
    }

    if (weak.length) {
      return card(
        'proxy',
        'Proxy',
        'The published source contains delegatecall (' + weak[0].file + ' line ' + weak[0].line + '). The block explorer did not mark this address as a proxy.',
        'One contract may run code that lives in another contract.',
        'It does not prove this address is a proxy, that the code can be replaced, or who can change anything.',
        lines
      );
    }

    if (!published) {
      return card(
        'proxy',
        'Proxy',
        'There is no published source to read for proxy patterns.',
        'This screen cannot tell from source whether calls are forwarded.',
        'It does not prove the address is a proxy, and it does not prove it is not.',
        []
      );
    }

    return card(
      'proxy',
      'Proxy',
      'No proxy pattern was seen in the published source, and the block explorer did not mark this address as a proxy.',
      'The address may be the contract people call directly.',
      'It does not prove the contract cannot be upgraded. A proxy can sit at another address, or use a pattern this screen does not recognise.',
      []
    );
  }

  function unwrapSource(sourceCode, contractName) {
    var raw = sourceCode == null ? '' : String(sourceCode);
    if (!raw.trim()) return { files: [], format: 'empty', language: '' };
    var trimmed = raw.trim();
    if (trimmed.charAt(0) === '{' && trimmed.charAt(1) === '{' && trimmed.charAt(trimmed.length - 1) === '}' && trimmed.charAt(trimmed.length - 2) === '}') {
      trimmed = trimmed.slice(1, -1).trim();
    }
    if (trimmed.charAt(0) === '{') {
      try {
        var obj = JSON.parse(trimmed);
        if (obj && typeof obj === 'object') {
          var sources = obj.sources && typeof obj.sources === 'object' ? obj.sources : obj;
          var files = [];
          if (sources && typeof sources === 'object' && typeof sources.content !== 'string') {
            Object.keys(sources).forEach(function (name) {
              if (name === 'language' || name === 'settings' || name === 'sources') return;
              var entry = sources[name];
              if (entry && typeof entry.content === 'string') files.push({ name: cleanFileName(name), content: entry.content });
              else if (typeof entry === 'string') files.push({ name: cleanFileName(name), content: entry });
            });
          }
          if (files.length) {
            return { files: files, format: 'multi', language: typeof obj.language === 'string' ? obj.language : '' };
          }
        }
      } catch (e) { /* single file that happens to start with a brace */ }
    }
    var name = cleanFileName(contractName || 'Contract.sol');
    if (!/\.sol$/i.test(name) && name.indexOf('.') < 0) name += '.sol';
    return { files: [{ name: name, content: raw }], format: 'single', language: '' };
  }

  var LIMITS = [
    'This screen reads published source text. It does not run the code, and it does not read values stored on the chain.',
    'It does not know who holds an owner or admin role right now, or whether that role was given up after deploy.',
    'It can miss a power that uses an unusual name, or that sits in a file the explorer did not publish.',
    'It can treat a lookalike name as a power. The lines are there so a person can read them.',
    'An empty list does not mean the code was cleared. It means this screen did not see a matching pattern.',
    'Not an audit.'
  ];

  function buildVerification(published, meta) {
    if (!published) {
      return card(
        'verification',
        'Not verified',
        'The block explorer has no published source for this address.',
        'The bytecode can still be on the chain, but this screen cannot read functions or line numbers from it.',
        'It does not prove the contract is harmful, and it does not prove it is ordinary.',
        []
      );
    }
    var extra = [];
    if (meta.contractName && voiceOk(meta.contractName)) extra.push('Contract name on the explorer: ' + meta.contractName + '.');
    else if (meta.contractName) extra.push('The explorer published a contract name. It is shown as explorer data, not repeated in this sentence.');
    if (meta.compiler && voiceOk(meta.compiler)) extra.push('Compiler: ' + meta.compiler + '.');
    if (meta.fileCount) extra.push(meta.fileCount === 1 ? '1 source file was published.' : meta.fileCount + ' source files were published.');
    return card(
      'verification',
      'Verified',
      'The block explorer has published source for this address. ' + extra.join(' '),
      'The explorer matched this source to the bytecode it checked.',
      'It does not prove the source is free of problems, that the deployers wrote it, or that the code does what its names suggest. Verified here means the source was published, not that anyone reviewed it.',
      []
    );
  }

  function analyze(input) {
    input = input || {};
    var unwrapped = input.files
      ? { files: input.files, format: 'given', language: input.language || '' }
      : unwrapSource(input.sourceCode, input.contractName);
    var files = (unwrapped.files || []).map(function (f) {
      return { name: cleanFileName(f.name), content: String(f.content || '') };
    }).filter(function (f) { return f.content.trim().length > 0; });

    var language = input.language || unwrapped.language || '';
    var tooLarge = !!input.sourceTooLarge;
    var published = !tooLarge && input.sourcePublished !== false && input.abiStatus !== 'not-verified' && files.length > 0;
    if (input.sourcePublished === true && files.length > 0) published = true;
    if (tooLarge) published = true;

    var meta = {
      ruleVersion: RULE_VERSION,
      contractName: clip(input.contractName, 120),
      compiler: clip(input.compiler, 80),
      fileCount: files.length,
      sourcePublished: published && !tooLarge,
      sourceTooLarge: tooLarge,
      language: clip(language, 40)
    };

    var fns = [];
    var hits = [];
    if (!tooLarge) {
      files.forEach(function (file) {
        var rawLines = file.content.split(/\n/);
        parseSolidity(file.content).forEach(function (fn) {
          fn.file = file.name;
          fn.lines = rawLines;
          fns.push(fn);
        });
        proxyHits(file.name, file.content).forEach(function (h) { hits.push(h); });
      });
    }

    var powers = published && !tooLarge ? buildPowers(fns) : [];
    var flag = proxyFlag(input.proxy);
    var impl = cleanAddr(input.implementation);
    var limits = LIMITS.slice();
    if (language && !/solidity/i.test(language)) {
      limits.unshift('The explorer marked this source as ' + meta.language + '. The power list is written for Solidity. Treat matches in other languages as unconfirmed.');
    }

    var powersNote = '';
    if (tooLarge) powersNote = 'The explorer has published source, but it is too large for this screen, so powers were not read.';
    else if (!published) powersNote = 'Owner and admin powers were not read, because the explorer has not published source for this address.';

    var verification = tooLarge
      ? card(
        'verification',
        'Verified',
        'The block explorer has published source for this address, and it is too large for this screen to read.',
        'The explorer matched source to bytecode, but this page did not inspect that source.',
        'It does not prove the source is free of problems. Verified here means the source was published, not that anyone reviewed it.',
        []
      )
      : buildVerification(published, meta);

    return {
      ruleVersion: RULE_VERSION,
      meta: meta,
      verification: verification,
      proxy: buildProxy(flag, impl, tooLarge ? [] : hits, published && !tooLarge),
      powers: powers,
      powersNote: powersNote,
      limits: limits,
      fileNames: files.map(function (f) { return f.name; })
    };
  }

  function collectText(report) {
    var parts = [];
    function add(s) { if (s) parts.push(String(s)); }
    if (!report) return '';
    ['verification', 'proxy'].forEach(function (key) {
      var block = report[key];
      if (!block) return;
      add(block.title);
      add(block.seen);
      add(block.canMean);
      add(block.doesNotProve);
    });
    (report.powers || []).forEach(function (block) {
      add(block.title);
      add(block.seen);
      add(block.canMean);
      add(block.doesNotProve);
    });
    add(report.powersNote);
    (report.limits || []).forEach(add);
    return parts.join('\n');
  }

  var API = {
    RULE_VERSION: RULE_VERSION,
    maskCode: maskCode,
    unwrapSource: unwrapSource,
    analyze: analyze,
    collectText: collectText,
    parseSolidity: parseSolidity
  };

  root.BluntXContractLabAnalyze = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
