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

Deploy this project with Cloudflare Workers Static Assets using `wrangler.toml` (for example, `npx wrangler deploy`). The static app and `/api/*` worker routes will share one HTTPS origin. Configure:

- `API_FOOTBALL_KEY` as a Worker secret from an API-SPORTS/API-Football account.
- `ALLOWED_ORIGIN` as the exact HTTPS origin hosting the app.
- `GOOGLE_SEARCH_API_KEY` as an optional Worker secret.
- `GOOGLE_SEARCH_ENGINE_ID` as an optional Google Programmable Search Engine ID.

The browser app and API should share an origin to avoid unnecessary CORS configuration. If they do not, set `ALLOWED_ORIGIN` to the exact browser origin.

## Telegram setup

Host the static app and Worker on HTTPS, then set the Mini App URL in BotFather. The app calls Telegram's `ready()` and `expand()` methods when opened inside Telegram and also works as a normal browser page.

## Data sources and integration status

API-Football supplies fixtures, leagues, team season statistics, and provider forecasts through its documented API. Google Programmable Search supplies source-linked search results. BeSoccer, LiveScore, SportyBet, and Google are not scraped: source-filtered results depend on Google indexing and configured credentials. Direct licensed feeds from those organizations can be added if access is provided.

## Tests

Requires Node.js 18 or newer:

```sh
npm test
```
