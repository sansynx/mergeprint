# Mergeprint

[Open Mergeprint](https://mergeprint.pages.dev) to look up a GitHub username or profile URL. Each report covers pull requests the person authored in public repositories owned by other accounts, including organizations. Public visibility does not imply a particular software license.

## Local development

Use Node 24 and npm. Run `npm ci` and `npm run build`. Create a private dotenv file outside the repository with CONTEXT_DEV_API_KEY, mode 0600. Run the two Wrangler processes in separate terminals.

```sh
npm run store -- --env-file ~/.config/oss-print/local.env
npm start
```

The local Pages origin is http://localhost:3891. The private Worker uses port 8789 for local development. Wrangler automatically connects the Durable Object binding. Rebuild after changes to public assets. Local and production caches are independent.

## Data and cost

Pages Functions handle routing, social metadata and PNG generation. The private Worker calls Context.dev Web Scrape for original JSON bytes from GitHub's public user and issue search endpoints. Avatars come directly from GitHub. No GitHub credentials are required. Report URLs and PNGs are public.

Each PR contributes to one state. Ordering uses the merge date for merged PRs, close date for unmerged closed PRs and creation date for open PRs, including drafts. The graph uses UTC. Its six-month view groups merges by week. Longer ranges group by month. Rankings count all states.

A fresh app-cache hit costs zero Context credits. A cold lookup normally uses one scrape for the profile and one per 100 results, including one search for an empty profile. Searches overlap the last second when crossing a 1,000-result window so tied creation times are retained. A 10,000-PR test used 102 requests. Retries or unusually large timestamp ties can increase consumption. Actual successful scrape charges come from Context response metadata. See [Context pricing](https://docs.context.dev/account/credits).

Each profile has a SQLite-backed Durable Object. A GET only reads stored reports. A same-origin POST starts or resumes a lookup in small batches. In-flight requests share progress. An interrupted lookup can resume within an hour. Only complete, deduplicated reports replace a snapshot. Snapshots remain available while refreshing. Freshness lasts 24 hours up to 100 PRs and six hours above that. The app rechecks expired profiles on the next visit. Negative lookups are cached for one hour and transient failures for one minute. The cache holds the last successful public snapshot until replaced. The site serves a WebP hero and 1200 × 630 PNG cards with an hourly edge cache.

## Configuration and deployment

The existing installation uses the mergeprint Pages project and mergeprint-store Worker. The latter has no public routes. Set its secret with `npx wrangler secret put CONTEXT_DEV_API_KEY -c cache.jsonc` when rotating. The Pages project has no access to the key. The Worker has a shared limit of 1,000 upstream requests per UTC day and 12 lookup starts per client per ten-minute window. Set PER_DAY and PER_CLIENT in cache.jsonc. The featured user is set in wrangler.jsonc. PR count and freshness settings live in public/common.js.

Run `npm run deploy` to build and publish both services to the configured Cloudflare account. Deploy the Worker first if deploying manually, then upload dist with Pages Functions from the project root. Cloudflare provisions the storage using the migration in cache.jsonc.

## Tests

Run `npm test` for offline checks. With Chrome installed and both local processes running, run `npm run e2e`, `node test/states.mjs` and `node test/screens.mjs`. Override BASE_URL to check a deployed site. Browser tests can consume credits on cache misses. Screenshots and downloads go to artifacts/. The simulated large-history test makes no network calls.

[Artwork](ART.md)
