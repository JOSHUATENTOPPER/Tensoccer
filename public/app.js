const telegram = window.Telegram?.WebApp;
telegram?.ready();
telegram?.expand();

const $ = (selector) => document.querySelector(selector);
const matchList = $("#matches");
const matchState = $("#match-state");
const newsState = $("#news-state");
const newsResults = $("#news-results");
const seasonSelect = $("#season");
const dateInput = $("#match-date");
let matchStatus = "all";
let newsSource = "google";
let fixtureRefreshTimer = 0;

function localDateString(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function showNotice(node, message, isError = false) {
  node.hidden = false;
  node.classList.toggle("error", isError);
  node.textContent = message;
}

async function api(path) {
  const response = await fetch(path, { headers: { Accept: "application/json" } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = response.status === 404 ?
      "The football data service is not connected to this app yet." :
      data.error || `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return data;
}

function fixtureTime(fixture) {
  const date = new Date(fixture.fixture.date);
  return Number.isNaN(date.getTime()) ? "Time TBC" :
    date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function statusLabel(fixture) {
  const status = fixture.fixture.status;
  if (status?.short === "LIVE" || status?.short === "1H" || status?.short === "2H" || status?.short === "HT" || status?.short === "ET" || status?.short === "P") {
    return { text: status.elapsed ? `${status.elapsed}' LIVE` : "LIVE", live: true };
  }
  if (status?.short === "FT" || status?.short === "AET" || status?.short === "PEN") return { text: status.short, live: false };
  return { text: fixtureTime(fixture), live: false };
}

function renderFixtures(fixtures) {
  matchList.replaceChildren();
  $("#match-count").textContent = `${fixtures.length} ${fixtures.length === 1 ? "match" : "matches"}`;
  if (!fixtures.length) {
    showNotice(matchState, "No fixtures were returned for these filters.");
    return;
  }
  matchState.hidden = true;
  fixtures.forEach((fixture) => {
    const state = statusLabel(fixture);
    const homeScore = fixture.goals?.home;
    const awayScore = fixture.goals?.away;
    const hasScore = homeScore !== null && homeScore !== undefined && awayScore !== null && awayScore !== undefined;
    const card = document.createElement("article");
    card.className = "match-card";
    card.innerHTML = `
      <div class="match-meta"><span class="match-league">${escapeHtml(fixture.league?.name)} · ${escapeHtml(fixture.league?.country)}</span><span class="match-state ${state.live ? "is-live" : ""}">${escapeHtml(state.text)}</span></div>
      <div class="teams"><strong class="team-name">${escapeHtml(fixture.teams?.home?.name || "Home")}</strong><span class="score ${hasScore ? "" : "upcoming"}">${hasScore ? `${escapeHtml(homeScore)} : ${escapeHtml(awayScore)}` : "vs"}</span><strong class="team-name">${escapeHtml(fixture.teams?.away?.name || "Away")}</strong></div>
      <div class="match-actions"><small>${escapeHtml(fixture.fixture?.venue?.name || fixture.league?.round || "Match details")}</small><button type="button" class="details-button">Stats & forecast</button></div>
      <div class="detail-panel" hidden></div>`;
    card.querySelector(".details-button").addEventListener("click", () => loadMatchDetails(fixture, card));
    matchList.append(card);
  });
}

function scheduleFixtureRefresh() {
  window.clearInterval(fixtureRefreshTimer);
  fixtureRefreshTimer = window.setInterval(() => {
    if (document.visibilityState === "visible") loadFixtures();
  }, matchStatus === "live" ? 45_000 : 180_000);
}

async function loadCompetitions() {
  try {
    const data = await api(`/api/leagues?season=${encodeURIComponent(seasonSelect.value)}`);
    for (const entry of data.response || []) {
      const league = entry.league;
      if (!league?.id || !league?.name) continue;
      const option = document.createElement("option");
      option.value = league.id;
      option.textContent = `${league.name}${entry.country?.name ? ` · ${entry.country.name}` : ""}`;
      $("#competition").append(option);
    }
  } catch (error) {
    showNotice(matchState, error.message, true);
  }
}

async function loadFixtures() {
  showNotice(matchState, "Loading current fixtures…");
  matchList.replaceChildren();
  const params = new URLSearchParams({ date: dateInput.value, season: seasonSelect.value });
  const league = $("#competition").value;
  if (league) params.set("league", league);
  if (matchStatus === "live") params.set("live", "all");
  try {
    const data = await api(`/api/fixtures?${params}`);
    renderFixtures(data.response || []);
  } catch (error) {
    showNotice(matchState, error.message, true);
  }
}

function formSummary(statistics) {
  const fixtures = statistics.fixtures || {};
  const goals = statistics.goals || {};
  const attack = goals.for?.average?.total || goals.for?.average?.home || "n/a";
  const defense = goals.against?.average?.total || goals.against?.average?.home || "n/a";
  return `Form ${statistics.form || "n/a"} · ${fixtures.wins?.total ?? "?"}W ${fixtures.draws?.total ?? "?"}D ${fixtures.loses?.total ?? "?"}L · ${attack} goals scored / match · ${defense} conceded / match`;
}

async function loadMatchDetails(fixture, card) {
  const panel = card.querySelector(".detail-panel");
  if (!panel.hidden) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  panel.textContent = "Loading season form and forecast…";
  const league = fixture.league?.id;
  const season = fixture.league?.season || seasonSelect.value;
  const fixtureId = fixture.fixture?.id;
  try {
    const [home, away, prediction] = await Promise.all([
      api(`/api/teams/${fixture.teams.home.id}/statistics?league=${league}&season=${season}`),
      api(`/api/teams/${fixture.teams.away.id}/statistics?league=${league}&season=${season}`),
      api(`/api/predictions/${fixtureId}`)
    ]);
    const homeStats = home.response;
    const awayStats = away.response;
    const forecast = prediction.response?.[0]?.predictions;
    if (!homeStats || !awayStats || !forecast) throw new Error("Season stats or forecast are not available for this match.");
    const percentages = forecast.percent || {};
    const outlook = [
      `Home ${escapeHtml(percentages.home ?? "n/a")}`,
      `Draw ${escapeHtml(percentages.draw ?? "n/a")}`,
      `Away ${escapeHtml(percentages.away ?? "n/a")}`
    ].join(" · ");
    panel.innerHTML = `
      <h3>Season performance · ${escapeHtml(season)}</h3>
      <div class="team-stat"><div><strong>${escapeHtml(fixture.teams.home.name)}</strong><span>${escapeHtml(formSummary(homeStats))}</span></div><div><strong>${escapeHtml(fixture.teams.away.name)}</strong><span>${escapeHtml(formSummary(awayStats))}</span></div></div>
      <div class="forecast"><strong>Provider forecast · probability, not certainty</strong><p>${outlook}</p><p>${escapeHtml(forecast.advice || "No written advice available.")}</p></div>`;
  } catch (error) {
    panel.textContent = error.message;
    panel.classList.add("error");
  }
}

async function searchNews(event) {
  event?.preventDefault();
  const query = $("#news-query").value.trim();
  if (!query) {
    showNotice(newsState, "Enter a team, player, competition, or topic to search.", true);
    return;
  }
  showNotice(newsState, "Searching current indexed results…");
  newsResults.replaceChildren();
  try {
    const params = new URLSearchParams({ q: query, source: newsSource });
    const data = await api(`/api/news?${params}`);
    const items = data.items || [];
    if (!items.length) {
      showNotice(newsState, "No indexed articles found for that search.");
      return;
    }
    newsState.hidden = true;
    for (const item of items) {
      let href;
      try {
        const parsed = new URL(item.link);
        if (parsed.protocol !== "https:") continue;
        href = parsed.href;
      } catch {
        continue;
      }
      const link = document.createElement("a");
      link.className = "news-card";
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.innerHTML = `<div class="news-meta"><span>${escapeHtml(item.displayLink || newsSource)}</span><span>${escapeHtml(item.date || "")}</span></div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.snippet)}</p>`;
      newsResults.append(link);
    }
    if (!newsResults.childElementCount) showNotice(newsState, "No safe HTTPS publisher links were returned.");
  } catch (error) {
    showNotice(newsState, error.message, true);
  }
}

function setCurrentSeason() {
  const now = new Date();
  const season = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  for (let year = season; year >= season - 5; year--) {
    const option = document.createElement("option");
    option.value = String(year);
    option.textContent = `${year}/${String(year + 1).slice(-2)}`;
    seasonSelect.append(option);
  }
}

dateInput.value = localDateString();
setCurrentSeason();
$("#refresh-matches").addEventListener("click", loadFixtures);
dateInput.addEventListener("change", loadFixtures);
seasonSelect.addEventListener("change", () => { loadCompetitions(); loadFixtures(); });
$("#competition").addEventListener("change", loadFixtures);
document.querySelectorAll(".filter-tab").forEach((button) => {
  button.addEventListener("click", () => {
    matchStatus = button.dataset.status;
    document.querySelectorAll(".filter-tab").forEach((tab) => {
      const selected = tab === button;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-pressed", String(selected));
    });
    scheduleFixtureRefresh();
    loadFixtures();
  });
});
$("#news-search").addEventListener("submit", searchNews);
document.querySelectorAll(".source-chip").forEach((button) => {
  button.addEventListener("click", () => {
    newsSource = button.dataset.source;
    document.querySelectorAll(".source-chip").forEach((chip) => {
      const selected = chip === button;
      chip.classList.toggle("selected", selected);
      chip.setAttribute("aria-pressed", String(selected));
    });
    searchNews();
  });
});
document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((nav) => nav.classList.toggle("active", nav === item));
  });
});

loadCompetitions();
loadFixtures();
scheduleFixtureRefresh();
