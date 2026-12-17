using System;

namespace PeakCSR
{
    // 某个玩家 PB 的只读快照 (供 UI 直接取)
    //
    // 存在的理由: 档案卡可能在看"别人"的 PB, 过去直接从单例台账取数,
    // 结果看别人档案时显示的是自己的 PB。把"给谁看"显式化成快照后,
    // UI 无法再误取到别人的数据。
    public sealed class PersonalBestSnapshot
    {
        public static readonly PersonalBestSnapshot Empty = new PersonalBestSnapshot(new PersonalBestLedger());

        private readonly PersonalBestLedger _ledger;

        public PersonalBestSnapshot(PersonalBestLedger ledger)
        {
            _ledger = ledger ?? new PersonalBestLedger();
        }

        public int Count { get { return _ledger.Count; } }

        public int CountForPlaystyle(PcsrPlaystyle playstyle)
        {
            return _ledger.CountForPlaystyle(playstyle);
        }

        // ===== 标准玩法 (默认视图) =====
        public long AllPeakMs { get { return _ledger.TimeOrZero(PbKey.AllPeak); } }

        public long AscentMs(int ascent) { return _ledger.TimeOrZero(PbKey.Ascent(ascent)); }

        public long SprintMs(int biome) { return _ledger.TimeOrZero(PbKey.SprintBiome(biome)); }

        public long SegmentMs(int biome) { return _ledger.TimeOrZero(PbKey.BiomeSegment(biome)); }

        // ===== 指定玩法的查询入口 =====
        public long AllPeakMsOf(PcsrPlaystyle playstyle)
        {
            return _ledger.TimeOrZero(PbKey.AllPeakFor(playstyle));
        }

        public long AscentMsOf(int ascent, PcsrPlaystyle playstyle)
        {
            return _ledger.TimeOrZero(PbKey.AscentFor(ascent, playstyle));
        }

        public long SprintMsOf(int biome, PcsrPlaystyle playstyle)
        {
            return _ledger.TimeOrZero(PbKey.SprintBiomeFor(biome, playstyle));
        }

        public long SegmentMsOf(int biome, PcsrPlaystyle playstyle)
        {
            return _ledger.TimeOrZero(PbKey.BiomeSegmentFor(biome, playstyle));
        }

        // ===== 平均用时 (0 表示无样本) =====
        // 整局类只统计胜局完赛用时, 赛段类只要有有效到达数据就计入

        public long AvgAllPeakMs { get { return _ledger.AverageOf(PbKey.AllPeak); } }

        public long AvgAscentMs(int ascent) { return _ledger.AverageOf(PbKey.Ascent(ascent)); }

        public long AvgSprintMs(int biome) { return _ledger.AverageOf(PbKey.SprintBiome(biome)); }

        public long AvgSegmentMs(int biome) { return _ledger.AverageOf(PbKey.BiomeSegment(biome)); }

        public long AvgAllPeakMsOf(PcsrPlaystyle playstyle)
        {
            return _ledger.AverageOf(PbKey.AllPeakFor(playstyle));
        }

        public long AvgAscentMsOf(int ascent, PcsrPlaystyle playstyle)
        {
            return _ledger.AverageOf(PbKey.AscentFor(ascent, playstyle));
        }

        public long AvgSprintMsOf(int biome, PcsrPlaystyle playstyle)
        {
            return _ledger.AverageOf(PbKey.SprintBiomeFor(biome, playstyle));
        }

        public long AvgSegmentMsOf(int biome, PcsrPlaystyle playstyle)
        {
            return _ledger.AverageOf(PbKey.BiomeSegmentFor(biome, playstyle));
        }

        // 样本数 (完赛/完成次数): UI 据此决定是否显示 "样本不足"
        public int SampleCount(PbKey key) { return _ledger.CountOf(key); }

        public int AllPeakSamples { get { return _ledger.CountOf(PbKey.AllPeak); } }

        public int AscentSamples(int ascent) { return _ledger.CountOf(PbKey.Ascent(ascent)); }

        public int SprintSamples(int biome) { return _ledger.CountOf(PbKey.SprintBiome(biome)); }

        public int SegmentSamples(int biome) { return _ledger.CountOf(PbKey.BiomeSegment(biome)); }

        public int AllPeakSamplesOf(PcsrPlaystyle playstyle)
        {
            return _ledger.CountOf(PbKey.AllPeakFor(playstyle));
        }

        public int AscentSamplesOf(int ascent, PcsrPlaystyle playstyle)
        {
            return _ledger.CountOf(PbKey.AscentFor(ascent, playstyle));
        }

        public int SprintSamplesOf(int biome, PcsrPlaystyle playstyle)
        {
            return _ledger.CountOf(PbKey.SprintBiomeFor(biome, playstyle));
        }

        public int SegmentSamplesOf(int biome, PcsrPlaystyle playstyle)
        {
            return _ledger.CountOf(PbKey.BiomeSegmentFor(biome, playstyle));
        }

        // ===== 达成时间 (Unix 毫秒, 0 表示无记录) =====

        public long AllPeakAtMs { get { return _ledger.AchievedAtOrZero(PbKey.AllPeak); } }

        public long AscentAtMs(int ascent) { return _ledger.AchievedAtOrZero(PbKey.Ascent(ascent)); }

        public long SprintAtMs(int biome) { return _ledger.AchievedAtOrZero(PbKey.SprintBiome(biome)); }

        public long SegmentAtMs(int biome) { return _ledger.AchievedAtOrZero(PbKey.BiomeSegment(biome)); }

        public long AllPeakAtMsOf(PcsrPlaystyle playstyle)
        {
            return _ledger.AchievedAtOrZero(PbKey.AllPeakFor(playstyle));
        }

        public long AscentAtMsOf(int ascent, PcsrPlaystyle playstyle)
        {
            return _ledger.AchievedAtOrZero(PbKey.AscentFor(ascent, playstyle));
        }

        public long SprintAtMsOf(int biome, PcsrPlaystyle playstyle)
        {
            return _ledger.AchievedAtOrZero(PbKey.SprintBiomeFor(biome, playstyle));
        }

        public long SegmentAtMsOf(int biome, PcsrPlaystyle playstyle)
        {
            return _ledger.AchievedAtOrZero(PbKey.BiomeSegmentFor(biome, playstyle));
        }

        // 最佳可能时间: 常规全山路线每层取最短候选之和
        // 返回 0 表示关键赛段还没刷出来, 无法计算
        public long BestPossibleMs
        {
            get { return BptCalculator.ComputeBestPossible(SegmentMs); }
        }

        public long BestPossibleMsOf(PcsrPlaystyle playstyle)
        {
            return BptCalculator.ComputeBestPossible(biome => SegmentMsOf(biome, playstyle));
        }

        // BPT 算不出来时缺的是哪一层 (-1 表示不缺)
        public int MissingBptLayer
        {
            get
            {
                int layer;
                BptCalculator.ComputeBestPossible(SegmentMs, out layer);
                return layer;
            }
        }

        public int MissingBptLayerOf(PcsrPlaystyle playstyle)
        {
            int layer;
            BptCalculator.ComputeBestPossible(biome => SegmentMsOf(biome, playstyle), out layer);
            return layer;
        }

        public string DescribeMissingBptLayer(bool chinese)
        {
            int layer = MissingBptLayer;
            return layer < 0 ? "" : BptCalculator.DescribeLayer(layer, chinese);
        }

        public string DescribeMissingBptLayerOf(PcsrPlaystyle playstyle, bool chinese)
        {
            int layer = MissingBptLayerOf(playstyle);
            return layer < 0 ? "" : BptCalculator.DescribeLayer(layer, chinese);
        }

        public string DescribeBptRoute(bool chinese)
        {
            return BptCalculator.Describe(SegmentMs, chinese);
        }

        public string DescribeBptRouteOf(PcsrPlaystyle playstyle, bool chinese)
        {
            return BptCalculator.Describe(biome => SegmentMsOf(biome, playstyle), chinese);
        }
    }
}
