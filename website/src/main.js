import { api } from "./core/api.js";
import { mountThemeToggle } from "./core/theme.js";
import { parseRoute, startRouter } from "./core/router.js";
import { emptyState, esc, icon } from "./core/dom.js";
import { fullTime, integer, winRate } from "./core/format.js";
import { hero, statsGrid, summitPreview, formatLegend } from "./domains/stats/view.js";
import { podium, rankBoard, tierLegend } from "./domains/ranking/view.js";
import { matchFeed } from "./domains/match/view.js";
import { searchPanel, searchResults } from "./domains/player/search.js";
import {
  filterHistory, historyCard, historyFilters, modeGrid, pbBestSection,
  preferencePanel, profileCells, profileHero
} from "./domains/player/profile.js";
import { mountEloChart } from "./domains/player/chart.js";
import { presenceCard, presenceTrend, mountPresenceChart } from "./domains/presence/view.js";
import { SR_KINDS, speedrunBoard, speedrunGrid, speedrunHero, speedrunToolbar } from "./domains/speedrun/view.js";
import { rulesPage } from "./domains/rules/view.js";

const app = document.getElementById("app");
const tabs = document.getElementById("tabs");
const footStats = document.getElementById("foot-stats");
const footRefresh = document.getElementById("foot-refresh");
const LB_LIMIT = 20;
const SR_LIMIT = 20;
let leaderboardOffset = 0;
let renderVersion = 0;
let cleanup = () => {};
let hasNavigated = false;

const srState = { kind: "allpeak", playstyle: 0, view: "best", biome: 0, offset: 0, cache: null };
const matchesState = { filter: "all", cache: null };
let profileState = null;

function setActive(route) {
  tabs.querySelectorAll("a").forEach((link) => {
    const active = link.dataset.route === route;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function beginPage(route, title) {
  cleanup();
  cleanup = () => {};
  const version = ++renderVersion;
  setActive(route);
  document.title = `${title}｜PeakCSR 天梯`;
  window.scrollTo({ top: 0, behavior: "auto" });
  return version;
}

function loadingPage(rows = 3) {
  app.innerHTML = `<div class="page-loading" aria-label="正在读取云端数据"><div class="skeleton skeleton-hero"></div><div class="skeleton-grid">${Array.from({ length: rows }, () => '<div class="skeleton"></div>').join("")}</div></div>`;
}

function setRefreshed(timestamp) {
  const value = Number(timestamp);
  footRefresh.textContent = value ? `数据更新于 ${fullTime(value)}` : `页面读取于 ${new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`;
}

function isStale(version) {
  return version !== renderVersion;
}

function showError(error) {
  app.innerHTML = `<div class="page-masthead"><div><div class="eyebrow">CONNECTION LOST</div><h1>山路暂时起雾了</h1><p>别急，大本营的灯火还亮着，等雾气散一点再试一次。</p></div></div>
    <section class="error-state"><h3>这一页没有加载成功</h3><p>${esc(error?.message || "请稍后重试")}</p><button class="button button-primary" id="retry-page" type="button">${icon("retry")} 重新连接</button></section>`;
  document.getElementById("retry-page").addEventListener("click", route);
}

// ===== 首页 =====
async function renderHome() {
  const version = beginPage("home", "总览");
  loadingPage();
  try {
    const [stats, recent, leaders, presence] = await Promise.all([
      api("/stats"),
      api("/matches/recent?limit=5"),
      api("/leaderboard?limit=3&offset=0"),
      api("/presence/summary").catch(() => ({ online: 0, waiting: 0, active: 0, spectating: 0, empty: true, byFormat: [], ascents: [] }))
    ]);
    if (isStale(version)) return;
    const matches = Array.isArray(recent.matches) ? recent.matches : [];
    const entries = Array.isArray(leaders.entries) ? leaders.entries : [];
    app.innerHTML = `${hero(stats, entries[0], presence)}${presenceCard(presence)}${statsGrid(stats)}
      <div class="home-grid">
        <section class="home-feed notice-sheet enter" aria-labelledby="recent-title">
          <div class="sheet-head"><div class="section-heading section-compact"><div><div class="eyebrow">LATEST FIELD REPORTS</div><h2 id="recent-title">山脚下的最新战报</h2><p>刚冲过终点线的名字，会被山风一路吹回大本营。</p></div><a class="text-link" href="#/matches">全部战报 ${icon("arrow")}</a></div></div>
          <div class="perforation" aria-hidden="true"></div>
          ${matches.length ? matchFeed(matches) : emptyState("山顶还很安静", "还没有对局——去游戏里开一局，成为第一份战报吧。", '<a class="button button-secondary" href="#/leaderboard">先看看冲线榜</a>')}
        </section>
        ${summitPreview(entries)}
      </div>${formatLegend()}`;
    footStats.textContent = `PCSR 注册玩家 ${integer(stats.totalPlayers)} · 累计对局 ${integer(stats.totalMatches)} · 24 小时 ${integer(stats.matchesLast24h)} 场`;
    setRefreshed(stats.refreshedAt);
  } catch (error) { if (!isStale(version)) showError(error); }
}

// ===== 冲线榜 =====
async function renderLeaderboard() {
  const version = beginPage("leaderboard", "冲线榜");
  loadingPage(4);
  try {
    const data = await api(`/leaderboard?limit=${LB_LIMIT}&offset=${leaderboardOffset}`);
    if (isStale(version)) return;
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const offset = integer(data.offset, leaderboardOffset);
    const total = integer(data.total);
    const leaders = offset === 0 ? entries.slice(0, 3) : [];
    const remaining = offset === 0 ? entries.slice(3) : entries;
    app.innerHTML = `<div class="page-masthead enter"><div><div class="eyebrow">THE SUMMIT BOARD</div><h1>冲线榜</h1>
      <p>从大本营到山顶，每一分都有来路。这里记录着全服攀登者的实时高度与交手战绩。</p>${tierLegend()}</div>
      <div class="page-total"><strong>${total}</strong><span>名攀登者</span></div></div>
      ${entries.length ? `${podium(leaders)}${remaining.length ? rankBoard(remaining, offset + leaders.length) : ""}` : emptyState("冲线榜还在等第一位攀登者", "第一场对局结算之后，这里就会亮起第一个名字。", '<a class="button button-primary" href="#/rules">了解 PCSR 规则</a>')}
      ${total > LB_LIMIT ? `<nav class="pager" aria-label="排行榜分页"><button class="button button-secondary" id="lb-prev" type="button" ${offset <= 0 ? "disabled" : ""}>${icon("back")} 上一页</button><span>${total ? offset + 1 : 0}–${Math.min(total, offset + entries.length)} / ${total}</span><button class="button button-secondary" id="lb-next" type="button" ${offset + LB_LIMIT >= total ? "disabled" : ""}>下一页 ${icon("arrow")}</button></nav>` : ""}`;
    const previous = document.getElementById("lb-prev");
    const next = document.getElementById("lb-next");
    if (previous) previous.addEventListener("click", () => { leaderboardOffset = Math.max(0, offset - LB_LIMIT); renderLeaderboard(); });
    if (next) next.addEventListener("click", () => { leaderboardOffset = offset + LB_LIMIT; renderLeaderboard(); });
    footStats.textContent = `冲线榜共 ${total} 名攀登者`;
    setRefreshed(data.refreshedAt);
  } catch (error) { if (!isStale(version)) showError(error); }
}

// ===== 全服速通榜 =====
function srKindInfo(key) {
  return SR_KINDS.find((item) => item.key === key) || SR_KINDS[0];
}

async function renderSpeedrun() {
  const version = beginPage("speedrun", "全服速通榜");
  loadingPage(4);
  const info = srKindInfo(srState.kind);
  const hasGrid = info.key === "sprint" || info.key === "segment";
  const subKey = hasGrid ? srState.biome : info.subKey;
  try {
    const data = await api(`/pbs/board?kind=${info.wire}&subKey=${subKey}&playstyle=${srState.playstyle}&view=${srState.view}&limit=${SR_LIMIT}&offset=${srState.offset}`);
    if (isStale(version)) return;
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const overview = Array.isArray(data.overview) ? data.overview : [];
    const total = integer(data.total);
    srState.cache = data;
    app.innerHTML = `${speedrunHero()}
      ${speedrunToolbar(srState.kind, srState.playstyle, srState.view)}
      ${hasGrid ? speedrunGrid(overview, srState.biome, srState.playstyle, srState.view, data.refreshedAt) : ""}
      ${speedrunBoard(entries, srState.kind, srState.playstyle, srState.view, srState.offset, total, data.refreshedAt)}
      ${total > SR_LIMIT ? `<nav class="pager" aria-label="速通榜分页"><button class="button button-secondary" id="sr-prev" type="button" ${srState.offset <= 0 ? "disabled" : ""}>${icon("back")} 上一页</button><span>${srState.offset + 1}–${Math.min(total, srState.offset + entries.length)} / ${total}</span><button class="button button-secondary" id="sr-next" type="button" ${srState.offset + SR_LIMIT >= total ? "disabled" : ""}>下一页 ${icon("arrow")}</button></nav>` : ""}`;
    bindSpeedrun(version);
    footStats.textContent = `全服速通榜 · ${info.name} · ${srState.view === "avg" ? "平均" : "最佳"} · 共 ${total} 位玩家`;
    setRefreshed(data.refreshedAt);
  } catch (error) { if (!isStale(version)) showError(error); }
}

function bindSpeedrun(version) {
  app.querySelectorAll("[data-sr-kind]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.srKind;
      if (next === srState.kind) return;
      srState.kind = next;
      srState.offset = 0;
      renderSpeedrun();
    });
  });
  app.querySelectorAll("[data-sr-playstyle]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = Number(button.dataset.srPlaystyle) === 1 ? 1 : 0;
      if (next === srState.playstyle) return;
      srState.playstyle = next;
      srState.offset = 0;
      renderSpeedrun();
    });
  });
  app.querySelectorAll("[data-sr-view]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.srView === "avg" ? "avg" : "best";
      if (next === srState.view) return;
      srState.view = next;
      srState.offset = 0;
      renderSpeedrun();
    });
  });
  app.querySelectorAll("[data-sr-biome]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = Number(button.dataset.srBiome);
      if (!Number.isFinite(next) || next === srState.biome) return;
      srState.biome = next;
      srState.offset = 0;
      renderSpeedrun();
    });
  });
  const previous = document.getElementById("sr-prev");
  const next = document.getElementById("sr-next");
  if (previous) previous.addEventListener("click", () => { srState.offset = Math.max(0, srState.offset - SR_LIMIT); renderSpeedrun(); });
  if (next) next.addEventListener("click", () => { srState.offset += SR_LIMIT; renderSpeedrun(); });
  void version;
}

// ===== 最近对局战报 =====
function matchesFilterBar(active) {
  const items = [
    { key: "all", label: "全部" },
    { key: "standard", label: "全山标准" },
    { key: "hardcore", label: "高难天阶" },
    { key: "sprint", label: "单群系冲刺" },
    { key: "pure", label: "纯体术" }
  ];
  return `<div class="pill-group" role="group" aria-label="战报筛选">${items.map((item) => `<button type="button" class="pill${item.key === active ? " selected" : ""}" data-match-filter="${item.key}">${esc(item.label)}</button>`).join("")}</div>`;
}

function filterMatches(matches, filter) {
  const list = Array.isArray(matches) ? matches : [];
  if (filter === "standard") return list.filter((m) => Number(m.format) === 0);
  if (filter === "hardcore") return list.filter((m) => Number(m.format) === 1);
  if (filter === "sprint") return list.filter((m) => Number(m.format) === 2);
  if (filter === "pure") return list.filter((m) => Number(m.playstyle) === 1);
  return list;
}

async function renderMatches() {
  const version = beginPage("matches", "对局战报");
  loadingPage(4);
  try {
    const data = await api("/matches/recent?limit=40");
    if (isStale(version)) return;
    const matches = Array.isArray(data.matches) ? data.matches : [];
    matchesState.cache = matches;
    paintMatches(version, data.refreshedAt);
  } catch (error) { if (!isStale(version)) showError(error); }
}

function paintMatches(version, refreshedAt) {
  if (isStale(version)) return;
  const matches = matchesState.cache || [];
  const visible = filterMatches(matches, matchesState.filter);
  const totalPure = matches.filter((m) => Number(m.playstyle) === 1).length;
  app.innerHTML = `<div class="matches-page">
    <div class="page-masthead enter"><div><div class="eyebrow">FIELD REPORT ARCHIVE</div><h1>对局战报</h1>
      <p>胜者冲线，双方进度、ELO 变化、赛制与玩法一并留档。每一场，都是通向山顶的一步；逐段用时对比，可在游戏内翻看个人战报。</p></div>
      <div class="page-total"><strong>${matches.length}</strong><span>场最近战报</span></div></div>
    <section class="matches-toolbar notice-sheet enter" aria-label="战报筛选">
      <div class="section-heading section-compact"><div><div class="eyebrow">FILTER</div><h2>按赛制与玩法筛选</h2></div>
      <span class="muted">其中纯体术对局 ${totalPure} 场</span></div>
      <div class="perforation" aria-hidden="true"></div>
      <div class="matches-filter-row">${matchesFilterBar(matchesState.filter)}<span class="muted">显示 ${visible.length} / ${matches.length} 场</span></div>
    </section>
    ${matches.length ? `<section class="matches-board notice-sheet enter" aria-label="最近对局时间线">${visible.length ? matchFeed(visible) : emptyState("这个筛选条件下没有战报", "换个筛选看看，或者去游戏里再开一局。", '<a class="button button-secondary" href="#/leaderboard">查看冲线榜</a>')}</section>` : emptyState("山顶还很安静", "还没有对局——去游戏里开一局吧。", '<a class="button button-primary" href="#/leaderboard">查看冲线榜</a>')}</div>`;
  app.querySelectorAll("[data-match-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      matchesState.filter = button.dataset.matchFilter || "all";
      paintMatches(version, refreshedAt);
    });
  });
  footStats.textContent = `最近 ${matches.length} 场对局已归档 · 显示 ${visible.length} 场`;
  setRefreshed(refreshedAt);
}

// ===== 寻找玩家 =====
function renderPlayers() {
  beginPage("players", "寻找玩家");
  app.innerHTML = `<div class="page-masthead enter"><div><div class="eyebrow">CLIMBER DIRECTORY</div><h1>玩家名录</h1><p>找到你的战友或下一个对手，看看他们一路如何走来。</p></div></div>
    ${searchPanel()}<div class="search-results" id="search-results">${emptyState("输入名字，开始寻找", "至少输入 2 个字符，即可搜索云端玩家名录——PCSR 昵称与 Steam 名都行。", '<a class="button button-secondary" href="#/leaderboard">浏览冲线榜</a>')}</div>`;
  footStats.textContent = "玩家档案来自 PCSR 天梯云端";
  setRefreshed();
  const form = document.getElementById("player-search");
  const input = document.getElementById("player-query");
  const results = document.getElementById("search-results");
  const errorMessage = document.getElementById("search-error");
  let searchVersion = 0;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    errorMessage.hidden = true;
    if (query.length < 2) {
      errorMessage.textContent = "请至少输入 2 个字符再搜索。";
      errorMessage.hidden = false;
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    input.removeAttribute("aria-invalid");
    const button = form.querySelector("button[type=submit]");
    const current = ++searchVersion;
    button.disabled = true;
    button.textContent = "正在搜索…";
    results.innerHTML = '<div class="skeleton skeleton-row"></div><div class="skeleton skeleton-row"></div><div class="skeleton skeleton-row"></div>';
    try {
      const data = await api(`/search?q=${encodeURIComponent(query)}`);
      if (current !== searchVersion) return;
      const entries = Array.isArray(data.entries) ? data.entries : [];
      results.innerHTML = entries.length
        ? searchResults(entries)
        : emptyState("没有找到这位攀登者", `没有与「${query}」匹配的玩家，试试缩短名字或检查拼写。`, '<a class="button button-secondary" href="#/leaderboard">去冲线榜看看</a>');
      setRefreshed(data.refreshedAt);
    } catch (error) {
      if (current !== searchVersion) return;
      results.innerHTML = `<div class="error-state"><h3>搜索没有完成</h3><p>${esc(error.message)}</p></div>`;
    } finally {
      if (current === searchVersion) {
        button.disabled = false;
        button.innerHTML = `搜索玩家 ${icon("arrow")}`;
      }
    }
  });
}

// ===== 玩家档案 =====
async function renderProfile(steamId) {
  const version = beginPage("players", "玩家档案");
  loadingPage(4);
  try {
    const [profileData, historyData, pbsData] = await Promise.all([
      api(`/profile?steamId=${encodeURIComponent(steamId)}`),
      api(`/history?steamId=${encodeURIComponent(steamId)}`),
      api(`/pbs?steamId=${encodeURIComponent(steamId)}`).catch(() => ({ pbs: [] }))
    ]);
    if (isStale(version)) return;
    const player = profileData.profile;
    if (!player) throw new Error("没有找到这位玩家的档案");
    profileState = {
      steamId,
      player,
      rank: profileData.rank,
      history: Array.isArray(historyData.history) ? historyData.history : [],
      pbs: Array.isArray(pbsData.pbs) ? pbsData.pbs : [],
      pbPlaystyle: 0,
      historyFilter: "all",
      refreshedAt: profileData.refreshedAt || historyData.refreshedAt || pbsData.refreshedAt
    };
    paintProfile(version);
  } catch (error) { if (!isStale(version)) showError(error); }
}

function paintProfile(version) {
  if (isStale(version) || !profileState) return;
  const { player, rank, history, pbs, pbPlaystyle, historyFilter } = profileState;
  const chronological = [...history].sort((a, b) => Number(a.settledAt) - Number(b.settledAt));
  const latestFirst = [...chronological].reverse();
  const firstElo = chronological.length ? integer(chronological[0].eloBefore || chronological[0].eloAfter) : integer(player.elo);
  const lastElo = chronological.length ? integer(chronological[chronological.length - 1].eloAfter) : integer(player.elo);
  const change = lastElo - firstElo;
  const visibleHistory = filterHistory(latestFirst, historyFilter);

  document.title = `${player.nickname || player.player_name || "玩家档案"}｜PeakCSR 天梯`;
  app.innerHTML = `<a class="text-link back-link profile-back" href="#/players">${icon("back")} 返回玩家名录</a>
    ${profileHero(player, rank)}
    <div class="profile-dashboard notice-sheet enter enter-delay">
      <section class="chart-panel" aria-labelledby="elo-chart-title">
        <div class="chart-head"><div><div class="eyebrow">ALTITUDE LOG</div><h2 id="elo-chart-title">ELO 攀爬曲线</h2></div><span class="chart-change ${change >= 0 ? "up" : "down"}">${chronological.length ? `${change >= 0 ? "+" : "−"}${Math.abs(change)} ELO` : "暂无变化"}</span></div>
        ${chronological.length ? `<div class="chart-wrap"><canvas id="elo-chart"></canvas></div><div class="chart-axis-note"><span>${esc(fullTime(chronological[0].settledAt))}</span><span>悬停、触控或方向键查看每场</span><span>${esc(fullTime(chronological[chronological.length - 1].settledAt))}</span></div>` : emptyState("曲线等待第一笔记录", "完成一场计分对局后，这里会画出你的高度变化。")}
      </section>
      ${profileCells(player)}
    </div>
    <div id="pb-panel">${pbBestSection(player, pbs, pbPlaystyle)}</div>
    <section class="page-section mode-section notice-sheet enter" aria-labelledby="mode-title"><div class="sheet-head"><div class="section-heading section-compact"><div><div class="eyebrow">ROUTES & MODES</div><h2 id="mode-title">不同山路的成绩</h2><p>三大赛制的胜负与胜率分布。</p></div></div></div><div class="perforation" aria-hidden="true"></div>${modeGrid(player)}</section>
    ${preferencePanel(player)}
    <section class="profile-history notice-sheet enter" aria-labelledby="history-title">
      <div class="sheet-head"><div class="section-heading section-compact"><div><div class="eyebrow">PERSONAL FIELD LOG</div><h2 id="history-title">最近对局</h2><p>点进对局可以回看对手与每场的高度变化。</p></div>${historyFilters(historyFilter)}</div></div>
      <div class="perforation" aria-hidden="true"></div>
      <div id="history-list">${visibleHistory.length ? `<div class="match-feed">${visibleHistory.map(historyCard).join("")}</div>` : emptyState("还没有符合的对局记录", "去游戏里开一局，第一场胜利就在前面。", '<a class="button button-primary" href="#/leaderboard">返回冲线榜</a>')}</div>
    </section>`;
  if (chronological.length) cleanup = mountEloChart(document.getElementById("elo-chart"), chronological);

  footStats.textContent = `${integer(player.wins) + integer(player.losses) + integer(player.draws)} 场对局 · 胜率 ${winRate(player)}% · 最高纪录 ${integer(player.peak_elo)}`;
  setRefreshed(profileState.refreshedAt);
  bindProfileToggles(version);
}

function bindProfileToggles(version) {
  const bindPb = () => {
    app.querySelectorAll("[data-pb-playstyle]").forEach((button) => {
      button.addEventListener("click", () => {
        const next = Number(button.dataset.pbPlaystyle) === 1 ? 1 : 0;
        if (next === profileState.pbPlaystyle) return;
        profileState.pbPlaystyle = next;
        document.getElementById("pb-panel").innerHTML = pbBestSection(profileState.player, profileState.pbs, next);
        bindPb();
      });
    });
  };
  bindPb();

  app.querySelectorAll("[data-history-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.historyFilter || "all";
      if (next === profileState.historyFilter) return;
      profileState.historyFilter = next;
      const latestFirst = [...profileState.history].sort((a, b) => Number(b.settledAt) - Number(a.settledAt));
      const visible = filterHistory(latestFirst, next);
      document.getElementById("history-list").innerHTML = visible.length
        ? `<div class="match-feed">${visible.map(historyCard).join("")}</div>`
        : emptyState("还没有符合的对局记录", "换个筛选看看，或者去游戏里再开一局。", '<a class="button button-primary" href="#/leaderboard">返回冲线榜</a>');
      app.querySelectorAll("[data-history-filter]").forEach((chip) => chip.classList.toggle("selected", chip.dataset.historyFilter === next));
    });
  });
  void version;
}

// ===== 实时在线 =====
async function renderPresence() {
  const version = beginPage("presence", "实时在线");
  loadingPage(4);
  try {
    const [summary, trend] = await Promise.all([
      api("/presence/summary"),
      api("/presence/trend?hours=24").catch(() => ({ hours: 24, points: [] }))
    ]);
    if (isStale(version)) return;
    const points = Array.isArray(trend.points) ? trend.points : [];
    app.innerHTML = `<div class="page-masthead enter"><div><div class="eyebrow">LIVE PRESENCE</div><h1>实时在线</h1>
      <p>此刻有多少攀登者正在 PCSR 的大本营里排队、激战或安静地观战，以及他们各自挂在哪个赛制与天阶。</p></div>
      <div class="page-total"><strong>${integer(summary.online)}</strong><span>人正在 PCSR 中</span></div></div>
      ${presenceCard(summary)}
      ${presenceTrend(trend)}`;
    if (points.length) cleanup = mountPresenceChart(document.getElementById("presence-chart"), points);
    footStats.textContent = `在线 ${integer(summary.online)} · 匹配中 ${integer(summary.waiting)} · 激战中 ${integer(summary.active)} · 观战中 ${integer(summary.spectating)}`;
    setRefreshed(summary.refreshedAt);
  } catch (error) { if (!isStale(version)) showError(error); }
}

// ===== 规则 =====
function renderRules() {
  beginPage("rules", "赛制与规则");
  app.innerHTML = rulesPage();
  footStats.textContent = "规则与游戏内《PCSR 手册》相同";
  setRefreshed();
}

function notFound() {
  beginPage("", "页面不存在");
  app.innerHTML = `<div class="page-masthead"><div><div class="eyebrow">OFF THE TRAIL</div><h1>走到了地图外</h1><p>这条山路不存在，回到大本营重新出发吧。</p></div></div><a class="button button-primary" href="#/">返回总览 ${icon("arrow")}</a>`;
}

function route() {
  const { parts } = parseRoute();
  if (!parts.length) return renderHome();
  if (parts[0] === "leaderboard" && parts.length === 1) return renderLeaderboard();
  if (parts[0] === "speedrun" && parts.length === 1) return renderSpeedrun();
  if (parts[0] === "matches" && parts.length === 1) return renderMatches();
  if (parts[0] === "players" && parts.length === 1) return renderPlayers();
  if (parts[0] === "presence" && parts.length === 1) return renderPresence();
  if (parts[0] === "rules" && parts.length === 1) return renderRules();
  if (parts[0] === "player" && parts[1] && parts.length === 2) return renderProfile(parts[1]);
  notFound();
}

window.addEventListener("hashchange", () => {
  if (hasNavigated) app.focus({ preventScroll: true });
  hasNavigated = true;
});
mountThemeToggle(document.getElementById("theme-toggle"));
startRouter(route);
