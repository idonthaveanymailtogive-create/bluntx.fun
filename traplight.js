/* BluntX Traplight. Link, message, and snippet checks run entirely in the browser.
   Plain-JS port of the Traplight inspect heuristics. Nothing is uploaded or stored. */
(function (root) {
  'use strict';

  var SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'rebrand.ly'];
  var URGENCY = /\b(urgent|immediately|act now|within 24 hours|account (will be|suspended|locked)|verify (now|immediately)|final notice|limited time)\b/i;
  var GIFT_BAIT = /\b(you('ve| have) won|free (iphone|crypto|nft|gift card)|claim (your )?(prize|reward)|congratulations.? you)\b/i;
  var CRED_HARVEST = /\b(confirm (your )?(password|ssn|social security|bank|routing|seed phrase|recovery phrase|private key)|enter (your )?(otp|2fa|pin) (here|below))\b/i;
  var LOOKALIKE = /\b(paypa1|micr0soft|app1e\.|faceboook|g00gle|amaz0n|netf1ix|coinbase-secure|meta-verify)\b/i;
  var CODE_DANGER = /\b(eval\s*\(|new Function\s*\(|document\.write\s*\(|child_process|powershell\s+-enc|fromcharcode|atob\s*\(|unescape\s*\()/i;
  var HONEYPOT_MARKERS = /\b(honeypot|honey.?pot|trap.?field|bot.?check|leave this (field )?empty|do not fill|css:\s*display:\s*none.{0,40}input)\b/i;
  var CHEAT_MARKERS = /\b(godmode|noclip|wallhack|aimbot|trainer\.exe|cheat engine|unlock.?all|infinite (ammo|money|coins)|bypass (license|paywall|drm)|crack\.exe|keygen)\b/i;
  var OBFUSCATION = /(?:\\x[0-9a-f]{2}){6,}|(?:%[0-9a-f]{2}){8,}|fromCharCode\([^)]{40,}\)/i;
  var IP_HOST = /https?:\/\/(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/|\b)/i;
  var SUSPICIOUS_TLD = /https?:\/\/[^\s/]+\.(zip|mov|country|gq|tk|ml|cf|click|loan|work)\b/i;

  var rules = [
    {
      id: 'url-shortener',
      test: function (_input, lower) { return SHORTENERS.some(function (s) { return lower.indexOf(s) !== -1; }); },
      title: 'Shortened link obscures the real destination',
      detail: 'URL shorteners hide the final host. Attackers use them for phishing and malware droppers.',
      severity: 'medium',
      category: 'network',
      cleanup: 'Expand the link with a trusted preview tool or ask the sender for the full URL before clicking.'
    },
    {
      id: 'ip-host',
      test: function (input) { return IP_HOST.test(input); },
      title: 'Raw IP address used as a website host',
      detail: 'Legitimate services almost never ask you to visit a bare IP. This pattern often marks staging malware or decoy panels.',
      severity: 'high',
      category: 'network',
      cleanup: 'Do not visit the address. Block it in your browser history and report it if it arrived by email or chat.'
    },
    {
      id: 'suspicious-tld',
      test: function (input) { return SUSPICIOUS_TLD.test(input); },
      title: 'Unusual top-level domain',
      detail: 'Some TLDs are heavily abused for disposable phishing sites and trap pages.',
      severity: 'medium',
      category: 'network',
      cleanup: 'Verify the brand’s official domain from a bookmark you already trust, not from this message.'
    },
    {
      id: 'lookalike-brand',
      test: function (input) { return LOOKALIKE.test(input); },
      title: 'Lookalike brand spelling detected',
      detail: 'Slight misspellings (paypa1, g00gle) are classic bait for credential traps and fake login honeypots.',
      severity: 'high',
      category: 'honeypot',
      cleanup: 'Close the page. Change the password for that service only from the official app or a known-good bookmark.'
    },
    {
      id: 'urgency',
      test: function (input) { return URGENCY.test(input); },
      title: 'High-pressure urgency language',
      detail: 'Scare tactics push people past normal caution. Real security teams rarely demand instant action over email.',
      severity: 'medium',
      category: 'social',
      cleanup: 'Pause. Contact the company through a channel you initiate, not a link or number in the message.'
    },
    {
      id: 'gift-bait',
      test: function (input) { return GIFT_BAIT.test(input); },
      title: 'Prize or freebie bait',
      detail: 'Unexpected winnings are a common lure into fake claim forms that harvest logins and payment data.',
      severity: 'high',
      category: 'honeypot',
      cleanup: 'Delete the message. If you already entered details, enable MFA and watch bank alerts.'
    },
    {
      id: 'cred-harvest',
      test: function (input) { return CRED_HARVEST.test(input); },
      title: 'Credential or secret harvesting ask',
      detail: 'Requests for passwords, seed phrases, or OTPs outside an official app are nearly always traps.',
      severity: 'high',
      category: 'honeypot',
      cleanup: 'Never send those secrets. Rotate anything you may have shared and notify your bank or IT team.'
    },
    {
      id: 'dangerous-code',
      test: function (input) { return CODE_DANGER.test(input); },
      title: 'Dangerous code pattern',
      detail: 'Dynamic code execution and encoded PowerShell often appear in malware loaders and cheat injectors.',
      severity: 'high',
      category: 'bug',
      cleanup: 'Do not run the snippet. Quarantine the file and scan the machine with your OS security tools.'
    },
    {
      id: 'obfuscation',
      test: function (input) { return OBFUSCATION.test(input); },
      title: 'Heavy obfuscation',
      detail: 'Long hex or percent-encoded blobs hide intent. They show up in bugs, droppers, and cheat packs.',
      severity: 'medium',
      category: 'cheat',
      cleanup: 'Treat the file as untrusted. Prefer deleting it over trying to decode it yourself.'
    },
    {
      id: 'honeypot-markers',
      test: function (input) { return HONEYPOT_MARKERS.test(input); },
      title: 'Honeypot / trap-field markers',
      detail: 'Hidden fields and trap labels can be legitimate bot defenses — or decoys designed to identify scanners and curious attackers.',
      severity: 'low',
      category: 'honeypot',
      cleanup: 'If you found this on a site you own, keep honeypot fields empty for humans. If it arrived in malware sample chatter, avoid interacting further.'
    },
    {
      id: 'cheat-markers',
      test: function (input) { return CHEAT_MARKERS.test(input); },
      title: 'Cheat / crack tooling language',
      detail: 'Game cheats, cracks, and keygens are frequent malware carriers and account-ban traps.',
      severity: 'high',
      category: 'cheat',
      cleanup: 'Do not download or run it. Remove related files, clear browser downloads, and run a full malware scan.'
    },
    {
      id: 'data-uri-script',
      test: function (input) { return input.indexOf('data:text/html') !== -1 || input.indexOf('javascript:') !== -1; },
      title: 'Inline script or data URI',
      detail: 'javascript: and data: URLs can execute content outside a normal page sandbox and are often used in phishing.',
      severity: 'high',
      category: 'bug',
      cleanup: 'Do not open the link. Report it to your email or chat provider as phishing.'
    },
    {
      id: 'exe-download',
      test: function (input) {
        return /\.(exe|scr|bat|cmd|ps1|msi|apk|dmg)(\b|"|')/.test(input) && (input.indexOf('http') !== -1 || input.indexOf('download') !== -1);
      },
      title: 'Direct executable download cue',
      detail: 'Unexpected executables from chat, email, or random sites are a top infection path — including fake “cleanup” and “cheat” tools.',
      severity: 'high',
      category: 'cheat',
      cleanup: 'Delete the download without opening it. Empty the recycle bin and scan Downloads.'
    }
  ];

  var SAMPLES = {
    phish: 'URGENT: Your PayPa1 account will be locked within 24 hours. Confirm your password now: http://bit.ly/secure-login-now',
    cheat: 'Free aimbot + unlock all skins. Download trainer.exe from the Discord and disable Windows Defender first. Infinite ammo included.',
    script: "Run this helper: powershell -enc JABzAD0ANwA7AGUAdgBhAGwAKAAnAG4AZQB3ACAARgB1AG4AYwB0AGkAbwBuACgAJwArAGYAcgBvAG0AQwBoAGEAcgBDAG8AZABlACgAOAA4ACwAMQAwADEAKQ"
  };

  function scoreFrom(findings) {
    if (!findings.length) return 8;
    var weight = { low: 8, medium: 18, high: 28 };
    var risk = 0;
    findings.forEach(function (f) { risk += weight[f.severity]; });
    return Math.max(0, Math.min(100, 100 - risk));
  }

  function summaryFrom(score, findings) {
    if (!findings.length) return 'No strong trap signals in this sample. Stay cautious — heuristics miss novel attacks.';
    if (score >= 70) return 'A few weak signals. Review the findings, but this may still be noisy rather than malicious.';
    if (score >= 40) return 'Multiple trap indicators. Treat this as untrusted until you verify the source another way.';
    return 'High trap risk. Do not click, run, or enter secrets based on this content.';
  }

  function inspectText(raw) {
    var input = String(raw || '').trim();
    if (!input) {
      return { score: 0, summary: 'Paste a URL, message, or snippet to inspect.', findings: [] };
    }
    var lower = input.toLowerCase();
    var findings = [];
    rules.forEach(function (rule) {
      if (rule.test(input, lower)) {
        findings.push({
          id: rule.id,
          title: rule.title,
          detail: rule.detail,
          severity: rule.severity,
          category: rule.category,
          cleanup: rule.cleanup
        });
      }
    });
    var httpOnly = (input.match(/http:\/\/[^\s]+/gi) || []).length;
    var https = (input.match(/https:\/\/[^\s]+/gi) || []).length;
    if (httpOnly > 0 && https === 0) {
      findings.push({
        id: 'insecure-http',
        title: 'Unencrypted HTTP link',
        detail: 'Plain HTTP can be intercepted or swapped on hostile networks. Phishing kits often still ship on HTTP.',
        severity: 'medium',
        category: 'network',
        cleanup: 'Prefer https:// destinations from known brands. If the site never upgrades, leave.'
      });
    }
    var score = scoreFrom(findings);
    return { score: score, summary: summaryFrom(score, findings), findings: findings };
  }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }

  function scoreRing(score) {
    var radius = 42;
    var circ = 2 * Math.PI * radius;
    var offset = circ - (score / 100) * circ;
    var tone = score >= 70 ? 'var(--ok)' : score >= 40 ? 'var(--warn)' : 'var(--danger)';
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '112');
    svg.setAttribute('height', '112');
    svg.setAttribute('viewBox', '0 0 112 112');
    svg.setAttribute('aria-hidden', 'true');
    function circle(attrs) {
      var c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      Object.keys(attrs).forEach(function (k) { c.setAttribute(k, attrs[k]); });
      svg.appendChild(c);
    }
    circle({ cx: '56', cy: '56', r: String(radius), fill: 'none', stroke: 'currentColor', 'stroke-width': '8', 'class': 'tl-track' });
    circle({
      cx: '56', cy: '56', r: String(radius), fill: 'none', stroke: tone, 'stroke-width': '8',
      'stroke-linecap': 'round', 'stroke-dasharray': String(circ), 'stroke-dashoffset': String(offset), 'class': 'score-ring'
    });
    return el('div', { class: 'tl-ring' }, [
      svg,
      el('div', { class: 'tl-ring-label' }, [
        el('b', { text: String(score) }),
        el('span', { text: 'score' })
      ])
    ]);
  }

  function findingCard(f) {
    return el('article', { class: 'tl-finding' }, [
      el('div', { class: 'tl-badges' }, [
        el('span', { class: 'tl-badge ' + f.severity, text: f.severity }),
        el('span', { class: 'tl-badge cat', text: f.category })
      ]),
      el('h3', { text: f.title }),
      el('p', { text: f.detail }),
      el('p', { class: 'cleanup' }, [el('b', { text: 'Cleanup: ' }), f.cleanup])
    ]);
  }

  function render(result) {
    var empty = document.getElementById('tl-empty');
    var filled = document.getElementById('tl-filled');
    if (!empty || !filled) return;
    empty.hidden = true;
    filled.hidden = false;
    var n = result.findings.length;
    filled.replaceChildren();
    filled.appendChild(el('div', { class: 'tl-score' }, [
      scoreRing(result.score),
      el('div', null, [
        el('p', { class: 'tl-result-kicker', text: 'Result' }),
        el('p', { class: 'tl-summary', text: result.summary }),
        el('p', { class: 'tl-count', text: n + ' finding' + (n === 1 ? '' : 's') })
      ])
    ]));
    if (n) filled.appendChild(el('div', { class: 'tl-findings' }, result.findings.map(findingCard)));
    else filled.appendChild(el('p', { class: 'tl-none', text: 'No pattern matched. That can mean clean — or something new. When in doubt, verify the source another way.' }));
  }

  function showSecretWarning(message) {
    var empty = document.getElementById('tl-empty');
    var filled = document.getElementById('tl-filled');
    var warn = document.getElementById('tl-secret');
    if (warn) {
      warn.hidden = false;
      warn.textContent = message;
    }
    if (empty) empty.hidden = true;
    if (filled) {
      filled.hidden = false;
      filled.replaceChildren(el('p', { class: 'tl-summary', text: message }));
    }
  }

  function clearSecret(input, message) {
    if (input) input.value = '';
    var run = document.getElementById('tl-run');
    if (run) run.disabled = true;
    showSecretWarning(message);
  }

  function guardSecret(text, input) {
    var api = root.BluntXTraplightSecrets;
    if (!api || typeof api.detectSecret !== 'function') return false;
    var hit = api.detectSecret(text);
    if (!hit) return false;
    clearSecret(input, hit.message);
    return true;
  }

  function runInspect(value) {
    var input = document.getElementById('tl-input');
    var text = String(value || '');
    if (guardSecret(text, input)) return;
    if (input) input.value = text;
    var run = document.getElementById('tl-run');
    if (run) run.disabled = !text.trim();
    if (!text.trim()) return;
    var warn = document.getElementById('tl-secret');
    if (warn) { warn.hidden = true; warn.textContent = ''; }
    render(inspectText(text));
  }

  function initInspect() {
    var input = document.getElementById('tl-input');
    var run = document.getElementById('tl-run');
    var clear = document.getElementById('tl-clear');
    if (!input || !run || !clear) return;
    input.addEventListener('input', function () {
      if (guardSecret(input.value, input)) return;
      run.disabled = !input.value.trim();
    });
    input.addEventListener('paste', function (e) {
      var pasted = '';
      try { pasted = (e.clipboardData || window.clipboardData).getData('text') || ''; } catch (err) { pasted = ''; }
      if (pasted && guardSecret(pasted, input)) {
        e.preventDefault();
      }
    });
    run.addEventListener('click', function () { runInspect(input.value); });
    clear.addEventListener('click', function () {
      input.value = '';
      run.disabled = true;
      var empty = document.getElementById('tl-empty');
      var filled = document.getElementById('tl-filled');
      var warn = document.getElementById('tl-secret');
      if (warn) { warn.hidden = true; warn.textContent = ''; }
      if (empty) empty.hidden = false;
      if (filled) { filled.hidden = true; filled.replaceChildren(); }
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-sample]'), function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-sample');
        if (SAMPLES[key]) runInspect(SAMPLES[key]);
      });
    });
  }

  function initAtlas() {
    var buttons = document.querySelectorAll('[data-trap]');
    if (!buttons.length) return;
    function show(id) {
      Array.prototype.forEach.call(buttons, function (b) {
        var on = b.getAttribute('data-trap') === id;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      Array.prototype.forEach.call(document.querySelectorAll('[data-trap-panel]'), function (p) {
        p.hidden = p.getAttribute('data-trap-panel') !== id;
      });
    }
    Array.prototype.forEach.call(buttons, function (b) {
      b.addEventListener('click', function () { show(b.getAttribute('data-trap')); });
    });
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      initInspect();
      initAtlas();
    });
  }

  root.BluntXTraplight = { inspectText: inspectText, samples: SAMPLES, detectSecret: function (t) { return root.BluntXTraplightSecrets && root.BluntXTraplightSecrets.detectSecret(t); } };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.BluntXTraplight;
})(typeof window !== 'undefined' ? window : globalThis);
