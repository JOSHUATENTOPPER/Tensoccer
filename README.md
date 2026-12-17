# TenSoccer

TenSoccer is a Telegram Mini App for worldwide football fixtures, season team form, source-linked news search, and probability-based match forecasts.

## Important limits

- Predictions are estimates, not guaranteed outcomes. No service can truthfully predict a football result with 100% certainty.
- Worldwide coverage and freshness depend on the football data provider's plan and supported competitions.
- API-Football data is retrieved server-side. Never put provider credentials in browser code.
- The news panel uses Google Programmable Search to return links/snippets from Google-indexed pages, optionally restricted to BeSoccer, LiveScore, or SportyBet domains. This is not a direct integration with those publishers and will not expose private or unindexed content.
- SportyBet is treated only as a selectable news/search source; this app does not place bets or make betting recommendations.

## Local frontend

The app is static HTML/CSS/JavaScript. Its API calls need the worker below. Without credentials, the app displays an actionable setup message instead of fabricated match data.

## Cloudflare Worker

Deploy this project with Cloudflare Workers Static Assets using `wrangler.toml`. The repository includes a GitHub Actions workflow so deployment can be started from a phone without a terminal.

1. Create a Cloudflare account and an API token with permission to edit Workers scripts. Find the account ID in the Cloudflare dashboard.
2. In the GitHub repository, open **Settings → Secrets and variables → Actions** and add repository secrets named `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
3. Open **Actions → Deploy TenSoccer → Run workflow** and run it on `main`. The deployment log prints the HTTPS `workers.dev` URL.
4. In Cloudflare, open the deployed `tensoccer` Worker and set these runtime values under **Settings → Variables and Secrets**:

- `API_FOOTBALL_KEY` as a Worker secret from an API-SPORTS/API-Football account.
- `ALLOWED_ORIGIN` as a Worker variable containing the exact HTTPS origin hosting the app, without a trailing slash.
- `GOOGLE_SEARCH_API_KEY` as an optional Worker secret.
- `GOOGLE_SEARCH_ENGINE_ID` as an optional Google Programmable Search Engine ID.

The browser app and API share one origin to avoid unnecessary CORS configuration. Do not put provider keys in the public repository or browser code.

## Telegram setup

Host the static app and Worker on HTTPS, then set the Mini App URL in BotFather. The app calls Telegram's `ready()` and `expand()` methods when opened inside Telegram and also works as a normal browser page.

## Data sources and integration status

API-Football supplies fixtures, leagues, team season statistics, and provider forecasts through its documented API. Google Programmable Search supplies source-linked search results. BeSoccer, LiveScore, SportyBet, and Google are not scraped: source-filtered results depend on Google indexing and configured credentials. Direct licensed feeds from those organizations can be added if access is provided.

## Tests

Requires Node.js 18 or newer:

```sh
npm test
```
