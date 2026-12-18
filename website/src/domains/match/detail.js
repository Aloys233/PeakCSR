import { api } from "../../core/api.js";
import { esc, icon } from "../../core/dom.js";
import { clockMs, dateTime, delta, integer, percent, splitDiff } from "../../core/format.js";
import {
  ascentMultiplier, ascentName, biomeByKey, formatInfo,
  playstyleInfo, PURE_BODY_MULTIPLIER, seedTypeName, tierFromElo, verifyLabel
} from "../../core/game.js";
import { buildHash } from "../../core/router.js";
import { renderClockHtml } from "./view.js";

function splitColor(key, fallbackIndex) {
  const info = biomeByKey(key);
  if (info) return info.hex;
  return `var(--biome-${fallbackIndex % 11})`;
}

function splitName(key) {
  const info = biomeByKey(key);
  return info ? info.name : String(key || "未知赛段");
}

// 紧凑分段显示: 1:26 / 13:01（保留精确悬停 tooltip）
function compactSplitTime(ms) {
  const raw = Number(ms) || 0;
  if (raw <= 0) return "—";
  const totalSec = Math.floor(raw / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (v) => String(v).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function alignSplits(leftSplits, rightSplits) {
  const left = Array.isArray(leftSplits) ? leftSplits : [];
  const right = Array.isArray(rightSplits) ? rightSplits : [];
  const rightByKey = new Map();
  for (const item of right) {
    const k = String(item?.key || "").toUpperCase();
    if (k && !rightByKey.has(k)) rightByKey.set(k, item);
  }
  const seen = new Set();
  const rows = [];
  for (const l of left) {
    const k = String(l?.key || "").toUpperCase();
    if (!k) continue;
    seen.add(k);
    rows.push({ key: k, left: l, right: rightByKey.get(k) || null });
  }
  for (const r of right) {
    const k = String(r?.key || "").toUpperCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    rows.push({ key: k, left: null, right: r });
  }
  return rows;
}

function renderSplitBar(splits, baseMs, label, toneClass) {
  const list = (Array.isArray(splits) ? splits : []).filter((s) => Number(s.segMs) > 0);
  if (!list.length) return "";
  const sum = list.reduce((acc, s) => acc + Number(s.segMs || 0), 0);
  const denom = Math.max(baseMs || 0, sum, 1);
  const segs = list.map((s, idx) => {
    const ms = Number(s.segMs) || 0;
    const pct = Math.max(2.5, (ms / denom) * 100);
    const name = splitName(s.key);
    const color = splitColor(s.key, idx);
    return `<span class="split-bar-seg" style="width:${pct.toFixed(2)}%;background:${color}" title="${esc(name)} · 单段 ${esc(clockMs(ms))} · 累计 ${esc(clockMs(s.cumMs))}"></span>`;
  }).join("");
  return `<div class="split-bar-row ${toneClass}">
    <span class="split-bar-label">${esc(label)}</span>
    <div class="split-bar-track" aria-label="${esc(label)}各地貌耗时分布">${segs}</div>
    <span class="split-bar-total mono">${esc(compactSplitTime(sum))}</span>
  </div>`;
}

// 生成对称表内部行 HTML，供首次渲染与原地切换「累计/单段」复用（零闪烁）
function renderSplitRowsHtml(meta, rows, showSeg) {
  return rows.map((row, idx) => {
    const color = splitColor(row.key, idx);
    const name = splitName(row.key);
    const lMs = showSeg ? Number(row.left?.segMs) || 0 : Number(row.left?.cumMs) || 0;
    const rMs = showSeg ? Number(row.right?.segMs) || 0 : Number(row.right?.cumMs) || 0;
    const lAlt = showSeg ? Number(row.left?.cumMs) || 0 : Number(row.left?.segMs) || 0;
    const rAlt = showSeg ? Number(row.right?.cumMs) || 0 : Number(row.right?.segMs) || 0;
    const hasBoth = lMs > 0 && rMs > 0;
    // 以对手减我方：对手更慢为正红 (+40.3s)，对手更快为负绿 (-12.4s)
    const oppLag = hasBoth ? rMs - lMs : null;
    const leftFaster = hasBoth && lMs < rMs - 50;
    const rightFaster = hasBoth && rMs < lMs - 50;

    let diffHtml = `<span class="sym-diff muted">—</span>`;
    if (hasBoth) {
      const cls = oppLag > 50 ? "is-ahead" : oppLag < -50 ? "is-behind" : "is-even";
      diffHtml = `<span class="sym-diff ${cls}">${esc(splitDiff(oppLag))}</span>`;
    } else if (lMs > 0 && !rMs) {
      diffHtml = `<span class="sym-diff muted">未达</span>`;
    } else if (!lMs && rMs > 0) {
      diffHtml = `<span class="sym-diff muted">未达</span>`;
    }

    const leftEst = row.left?.est ? `<sup title="进度点估算">~</sup>` : "";
    const rightEst = row.right?.est ? `<sup title="进度点估算">~</sup>` : "";

    return `<div class="sym-row">
      <span class="sym-time is-left mono${leftFaster ? " is-best" : ""}" title="${lMs > 0 ? `${esc(meta.leftName)} · ${showSeg ? "单段" : "累计"} ${esc(clockMs(lMs))}（${showSeg ? "累计" : "单段"} ${esc(clockMs(lAlt))}）` : "未到达"}">
        ${lMs > 0 ? `${leftFaster ? `<span class="split-star" aria-hidden="true">★</span>` : ""}${esc(compactSplitTime(lMs))}${leftEst}` : `<span class="muted">—</span>`}
      </span>
      <span class="sym-biome" title="${esc(name)}">
        <i style="background:${color}" aria-hidden="true"></i>
        <span>${esc(name)}</span>
      </span>
      <span class="sym-time is-right mono${rightFaster ? " is-best" : ""}" title="${rMs > 0 ? `${esc(meta.rightName)} · ${showSeg ? "单段" : "累计"} ${esc(clockMs(rMs))}（${showSeg ? "累计" : "单段"} ${esc(clockMs(rAlt))}）` : "未到达"}">
        ${rMs > 0 ? `${esc(compactSplitTime(rMs))}${rightEst}${rightFaster ? `<span class="split-star" aria-hidden="true">★</span>` : ""}` : `<span class="muted">—</span>`}
      </span>
      <span class="sym-delta mono">${diffHtml}</span>
    </div>`;
  }).join("");
}

// 左栏：居中群系轴对称赛段用时表（支持 累计 / 单段 原地无闪烁切换）
function renderSplitsPanel(meta, detail, mode = "cum") {
  const leftSplits = Array.isArray(detail?.mySplits) ? detail.mySplits : [];
  const rightSplits = Array.isArray(detail?.oppSplits) ? detail.oppSplits : [];
  const rows = alignSplits(leftSplits, rightSplits);

  if (!rows.length) {
    return `<div class="detail-panel detail-splits-panel">
      <div class="detail-subhead">
        <h4>${icon("map")} 赛段用时表</h4>
        <span class="muted">暂无分段</span>
      </div>
      <div class="detail-empty">
        <span>${icon("info")} 本局未采集到逐段群系分段记录（可能是早期对局或客户端未上传分段）。</span>
      </div>
    </div>`;
  }

  const leftTotal = leftSplits.length ? Number(leftSplits[leftSplits.length - 1].cumMs) || 0 : 0;
  const rightTotal = rightSplits.length ? Number(rightSplits[rightSplits.length - 1].cumMs) || 0 : 0;
  const sharedBase = Math.max(leftTotal, rightTotal, 1);

  const bars = `<div class="split-bars">
    ${renderSplitBar(leftSplits, sharedBase, meta.leftLabel, "is-left")}
    ${renderSplitBar(rightSplits, sharedBase, meta.rightLabel, "is-right")}
  </div>`;

  const showSeg = mode === "seg";

  return `<div class="detail-panel detail-splits-panel" data-current-mode="${mode}">
    <div class="detail-subhead">
      <h4>${icon("map")} 赛段用时表</h4>
      <div class="split-mode-switch" role="group" aria-label="计时口径">
        <button type="button" class="split-mode-btn${!showSeg ? " selected" : ""}" aria-pressed="${!showSeg}" data-split-mode="cum">累计</button>
        <button type="button" class="split-mode-btn${showSeg ? " selected" : ""}" aria-pressed="${showSeg}" data-split-mode="seg">单段</button>
      </div>
    </div>
    ${bars}
    <div class="sym-table" role="table" aria-label="双方逐群系用时对比">
      <div class="sym-head mono">
        <span class="is-left">${esc(meta.leftLabel)} · ${esc(meta.leftName)}</span>
        <span class="is-center" data-split-head-label>群系 · ${showSeg ? "单段" : "累计"}</span>
        <span class="is-right">${esc(meta.rightLabel)} · ${esc(meta.rightName)}</span>
        <span class="is-delta">对手差值</span>
      </div>
      <div class="sym-body">${renderSplitRowsHtml(meta, rows, showSeg)}</div>
    </div>
    <p class="sym-foot-note" data-split-foot-note>★ 表示该段更快 · 悬停任意时间可看毫秒精度与${showSeg ? "累计" : "单段"}用时</p>
  </div>`;
}

// 右栏：超大 MATCH TIME 完赛时钟卡 + 双方结算 + 赛局环境档案
function renderRightInfoColumn(meta, detail) {
  const fmt = formatInfo(meta.format);
  const ps = playstyleInfo(meta.playstyle);
  const mult = ascentMultiplier(meta.ascent);
  const totalMult = (Number(meta.playstyle) === 1 ? mult * PURE_BODY_MULTIPLIER : mult).toFixed(2);
  const leftTier = meta.leftEloAfter > 0 ? tierFromElo(meta.leftEloAfter) : null;
  const rightTier = meta.rightEloAfter > 0 ? tierFromElo(meta.rightEloAfter) : null;
  const isNadir = Number(meta.ascent) >= 8;
  const shareUrl = `${location.origin}${location.pathname}${buildHash("/matches", { match: meta.matchKey })}`;

  // 计算右栏展示用时：优先官方 durationMs，若缺失则回退胜者/我方最大分段累计用时
  const leftSplits = Array.isArray(detail?.mySplits) ? detail.mySplits : [];
  const rightSplits = Array.isArray(detail?.oppSplits) ? detail.oppSplits : [];
  const fallbackClockMs = leftSplits.length ? Number(leftSplits[leftSplits.length - 1].cumMs) || 0 : 0;
  const displayClockMs = meta.durationMs > 0 ? meta.durationMs : fallbackClockMs;
  const clockFromSplit = meta.durationMs <= 0 && fallbackClockMs > 0;

  // 败者/对手止步位置
  const lastOppSplit = rightSplits.length ? rightSplits[rightSplits.length - 1] : null;
  const oppStopText = meta.isVoid
    ? "本局作废，双方均不计分"
    : lastOppSplit
      ? `${meta.rightName} 到达 ${splitName(lastOppSplit.key)}（进度 ${percent(meta.rightProgress)}）`
      : `${meta.rightName} 进度 ${percent(meta.rightProgress)}`;

  const sideRow = (side) => {
    const tierDot = side.tier ? `<i class="chronicle-tier-dot" style="background:${side.tier.hex}" title="${esc(side.tier.name)}"></i>` : "";
    const eloLine = side.eloBefore > 0 && side.eloAfter > 0
      ? `${integer(side.eloBefore)} → ${integer(side.eloAfter)}`
      : side.eloAfter > 0 ? `结算 ${integer(side.eloAfter)}` : "—";
    const nadirTag = isNadir && side.enteredNadir !== null
      ? `<span class="tag ${side.enteredNadir ? "tag-format" : "tag-warn"}">${side.enteredNadir ? "入天底" : "未入天底"}</span>`
      : "";
    const nameEl = side.steamId
      ? `<a class="detail-player-link" href="#/player/${encodeURIComponent(side.steamId)}">${esc(side.name)}</a>`
      : `<strong>${esc(side.name)}</strong>`;
    return `<div class="compact-side-row ${side.tone}">
      <div class="compact-side-left">
        <span class="compact-side-role">${esc(side.role)}</span>
        ${tierDot}
        ${nameEl}
        ${nadirTag}
      </div>
      <div class="compact-side-right mono">
        <span class="muted">${esc(eloLine)}</span>
        <span class="delta-pill ${meta.isVoid ? "neutral" : side.delta >= 0 ? "up" : "down"}">${meta.isVoid ? "±0" : esc(delta(side.delta))}</span>
      </div>
    </div>`;
  };

  return `<div class="detail-right-col">
    <div class="detail-panel detail-clock-card${meta.isVoid ? " is-void" : ""}">
      <div class="detail-clock-top">
        <span class="detail-clock-kicker">${meta.isVoid ? "VOID MATCH" : clockFromSplit ? "SPLIT ELAPSED" : "MATCH TIME"}</span>
        ${meta.matchKey ? `<button type="button" class="button button-secondary button-compact copy-match-link" data-copy-url="${esc(shareUrl)}">${icon("link")} 复制链接</button>` : ""}
      </div>
      <strong class="detail-clock-big">${displayClockMs > 0 ? renderClockHtml(displayClockMs) : `<span class="clock-main">--:--</span>`}</strong>
      <div class="detail-clock-winner">
        ${meta.isVoid ? `<span class="muted">本局作废</span>` : `<span class="winner-label">WINNER</span><strong>${esc(meta.winnerName || meta.leftName)}</strong>`}
      </div>
      <p class="detail-clock-sub">${esc(oppStopText)}</p>
    </div>

    <div class="detail-panel detail-info-card">
      <div class="detail-subhead">
        <h4>${icon("flag")} 结算与赛局信息</h4>
        <span class="muted">${esc(verifyLabel(meta.verifyMethod))}</span>
      </div>
      <div class="compact-sides">
        ${sideRow({
          role: meta.leftLabel,
          name: meta.leftName,
          steamId: meta.leftSteamId,
          delta: meta.leftDelta,
          eloBefore: meta.leftEloBefore,
          eloAfter: meta.leftEloAfter,
          tier: leftTier,
          enteredNadir: meta.leftEnteredNadir,
          tone: meta.leftTone
        })}
        ${sideRow({
          role: meta.rightLabel,
          name: meta.rightName,
          steamId: meta.rightSteamId,
          delta: meta.rightDelta,
          eloBefore: meta.rightEloBefore,
          eloAfter: meta.rightEloAfter,
          tier: rightTier,
          enteredNadir: meta.rightEnteredNadir,
          tone: meta.rightTone
        })}
      </div>
      <dl class="detail-kv detail-kv-compact">
        <div><dt>赛制 / 玩法</dt><dd>${esc(fmt.short)} · ${esc(ps.short)}</dd></div>
        <div><dt>难度与倍率</dt><dd>${esc(ascentName(meta.ascent))}（<span class="mono">${totalMult}x</span>）</dd></div>
        <div><dt>地图 / 种子</dt><dd class="mono">${meta.levelIndex == null ? "—" : `#${integer(meta.levelIndex)}`}${Number(meta.seed) > 0 ? ` · ${integer(meta.seed)}` : ""}</dd></div>
        <div><dt>宝石 / 路线</dt><dd>${Number(meta.seedType) >= 0 ? esc(seedTypeName(meta.seedType)) : "未记录"}${Number(meta.format) === 2 && integer(meta.route) > 0 ? ` · #${integer(meta.route)}` : ""}</dd></div>
        <div><dt>房间号</dt><dd class="mono">${meta.inviteCode ? esc(meta.inviteCode) : "—"}</dd></div>
        <div><dt>结算时间</dt><dd class="mono">${esc(dateTime(meta.settledAt))}</dd></div>
      </dl>
    </div>
  </div>`;
}

function renderDetailLayout(meta, leftHtml, detail = null) {
  return `<div class="detail-inner">
    <div class="detail-broadcast-grid">
      <div class="detail-left-slot">${leftHtml}</div>
      <div class="detail-right-slot">${renderRightInfoColumn(meta, detail)}</div>
    </div>
  </div>`;
}

export function bindMatchFeed(container, metaByKey, { autoExpandKey = "" } = {}) {
  if (!container) return;

  const cards = container.querySelectorAll(".chronicle-card[data-match-key]");
  const detailCache = new Map();

  function bindCopyButton(root) {
    const btn = root.querySelector(".copy-match-link");
    if (!btn || btn.dataset.bound === "1") return;
    btn.dataset.bound = "1";
    btn.addEventListener("click", async (event) => {
      event.stopPropagation();
      const url = btn.dataset.copyUrl || "";
      if (!url) return;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url);
        } else {
          const area = document.createElement("textarea");
          area.value = url;
          area.style.position = "fixed";
          area.style.opacity = "0";
          document.body.appendChild(area);
          area.select();
          document.execCommand("copy");
          area.remove();
        }
        btn.innerHTML = `${icon("check")} 已复制`;
        btn.classList.add("is-copied");
        setTimeout(() => {
          btn.innerHTML = `${icon("link")} 复制链接`;
          btn.classList.remove("is-copied");
        }, 2000);
      } catch {
        btn.innerHTML = `${icon("info")} 复制失败`;
      }
    });
  }

  function bindSplitModeToggle(clip, meta, detail) {
    const panel = clip.querySelector(".detail-splits-panel");
    if (!panel || panel.dataset.toggleBound === "1") return;
    panel.dataset.toggleBound = "1";
    const rows = alignSplits(detail?.mySplits, detail?.oppSplits);
    panel.querySelectorAll("[data-split-mode]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        const mode = btn.dataset.splitMode === "seg" ? "seg" : "cum";
        if (panel.dataset.currentMode === mode) return;
        panel.dataset.currentMode = mode;
        const showSeg = mode === "seg";
        panel.querySelectorAll("[data-split-mode]").forEach((chip) => {
          const selected = chip.dataset.splitMode === mode;
          chip.classList.toggle("selected", selected);
          chip.setAttribute("aria-pressed", String(selected));
        });
        const body = panel.querySelector(".sym-body");
        if (body) body.innerHTML = renderSplitRowsHtml(meta, rows, showSeg);
        const headLabel = panel.querySelector("[data-split-head-label]");
        if (headLabel) headLabel.textContent = `群系 · ${showSeg ? "单段" : "累计"}`;
        const footNote = panel.querySelector("[data-split-foot-note]");
        if (footNote) footNote.textContent = `★ 表示该段更快 · 悬停任意时间可看毫秒精度与${showSeg ? "累计" : "单段"}用时`;
      });
    });
  }

  async function toggleCard(card, forceOpen = false) {
    const key = card.dataset.matchKey || "";
    const meta = metaByKey.get(key);
    const panel = card.querySelector(".match-detail");
    const clip = card.querySelector(".match-detail-clip") || panel;
    const toggleBtn = card.querySelector(".chronicle-toggle");
    if (!meta || !panel || !clip || !toggleBtn) return;

    const currentlyOpen = card.classList.contains("is-open");
    const nextOpen = forceOpen ? true : !currentlyOpen;
    if (nextOpen === currentlyOpen) return;

    const needsLoad = nextOpen && card.dataset.detailLoaded !== "1" && card.dataset.detailLoaded !== "loading";
    if (needsLoad) {
      card.dataset.detailLoaded = "loading";
      clip.innerHTML = renderDetailLayout(
        meta,
        `<div class="detail-panel detail-splits-panel">
          <div class="detail-subhead"><h4>${icon("map")} 赛段用时表</h4><span class="muted">读取中…</span></div>
          <div class="detail-loading" role="status" aria-busy="true">正在读取双方逐段群系用时…</div>
        </div>`,
        null
      );
      bindCopyButton(clip);
    }

    toggleBtn.setAttribute("aria-expanded", String(nextOpen));
    panel.setAttribute("aria-hidden", String(!nextOpen));
    if (nextOpen) {
      panel.removeAttribute("inert");
      if (needsLoad) void panel.offsetHeight;
      card.classList.add("is-open");
    } else {
      card.classList.remove("is-open");
      panel.setAttribute("inert", "");
    }

    if (!needsLoad) return;

    const applyDetail = (detail) => {
      detailCache.set(key, detail);
      const leftSlot = clip.querySelector(".detail-left-slot");
      const rightSlot = clip.querySelector(".detail-right-slot");
      if (leftSlot) leftSlot.innerHTML = renderSplitsPanel(meta, detail, "cum");
      if (rightSlot) rightSlot.innerHTML = renderRightInfoColumn(meta, detail);
      bindCopyButton(clip);
      bindSplitModeToggle(clip, meta, detail);
    };

    if (!meta.matchKey || !meta.querySteamId) {
      card.dataset.detailLoaded = "1";
      applyDetail(null);
      return;
    }

    try {
      const detail = await api(
        `/reportdetail?matchKey=${encodeURIComponent(meta.matchKey)}&steamId=${encodeURIComponent(meta.querySteamId)}`,
        { ttlMs: 60000 }
      );
      card.dataset.detailLoaded = "1";
      applyDetail(detail);
    } catch {
      card.dataset.detailLoaded = "0";
      const leftSlot = clip.querySelector(".detail-left-slot");
      if (leftSlot) {
        leftSlot.innerHTML = `<div class="detail-panel detail-splits-panel">
          <div class="detail-subhead"><h4>${icon("map")} 赛段用时表</h4></div>
          <div class="detail-empty"><span>${icon("info")} 暂时无法读取逐段分段数据，稍后重新展开试试。</span></div>
        </div>`;
      }
    }
  }

  cards.forEach((card) => {
    const trigger = card.querySelector(".chronicle-head-click");
    const toggleBtn = card.querySelector(".chronicle-toggle");
    if (trigger) {
      trigger.addEventListener("click", (event) => {
        if (event.target.closest("a, button")) return;
        toggleCard(card);
      });
    }
    if (toggleBtn) {
      toggleBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        toggleCard(card);
      });
    }
    if (autoExpandKey && card.dataset.matchKey === autoExpandKey) {
      toggleCard(card, true);
    }
  });
}
