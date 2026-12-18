using System;
using System.Collections.Generic;

namespace PeakCSR
{
    // 战报数据组装 (从云端历史行 / 分段 DTO 还原 CsrPostMatchData)
    // 纯数据映射, 不涉及 UI
    public static class PostMatchReportBuilder
    {
        // 用云端 history 行的权威 ELO 覆盖战报里的本地乐观值
        public static void ApplyCloudEloVerdict(CsrPostMatchData data, CsrHistoryEntry h)
        {
            if (data == null || h == null) return;
            // 云端没有有效分数时保留归档原值, 不要凭空写成 0
            if (h.EloAfter <= 0) return;
            data.OldElo = h.EloBefore;
            data.NewElo = h.EloAfter;
            data.TotalDelta = h.Delta;
        }

        // 用历史行拼出基础战报 (无分段): 这是"云端也没存分段"时的最终降级
        public static CsrPostMatchData BuildReportFromHistory(CsrHistoryEntry h)
        {
            return new CsrPostMatchData
            {
                IWon = h.Won,
                IsVoid = h.IsVoid,
                OpponentName = h.OpponentName,
                InviteCode = h.InviteCode,
                LevelIndex = h.LevelIndex,
                BiomeLabel = h.BiomeLabel,
                Seed = h.Seed,
                SeedType = h.SeedType,
                Ascent = h.Ascent,
                Format = (PcsrRuleFormat)h.Format,
                Playstyle = Playstyles.FromInt(h.Playstyle),
                OldElo = h.EloBefore,
                NewElo = h.EloAfter,
                TotalDelta = h.Delta,
                // 云端只存了总变动与胜者完赛用时, 明细项由本地归档补;
                // 这里不带进度就无法声称登顶, 因此不当成有效成绩
                SelfSummited = h.Won && h.DurationMs > 0 && h.MyProgress >= 0.999f,
                MyTotalMs = h.Won || h.IsVoid ? h.DurationMs : 0L,
                MyProgress = h.MyProgress,
                OppProgress = h.OppProgress
            };
        }

        // 用分段段名回推路线签名覆盖旧战报的群系标签 (3.2.0 地图变体会让旧标签失真)
        public static void ApplyRouteSignatureFromSplits(CsrPostMatchData data)
        {
            if (data == null || data.Splits == null || data.Splits.Count == 0) return;
            List<string> keys = new List<string>(data.Splits.Count);
            for (int i = 0; i < data.Splits.Count; i++)
            {
                CsrSplitRow row = data.Splits[i];
                if (row != null && !string.IsNullOrEmpty(row.Key)) keys.Add(row.Key);
            }
            string sig = PcsrBiomes.SignatureFromKeys(keys);
            if (sig.Length >= 4 && sig.IndexOf('X') < 0) data.BiomeLabel = sig;
        }

        // 把云端分段套到战报上; 段名真值就是群系英文名, 无需额外映射
        public static void ApplyCloudSplits(CsrPostMatchData data, List<CloudSplitDto> mine, List<CloudSplitDto> theirs)
        {
            if (data == null || mine == null) return;
            data.Splits.Clear();

            // 对手单段耗时先按"对手自己的顺序"算好
            long oppPrev = 0L;
            Dictionary<string, long> oppSegByKey = new Dictionary<string, long>(StringComparer.Ordinal);
            if (theirs != null)
            {
                for (int k = 0; k < theirs.Count; k++)
                {
                    CloudSplitDto o = theirs[k];
                    if (o == null || string.IsNullOrEmpty(o.Key)) continue;
                    long oseg = o.CumMs - oppPrev;
                    // 同段重复出现时保留先到的那个 (云端已按顺序存)
                    if (!oppSegByKey.ContainsKey(o.Key)) oppSegByKey[o.Key] = oseg > 0 ? oseg : 0L;
                    oppPrev = o.CumMs;
                }
            }

            long myPrev = 0L;
            for (int i = 0; i < mine.Count; i++)
            {
                CloudSplitDto m = mine[i];
                if (m == null) continue;
                CsrSplitRow row = new CsrSplitRow
                {
                    Key = m.Key ?? "",
                    Label = BiomeSegmenter.LocalizeKey(m.Key),
                    MyMs = m.CumMs,
                    MyEstimated = m.Estimated,
                    MyReached = m.Reached,
                    IsFinal = i == mine.Count - 1
                };
                long seg = m.CumMs - myPrev;
                row.MySegMs = seg > 0 ? seg : 0L;
                myPrev = m.CumMs;

                // 对手分段按段名对齐
                if (theirs != null)
                {
                    for (int k = 0; k < theirs.Count; k++)
                    {
                        CloudSplitDto o = theirs[k];
                        if (o == null || !string.Equals(o.Key, m.Key, StringComparison.Ordinal)) continue;
                        row.OppMs = o.CumMs;
                        row.OppEstimated = o.Estimated;
                        row.OppReached = o.Reached;
                        long oseg;
                        if (oppSegByKey.TryGetValue(o.Key, out oseg)) row.OppSegMs = oseg;
                        break;
                    }
                }
                data.Splits.Add(row);
            }
            ApplyRouteSignatureFromSplits(data);
        }
    }
}
