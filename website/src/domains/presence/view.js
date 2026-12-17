import { esc, icon } from "../../core/dom.js";
import { integer, timeAgo } from "../../core/format.js";
import { ascentName, formatInfo } from "../../core/game.js";

const FORMAT_KEYS = [0, 1, 2];

function playstyleBadge(playstyle) {
  if (Number(playstyle) !== 1) return "";
  return `<span class="tag tag-pure">纯体术</span>`;
}

// 在线状态卡: 实时人数 + 观战 + 赛制/玩法分布 + 天阶明细
export function presenceCard(summary) {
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
          <span class="presence-ascent-name">${esc(ascentName(cell.ascent))}</span>
          <span class="presence-ascent-count">${integer(cell.players)} 人<small> 匹配中 ${integer(cell.waiting)} · 激战中 ${integer(cell.active)}</small></span>
        </li>`;
      })
      .join("")
    : `<li class="presence-ascent is-empty">当前没有玩家在匹配</li>`;

  return `<section class="presence-sheet notice-sheet enter" aria-labelledby="presence-title">
    <div class="sheet-head"><div class="section-heading section-compact"><div>
      <div class="eyebrow">LIVE PRESENCE</div>
      <h2 id="presence-title">此刻在大本营的人</h2>
      <p>数据由正在运行的 PCSR 客户端实时上报。</p>
    </div></div><div class="presence-refresh">${status}<small>${refreshed ? `更新于 ${esc(timeAgo(refreshed))}` : "等待首次上报"}</small></div></div>
    <div class="perforation" aria-hidden="true"></div>
    <div class="presence-total">
      <strong class="presence-number">${online}</strong>
      <span class="presence-unit">人正在 PCSR 中</span>
      <span class="presence-split"><b>${waiting}</b> 匹配中 · <b>${active}</b> 激战中 · <b>${spectating}</b> 观战中</span>
    </div>
    <div class="presence-strip">
      <span class="presence-pill"><span class="dot dot-wait"></span>匹配中 ${waiting}</span>
      <span class="presence-pill"><span class="dot dot-active"></span>激战中 ${active}</span>
      <span class="presence-pill"><span class="dot dot-spectate"></span>观战中 ${spectating}</span>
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
    <div class="sheet-head"><div class="section-heading section-compact"><div>
      <div class="eyebrow">PRESENCE LOG</div><h2 id="trend-title">在线趋势</h2>
      <p>最近 ${integer(trend.hours, 24)} 小时的在线人数，每 5 分钟采样一次，密集时段自动合并展示。</p>
    </div></div><div class="presence-trend-peak"><span>峰值</span><strong>${peak}</strong></div></div>
    <div class="perforation" aria-hidden="true"></div>
    <div class="chart-wrap presence-chart"><canvas id="presence-chart"></canvas></div>
    <div class="chart-axis-note"><span>${esc(timeAgo(points[0].at))}</span><span>悬停或方向键查看采样点</span><span>${esc(timeAgo(latest.at))}</span></div>
  </section>`;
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

  const wrap = canvas.parentElement;
  const tooltip = document.createElement("div");
  tooltip.className = "chart-tooltip";
  tooltip.hidden = true;
  wrap.appendChild(tooltip);
  const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  let activeIndex = -1;
  let geometry = null;
  let data = [];

  function buildSeries(width) {
    const maxPoints = Math.max(36, Math.floor((width - 60) / 5));
    if (rawData.length <= maxPoints) {
      data = rawData.map((p) => ({ ...p, merged: 0 }));
      return;
    }
    const bucket = Math.ceil(rawData.length / maxPoints);
    const out = [];
    for (let i = 0; i < rawData.length; i += bucket) {
      const slice = rawData.slice(i, i + bucket);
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
    data = out;
  }

  function niceMax(raw) {
    const v = Math.max(1, raw);
    const step = v <= 5 ? 1 : v <= 20 ? 5 : v <= 100 ? 10 : v <= 500 ? 50 : 100;
    return Math.ceil(v / step) * step;
  }

  function draw() {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(280, rect.width);
    const height = Math.max(180, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    buildSeries(width);
    const pad = { top: 18, right: 18, bottom: 28, left: width < 430 ? 36 : 44 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const rawMax = Math.max(...data.map((p) => p.value), 1);
    const max = niceMax(Math.ceil(rawMax * 1.15));
    const min = 0;
    const range = Math.max(1, max - min);
    const t0 = data[0].at;
    const t1 = data[data.length - 1].endAt || data[data.length - 1].at;
    const timeSpan = Math.max(1, t1 - t0);
    const useTime = rawData.length > 1 && timeSpan > 0;
    const coords = data.map((p, index) => ({
      x: pad.left + (data.length === 1 ? plotW / 2
        : useTime ? (p.at - t0) / timeSpan * plotW
        : index / (data.length - 1) * plotW),
      y: pad.top + (1 - (p.value - min) / range) * plotH
    }));
    geometry = { ctx, coords, pad, plotW, plotH, width, height };

    ctx.font = '10px "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const ticks = 4;
    const tickStep = max / ticks;
    for (let i = 0; i <= ticks; i += 1) {
      const y = pad.top + plotH * i / ticks;
      const value = Math.round(max - tickStep * i);
      ctx.beginPath();
      ctx.strokeStyle = color("--chart-grid") || "rgba(238,240,246,.09)";
      ctx.lineWidth = 1;
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillStyle = color("--text-tertiary");
      ctx.fillText(String(value), pad.left - 9, y);
    }

    if (coords.length > 1) {
      const fill = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
      fill.addColorStop(0, color("--chart-live-fill-top") || "rgba(74,222,128,.22)");
      fill.addColorStop(1, color("--chart-live-fill-bottom") || "rgba(74,222,128,0)");
      ctx.beginPath();
      ctx.moveTo(coords[0].x, pad.top + plotH);
      coords.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.lineTo(coords[coords.length - 1].x, pad.top + plotH);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      ctx.beginPath();
      coords.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = color("--live");
      ctx.lineWidth = 2.5;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
    }

    const dense = coords.length > 80;
    coords.forEach((p, index) => {
      const isLast = index === coords.length - 1;
      if (dense && !isLast && index % Math.ceil(coords.length / 40) !== 0) return;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isLast ? 4.5 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = isLast ? color("--live") : color("--paper");
      ctx.fill();
      ctx.strokeStyle = color("--live");
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  function showPoint(index) {
    if (!geometry) return;
    activeIndex = Math.max(0, Math.min(data.length - 1, index));
    draw();
    const p = data[activeIndex];
    const coord = geometry.coords[activeIndex];
    const merged = p.merged > 1 ? ` · 合并${p.merged}个采样` : "";
    tooltip.innerHTML = `<strong>${p.value} 人在线</strong><span>匹配中 ${p.waiting} · 激战中 ${p.active} · 观战中 ${p.spectating}</span><span>${timeAgo(p.at)}${merged}</span>`;
    tooltip.hidden = false;
    const tipW = tooltip.offsetWidth || 210;
    const tipH = tooltip.offsetHeight || 54;
    const left = Math.max(4, Math.min(wrap.clientWidth - tipW - 4, coord.x - tipW / 2));
    const top = coord.y - tipH - 12;
    tooltip.style.left = `${Math.max(4, left)}px`;
    tooltip.style.top = `${top < 4 ? coord.y + 12 : top}px`;
  }

  function hidePoint() {
    activeIndex = -1;
    tooltip.hidden = true;
    draw();
  }

  function onPointer(event) {
    if (!geometry) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    let nearest = 0;
    let distance = Infinity;
    geometry.coords.forEach((p, index) => {
      const current = Math.abs(p.x - x);
      if (current < distance) { nearest = index; distance = current; }
    });
    showPoint(nearest);
  }

  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `在线人数趋势，共 ${rawData.length} 个采样点。使用左右方向键查看。`);
  canvas.addEventListener("pointermove", onPointer);
  canvas.addEventListener("pointerdown", onPointer);
  canvas.addEventListener("pointerleave", hidePoint);
  canvas.addEventListener("blur", hidePoint);
  const onThemeChange = () => {
    if (activeIndex >= 0) showPoint(activeIndex);
    else draw();
  };
  window.addEventListener("pcsr-theme-change", onThemeChange);
  const observer = new ResizeObserver(() => draw());
  observer.observe(wrap);
  draw();
  return () => {
    observer.disconnect();
    window.removeEventListener("pcsr-theme-change", onThemeChange);
    canvas.removeEventListener("pointermove", onPointer);
    canvas.removeEventListener("pointerdown", onPointer);
    canvas.removeEventListener("pointerleave", hidePoint);
    canvas.removeEventListener("blur", hidePoint);
    tooltip.remove();
  };
}
