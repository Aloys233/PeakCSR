// 与客户端 PCSR 一一对应的领域常量与口径 (赛制/玩法/群系/天阶/段位/BPT)

export const FORMATS = [
  { key: 0, name: "全山标准", short: "全山", full: "全山标准局", note: "从海岸一路攀至顶峰的完整山体" },
  { key: 1, name: "高难天阶", short: "天阶", full: "高难天阶局", note: "在高天阶难度下挑战全山登顶" },
  { key: 2, name: "单群系冲刺", short: "冲刺", full: "单群系冲刺局", note: "随机单群系赛段短途爆发" }
];

export function formatInfo(key) {
  const k = Number(key);
  return FORMATS.find((item) => item.key === k) || { key: k, name: "未知赛制", short: "未知", full: "未知赛制", note: "" };
}

export const PLAYSTYLES = [
  { key: 0, name: "标准玩法", short: "标准", note: "可使用行李箱与复活雕像" },
  { key: 1, name: "纯体术", short: "纯体术", note: "禁用行李箱与复活雕像，ELO 倍率 1.25x" }
];

export function playstyleInfo(key) {
  const k = Number(key);
  return PLAYSTYLES.find((item) => item.key === k) || PLAYSTYLES[0];
}

// 顺序与客户端 PcsrBiomes.All 完全一致
export const BIOMES = [
  { index: 0, name: "海岸", en: "SHORE", sig: "S", hex: "var(--biome-0)" },
  { index: 1, name: "雨林", en: "TROPICS", sig: "T", hex: "var(--biome-1)" },
  { index: 2, name: "森蕈", en: "ROOTS", sig: "R", hex: "var(--biome-2)" },
  { index: 3, name: "雪山", en: "ALPINE", sig: "A", hex: "var(--biome-3)" },
  { index: 4, name: "方山", en: "MESA", sig: "M", hex: "var(--biome-4)" },
  { index: 5, name: "火山", en: "CALDERA", sig: "V", hex: "var(--biome-5)" },
  { index: 6, name: "熔炉", en: "THE KILN", sig: "K", hex: "var(--biome-6)" },
  { index: 7, name: "雾沼", en: "GLOOM", sig: "G", hex: "var(--biome-7)" },
  { index: 8, name: "城塞", en: "THE CITADEL", sig: "W", hex: "var(--biome-8)" },
  { index: 9, name: "顶峰", en: "PEAK", sig: "P", hex: "var(--biome-9)" },
  { index: 10, name: "天底", en: "NADIR", sig: "N", hex: "var(--biome-10)" }
];

const BIOME_MAP = new Map(BIOMES.map((biome) => [biome.index, biome]));
const BIOME_KEY_MAP = new Map();
for (const biome of BIOMES) {
  BIOME_KEY_MAP.set(biome.en.toUpperCase(), biome);
  BIOME_KEY_MAP.set(biome.en.toUpperCase().replace(/^THE\s+/, ""), biome);
  BIOME_KEY_MAP.set(biome.sig.toUpperCase(), biome);
}
BIOME_KEY_MAP.set("SUMMIT", BIOMES[9]);

export function biomeInfo(index) {
  return BIOME_MAP.get(Number(index)) || null;
}

export function biomeByKey(key) {
  const norm = String(key || "").trim().toUpperCase().replace(/_/g, " ");
  if (!norm) return null;
  return BIOME_KEY_MAP.get(norm) || BIOME_KEY_MAP.get(norm.replace(/^THE\s+/, "")) || null;
}

export function biomeLabel(index) {
  return biomeInfo(index)?.name || `群系 ${index}`;
}

// 可采集赛段的群系 (顶峰不独立成段)
export const TRACKABLE_BIOMES = BIOMES.filter((biome) => biome.sig !== "P");

export const SEED_TYPES = ["黄宝石", "蓝宝石", "红宝石", "绿宝石"];

export function seedTypeName(value) {
  const k = Number(value);
  return k >= 0 && k < SEED_TYPES.length ? SEED_TYPES[k] : "未知";
}

export function ascentName(ascent) {
  const n = Number(ascent);
  if (!Number.isFinite(n)) return "未知天阶";
  if (n <= -1) return "菜鸟新人";
  if (n === 0) return "标准顶峰";
  return `天阶 ${n}`;
}

export function ascentShort(ascent) {
  const n = Number(ascent);
  if (!Number.isFinite(n)) return "未知";
  if (n <= -1) return "菜鸟新人";
  if (n === 0) return "顶峰";
  return `天阶${n}`;
}

// 段位定义 (阈值与主题色与 TierCatalog.cs 对齐; 颜色走 CSS 令牌以兼顾深/浅双主题高对比度)
export const TIERS = [
  { key: "sherpa", name: "夏尔巴", floor: 2000, div2: 2000, div3: 2000, range: "2000+", div: "顶级段位，不细分", noDivision: true, hex: "var(--tier-sherpa)" },
  { key: "alpinist", name: "登山家", floor: 1500, div2: 1650, div3: 1800, range: "1500–1999", div: "I 1500 / II 1650 / III 1800", hex: "var(--tier-alpinist)" },
  { key: "climber", name: "攀岩者", floor: 1200, div2: 1300, div3: 1400, range: "1200–1499", div: "I 1200 / II 1300 / III 1400", hex: "var(--tier-climber)" },
  { key: "hiker", name: "徒步者", floor: 900, div2: 1000, div3: 1100, range: "900–1199", div: "I 900 / II 1000 / III 1100", hex: "var(--tier-hiker)" },
  { key: "scout", name: "侦察兵", floor: 600, div2: 700, div3: 800, range: "600–899", div: "I 600 / II 700 / III 800", hex: "var(--tier-scout)" },
  { key: "tenderfoot", name: "初学者", floor: 0, div2: 400, div3: 500, range: "0–599", div: "I 0 / II 400 / III 500", hex: "var(--tier-tenderfoot)" }
];

export function tierInfo(tier) {
  if (!tier || typeof tier !== "object") {
    return { name: "尚未定段", key: "", hex: "var(--tier-tenderfoot)", subdivision: "" };
  }
  const key = String(tier.key || "").toLowerCase();
  const def = TIERS.find((item) => item.key === key) || TIERS[TIERS.length - 1];
  const subdivision = String(tier.subdivision || "").toUpperCase();
  return {
    key: def.key,
    name: [def.name, subdivision].filter(Boolean).join(" "),
    hex: def.hex,
    subdivision
  };
}

export function tierFromElo(elo) {
  const value = Number(elo) || 0;
  return TIERS.find((item) => value >= item.floor) || TIERS[TIERS.length - 1];
}

export function tierColorFromElo(elo) {
  return tierFromElo(elo).hex;
}

// 难度倍率 (shared/rating-rules.json)
export const ASCENT_MULTIPLIERS = [1.0, 1.06, 1.12, 1.18, 1.2, 1.35, 1.5, 1.6, 1.75];

export function ascentMultiplier(ascent) {
  const n = Number(ascent);
  if (n < 0) return 0.75;
  return ASCENT_MULTIPLIERS[n] ?? 1.0;
}

export const PURE_BODY_MULTIPLIER = 1.25;
export const SPRINT_FACTOR = 0.22;
export const SPRINT_SUMMIT_ROUTE_FACTOR = 1.8;
export const SUMMIT_ROUTE_MIN = 4;

// 展示名口径与客户端 PcsrDisplayName 一致: PCSR 昵称 > Steam 名
export function displayName(player) {
  const nick = String(player?.nickname || "").trim();
  if (nick) return nick;
  const steam = String(player?.player_name || player?.playerName || "").trim();
  return steam || "匿名攀登者";
}

// 云端结算方式
const VERIFY_LABELS = {
  dual_client_consensus: "双端共识",
  vanilla_raceservice_cross_check: "上游交叉验证",
  reporter_self_loss: "自报认负",
  reporter_self_win: "自报胜负",
  self_win_time_only: "完赛用时仲裁",
  self_win_time: "完赛用时仲裁",
  self_win_finish_only: "完赛判定",
  client_void: "客户端申报作废",
  integrity_blocked: "完整性拦截",
  not_pcsr_room: "非 PCSR 排位房",
  unrated_pcsr_room: "非计分私密房",
  room_ruleset_mismatch: "赛制与房间魔数不符",
  ruleset_mismatch: "双方赛制参数冲突",
  opponent_reported_void: "对手申报作废",
  custom_rules_blocked: "自定义规则拦截",
  upstream_timeout: "上游超时"
};

export function verifyLabel(method) {
  const key = String(method || "");
  return VERIFY_LABELS[key] || (key ? "云端已结算" : "待结算");
}

// ===== BPT (最佳可能时间): 互斥层级路线 =====
// 海岸 | 雨林或森蕈 | 雪山或方山 | (火山+熔炉) 或 (雾沼+城塞)
const BPT_LAYERS = [
  { candidates: [[0]], missing: "海岸" },
  { candidates: [[1], [2]], missing: "雨林 或 森蕈" },
  { candidates: [[3], [4]], missing: "雪山 或 方山" },
  { candidates: [[5, 6], [7, 8]], missing: "火山+熔炉 或 雾沼+城塞" }
];

export function computeBpt(segmentMap) {
  let total = 0;
  const layers = [];
  for (const layer of BPT_LAYERS) {
    let bestPath = null;
    let bestMs = 0;
    for (const path of layer.candidates) {
      let sum = 0;
      let complete = true;
      for (const biome of path) {
        const ms = Number(segmentMap.get(biome)) || 0;
        if (ms <= 0) {
          complete = false;
          break;
        }
        sum += ms;
      }
      if (!complete) continue;
      if (bestPath === null || sum < bestMs) {
        bestPath = path;
        bestMs = sum;
      }
    }
    if (!bestPath) return { total: 0, route: "", layers: [], missing: layer.missing };
    total += bestMs;
    layers.push(bestPath.map(biomeLabel).join(" → "));
  }
  return { total, route: layers.join("  +  "), layers, missing: "" };
}

// ===== PB 查询 =====
export function pbMap(pbs) {
  const map = new Map();
  for (const item of Array.isArray(pbs) ? pbs : []) {
    if (!item) continue;
    map.set(`${Number(item.category)}:${Number(item.subKey)}:${Number(item.playstyle) || 0}`, item);
  }
  return {
    get(category, subKey, playstyle = 0) {
      return map.get(`${category}:${subKey}:${Number(playstyle) || 0}`) || null;
    },
    best(category, subKey, playstyle = 0) {
      const pb = this.get(category, subKey, playstyle);
      return pb && Number(pb.timeMs) > 0 ? Number(pb.timeMs) : 0;
    },
    avg(category, subKey, playstyle = 0) {
      const pb = this.get(category, subKey, playstyle);
      return pb && Number(pb.finishes) > 0 && Number(pb.totalMs) > 0
        ? Math.floor(Number(pb.totalMs) / Number(pb.finishes))
        : 0;
    },
    samples(category, subKey, playstyle = 0) {
      const pb = this.get(category, subKey, playstyle);
      return pb ? Math.max(0, Number(pb.finishes) || 0) : 0;
    },
    achievedAt(category, subKey, playstyle = 0) {
      const pb = this.get(category, subKey, playstyle);
      return pb ? Math.max(0, Number(pb.achievedAt) || 0) : 0;
    }
  };
}
