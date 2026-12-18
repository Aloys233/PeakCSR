const PRODUCTION_HOST = "pcsr.dbjd.cafenya.top";
const REMOTE_API = `https://${PRODUCTION_HOST}/api`;
const USE_LOCAL_API = location.hostname === PRODUCTION_HOST || new URLSearchParams(location.search).get("localApi") === "1";
const API_BASE = USE_LOCAL_API ? "/api" : REMOTE_API;
const TIMEOUT_MS = 12000;
const DEFAULT_TTL_MS = 20000;
const MAX_CACHE_ENTRIES = 60;

const responseCache = new Map();
const inflightRequests = new Map();

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function clearApiCache(prefix = "") {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) responseCache.delete(key);
  }
}

function writeCache(path, data, ttlMs) {
  if (ttlMs <= 0) return;
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(path, { data, expiresAt: Date.now() + ttlMs });
}

export async function api(path, options = {}) {
  if (!path.startsWith("/")) throw new ApiError("接口路径无效");
  const { force = false, ttlMs = DEFAULT_TTL_MS, signal = null } = options;

  if (!force && ttlMs > 0) {
    const cached = responseCache.get(path);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    if (cached) responseCache.delete(path);
  }

  if (!force && !signal && inflightRequests.has(path)) {
    return inflightRequests.get(path);
  }

  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);

  const request = (async () => {
    try {
      const response = await fetch(API_BASE + path, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store"
      });
      if (!response.ok) throw new ApiError(`云端返回 ${response.status}`, response.status);
      const data = await response.json();
      if (!data || data.ok === false) throw new ApiError(data?.error || "云端暂时无法返回数据");
      writeCache(path, data, ttlMs);
      return data;
    } catch (error) {
      if (error?.name === "AbortError") {
        if (timedOut) throw new ApiError("连接云端超时，请检查网络后重试");
        throw error;
      }
      if (error instanceof ApiError) throw error;
      throw new ApiError("暂时无法连接天梯云端，请稍后重试");
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onExternalAbort);
    }
  })();

  if (!force && !signal) {
    inflightRequests.set(path, request);
    request.finally(() => {
      if (inflightRequests.get(path) === request) inflightRequests.delete(path);
    });
  }

  return request;
}
