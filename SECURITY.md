# Security

BluntX (https://bluntx.fun) is a static, client-side token risk checker with an optional browser extension.

## What BluntX will never do

- Ask you to connect a wallet, sign a transaction, or share a seed phrase or private key.
- Ask for an account, a password or payment.
- Send your searches to a BluntX server. There is no BluntX server. BluntX does not store your searches or ask for a wallet. Checks run in your browser and are sent to public data providers (DexScreener, RugCheck, GoPlus and honeypot.is), which receive the address you check and your IP.

If something claiming to be BluntX asks for any of the above, it is not BluntX.

## How the site is hardened

- Strict Content-Security-Policy: scripts and styles load only from bluntx.fun (no inline code, no `eval`); network requests are limited to the public data APIs the checker uses; `object-src 'none'`, `base-uri 'self'`. `form-action` is `'none'` on the checker, Traplight, Contract Lab, and document pages. The homepage scan form uses `form-action 'self'` so it can open the scanner.
- No third-party scripts, fonts, analytics, trackers or CDNs. Everything is self-hosted.
- `Referrer-Policy: no-referrer`; external links use `rel="noopener noreferrer"`.
- API data is inserted into the page as text only, never as HTML. Links and images from API data are allowed only for known hosts over HTTPS.
- Address input is length-limited and validated against strict per-chain formats before any request is made.
- Frame-busting script to prevent clickjacking (GitHub Pages cannot send a `frame-ancestors` header).
- The service worker caches only the site's own files and never intercepts API requests.
- HTTPS is issued and enforced on bluntx.fun.

## Browser extension

- Manifest V3, no remote code, extension-page CSP `script-src 'self'; object-src 'none'`.
- Permissions: `storage`, `scripting`, `sidePanel` and `contextMenus`. Host access is limited to the supported trading and explorer sites listed on /extension.html, plus api.dexscreener.com and api.rugcheck.xyz.
- It reads token or contract addresses on a supported tab you switch on, or from a pasted or selected address, and never touches wallets or transactions. Page content and API data are inserted as text, never as HTML.

## Wallet Shield extension

- Readable source is in `bluntx-wallet-shield/`. Permissions: `storage` and `activeTab`.
- It explains EVM signing requests when it can read them, and always passes the original request through. A fault in Wallet Shield must not block, change, or delay another site's wallet actions.
- Request details stay on the device. The popup uses `textContent` only.

## Reporting a vulnerability

Please report privately by direct message to [@BluntXfun](https://x.com/BluntXfun). Please do not open a public issue for security reports. See also `/.well-known/security.txt`.
