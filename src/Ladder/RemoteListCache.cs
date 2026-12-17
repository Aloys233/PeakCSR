using System.Collections.Generic;
using UnityEngine;

namespace PeakCSR
{
    // 云端列表类缓存 (榜单 / 战绩) 的拉取状态机:
    // 在途标记 + 加载看门狗 + 过期判定 + 强制刷新冷却 + 空缓存兜底配额
    public sealed class RemoteListCache<T>
    {
        // 缓存过期阈值 (秒)
        private readonly float _staleSeconds;
        // 面板空缓存兜底拉取: 次数上限 + 指数退避
        private const float EnsureFetchBaseSeconds = 5f;
        private const int EnsureFetchMaxAttempts = 5;
        // 强制刷新的最小间隔: 人手连点与连点器都在这里被削平
        private const float ForceRefreshMinSeconds = 3f;

        private readonly List<T> _items = new List<T>();

        // 在途拉取标记与其开始时刻 (看门狗用)
        public bool Loading { get; private set; }
        public float LoadingSince { get; private set; } = -1f;
        private float _lastFetchAt = -999f;
        private float _lastForceAt = -999f;
        private int _ensureAttempts;
        private float _lastEnsureAt = -999f;
        // 服务端已明确返回空: 别再兜底重拉
        private bool _resolvedEmpty;
        // 加载中又来了强制刷新: 记下这次请求, 等当前请求结束再补一次
        public bool ForcePending;

        public RemoteListCache(float staleSeconds)
        {
            _staleSeconds = staleSeconds;
        }

        public IReadOnlyList<T> Items { get { return _items; } }
        public int Count { get { return _items.Count; } }

        // 缓存是否已过期 (未拉过也算过期)
        public bool IsStale
        {
            get { return Time.realtimeSinceStartup - _lastFetchAt >= _staleSeconds; }
        }

        // 开始一次拉取: 置在途态并记下本次请求时刻
        public void BeginFetch()
        {
            Loading = true;
            LoadingSince = Time.realtimeSinceStartup;
            _lastFetchAt = Time.realtimeSinceStartup;
        }

        // 拉取结束 (正常/异常都调用)
        public void EndFetch()
        {
            Loading = false;
            LoadingSince = -1f;
        }

        // 回调里立即放开在途标记 (与 finally 的 EndFetch 幂等)
        public void MarkCallbackDone()
        {
            Loading = false;
        }

        // 一次成功拉取: 整体替换条目, 刷新空态, 归还兜底配额
        public void ApplyLoaded(IList<T> items)
        {
            _items.Clear();
            if (items != null)
            {
                for (int i = 0; i < items.Count; i++) _items.Add(items[i]);
            }
            _resolvedEmpty = _items.Count == 0;
            ResetEnsureQuota();
        }

        // 兜底成功: 配额清零, 下次故障重新从 5s 起算
        public void ResetEnsureQuota()
        {
            _ensureAttempts = 0;
            _lastEnsureAt = -999f;
        }

        // 面板缓存为空时的兜底拉取: 判定通过则占用一次配额
        public bool TryBeginEnsureFetch()
        {
            if (Loading) return false;
            if (_items.Count > 0 || _resolvedEmpty) return false;
            if (_ensureAttempts >= EnsureFetchMaxAttempts) return false;
            float now = Time.realtimeSinceStartup;
            if (now < EnsureNextAllowedAt(_lastEnsureAt, _ensureAttempts)) return false;
            _lastEnsureAt = now;
            _ensureAttempts++;
            return true;
        }

        // 兜底拉取的下一次允许时刻: 基础间隔 × 2^n, 上限 60s
        private static float EnsureNextAllowedAt(float lastAt, int attempts)
        {
            float wait = EnsureFetchBaseSeconds * Mathf.Pow(2f, Mathf.Max(0, attempts - 1));
            if (wait > 60f) wait = 60f;
            return lastAt + wait;
        }

        // 冷却内拒绝; 放行时记录本次时刻
        public bool TryStartForceRefresh()
        {
            float now = Time.realtimeSinceStartup;
            if (now - _lastForceAt < ForceRefreshMinSeconds) return false;
            _lastForceAt = now;
            return true;
        }

        // 看门狗: 在途拉取超时则强制解除加载态, 返回 true 表示本次发生了超时
        public bool CheckWatchdog(float now, float timeoutSeconds)
        {
            if (!Loading || LoadingSince <= 0f) return false;
            if (now - LoadingSince <= timeoutSeconds) return false;
            Loading = false;
            LoadingSince = -1f;
            return true;
        }

        // 接入点切换: 清空旧接入点数据与在途/兜底状态 (保留上次拉取时刻, 与旧行为一致)
        public void ResetForEndpointSwitch()
        {
            _items.Clear();
            _resolvedEmpty = false;
            Loading = false;
            LoadingSince = -1f;
            ForcePending = false;
            _ensureAttempts = 0;
            _lastEnsureAt = -999f;
        }
    }
}
