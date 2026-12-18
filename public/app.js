const telegram = window.Telegram?.WebApp;
telegram?.ready();
telegram?.expand();

const $ = (selector) => document.querySelector(selector);
const matchList = $("#matches");
const matchState = $("#match-state");
const newsState = $("#news-state");
const newsResults = $("#news-results");
const seasonSelect = $("#season");
const competitionSelect = $("#competition");
const dateInput = $("#match-date");

const state = {
  status: "all", source: "web", timer: 0, busy: 0,
  fixtures: new Map(),   // fixture id -> provider fixture
  open: new Set(),       // fixture ids whose analysis panel is open
  data: new Map()        // fixture id -> { base, agent }
};

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } }
};

/* ---------- helpers ---------- */
function localDateString(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
const seasonForDate = (dateString) => {
  const [year, month] = dateString.split("-").map(Number);
  return month >= 7 ? year : year - 1;
