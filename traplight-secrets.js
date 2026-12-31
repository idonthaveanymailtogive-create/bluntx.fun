/* Detect a pasted seed phrase or private key. Runs locally. Never logs or returns the secret itself. */
(function (root) {
  'use strict';

  var BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

  function bip39Has(word) {
    var api = root.BluntXBip39;
    if (api && typeof api.has === 'function') return api.has(word);
    return false;
  }

  function wordsOf(text) {
    return String(text || '').trim().toLowerCase().split(/[^a-z]+/).filter(Boolean);
  }

  function looksLikeSeed(text) {
    var words = wordsOf(text);
    if (words.length !== 12 && words.length !== 24) return false;
    var i, hits = 0;
    for (i = 0; i < words.length; i++) {
      if (bip39Has(words[i])) hits++;
    }
    return hits === words.length;
  }

  function looksLikeHexKey(text) {
    var s = String(text || '').trim();
    if (/^0x[0-9a-fA-F]{64}$/.test(s)) return true;
    if (/^[0-9a-fA-F]{64}$/.test(s)) return true;
    return false;
  }

  function isBase58(s) {
    var i;
    for (i = 0; i < s.length; i++) if (BASE58.indexOf(s.charAt(i)) < 0) return false;
    return s.length > 0;
  }

  function looksLikeSolanaSecret(text) {
    var s = String(text || '').trim();
    // Solana secret keys are 64 bytes, usually 87–88 base58 characters. Token mints are 32–44.
    if (s.length >= 80 && s.length <= 90 && isBase58(s)) return true;
    if (/^\s*\[\s*\d{1,3}(\s*,\s*\d{1,3}){63}\s*\]\s*$/.test(s)) return true;
    return false;
  }

  function detectSecret(text) {
    var s = String(text || '');
    if (!s.trim()) return null;
    if (looksLikeSeed(s)) return { kind: 'seed', message: 'That looks like a seed phrase. Traplight cleared the box. Never paste a seed phrase or private key here or anywhere else.' };
    if (looksLikeHexKey(s)) return { kind: 'hex-key', message: 'That looks like a private key. Traplight cleared the box. Never paste a seed phrase or private key here or anywhere else.' };
    if (looksLikeSolanaSecret(s)) return { kind: 'solana-key', message: 'That looks like a Solana secret key. Traplight cleared the box. Never paste a seed phrase or private key here or anywhere else.' };
    return null;
  }

  var api = { detectSecret: detectSecret, looksLikeSeed: looksLikeSeed, looksLikeHexKey: looksLikeHexKey, looksLikeSolanaSecret: looksLikeSolanaSecret };
  root.BluntXTraplightSecrets = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
