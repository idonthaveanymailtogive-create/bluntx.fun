# BluntX — Token risk checker

Source for https://bluntx.fun. Static site, no build step, hosted on GitHub Pages.

- Paste a contract or mint address (or a token page link) and get a **Low risk**, **Caution** or **High risk** rating, a points-based risk score and plain-English findings. A rating is a signal, not a guarantee of safety or of complete accuracy.
- Solana, EVM chains, Tron and Sui get a full contract safety check. TON, Hyperliquid and Aptos get market data only (no contract safety check).
- BluntX does not store your searches or ask for a wallet. Checks run in your browser and are sent to public data providers (DexScreener, RugCheck, GoPlus and honeypot.is), which receive the address you check and your IP. These tools are early and still being tested with a limited setup. If you are not comfortable with that, please don't use them.
- Pages: `/` (home), `/scanner/` (BluntX Scanner), `/traplight/` (BluntX Traplight), `/markets/` (BluntX Markets, beta; open the URL directly, it is not in the menu), `/how.html`, `/extension.html`, `/faq.html`, `/whitepaper.html`.
- Installable as a web app (`manifest.webmanifest`, `sw.js`); the service worker caches only the site's own files.
- Browser extension (beta): `bluntx-extension.zip`, Chrome load-unpacked. Rates coins on supported trading and explorer sites with the same labels and points model; on other sites, paste or select an address.
- Whitepaper: `whitepaper.html` / `whitepaper.pdf`.

Run locally: `python3 -m http.server 8765`, then open http://localhost:8765
Deep link: `https://bluntx.fun/scanner/#<address>` or `#<chain>:<address>` (e.g. `#base:0x…`). A token hash on the homepage is forwarded to the scanner.
Markets: http://localhost:8765/markets/?a=<address> and an optional `&chain=solana`, `base` or `ethereum`. With no chain, an 0x address is read on Base and Ethereum.

Markets wording check, before a Markets change:

    node tests/markets-words.js
    node tests/markets-checks.js

`tests/markets-words.js` reads the Markets page files and fails if banned words appear. The word list is in that file. `tests/markets-checks.js` checks the five reliability rules and the chain choice.

X: [@BluntXfun](https://x.com/BluntXfun)
