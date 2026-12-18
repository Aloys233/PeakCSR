// 实时对局 SSE 订阅客户端 (0 延迟接收 Go 服务推送 + 切后台断连 + 防挂机休眠)

const PRODUCTION_HOST = "pcsr.dbjd.cafenya.top";
const USE_LOCAL_API = location.hostname === PRODUCTION_HOST || new URLSearchParams(location.search).get("localApi") === "1";
const LIVE_STREAM_URL = USE_LOCAL_API
  ? "/api/live/stream"
  : `https://${PRODUCTION_HOST}/api/live/stream`;

const HIDDEN_DISCONNECT_MS = 30_000;
const IDLE_SLEEP_MS = 20 * 60 * 1000;
const RECONNECT_STEPS_MS = [4000, 8000, 15000, 30000];

export function createLiveMatchStream({ onStateChange } = {}) {
  const matches = new Map();
  let source = null;
  let status = "connecting"; // connecting | live | paused | offline
  let pauseReason = "";
  let serverClockOffsetMs = 0;
  let lastEventAt = 0;
  let reconnectTimer = null;
  let hiddenTimer = null;
  let idleTimer = null;
  let failureCount = 0;
  let destroyed = false;

  const emit = () => {
    if (destroyed || typeof onStateChange !== "function") return;
    onStateChange({
      status,
      pauseReason,
      matches: getSortedMatches(),
      serverClockOffsetMs,
      lastEventAt
    });
  };

  const getSortedMatches = () => {
    const list = Array.from(matches.values());
    list.sort((a, b) => {
      const fa = a.state === "finished";
      const fb = b.state === "finished";
      if (fa !== fb) return fa ? 1 : -1;
      const maxElo = (m) => Math.max(0, ...(Array.isArray(m.players) ? m.players.map((p) => Number(p?.elo) || 0) : [0]));
      const ea = maxElo(a);
      const eb = maxElo(b);
      if (ea !== eb) return eb - ea;
      return (Number(b.startedAt) || 0) - (Number(a.startedAt) || 0);
    });
    return list;
  };

  const updateOffset = (serverNow) => {
    const ts = Number(serverNow);
    if (Number.isFinite(ts) && ts > 0) {
      serverClockOffsetMs = ts - Date.now();
      lastEventAt = Date.now();
    }
  };

  const closeSource = () => {
    if (source) {
      try { source.close(); } catch {}
      source = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (destroyed || status === "paused") return;
    if (reconnectTimer) return;
    const wait = RECONNECT_STEPS_MS[Math.min(failureCount, RECONNECT_STEPS_MS.length - 1)];
    failureCount += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!destroyed && status !== "paused" && !document.hidden) {
        connect();
      }
    }, wait);
  };

  const connect = () => {
    if (destroyed) return;
    if (typeof EventSource === "undefined") {
      status = "offline";
      pauseReason = "当前浏览器不支持实时流 (SSE)";
      emit();
      return;
    }
    closeSource();
    status = "connecting";
    pauseReason = "";
    emit();

    try {
      const es = new EventSource(LIVE_STREAM_URL);
      source = es;

      es.addEventListener("snapshot", (event) => {
        if (source !== es || destroyed) return;
        try {
          const payload = JSON.parse(event.data);
          matches.clear();
          for (const item of Array.isArray(payload.matches) ? payload.matches : []) {
            if (item && item.id) matches.set(item.id, item);
          }
          updateOffset(payload.serverNow);
          failureCount = 0;
          status = "live";
          pauseReason = "";
          emit();
        } catch {}
      });

      es.addEventListener("upsert", (event) => {
        if (source !== es || destroyed) return;
        try {
          const payload = JSON.parse(event.data);
          for (const item of Array.isArray(payload.matches) ? payload.matches : []) {
            if (item && item.id) matches.set(item.id, item);
          }
          updateOffset(payload.serverNow);
          failureCount = 0;
          status = "live";
          emit();
        } catch {}
      });

      es.addEventListener("remove", (event) => {
        if (source !== es || destroyed) return;
        try {
          const payload = JSON.parse(event.data);
          for (const id of Array.isArray(payload.ids) ? payload.ids : []) {
            matches.delete(id);
          }
          updateOffset(payload.serverNow);
          emit();
        } catch {}
      });

      es.onerror = () => {
        if (source !== es || destroyed) return;
        // 主动关掉浏览器默认快速重试，改用可控指数退避，防止 VPS 短暂重载时重连风暴
        closeSource();
        status = "offline";
        pauseReason = "正在尝试重连实时流…";
        emit();
        scheduleReconnect();
      };
    } catch {
      status = "offline";
      pauseReason = "实时流连接失败";
      emit();
      scheduleReconnect();
    }
  };

  const pause = (reason) => {
    if (destroyed) return;
    closeSource();
    status = "paused";
    pauseReason = reason || "已暂停实时连接";
    emit();
  };

  const resume = () => {
    if (destroyed) return;
    failureCount = 0;
    resetIdleTimer();
    connect();
  };

  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    if (destroyed) return;
    idleTimer = setTimeout(() => {
      if (!destroyed && status !== "paused") {
        pause("页面已静置 20 分钟，自动暂停实时流以节省流量");
      }
    }, IDLE_SLEEP_MS);
  };

  const onVisibilityChange = () => {
    if (destroyed) return;
    if (document.hidden) {
      if (!hiddenTimer) {
        hiddenTimer = setTimeout(() => {
          hiddenTimer = null;
          if (!destroyed && document.hidden && status !== "paused") {
            pause("标签页已切到后台，回到页面后自动恢复");
          }
        }, HIDDEN_DISCONNECT_MS);
      }
    } else {
      if (hiddenTimer) {
        clearTimeout(hiddenTimer);
        hiddenTimer = null;
      }
      if (status === "paused" || status === "offline") {
        resume();
      } else {
        resetIdleTimer();
      }
    }
  };

  const onUserActivity = () => {
    if (destroyed || status === "paused") return;
    resetIdleTimer();
  };

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pointerdown", onUserActivity, { passive: true });
  window.addEventListener("keydown", onUserActivity, { passive: true });
  window.addEventListener("scroll", onUserActivity, { passive: true });

  resetIdleTimer();
  connect();

  return {
    resume,
    getServerNow: () => Date.now() + serverClockOffsetMs,
    destroy() {
      destroyed = true;
      closeSource();
      if (hiddenTimer) clearTimeout(hiddenTimer);
      if (idleTimer) clearTimeout(idleTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pointerdown", onUserActivity);
      window.removeEventListener("keydown", onUserActivity);
      window.removeEventListener("scroll", onUserActivity);
    }
  };
}
