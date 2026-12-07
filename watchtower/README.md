# BluntX Watchtower (Step 1)

Watchtower asks one question: **what changed after the last check?**

It looks at a short list of tokens (up to 20) on Solana, Base, and Ethereum. About every 15 minutes it checks three facts. If one of them changed, it sends a message to **one private Telegram channel**.

This folder is the program. It is not a page on the website. The menu, the homepage, the Scanner, and Traplight are unchanged.

## Read this before you turn it on

Merging this to `main` updates the files on bluntx.fun. It does **not** start the alerts.

Alerts start only when you deploy the Cloudflare Worker. That is a separate step, later, when you are ready. You do not have to deploy anything to read this.

Do not put the bot token, the chat id, or any other password in this folder, in GitHub, or in a chat. Those two values live only in Cloudflare's secret settings.

## What a message looks like

Every message has a level: **High**, **Medium**, or **Low**. It shows the old number and the new number, where the number came from, the time in India time (IST), what it can mean, and what it does not prove. It links to the Scanner. It says the check is about every 15 minutes, that a quiet period is not an all-clear, that this is not financial advice, and that BluntX never asks for keys or seed phrases.

| What changed | Level | Plain meaning |
| --- | --- | --- |
| Liquidity across **all pools** fell by half or more | High | Money in the pools dropped. The message names the pools that moved. |
| Total supply went up | High | New tokens appeared. That can dilute holders. |
| Total supply went down | Medium | Supply fell. That can mean a burn. |
| A control was revoked (given up) | Low | Usually good news. That holder should no longer be able to use it. |
| A control moved to a new address, or a new holder appeared | High | Someone new may be able to change the token. |
| It looks revoked, but GoPlus says it can be taken back | High | Do not treat that as good news. |
| A source failed twice in a row | Medium | "Couldn't check." Silence here is not good news. |
| The first reading for a token | Low | "First snapshot saved." Nothing to compare yet. |

Liquidity is the **sum of every pool** for that token, not just the biggest one. A pump.fun graduation, or a move from one pool to another, does not alert by itself if the total did not fall by half. If the total did fall, the message says which pools moved.

The three facts:

- **Liquidity.** Solana, Base, and Ethereum. From DexScreener, every pool.
- **Supply.** Solana: the mint account (the same supply `getTokenSupply` returns, read in that same call). Ethereum and Base: a `totalSupply` call on a public RPC.
- **Control.** Solana: mint authority and freeze authority on the mint account. Ethereum and Base: the owner address from GoPlus, the same source the Scanner uses.

There are no price alerts. The program does not count how often something happens, and it does not score patterns or anomalies. It is not realtime. A change between two checks can be missed. No message does not mean nothing changed.

After a message is sent, that token stays quiet for **that kind of change** for 6 hours. The kinds are liquidity, supply, control, and "couldn't check" for each of those. A mint change and a freeze change in the same check are one control message. The check still runs during the 6 hours, and the saved numbers still update. A second big move in those 6 hours does not send a second message. When the 6 hours are over, one new message can be sent if it is still a big move compared with the last number we alerted on. The 6 hours start only when Telegram accepts the message. If Telegram is down, the next check (about 15 minutes later) tries again. It does not retry in a tight loop.

The first time a token gets a reading, you get one low message, "First snapshot saved". Tokens you add later each get their own first message. After that, quiet means "no change of these three kinds".

## Free limits, and how this stays under them

Checked against Cloudflare's public limits (Workers limits, Workers pricing, and KV limits). The plan also checked these on 6 December 2026. Limits change. If a check starts failing, look again.

| Limit on the free plan | What this program does |
| --- | --- |
| 100,000 Worker requests a day | The timer runs 96 times a day (every 15 minutes). One run is one request. |
| 10 milliseconds of CPU per run | Waiting on the network does not count. We keep only the numbers, not the full market pages. If the log says the CPU limit was exceeded, shorten the list. Do not buy the paid plan for this step. |
| 50 outgoing calls per run | A full list of 20 is about 25 calls: one DexScreener call per token, one batched Solana call, one batched Ethereum call, one batched Base call, and one GoPlus call per EVM chain. Calls for a chain with no tokens are skipped. |
| 6 network calls at the same time | DexScreener calls run 4 at a time. |
| KV: 1,000 writes a day, and 1 write per second to the same key | One snapshot per run. That is 96 writes a day, 15 minutes apart. One read per run. |
| 5 cron schedules per account | This uses one: every 15 minutes. |
| Telegram: about 1 message per second in a chat | If several messages are ready, we wait about a second between them. |

Opening the worker's web address does not run a check and does not write a snapshot.

## Where the numbers come from

No API key is stored in the code.

1. **DexScreener** token pairs: `https://api.dexscreener.com/token-pairs/v1/{chain}/{address}`. This is the list of pools, so the liquidity total can include all of them. No key. DexScreener publishes 60 requests per minute for its profile and boost endpoints. It does not publish a number for this pairs endpoint. Twenty calls every 15 minutes is about one call a minute. A failed call is not retried in the same run.
2. **Solana public RPC**, the same hosts the Scanner tries, in this order: `public.rpc.solanavibestation.com`, `solana-rpc.publicnode.com`, `solana.api.pocket.network`, then `api.mainnet-beta.solana.com`. One batched `getAccountInfo` for every Solana mint. Solana's published limit is 100 requests per 10 seconds per IP, and 40 per 10 seconds for one method. Solana says the official RPC is not for production and may block a busy caller. One batch every 15 minutes is far under that. If the first host fails, we try the next host once. We do not hammer the same host.
3. **Ethereum public RPC** `https://ethereum-rpc.publicnode.com` and **Base public RPC** `https://base-rpc.publicnode.com`. One batched `eth_call` per chain for `totalSupply` and `decimals`. These are public and rate-limited. Treat them as best effort.
4. **GoPlus** token security, for the owner only: chain id `1` (Ethereum) and `8453` (Base). One call per chain, with every watched address for that chain in the same call. No key in the code. GoPlus asks projects to get permission before heavy or paid use. This step is a few calls an hour. If GoPlus refuses, you get "Couldn't check" after two failed runs, not a guess.
5. **Telegram** `sendMessage`. The bot token and the chat id are read only from Worker secrets (`TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`).

## What needs a computer

Creating the Cloudflare account, the KV namespace, the Telegram bot, the private channel, and pasting the two secrets can be done in a phone browser.

Deploying the program is the step that really wants a computer. The commands are at the bottom. They need Node.js. Connecting GitHub inside the Cloudflare dashboard can deploy without those commands, but that screen is fiddly on a phone. A computer is the reliable way.

If someone else deploys it for you, do not send them the bot token. Let them deploy, then paste the two secrets yourself in the Cloudflare dashboard.

## Set-up, when you are ready

Do these in order. You can stop after any step. Nothing alerts until the Worker is deployed **and** the two secrets are set **and** `watchlist.json` has at least one token.

### 1. Cloudflare account (phone browser)

1. Open Safari. Go to [https://dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up).
2. Create the free account with an email you can open on your phone.
3. If it asks you to pay or to add a card, stop. This step stays on the free plan.

### 2. A KV namespace (phone browser)

KV is the small notebook the program writes once per check.

1. In the Cloudflare dashboard, open **Workers & Pages**, then **KV**. On some screens it sits under **Storage & databases**. The menu names move.
2. Create a namespace. Name it `bluntx-watchtower`.
3. Copy the namespace id. It is a long id, not a password.
4. You will paste it into `watchtower/wrangler.toml` in place of `REPLACE_WITH_KV_NAMESPACE_ID`. Do that edit in GitHub's website if you want. Do not paste the bot token into that file.
5. Leave the binding name as `SNAPSHOT`. The program reads that name.

### 3. Telegram bot and a private channel (phone)

1. Open Telegram. Search for `@BotFather`. The name should be exactly BotFather.
2. Send `/newbot`. Follow the prompts. The username has to end in `bot`.
3. BotFather replies with a token. It is a long password. Copy it into your phone's Notes. Do not put it in GitHub, in this README, or in a chat with anyone.
4. If you ever paste that token into GitHub or a website by mistake, open BotFather, revoke it, and make a new one. In BotFather, `/revoke` is the command.
5. In Telegram, create a channel. Name it `BluntX Watchtower test`.
6. For one minute, make the channel public and set a temporary username, for example `bluntx_test_channel_12345`. You will make it private before you rely on it. While it is public, do not post secrets in it.
7. Add your new bot as an administrator, and allow it to post messages.
8. On your phone browser, open this address. Replace `TOKEN` with the bot token, and `USERNAME` with the temporary username (no `@` is also fine; with `@` is fine too):
   `https://api.telegram.org/botTOKEN/getChat?chat_id=@USERNAME`
9. On that page, find `"id"`. It is a number that starts with `-100`. That is the chat id. Copy it into Notes.
10. The address bar of that page contains your bot token. Do not screenshot it. Do not share it. Close the tab when you have the id.
11. Make the channel private: channel settings, channel type, private. Remove the public username. The id stays the same.
12. Do not add strangers. This first channel is a private test channel. It is not a public BluntX channel.

### 4. Put one token on the list

Edit `watchtower/watchlist.json`. An empty list checks nothing and sends nothing.

Copy the shape from `watchtower/watchlist.example.json`. Those three (BONK, BRETT, PEPE) are only examples of the shape. Replace them with a token you actually want to watch. Start with **one** token.

Each line needs:

- `chain`: `solana`, `base`, or `ethereum`
- `address`: the mint or contract address, not the name alone
- `name`: a short name you will recognise (up to 32 characters)

Up to 20 lines. A 21st line is skipped, and you get one low message saying so. A bad chain or a bad address is skipped the same way.

Saving the file does not update a Worker that is already running. You deploy again after you change the list.

### 5. Deploy (this is the computer step)

On a computer, in this `watchtower` folder:

```bash
npx wrangler login
npx wrangler kv namespace create SNAPSHOT
```

The second command prints an id. Put that id in `wrangler.toml` where it says `REPLACE_WITH_KV_NAMESPACE_ID`. If you already created the namespace in the dashboard, paste that id instead and you can skip `kv namespace create`.

Then:

```bash
npx wrangler deploy
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

Each `secret put` command asks you to paste the value. The paste is hidden. It is not saved in the folder. The names have to be exact.

You can also add those two secrets on your phone after deploy: Cloudflare dashboard, your worker, **Settings**, **Variables and Secrets**, **Add**, type **Secret** (encrypted), not plain text. Plain text can end up copied into a config. Use the secret type. The names are `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.

The timer is already in `wrangler.toml` (every 15 minutes). You do not add a second timer by hand.

### 6. How to tell it is working

1. Deploy with one token in the list, and set both secrets.
2. Wait up to 15 minutes. You should get one message: **First snapshot saved**. It is low. It is not a change alert.
3. You should not get a message every 15 minutes. Quiet means none of the three facts changed.
4. A real change message appears only when liquidity, supply, or a control actually changes.
5. There is no test price alert. Price is not checked.

If nothing arrives after about 20 minutes:

- Is `watchlist.json` still `[]`?
- Are both secrets set, with those exact names?
- Is the bot an administrator of the channel, allowed to post?
- Does the chat id start with `-100`?
- In the Cloudflare dashboard, open the worker, then **Logs**. Look for "is not set" or "telegram send failed". The log must not contain the token. If it does, revoke the token in BotFather.

To run one check from a computer without waiting 15 minutes:

```bash
npx wrangler dev --test-scheduled
```

That still needs the secrets and the KV id. It is optional. The phone path is: deploy, then wait.

## If something goes wrong

| What you see | What it usually means |
| --- | --- |
| No message at all | Empty list, secrets missing, bot not an admin, or the wrong chat id. |
| "Couldn't check" | That source failed twice in a row. The last good number is kept. It is not an all-clear. |
| "Exceeded CPU Time Limits" in the Cloudflare log | The free 10 millisecond CPU cap was hit. Shorten the list. Do not move to the paid plan for this step. |
| The same alert again after you thought it was sent | Telegram did not accept it, so the 6 hour quiet period did not start. The next check tries again. |
| A liquidity alert right after a graduation | The **total** across pools fell by half or more. Read the "Pools that moved" lines before you assume the liquidity was pulled. |
| Deploy says the KV id is invalid | `REPLACE_WITH_KV_NAMESPACE_ID` is still in `wrangler.toml`. Paste the real namespace id. |

## What this step does not do

No public channel. No `/watch` command. No page on bluntx.fun. No price alert. No pattern detection. No second or third step from the plan. The Scanner link in a message opens the Scanner so a person can look. The program does not tell anyone to buy or sell.

## Files

| File | What it is |
| --- | --- |
| `src/worker.js` | The timer entry. Visiting the URL does not run a check. |
| `src/settings.js` | The thresholds (50% liquidity, 6 hours, 2 failures, 20 tokens). |
| `src/rules.js` | The three change rules. Pure functions. |
| `src/fetchers.js` | DexScreener, Solana RPC, Ethereum/Base RPC, GoPlus. |
| `src/telegram.js` | `sendMessage`, using secrets passed in. |
| `watchlist.json` | The list. Empty until you add a token. |
| `watchlist.example.json` | The shape, with three well-known tokens as examples. |
| `wrangler.toml` | Worker config. Placeholder KV id. No secrets. |
| `test/rules.test.js` | Unit tests with made-up data. No network. |

Run the tests from this folder with `npm test` (Node only, no install).
