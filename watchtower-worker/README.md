# BluntX Watchtower — Step 1

Watchtower looks at a short list of tokens about every 15 minutes. It sends a message to **one private Telegram channel** only when something on this list changes:

- the **liquidity in all pools added together** falls by half or more
- the **total supply** changes
- **who controls the token** changes (who can mint, who can freeze, or who owns the contract)

A message is a note about a change. It is not advice to buy or sell. It is not a promise that something bad happened.

This folder does not change the website menu, the homepage, the Scanner, or Traplight.

## Read this before you turn it on

- **Do not merge this pull request yet.** Merging into `main` updates the live site, bluntx.fun. You do that yourself, when you want to.
- **This build does not deploy the worker and does not create a Telegram bot.** Alerts start only after you deploy the worker in Cloudflare, yourself.
- Merging the site and deploying the worker are different. Merging publishes these files as plain files on the website. It does **not** start the checks. The checks start only when the Cloudflare worker is deployed.
- The bot token is a password. It goes in a Cloudflare secret. It must never be typed into a file in this repo, a GitHub comment, or a chat.
- Send alerts to **one private test channel** only. Do not add a public channel in this step.

## What a message looks like

This is a made-up example. The address is not a real token.

```
Watchtower · Liquidity fell
Severity: high

Token: EXAMPLE (Solana)
Address: ExampleMint111111111111111111111111111111

Liquidity across all pools: $41,200 → $6,900 (-83%)
Pools that moved:
- Fell: raydium EXAMPLE/SOL — $40,000 → $1,000
- Rose: meteora EXAMPLE/USDC — $1,200 → $5,900
Between: 7 Dec, 10:15 IST (7 Dec, 04:45 UTC) and 7 Dec, 10:30 IST (7 Dec, 05:00 UTC)
Source: DexScreener (all pools for this token) · fetched 7 Dec, 10:30 IST (7 Dec, 05:00 UTC)

What this can mean: liquidity was removed, or it moved to a pool DexScreener does not list.
It does not prove a rug pull.

Check now: https://bluntx.fun/scanner/#solana:ExampleMint111111111111111111111111111111

Watchtower checks every 15 minutes and can miss changes in between. This is not a real-time alert.
Not financial advice. BluntX never asks for keys or seed phrases.
```

Every message has:

- a **severity**: `high`, `medium`, or `low`
- the **before** and **after** numbers
- **which pools moved**, when the change is liquidity
- the **source** and the **time** (India time, IST, and UTC)
- a **“can mean”** line and a **“does not prove”** line
- a **Scanner** link
- the **15 minute** check, and a line that this is **not real-time**
- **not financial advice**, and that BluntX **never asks for keys** or a seed phrase

Times are in IST because that is the time in the plan, with UTC beside them.

### How serious the message is

| What changed | Severity |
| --- | --- |
| Liquidity across all pools fell by **80% or more**, or a fall of at least half left **$1,000 or less** | high |
| Liquidity across all pools fell by **at least half**, and it is not in the row above | medium |
| Supply **grew by 5% or more**, or grew from zero | high |
| Supply grew by less than that, but by **at least 0.1%**, or supply **shrank** by at least 0.1% | medium |
| A control was **removed** (mint or freeze turned off, or the owner was really renounced) | low |
| A control **moved to a new address**, or a new address **gained** a control | high |
| The owner address became empty or a burn address, **but GoPlus says ownership can be taken back**, or there is a **hidden owner** | high |
| A source **failed twice in a row** (“couldn’t check”) | low |

A move of liquidity from one pool to another does **not** alert if the **total** stays up. The message names the pools that fell, rose, appeared, or disappeared, so a pump.fun graduation is visible instead of looking like a rug.

A drop is ignored when the old total was under **$1,000**, so dust does not page you. These bars are in `src/settings.js` if you ever need to change them. You do not need to change them to start.

There is **no price** in any message. Watchtower does not score how often something happens, and it does not look for patterns.

## The three checks

1. **Liquidity.** DexScreener’s list of **every pool** for that token on that chain. The dollars are added up. One pool falling is not enough if another pool rose by the same amount.
2. **Supply.** On Solana, the supply stored on the mint account (the same number a supply lookup returns). On Base and Ethereum, a `totalSupply` call to a public RPC.
3. **Control.** On Solana, mint authority and freeze authority, from that same mint account. On Base and Ethereum, the owner address from GoPlus, the same source the Scanner uses.

The first successful check only **saves a starting picture**. It does not send a “changed” message. A message comes on a **later** check.

If the same change type already sent a message for that token in the last **6 hours**, it waits. A different type can still send. If Telegram does not accept the message, it is kept and tried on the next run. The 6 hours start when the message actually goes out.

If a source fails **once**, Watchtower stays quiet and keeps the old number. It does not pretend liquidity fell to zero. If the **same** check fails **again** on the next run, you get a low “couldn’t check” message. Silence is not good news, and a failed lookup is not proof that the token changed.

## Free Cloudflare limits, and how this stays under them

Checked against Cloudflare’s free Workers limits (the plan’s figures from 6 December 2026; limits can change).

| Limit | Free plan | This worker |
| --- | --- | --- |
| Requests | 100,000 a day | About **96** cron runs a day, plus opening the status page |
| CPU time | **10 ms** per run | Waiting on the network does **not** count. The code only adds and compares. Do not watch tokens with a huge number of pools (USDC, WETH, and similar). A reply over about 120 KB is treated as “couldn’t check”, not as a drop. |
| Outgoing calls | **50** per run | At most 20 DexScreener calls + 20 GoPlus calls + 1 Solana call + 2 chain calls = 43, before Telegram. Sending stops at **48** so a burst of messages waits for the next run. |
| Cron schedules | **5** per account | This uses **1** (`*/15 * * * *`) |
| KV reads | 100,000 a day | **1** per run (about 96 a day) |
| KV writes | **1,000** a day | **1** per run, one snapshot, one key (about 96 a day) |
| Same KV key | 1 write per second | Writes are 15 minutes apart |

Do not move this to a paid plan for Step 1. If a run is cut off for CPU, remove the busy token.

## Where the numbers come from

No API keys are stored in the code.

| Source | Used for | Rate limit |
| --- | --- | --- |
| [DexScreener](https://api.dexscreener.com) token-pairs | Every pool’s liquidity, for Solana, Base, and Ethereum | No key. DexScreener’s profile and boost endpoints are 60 requests a minute. The pairs endpoint’s limit is **not published** (as in the plan, checked 6 Dec 2026). This worker calls it at most **once per token every 15 minutes** (about 1–2 a minute at 20 tokens) and **does not retry in a loop**. |
| Solana RPC `https://solana-rpc.publicnode.com` | One batched mint read: supply, mint authority, and freeze authority together | Solana’s own public RPC is about **100 requests per 10 seconds** per IP, and Solana says it is not for production. This worker makes **one** call every 15 minutes, not one call per token. |
| Base RPC `https://base-rpc.publicnode.com` and Ethereum RPC `https://ethereum-rpc.publicnode.com` | `totalSupply` and decimals, one batch per chain | Public and rate-limited. **One** batch per chain every 15 minutes. |
| [GoPlus](https://api.gopluslabs.io) token security | Owner address on Base (`8453`) and Ethereum (`1`) only | Free tier is about **30 calls a minute**. The free API does not reliably accept many addresses in one call, so this worker asks **one token at a time**. At most 20 calls every 15 minutes. No retry loop. The plan says to get written permission before paid or heavy use. This volume is a light check, like a few Scanner lookups. |

The worker does not call RugCheck or honeypot.is. Those are not needed for these three checks.

## What you need

- An iPhone with Telegram and Safari is enough for the path below.
- A free Cloudflare account.
- The bot token from @BotFather, kept private.
- The chat id of **one private** channel.

The little “edit code” box in the Cloudflare dashboard **cannot** run this worker. The program is several files that Wrangler joins. **Do not paste one file into that box.** Connecting the GitHub repo from the dashboard is the phone path. The terminal path needs a computer. That is the only part that truly needs a computer, and only if the GitHub connection is too hard on the phone.

## Part 1 — Telegram (on your iPhone)

1. Open Telegram.
2. Search for **@BotFather**. The name must be exactly BotFather, with a verified tick. If a different bot asks for a token, leave.
3. Send `/newbot`.
4. When it asks for a name, type `BluntX Watchtower test`.
5. When it asks for a username, it must end in `bot`. Example: `bluntx_watchtower_test_bot`. If that name is taken, add a few numbers.
6. BotFather replies with a **token** that looks like `123456789:AA...`. That is a password.
   - Copy it into a private note that only you can open.
   - Do not email it, do not put it in GitHub, and do not send it to any person or any other bot.
7. Create a **private** channel: New Channel → name it `BluntX Watchtower test` → choose **Private**. Do not make it public.
8. Add **your new bot** as an administrator, and allow it to **post messages**.
9. Get the chat id without pasting the token into a website:
   - In that channel, add the bot named exactly **@getidsbot**.
   - It should post a number that starts with **-100**.
   - Copy the **whole** number, including the minus sign. That is the chat id.
   - Remove @getidsbot from the channel after you copy it.
   - If any bot asks you to paste your BotFather token, do not do it.
10. If @getidsbot does not reply, use a **private** Safari tab as a backup:
    - Post the word `hello` in your channel.
    - Open `https://api.telegram.org/bot` then paste the token, then `/getUpdates` with no spaces. The full link contains your token, so do not share the page.
    - Find `"id":-100...` inside `"chat"`.
    - Close the private tab so the token is not left in Safari history.

## Part 2 — Cloudflare account (phone browser)

1. In Safari, open `https://dash.cloudflare.com`.
2. Create a free account and confirm the email.
3. If a page asks for a credit card, stop. This step uses the **free** Workers plan. Do not add a card for Step 1.
4. If a button is missing, use Safari’s **Request Desktop Website**. The dashboard is cramped on a phone.

## Part 3 — Create the snapshot store (phone)

1. In the dashboard, open **Storage & databases** → **KV** (it may be under Workers).
2. Create a namespace named `watchtower-snapshot`.
3. Copy its **id**. It is a long id, not a password. People cannot read your data with only that id.
4. You will paste it into `watchtower-worker/wrangler.toml` in Part 4. You will **not** paste the Telegram token into that file.

## Part 4 — Put the KV id on this branch (phone)

Do this on the **watchtower branch**, not on `main`. A commit on `main` updates the live website. A commit on this branch does not.

1. On GitHub, open this pull request’s branch.
2. Open `watchtower-worker/wrangler.toml`.
3. Tap the pencil.
4. Replace `REPLACE_WITH_KV_NAMESPACE_ID` with the id you copied.
5. Replace `REPLACE_WITH_KV_PREVIEW_ID` with the **same** id if the KV page only showed one id.
6. Commit that change **to this same branch**.
7. Check the file still has **no** bot token and **no** chat id.

## Part 5 — Deploy the worker from the dashboard (phone)

Do this when you are ready to try alerts. You can do it before you merge the website.

1. In Cloudflare: **Workers & Pages** → **Create**.
2. Choose to **connect GitHub** and pick the `bluntx.fun` repo. Allow Cloudflare to read the repo. Do not give it the bot token.
3. Project name: `bluntx-watchtower`.
4. Set the **root directory** to `watchtower-worker`.
5. Set the **production branch** to **this pull request’s branch**, not `main`, if you have not merged yet. That deploys the worker without publishing the website.
6. Deploy. The build reads `wrangler.toml`, including the 15-minute schedule and the KV binding named `SNAPSHOT`.
7. If the build says the KV id is invalid, Part 4 was skipped or the id was copied wrong. Fix the file on the branch. The build can run again. Do not put the bot token in the file to “make it pass”.

## Part 6 — Secrets and the watchlist (phone)

In the worker → **Settings** → **Variables and Secrets**:

1. Add `TELEGRAM_BOT_TOKEN`. Type: **Secret** (encrypted). Paste the token from BotFather.
2. Add `TELEGRAM_CHAT_ID`. Type: **Secret**. Paste the chat id, including the minus sign.
3. Add `WATCHLIST_JSON`. Type: **plain text**, not a secret. Token addresses are already public. Paste a list, or leave this for a moment and use `[]`.

Start with **one** token. You can copy this and change it later. This is BONK, a well-known Solana token, so you can see the worker run. You should **not** expect a change message soon, because its liquidity rarely falls by half in 15 minutes.

```json
[
  {"chain":"solana","address":"DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263","name":"BONK"}
]
```

Rules for that box:

- Use straight `"` quotes, not curly quotes from Notes.
- No comma after the last item.
- `chain` is `solana`, `base`, or `ethereum`.
- At most **20** tokens. Extra rows are skipped, and you get one low “watchlist problem” message.
- If `WATCHLIST_JSON` is set, it **wins** over `watchlist.json`. The example file `watchlist.example.json` is never read by the worker. It is only a sample.
- `watchlist.json` in the repo is an empty list on purpose.

More samples (Base and Ethereum) are in `watchlist.example.json`.

## Part 7 — Check the schedule (phone)

1. Open the worker → **Settings** → **Triggers** (or Cron Triggers).
2. Confirm there is a trigger `*/15 * * * *`. That is minute 0, 15, 30, and 45 of every hour.
3. If it is missing, add that exact text. The free plan allows 5 cron triggers on the **whole account**. This uses one.
4. Open the `….workers.dev` link the dashboard shows. You should see `{"ok":true,...}`. That only means the code is uploaded. It does not list your tokens, and it does not run a check.
5. Wait until the next quarter hour, then look at the worker’s **metrics** or logs. You want about one run. A run with an empty list, or a first look at a token, **does not** send Telegram.

You will not get a “changed” message until a later check sees one of the three changes, or a source has failed twice (about 30 minutes of failures). No message does **not** mean nothing happened. The checks can miss anything that changes between runs.

## Part 8 — Needs a computer

Use this only if connecting GitHub in the dashboard does not work. You still create the Telegram bot, the Cloudflare account, the KV namespace, and the secrets on the phone.

From the `watchtower-worker` folder, after the KV id is in `wrangler.toml`:

```bash
npm test
npx wrangler login
npx wrangler deploy
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

`wrangler secret put` asks you to paste. The paste is hidden and is not written into a file. Set `WATCHLIST_JSON` in the dashboard as plain text (Part 6). Do not put it in `wrangler.toml`.

`npm test` runs the made-up checks in `test/`. It does not call DexScreener, Telegram, or a chain. Those tests already ran for this pull request.

## Change the list later

Edit the `WATCHLIST_JSON` variable and save. The next 15-minute run uses it. You do not redeploy the website. A token’s first good check only saves the starting picture.

To stop alerts, turn off the cron trigger or delete the worker in Cloudflare. The website keeps working.

## If the token leaks

1. Open @BotFather.
2. Send `/revoke`.
3. Pick this bot.
4. Put the **new** token only in the Cloudflare secret `TELEGRAM_BOT_TOKEN`.
5. Delete the old token from notes and from Safari.

## If something goes wrong

| What you see | What it usually means |
| --- | --- |
| Telegram HTTP 401 | The bot token is wrong or was revoked. |
| Telegram HTTP 400, chat not found | The chat id is wrong, or the minus sign was left off. |
| Telegram HTTP 403 | The bot is not an admin, or it is not allowed to post. |
| “Couldn’t check” | That source failed twice. It does not mean the token changed. |
| No messages at all | Normal at the start. The first good check only saves a picture. The change also has to pass the bars above, and the same type waits 6 hours. |
| Worker page says `ok: true` but nothing else happens | The code is uploaded. Look at metrics for a run every 15 minutes, and check the cron trigger and the KV binding name `SNAPSHOT`. |
| Log says `SNAPSHOT binding is missing` | The KV namespace is not connected as `SNAPSHOT`. Nothing is checked, and no alert is sent. |
| Exceeded CPU time | That token has too many pools. Remove it. Do not buy a paid plan for this step. |
| `KV put() limit exceeded` | Something else on the Cloudflare account is writing a lot. This worker writes about 96 times a day. |
| Build failed on `REPLACE_WITH_KV` | The placeholder id is still in `wrangler.toml`. |
| `WATCHLIST_JSON is not valid JSON` | Straight quotes, and no comma after the last item. |

## What this step does not do

- No public channel, and no commands such as `/watch`. That is a later step.
- No price alerts, no “top” lists, and no buy or sell wording.
- No claim that it is real-time. It can miss changes between checks.
- No frequency counts, pattern detection, or anomaly scores.
- It never asks for a wallet, a seed phrase, or a private key.

## Files

| File | What it is |
| --- | --- |
| `src/settings.js` | The bars (50%, 6 hours, 20 tokens, and the rest) |
| `src/rules.js` | The three checks, as plain functions |
| `src/decide.js` | Compares this run with the last saved picture |
| `src/run.js` | Fetches data, sends Telegram, writes the snapshot once |
| `src/index.js` | The worker entry Wrangler runs |
| `watchlist.json` | Empty list. Edit this or set `WATCHLIST_JSON` |
| `watchlist.example.json` | Samples only. Not read by the worker |
| `wrangler.toml` | Cron, KV binding, placeholders. No secrets |
| `test/` | Made-up before/after cases |
