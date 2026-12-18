// 天阶难度胶囊系统（--gc / --gi / --gt 色卡 + 天阶6/7 金属扫光 + 天阶8 星空闪烁）
import { esc } from "./dom.js";
import { ascentName } from "./game.js";

export function gradeClass(ascent) {
  const n = Number(ascent);
  if (!Number.isFinite(n)) return "g-peak";
  if (n <= -1) return "g-tender";
  if (n === 0) return "g-peak";
  if (n >= 1 && n <= 7) return `g-a${Math.floor(n)}`;
  if (n === 8) return "g-sky";
  return "g-custom";
}

// 行内展示用天阶胶囊（如战报信息、规则页、在线分布、玩家档案）
export function gradePill(ascent, { label = "", compact = false, extraClass = "", tip = "" } = {}) {
  const cls = gradeClass(ascent);
  const text = label || ascentName(ascent);
  const sizeCls = compact ? " is-compact" : "";
  const extra = extraClass ? ` ${extraClass}` : "";
  const tipAttr = tip ? ` data-tip="${esc(tip)}"` : "";
  return `<span class="grade-pill ${cls}${sizeCls}${extra}"${tipAttr}><span class="grade-label">${esc(text)}</span></span>`;
}

// 筛选栏用天阶胶囊按钮（未选中主色描边 + 文字，选中填底/金属/星空渐变）
export function gradeChipButton(ascent, { label = "", pressed = false, attrs = "", small = "" } = {}) {
  const cls = gradeClass(ascent);
  const text = label || ascentName(ascent);
  const suffix = small !== "" ? `<small>${esc(small)}</small>` : "";
  return `<button type="button" class="gchip ${cls}${pressed ? " selected" : ""}" aria-pressed="${pressed}" ${attrs}><span class="grade-label">${esc(text)}${suffix}</span></button>`;
}

// 为天阶 8 (.g-sky) 注入 6 颗闪烁星点（2px #f2f7ff，2.2~4.8s 周期，每轮跳到新位置）
function placeStar(star) {
  const x = 6 + Math.random() * 88;
  const y = 14 + Math.random() * 72;
  star.style.left = `${x.toFixed(1)}%`;
  star.style.top = `${y.toFixed(1)}%`;
}

function populateStars(el) {
  if (!el || el.dataset.starsMounted === "1") return;
  el.dataset.starsMounted = "1";
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 6; i += 1) {
    const dot = document.createElement("i");
    dot.className = "twinkle";
    dot.setAttribute("aria-hidden", "true");
    placeStar(dot);
    const dur = (2.2 + Math.random() * 2.6).toFixed(2);
    const delay = (-Math.random() * 4.2).toFixed(2);
    dot.style.animationDuration = `${dur}s`;
    dot.style.animationDelay = `${delay}s`;
    dot.addEventListener("animationiteration", () => placeStar(dot));
    frag.appendChild(dot);
  }
  el.appendChild(frag);
}

export function mountGradeStars(root = document) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  root.querySelectorAll(".grade-pill.g-sky, button.gchip.g-sky").forEach(populateStars);
}
