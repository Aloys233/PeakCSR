const STORAGE_KEY = "pcsr-theme";
const THEME_COLORS = {
  dark: "#040817",
  light: "#f2f5fa"
};

function readStoredTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null;
  }
}

function writeStoredTheme(theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // 隐私模式或存储受限时静默忽略
  }
}

function systemTheme() {
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function currentTheme() {
  const active = document.documentElement.dataset.theme;
  if (active === "light" || active === "dark") return active;
  return readStoredTheme() || systemTheme();
}

function syncButton(button, theme) {
  if (!button) return;
  const isLight = theme === "light";
  const label = button.querySelector(".theme-toggle-label");
  if (label) label.textContent = isLight ? "深色" : "浅色";
  button.setAttribute("aria-pressed", String(isLight));
  button.setAttribute("aria-label", isLight ? "切换到深色模式" : "切换到浅色模式");
  button.setAttribute("data-tip", isLight ? "切换到深色模式" : "切换到浅色模式");
  button.removeAttribute("title");
}

export function applyTheme(theme, { persist = false, button = null } = {}) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLORS[next]);
  if (persist) writeStoredTheme(next);
  syncButton(button || document.getElementById("theme-toggle"), next);
  window.dispatchEvent(new CustomEvent("pcsr-theme-change", { detail: { theme: next } }));
  return next;
}

export function mountThemeToggle(button) {
  applyTheme(currentTheme(), { persist: false, button });
  if (!button) return;

  button.addEventListener("click", () => {
    const next = currentTheme() === "light" ? "dark" : "light";
    applyTheme(next, { persist: true, button });
  });

  if (window.matchMedia) {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const onSystemChange = (event) => {
      if (readStoredTheme()) return;
      applyTheme(event.matches ? "light" : "dark", { persist: false, button });
    };
    if (typeof media.addEventListener === "function") media.addEventListener("change", onSystemChange);
    else if (typeof media.addListener === "function") media.addListener(onSystemChange);
  }
}
