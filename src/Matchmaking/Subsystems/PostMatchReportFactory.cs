using System;
using System.Collections.Generic;
using RankedPeak.Services;
using UnityEngine;

namespace PeakCSR
{
    // 战报快照工厂: 纯数据组装, 不触碰 UI 与网络
    public static class PostMatchReportFactory
    {
        // 战报快照 -> 云端分段落库格式
        // 只保留精确记录且已到达的段; 估算段精度不足, 回看时会误导
        public static List<CloudSplitDto> BuildSplitPayload(CsrPostMatchData data)
        {
            if (data == null || data.Splits == null || data.Splits.Count == 0) return null;
            List<CloudSplitDto> list = new List<CloudSplitDto>();
            for (int i = 0; i < data.Splits.Count; i++)
            {
                CsrSplitRow row = data.Splits[i];
                if (row == null || !row.MyReached) continue;
                if (row.MyMs <= 0) continue;
                list.Add(new CloudSplitDto
                {
                    Key = row.Key ?? "",
                    SegMs = row.MySegMs,
                    CumMs = row.MyMs,
                    Estimated = row.MyEstimated,
                    Reached = true
                });
            }
            return list.Count > 0 ? list : null;
        }

        // 赛中观测到的对手分段 -> 云端兜底格式
        // 仅在对手本人未上报或分段缺失时由云端采纳, 防止单方结算/对手离线导致回看缺半边分段
        public static List<CloudSplitDto> BuildOppSplitPayload(CsrPostMatchData data)
        {
            if (data == null || data.Splits == null || data.Splits.Count == 0) return null;
            List<CloudSplitDto> list = new List<CloudSplitDto>();
            for (int i = 0; i < data.Splits.Count; i++)
            {
                CsrSplitRow row = data.Splits[i];
                if (row == null || !row.OppReached) continue;
                if (row.OppMs <= 0) continue;
                list.Add(new CloudSplitDto
                {
                    Key = row.Key ?? "",
                    SegMs = row.OppSegMs,
                    CumMs = row.OppMs,
                    Estimated = row.OppEstimated,
                    Reached = true
                });
            }
            return list.Count > 0 ? list : null;
        }

        // 本局真实锚点链各段代价权值 -> 云端展示格式
        // 取自赛中固化的 SegmentProgressPlan, 让网站门户按地图真实比例切分每段群系进度条
        public static int[] BuildSegmentWeights(SegmentProgressPlan plan)
        {
            if (plan == null || !plan.Valid || plan.Count <= 0 || plan.Bound == null || plan.Bound.Length < plan.Count + 1)
            {
                return null;
            }
            int[] weights = new int[plan.Count];
            for (int i = 0; i < plan.Count; i++)
            {
                int span = Mathf.RoundToInt(plan.Bound[i + 1] - plan.Bound[i]);
                if (span <= 0) return null;
                weights[i] = span;
            }
            return weights;
        }

        // 战报快照构建 (原 BuildPostMatchData 原样迁移)
        // 返回构建出的快照, 让调用方能直接用于上报, 避免回头读全局单例
        public static CsrPostMatchData BuildPostMatchData(IRankedPeakGateway gw, MatchSession session, bool iWon,
            string reason, SettlementDetail detail, bool wasPlacement, bool isVoid, bool selfSummited)
        {
            CsrPostMatchData data = new CsrPostMatchData
            {
                IWon = iWon,
                IsVoid = isVoid,
                // 只有真的登顶完赛才算有效成绩: PB 采集与云端 duration_ms 都依赖这一位
                SelfSummited = selfSummited,
                IsRatedMatch = session.IsRatedMatch,
                Reason = reason,
                OpponentName = session.OpponentName,
                OpponentElo = session.OpponentElo,
                InviteCode = session.InviteCode,
                LevelIndex = session.LevelIndex,
                Seed = session.Seed,
                SeedType = session.SeedType,
                Ascent = session.Ascent,
                // 冲刺局的群系归属要靠路线号反查, 随快照一起带走
                Route = session.Route,
                Format = session.Format,
                Playstyle = session.Playstyle,
                OldElo = detail.OldElo,
                NewElo = detail.NewElo,
                TotalDelta = detail.TotalDelta,
                BaseDelta = detail.BaseDelta,
                ProgressBonus = detail.ProgressBonus,
                // 本地这次真的算过三项修正, 回看时可以直接复用
                HasBreakdown = true,
                // 保底/上限钳制修正与保底下限: 战报明细行"保底/倍率修正"依赖这两项
                FloorAdjust = detail.FloorAdjust,
                MinWinDelta = detail.MinWinDelta,
                MyProgress = session.MyBestProgress,
                OppProgress = session.OppBestProgress,
                SelfEnteredNadir = session.SelfEnteredNadir,
                OppEnteredNadir = session.OppEnteredNadir,
                ModeMultiplier = detail.ModeMultiplier,
                IsPlacement = wasPlacement,
                OldTier = detail.OldTierFull,
                NewTier = detail.NewTierFull,
                AntiBoostNote = detail.AntiBoostNote,
                CreatedAt = Time.realtimeSinceStartup,
                CreatedAtMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
            };
            data.BiomeLabel = gw.GetBiomeLabel(session.LevelIndex) ?? "";

            // 分段数据: 本地走篝火事件, 对手走索引投影, 统一成"段名 + 累计用时"
            List<SplitEntry> mySplits = new List<SplitEntry>();
            List<SplitEntry> oppSplits = new List<SplitEntry>();
            session.RebuildSplits(mySplits, oppSplits);

            // RANKED 权威数据的总开关: 只有"我方确认完赛且本局未作废"才采纳
            //
            // selfSummited 是最终判据 (已含 iWon 与 SelfPeaked), 而 DNF/作废局必须
            // 一律不采纳: 那两种情况下 RANKED 的 LastRunRecord 可能是上一局的残留,
            // 或者本局根本没跑完, 拿来覆盖会把半途分段伪造成完赛成绩
            bool useRanked = selfSummited && !isVoid;

            // 汇总总用时: RANKED 的 RunRecord.TotalMs 是唯一权威
            // 但 TotalMs 与计时器同源, 计时器被重置过它也是截短值, 同样要过墙钟下限校验
            long rankedMs = useRanked ? gw.AuthoritativeRunMs(session.Seed, session.LevelIndex) : 0L;
            if (rankedMs > 0) rankedMs = session.SanitizePeakMs(rankedMs);
            if (rankedMs > 0)
            {
                data.MyTotalMs = rankedMs;
            }
            else if (session.SelfPeakMs > 0)
            {
                data.MyTotalMs = session.SelfPeakMs;
            }
            else if (mySplits.Count > 0)
            {
                data.MyTotalMs = mySplits[mySplits.Count - 1].ElapsedMs;
            }
            if (session.OppPeakMs > 0)
            {
                data.OppTotalMs = session.OppPeakMs;
            }
            else if (oppSplits.Count > 0)
            {
                data.OppTotalMs = oppSplits[oppSplits.Count - 1].ElapsedMs;
            }

            // 构建段对照表: 以段模型为准, 双方按"绝对进度点索引"对齐
            List<BiomeSegment> segments = new List<BiomeSegment>();
            try { segments = session.BuildRouteSegments(); }
            catch { }

            // 路线签名改由真实赛段段名推导 (仅完整路线覆盖, 避免覆盖单群系地图标签)
            if (segments != null && segments.Count > 0)
            {
                string routeSig = PcsrBiomes.SignatureFromSegments(segments);
                if (routeSig.Length >= 4 && routeSig.IndexOf('X') < 0) data.BiomeLabel = routeSig;
            }

            // RANKED 权威分段: 段名 -> 累计用时
            // 只作为覆盖源, 段名对不上就完全不影响原有逻辑; useRanked 为假时整块跳过
            Dictionary<string, long> rankedByKey = new Dictionary<string, long>();
            try
            {
                List<RankedSplitRaw> rankedSplits = useRanked
                    ? gw.AuthoritativeRunSplits(session.Seed, session.LevelIndex)
                    : null;
                if (rankedSplits != null)
                {
                    for (int i = 0; i < rankedSplits.Count; i++)
                    {
                        // 保留 NADIR: NormalizeTitle 会把天底段归一成空串而整条丢掉
                        string key = SplitCapturePatch.ResolveCaptureKey(rankedSplits[i].SegmentName);
                        if (string.IsNullOrEmpty(key)) continue;
                        long ms = rankedSplits[i].ElapsedMs;
                        if (ms <= 0) continue;
                        // 同名段只认最后一次出现 (完整链路以完成时刻为准)
                        rankedByKey[key] = ms;
                    }
                }
            }
            catch { }

            // 段终点索引 -> 各自 SplitEntry
            Dictionary<int, SplitEntry> myByIndex = new Dictionary<int, SplitEntry>();
            for (int i = 0; i < mySplits.Count; i++) myByIndex[mySplits[i].AbsoluteIndex] = mySplits[i];
            Dictionary<int, SplitEntry> oppByIndex = new Dictionary<int, SplitEntry>();
            for (int i = 0; i < oppSplits.Count; i++) oppByIndex[oppSplits[i].AbsoluteIndex] = oppSplits[i];

            // 段边界进度: 只认赛中固化的快照
            SegmentProgressPlan plan = session.CurrentSegmentPlan;

            int count = segments.Count;
            if (count == 0) count = Mathf.Max(mySplits.Count, oppSplits.Count);

            // 单段用时
            long myPrev = 0L;
            long oppPrev = 0L;
            for (int i = 0; i < count; i++)
            {
                CsrSplitRow row = new CsrSplitRow();
                // 段模型里的 keyIndex 是该段最后一个进度点索引
                int keyIndex = i;
                if (i < segments.Count && !string.IsNullOrEmpty(segments[i].Key))
                {
                    // 显示用中文名, 匹配用英文 key (best time 字典仍按英文 key 存)
                    row.Label = BiomeSegmenter.LocalizeKey(segments[i].Key);
                    row.Key = segments[i].Key;
                    row.IsFinal = segments[i].IsFinal;
                    keyIndex = segments[i].LastPointIdx;
                }
                else if (i < mySplits.Count && !string.IsNullOrEmpty(mySplits[i].Key))
                {
                    row.Label = BiomeSegmenter.LocalizeKey(mySplits[i].Key);
                    row.Key = mySplits[i].Key;
                    keyIndex = mySplits[i].AbsoluteIndex;
                }
                else if (i < oppSplits.Count && !string.IsNullOrEmpty(oppSplits[i].Key))
                {
                    row.Label = BiomeSegmenter.LocalizeKey(oppSplits[i].Key);
                    row.Key = oppSplits[i].Key;
                    keyIndex = oppSplits[i].AbsoluteIndex;
                }
                else
                {
                    row.Label = "SEG " + (i + 1);
                }

                SplitEntry mine;
                if (myByIndex.TryGetValue(keyIndex, out mine))
                {
                    row.MyMs = mine.ElapsedMs;
                    row.MyEstimated = mine.Estimated;
                    row.MyReached = true;
                }
                SplitEntry theirs;
                if (oppByIndex.TryGetValue(keyIndex, out theirs))
                {
                    row.OppMs = theirs.ElapsedMs;
                    row.OppEstimated = theirs.Estimated;
                    row.OppReached = true;
                }

                // RANKED 权威分段覆盖: 段名与进度点 title 同源, 命中即用它的累计用时
                // 只覆盖"已到达"的段; 单段耗时仍走下面的通用相减逻辑, 不在这里算
                long rankedSegMs;
                if (rankedByKey.TryGetValue(row.Key ?? "", out rankedSegMs) && rankedSegMs > 0)
                {
                    row.MyMs = rankedSegMs;
                    row.MyReached = true;
                    row.MyEstimated = false;
                }

                // 终段权威覆盖: 完赛用时就是这一段终点的定义, 无条件覆盖
                // 我方优先用 RANKED 的 TotalMs (与排行榜同源), 退回 SelfPeakMs
                if (row.IsFinal)
                {
                    long myFinalMs = rankedMs > 0 ? rankedMs : session.SelfPeakMs;
                    if (myFinalMs > 0)
                    {
                        row.MyMs = myFinalMs;
                        row.MyReached = true;
                        row.MyEstimated = false;
                    }
                    if (session.OppPeakMs > 0)
                    {
                        row.OppMs = session.OppPeakMs;
                        row.OppReached = true;
                        row.OppEstimated = false;
                    }
                }

                // 单段用时: 本段累计减上一段累计。
                // 相减 <= 0 说明这一段没有独立打卡 (多段共用同一时刻), 只能标"未记录",
                // 绝不能退回成本段累计值 —— 那样会把总用时伪造成最后一程的单段耗时。
                if (row.MyReached)
                {
                    long seg = row.MyMs - myPrev;
                    row.MySegMs = seg > 0 ? seg : 0L;
                    myPrev = row.MyMs;
                }
                else
                {
                    row.MySegMs = 0L;
                }
                if (row.OppReached)
                {
                    long seg = row.OppMs - oppPrev;
                    row.OppSegMs = seg > 0 ? seg : 0L;
                    oppPrev = row.OppMs;
                }
                else
                {
                    row.OppSegMs = 0L;
                }

                // 未到达时补算段内爬升比例 (天底段独立于主山代价轴, 不在 plan 范围内)
                if (plan.Valid && i < plan.Count)
                {
                    if (!row.MyReached)
                    {
                        row.MyFraction = plan.FractionWithin(i, plan.ProgressToCost(data.MyProgress));
                    }
                    if (!row.OppReached)
                    {
                        row.OppFraction = plan.FractionWithin(i, plan.ProgressToCost(data.OppProgress));
                    }
                }

                data.Splits.Add(row);
            }

            PostMatchSnapshotStore.Last = data;
            return data;
        }
    }
}
