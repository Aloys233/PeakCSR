using PeakCSR.Practice;

namespace PeakCSR
{
    // 纯体术规则判定: 只在当前对局为纯体术玩法时生效
    public static class PureBodyPolicy
    {
        public static bool IsActive()
        {
            // 练习局 (离线单人) 同样应用限制, 方便单机验证
            if (PracticeRunFlag.IsActive && PracticeRunFlag.Playstyle == PcsrPlaystyle.PureBody)
            {
                return true;
            }

            MatchCoordinator mc = MatchCoordinator.Instance;
            if (mc == null) return false;
            MatchSession s = mc.CurrentSession;
            if (s == null) return false;
            if (s.Playstyle != PcsrPlaystyle.PureBody) return false;
            if (s.MatchVoided || s.State == CsMatchState.Finished) return false;
            return s.State == CsMatchState.LoadingLevel
                || s.State == CsMatchState.Countdown
                || s.State == CsMatchState.Running;
        }
    }
}
