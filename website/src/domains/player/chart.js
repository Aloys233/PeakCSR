import { delta, fullTime, integer } from "../../core/format.js";
import { esc } from "../../core/dom.js";
import { mountLineChart } from "../../core/chart.js";

export function mountEloChart(canvas, history) {
  const points = history
    .filter((entry) => !entry.isVoid && Number(entry.eloAfter) > 0 && Number(entry.settledAt) > 0)
    .map((entry) => ({
      elo: integer(entry.eloAfter),
      change: integer(entry.delta),
      opponent: String(entry.opponentName || "").trim(),
      settledAt: Number(entry.settledAt) || 0
    }))
    .sort((a, b) => a.settledAt - b.settledAt);
  if (!canvas || !points.length) return () => {};

  return mountLineChart(canvas, {
    rawPoints: points,
    strokeVar: "--accent-hi",
    fillTopVar: "--chart-elo-fill-top",
    fillBottomVar: "--chart-elo-fill-bottom",
    fallbackFillTop: "rgba(255,122,15,.25)",
    fallbackFillBottom: "rgba(255,122,15,0)",
    padLeftNarrow: 42,
    padLeftWide: 50,
    initialAriaLabel: `ELO 历史曲线，共 ${points.length} 场计分对局。使用左右方向键查看每一场。`,
    computeDomain(series) {
      const values = series.map((p) => p.elo);
      const rawMin = Math.min(...values);
      const rawMax = Math.max(...values);
      const margin = Math.max(20, Math.round((rawMax - rawMin) * 0.18));
      const min = Math.floor((rawMin - margin) / 10) * 10;
      const max = Math.ceil((rawMax + margin) / 10) * 10 || min + 100;
      return { min, max };
    },
    getValue(point) {
      return point.elo;
    },
    formatTooltip(point) {
      const opp = point.opponent ? `vs ${esc(point.opponent)} · ` : "";
      return `<strong>${point.elo} ELO (${esc(delta(point.change))})</strong><span>${opp}${esc(fullTime(point.settledAt))}</span>`;
    },
    formatAriaLabel(point, index) {
      const opp = point.opponent ? `对手 ${point.opponent}，` : "";
      return `第 ${index + 1} 场，${opp}结算 ELO ${point.elo}（${delta(point.change)}），${fullTime(point.settledAt)}。使用左右方向键查看其他对局。`;
    }
  });
}
