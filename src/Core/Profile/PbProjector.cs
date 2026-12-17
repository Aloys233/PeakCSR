using System.Collections.Generic;

namespace PeakCSR
{
    // 战报快照 -> PB 候选的纯函数投影器
    // 实时采集与历史重扫共用同一口径, 避免加维度时两处漏改
    public static class PbProjector
    {
        // 整局成绩是否过物理下限 (按赛制/天阶/玩法取对应 PbKey)
        public static bool IsRunTimePlausible(CsrPostMatchData data, long timeMs)
        {
            if (data == null || timeMs <= 0) return false;
            PcsrPlaystyle playstyle = Playstyles.Clamp(data.Playstyle);
            if (data.Format == PcsrRuleFormat.StandardAllPeak)
            {
                return PersonalBestLedger.IsRunTimePlausible(PbKey.AllPeakFor(playstyle), timeMs);
            }
            if (data.Format == PcsrRuleFormat.HardcoreAscent4)
            {
                return PersonalBestLedger.IsRunTimePlausible(PbKey.AscentFor(data.Ascent, playstyle), timeMs);
            }
            if (data.Format == PcsrRuleFormat.BiomeSprint)
            {
                return PersonalBestLedger.IsRunTimePlausible(PbKey.SprintBiomeFor(0, playstyle), timeMs);
            }
            return PersonalBestLedger.IsRunTimePlausible(PbKey.AllPeakFor(playstyle), timeMs);
        }

        // 是否构成一次可计入 PB 的完赛
        public static bool IsSummitedRun(CsrPostMatchData data)
        {
            return data != null && !data.IsVoid && data.IsRatedMatch
                && data.IWon && data.SelfSummited && data.MyTotalMs > 0;
        }

        // 投影出这一局所有候选 PB (整局类 + 赛段)
        // 整局用时未过物理下限时整局丢弃 (dirtyRun = true)
        public static List<PersonalBest> Project(CsrPostMatchData data, long achievedAt, out bool dirtyRun)
        {
            dirtyRun = false;
            List<PersonalBest> result = new List<PersonalBest>();
            if (data == null || data.IsVoid) return result;
            if (!data.IsRatedMatch) return result;

            PcsrPlaystyle playstyle = Playstyles.Clamp(data.Playstyle);
            bool summited = IsSummitedRun(data);
            if (summited && !IsRunTimePlausible(data, data.MyTotalMs))
            {
                dirtyRun = true;
                return result;
            }

            if (summited)
            {
                PersonalBest run = BuildRunPb(data, achievedAt, playstyle);
                if (run != null) result.Add(run);
            }

            AddSegmentPbs(data, achievedAt, playstyle, result);
            return result;
        }

        // 整局类 PB (全山 / 天阶 / 冲刺): 返回 null 表示该局不属于任何整局类
        private static PersonalBest BuildRunPb(CsrPostMatchData data, long achievedAt, PcsrPlaystyle playstyle)
        {
            PbKey key;
            if (data.Format == PcsrRuleFormat.StandardAllPeak)
            {
                if (data.Ascent > 0) return null;
                key = PbKey.AllPeakFor(playstyle);
            }
            else if (data.Format == PcsrRuleFormat.HardcoreAscent4)
            {
                if (data.Ascent < 1) return null;
                key = PbKey.AscentFor(data.Ascent, playstyle);
            }
            else if (data.Format == PcsrRuleFormat.BiomeSprint)
            {
                int biome = ResolveSprintBiome(data);
                if (biome < 0) return null;
                key = PbKey.SprintBiomeFor(biome, playstyle);
            }
            else
            {
                return null;
            }

            return new PersonalBest
            {
                Key = key,
                TimeMs = data.MyTotalMs,
                LevelIndex = data.LevelIndex,
                Seed = data.Seed,
                Ascent = data.Ascent,
                Format = data.Format,
                AchievedAtMs = achievedAt,
                Finishes = 1,
                TotalMs = data.MyTotalMs
            };
        }

        // 赛段 PB: 估算值精度不足不进台账
        private static void AddSegmentPbs(CsrPostMatchData data, long achievedAt, PcsrPlaystyle playstyle,
            List<PersonalBest> result)
        {
            if (data.Splits == null) return;
            for (int i = 0; i < data.Splits.Count; i++)
            {
                CsrSplitRow row = data.Splits[i];
                if (row == null || !row.MyReached) continue;
                if (row.MyEstimated) continue;

                int biome = PersonalBestService.ResolveBiomeFromSegmentKey(row.Key);
                if (biome < 0) continue;
                if (!BptCalculator.IsCollectibleSegmentBiome(biome)) continue;

                long segMs = i == 0 ? row.MyMs : row.MySegMs;
                if (segMs <= 0) continue;
                if (!PersonalBestLedger.IsRunTimePlausible(PbKey.BiomeSegmentFor(biome, playstyle), segMs)) continue;

                result.Add(new PersonalBest
                {
                    Key = PbKey.BiomeSegmentFor(biome, playstyle),
                    TimeMs = segMs,
                    LevelIndex = data.LevelIndex,
                    Seed = data.Seed,
                    Ascent = data.Ascent,
                    Format = data.Format,
                    AchievedAtMs = achievedAt,
                    Finishes = 1,
                    TotalMs = segMs
                });
            }
        }

        // 冲刺局的群系归属: 优先从分段反查, 其次用路线号反查地图签名
        public static int ResolveSprintBiome(CsrPostMatchData data)
        {
            if (data == null) return -1;
            if (data.Splits != null)
            {
                for (int i = 0; i < data.Splits.Count; i++)
                {
                    CsrSplitRow row = data.Splits[i];
                    if (row == null || !row.MyReached) continue;
                    int biome = PersonalBestService.ResolveBiomeFromSegmentKey(row.Key);
                    if (biome >= 0) return biome;
                }
            }

            if (data.Route > 0)
            {
                // 原始签名: 显示签名会把非首位的 'S' 改写成 'G'
                string sig = MapCatalogHelper.RawBiomeSignature(data.LevelIndex);
                int idx = data.Route - 1;
                if (!string.IsNullOrEmpty(sig) && idx >= 0 && idx < sig.Length)
                {
                    int biome = PcsrBiomes.IndexOfSig(sig[idx]);
                    if (biome >= 0) return biome;
                }
            }
            return -1;
        }
    }
}
