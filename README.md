# Mergeprint

See which of your pull requests landed in public GitHub repos outside your own account\
Paste a GitHub handle or profile URL to explore your merge history and share your stats

[Try Mergeprint](https://mergeprint.pages.dev) · [Example report](https://mergeprint.pages.dev/sansynx) · [Read-only API](https://mergeprint.pages.dev/openapi.json)

## What counts

- **Ownership** — A PR counts when its author and the owner of the target repo are different accounts, including organizations the author belongs to
- **Status** — Merged means accepted, open includes drafts and closed means closed without merging
- **History** — Reports include the newest 10,000 qualifying PRs by creation date, then sort them by merge, close or opening date
- **Charts** — The graph uses UTC merge dates through the day of the report

A PR from your fork into another account’s repo counts, while a PR targeting your own fork is excluded

## Run the checks

Use Node 24 and npm to run the same checks as GitHub Actions

```sh
npm ci
npm run check
```

This checks formatting, runs the tests, builds the web assets and compiles the Pages Functions\
The tests simulate GitHub results and local storage without API keys or paid requests

## Run locally

Mergeprint uses Cloudflare Pages for the site and a private Worker with SQLite-backed Durable Objects for reports

For live lookups, create `~/.config/oss-print/local.env` with permissions `0600` and fill in the values below using your [Context](https://context.dev) API key and a matching pair of [Cloudflare Turnstile test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)

```dotenv
CONTEXT_DEV_API_KEY=
TURNSTILE_HOST=localhost
TURNSTILE_SITEKEY=
TURNSTILE_SECRET=
```

After the checks have built the site, start the Worker in one terminal

```sh
npm run store -- --env-file ~/.config/oss-print/local.env
```

Run `npm start` in a second terminal and open [localhost:3891](http://localhost:3891)\
Rebuild with `npm run build` after changing files in `public/`

## Reports and storage

A new lookup fetches a public profile and up to 100 pull requests per search through Context\
The 10,000 PR test uses 102 requests, including overlap for timestamps shared across search pages

Reading a saved report uses zero Context credits\
After 24 hours, **Update stats** starts a verified refresh while the previous report stays available\
A successful refresh restarts the 15-day retention window

| Data | Retention |
| --- | --- |
| Report and PR rows | 15 days from the last successful lookup |
| Edge copy | Up to 2 minutes |
| Unfinished lookup | 1 hour from the last batch |
| Missing profile or organization | 1 hour |
| Temporary lookup error | 1 minute |
| Client and site counters | 10 minutes per client and 1 UTC day for the site |

The [Worker config](cache.jsonc) sets the limits for verification attempts, new lookups and daily upstream requests\
See the [agent guide](https://mergeprint.pages.dev/llms.txt) for saved reports, JSON responses and card URLs

## Browser tests

Install Chrome and run `npx playwright install webkit firefox`\
Start both local services and save reports for `sansynx` and `MokiMeow` before running the live checks

```sh
npm run e2e
node test/states.mjs
node test/devices.mjs
node test/prints.mjs
node test/discovery.mjs
```

Set `BASE_URL` to test a deployment instead of localhost\
Screenshots and downloads stay in the ignored `artifacts/` directory

## Deploy

Choose your Pages project name in [wrangler.jsonc](wrangler.jsonc) and keep its Worker binding in sync with the Worker name in [cache.jsonc](cache.jsonc)\
Configure your own Turnstile site key and hostname, then set both secrets on the private Worker through Wrangler

```sh
npx wrangler secret put CONTEXT_DEV_API_KEY -c cache.jsonc
npx wrangler secret put TURNSTILE_SECRET -c cache.jsonc
npm run deploy
```

The deploy script builds the assets, publishes the Worker and uploads the site to the production branch of Pages

## License and credits

[MIT](LICENSE) · Sanath ([@sansynx](https://github.com/sansynx))

The mountain illustration was created with ImageGen\
The build includes the Fontsource license notices for Archivo, Archivo Black and IBM Plex Mono in `dist/font-licenses.txt`
