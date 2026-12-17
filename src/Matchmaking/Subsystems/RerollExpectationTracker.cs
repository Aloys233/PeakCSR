using System;
using UnityEngine;

namespace PeakCSR
{
    // 换图流程锁与跨会话期望对手追踪
    // 负责: 投票/回城期间的流程锁、换图重开时期望对手的身份约束
    public sealed class RerollExpectationTracker
    {
        private readonly MatchCoordinator _owner;

        // ===== 换图流程锁 =====
        private float _rerollLockUntil = -1f;
        // 内部重开自用的闸门: 换图自身要调 ReturnToMainMenu -> LeaveMatch
        private bool _internalRematchTeardown;

        // ===== 换图重开: 跨会话的期望对手 =====
        private string _rematchExpectSteamId = "";
        private PcsrRuleFormat _rematchExpectFormat;
        private int _rematchExpectAscent;
        private bool _rematchExpectRated;
        private PcsrPlaystyle _rematchExpectPlaystyle;
        private float _rematchExpectUntil = -1f;

        public RerollExpectationTracker(MatchCoordinator owner)
        {
            _owner = owner;
        }

        // 换图重开自身走收尾链路时临时放行流程锁
        public void BeginInternalRematchTeardown()
        {
            _internalRematchTeardown = true;
        }

        public void EndInternalRematchTeardown()
        {
            _internalRematchTeardown = false;
        }

        public bool InternalRematchTeardown { get { return _internalRematchTeardown; } }

        // 投票期间或回城重开期间为 true
        public bool RerollFlowLocked
        {
            get
            {
                MatchSession s = _owner.CurrentSession;
                if (s != null)
                {
                    if (s.AnyVoteActive) return true;
                    if (s.VoteLeaveArmed) return true;
                }
                return _rerollLockUntil > 0f && Time.realtimeSinceStartup < _rerollLockUntil;
            }
        }

        // 换图重开正在等待"撞回原对手": 这一状态下的自动排队必须放行
        public bool HasRematchExpectation
        {
            get
            {
                if (string.IsNullOrEmpty(_rematchExpectSteamId)) return false;
                if (_rematchExpectUntil > 0f && Time.realtimeSinceStartup > _rematchExpectUntil) return false;
                return true;
            }
        }

        // 由 PairVoteManager 在"发起投票/收到投票"时调用, 覆盖 30 秒投票期
        public void LockRerollFlow(float seconds)
        {
            if (seconds <= 0f) return;
            float until = Time.realtimeSinceStartup + seconds;
            if (until > _rerollLockUntil) _rerollLockUntil = until;
        }

        public void ClearRerollFlowLock()
        {
            _rerollLockUntil = -1f;
        }

        // 双方同意换图时调用: 记下期望对手, 并开一个有限窗口
        public void ArmRematchExpectation(string opponentSteamId, PcsrRuleFormat format, int ascent, bool rated,
            PcsrPlaystyle playstyle = PcsrPlaystyle.Standard)
        {
            if (string.IsNullOrEmpty(opponentSteamId))
            {
                PcsrLog.LogInfo("[PeakCSR] 换图重开: 对手 SteamId 未知，本次按普通匹配处理。");
                _rematchExpectSteamId = "";
                _rematchExpectUntil = -1f;
                return;
            }
            _rematchExpectSteamId = opponentSteamId;
            _rematchExpectFormat = format;
            _rematchExpectAscent = ascent;
            _rematchExpectRated = rated;
            _rematchExpectPlaystyle = Playstyles.Clamp(playstyle);
            _rematchExpectUntil = Time.realtimeSinceStartup + MatchSession.RematchExpectWindowSeconds;
        }

        // 新会话建立时取用: 命中即写入 ExpectedOpponentSteamId, 并消耗掉这份期望
        public bool TryTakeRematchExpectation(PcsrRuleFormat format, int ascent, bool rated, MatchSession session)
        {
            if (session == null) return false;
            if (string.IsNullOrEmpty(_rematchExpectSteamId)) return false;
            if (_rematchExpectUntil > 0f && Time.realtimeSinceStartup > _rematchExpectUntil)
            {
                PcsrLog.LogInfo("[PeakCSR] 换图重开的期望对手已过期，按普通匹配处理。");
                _rematchExpectSteamId = "";
                _rematchExpectUntil = -1f;
                return false;
            }
            // 赛制/难度/计分/玩法变了就不再约束: 玩家中途改了偏好, 说明他不在乎对手是谁
            if (format != _rematchExpectFormat || ascent != _rematchExpectAscent || rated != _rematchExpectRated
                || Playstyles.Clamp(session.Playstyle) != _rematchExpectPlaystyle)
            {
                PcsrLog.LogInfo("[PeakCSR] 赛制已变更，换图重开的期望对手不再生效。");
                _rematchExpectSteamId = "";
                _rematchExpectUntil = -1f;
                return false;
            }
            session.ExpectedOpponentSteamId = _rematchExpectSteamId;
            _rematchExpectSteamId = "";
            _rematchExpectUntil = -1f;
            return true;
        }

        // 握手拿到对手后的身份校验: 返回 true 表示对手不符, 本机应退房重排
        public bool RejectMismatchedOpponent(MatchSession session, string opponentSteamId)
        {
            if (session == null) return false;
            if (string.IsNullOrEmpty(session.ExpectedOpponentSteamId)) return false;
            if (string.IsNullOrEmpty(opponentSteamId)) return false;
            if (string.Equals(opponentSteamId, session.ExpectedOpponentSteamId, StringComparison.Ordinal))
            {
                PcsrLog.LogInfo("[PeakCSR] 换图重开成功: 已重新匹配到原对手。");
                session.ExpectedOpponentSteamId = "";
                // 约束已达成: 立刻解除流程锁, 恢复正常操作
                ClearRerollFlowLock();
                return false;
            }

            session.RematchMismatchDrops++;
            if (session.RematchMismatchDrops > MatchSession.MaxRematchMismatchDrops)
            {
                PcsrLog.LogWarning("[PeakCSR] 换图重开已放弃 " + MatchSession.MaxRematchMismatchDrops
                    + " 次不符的对手，解除约束按普通匹配继续。");
                session.ExpectedOpponentSteamId = "";
                _rematchExpectSteamId = "";
                _rematchExpectUntil = -1f;
                ClearRerollFlowLock();
                return false;
            }

            PcsrLog.LogWarning("[PeakCSR] 换图重开: 本次撞到的不是原对手 (期望 "
                + PcsrDisplayName.ForLog(session.ExpectedOpponentSteamId, "")
                + ", 实际 " + PcsrDisplayName.ForLog(opponentSteamId, "")
                + ")，退房重排 (第 " + session.RematchMismatchDrops
                + "/" + MatchSession.MaxRematchMismatchDrops + " 次)。");
            return true;
        }
    }
}
