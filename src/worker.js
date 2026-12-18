const FOOTBALL_API = "https://v3.football.api-sports.io";
const ANTHROPIC_API = "https://api.anthropic.com/v1/messages";
const GOOGLE_SEARCH_API = "https://www.googleapis.com/customsearch/v1"; // legacy: shuts down 2027-01-01
const GOOGLE_CSE_SHUTDOWN = Date.UTC(2027, 0, 1);
const FINISHED = ["FT", "AET", "PEN"];
const OUTCOMES = ["home", "draw", "away"];
const NEWS_DOMAINS = { besoccer: "besoccer.com", livescore: "livescore.com", sportybet: "sportybet.com" };

/* ---------- small helpers ---------- */
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}
function httpError(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, extra });
}
const validId = (v) => /^\d{1,12}$/.test(v || "");
const validSeason = (v) => /^\d{4}$/.test(v || "");
const validDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "") &&
  !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round1 = (x) => Math.round(x * 10) / 10;
const str = (v, n = 300) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
