const FOOTBALL_API = "https://v3.football.api-sports.io";
const GOOGLE_SEARCH_API = "https://www.googleapis.com/customsearch/v1";
const ALLOWED_NEWS_SOURCES = new Set(["google", "besoccer", "livescore", "sportybet"]);
const NEWS_DOMAINS = {
  besoccer: "site:besoccer.com",
  livescore: "site:livescore.com",
  sportybet: "site:sportybet.com"
};

function json(data, status, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}

function validId(value) {
  return /^\d{1,12}$/.test(value || "");
}

function validSeason(value) {
  return /^\d{4}$/.test(value || "");
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || "") &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function corsHeaders(request) {
  const origin = request.headers.get("Origin");
  const appOrigin = new URL(request.url).origin;
  if (origin && origin !== appOrigin) return null;
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": appOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}

async function fetchJson(url, headers, secretsToRedact = []) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`Data provider returned HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload.errors && Object.keys(payload.errors).length) {
    const details = Object.entries(payload.errors).map(([field, value]) => {
      let message = typeof value === "string" ? value : JSON.stringify(value);
      for (const secret of secretsToRedact) {
        if (secret) message = message.split(secret).join("[redacted]");
      }
      return `${field}: ${message}`;
    }).join("; ").slice(0, 500);
    const error = new Error(`Data provider rejected the request: ${details}`);
    error.providerErrors = payload.errors;
    throw error;
  }
  return payload;
}

function footballCacheTtl(path) {
  if (path.startsWith("/leagues?")) return 21600;
  if (path.startsWith("/teams/statistics?")) return 3600;
  if (path.startsWith("/predictions?")) return 300;
  if (new URLSearchParams(path.split("?")[1] || "").has("live")) return 30;
  return 180;
}

async function footballApi(path, env, request) {
  if (!env.API_FOOTBALL_KEY) {
    throw new Error("Football data is not connected yet. Configure API_FOOTBALL_KEY on the secure app server.");
  }
  const cache = globalThis.caches?.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const cachedPayload = await cached.json();
      if (!cached.ok) throw new Error(cachedPayload.error);
      return cachedPayload;
    }
  }
  try {
    const payload = await fetchJson(
      `${FOOTBALL_API}${path}`,
      { "x-apisports-key": env.API_FOOTBALL_KEY },
      [env.API_FOOTBALL_KEY]
    );
    if (cache) {
      const ttl = footballCacheTtl(path);
      await cache.put(cacheKey, Response.json(payload, {
        headers: { "Cache-Control": `public, max-age=${ttl}` }
      }));
    }
    return payload;
  } catch (error) {
    if (cache && error.providerErrors?.rateLimit) {
      await cache.put(cacheKey, Response.json({ error: error.message }, {
        status: 502,
        headers: { "Cache-Control": "public, max-age=60" }
      }));
    }
    throw error;
  }
}

async function handleApi(request, env, url) {
  const pathname = url.pathname;
  if (pathname === "/api/health") {
    return json({
      ready: Boolean(env.API_FOOTBALL_KEY),
      footballProvider: "API-SPORTS / API-Football",
      newsReady: Boolean(env.GOOGLE_SEARCH_API_KEY && env.GOOGLE_SEARCH_ENGINE_ID)
    }, 200);
  }
  if (pathname === "/api/fixtures") {
    const date = url.searchParams.get("date");
    const season = url.searchParams.get("season");
    const league = url.searchParams.get("league");
    const live = url.searchParams.get("live");
    if (date && !validDate(date)) return json({ error: "Use a valid YYYY-MM-DD match date." }, 400);
    if (season && !validSeason(season)) return json({ error: "Season must be a four-digit start year." }, 400);
    if (league && !validId(league)) return json({ error: "Competition ID must be numeric." }, 400);
    if (live && live !== "all") return json({ error: "Live filter must be 'all'." }, 400);
    const params = new URLSearchParams();
    params.set("date", date || new Date().toISOString().slice(0, 10));
    if (season) params.set("season", season);
    if (league) params.set("league", league);
    if (live) params.set("live", live);
    return json(await footballApi(`/fixtures?${params}`, env, request), 200);
  }
  if (pathname === "/api/leagues") {
    const season = url.searchParams.get("season");
    if (!validSeason(season)) return json({ error: "Provide a valid four-digit season start year." }, 400);
    return json(await footballApi(`/leagues?season=${encodeURIComponent(season)}`, env, request), 200);
  }
  const teamMatch = pathname.match(/^\/api\/teams\/(\d+)\/statistics$/);
  if (teamMatch) {
    const team = teamMatch[1];
    const league = url.searchParams.get("league");
    const season = url.searchParams.get("season");
    if (!validId(league)) return json({ error: "Provide a valid competition ID." }, 400);
    if (!validSeason(season)) return json({ error: "Provide a valid season start year." }, 400);
    return json(await footballApi(`/teams/statistics?team=${team}&league=${league}&season=${season}`, env, request), 200);
  }
  const predictionMatch = pathname.match(/^\/api\/predictions\/(\d+)$/);
  if (predictionMatch) return json(await footballApi(`/predictions?fixture=${predictionMatch[1]}`, env, request), 200);
  if (pathname === "/api/news") return searchNews(url, env);
  return json({ error: "API route not found." }, 404);
}

async function searchNews(url, env) {
  if (!env.GOOGLE_SEARCH_API_KEY || !env.GOOGLE_SEARCH_ENGINE_ID) {
    throw new Error("News search is not connected yet. Configure Google Programmable Search API credentials.");
  }
  const query = (url.searchParams.get("q") || "").trim();
  const source = url.searchParams.get("source") || "google";
  if (!query || query.length > 180) return json({ error: "Enter a search query under 180 characters." }, 400);
  if (!ALLOWED_NEWS_SOURCES.has(source)) return json({ error: "Unsupported news source." }, 400);
  const search = new URLSearchParams({
    key: env.GOOGLE_SEARCH_API_KEY,
    cx: env.GOOGLE_SEARCH_ENGINE_ID,
    q: `${NEWS_DOMAINS[source] ? `${NEWS_DOMAINS[source]} ` : ""}${query}`,
    num: "8",
    dateRestrict: "d7"
  });
  const result = await fetchJson(`${GOOGLE_SEARCH_API}?${search}`, {});
  return json({
    items: (result.items || []).map((item) => ({
      title: item.title,
      link: item.link,
      snippet: item.snippet,
      displayLink: item.displayLink,
      date: item.pagemap?.metatags?.[0]?.["article:published_time"] || ""
    }))
  }, 200);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return new Response("Not found.", { status: 404 });
    const headers = corsHeaders(request);
    if (!headers) return json({ error: "Origin is not allowed. The API only accepts same-origin requests." }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "GET") return json({ error: "Only GET requests are supported." }, 405, headers);
    try {
      const response = await handleApi(request, env, url);
      for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      return response;
    } catch (error) {
      return json({ error: error.message || "Football service request failed." }, 502, headers);
    }
  }
};
