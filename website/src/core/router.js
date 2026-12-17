export function parseRoute(hash = location.hash) {
  const raw = hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
  return { path: "/" + parts.join("/"), parts, params: new URLSearchParams(query) };
}

export function buildHash(path, params = {}) {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `#${cleanPath}?${query}` : `#${cleanPath}`;
}

export function replaceRouteQuery(path, params = {}) {
  const nextHash = buildHash(path, params);
  if (location.hash === nextHash) return;
  try {
    history.replaceState(null, "", nextHash);
  } catch {
    location.hash = nextHash;
  }
}

export function startRouter(handler) {
  window.addEventListener("hashchange", handler);
  handler();
}
