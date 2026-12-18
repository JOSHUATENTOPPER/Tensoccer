import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";

const env = {};

function request(path, options = {}) {
  return new Request(`https://tensoccer.example${path}`, {
    ...options,
    headers: { Origin: "https://tensoccer.example", ...(options.headers || {}) }
  });
}

test("allows same-origin requests without a configured origin variable", async () => {
  const response = await worker.fetch(request("/api/fixtures?date=2026-12-17"), env);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /Configure API_FOOTBALL_KEY/);
});

test("allows same-origin requests without an Origin header", async () => {
  const response = await worker.fetch(new Request("https://tensoccer.example/api/fixtures?date=2026-12-17"), env);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /Configure API_FOOTBALL_KEY/);
});

test("blocks requests from other origins", async () => {
  const response = await worker.fetch(new Request("https://tensoccer.example/api/fixtures", {
    headers: { Origin: "https://other.example" }
  }), env);
  assert.equal(response.status, 403);
});

test("validates fixture date and refuses malformed competition ids", async () => {
  const date = await worker.fetch(request("/api/fixtures?date=2026-02-31"), env);
  assert.equal(date.status, 400);
  const league = await worker.fetch(request("/api/fixtures?league=not-a-number"), env);
  assert.equal(league.status, 400);
});

test("reports missing football provider credentials without making a network request", async () => {
  const response = await worker.fetch(request("/api/fixtures?date=2026-12-17"), env);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /Configure API_FOOTBALL_KEY/);
});

test("forwards fixture queries to the provider using a server-side key", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(String(url), /\/fixtures\?/);
    assert.equal(options.headers["x-apisports-key"], "test-key-not-returned-to-client");
    return Response.json({ response: [{ fixture: { id: 7 } }] });
  });
  const response = await worker.fetch(
    request("/api/fixtures?date=2026-12-17&league=39&season=2026"),
    { ...env, API_FOOTBALL_KEY: "test-key-not-returned-to-client" }
  );
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).response, [{ fixture: { id: 7 } }]);
});

test("returns provider rejection details without exposing the API key", async (t) => {
  const apiKey = "private-api-key-for-test";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ errors: { token: `Invalid key ${apiKey}` } })
  );
  const response = await worker.fetch(
    request("/api/fixtures?date=2026-12-17"),
    { ...env, API_FOOTBALL_KEY: apiKey }
  );
  const body = await response.json();
  assert.equal(response.status, 502);
  assert.match(body.error, /token: Invalid key \[redacted\]/);
  assert.doesNotMatch(body.error, new RegExp(apiKey));
});

test("caches successful football data responses between visitors", async (t) => {
  const previousCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
  const entries = new Map();
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        async match(key) { return entries.get(key.url)?.clone(); },
        async put(key, response) { entries.set(key.url, response.clone()); }
      }
    }
  });
  t.after(() => {
    if (previousCaches) Object.defineProperty(globalThis, "caches", previousCaches);
    else delete globalThis.caches;
  });
  let upstreamRequests = 0;
  t.mock.method(globalThis, "fetch", async () => {
    upstreamRequests += 1;
    return Response.json({ response: [{ fixture: { id: 7 } }] });
  });
  const first = await worker.fetch(
    request("/api/fixtures?date=2026-12-17"),
    { ...env, API_FOOTBALL_KEY: "test-key" }
  );
  const second = await worker.fetch(
    request("/api/fixtures?date=2026-12-17"),
    { ...env, API_FOOTBALL_KEY: "test-key" }
  );
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(upstreamRequests, 1);
});

test("caches rate-limit responses briefly to avoid repeated upstream requests", async (t) => {
  const previousCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
  const entries = new Map();
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        async match(key) { return entries.get(key.url)?.clone(); },
        async put(key, response) { entries.set(key.url, response.clone()); }
      }
    }
  });
  t.after(() => {
    if (previousCaches) Object.defineProperty(globalThis, "caches", previousCaches);
    else delete globalThis.caches;
  });
  let upstreamRequests = 0;
  t.mock.method(globalThis, "fetch", async () => {
    upstreamRequests += 1;
    return Response.json({ errors: { rateLimit: "Too many requests." } });
  });
  const envWithKey = { ...env, API_FOOTBALL_KEY: "test-key" };
  const first = await worker.fetch(request("/api/fixtures?date=2026-12-17"), envWithKey);
  const second = await worker.fetch(request("/api/fixtures?date=2026-12-17"), envWithKey);
  assert.equal(first.status, 502);
  assert.equal(second.status, 502);
  assert.match((await second.json()).error, /rateLimit: Too many requests/);
  assert.equal(upstreamRequests, 1);
});

test("requires valid team, league, and season values", async () => {
  const response = await worker.fetch(request("/api/teams/42/statistics?league=bad&season=2026"), env);
  assert.equal(response.status, 400);
});

test("news route reports missing Google credentials clearly", async () => {
  const response = await worker.fetch(request("/api/news?q=football&source=google"), env);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /Google Programmable Search/);
});
