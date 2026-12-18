import { clockMs, dateTime, integer, snapshotTime } from "../../core/format.js";
import { esc, emptyState, flag } from "../../core/dom.js";
import { biomeInfo, displayName, playstyleInfo, TRACKABLE_BIOMES } from "../../core/game.js";
import { gradeChipButton, gradePill } from "../../core/grade.js";

export const SR_KINDS = [
  { key: "allpeak", name: "全山标准", wire: "allpeak", subKey: 0, category: 0, note: "从海岸到顶峰完整登顶" },
  { key: "ascent7", name: "天阶 7", wire: "ascent", subKey: 7, category: 1, note: "天阶 7 难度全山登顶", ascent: 7 },
  { key: "ascent8", name: "天阶 8", wire: "ascent", subKey: 8, category: 1, note: "天阶 8 难度全山登顶（强制天底）", ascent: 8 },
  { key: "bpt", name: "BPT", wire: "bpt", subKey: 0, category: 3, note: "四层互斥赛段最优组合的理论最快时间" },
  { key: "sprint", name: "单群系冲刺", wire: "sprint", subKey: 0, category: 2, note: "单群系赛段短途冲刺", hasGrid: true },
  { key: "segment", name: "群系赛段", wire: "segment", subKey: 0, category: 3, note: "各群系赛段单段最快用时", hasGrid: true }
];

export function srKind(key) {
  return SR_KINDS.find((item) => item.key === key) || SR_KINDS[0];
}

export function srCategoryName(kind) {
  if (kind === "ascent") return "天阶";
  if (kind === "bpt") return "BPT";
  if (kind === "sprint") return "单群系冲刺";
  if (kind === "segment") return "群系赛段";
  return "全山标准";
}

export function speedrunHero() {
  return `<div class="page-masthead enter"><div><div class="eyebrow">GLOBAL SPEEDRUN BOARD</div><h1>全服速通榜</h1>
    <p>查看全服玩家的速通成绩，点击任意玩家可打开其完整攀爬档案。</p></div>
    <div class="page-total"><strong>${TRACKABLE_BIOMES.length}</strong><span>个可采集群系</span></div></div>`;
}

export function speedrunToolbar(kind, playstyle, view) {
  const kindButtons = SR_KINDS.map((item) => {
    const active = item.key === kind;
    if (item.ascent !== undefined) {
      return gradeChipButton(item.ascent, {
        label: item.name,
        pressed: active,
        attrs: `data-sr-kind="${item.key}"`
      });
    }
    return `<button type="button" class="pill${active ? " selected" : ""}" aria-pressed="${active}" data-sr-kind="${item.key}">${esc(item.name)}</button>`;
  }).join("");
  return `<section class="sr-toolbar notice-sheet enter" aria-label="速通榜筛选">
    <div class="sr-toolbar-row">
      <div class="pill-group grades" role="group" aria-label="榜单类别">${kindButtons}</div>
      <div class="sr-toolbar-right">
        <div class="pill-group" role="group" aria-label="玩法">
          <button type="button" class="pill${playstyle === 0 ? " selected" : ""}" aria-pressed="${playstyle === 0}" data-sr-playstyle="0">标准</button>
          <button type="button" class="pill pill-pure${playstyle === 1 ? " selected" : ""}" aria-pressed="${playstyle === 1}" data-sr-playstyle="1">纯体术</button>
        </div>
        <div class="pill-group" role="group" aria-label="视图">
          <button type="button" class="pill${view !== "avg" ? " selected" : ""}" aria-pressed="${view !== "avg"}" data-sr-view="best">最佳</button>
          <button type="button" class="pill${view === "avg" ? " selected" : ""}" aria-pressed="${view === "avg"}" data-sr-view="avg">平均</button>
        </div>
      </div>
    </div>
  </section>`;
}

export function speedrunGrid(overview, selectedBiome, playstyle, view, refreshedAt) {
  const byBiome = new Map((Array.isArray(overview) ? overview : []).map((entry) => [Number(entry.sub_key), entry]));
  const cards = TRACKABLE_BIOMES.map((biome) => {
    const entry = byBiome.get(biome.index);
    const has = entry && Number(entry.value_ms) > 0;
    const name = has ? displayName(entry) : "暂无纪录";
    const time = has ? clockMs(entry.value_ms) : "--:--.---";
    const isSelected = biome.index === selectedBiome;
    return `<button type="button" class="sr-grid-cell${isSelected ? " selected" : ""}${has ? "" : " is-empty"}" aria-pressed="${isSelected}" data-sr-biome="${biome.index}" style="--biome:${biome.hex}">
      <span class="sr-grid-biome">${esc(biome.name)}</span>
      <strong class="sr-grid-time">${esc(time)}</strong>
      <span class="sr-grid-player">${has ? flag(entry.country) : ""} ${esc(name)}</span>
    </button>`;
  }).join("");
  const selectedInfo = biomeInfo(selectedBiome);
  return `<section class="sr-grid notice-sheet enter" aria-labelledby="sr-grid-title">
    <div class="sheet-head"><div class="section-heading section-compact"><div><div class="eyebrow">BIOME OVERVIEW</div><h2 id="sr-grid-title">10 个可采集群系榜首</h2>
      <p>${esc(playstyleInfo(playstyle).name)} · ${view === "avg" ? "平均用时" : "最佳成绩"} · 点击群系切换下方榜单</p></div>
      <span class="muted">${refreshedAt ? `更新于 ${esc(snapshotTime(refreshedAt))}` : ""}</span></div></div>
    <div class="perforation" aria-hidden="true"></div>
    <div class="sr-grid-box" style="--active-biome:${selectedInfo?.hex || "var(--accent)"}">${cards}</div>
  </section>`;
}

export function speedrunBoard(entries, kind, playstyle, view, offset, total, refreshedAt, biomeIndex = null) {
  const info = srKind(kind);
  const isAvg = view === "avg";
  const biomeTitle = info.hasGrid && biomeIndex !== null ? ` · ${biomeInfo(biomeIndex)?.name || ""}` : "";
  const rows = (Array.isArray(entries) ? entries : []).map((entry, index) => {
    const rank = integer(entry.rank) || offset + index + 1;
    const name = displayName(entry);
    const secondary = isAvg
      ? `完赛次数 ${integer(entry.finishes)}`
      : (Number(entry.achieved_at) > 0 ? dateTime(entry.achieved_at) : "达成时间未记录");
    return `<li><a class="sr-row" href="#/player/${encodeURIComponent(entry.steam_id)}">
      <span class="sr-rank${rank <= 3 ? " is-top" : ""}">#${rank}</span>
      <span class="sr-player">${flag(entry.country)} <span class="sr-name">${esc(name)}</span></span>
      <strong class="sr-time">${esc(Number(entry.value_ms) > 0 ? clockMs(entry.value_ms) : "--:--.---")}</strong>
      <span class="sr-aux">${esc(secondary)}</span>
    </a></li>`;
  }).join("");
  return `<section class="sr-board notice-sheet enter enter-delay" aria-labelledby="sr-board-title">
    <div class="sheet-head"><div class="section-heading section-compact">
      <div>
        <div class="eyebrow">${esc(playstyleInfo(playstyle).name)} · ${isAvg ? "AVG" : "BEST"}</div>
        <h2 id="sr-board-title" class="sr-board-title">${info.ascent !== undefined ? `${gradePill(info.ascent)} ` : esc(info.name)}${esc(biomeTitle)} ${isAvg ? "平均榜" : "最佳榜"}</h2>
        <p>${esc(info.note)}</p>
      </div>
      <div class="sr-meta"><span>共 ${integer(total)} 位玩家</span><span>${refreshedAt ? `刷新于 ${esc(snapshotTime(refreshedAt))}` : ""}</span></div>
    </div></div>
    <div class="perforation" aria-hidden="true"></div>
    <div class="sr-labels" aria-hidden="true"><span>排名</span><span>选手</span><span>${isAvg ? "平均用时" : "最佳用时"}</span><span>${isAvg ? "完赛次数" : "达成时间"}</span></div>
    ${rows ? `<ol class="sr-list">${rows}</ol>` : emptyState("榜单还没有成绩", "完成一局对应赛制的计分对局后，PB 会自动同步到这里。", '<a class="button button-secondary" href="#/leaderboard">先看看冲线榜</a>')}
  </section>`;
}
