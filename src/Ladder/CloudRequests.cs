using System;
using System.Collections.Generic;

namespace PeakCSR
{
    // 战报上报命令对象: 取代 SubmitSignedMatchReport / ReportMatch / EnqueuePendingReport 的 20+ 参数重载链
    public sealed class MatchReportRequest
    {
        public string InviteCode = "";
        public string OpponentSteamId = "";
        public string OpponentName = "";
        public int OpponentElo;
        public string WinnerSteamId = "";
        public int Seed;
        public int LevelIndex;
        public int Ascent;
        public PcsrRuleFormat Format = PcsrRuleFormat.StandardAllPeak;
        public int Route;
        public long DurationMs;
        public float MyProgress01;
        public float OppProgress01;
        public bool IsVoid;
        public string VoidReason = "";
        public PcsrPlaystyle Playstyle = PcsrPlaystyle.Standard;
        public int SeedType = -1;
        public bool SelfEnteredNadir;
        public bool OppEnteredNadir;
        public List<CloudSplitDto> MySplits;
        public MatchIntegritySummary Integrity;
    }

    // 档案推送命令对象: 取代 PushProfile 的多重载链
    public sealed class ProfilePushRequest
    {
        public int FavoriteMap = -1;
        public int DislikedMap = -1;
        public int FavoriteAscent = -999;
        public int FavoriteFormat = -1;
        public string Country = PcsrCountries.Unset;
        public string Nickname = "";
        public bool KeepNickname = true;
        public Action<bool, string> OnDone;
    }
}
