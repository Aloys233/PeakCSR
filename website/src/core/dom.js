import { displayName } from "./game.js";

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

const paths = {
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  timer: '<path d="M9 2h6M12 2v3M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z"/><path d="m12 13 3-3"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  flag: '<path d="M5 21V4M5 5h11l-2 4 2 4H5"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5v1"/>',
  chart: '<path d="M4 19V5M4 19h17M7 15l4-5 3 3 5-7"/>',
  retry: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 8a7 7 0 0 1 11.4-2L20 8M4 16l2.5 2a7 7 0 0 0 11.4-2"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4a3 3 0 0 0 3 3M17 6h3a3 3 0 0 1-3 3M12 14v4M8 21h8M9 18h6"/>',
  speed: '<path d="M12 20a8 8 0 1 1 8-8"/><path d="M12 12l4-3M4 20h6"/><circle cx="12" cy="12" r="1"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  crown: '<path d="m3 8 4 4 5-7 5 7 4-4-2 11H5L3 8Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2V5Z"/><path d="M8 7h6M8 11h6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 4v4h4M12 8v5l3 2"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15M15 6v15"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  star: '<path d="m12 2 2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2Z"/>',
  void: '<circle cx="12" cy="12" r="9"/><path d="m8.5 8.5 7 7"/>'
};

export function icon(name, className = "icon") {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.arrow}</svg>`;
}

export function emptyState(title, description, action = "") {
  return `<div class="empty-state">
    <svg viewBox="0 0 110 78" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="83" cy="14" r="7" opacity=".45"/><path d="M5 54 28 22l15 23 9-14 25 23H5Z" opacity=".45"/><path d="m19 35 9-13 9 14-9-5-9 4Z" opacity=".45"/><path d="M8 65h94" stroke-dasharray="3 6" opacity=".5"/>
      <path class="empty-flame" d="M55 62c-9 0-14-5-13-12 1-6 6-8 7-15 5 4 5 8 6 10 3-4 5-8 4-13 7 6 11 12 10 19-1 7-6 11-14 11Z"/>
      <path class="empty-logs" d="m38 66 34-8m-34 0 34 8" stroke-width="3"/>
    </svg>
    <h3>${esc(title)}</h3><p>${esc(description)}</p>${action}
  </div>`;
}

export function playerName(player) {
  return displayName(player);
}

// 国旗小图标; 非法国家码或资源缺失时由全局 error 监听静默隐藏
export function flag(country) {
  const code = String(country || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return `<span class="flag" data-tip="国家/地区 · ${code}"><img src="./assets/flags/${code.toLowerCase()}.png" alt="" width="18" height="12" loading="lazy" decoding="async" data-flag-img></span>`;
}

export function tag(text, className = "") {
  return `<span class="tag ${className}">${esc(text)}</span>`;
}

export function playstyleTag(playstyle) {
  if (Number(playstyle) !== 1) return "";
  return `<span class="tag tag-pure">纯体术</span>`;
}
