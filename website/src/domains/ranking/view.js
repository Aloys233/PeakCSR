import { integer, modeWinRate, record, streak } from "../../core/format.js";
import { displayName, tierInfo } from "../../core/game.js";
import { esc, flag } from "../../core/dom.js";

export function podium(entries) {
  if (!entries.length) return "";
  return `<ol class="podium" aria-label="天梯前三名">${entries.slice(0, 3).map((player, index) => {
    const rank = index + 1;
    const tier = tierInfo(player.tier);
    const currentStreak = streak(player.streak);
    return `<li><a class="podium-card podium-${rank}" style="--tier:${tier.hex}" href="#/player/${encodeURIComponent(player.steam_id)}">
      <div class="podium-rank"><span class="medal">${rank}</span><span class="podium-rank-label">RANK 0${rank}</span></div>
      <span class="podium-tier">${flag(player.country)} ${esc(tier.name)}</span>
      <strong class="podium-name">${esc(displayName(player))}</strong>
      <strong class="podium-elo">${integer(player.elo)}</strong>
      <span class="podium-meta">${esc(record(player))} · 胜率 ${modeWinRate(player.wins, player.losses)}%</span>
      <span class="podium-meta podium-meta-row"><span>最高纪录 ${integer(player.peak_elo)}</span><span class="${currentStreak.className}">${currentStreak.icon} ${esc(currentStreak.text)}</span></span>
      <span class="podium-modes">全山 ${integer(player.wins_all_peak)}-${integer(player.losses_all_peak)} · 天阶 ${integer(player.wins_hardcore)}-${integer(player.losses_hardcore)} · 冲刺 ${integer(player.wins_sprint)}-${integer(player.losses_sprint)}</span>
    </a></li>`;
  }).join("")}</ol>`;
}

export function rankBoard(entries, offset = 0) {
  return `<section class="rank-board" aria-label="玩家排行榜">
    <div class="rank-labels" aria-hidden="true"><span>排名</span><span>攀登者</span><span>段位</span><span>ELO</span><span>总战绩</span><span>近期表现</span><span>最高纪录</span></div>
    <ol class="rank-list">${entries.map((player, index) => {
      const currentStreak = streak(player.streak);
      const tier = tierInfo(player.tier);
      const rank = offset + index + 1;
      return `<li><a class="rank-row" href="#/player/${encodeURIComponent(player.steam_id)}">
        <span class="rank-number${rank <= 3 ? " rank-top" : ""}">${rank}</span>
        <span class="rank-player">${flag(player.country)} ${esc(displayName(player))}<small>胜率 ${modeWinRate(player.wins, player.losses)}% · 全山 ${integer(player.wins_all_peak)}-${integer(player.losses_all_peak)} · 天阶 ${integer(player.wins_hardcore)}-${integer(player.losses_hardcore)} · 冲刺 ${integer(player.wins_sprint)}-${integer(player.losses_sprint)}</small></span>
        <span class="rank-cell rank-tier" style="color:${tier.hex}">${esc(tier.name)}</span>
        <span class="rank-cell rank-elo">${integer(player.elo)}</span>
        <span class="rank-cell rank-record">${esc(record(player))}</span>
        <span class="rank-cell rank-streak ${currentStreak.className}">${currentStreak.icon} ${esc(currentStreak.text)}</span>
        <span class="rank-cell rank-peak">最高 ${integer(player.peak_elo)}</span>
      </a></li>`;
    }).join("")}</ol>
  </section>`;
}

export function tierLegend() {
  const tiers = [
    ["夏尔巴", "2000+", "#C084FC"], ["登山家", "1500+", "#55FFFF"], ["攀岩者", "1200+", "#55FF55"],
    ["徒步者", "900+", "#FFAA00"], ["侦察兵", "600+", "#FFFFFF"], ["初学者", "0+", "#AAAAAA"]
  ];
  return `<div class="tier-legend" aria-label="段位划分">${tiers.map(([name, range, hex]) => `<span class="tier-chip"><i style="background:${hex}"></i>${name} <small>${range}</small></span>`).join("")}</div>`;
}
