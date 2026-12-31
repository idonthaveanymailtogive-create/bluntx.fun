#!/usr/bin/env python3
"""Single source for the site menu (header, phone slide-out panel, desktop nav).

Every page repeats the same <header>, so edit the menu HERE and run:

    python3 scripts/menu.py

It rewrites the header of every page in place (safe to run again) and keeps the
footer X link in step with X_URL. No build step is needed to serve the site.
"""
import pathlib
import re
import sys

# ---- Things you may want to change -------------------------------------------------
X_URL = "https://x.com/BluntXfun"  # the X (Twitter) link in the menu and footer. Change it here only.
# ------------------------------------------------------------------------------------

ROOT = pathlib.Path(__file__).resolve().parent.parent

# Live tools. "ext" is the "Get extension" link, or None when the tool has no extension.
TOOLS = [
    {"id": "checker", "name": "Token Checker", "open": "/scanner/", "ext": "/extension.html",
     "guide": "/tools/token-checker/guide.html", "status": "/tools/token-checker/status.html",
     "suggest": "/tools/token-checker/suggestions.html"},
    {"id": "traplight", "name": "Traplight", "open": "/traplight/", "ext": None,
     "guide": "/tools/traplight/guide.html", "status": "/tools/traplight/status.html",
     "suggest": "/tools/traplight/suggestions.html"},
    {"id": "markets", "name": "Markets", "open": "/markets/", "ext": None,
     "guide": "/tools/markets/guide.html", "status": "/tools/markets/status.html",
     "suggest": "/tools/markets/suggestions.html"},
    {"id": "shield", "name": "Wallet Shield", "open": "/wallet-shield/", "ext": "/wallet-shield/#download",
     "guide": "/wallet-shield/#guide", "status": "/tools/wallet-shield/status.html",
     "suggest": "/tools/wallet-shield/suggestions.html"},
    {"id": "contract", "name": "Contract Lab", "open": "/contract-lab/", "ext": None,
     "guide": "/contract-lab/#guide", "status": "/tools/contract-lab/status.html",
     "suggest": "/tools/contract-lab/suggestions.html"},
]
SOON = [("Watchtower", "Coming soon / private pilot")]

CHEV = ('<svg class="bx-acc-chev" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" '
        'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>')
X_ICON = ('<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>')
BRAND = ('<a class="bx-brand" href="/" aria-label="BluntX home">\n'
         '{i}  <svg class="bx-mark" viewBox="0 0 32 32" aria-hidden="true">\n'
         '{i}    <path d="M16 3.2 26.4 7.4v7.1c0 6.1-4.1 10.6-10.4 12.8C9.7 25.1 5.6 20.6 5.6 14.5V7.4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>\n'
         '{i}    <path class="bx-mark-x" d="M11.2 11.2 20.8 20.8M20.8 11.2 11.2 20.8" fill="none" stroke-width="1.8" stroke-linecap="round"/>\n'
         '{i}  </svg>\n'
         '{i}  <span class="bx-brand-name">BLUNT<span>X</span></span>\n'
         '{i}</a>')


def tools_accordion(prefix, indent):
    """Accordion of tools. Every tool starts collapsed; script.js keeps one open at a time."""
    i = " " * indent
    out = [f'{i}<div class="bx-acc" data-bx-acc>', f'{i}  <ul class="bx-acc-list">']
    for t in TOOLS:
        bid, sid = f"{prefix}-btn-{t['id']}", f"{prefix}-sub-{t['id']}"
        out.append(f'{i}    <li class="bx-acc-item">')
        out.append(f'{i}      <button type="button" class="bx-acc-btn" id="{bid}" aria-expanded="false" aria-controls="{sid}"><span>{t["name"]}</span>{CHEV}</button>')
        out.append(f'{i}      <ul class="bx-acc-sub" id="{sid}" role="list" aria-labelledby="{bid}" hidden>')
        out.append(f'{i}        <li><a href="{t["open"]}">Open tool</a></li>')
        if t["ext"]:
            out.append(f'{i}        <li><a href="{t["ext"]}">Get extension</a></li>')
        out.append(f'{i}        <li><a href="{t["guide"]}">Guide</a></li>')
        out.append(f'{i}        <li><a href="{t["status"]}">Status &amp; reliability</a></li>')
        out.append(f'{i}        <li><a href="{t["suggest"]}">Suggestions</a></li>')
        out.append(f'{i}      </ul>')
        out.append(f'{i}    </li>')
    for item in SOON:
        name, tag = item if isinstance(item, tuple) else (item, "Coming soon")
        out.append(f'{i}    <li class="bx-acc-soon"><span>{name}</span><span class="bx-soon-tag">{tag}</span></li>')
    out += [f'{i}  </ul>', f'{i}</div>']
    return "\n".join(out)


def header_html():
    brand6 = BRAND.format(i="      ")
    brand14 = BRAND.format(i="                ")
    return f'''<header class="bx-nav" id="bx-nav">
    <div class="bx-nav-in">
      {brand6}
      <nav class="bx-links" aria-label="Main" data-bx-menu>
        <a href="/">Home</a>
        <div class="bx-dd" id="bx-dd">
          <button type="button" class="bx-dd-btn" id="bx-dd-btn" aria-expanded="false" aria-controls="bx-dd-panel"><span>Tools</span>{CHEV}</button>
          <div class="bx-dd-panel" id="bx-dd-panel" hidden>
{tools_accordion("d", 12)}
          </div>
        </div>
        <a href="/faq.html">About</a>
        <a class="bx-x" href="{X_URL}" target="_blank" rel="noopener noreferrer" aria-label="BluntX on X (opens in a new tab)">{X_ICON}</a>
      </nav>
      <div class="bx-nav-end">
        <button type="button" class="bx-theme" id="bx-theme" aria-label="Switch to light theme">
          <svg class="bx-icon bx-icon-sun" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
            <circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/>
          </svg>
          <svg class="bx-icon bx-icon-moon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 14.5A7.5 7.5 0 0 1 9.5 4 7 7 0 1 0 20 14.5z"/>
          </svg>
        </button>
        <a class="bx-launch" href="/scanner/" aria-label="Scan a token"><span class="bx-launch-full">Scan a token</span><span class="bx-launch-short">Scan</span></a>
        <details class="bx-drawer" id="bx-drawer">
          <summary class="bx-menu" id="bx-menu" aria-controls="bx-panel" aria-expanded="false" aria-label="Open menu">
            <span class="bx-burger" aria-hidden="true"><span></span><span></span><span></span></span>
          </summary>
          <div class="bx-drawer-layer">
            <button type="button" class="bx-scrim" id="bx-scrim" aria-label="Close menu"></button>
            <div class="bx-panel" id="bx-panel" role="dialog" aria-modal="true" aria-label="Menu">
              <div class="bx-panel-top">
                {brand14}
                <button type="button" class="bx-panel-close" id="bx-panel-close" aria-label="Close menu">
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
                </button>
              </div>
              <a class="bx-launch bx-launch-block" href="/scanner/">Scan a token</a>
              <nav class="bx-panel-nav" aria-label="Mobile" data-bx-menu>
                <a class="bx-row-link" href="/">Home</a>
                <p class="bx-panel-label" id="bx-tools-label">Tools</p>
{tools_accordion("m", 16)}
              </nav>
              <div class="bx-panel-foot" data-bx-menu>
                <a class="bx-row-link" href="/faq.html">About</a>
                <a class="bx-x" href="{X_URL}" target="_blank" rel="noopener noreferrer" aria-label="BluntX on X (opens in a new tab)">{X_ICON}</a>
              </div>
            </div>
          </div>
        </details>
      </div>
    </div>
  </header>'''


HEADER_RE = re.compile(r'<header class="bx-nav" id="bx-nav">.*?</header>', re.S)
FOOT_X_RE = re.compile(r'(<a class="bx-social" href=")[^"]*(")')


def sync():
    header = header_html()
    changed = []
    for p in sorted(ROOT.rglob("*.html")):
        if any(part in (".git", "node_modules", "tests") for part in p.relative_to(ROOT).parts):
            continue
        s = p.read_text(encoding="utf-8")
        if not HEADER_RE.search(s):
            continue
        n = HEADER_RE.sub(lambda m: header, s, count=1)
        n = FOOT_X_RE.sub(lambda m: m.group(1) + X_URL + m.group(2), n)
        if n != s:
            p.write_text(n, encoding="utf-8")
            changed.append(str(p.relative_to(ROOT)))
    print("updated:", ", ".join(changed) if changed else "nothing (already in sync)")


if __name__ == "__main__":
    sys.exit(sync() or 0)
