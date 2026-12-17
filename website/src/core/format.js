export function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function integer(value, fallback = 0) {
  return Math.round(number(value, fallback));
}

export function timeAgo(timestamp) {
  const ts = number(timestamp);
  if (!ts) return "时间未记录";
  const diff = Date.now() - ts;
  if (diff < 60000) return "刚刚";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return new Date(ts).toLocaleDateString("zh-CN", { year: "numeric", month: "short", day: "numeric" });
}

export function fullTime(timestamp) {
  const ts = number(timestamp);
  if (!ts) return "时间未记录";
  return new Date(ts).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function dateTime(timestamp) {
  const ts = number(timestamp);
  if (!ts) return "时间未记录";
  return new Date(ts).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

export function duration(milliseconds) {
  const ms = number(milliseconds);
  if (ms <= 0) return "时长未记录";
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes >= 60) return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
  return `${minutes} 分 ${String(rest).padStart(2, "0")} 秒`;
}

// 与客户端 CsrFormat.FormatClockMs 同口径: mm:ss.fff / h:mm:ss.fff
export function clockMs(milliseconds) {
  const raw = number(milliseconds);
  if (raw <= 0) return "--:--.---";
  const total = Math.round(raw);
  const hours = Math.floor(total / 3600000);
  const minutes = Math.floor(total / 60000) % 60;
  const seconds = Math.floor(total / 1000) % 60;
  const millis = total % 1000;
  const pad = (value, length = 2) => String(value).padStart(length, "0");
  const core = `${pad(minutes)}:${pad(seconds)}.${pad(millis, 3)}`;
  return hours > 0 ? `${hours}:${core}` : core;
}

export function delta(value) {
  const amount = integer(value);
  if (amount > 0) return `+${amount}`;
  if (amount < 0) return `−${Math.abs(amount)}`;
  return "±0";
}

export function percent(value) {
  return `${Math.round(Math.min(1, Math.max(0, number(value))) * 100)}%`;
}

// 与客户端 PlayerRecord.WinRatePercent 一致: 仅计胜负, 不计平局/作废
export function winRate(player) {
  const wins = integer(player?.wins);
  const losses = integer(player?.losses);
  const total = wins + losses;
  return total > 0 ? Math.round((wins / total) * 100) : 0;
}

export function modeWinRate(wins, losses) {
  const w = integer(wins);
  const l = integer(losses);
  const total = w + l;
  return total > 0 ? Math.round((w / total) * 100) : 0;
}

export function record(player) {
  const draws = integer(player?.draws);
  return `${integer(player?.wins)} 胜 ${integer(player?.losses)} 负${draws ? ` ${draws} 平` : ""}`;
}

export function streak(value) {
  const count = integer(value);
  if (count > 0) return { text: `${count} 连胜`, className: "streak-pos", icon: "▲" };
  if (count < 0) return { text: `${Math.abs(count)} 连败`, className: "streak-neg", icon: "▼" };
  return { text: "状态平稳", className: "muted", icon: "•" };
}

export function snapshotTime(timestamp) {
  const ts = number(timestamp);
  if (!ts) return "未刷新";
  return new Date(ts).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
