# Mergeprint

[Open Mergeprint](https://mergeprint.pages.dev) to look up a GitHub username or profile URL. Each report covers pull requests the person authored in public repositories owned by other accounts, including organizations. Public visibility does not imply a particular software license.

## Local development

Use Node 24 and npm. Run `npm ci` and `npm run build`. Create a private dotenv file outside the repository with mode 0600. Set `CONTEXT_DEV_API_KEY`, `TURNSTILE_HOST=localhost`, and the [Cloudflare testing credentials](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) for `TURNSTILE_SITEKEY` and `TURNSTILE_SECRET` in that file. Keep the test pair local. Run the two Wrangler processes in separate terminals.

```sh
npm run store -- --env-file ~/.config/oss-print/local.env
npm start
```

The local Pages origin is http://localhost:3891. The private Worker uses port 8789 for local development. Wrangler automatically connects the Durable Object binding. Rebuild after changes to public assets. Local and production caches are independent.

## Data and cost

Pages Functions handle routing, social metadata and PNG generation. The private Worker calls Context.dev Web Scrape for original JSON bytes from GitHub's public user and issue search endpoints. Avatars come directly from GitHub. No GitHub credentials are required. Report URLs and PNGs are public.

Each PR contributes to one state. Ordering uses the merge date for merged PRs, close date for unmerged closed PRs and creation date for open PRs, including drafts. The graph uses UTC and ends at the report date. If a profile exceeds 10,000 external PRs, the newest 10,000 by creation time form the entire report. Sorting only changes their display order. Its six-month view groups merges by week. Longer ranges group by month. Rankings count all states.

A fresh app-cache hit costs zero Context credits. A cold lookup normally uses one scrape for the profile and one per 100 results, including one search for an empty profile. Searches overlap the last second when crossing a 1,000-result window so tied creation times are retained. A 10,000-PR simulation used 102 requests. Retries or unusually large timestamp ties can increase consumption. Actual successful scrape charges come from Context response metadata. See [Context pricing](https://docs.context.dev/account/credits).

Each profile has a SQLite-backed Durable Object. A GET only reads stored reports. For a missing profile, a same-origin POST starts a lookup after the Worker verifies a managed Turnstile challenge against the hostname, action and username. A short-lived continuation token lets the browser finish the lookup in small batches. In-flight requests share progress. An interrupted lookup can resume within an hour. A complete, deduplicated report lasts 15 days from creation. Reads and redeployments preserve that deadline. The Durable Object schedules a cleanup alarm and checks expiry on access. The alarm deletes the report, its metadata and all PR batches. Once the snapshot expires, the next verified lookup builds a new report. The homepage presents a search prompt if its example expires. Negative lookups are cached for one hour and transient failures for one minute.

The site serves a WebP hero and 1200 × 630 social previews. Append `?size=2x` to a profile's PNG URL to download a 2400 × 1260 image. The share link opens the complete saved report.

## Search and agent discovery

Saved profiles include a canonical URL, structured report data, social preview tags and a direct JSON link. The sitemap lists the homepage and the featured report while available. It does not publish a list of visitor lookups. Agents can read [llms.txt](https://mergeprint.pages.dev/llms.txt) and the [OpenAPI description](https://mergeprint.pages.dev/openapi.json). GET requests for missing reports never spend credits. The interactive lookup flow requires verification.

## Configuration and deployment

The existing installation uses the mergeprint Pages project and mergeprint-store Worker. The latter has no public routes. Set its secret with `npx wrangler secret put CONTEXT_DEV_API_KEY -c cache.jsonc` when rotating. Configure a managed Turnstile widget for the public hostname. Set its public site key and exact hostname in cache.jsonc and run `npx wrangler secret put TURNSTILE_SECRET -c cache.jsonc`. Neither secret belongs in Pages or the client bundle. The Worker has a shared limit of 1,000 upstream requests per UTC day and 12 lookup starts per client per ten-minute window. Set PER_DAY and PER_CLIENT in cache.jsonc. The featured user is set in wrangler.jsonc. The PR limit and report lifetime live in public/common.js.

Run `npm run deploy` to build and publish both services to the configured Cloudflare account. Deploy the Worker first if deploying manually, then upload dist with Pages Functions from the project root. Cloudflare provisions the storage using the migration in cache.jsonc.

## Tests

Run `npm test` for offline checks. The storage suite runs a local Durable Object with simulated upstream responses and an accelerated expiry. With Chrome installed and both local processes running, run `npm run e2e`, `node test/states.mjs`, `node test/discovery.mjs` and `node test/screens.mjs`. Run `npx playwright install webkit firefox` and `node test/devices.mjs` for the three-engine layout suite. Override BASE_URL to check a deployed site. Browser tests can consume credits on cache misses. Screenshots and downloads go to artifacts/. The simulated large-history test makes no network calls.

[Artwork](ART.md)
