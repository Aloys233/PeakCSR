import { esc, icon } from "../../core/dom.js";
import { clockHM, fullTime, integer, timeAgo } from "../../core/format.js";
import { formatInfo } from "../../core/game.js";
import { gradePill } from "../../core/grade.js";
import { mountLineChart } from "../../core/chart.js";

const FORMAT_KEYS = [0, 1, 2];

function playstyleBadge(playstyle) {
  if (Number(playstyle) !== 1) return "";
  return `<span class="tag tag-pure">纯体术</span>`;
}

// 在线状态卡: 实时人数 + 观战 + 赛制/玩法分布 + 天阶明细
export function presenceCard(summary, { showRefresh = false } = {}) {
  const online = integer(summary.online);
  const spectating = integer(summary.spectating);
  const waiting = integer(summary.waiting);
  const active = integer(summary.active);
  const stale = summary.empty === true || online === 0;
  const refreshed = Number(summary.refreshedAt) || 0;

  const status = stale
    ? `<span class="presence-state is-idle"><span class="presence-dot" aria-hidden="true"></span>暂无在线数据</span>`
    : `<span class="presence-state is-live"><span class="presence-dot" aria-hidden="true"></span>实时在线</span>`;

  const formats = Array.isArray(summary.byFormat) ? summary.byFormat : [];
  const ascents = Array.isArray(summary.ascents) ? summary.ascents : [];
  const playTotal = Math.max(0, waiting + active);

  const formatRows = FORMAT_KEYS.map((key) => {
    const fmt = formatInfo(key);
    const hit = formats.find((row) => Number(row.format) === key);
    const players = hit ? integer(hit.players) : 0;
    const fmtWaiting = hit ? integer(hit.waiting) : 0;
    const fmtActive = hit ? integer(hit.active) : 0;
    const pct = playTotal > 0 ? Math.round((players / playTotal) * 100) : 0;
    return `<li class="presence-format${players ? "" : " is-empty"}">
      <span class="presence-format-name">${esc(fmt.name)}</span>
      <span class="presence-format-count">共 <strong>${players}</strong> 人 <small>匹配中 ${fmtWaiting} · 激战中 ${fmtActive}</small></span>
      <span class="presence-format-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
    </li>`;
  }).join("");

  const ascentRows = ascents.length
    ? ascents
      .slice()
      .sort((a, b) => Number(a.format) - Number(b.format) || Number(a.playstyle) - Number(b.playstyle) || Number(a.ascent) - Number(b.ascent))
      .map((cell) => {
        const fmt = formatInfo(cell.format);
        return `<li class="presence-ascent">
          <span class="presence-ascent-format">${esc(fmt.name)}${playstyleBadge(cell.playstyle)}</span>
          <span class="presence-ascent-name">${gradePill(cell.ascent, { compact: true })}</span>
          <span class="presence-ascent-count">${integer(cell.players)} 人<small> 匹配中 ${integer(cell.waiting)} · 激战中 ${integer(cell.active)}</small></span>
        </li>`;
      })
      .join("")
    : `<li class="presence-ascent is-empty">当前没有玩家在匹配</li>`;

  const refreshBtn = showRefresh
    ? `<button class="button button-secondary button-compact" id="presence-refresh-btn" type="button">${icon("retry")} 刷新</button>`
    : "";

  return `<section class="presence-sheet notice-sheet enter" aria-labelledby="presence-title">
    <div class="sheet-head"><div class="section-heading section-compact">
      <div>
        <div class="eyebrow">LIVE PRESENCE</div>
        <h2 id="presence-title">此刻在大本营的人</h2>
        <p>数据由正在运行的 PCSR 客户端实时上报，每 30 秒自动刷新。</p>
      </div>
      <div class="presence-refresh">
        <div class="presence-refresh-meta">${status}<small>${refreshed ? `更新于 ${esc(timeAgo(refreshed))}` : "等待首次上报"}</small></div>
        ${refreshBtn}
      </div>
    </div></div>
    <div class="perforation" aria-hidden="true"></div>
    <div class="presence-total">
      <strong class="presence-number">${online}</strong>
      <span class="presence-unit">人正在 PCSR 中</span>
      <span class="presence-split"><b>${waiting}</b> 匹配中 · <b>${active}</b> 激战中 · <b>${spectating}</b> 观战中</span>
    </div>
    <div class="presence-strip">
      <span class="presence-pill"><span class="dot dot-wait" aria-hidden="true"></span>匹配中 ${waiting}</span>
      <span class="presence-pill"><span class="dot dot-active" aria-hidden="true"></span>激战中 ${active}</span>
      <span class="presence-pill"><span class="dot dot-spectate" aria-hidden="true"></span>观战中 ${spectating}</span>
      <span class="presence-pill presence-pill-note">${icon("eye")} 观战者只统计总数，不细分赛制与天阶</span>
    </div>
    <ul class="presence-formats">${formatRows}</ul>
    <div class="presence-ascent-head"><span>天阶与玩法分布</span><small>按赛制、玩法与天阶</small></div>
    <ul class="presence-ascents">${ascentRows}</ul>
  </section>`;
}

export function presenceTrend(trend) {
  const points = Array.isArray(trend.points) ? trend.points : [];
  if (!points.length) {
    return `<section class="presence-trend notice-sheet enter" aria-labelledby="trend-title">
      <div class="sheet-head"><div class="section-heading section-compact"><div><div class="eyebrow">PRESENCE LOG</div><h2 id="trend-title">在线趋势</h2></div></div></div>
      <div class="perforation" aria-hidden="true"></div>
      <p class="presence-trend-empty">趋势每 5 分钟记录一次，稍后回来就能看到曲线。</p>
    </section>`;
  }

  const peak = points.reduce((max, p) => Math.max(max, integer(p.online)), 0);
  const latest = points[points.length - 1];
  return `<section class="presence-trend notice-sheet enter enter-delay" aria-labelledby="trend-title">
    <div class="sheet-head"><div class="section-heading section-compact">
      <div>
        <div class="eyebrow">PRESENCE LOG</div>
        <h2 id="trend-title">在线趋势</h2>
        <p>最近 ${integer(trend.hours, 24)} 小时的在线人数，每 5 分钟采样一次，密集时段自动合并展示。</p>
      </div>
      <div class="presence-trend-peak"><span>峰值</span><strong>${peak}</strong></div>
    </div></div>
    <div class="perforation" aria-hidden="true"></div>
    <div class="presence-chart-body">
      <div class="chart-wrap presence-chart"><canvas id="presence-chart"></canvas></div>
      <div class="chart-axis-note"><span>${esc(fullTime(points[0].at))}</span><span>悬停、触控或方向键查看采样点</span><span>${esc(fullTime(latest.at))}</span></div>
    </div>
  </section>`;
}

function niceMax(raw) {
  const v = Math.max(1, raw);
  const step = v <= 5 ? 1 : v <= 20 ? 5 : v <= 100 ? 10 : v <= 500 ? 50 : 100;
  return Math.ceil(v / step) * step;
}

export function mountPresenceChart(canvas, points) {
  const rawData = points
    .map((p) => ({
      value: integer(p.online),
      waiting: integer(p.waiting),
      active: integer(p.active),
      spectating: integer(p.spectating),
      at: Number(p.at) || 0
    }))
    .filter((p) => p.at > 0)
    .sort((a, b) => a.at - b.at);
  if (!canvas || !rawData.length) return () => {};

  return mountLineChart(canvas, {
    rawPoints: rawData,
    strokeVar: "--live",
    fillTopVar: "--chart-live-fill-top",
    fillBottomVar: "--chart-live-fill-bottom",
    fallbackFillTop: "rgba(74,222,128,.22)",
    fallbackFillBottom: "rgba(74,222,128,0)",
    padLeftNarrow: 36,
    padLeftWide: 44,
    initialAriaLabel: `在线人数趋势，共 ${rawData.length} 个采样点。使用左右方向键查看。`,
    buildSeries(list, width) {
      const maxPoints = Math.max(36, Math.floor((width - 60) / 5));
      if (list.length <= maxPoints) {
        return list.map((p) => ({ ...p, merged: 0 }));
      }
      const bucket = Math.ceil(list.length / maxPoints);
      const out = [];
      for (let i = 0; i < list.length; i += bucket) {
        const slice = list.slice(i, i + bucket);
        let value = 0, waiting = 0, active = 0, spectating = 0, at = 0;
        for (const p of slice) {
          value += p.value;
          waiting += p.waiting;
          active += p.active;
          spectating += p.spectating;
          at += p.at;
        }
        const n = slice.length;
        out.push({
          value: Math.round(value / n),
          waiting: Math.round(waiting / n),
          active: Math.round(active / n),
          spectating: Math.round(spectating / n),
          at: Math.round(at / n),
          merged: n,
          endAt: slice[slice.length - 1].at
        });
      }
      return out;
    },
    computeDomain(series) {
      const rawMax = Math.max(...series.map((p) => p.value), 1);
      return { min: 0, max: niceMax(Math.ceil(rawMax * 1.15)) };
    },
    computeX(point, index, series, plotW) {
      if (series.length === 1) return plotW / 2;
      const t0 = series[0].at;
      const t1 = series[series.length - 1].endAt || series[series.length - 1].at;
      const span = t1 - t0;
      return span > 0 ? ((point.at - t0) / span) * plotW : (index / (series.length - 1)) * plotW;
    },
    getValue(point) {
      return point.value;
    },
    formatTooltip(p) {
      const merged = p.merged > 1 ? ` · 合并 ${p.merged} 个采样` : "";
      return `<strong>${p.value} 人在线</strong><span>匹配中 ${p.waiting} · 激战中 ${p.active} · 观战中 ${p.spectating}</span><span>${esc(clockHM(p.at))}（${esc(timeAgo(p.at))}）${merged}</span>`;
    },
    formatAriaLabel(p) {
      return `${fullTime(p.at)}，在线 ${p.value} 人，匹配中 ${p.waiting}，激战中 ${p.active}，观战中 ${p.spectating}。使用左右方向键切换采样点。`;
    }
  });
}
