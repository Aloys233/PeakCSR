using System;
using System.Text;
using Peak;
using UnityEngine;

namespace PeakCSR
{
    // 本局宝石类型预测: 等 PropSpawner_AmuletStatues 真正生成出子物体后,
    // 从生成的雕像 FakeItem 里读真实宝石类型, 不再用静态 statueSpawnOffset 猜
    public static class SeedTypePredictor
    {
        public const int Unknown = -1;
        public const int Yellow = 0;
        public const int Blue = 1;
        public const int Red = 2;
        public const int Green = 3;
        public const int Count = 4;

        public static bool TryPredict(out int seedType, out string summary, out string diag)
        {
            seedType = Unknown;
            summary = "";
            diag = "";
            StringBuilder dbg = new StringBuilder();
            try
            {
                MapHandler map = MapHandler.Instance;
                if (map == null || map.segments == null || map.segments.Length == 0)
                {
                    diag = "map/segments 不可用";
                    return false;
                }

                int[] gems = new int[Count];
                for (int i = 0; i < Count; i++) gems[i] = Unknown;

                int segCount = Mathf.Min(Count, map.segments.Length);
                int pendingSegs = 0;
                int known = 0;

                for (int i = 0; i < segCount; i++)
                {
                    MapHandler.MapSegment seg = map.segments[i];
                    if (seg == null) { dbg.Append(" seg").Append(i).Append("=null"); continue; }
                    GameObject parent = null;
                    try { parent = seg.segmentParent; } catch { }
                    if (parent == null) { dbg.Append(" seg").Append(i).Append("=noparent"); continue; }

                    PropSpawner_AmuletStatues[] spawners =
                        parent.GetComponentsInChildren<PropSpawner_AmuletStatues>(true);
                    if (spawners == null || spawners.Length == 0)
                    {
                        dbg.Append(" seg").Append(i).Append("=nospawner");
                        continue;
                    }

                    int found = Unknown;
                    bool unspawned = false;
                    for (int j = 0; j < spawners.Length; j++)
                    {
                        PropSpawner_AmuletStatues sp = spawners[j];
                        if (sp == null) continue;
                        int childCount = SafeChildCount(sp);
                        if (childCount <= 0)
                        {
                            unspawned = true;
                            continue;
                        }

                        int kind = GemKindFromSpawned(sp);
                        dbg.Append(" seg").Append(i).Append(".sp").Append(j)
                            .Append("{statue=").Append(SafeStatueIndex(sp))
                            .Append(",props=").Append(SafePropsLength(sp))
                            .Append(",child=").Append(childCount)
                            .Append(",name=").Append(SafeChildName(sp))
                            .Append(",kind=").Append(KindTag(kind)).Append("}");
                        if (kind >= 0) { found = kind; break; }
                    }

                    if (found >= 0)
                    {
                        gems[i] = found;
                        known++;
                    }
                    else if (unspawned)
                    {
                        pendingSegs++;
                        dbg.Append(" seg").Append(i).Append("=pending");
                    }
                    else
                    {
                        dbg.Append(" seg").Append(i).Append("=unresolved");
                    }
                }

                diag = "offset=" + SafeOffset() + " " + dbg.ToString().Trim();

                // 一个都还没生成出子物体: 等下一次轮询, 不拿偏移猜
                if (known == 0)
                {
                    if (pendingSegs > 0)
                    {
                        diag = "pending(" + pendingSegs + ") " + diag;
                        return false;
                    }
                    diag = "no-gem " + diag;
                    return false;
                }

                // 变体/未激活导致个别段没找全时, 全场景扫一遍再按段归属补
                if (known < segCount)
                {
                    PropSpawner_AmuletStatues[] all = UnityEngine.Object.FindObjectsByType<PropSpawner_AmuletStatues>(
                        FindObjectsInactive.Include, FindObjectsSortMode.None);
                    for (int i = 0; i < all.Length; i++)
                    {
                        PropSpawner_AmuletStatues sp = all[i];
                        if (sp == null || SafeChildCount(sp) <= 0) continue;
                        int kind = GemKindFromSpawned(sp);
                        if (kind < 0) continue;
                        int idx = SegmentIndexOf(sp, map, segCount);
                        if (idx >= 0 && idx < segCount && gems[idx] == Unknown)
                        {
                            gems[idx] = kind;
                            known++;
                            diag += " fallback(seg" + idx + "=" + KindTag(kind) + ")";
                        }
                    }
                }

                // 优先用群系1实际生成的宝石; 群系1还没生成但别段已生成时按固定循环反推
                seedType = gems[0];
                if (seedType == Unknown)
                {
                    for (int i = 0; i < segCount; i++)
                    {
                        if (gems[i] == Unknown) continue;
                        seedType = ((gems[i] - i) % Count + Count) % Count;
                        break;
                    }
                }
                if (seedType == Unknown)
                {
                    diag = "no-seed " + diag;
                    return false;
                }

                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < Count; i++)
                {
                    if (gems[i] == Unknown) gems[i] = (seedType + i) % Count;
                    if (i > 0) sb.Append("  ");
                    sb.Append(CsrLoc.T("seedtype.summary.item", i + 1, Name(gems[i])));
                }
                summary = sb.ToString();
                diag = "seedType=" + seedType + "(" + KindTag(seedType) + ") " + diag;
                return true;
            }
            catch (Exception ex)
            {
                diag = "ex=" + ex.GetType().Name + ":" + (ex.Message ?? "");
                if (DiagOnce.First("seedtype.predict.ex"))
                {
                    PcsrLog.LogWarning("[PeakCSR] 宝石预测异常: " + DiagOnce.Describe(ex, "seedtype.predict.ex"));
                }
                return false;
            }
        }

        public static string Name(int seedType)
        {
            switch (seedType)
            {
                case Yellow: return CsrLoc.T("seedtype.yellow");
                case Blue: return CsrLoc.T("seedtype.blue");
                case Red: return CsrLoc.T("seedtype.red");
                case Green: return CsrLoc.T("seedtype.green");
                default: return CsrLoc.T("seedtype.unknown");
            }
        }

        // 从雕像 spawner 真正生成出来的子物体里识别宝石
        private static int GemKindFromSpawned(PropSpawner_AmuletStatues sp)
        {
            try
            {
                if (sp == null) return Unknown;
                Transform root = sp.transform;
                for (int i = 0; i < root.childCount; i++)
                {
                    Transform child = root.GetChild(i);
                    if (child == null) continue;
                    int kind = GemKindOfPrefab(child.gameObject);
                    if (kind >= 0) return kind;
                }
            }
            catch { }
            return Unknown;
        }

        private static int SafeChildCount(PropSpawner_AmuletStatues sp)
        {
            try { return sp != null ? sp.transform.childCount : 0; }
            catch { return 0; }
        }

        private static string SafeChildName(PropSpawner_AmuletStatues sp)
        {
            try
            {
                if (sp == null || sp.transform.childCount <= 0) return "-";
                Transform child = sp.transform.GetChild(0);
                return child != null ? child.name : "-";
            }
            catch { return "?"; }
        }

        private static int SafeStatueIndex(PropSpawner_AmuletStatues sp)
        {
            try { return sp != null ? sp.statueIndex : -1; }
            catch { return -1; }
        }

        private static int SafePropsLength(PropSpawner_AmuletStatues sp)
        {
            try { return sp != null && sp.props != null ? sp.props.Length : 0; }
            catch { return 0; }
        }

        private static int SafeOffset()
        {
            try { return StatueSpawnRandomizationStep.statueSpawnOffset; }
            catch { return -999; }
        }

        private static string KindTag(int kind)
        {
            switch (kind)
            {
                case Yellow: return "黄";
                case Blue: return "蓝";
                case Red: return "红";
                case Green: return "绿";
                default: return "?";
            }
        }

        private static int GemKindOfPrefab(GameObject prop)
        {
            if (prop == null) return Unknown;
            Item item = null;
            try
            {
                FakeItem fake = prop.GetComponentInChildren<FakeItem>(true);
                if (fake != null) item = fake.realItemPrefab;
            }
            catch { }
            GameObject go = item != null ? item.gameObject : prop;
            if (HasComponent<InfiniteStamAmulet>(go)) return Yellow;
            if (HasComponent<HealingAmulet>(go)) return Blue;
            if (HasComponent<DoubleJumpAmulet>(go) || HasComponent<Action_SuperJumpAmulet>(go)) return Red;
            if (HasComponent<Action_CloneSelectedItem>(go)) return Green;

            string name = item != null ? item.name : prop.name;
            if (name == null) return Unknown;
            if (name.IndexOf("Infinite", StringComparison.OrdinalIgnoreCase) >= 0) return Yellow;
            if (name.IndexOf("Healing", StringComparison.OrdinalIgnoreCase) >= 0) return Blue;
            if (name.IndexOf("DoubleJump", StringComparison.OrdinalIgnoreCase) >= 0
                || name.IndexOf("SuperJump", StringComparison.OrdinalIgnoreCase) >= 0) return Red;
            if (name.IndexOf("Clone", StringComparison.OrdinalIgnoreCase) >= 0) return Green;
            return Unknown;
        }

        private static bool HasComponent<T>(GameObject go) where T : Component
        {
            if (go == null) return false;
            return go.GetComponentInChildren<T>(true) != null;
        }

        private static int SegmentIndexOf(PropSpawner_AmuletStatues sp, MapHandler map, int segCount)
        {
            try
            {
                Transform t = sp.transform;
                for (int i = 0; i < segCount; i++)
                {
                    MapHandler.MapSegment seg = map.segments[i];
                    if (seg == null) continue;
                    GameObject parent = null;
                    try { parent = seg.segmentParent; } catch { }
                    if (parent != null && (t == parent.transform || t.IsChildOf(parent.transform))) return i;
                }
                Biome biome = sp.GetComponentInParent<Biome>();
                if (biome != null)
                {
                    for (int i = 0; i < segCount; i++)
                    {
                        MapHandler.MapSegment seg = map.segments[i];
                        if (seg != null && seg.biome == biome.biomeType) return i;
                    }
                }
            }
            catch { }
            return -1;
        }
    }
}
