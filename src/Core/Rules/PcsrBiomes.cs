using System;
using System.Collections.Generic;

namespace PeakCSR
{
    // 游戏内真实群系列表
    // 顺序与游戏 RichPresence 的海拔顺序一致: 海岸 -> 天底
    public static class PcsrBiomes
    {
        // 未单独配色的群系 (顶峰) 使用默认强调蓝
        public const string DefaultHex = "0B5FA5";

        public struct Biome
        {
            public string Zh;
            public string En;
            // 地图签名里的字符; 'W' 用于城塞(游戏中读作 THE CITADEL)
            public char Sig;
            // 群系名文本着色色值 (不含 #)
            public string Hex;

            public Biome(string zh, string en, char sig, string hex)
            {
                Zh = zh;
                En = en;
                Sig = sig;
                Hex = hex;
            }
        }

        public static readonly Biome[] All =
        {
            new Biome("海岸",     "SHORE",       'S', "F2C14E"),
            new Biome("雨林",     "TROPICS",     'T', "3FB56B"),
            new Biome("森蕈",     "ROOTS",       'R', "9B6B4F"),
            new Biome("雪山",     "ALPINE",      'A', "8ECAE6"),
            new Biome("方山",     "MESA",        'M', "E07A3F"),
            new Biome("火山",     "CALDERA",     'V', "D7263D"),
            new Biome("熔炉",     "THE KILN",    'K', "9D3031"),
            new Biome("雾沼",     "GLOOM",       'G', "7B5EA7"),
            new Biome("城塞",     "THE CITADEL", 'W', "8590A7"),
            new Biome("顶峰",     "PEAK",        'P', DefaultHex),
            new Biome("天底",     "NADIR",       'N', "889FF5")
        };

        public static int Count { get { return All.Length; } }

        public static string Label(int index, bool chinese)
        {
            if (index < 0 || index >= All.Length) return "";
            return chinese ? All[index].Zh : All[index].En;
        }

        public static string[] Labels(bool chinese)
        {
            string[] result = new string[All.Length];
            for (int i = 0; i < All.Length; i++)
            {
                result[i] = chinese ? All[i].Zh : All[i].En;
            }
            return result;
        }

        // 从地图签名字符查回群系索引, 找不到返回 -1
        public static int IndexOfSig(char sig)
        {
            for (int i = 0; i < All.Length; i++)
            {
                if (All[i].Sig == sig) return i;
            }
            return -1;
        }

        // 判断某个群系是否出现在该地图的签名串里 (签名串形如 "STAMD")
        public static bool SignatureContains(string biomeSignature, int biomeIndex)
        {
            if (string.IsNullOrEmpty(biomeSignature)) return false;
            if (biomeIndex < 0 || biomeIndex >= All.Length) return false;
            char sig = All[biomeIndex].Sig;
            return biomeSignature.IndexOf(sig) >= 0;
        }

        public static string HexOf(int index)
        {
            if (index < 0 || index >= All.Length) return DefaultHex;
            string hex = All[index].Hex;
            return string.IsNullOrEmpty(hex) ? DefaultHex : hex;
        }

        // 用本局真实赛段段名拼出 4 槽位路线签名 (空槽位用 X 占位)
        // 火山/熔炉与雾沼/城塞共用同一槽位
        public static string SignatureFromSegments(IList<BiomeSegment> segments)
        {
            if (segments == null || segments.Count == 0) return "";
            List<string> keys = new List<string>(segments.Count);
            for (int i = 0; i < segments.Count; i++) keys.Add(segments[i].Key);
            return SignatureFromKeys(keys);
        }

        // 从段名列表推导 4 槽位路线签名 (空槽位用 X 占位)
        public static string SignatureFromKeys(IList<string> keys)
        {
            if (keys == null || keys.Count == 0) return "";
            char[] slots = new char[] { 'X', 'X', 'X', 'X' };
            bool any = false;
            for (int i = 0; i < keys.Count; i++)
            {
                string key = keys[i];
                if (string.IsNullOrEmpty(key)) continue;
                int idx = IndexOfEnglish(key);
                if (idx < 0) continue;
                char sig = All[idx].Sig;
                int slot = -1;
                if (sig == 'S') slot = 0;
                else if (sig == 'T' || sig == 'R') slot = 1;
                else if (sig == 'A' || sig == 'M') slot = 2;
                else if (sig == 'V' || sig == 'G' || sig == 'K' || sig == 'W') slot = 3;
                if (slot < 0) continue;
                if (slots[slot] == 'X') slots[slot] = sig;
                any = true;
            }
            return any ? new string(slots) : "";
        }

        // 群系名着色文本 (富文本)
        public static string ColoredLabel(int index, bool chinese)
        {
            if (index < 0 || index >= All.Length) return "";
            return PcsrColors.Wrap(HexOf(index), Label(index, chinese));
        }

        public static string ColoredLabelBold(int index, bool chinese)
        {
            if (index < 0 || index >= All.Length) return "";
            return PcsrColors.WrapBold(HexOf(index), Label(index, chinese));
        }

        public static string[] ColoredLabels(bool chinese)
        {
            string[] result = new string[All.Length];
            for (int i = 0; i < All.Length; i++)
            {
                result[i] = ColoredLabel(i, chinese);
            }
            return result;
        }

        // 按英文段名/key 反查群系索引, 找不到返回 -1
        public static int IndexOfEnglish(string key)
        {
            if (string.IsNullOrEmpty(key)) return -1;
            string normalized = key.Trim().ToUpperInvariant();
            if (normalized.Length == 0) return -1;
            for (int i = 0; i < All.Length; i++)
            {
                if (string.Equals(All[i].En, normalized, StringComparison.Ordinal)) return i;
            }
            return -1;
        }

        // 段名着色: 优先用稳定英文 key, 缺失时按本地化段名反查
        public static string ColoredByKey(string key, string fallbackLabel, bool chinese)
        {
            int idx = IndexOfEnglish(key);
            if (idx < 0 && !string.IsNullOrEmpty(fallbackLabel))
            {
                string n = fallbackLabel.Trim();
                for (int i = 0; i < All.Length; i++)
                {
                    if (string.Equals(All[i].Zh, n, StringComparison.OrdinalIgnoreCase)
                        || string.Equals(All[i].En, n, StringComparison.OrdinalIgnoreCase))
                    {
                        idx = i;
                        break;
                    }
                }
            }
            return idx >= 0 ? ColoredLabel(idx, chinese) : (fallbackLabel ?? "");
        }

        // 地图签名串按字符着色 (例如 "STAMD")
        public static string ColorizeSignature(string signature)
        {
            if (string.IsNullOrEmpty(signature)) return "";
            System.Text.StringBuilder sb = new System.Text.StringBuilder(signature.Length * 24);
            for (int i = 0; i < signature.Length; i++)
            {
                char c = signature[i];
                int idx = IndexOfSig(char.ToUpperInvariant(c));
                if (idx >= 0) sb.Append(PcsrColors.Wrap(HexOf(idx), c.ToString()));
                else sb.Append(c);
            }
            return sb.ToString();
        }

        // 给任意文本里出现的群系名上色; 找不到则原样返回
        public static string ColorizeInText(string text, int biomeIndex, bool chinese)
        {
            if (string.IsNullOrEmpty(text)) return "";
            if (biomeIndex < 0 || biomeIndex >= All.Length) return text;
            string name = Label(biomeIndex, chinese);
            if (string.IsNullOrEmpty(name)) return text;
            int at = text.IndexOf(name, StringComparison.Ordinal);
            if (at < 0)
            {
                string en = All[biomeIndex].En;
                int enAt = text.IndexOf(en, StringComparison.OrdinalIgnoreCase);
                if (enAt < 0) return text;
                return text.Substring(0, enAt)
                    + PcsrColors.Wrap(HexOf(biomeIndex), text.Substring(enAt, en.Length))
                    + text.Substring(enAt + en.Length);
            }
            return text.Substring(0, at)
                + PcsrColors.Wrap(HexOf(biomeIndex), name)
                + text.Substring(at + name.Length);
        }
    }
}
