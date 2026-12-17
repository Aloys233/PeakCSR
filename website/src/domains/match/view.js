import { clockMs, delta, fullTime, integer, percent, timeAgo } from "../../core/format.js";
import { esc, icon, playstyleTag } from "../../core/dom.js";
import { ascentShort, formatInfo, seedTypeName, verifyLabel } from "../../core/game.js";

function eloDelta(before, after, change) {
  const amount = integer(change);
  const seq = Number(before) > 0 && Number(after) > 0
    ? `<span class="duel-elo-seq">${integer(before)} → ${integer(after)}</span>`
    : Number(after) > 0 ? `<span class="duel-elo-seq">结算 ${integer(after)}</span>` : "";
  return `<span class="delta ${amount >= 0 ? "up" : "down"}">${delta(amount)}</span>${seq}`;
}

export function matchCard(match) {
  const winnerProgress = Math.min(1, Math.max(0, Number(match.winnerProgress) || 0));
  const loserProgress = Math.min(1, Math.max(0, Number(match.loserProgress) || 0));
  const hasDuration = Number(match.durationMs) > 0;
  const format = formatInfo(match.format);
  const ascent = ascentShort(match.ascent);
  const nadir = Number(match.ascent) >= 8;
  const routeTag = Number(match.format) === 2 && integer(match.route) > 0
    ? `<span class="tag">冲刺路线 #${integer(match.route)}</span>` : "";
  return `<article class="match-card duel-card">
    <div class="duel-top">
      <div class="duel-tags">
        <span class="duel-result win">${icon("crown")} 胜者冲线</span>
        ${playstyleTag(match.playstyle)}
        <span class="tag tag-format">${esc(format.name)}</span>
        <span class="tag">${esc(ascent)}</span>
        ${match.levelIndex == null ? "" : `<span class="tag">地图 #${integer(match.levelIndex)}</span>`}
        ${routeTag}
        ${Number(match.seed) > 0 ? `<span class="tag tag-seed">种子 ${integer(match.seed)}</span>` : ""}
        ${Number(match.seedType) >= 0 ? `<span class="tag tag-seed">${esc(seedTypeName(match.seedType))}</span>` : ""}
        ${nadir ? `<span class="tag tag-warn">强制天底</span>` : ""}
      </div>
      <span class="duel-when" title="${esc(fullTime(match.settledAt))}">${esc(timeAgo(match.settledAt))}</span>
    </div>
    <div class="duel-body">
      <div class="duel-side win">
        <span class="duel-rank">胜者</span>
        <a class="duel-name" href="#/player/${encodeURIComponent(match.winnerSteamId)}">${esc(match.winnerName || "匿名攀登者")}</a>
        <div class="duel-elo">${eloDelta(match.winnerEloBefore, match.winnerEloAfter, match.winnerDelta)}</div>
      </div>
      <div class="duel-center">
        <strong class="duel-clock">${clockMs(match.durationMs)}</strong>
        <span class="duel-center-note">${hasDuration ? "胜者完赛用时" : "时长未记录"}</span>
      </div>
      <div class="duel-side lose">
        <span class="duel-rank">落败</span>
        <a class="duel-name" href="#/player/${encodeURIComponent(match.loserSteamId)}">${esc(match.loserName || "匿名攀登者")}</a>
        <div class="duel-elo">${eloDelta(match.loserEloBefore, match.loserEloAfter, match.loserDelta)}</div>
      </div>
    </div>
    <div class="duel-progress" aria-label="双方攀爬进度">
      <div class="progress-row"><span>胜者</span><span class="progress-track"><i style="width:${percent(winnerProgress)}"></i></span><span>${percent(winnerProgress)}</span></div>
      <div class="progress-row loser-progress"><span>落败</span><span class="progress-track"><i style="width:${percent(loserProgress)}"></i></span><span>${percent(loserProgress)}</span></div>
    </div>
    <div class="duel-foot">
      <span>${icon("flag")} ${esc(verifyLabel(match.verifyMethod))}</span>
      ${match.inviteCode ? `<span class="match-invite">房间 ${esc(match.inviteCode)}</span>` : ""}
    </div>
  </article>`;
}

export function matchFeed(matches) {
  return `<div class="match-feed">${matches.map(matchCard).join("")}</div>`;
}
