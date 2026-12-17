using System.Collections.Generic;
using UnityEngine;

namespace PeakCSR
{
    // 云端玩家档案内存缓存 (带 TTL)
    public sealed class CloudProfileCache
    {
        // 他人档案 TTL
        private const float ProfileCacheTtlSeconds = 120f;

        private readonly Dictionary<string, CloudProfile> _cache = new Dictionary<string, CloudProfile>();
        // 档案缓存写入时刻
        private readonly Dictionary<string, float> _cacheAt = new Dictionary<string, float>();

        // 写缓存同时记录时刻, 供 TTL 判定
        public void Put(string steamId, CloudProfile p)
        {
            if (string.IsNullOrEmpty(steamId) || p == null) return;
            _cache[steamId] = p;
            _cacheAt[steamId] = Time.realtimeSinceStartup;
        }

        public void Invalidate(string steamId)
        {
            if (string.IsNullOrEmpty(steamId)) return;
            _cache.Remove(steamId);
            _cacheAt.Remove(steamId);
        }

        public bool TryGet(string steamId, out CloudProfile p)
        {
            p = null;
            if (string.IsNullOrEmpty(steamId)) return false;
            return _cache.TryGetValue(steamId, out p);
        }

        // 缓存是否仍在有效期内; 没有时间戳的老条目按过期处理
        public bool IsFresh(string steamId)
        {
            float at;
            if (!_cacheAt.TryGetValue(steamId, out at)) return false;
            return Time.realtimeSinceStartup - at < ProfileCacheTtlSeconds;
        }

        public void Clear()
        {
            _cache.Clear();
            _cacheAt.Clear();
        }
    }
}
