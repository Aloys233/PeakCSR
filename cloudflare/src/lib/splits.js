// 战报分段清洗与合并策略
//
// 来源优先级:
//   1) 本人实报 (mySplits, 无 peer 标记) 永远优先于对手观测兜底 (oppSplits, peer=true)
//   2) 同源之间优先保留有效段数更多、估算段更少的那份
//   3) 任一方缺失/非法时优雅回退到另一方

export function parseSplitsArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== "string" || raw.length <= 2) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isPeerSplitsArray(arr) {
  return Array.isArray(arr) && arr.length > 0 && arr.every((it) => it && it.peer === true);
}

// 分段数组钳制: 最多 16 段, 单调性校验 (cumMs 严格递增, segMs <= cumMs)
// fromPeer=true 表示来自对手观测兜底, 写入 peer:true 以便合并时让位于本人实报
export function sanitizeSplitsJson(raw, { fromPeer = false } = {}) {
  const input = Array.isArray(raw) ? raw : parseSplitsArray(raw);
  if (!input.length) return "";
  const out = [];
  const limit = Math.min(input.length, 16);
  let prevCum = 0;
  for (let i = 0; i < limit; i++) {
    const it = input[i] || {};
    const key = String(it.key || "")
      .trim()
      .slice(0, 24)
      .toUpperCase();
    if (!key) continue;
    const segMs = parseInt(it.segMs, 10) || 0;
    const cumMs = parseInt(it.cumMs, 10) || 0;
    if (cumMs <= 0) continue;
    if (cumMs <= prevCum) {
      console.warn(`[report] 分段累计用时非递增, 丢弃该条 key=${key} cum=${cumMs} prev=${prevCum}`);
      continue;
    }
    if (segMs > cumMs) {
      console.warn(`[report] 分段单段耗时超过累计, 丢弃该条 key=${key} seg=${segMs} cum=${cumMs}`);
      continue;
    }
    prevCum = cumMs;
    const entry = {
      key: key,
      segMs: Math.max(0, segMs),
      cumMs: Math.max(0, cumMs),
      est: it.est === true || it.est === 1,
      reached: it.reached !== false,
    };
    if (fromPeer || it.peer === true) entry.peer = true;
    out.push(entry);
  }
  if (out.length === 0) return "";
  try {
    return JSON.stringify(out);
  } catch {
    return "";
  }
}

// 从两份同一玩家的分段 JSON 中选出更权威、更完整的一份
// 返回 JSON 字符串 (无有效数据时返回 "")
export function pickBetterSplits(existingRaw, incomingRaw) {
  const curArr = parseSplitsArray(existingRaw);
  const incArr = parseSplitsArray(incomingRaw);
  const curJson = curArr.length > 0 ? (typeof existingRaw === "string" ? existingRaw : JSON.stringify(curArr)) : "";
  const incJson = incArr.length > 0 ? (typeof incomingRaw === "string" ? incomingRaw : JSON.stringify(incArr)) : "";

  if (!incJson) return curJson;
  if (!curJson) return incJson;

  const curIsPeer = isPeerSplitsArray(curArr);
  const incIsPeer = isPeerSplitsArray(incArr);

  // 本人实报无条件优先于对手观测兜底
  if (curIsPeer && !incIsPeer) return incJson;
  if (!curIsPeer && incIsPeer) return curJson;

  // 同源比较: 段数多优先 -> 估算段少优先 -> JSON 更长优先
  if (incArr.length !== curArr.length) {
    return incArr.length > curArr.length ? incJson : curJson;
  }
  const curEst = curArr.filter((it) => it && it.est).length;
  const incEst = incArr.filter((it) => it && it.est).length;
  if (incEst !== curEst) {
    return incEst < curEst ? incJson : curJson;
  }
  return incJson.length > curJson.length ? incJson : curJson;
}

// 群系路线代码清洗 (如 "SRMV" / "STAG", 仅保留合法大写字母, 最长 8 位)
export function sanitizeBiomeCode(raw) {
  const s = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 8);
  return s;
}

// 精确结束原因白名单清洗
const VALID_END_REASONS = new Set(["summit", "loser_died", "loser_forfeit", "loser_left"]);

export function sanitizeEndReason(raw) {
  const s = String(raw || "")
    .trim()
    .toLowerCase();
  return VALID_END_REASONS.has(s) ? s : "";
}

// 从两方上报的结束原因中挑选最可信的一项 (非登顶局优先采纳败方本人原因)
export function pickBetterEndReason({ winnerFinished, winnerReason, loserReason }) {
  if (winnerFinished) return "summit";
  const l = sanitizeEndReason(loserReason);
  const w = sanitizeEndReason(winnerReason);
  // 败方本人清楚自己是阵亡、点击投降还是主动退游, 优先采信
  if (l && l !== "summit") return l;
  if (w && w !== "summit") return w;
  return l || w || "";
}

// 真实锚点链各段代价权值数组清洗 (如 [1591, 1630, 2200, 1218, 1773])
// 仅保留 1..8 个正整数, 返回紧凑 JSON 字符串; 非法输入返回 ""
export function sanitizeSegmentWeightsJson(raw) {
  let arr = raw;
  if (typeof raw === "string") {
    if (raw.length <= 2) return "";
    try {
      arr = JSON.parse(raw);
    } catch {
      return "";
    }
  }
  if (!Array.isArray(arr) || arr.length === 0 || arr.length > 8) return "";
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const n = Math.round(Number(arr[i]));
    if (!Number.isFinite(n) || n <= 0 || n > 1000000) return "";
    out.push(n);
  }
  try {
    return JSON.stringify(out);
  } catch {
    return "";
  }
}

export function parseSegmentWeights(raw) {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== "string" || raw.length <= 2) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed.every((n) => typeof n === "number" && Number.isFinite(n) && n > 0) ? parsed : null;
  } catch {
    return null;
  }
}
