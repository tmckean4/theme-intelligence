# Theme Intelligence

A free, lightweight dashboard that finds investment themes forming before they are broadly discussed or adopted. It tracks three independent channels:

1. **Social & New Media**: news, podcasts and video commentary.
2. **ETF Filings & Launches**: what asset managers are starting to commercialize, read from ETF Search.
3. **Institutional Intelligence**: research from asset managers, banks, consultancies and think tanks.

Each channel keeps its own data, metrics and sentiment. They are never merged into one sentiment measure.

**Status: Phase 1.** Pages, database, scoring engine and Security & IT page are built. The data is **illustrative sample data**, labelled as such on every page. Live sources arrive in Phase 2.

## Stack

- Cloudflare Workers (server-rendered HTML, no client JavaScript, one same-origin stylesheet)
- Cloudflare D1 (SQLite)
- One Cron Trigger every 15 minutes
- TypeScript. No runtime dependencies.

Runs on the Workers free plan. ETF Search uses one of the account's 5 cron slots; this app uses one more.

## Deploy (first time)

```sh
npm install
npx wrangler login                      # or set CLOUDFLARE_API_TOKEN
npx wrangler d1 create theme-intelligence
# paste the printed database_id into wrangler.jsonc
npm run db:migrate:remote
npm run seed:build                      # writes seed/*.sql (sample dates are relative to today)
npm run db:seed:remote                  # taxonomy, source registry, sample data, first rollup
npm run deploy
```

The app is then at `https://theme-intelligence.<your-subdomain>.workers.dev`.

To remove the sample data later: `npx wrangler d1 execute theme-intelligence --remote --file seed/remove-sample.sql`.

## Local preview

```sh
npm run seed:build
npm run serve:node        # http://localhost:8788, in-memory SQLite, no Cloudflare account needed
```

Or with Wrangler: `npm run db:migrate:local && npm run db:seed:local && npm run dev`.

## Tests

```sh
npm test
npm run typecheck
```

## How themes are scored

- **Matching**: each theme has keyword phrases (`src/engine/taxonomy.ts`), matched at word boundaries. 42 themes across equities, fixed income, credit, rates, commodities, digital assets, currencies, derivatives, real assets, infrastructure and cross-asset.
- **Deduplication**: a canonical-URL hash stops refetching and double counting. Syndicated copies (same title fingerprint, same channel, within 3 days) are stored for provenance but excluded from metrics. One author counts once per theme per day.
- **Sentiment**: a small finance lexicon with negation handling. Shown beside the score, never part of it. Not shown for the ETF channel.
- **Momentum Score (0 to 100), per channel**: Attention 20, Velocity 20, Breadth 20, Persistence 15, Novelty 10, Channel signal 15. Components are ranked within each channel. The weights are a starting proposal, not a calibrated model. Themes below the evidence threshold show "insufficient data", not a low score.
- **ETF channel**: attention counts product status events (filed, announced, upcoming, launched); launches weigh more than filings.
- **Composite** on the overview is the mean of the channel scores with enough evidence, for sorting only.

## Layout

```
migrations/0001_init.sql   schema
src/index.ts               routes and API
src/jobs.ts                scheduled work (rollups now; source ingestion in Phase 2)
src/data.ts                read queries
src/engine/                text, matcher, sentiment, ingest, rollup, momentum, taxonomy
src/sources.ts             every source, with its access terms
src/views/                 pages and CSS
scripts/                   seed builder, sample generator, local server, D1 shim
seed/                      generated SQL (npm run seed:build)
```

## Phases

1. **Core application** (done): pages, heat map, filters, theme detail, D1, Security & IT, labelled sample data.
2. **Initial data**: ETF Search launch feed (read-only D1 binding) and new filings (Service Binding), GDELT, podcast RSS, YouTube channel RSS, verified institutional feeds.
3. **Intelligence engine**: emerging-candidate phrase detection, entity extraction, calibration.
4. **More social sources**: Bluesky, YouTube Data API, written cost review for X and Reddit. LinkedIn only through permitted access.

Sources that are paid or need permission (X, Reddit, LinkedIn, Nasdaq Trader, Cboe) are documented in `src/sources.ts` and on the Security & IT page, and are not connected.
