namespace PeakCSR
{
    // 最近一局战报快照 (数据层持有, UI 只读取展示)
    // 让结算/云同步逻辑不再直接依赖 UI 控制器
    public static class PostMatchSnapshotStore
    {
        // 上一次对局结束后生成的专属赛后战报快照
        public static CsrPostMatchData Last { get; set; }
    }
}
