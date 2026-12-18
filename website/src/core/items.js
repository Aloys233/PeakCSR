import { esc } from "./dom.js";

// 原版道具中文名与分类配色表 (覆盖竞速高频与核心道具; 其余道具自动美化英文名)
// 分类: tool(攀爬工具) / med(医疗恢复) / food(食物饮料) / relic(护符遗物) / util(辅助道具)
const ITEM_META = {
  RopeShooter: { zh: "绳枪", short: "绳枪", cat: "tool" },
  RopeShooterAnti: { zh: "反重力绳枪", short: "反绳枪", cat: "tool" },
  RopeSpool: { zh: "绳索卷", short: "绳索", cat: "tool" },
  "Anti-Rope Spool": { zh: "反重力绳卷", short: "反绳", cat: "tool" },
  ChainShooter: { zh: "锁链枪", short: "链枪", cat: "tool" },
  ClimbingSpike: { zh: "岩钉", short: "岩钉", cat: "tool" },
  ClimbingChalk: { zh: "防滑粉", short: "防滑", cat: "tool" },
  RescueHook: { zh: "救援钩", short: "抓钩", cat: "tool" },
  RescueHook_Infinite: { zh: "无限救援钩", short: "抓钩∞", cat: "relic" },
  ShelfShroom: { zh: "踏板菇", short: "踏板", cat: "tool" },
  BounceShroom: { zh: "弹跳菇", short: "弹跳", cat: "tool" },
  CloudFungus: { zh: "云菌", short: "云菌", cat: "tool" },
  MagicBean: { zh: "魔豆", short: "魔豆", cat: "tool" },
  ScoutCannonItem: { zh: "侦察加农炮", short: "加农炮", cat: "tool" },
  Jetpack: { zh: "喷气背包", short: "喷气", cat: "tool" },
  Rocketpack: { zh: "火箭背包", short: "火箭", cat: "tool" },
  Glider: { zh: "滑翔翼", short: "滑翔", cat: "tool" },
  Parachute: { zh: "降落伞", short: "伞包", cat: "tool" },
  Parasol: { zh: "遮阳伞", short: "阳伞", cat: "tool" },
  Balloon: { zh: "气球", short: "气球", cat: "tool" },
  BalloonBunch: { zh: "气球束", short: "气球束", cat: "tool" },
  Backpack: { zh: "背包", short: "背包", cat: "util" },
  Fannypack: { zh: "腰包", short: "腰包", cat: "util" },
  Lollipop: { zh: "大棒棒糖", short: "棒棒糖", cat: "food" },
  "Energy Drink": { zh: "能量饮料", short: "红牛", cat: "food" },
  "Sports Drink": { zh: "运动饮料", short: "运饮", cat: "food" },
  "Airplane Food": { zh: "飞机餐", short: "飞机餐", cat: "food" },
  "Granola Bar": { zh: "能量棒", short: "能量棒", cat: "food" },
  TrailMix: { zh: "什锦干果", short: "干果", cat: "food" },
  ScoutCookies: { zh: "童子军饼干", short: "饼干", cat: "food" },
  Marshmallow: { zh: "棉花糖", short: "棉花糖", cat: "food" },
  FortifiedMilk: { zh: "强化牛奶", short: "牛奶", cat: "food" },
  Bandages: { zh: "绷带", short: "绷带", cat: "med" },
  FirstAidKit: { zh: "急救箱", short: "急救箱", cat: "med" },
  Antidote: { zh: "解毒剂", short: "解毒", cat: "med" },
  "Cure-All": { zh: "万能药", short: "万能药", cat: "med" },
  "Heat Pack": { zh: "暖宝宝", short: "暖包", cat: "med" },
  AloeVera: { zh: "芦荟", short: "芦荟", cat: "med" },
  Sunscreen: { zh: "防晒霜", short: "防晒", cat: "med" },
  MedicinalRoot: { zh: "药根", short: "药根", cat: "med" },
  HealingPuffShroom: { zh: "治疗孢菇", short: "治菇", cat: "med" },
  Amulet_InfiniteStamina: { zh: "无限体力护符", short: "蓝宝石", cat: "relic" },
  Amulet_SuperJump: { zh: "超级跳护符", short: "黄宝石", cat: "relic" },
  Amulet_Healing: { zh: "治疗护符", short: "红宝石", cat: "relic" },
  Amulet_Clone: { zh: "克隆护符", short: "绿宝石", cat: "relic" },
  "Strange Gem": { zh: "奇异宝石", short: "宝石", cat: "relic" },
  AncientIdol: { zh: "远古神像", short: "神像", cat: "relic" },
  ScoutEffigy: { zh: "复活人偶", short: "人偶", cat: "relic" },
  "Cursed Skull": { zh: "诅咒头骨", short: "头骨", cat: "relic" },
  BookOfBones: { zh: "白骨之书", short: "骨书", cat: "relic" },
  PandorasBox: { zh: "潘多拉魔盒", short: "魔盒", cat: "relic" },
  RitualDagger: { zh: "仪式匕首", short: "匕首", cat: "relic" },
  Bugle_Magic: { zh: "魔法号角", short: "魔号", cat: "relic" },
  Lantern_Faerie: { zh: "妖精提灯", short: "妖灯", cat: "relic" },
  WarpFungus: { zh: "折跃菇", short: "折跃", cat: "relic" },
  "Warp Compass": { zh: "折跃罗盘", short: "折跃盘", cat: "relic" },
  Flare: { zh: "信号弹", short: "信号弹", cat: "util" },
  Lantern: { zh: "提灯", short: "提灯", cat: "util" },
  Torch: { zh: "火把", short: "火把", cat: "util" },
  Compass: { zh: "指南针", short: "罗盘", cat: "util" },
  "Pirate Compass": { zh: "海盗罗盘", short: "海盗盘", cat: "util" },
  Binoculars: { zh: "望远镜", short: "望远镜", cat: "util" },
  PortableStovetopItem: { zh: "便携炉灶", short: "炉灶", cat: "util" },
  Flag_Plantable_Checkpoint: { zh: "存档旗", short: "旗帜", cat: "util" },
  Dynamite: { zh: "炸药", short: "炸药", cat: "util" },
  Bugle: { zh: "号角", short: "号角", cat: "util" },
  BingBong: { zh: "BingBong", short: "BB", cat: "util" }
};

// 按需探测 WebP 雪碧图图集 (website/assets/items/atlas.json + sprite.webp)
// 未放入雪碧图前静默回退为中文短名+分类色块，放入后零改代码自动切换为原版图标
let atlasState = "idle"; // idle | loading | ready | missing
let atlasData = null;
const atlasListeners = new Set();

export function getItemAtlasState() {
  return atlasState;
}

export function ensureItemAtlas(onReady) {
  if (typeof onReady === "function") {
    if (atlasState === "ready") {
      onReady(atlasData);
      return;
    }
    if (atlasState !== "missing") atlasListeners.add(onReady);
  }
  if (atlasState !== "idle") return;
  atlasState = "loading";

  fetch("./assets/items/atlas.json", { headers: { Accept: "application/json" } })
    .then((resp) => (resp.ok ? resp.json() : null))
    .then((data) => {
      if (data && data.sprite && data.tile > 0 && (data.byId || data.byKey)) {
        atlasData = data;
        atlasState = "ready";
        for (const fn of atlasListeners) {
          try { fn(atlasData); } catch {}
        }
      } else {
        atlasState = "missing";
      }
      atlasListeners.clear();
    })
    .catch(() => {
      atlasState = "missing";
      atlasListeners.clear();
    });
}

function inferCategory(key) {
  const lower = key.toLowerCase();
  if (lower.includes("berry") || lower.includes("mushroom") || lower.includes("coconut")
    || lower.includes("egg") || lower.includes("honey") || lower.includes("cookie")
    || lower.includes("milk") || lower.includes("drink") || lower.includes("food")
    || lower.includes("glizzy") || lower.includes("frog")) {
    return "food";
  }
  if (lower.includes("amulet") || lower.includes("gem") || lower.includes("idol")
    || lower.includes("skull") || lower.includes("effigy") || lower.includes("magic")) {
    return "relic";
  }
  if (lower.includes("rope") || lower.includes("hook") || lower.includes("spike")
    || lower.includes("chain") || lower.includes("balloon") || lower.includes("glider")
    || lower.includes("jetpack") || lower.includes("shroom")) {
    return "tool";
  }
  if (lower.includes("heal") || lower.includes("aid") || lower.includes("bandage")
    || lower.includes("antidote") || lower.includes("cure") || lower.includes("aloe")) {
    return "med";
  }
  return "util";
}

function compactFallbackLabel(rawKey) {
  const cleaned = String(rawKey || "")
    .replace(/^Item_/i, "")
    .replace(/_?Variant$/i, "")
    .replace(/[_-]+/g, " ")
    .trim();
  if (!cleaned) return "?";
  const words = cleaned.split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 4);
  return words.map((w) => w[0]).join("").toUpperCase().slice(0, 4);
}

export function resolveItemMeta(slot) {
  if (!slot || typeof slot !== "object") return null;
  const key = String(slot.k || "").trim();
  const hasId = slot.id !== undefined && slot.id !== null && Number.isInteger(Number(slot.id)) && Number(slot.id) >= 0;
  const id = hasId ? Number(slot.id) : -1;
  if (!key && !hasId) return null;

  const known = ITEM_META[key] || null;
  let spriteEntry = null;
  if (atlasData) {
    if (key && atlasData.byKey && atlasData.byKey[key]) {
      spriteEntry = atlasData.byKey[key];
    } else if (hasId && atlasData.byId && atlasData.byId[String(id)]) {
      spriteEntry = atlasData.byId[String(id)];
    }
  }

  const zh = (spriteEntry && spriteEntry.zh) || (known && known.zh) || key.replace(/^Item_/i, "").replace(/_/g, " ");
  const short = (known && known.short) || (zh.length <= 3 ? zh : compactFallbackLabel(key));
  const cat = (known && known.cat) || inferCategory(key);

  return {
    id,
    key,
    zh,
    short,
    cat,
    uses: Number(slot.u) || 0,
    sprite: spriteEntry && atlasData ? {
      url: atlasData.sprite,
      x: Number(spriteEntry.x) || 0,
      y: Number(spriteEntry.y) || 0,
      tile: Number(atlasData.tile) || 48,
      width: Number(atlasData.width) || 0,
      height: Number(atlasData.height) || 0
    } : null
  };
}

export function renderItemSlotHtml(slot, { selected = false, mini = false } = {}) {
  const meta = resolveItemMeta(slot);
  const cls = `live-slot${selected ? " is-selected" : ""}${mini ? " is-mini" : ""}${meta ? ` cat-${meta.cat}` : " is-empty"}`;
  if (!meta) {
    return `<span class="${cls}" aria-label="空槽位"></span>`;
  }

  const tipSub = [
    meta.uses > 0 ? `剩余 ${meta.uses} 次` : "",
    selected ? "当前手持" : ""
  ].filter(Boolean).join(" · ");
  const usesHtml = meta.uses > 0 ? `<em class="live-slot-uses mono">${meta.uses}</em>` : "";

  if (meta.sprite) {
    const { url, x, y, tile, width, height } = meta.sprite;
    const size = mini ? 24 : 28;
    const scale = size / tile;
    const bgW = width > 0 ? `${(width * scale).toFixed(1)}px` : "auto";
    const bgH = height > 0 ? `${(height * scale).toFixed(1)}px` : "auto";
    const bgX = `${(-x * scale).toFixed(1)}px`;
    const bgY = `${(-y * scale).toFixed(1)}px`;
    const style = `background-image:url('${esc(url)}');background-size:${bgW} ${bgH};background-position:${bgX} ${bgY}`;
    return `<span class="${cls} has-sprite" data-tip="${esc(meta.zh)}"${tipSub ? ` data-tip-sub="${esc(tipSub)}"` : ""}><i class="live-slot-sprite" style="${style}" aria-hidden="true"></i>${usesHtml}</span>`;
  }

  return `<span class="${cls}" data-tip="${esc(meta.zh)}"${tipSub ? ` data-tip-sub="${esc(tipSub)}"` : ""}><span class="live-slot-text">${esc(meta.short)}</span>${usesHtml}</span>`;
}
