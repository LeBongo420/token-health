# Token Health

**A plain-English health check for any Solana token, plus a live tracker of how many new launches survive.**

Entry for **Long Tail: a CoinGecko API Hackathon on Solana** (CoinGecko × Superteam), track **Analytics, Data & Media**.
Built from scratch during the hackathon, starting **3 December 2026**. All code in this repo was written from that date.

Read-only: no wallet connect, no trades, nothing is signed or sent.

![Report card](screenshots/02-report-desktop.png)

## What it does

### 1. Check a token
Paste any Solana token mint address. You get:

- **An overall grade (A to F) with a written reason**, e.g. *"Liquidity is very thin and selling $1,000 would crash the price."*
- **Big, clear numbers**: price, liquidity across all its pools, 24h volume, age of its first pool, holder count.
- **What we found**: every sign is labelled in words (Warning, Caution, Note, Good sign) with its own icon shape, so nothing relies on colour:
  - thin or low liquidity, deep liquidity
  - hard to sell (estimated price drop for a $100 / $1,000 / $10,000 sale in its deepest pool)
  - hardly anyone trading, nobody selling (possible sell block), honeypot flag
  - sudden pump, sharp rise, price crash
  - volume collapse or a sudden volume spike (yesterday vs the previous days, from daily OHLCV)
  - volume far above liquidity (bot-like churn)
  - brand-new or under-a-week-old pools
  - concentrated ownership (top 10 holders), or no holder breakdown yet (a Caution)
- A grade is only labelled "Healthy" when there are no Warnings or Cautions. A Caution caps the label at "Mostly healthy" (B). A Warning caps the grade at C or lower, labelled "Some risk" (or "Risky" / "High risk" if the score is lower still).
  - **Solana on-chain checks read live from the token's mint account**: mint authority (can anyone print more?), freeze authority (can anyone freeze wallets?), token program, and risky Token-2022 extensions (permanent delegate, transfer fee, transfer hook, non-transferable, frozen-by-default)
- **What we could not check**: any missing endpoint or field is listed on the page. Nothing is guessed.

### 2. Launch survival
Of the newest Solana launches, how many are still trading after **24 hours, 7 days and 30 days**, broken down by launchpad (Pump.fun, PumpSwap, Meteora DBC, Raydium LaunchLab, Bags.fm and others, as CoinGecko labels the DEX).

- `scripts/snapshot.mjs capture` saves the ~200 newest pools from CoinGecko as a **cohort**.
- The page re-checks every saved cohort **live** in the browser and shows the share that is
  - **still trading**: at least $1,000 traded in the last 24 hours, across all pools
  - **holding real liquidity**: at least $10,000 in its pools (abandoned starter curves still show about $2,000)
  - **graduated** from the launchpad's starter curve (where CoinGecko reports it)
- `scripts/snapshot.mjs check` freezes the reading when a cohort reaches 1, 7 or 30 days. A reading only counts for a milestone while the cohort is close to that age, so a much later reading is never shown as a 24-hour one.
- Groups with fewer than 10 tokens say "too few to say" instead of showing a misleading percentage.

## Data used

| Source | Endpoint | Key needed? |
| --- | --- | --- |
| CoinGecko onchain (GeckoTerminal) | `GET /networks/solana/tokens/{mint}` — price, FDV, total liquidity, 24h volume | No (free, ~30 calls/min) |
| | `GET /networks/solana/tokens/{mint}/info` — holders, top-10 share, mint/freeze flags, honeypot flag, GT score | No |
| | `GET /networks/solana/tokens/{mint}/pools?include=dex` — every pool: liquidity, volume, price change, buys/sells, pool age, DEX | No |
| | `GET /networks/solana/pools/{pool}/ohlcv/day` — daily volume for the volume-collapse check | No |
| | `GET /networks/solana/new_pools?include=dex,base_token` — newest launches for cohorts and "a launch from the last few minutes" | No |
| | `GET /networks/solana/tokens/multi/{up to 30 mints}` — live re-check of cohorts, incl. launchpad graduation | No |
| Same endpoints via `api.coingecko.com/api/v3/onchain` | Optional: paste a free CoinGecko **Demo** key in the About sheet (the **i** button). It is kept only in your browser's local storage and sent as the `x-cg-demo-api-key` header. | Demo key (free) |
| Solana blockchain | JSON-RPC `getAccountInfo` (jsonParsed) on the mint account, via the free public PublicNode endpoint, falling back to `api.mainnet-beta.solana.com` | No |

Base: `https://api.geckoterminal.com/api/v2`. The Solana Foundation's public RPC refuses requests from web pages (HTTP 403), so the browser uses PublicNode first.

### Known data gaps (shown in the UI, never filled in)
- CoinGecko's free API lists only the newest ~200 pools (10 pages, about 7 minutes of Solana launches) and cannot list older launches by date. 7- and 30-day survival therefore needs a cohort saved 7 or 30 days earlier. The repo includes a cohort saved on 3 Dec 2026: the 24-hour reading is due 4 Dec and the 7-day reading is due 10 Dec. The first 30-day reading is due 2 Jan 2027, after the 15 Dec entry deadline, so it cannot be shown before then.
- Pump.fun makes up most new launches, so other launchpads need several cohorts before they pass the 10-token minimum.
- Holder breakdowns are missing for many brand-new tokens.
- The sell estimate treats the deepest pool as a standard 50/50 pool. Concentrated-liquidity pools can differ.
- Top-10 holder shares can include exchange and pool wallets.

## Run it

No build step and no dependencies. Needs Node 22+ for the scripts and tests.

```bash
node scripts/serve.mjs 8080        # then open http://localhost:8080
npm test                           # unit tests (node:test)
node scripts/check-token.mjs <mint> # the same check in the terminal
node scripts/snapshot.mjs capture  # save a new launch cohort
node scripts/snapshot.mjs check    # record 1/7/30-day readings that are due
node scripts/screenshots.mjs       # desktop + mobile screenshots (needs google-chrome)
```

It is a static site (`index.html`, `styles.css`, `src/`, `cohorts/`), so it can be served from GitHub Pages as is.

## Code map
- `src/analyze.js`: turns the raw data into checks, a grade and a reason (pure, unit-tested)
- `src/survival.js`: cohort maths and milestone rules (pure, unit-tested)
- `src/render.js`: HTML for the report and survival views (escapes all API text)
- `src/api.js`: read-only CoinGecko GETs and Solana RPC reads, with retry on rate limits
- `src/app.js`: page wiring
- `test/`: tests, including a safety test that fails on API keys, IP addresses or any signing/wallet code

## Design
Graphite palette (same as Hunch): light grey page, white cards, charcoal type and a warm taupe accent. Automatic dark mode. System font stack (SF Pro / -apple-system). One search box, round pill buttons, big numbers, soft rounded cards. Explainers sit behind an **i** button. Built to be colour-blind friendly: WCAG AA contrast, and grades and warnings are always spelled out in words with distinct icon shapes (not colour alone).

Not financial advice. A good grade does not mean a token will go up.
