// 原版 RANKED 后端交叉验证
// 去上游 followme-peak.ddns.net 查询真实房间状态做二次核验

// 上游 RANKED 后端的 API Key 绝不能提交到公开仓库！
// 部署时用 wrangler secret put UPSTREAM_API_KEY 注入
const UPSTREAM_API = "https://followme-peak.ddns.net";

// 上游房态快照的短暂缓存:
//   - 终局状态 (finished/ended/completed): 缓存 15 秒, 双方上报各查一次可合并
//   - 非终局状态 (lobby/in_progress 等): 只缓存 2 秒, 防止冻住客户端 3s/10s/25s 的阶梯重试
const TERMINAL_CACHE_TTL_MS = 15000;
const TRANSIENT_CACHE_TTL_MS = 2000;
const TERMINAL_STATUSES = new Set(["finished", "ended", "completed", "cancelled", "closed"]);
const _cache = new Map();

function cacheTtlForRace(race) {
  const status = String((race && race.status) || "")
    .trim()
    .toLowerCase();
  return TERMINAL_STATUSES.has(status) ? TERMINAL_CACHE_TTL_MS : TRANSIENT_CACHE_TTL_MS;
}

// 每类诊断只打一次, 避免高并发时把 tail 刷满
const _warned = new Set();
function warnOnce(tag, message) {
  if (_warned.has(tag)) return;
  _warned.add(tag);
  console.warn(`[vanilla] ${tag}: ${message}`);
}

// 返回 { data, reason }: reason 用于把失败原因透传到客户端日志
// 导出给 handlers/report.js 在单次请求内复用, 避免上游超时时重复串行等待 3 次
export async function fetchRaceState(env, inviteCode) {
  const key = String(inviteCode || "").toUpperCase();
  const now = Date.now();
  const hit = _cache.get(key);
  if (hit && now - hit.at < hit.ttl) return { data: hit.data, reason: null };

  const upstreamKey = env && env.UPSTREAM_API_KEY;
  if (!upstreamKey) {
    warnOnce("missing-key", "UPSTREAM_API_KEY 未配置，原版交叉验证通道已禁用（单方结算同样无法生效）");
    return { data: null, reason: "missing-upstream-key" };
  }

  try {
    const resp = await fetch(`${UPSTREAM_API}/ranked/races/${encodeURIComponent(key)}`, {
      method: "GET",
      headers: { "X-API-Key": upstreamKey },
      signal: AbortSignal.timeout(3000),
    });
    if (!resp.ok) {
      // 401/403 说明 Key 失效或上游轮换了鉴权, 必须显式暴露
      if (resp.status === 401 || resp.status === 403) {
        warnOnce("auth-failed", `上游拒绝鉴权 (HTTP ${resp.status})，请检查 UPSTREAM_API_KEY 是否仍然有效`);
      }
      return { data: null, reason: `upstream-http-${resp.status}` };
    }

    const data = await resp.json();
    if (!data || !data.race) return { data: null, reason: "upstream-no-race" };

    // 只缓存成功响应: 失败必须让下一次调用真的重试, 不能被缓存放大成"永远查不到"
    _cache.set(key, { at: now, ttl: cacheTtlForRace(data.race), data });
    if (_cache.size > 200) {
      // 极简淘汰: 上限内够用, 不值得为此引入 LRU
      const oldest = _cache.keys().next();
      if (!oldest.done) _cache.delete(oldest.value);
    }
    return { data, reason: null };
  } catch (err) {
    warnOnce("fetch-failed", `上游请求异常: ${err && err.message ? err.message : err}`);
    return { data: null, reason: "upstream-fetch-error" };
  }
}

// 房间规则是否为原版
//
// 上游 /ranked/races/{code} 的 race 对象里 customRules 与 autoEndMs 是同层兄弟字段
// (客户端 RaceService 就是这么读的), 因此这里能拿到服务端权威的规则状态
export function inspectRaceRules(race) {
  if (!race) return { dirty: false, reason: "" };

  const reasons = [];

  const cr = race.customRules;
  if (cr && typeof cr === "object") {
    const items = cr.items && typeof cr.items === "object" ? Object.keys(cr.items) : [];
    const settings = cr.settings && typeof cr.settings === "object" ? Object.keys(cr.settings) : [];
    const n = items.length + settings.length;
    if (n > 0) reasons.push(`custom_rules_x${n}`);
  }

  // 复活开关是独立的第二维漏洞: 开着复活时死亡不判负, 房主获得单向优势
  if (toBool(race.reviveDead)) reasons.push("revive_dead");

  return { dirty: reasons.length > 0, reason: reasons.join("+") };
}

// 上游布尔字段的宽松解析
function toBool(v) {
  if (v === true || v === 1) return true;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    return s === "1" || s === "true";
  }
  return false;
}

// PCSR 房间身份的云端判定 (严格对齐 0.7.x src/Core/Rules/RoomMagicCodec.cs)
// 新基址 150000, 区间 180: 3 玩法 x 60 (其中 0..29 = 计分房, 30..59 = 非计分房)
//   offset = playstyle * 60 + (rated ? 0 : 30) + format * 10 + (ascent - (-1))
//   合法组合:
//     format 0 (全山标准)   : ascent -1..0
//     format 1 (高难天阶)   : ascent  1..8
//     format 2 (单群系冲刺) : ascent -1..8
const PCSR_MAGIC_BASE = 150000;
const PCSR_RATED_SPAN = 30;
const PCSR_PLAYSTYLE_SPAN = 60;
const PCSR_MAGIC_SPAN = 180;

export function parsePcsrMagicAutoEndMs(v) {
  const n = Number(v);
  if (!Number.isInteger(n)) return null;
  const offset = n - PCSR_MAGIC_BASE;
  if (offset < 0 || offset >= PCSR_MAGIC_SPAN) return null;

  const playstyle = Math.floor(offset / PCSR_PLAYSTYLE_SPAN);
  if (playstyle < 0 || playstyle > 2) return null;

  const within = offset % PCSR_PLAYSTYLE_SPAN;
  const rated = within < PCSR_RATED_SPAN;
  const eff = rated ? within : within - PCSR_RATED_SPAN;
  const format = Math.floor(eff / 10);
  const ascent = (eff % 10) - 1;
  if (format < 0 || format > 2) return null;

  const inRange =
    format === 0
      ? ascent >= -1 && ascent <= 0
      : format === 1
        ? ascent >= 1 && ascent <= 8
        : ascent >= -1 && ascent <= 8;
  if (!inRange) return null;

  return { rated, playstyle, format, ascent };
}

// 排位结算只认结构自洽且 rated=true 的 PCSR 魔数
export function isPcsrMagicAutoEndMs(v) {
  const parsed = parsePcsrMagicAutoEndMs(v);
  return !!(parsed && parsed.rated);
}

// 基于已拉取的上游快照做房间身份判定 (同步, 无额外网络 IO)
// 三态语义:
//   available=false     上游不可达 -> 调用方必须放行
//   available && !pcsr  -> 确定不是 PCSR 计分房 (含原版房、非法魔数与非计分私密房), 该局不能计入排位
export function checkPcsrRoomIdentityFromState(state) {
  if (!state || !state.data || !state.data.race) {
    return {
      available: false,
      isPcsr: false,
      rated: false,
      playstyle: null,
      format: null,
      ascent: null,
      reason: (state && state.reason) || "upstream-unavailable",
    };
  }
  const autoEndMs = state.data.race.autoEndMs;
  const parsed = parsePcsrMagicAutoEndMs(autoEndMs);
  if (!parsed) {
    return {
      available: true,
      isPcsr: false,
      rated: false,
      playstyle: null,
      format: null,
      ascent: null,
      reason: "not_pcsr_room",
      autoEndMs,
    };
  }
  if (!parsed.rated) {
    return {
      available: true,
      isPcsr: false,
      rated: false,
      playstyle: parsed.playstyle,
      format: parsed.format,
      ascent: parsed.ascent,
      reason: "unrated_pcsr_room",
      autoEndMs,
    };
  }
  return {
    available: true,
    isPcsr: true,
    rated: true,
    playstyle: parsed.playstyle,
    format: parsed.format,
    ascent: parsed.ascent,
    reason: "",
    autoEndMs,
  };
}

export async function checkPcsrRoomIdentity(env, inviteCode) {
  const state = await fetchRaceState(env, inviteCode);
  return checkPcsrRoomIdentityFromState(state);
}

// 基于已拉取的上游快照做规则闸检查 (同步, 无额外网络 IO)
export function checkRaceRulesFromState(state) {
  if (!state || !state.data || !state.data.race) {
    return { available: false, dirty: false, reason: (state && state.reason) || "upstream-unavailable" };
  }
  const rules = inspectRaceRules(state.data.race);
  return { available: true, dirty: rules.dirty, reason: rules.reason };
}

// 独立的规则闸: 只问"这个房间的规则是不是原版", 与胜负无关
//
// 三态语义:
//   available=false   上游不可达/未配置 -> 调用方必须放行, 否则会阻断全部结算
//   available && dirty -> 确定非原版, 强制按作废落库
export async function checkRaceRulesOnly(env, inviteCode) {
  const state = await fetchRaceState(env, inviteCode);
  return checkRaceRulesFromState(state);
}

export function verifyWithVanillaRaceState(state, inviteCode, playerA, playerB, expectedSeed) {
  if (!state || !state.data) {
    return {
      verified: false,
      reason: (state && state.reason) || "upstream-unavailable",
    };
  }
  const data = state.data;

  const race = data.race;
  const participants = data.participants || [];
  if (!race) return { verified: false, reason: "upstream-no-race" };

  // 盲种房: 比对只在可读阶段进行
  const seedReadable = race.status && race.status !== "lobby";
  if (seedReadable && Number(race.seed) !== Number(expectedSeed)) {
    return {
      verified: false,
      reason: `seed-mismatch(${race.seed}!=${expectedSeed})`,
    };
  }

  // 规则校验必须放在胜负判定之前: 规则非原版的对局不管谁赢都不能计入 ELO
  const rules = inspectRaceRules(race);
  if (rules.dirty) {
    console.log(`[vanilla] 规则非原版 room=${inviteCode} reason=${rules.reason} status=${race.status}`);
    return { verified: false, dirtyRules: true, reason: `dirty-rules(${rules.reason})` };
  }

  const pA = participants.find((p) => p.steamId === playerA);
  const pB = participants.find((p) => p.steamId === playerB);

  // 上报方自己必须仍在赛事里, 否则我们连"谁在提问"都无法确认
  if (!pA) return { verified: false, reason: "reporter-not-in-race" };

  // 带 removed 标记的参与者 = 已离开赛事, 不是竞技结果
  if (pA.removed) return { verified: false, reason: "reporter-removed" };

  // 情况1：一方真实登顶完赛且 Rank === 1 (覆盖另一方未完赛或另一方完赛但 Rank > 1)
  if (pB && pA.state === "finished" && Number(pA.rank) === 1 && (pB.state !== "finished" || Number(pB.rank) > 1)) {
    return { verified: true, winnerSteamId: playerA };
  }
  if (pB && pB.state === "finished" && Number(pB.rank) === 1 && (pA.state !== "finished" || Number(pA.rank) > 1)) {
    return { verified: true, winnerSteamId: playerB };
  }

  // 情况2：一方确实死亡 (deaths > 0) 且状态 dnf, 另一方存活
  // 注意: 单纯 dnf 而没有 deaths 记录无法区分"死亡"与"掉线", 必须要求 deaths > 0
  if (pB && pB.state === "dnf" && pB.deaths > 0 && pA.state !== "dnf") {
    return { verified: true, winnerSteamId: playerA };
  }
  if (pA.state === "dnf" && pA.deaths > 0 && pB && pB.state !== "dnf") {
    return { verified: true, winnerSteamId: playerB };
  }

  // 情况3 (单方结算通道): 对手已从赛事中离开, 而本机确实登顶完赛。
  //
  // 这是唯一允许"只凭一方上报就判定胜利"的通道, 依据全部来自上游服务端的快照,
  // 客户端无法伪造: removed 由服务端在对手离开/被踢/掉线超时后写入,
  // participants 里查不到对手同样只能是服务端行为。
  if (pA.state === "finished") {
    const leftRace = !pB || pB.removed === true;
    const notInLobby = race.status && race.status !== "lobby";
    if (leftRace && notInLobby) {
      const method = pB ? "opponent_removed" : "opponent_absent";
      // 单方结算留痕: 这是唯一绕过双端共识的通道, 不打印就无法事后追溯
      console.log(`[vanilla] 单方结算 ${method} room=${inviteCode} winner=${playerA} status=${race.status}`);
      return {
        verified: true,
        winnerSteamId: playerA,
        method,
      };
    }
  }

  // 走到这里说明上游快照存在但没有任何一条规则命中。
  // 把 A/B 双方真实状态回传, 客户端日志里就能直接看出卡在哪。
  return {
    verified: false,
    reason: `no-rule-matched(A=${pA.state},B=${pB ? pB.state : "absent"},status=${race.status})`,
  };
}

export async function verifyWithVanillaRaceServer(env, inviteCode, playerA, playerB, expectedSeed) {
  const state = await fetchRaceState(env, inviteCode);
  return verifyWithVanillaRaceState(state, inviteCode, playerA, playerB, expectedSeed);
}
