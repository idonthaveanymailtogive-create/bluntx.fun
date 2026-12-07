# Contract Lab lookup

This folder is a small Cloudflare Worker. The Contract Lab page asks it for published contract source. The Worker asks Etherscan. The Etherscan key stays here, in Cloudflare. It is never in the page and never in GitHub.

The page is at `https://bluntx.fun/contract-lab/?a=<address>&chain=base` (or `chain=ethereum`).

Until you paste the Worker address into `contract-lab/config.js`, the page says **Contract Lab isn't switched on yet**. That is the right state. Leave it that way until the steps below are done.

The site menu still says Contract Lab is Coming soon. That is on purpose. Do not edit `scripts/menu.py` for this. Editing the menu rewrites every page.

You can do almost all of this on an iPhone, in Safari. One step, pasting the Worker code, is awkward on a phone. That step is marked. If the paste fails, use a computer for that step only. Do not send the API key in the same message as the code.

## 1. Get a free Etherscan key (phone)

1. Open Safari and go to [https://etherscan.io/register](https://etherscan.io/register).
2. Create a free account. Confirm the email. You can do that in Mail.
3. Sign in, then open [https://etherscan.io/myapikey](https://etherscan.io/myapikey).
4. Add a key. Name it `bluntx`.
5. Copy the key into the Notes app for a few minutes. You will paste it into Cloudflare in step 2, then delete it from Notes.
6. Do not put the key in GitHub, in a text to anyone, in `config.js`, or in `wrangler.toml`.

Etherscan's rate-limit page ([https://docs.etherscan.io/rate-limits](https://docs.etherscan.io/rate-limits)) says the free plan allows **3 calls per second** and **100,000 calls per day**. At the daily cap, calls stop until the next day. The free plan has no overage fee. Their pricing page also marks the free plan for personal and research use. Read their terms if the site gets busy.

Their chain list ([https://docs.etherscan.io/supported-chains](https://docs.etherscan.io/supported-chains)) says **source and ABI work on every chain on the free plan**. The same table marks Base, BNB Chain, and HyperEVM as paid for other kinds of calls. This Worker only asks for source (`getsourcecode`). It does not ask for balances, holders, or prices.

## 2. Create the Worker (phone, with one awkward step)

1. Open [https://dash.cloudflare.com](https://dash.cloudflare.com) in Safari. Create a free account if you need one. Confirm the email.
2. Open **Workers & Pages** (it may be under Compute).
3. Create a Worker. Name it `bluntx-contract-lab`. Deploy the sample it offers. You will replace that sample next.
4. Open the Worker, then **Edit code**. The box of code is the awkward part on a phone.
5. Tap the code, choose **Select All**, delete it, and paste the whole file `contract-lab-worker/src/index.js` from this repo. On the iPhone, open that file on GitHub, tap **Raw**, tap the text, Select All, Copy, then paste into Cloudflare.
6. Deploy.

**If the paste does not land, or Deploy is off the screen, stop. This one step needs a computer.** Email yourself a link to the file, or open the repo on a computer, and paste it there. Do not email the API key with the file.

7. Open the Worker's **Settings**, then **Variables and Secrets**.
8. Add a variable. Type: **Secret** (not plain text). Name: `ETHERSCAN_API_KEY`. Value: the key from Notes.
9. Save and deploy if it asks.
10. Delete the key from Notes.

You do not need `wrangler.toml` for the phone path. The script already allows `https://bluntx.fun` and caches answers. The toml file is only for a computer later, and it has no key in it.

## 3. Check the Worker (phone)

1. Copy the address Cloudflare shows. It looks like `https://bluntx-contract-lab.<your-name>.workers.dev`.
2. Open that address in Safari. You should see a short note that the service is `contract-lab`, and the chains `base` and `ethereum`.
3. You should not see your API key. If you see the key, delete the Worker and start step 2 again.
4. Do not add `/source` in the address bar. That path only answers the real site, so Safari will say it only answers the BluntX site. That is expected.

## 4. Paste the Worker address into the page

Merging the Contract Lab pull request puts the page on the site in the **off** state. It does not turn the lookup on. The menu still says Coming soon.

Turning the lookup on is a second save, and only after step 3 looks right.

1. On GitHub, open `contract-lab/config.js` on the `main` branch (after the pull request is merged).
2. Tap the pencil.
3. Find `WORKER_URL`.
4. Put the `https://….workers.dev` address between the quotes. No slash at the end. No key. No `/source`.
5. Commit that change on `main`.

**Saving this file on `main` publishes it.** GitHub Pages serves `main`, so this is the moment the lookup switches on for everyone. Do it only when step 3 is clean.

6. Wait a minute. Open `https://bluntx.fun/contract-lab/` (the bluntx.fun address, not a github.io address). The "isn't switched on yet" box should be gone. The lookup only answers bluntx.fun.
7. Try a known contract. Ethereum USDC: `https://bluntx.fun/contract-lab/?a=0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48&chain=ethereum`
8. Then try Base USDC: `https://bluntx.fun/contract-lab/?a=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913&chain=base`

If Base says the source service refused this chain on the current plan, the free key did not cover that call. Ethereum can still work. Do not turn on a paid overage. A paid plan is a separate choice, and it is not required to keep the page in the off state.

## How this stays under the free limit

- One lookup of a new contract is **one** Etherscan call. The same contract for the next **6 hours** is **zero** calls. The Worker stores the answer.
- A contract with no published source is stored for **10 minutes**, then a later lookup can try again.
- Each visitor gets **8 new lookups a minute**. Repeat views of the same contract do not count.
- The Worker will not call Etherscan faster than about **twice a second**, under the free 3 per second cap. It does not retry in a loop.
- 100,000 calls would mean 100,000 **different** contracts in one day. A new site does not get near that.
- Only `getsourcecode` is allowed. Other Etherscan paths are refused before any call.

## Later chains

BNB Chain (chain id 56) and HyperEVM (chain id 999) are named in `contract-lab/chains.js` and in `LATER_CHAINS` in the Worker, and both are off. Etherscan's chain table marks them paid for general use. Leave them off until a real lookup works on your plan.

Turning one on is a small code change, in two files: set `enabled: true` in `contract-lab/chains.js`, and copy that chain into `ALLOWED_CHAINS` in `src/index.js`. Then deploy the Worker again and update the site. Easier on a computer. The tests check that those two lists match.

## Needs a computer

You do not need any of this for the first setup.

- **Pasting the Worker code**, if the phone editor will not take the paste. See step 2.
- **Wrangler.** From this folder, on a computer: `npx wrangler secret put ETHERSCAN_API_KEY`. Never put the key in `wrangler.toml` or in the command history you commit.
- **A custom domain** instead of `workers.dev`. The page already allows an https Worker address. A custom domain also means the browser policy on the page may need that host. Skip this.
- **Editing the menu** so Contract Lab is not "Coming soon". That is `scripts/menu.py`, and it rewrites every page. Do that only when you want the link in the header.

## What the page will not say

The page is a screen of published source. It is not an audit. It does not use a green tick. Its own sentences do not use the words safe, buy, sell, gem, or moon. A source line can still quote the contract's own names. Every finding says what was seen, what it can mean, and what it does not prove.
