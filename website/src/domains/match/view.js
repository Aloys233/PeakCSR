import { clockParts, delta, fullTime, integer, percent, timeAgo } from "../../core/format.js";
import { esc, icon, playstyleTag } from "../../core/dom.js";
import { ascentShort, formatInfo, seedTypeName, tierColorFromElo, verifyLabel } from "../../core/game.js";

export function renderClockHtml(milliseconds) {
  const parts = clockParts(milliseconds);
  if (!parts.valid) return `<span class="clock-main">--:--</span>`;
  return `<span class="clock-main">${esc(parts.main)}</span><span class="clock-ms">${esc(parts.ms)}</span>`;
}

function eloSeq(before, after) {
  if (Number(before) > 0 && Number(after) > 0) return `${integer(before)} → ${integer(after)}`;
  if (Number(after) > 0) return `结算 ${integer(after)}`;
  return "";
}

export function publicMatchMeta(match) {
  return {
    matchKey: String(match.matchKey || ""),
    querySteamId: String(match.winnerSteamId || match.loserSteamId || ""),
    inviteCode: match.inviteCode || "",
    seed: match.seed,
    seedType: match.seedType,
    levelIndex: match.levelIndex,
    format: match.format,
    ascent: match.ascent,
    playstyle: match.playstyle,
    route: match.route,
    durationMs: Number(match.durationMs) || 0,
    isVoid: false,
    verifyMethod: match.verifyMethod,
    settledAt: match.settledAt,
    leftLabel: "胜者",
    rightLabel: "落败",
    winnerName: match.winnerName || "匿名攀登者",
    loserName: match.loserName || "匿名攀登者",
    leftName: match.winnerName || "匿名攀登者",
    rightName: match.loserName || "匿名攀登者",
    leftSteamId: match.winnerSteamId || "",
    rightSteamId: match.loserSteamId || "",
    leftDelta: integer(match.winnerDelta),
    rightDelta: integer(match.loserDelta),
    leftEloBefore: integer(match.winnerEloBefore),
    leftEloAfter: integer(match.winnerEloAfter),
    rightEloBefore: integer(match.loserEloBefore),
    rightEloAfter: integer(match.loserEloAfter),
    leftProgress: Math.min(1, Math.max(0, Number(match.winnerProgress) || 0)),
    rightProgress: Math.min(1, Math.max(0, Number(match.loserProgress) || 0)),
    leftEnteredNadir: typeof match.winnerEnteredNadir === "boolean" ? match.winnerEnteredNadir : null,
    rightEnteredNadir: typeof match.loserEnteredNadir === "boolean" ? match.loserEnteredNadir : null,
    leftTone: "is-win",
    rightTone: "is-loss"
  };
}

export function buildPublicMetaMap(matches) {
  const map = new Map();
  for (const m of Array.isArray(matches) ? matches : []) {
    const key = String(m.matchKey || `${m.inviteCode || ""}|${m.seed || ""}|${m.settledAt || ""}`);
    map.set(key, publicMatchMeta(m));
  }
  return map;
}

export function matchCard(match, { highlighted = false } = {}) {
  const key = String(match.matchKey || `${match.inviteCode || ""}|${match.seed || ""}|${match.settledAt || ""}`);
  const winnerProgress = Math.min(1, Math.max(0, Number(match.winnerProgress) || 0));
  const loserProgress = Math.min(1, Math.max(0, Number(match.loserProgress) || 0));
  const leadGap = Math.round(Math.max(0, winnerProgress - loserProgress) * 100);
  const hasDuration = Number(match.durationMs) > 0;
  const format = formatInfo(match.format);
  const ascent = ascentShort(match.ascent);
  const nadir = Number(match.ascent) >= 8;
  const routeTag = Number(match.format) === 2 && integer(match.route) > 0
    ? `<span class="tag">路线 #${integer(match.route)}</span>` : "";
  const wColor = Number(match.winnerEloAfter) > 0 ? tierColorFromElo(match.winnerEloAfter) : "var(--live)";
  const lColor = Number(match.loserEloAfter) > 0 ? tierColorFromElo(match.loserEloAfter) : "var(--dim)";
  const wDelta = integer(match.winnerDelta);
  const lDelta = integer(match.loserDelta);
  const wSeq = eloSeq(match.winnerEloBefore, match.winnerEloAfter);
  const lSeq = eloSeq(match.loserEloBefore, match.loserEloAfter);
  const wName = match.winnerName || "匿名攀登者";
  const lName = match.loserName || "匿名攀登者";

  const metaBits = [
    match.levelIndex == null ? "" : `地图 #${integer(match.levelIndex)}`,
    Number(match.seedType) >= 0 ? seedTypeName(match.seedType) : "",
    verifyLabel(match.verifyMethod)
  ].filter(Boolean);

  return `<article class="chronicle-item">
    <div class="chronicle-rail" aria-hidden="true">
      <span class="chronicle-node${highlighted ? " is-highlight" : " is-win"}">${icon("crown")}</span>
    </div>
    <div class="chronicle-card${highlighted ? " is-highlight" : ""}" data-match-key="${esc(key)}">
      <div class="chronicle-head-click">
        <div class="chronicle-hero">
          <div class="chronicle-side is-win">
            <div class="chronicle-role-row">
              <span class="chronicle-role-badge is-win">WINNER</span>
              ${nadir && match.winnerEnteredNadir ? `<span class="nadir-mark">天底 ✓</span>` : ""}
            </div>
            <div class="chronicle-player-line">
              <i class="chronicle-tier-dot" style="background:${wColor}" aria-hidden="true"></i>
              <a class="duel-name" href="#/player/${encodeURIComponent(match.winnerSteamId)}">${esc(wName)}</a>
              <span class="delta-pill up">${esc(delta(wDelta))}</span>
            </div>
            ${wSeq ? `<div class="chronicle-elo-line mono">${esc(wSeq)}</div>` : ""}
          </div>

          <div class="chronicle-center">
            <span class="chronicle-clock-kicker">${hasDuration ? "MATCH TIME" : "NO CLOCK"}</span>
            <strong class="duel-clock${hasDuration ? "" : " is-empty"}">${renderClockHtml(match.durationMs)}</strong>
            <span class="duel-center-note">${hasDuration ? (leadGap > 0 ? `领先 ${leadGap}% 冲线` : "完赛冲线") : (leadGap > 0 ? `进度领先 ${leadGap}%` : "时长未记录")}</span>
          </div>

          <div class="chronicle-side is-loss">
            <div class="chronicle-role-row">
              ${nadir && match.loserEnteredNadir ? `<span class="nadir-mark">天底 ✓</span>` : ""}
              <span class="chronicle-role-badge is-loss">DEFEAT</span>
            </div>
            <div class="chronicle-player-line">
              <span class="delta-pill down">${esc(delta(lDelta))}</span>
              <a class="duel-name" href="#/player/${encodeURIComponent(match.loserSteamId)}">${esc(lName)}</a>
              <i class="chronicle-tier-dot" style="background:${lColor}" aria-hidden="true"></i>
            </div>
            ${lSeq ? `<div class="chronicle-elo-line mono">${esc(lSeq)}</div>` : ""}
          </div>
        </div>

        <div class="race-tracks" aria-label="双方攀爬进度对比">
          <div class="race-track-row is-win">
            <span class="race-track-name">${esc(wName)}</span>
            <div class="race-track-rail"><i style="width:${percent(winnerProgress)}"></i></div>
            <span class="race-track-pct mono">${percent(winnerProgress)}</span>
          </div>
          <div class="race-track-row is-loss">
            <span class="race-track-name">${esc(lName)}</span>
            <div class="race-track-rail"><i style="width:${percent(loserProgress)}"></i></div>
            <span class="race-track-pct mono">${percent(loserProgress)}</span>
          </div>
        </div>

        <div class="chronicle-foot">
          <div class="chronicle-tags">
            ${highlighted ? `<span class="tag tag-gold">直达战报</span>` : ""}
            <span class="chronicle-when" title="${esc(fullTime(match.settledAt))}">${esc(fullTime(match.settledAt))} · ${esc(timeAgo(match.settledAt))}</span>
            ${playstyleTag(match.playstyle)}
            <span class="tag tag-format">${esc(format.name)}</span>
            <span class="tag">${esc(ascent)}</span>
            ${routeTag}
            ${nadir ? `<span class="tag tag-warn">强制天底</span>` : ""}
            ${metaBits.length ? `<span class="duel-foot-meta">${esc(metaBits.join(" · "))}</span>` : ""}
            ${match.inviteCode ? `<span class="match-invite">${esc(match.inviteCode)}</span>` : ""}
          </div>
          <button type="button" class="chronicle-toggle" aria-expanded="false">
            <span class="toggle-text-closed">赛段详情</span>
            <span class="toggle-text-open">收起详情</span>
            ${icon("chevron")}
          </button>
        </div>
      </div>
      <div class="match-detail" aria-hidden="true" inert><div class="match-detail-clip"></div></div>
    </div>
  </article>`;
}

export function matchFeed(matches, { highlightKey = "" } = {}) {
  const list = Array.isArray(matches) ? matches : [];
  const ordered = highlightKey
    ? [...list.filter((m) => m.matchKey === highlightKey), ...list.filter((m) => m.matchKey !== highlightKey)]
    : list;
  return `<div class="chronicle-feed">${ordered.map((m) => matchCard(m, { highlighted: Boolean(highlightKey && m.matchKey === highlightKey) })).join("")}</div>`;
}

export function matchesSummaryStrip(matches) {
  const list = Array.isArray(matches) ? matches : [];
  if (!list.length) return "";
  const timed = list.filter((m) => Number(m.durationMs) > 0);
  const fastest = timed.reduce((best, m) => (!best || Number(m.durationMs) < Number(best.durationMs) ? m : best), null);
  const avgMs = timed.length ? Math.round(timed.reduce((sum, m) => sum + Number(m.durationMs), 0) / timed.length) : 0;
  const pureCount = list.filter((m) => Number(m.playstyle) === 1).length;
  const hardcoreCount = list.filter((m) => Number(m.format) === 1).length;
  return `<div class="matches-kpis">
    <div class="matches-kpi"><span>最快冲线</span><strong class="matches-kpi-clock">${fastest ? renderClockHtml(fastest.durationMs) : "—"}</strong><small>${fastest ? `${esc(fastest.winnerName)} · ${esc(formatInfo(fastest.format).short)}` : "暂无计时"}</small></div>
    <div class="matches-kpi"><span>平均完赛用时</span><strong class="matches-kpi-clock">${avgMs > 0 ? renderClockHtml(avgMs) : "—"}</strong><small>统计 ${timed.length} 场计时局</small></div>
    <div class="matches-kpi"><span>高难天阶局</span><strong>${hardcoreCount}</strong><small>占最近战报 ${Math.round((hardcoreCount / list.length) * 100)}%</small></div>
    <div class="matches-kpi"><span>纯体术对局</span><strong>${pureCount}</strong><small>禁用行李箱与雕像</small></div>
  </div>`;
}
