import { clockMs, dateTime, delta, fullTime, integer, modeWinRate, percent, record, streak, timeAgo, winRate } from "../../core/format.js";
import { esc, icon, playstyleTag } from "../../core/dom.js";
import {
  ascentName, biomeLabel, computeBpt, displayName, formatInfo,
  pbMap, playstyleInfo, seedTypeName, tierInfo, TRACKABLE_BIOMES, verifyLabel
} from "../../core/game.js";

export function profileHero(player, rank) {
  const state = streak(player.streak);
  const tier = tierInfo(player.tier);
  const progress = Math.min(1, Math.max(0, Number(player.tier?.progress01) || 0));
  const floor = integer(player.tier?.tierFloor);
  const ceiling = integer(player.tier?.tierCeil);
  return `<section class="profile-hero notice-sheet enter" aria-labelledby="profile-name" style="--tier:${tier.hex}">
    <div class="profile-band"><span class="profile-rank">${icon("flag")} ${rank ? `天梯排名 #${integer(rank)}` : "天梯攀登者"} · ${esc(tier.name)}</span><span class="profile-band-code">CLIMBER DOSSIER</span></div>
    <div class="profile-body">
      <div class="profile-identity">
        <h1 class="profile-name" id="profile-name">${esc(displayName(player))}</h1>
        <div class="profile-subline"><span>${esc(record(player))}</span><span class="${state.className}">${state.icon} ${esc(state.text)}</span><span>最长 ${integer(player.best_streak)} 连胜</span><span>累计 ${integer(player.wins) + integer(player.losses) + integer(player.draws)} 局</span></div>
        ${player.country ? `<div class="profile-country">国籍 <span class="country-code">${esc(player.country)}</span></div>` : ""}
      </div>
      <div class="profile-elo-block"><div class="profile-elo" style="color:${tier.hex}">${integer(player.elo)}</div><div class="profile-elo-label">CURRENT ELO</div><div class="profile-peak">历史最高 ELO ${integer(player.peak_elo)}</div></div>
    </div>
    ${player.tier ? `<div class="profile-tier" aria-label="段位进度 ${percent(progress)}"><i style="width:${percent(progress)}"></i></div><div class="profile-tier-note"><span>${floor} ELO</span><span>距离下一段位 · ${percent(progress)}</span><span>${ceiling} ELO</span></div>` : ""}
  </section>`;
}

export function profileCells(player) {
  const rate = winRate(player);
  const state = streak(player.streak);
  const total = integer(player.wins) + integer(player.losses) + integer(player.draws);
  return `<aside class="profile-summary" aria-labelledby="profile-summary-title"><div class="eyebrow">FIELD NOTES</div><h2 id="profile-summary-title">战绩速览</h2><div class="profile-cells">
    <div class="profile-cell"><span>总战绩</span><strong>${total} 场</strong><small>${esc(record(player))}</small></div>
    <div class="profile-cell"><span>当前胜率</span><strong>${rate}%</strong><div class="winrate-track" aria-label="胜率 ${rate}%"><i style="width:${rate}%"></i></div></div>
    <div class="profile-cell"><span>近期表现</span><strong class="${state.className}">${state.icon} ${esc(state.text)}</strong><small>按最近连续对局计算</small></div>
    <div class="profile-cell"><span>最长连胜</span><strong>${integer(player.best_streak)}</strong><small>个人最佳纪录</small></div>
  </div></aside>`;
}

function favoriteText(value, formatter) {
  if (value === undefined || value === null) return "暂无数据";
  const n = Number(value);
  if (!Number.isFinite(n)) return "暂无数据";
  return formatter(n);
}

export function preferencePanel(player) {
  const favMap = favoriteText(player.favorite_map, (n) => (n >= 0 ? biomeLabel(n) : "未设置"));
  const dislikeMap = favoriteText(player.disliked_map, (n) => (n >= 0 ? biomeLabel(n) : "未设置"));
  const favAscent = favoriteText(player.favorite_ascent, (n) => (n > -900 ? ascentName(n) : "暂无数据"));
  const favFormat = favoriteText(player.favorite_format, (n) => (n >= 0 ? formatInfo(n).name : "暂无数据"));
  return `<section class="pref-section notice-sheet enter" aria-labelledby="pref-title">
    <div class="sheet-head"><div class="section-heading section-compact"><div><div class="eyebrow">CLIMBER PREFERENCES</div><h2 id="pref-title">偏好与昵称</h2>
      <p>昵称、最爱群系、最讨厌群系与国籍由玩家在游戏内资料卡的「偏好设置」里自行填写，其余由对局统计推导。</p></div></div></div>
    <div class="perforation" aria-hidden="true"></div>
    <div class="pref-grid">
      <article class="pref-cell"><span>PCSR 昵称</span><strong>${esc(String(player.nickname || "").trim() || "沿用 Steam 名")}</strong><small>全服唯一，24 小时可改一次</small></article>
      <article class="pref-cell"><span>最爱群系</span><strong>${esc(favMap)}</strong><small>可自选偏好</small></article>
      <article class="pref-cell"><span>最讨厌群系</span><strong>${esc(dislikeMap)}</strong><small>不能与最爱相同</small></article>
      <article class="pref-cell"><span>最常玩难度</span><strong>${esc(favAscent)}</strong><small>按场次统计推导</small></article>
      <article class="pref-cell"><span>最常玩模式</span><strong>${esc(favFormat)}</strong><small>按场次统计推导</small></article>
      <article class="pref-cell"><span>国籍</span><strong>${esc(String(player.country || "").trim() || "未设置")}</strong><small>用于榜单国旗展示</small></article>
    </div>
  </section>`;
}

export function modeGrid(player) {
  const modes = [
    { format: 0, label: "全山标准", wins: player.wins_all_peak, losses: player.losses_all_peak, games: player.games_all_peak },
    { format: 1, label: "高难天阶", wins: player.wins_hardcore, losses: player.losses_hardcore, games: player.games_hardcore },
    { format: 2, label: "单群系冲刺", wins: player.wins_sprint, losses: player.losses_sprint, games: player.games_sprint }
  ];
  return `<div class="mode-grid">${modes.map((mode) => {
    const wins = integer(mode.wins);
    const losses = integer(mode.losses);
    const gameCount = integer(mode.games) || wins + losses;
    const rate = modeWinRate(wins, losses);
    return `<article class="mode-cell">
      <div class="mode-head"><h3>${esc(mode.label)}</h3><span class="mode-rate">${rate}%</span></div>
      <strong>${gameCount} 局</strong>
      <p>${wins} 胜 ${losses} 负</p>
      <div class="winrate-track small" aria-label="${mode.label} 胜率 ${rate}%"><i style="width:${rate}%"></i></div>
    </article>`;
  }).join("")}</div>`;
}

// ===== PB 最佳时间 =====
export function pbBestSection(player, pbs, playstyle) {
  const map = pbMap(pbs);
  const ps = Number(playstyle) === 1 ? 1 : 0;
  const pure = ps === 1;
  const allPeakBest = map.best(0, 0, ps);
  const allPeakAvg = map.avg(0, 0, ps);
  const allPeakSamples = map.samples(0, 0, ps);
  const allPeakAt = map.achievedAt(0, 0, ps);
  const ascent7 = map.best(1, 7, ps);
  const ascent8 = map.best(1, 8, ps);
  const ascent7At = map.achievedAt(1, 7, ps);
  const ascent8At = map.achievedAt(1, 8, ps);
  const ascent7Avg = map.avg(1, 7, ps);
  const ascent8Avg = map.avg(1, 8, ps);
  const ascent7Samples = map.samples(1, 7, ps);
  const ascent8Samples = map.samples(1, 8, ps);

  const segmentTimes = new Map();
  for (const biome of TRACKABLE_BIOMES) {
    segmentTimes.set(biome.index, map.best(3, biome.index, ps));
  }
  const bpt = computeBpt(segmentTimes);

  const rows = TRACKABLE_BIOMES.map((biome) => {
    const sprintMs = map.best(2, biome.index, ps);
    const segmentMs = map.best(3, biome.index, ps);
    const sprintAt = map.achievedAt(2, biome.index, ps);
    const segmentAt = map.achievedAt(3, biome.index, ps);
    return `<li class="pb-row" style="--biome:${biome.hex}">
      <span class="pb-biome"><i></i>${esc(biome.name)}</span>
      <span class="pb-val">${sprintMs > 0 ? esc(clockMs(sprintMs)) : "--:--.---"}</span>
      <span class="pb-sub">${sprintMs > 0 ? esc(dateTime(sprintAt)) : "未达成"}</span>
      <span class="pb-val">${segmentMs > 0 ? esc(clockMs(segmentMs)) : "--:--.---"}</span>
      <span class="pb-sub">${segmentMs > 0 ? esc(dateTime(segmentAt)) : "未达成"}</span>
    </li>`;
  }).join("");

  return `<section class="pb-section notice-sheet enter" aria-labelledby="pb-title">
    <div class="sheet-head"><div class="section-heading section-compact"><div>
      <div class="eyebrow">PERSONAL BESTS${pure ? " · PURE BODY" : ""}</div>
      <h2 id="pb-title">${pure ? "纯体术 · " : ""}最佳时间</h2>
      <p>与游戏内资料卡的 PB 台账完全同源：${playstyleInfo(ps).note}。</p>
    </div></div><div class="pill-group" role="group" aria-label="玩法切换">
      <button type="button" class="pill${ps === 0 ? " selected" : ""}" data-pb-playstyle="0">标准</button>
      <button type="button" class="pill pill-pure${ps === 1 ? " selected" : ""}" data-pb-playstyle="1">纯体术</button>
    </div></div>
    <div class="perforation" aria-hidden="true"></div>
    <div class="pb-cards">
      <article class="pb-main">
        <div class="pb-caption">${pure ? "纯体术 · " : ""}全山标准 PB</div>
        <strong class="pb-main-value">${allPeakBest > 0 ? esc(clockMs(allPeakBest)) : "未达成"}</strong>
        <div class="pb-main-foot">
          <span>${allPeakBest > 0 ? `达成于 ${esc(dateTime(allPeakAt))}` : "完成一场全山标准局后生成"}</span>
          <span>平均 ${allPeakAvg > 0 ? esc(clockMs(allPeakAvg)) : "--:--.---"} · 完赛 ${allPeakSamples} 次</span>
        </div>
      </article>
      <article class="pb-card">
        <div class="pb-caption">最佳可能时间 (BPT)</div>
        <strong class="pb-value">${bpt.total > 0 ? esc(clockMs(bpt.total)) : "未达成"}</strong>
        <p class="pb-note">${bpt.total > 0 ? `最优路线：${esc(bpt.route)}` : bpt.missing ? `缺少 ${esc(bpt.missing)} 赛段记录` : "等待赛段 PB"}</p>
      </article>
      <article class="pb-card">
        <div class="pb-caption">天阶 7 最佳</div>
        <strong class="pb-value">${ascent7 > 0 ? esc(clockMs(ascent7)) : "未达成"}</strong>
        <p class="pb-note">${ascent7 > 0 ? `达成于 ${esc(dateTime(ascent7At))}` : "未达成"}${ascent7Samples > 0 ? ` · 平均 ${esc(clockMs(ascent7Avg))}（${ascent7Samples} 次）` : ""}</p>
      </article>
      <article class="pb-card">
        <div class="pb-caption">天阶 8 最佳</div>
        <strong class="pb-value">${ascent8 > 0 ? esc(clockMs(ascent8)) : "未达成"}</strong>
        <p class="pb-note">${ascent8 > 0 ? `达成于 ${esc(dateTime(ascent8At))}` : "未达成"}${ascent8Samples > 0 ? ` · 平均 ${esc(clockMs(ascent8Avg))}（${ascent8Samples} 次）` : ""}</p>
      </article>
    </div>
    <div class="pb-table-head" aria-hidden="true"><span>群系</span><span>冲刺 PB</span><span>达成时间</span><span>赛段 PB</span><span>达成时间</span></div>
    <ol class="pb-table">${rows}</ol>
  </section>`;
}

// ===== 个人历史战报卡片 =====
export function historyCard(entry) {
  const isVoid = Boolean(entry.isVoid);
  const result = isVoid
    ? { label: "本局作废", className: "void", cardClass: "is-void" }
    : entry.won ? { label: "胜利", className: "won", cardClass: "is-win" }
      : { label: "落败", className: "lost", cardClass: "is-loss" };
  const myProgress = Math.min(1, Math.max(0, Number(entry.myProgress) || 0));
  const oppProgress = Math.min(1, Math.max(0, Number(entry.oppProgress) || 0));
  const change = integer(entry.delta);
  const format = formatInfo(entry.format);
  const routeTag = Number(entry.format) === 2 && integer(entry.route) > 0
    ? `<span class="tag">冲刺路线 #${integer(entry.route)}</span>` : "";
  const eloSeq = Number(entry.eloBefore) > 0 && Number(entry.eloAfter) > 0
    ? `${integer(entry.eloBefore)} → ${integer(entry.eloAfter)}`
    : Number(entry.eloAfter) > 0 ? `结算 ${integer(entry.eloAfter)}` : "ELO 未记录";
  return `<article class="match-card duel-card ${result.cardClass}">
    <div class="duel-top">
      <div class="duel-tags">
        <span class="duel-result ${result.className}">${esc(result.label)}</span>
        ${playstyleTag(entry.playstyle)}
        <span class="tag tag-format">${esc(format.name)}</span>
        <span class="tag">${esc(ascentName(entry.ascent))}</span>
        ${entry.levelIndex == null ? "" : `<span class="tag">地图 #${integer(entry.levelIndex)}</span>`}
        ${routeTag}
        ${Number(entry.seedType) >= 0 ? `<span class="tag tag-seed">${esc(seedTypeName(entry.seedType))}</span>` : ""}
        ${Number(entry.ascent) >= 8 ? `<span class="tag tag-warn">强制天底</span>` : ""}
      </div>
      <span class="duel-when" title="${esc(fullTime(entry.settledAt))}">${esc(timeAgo(entry.settledAt))}</span>
    </div>
    <div class="duel-body">
      <div class="duel-side">
        <span class="duel-rank">我方</span>
        <strong class="duel-elo-big ${change >= 0 ? "up" : "down"}">${delta(change)}</strong>
        <div class="duel-elo"><span class="duel-elo-seq">${esc(eloSeq)}</span></div>
      </div>
      <div class="duel-center">
        <strong class="duel-clock">${Number(entry.durationMs) > 0 ? esc(clockMs(entry.durationMs)) : "—"}</strong>
        <span class="duel-center-note">${isVoid ? "本局作废不计分" : esc(format.short)}</span>
      </div>
      <div class="duel-side lose">
        <span class="duel-rank">对手</span>
        <a class="duel-name" href="#/player/${encodeURIComponent(entry.opponentSteamId)}">${esc(entry.opponentName || "匿名攀登者")}</a>
        <div class="duel-elo"><span class="duel-elo-seq">${isVoid ? "双方均不计分" : entry.won ? "对手落败" : "对手获胜"}</span></div>
      </div>
    </div>
    <div class="duel-progress" aria-label="本局双方攀爬进度">
      <div class="progress-row"><span>我方</span><span class="progress-track"><i style="width:${percent(myProgress)}"></i></span><span>${percent(myProgress)}</span></div>
      <div class="progress-row loser-progress"><span>对手</span><span class="progress-track"><i style="width:${percent(oppProgress)}"></i></span><span>${percent(oppProgress)}</span></div>
    </div>
    <div class="duel-foot">
      <span>${icon("flag")} ${esc(verifyLabel(entry.verifyMethod))}</span>
      ${entry.inviteCode ? `<span class="match-invite">房间 ${esc(entry.inviteCode)}</span>` : ""}
    </div>
  </article>`;
}

export function historyFilters(active) {
  const items = [
    { key: "all", label: "全部" },
    { key: "win", label: "胜" },
    { key: "loss", label: "负" },
    { key: "void", label: "作废" }
  ];
  return `<div class="pill-group" role="group" aria-label="战绩筛选">${items.map((item) => `<button type="button" class="pill${item.key === active ? " selected" : ""}" data-history-filter="${item.key}">${esc(item.label)}</button>`).join("")}</div>`;
}

export function filterHistory(history, filter) {
  const list = Array.isArray(history) ? history : [];
  if (filter === "win") return list.filter((entry) => entry.won && !entry.isVoid);
  if (filter === "loss") return list.filter((entry) => !entry.won && !entry.isVoid);
  if (filter === "void") return list.filter((entry) => entry.isVoid);
  return list;
}
