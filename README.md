# Mergeprint

[Open Mergeprint](https://mergeprint.pages.dev) to see public GitHub pull requests authored in repositories owned by other accounts

Paste a username or profile link, explore the merge chart, filter PRs and share a Summit, Relay or Tide print

## Run locally

Use Node 24 and npm

```sh
npm ci
npm run build
```

Keep a private dotenv file outside the repo with mode 0600

Set `CONTEXT_DEV_API_KEY`, `TURNSTILE_HOST=localhost` and the [Cloudflare local testing pair](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) for `TURNSTILE_SITEKEY` and `TURNSTILE_SECRET`

Run these in separate terminals

```sh
npm run store -- --env-file ~/.config/oss-print/local.env
npm start
```

Open http://localhost:3891 and rebuild after changing public assets

## Reports and refreshes

- Mergeprint reads public GitHub search and profile data through Context, with avatars from GitHub
- The newest 10,000 public external PRs by creation date form the report
- Merged PRs use their merge date, unmerged closed PRs use their closing date and open PRs use their creation date
- Charts use UTC through the snapshot date
- Reads cost zero Context credits and never trigger a scrape
- After 24 hours, **Update stats** lets a person request a new verified report
- The old report stays available until the replacement is complete or the original 15-day deadline passes
- A successful replacement starts a new 15-day window
- The app caches a report for up to two minutes at an edge location, so another region may briefly show the prior version
- The current edge entry is invalidated on a successful update
- A fresh scan costs one profile lookup and one search per 100 PRs, with at least one search and some overlap for tied timestamps
- The 10,000 PR simulation uses 102 requests · See [Context credits](https://docs.context.dev/account/credits)

## Storage and limits

The private Worker holds only the public fields used in reports, lookup progress, temporary errors and budget counters

SQLite-backed Durable Objects reuse completed reports in memory and schedule cleanup alarms

| Data | Lifetime |
| --- | --- |
| Report and PR rows | 15 days after a successful lookup |
| Unfinished batches and continuation ticket | One hour from the last batch |
| Missing profile or organization | One hour |
| Temporary lookup error | One minute |
| Rotating client counter | Current ten-minute window |
| Shared request counter | Current UTC day |

The Worker checks Turnstile hostname, action and username before paid work and shares in-flight progress

The default limits in `cache.jsonc` allow 12 verification attempts per minute per client at a location, 12 new lookup starts per ten-minute window per client and 1,000 reserved upstream requests per UTC day across the site

## Sharing and discovery

Use a profile link for the whole report or download a 2400 × 1260 PNG

The optional print parameter selects the artwork in social previews

Saved reports include canonical links, structured data and a JSON alternate

The sitemap lists the homepage and current featured example without publishing a search directory

Agents can read [llms.txt](https://mergeprint.pages.dev/llms.txt) and the [OpenAPI schema](https://mergeprint.pages.dev/openapi.json)

## Checks

Install Chrome and run the browser tests with both local services running and the example reports saved

```sh
npm test
npx playwright install webkit firefox
npm run e2e
node test/states.mjs
node test/devices.mjs
node test/prints.mjs
node test/discovery.mjs
node test/screens.mjs
```

Set `BASE_URL` to check a deployment · Artifacts stay in the ignored artifacts directory

## Deploy

Set the public Turnstile site key and allowed hostname in `cache.jsonc`

Use Wrangler secret prompts to configure the private Worker

```sh
npx wrangler secret put CONTEXT_DEV_API_KEY -c cache.jsonc
npx wrangler secret put TURNSTILE_SECRET -c cache.jsonc
npm run deploy
```

The deploy script builds the assets, publishes the private Worker and uploads the Pages production branch

[Artwork](ART.md)
