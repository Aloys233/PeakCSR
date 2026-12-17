namespace PeakCSR
{
    // 房间魔数契约 (线上同版本客户端互认 PCSR 房间的唯一依据)
    //
    // offset 分配:
    //   每种玩法占 60:
    //     0..29  = 计分房, 30..59 = 非计分房
    //     内部再按 赛制下标 * 10 + (天阶 - MinAscent) 排布
    //   offset = 玩法下标 * 60 + (rated ? 0 : 30) + 赛制下标 * 10 + (天阶 - MinAscent)
    //
    // 使用 BaseAutoEndMagicMs (150000), 与 RANKED 的自动收房档位
    // { 0, 30000, 60000, 120000, 180000, 300000, 600000 } 均保持安全间隔
    //
    // 协议 v3 起旧客户端已由版本闸门拦下, 旧的 30000 / 90000 基址只读兼容已移除
    public static class RoomMagicCodec
    {
        public const int BaseAutoEndMagicMs = 150000;

        public const int RatedOffsetSpan = 30;
        public const int PlaystyleOffsetSpan = 60;
        // 最多容纳 3 种玩法 (下标 0..2), 当前使用 0..1
        public const int MagicSpan = PlaystyleOffsetSpan * (Playstyles.ReservedMaxIndex + 1);
        public const int MinAscent = -1;
        public const int MaxAscent = 8;

        public static int ClampAscent(int ascent)
        {
            if (ascent < MinAscent) return MinAscent;
            if (ascent > MaxAscent) return MaxAscent;
            return ascent;
        }

        // 难度档位 -1..8 编码为 0..9 塞进魔数个位
        public static int EncodeAscent(int ascent)
        {
            return ClampAscent(ascent) - MinAscent;
        }

        public static int DecodeAscent(int code)
        {
            int c = code < 0 ? 0 : (code > 9 ? 9 : code);
            return c + MinAscent;
        }

        // 写入魔数: 玩法维度优先编码, 缺省为标准玩法
        public static int GetMagicAutoEndMs(PcsrRuleFormat format, int ascent, bool rated = true,
            PcsrPlaystyle playstyle = PcsrPlaystyle.Standard)
        {
            int fmtIdx = (int)format;
            if (fmtIdx < 0) fmtIdx = 0;
            if (fmtIdx > 2) fmtIdx = 2;
            int playIdx = (int)playstyle;
            if (playIdx < 0) playIdx = 0;
            if (playIdx > Playstyles.ReservedMaxIndex) playIdx = Playstyles.ReservedMaxIndex;
            int offset = playIdx * PlaystyleOffsetSpan + fmtIdx * 10 + EncodeAscent(ascent);
            if (!rated) offset += RatedOffsetSpan;
            return BaseAutoEndMagicMs + offset;
        }

        // 严格判定: 这是否是本版本写入的 PCSR 魔数 (区间内 + 结构自洽)
        public static bool IsCurrentCsrMagicMs(int autoEndMs)
        {
            if (!IsWithinNewRange(autoEndMs)) return false;
            return TryParseCore(autoEndMs - BaseAutoEndMagicMs, out _, out _, out _, out _);
        }

        // 兼容旧名: 当前只有一套基址, 与严格判定同义
        public static bool IsCsrMagicMs(int autoEndMs)
        {
            return IsCurrentCsrMagicMs(autoEndMs);
        }

        private static bool IsWithinNewRange(int autoEndMs)
        {
            return autoEndMs >= BaseAutoEndMagicMs && autoEndMs < BaseAutoEndMagicMs + MagicSpan;
        }

        // 从魔数还原赛制、难度、计分属性与玩法
        public static void ParseMagicAutoEndMs(int autoEndMs, out PcsrRuleFormat format, out int ascent,
            out bool rated, out PcsrPlaystyle playstyle)
        {
            int offset = autoEndMs - BaseAutoEndMagicMs;
            PcsrRuleFormat f;
            int a;
            bool r;
            PcsrPlaystyle p;
            if (!TryParseCore(offset, out f, out a, out r, out p))
            {
                // 结构不自洽: 保守地当成最低档计分标准房, 而不是抛异常打断上层
                ClampOffset(ref offset);
                int playIdx = offset / PlaystyleOffsetSpan;
                int within = offset % PlaystyleOffsetSpan;
                bool rr = within < RatedOffsetSpan;
                int eff = rr ? within : within - RatedOffsetSpan;
                f = (PcsrRuleFormat)System.Math.Min(2, eff / 10);
                a = DecodeAscent(eff % 10);
                r = rr;
                p = Playstyles.FromInt(playIdx);
                format = f;
                ascent = a;
                rated = r;
                playstyle = p;
                return;
            }
            format = f;
            ascent = a;
            rated = r;
            playstyle = p;
        }

        // 兼容旧签名: 只要赛制与难度
        public static void ParseMagicAutoEndMs(int autoEndMs, out PcsrRuleFormat format, out int ascent)
        {
            bool rated;
            PcsrPlaystyle playstyle;
            ParseMagicAutoEndMs(autoEndMs, out format, out ascent, out rated, out playstyle);
        }

        // 兼容旧签名: 只要赛制/难度/计分
        public static void ParseMagicAutoEndMs(int autoEndMs, out PcsrRuleFormat format, out int ascent, out bool rated)
        {
            PcsrPlaystyle playstyle;
            ParseMagicAutoEndMs(autoEndMs, out format, out ascent, out rated, out playstyle);
        }

        // offset -> (赛制, 天阶, 是否计分, 玩法)
        private static bool TryParseCore(int offset, out PcsrRuleFormat format, out int ascent, out bool rated,
            out PcsrPlaystyle playstyle)
        {
            format = PcsrRuleFormat.StandardAllPeak;
            ascent = 0;
            rated = true;
            playstyle = PcsrPlaystyle.Standard;

            if (offset < 0 || offset >= MagicSpan) return false;

            int playIdx = offset / PlaystyleOffsetSpan;
            if (!Playstyles.IsEncodableIndex(playIdx)) return false;

            int within = offset % PlaystyleOffsetSpan;
            rated = within < RatedOffsetSpan;
            int eff = rated ? within : within - RatedOffsetSpan;
            if (eff < 0 || eff >= RatedOffsetSpan) return false;

            int fmtIdx = eff / 10;
            int ascentCode = eff % 10;
            if (fmtIdx < 0 || fmtIdx > 2) return false;

            PcsrRuleFormat fmt = (PcsrRuleFormat)fmtIdx;
            ascent = DecodeAscent(ascentCode);

            bool inRange;
            switch (fmt)
            {
                case PcsrRuleFormat.StandardAllPeak:
                    inRange = ascent >= MinAscent && ascent <= 0;
                    break;
                case PcsrRuleFormat.HardcoreAscent4:
                    inRange = ascent >= 1 && ascent <= MaxAscent;
                    break;
                default:
                    inRange = ascent >= MinAscent && ascent <= MaxAscent;
                    break;
            }
            if (!inRange) return false;

            format = fmt;
            playstyle = (PcsrPlaystyle)playIdx;
            return true;
        }

        private static void ClampOffset(ref int offset)
        {
            if (offset < 0) offset = 0;
            if (offset >= MagicSpan) offset = MagicSpan - 1;
        }

        // 用 天阶 + 路线 反推房间赛制: 天阶 0/-1 且无路线 = 全山, 有路线 = 单群系, 其余高难天阶
        public static bool TryDecodeRuleset(int ascent, int route, out PcsrRuleFormat format, out int decodedAscent)
        {
            decodedAscent = ClampAscent(ascent);
            if (route > 0)
            {
                format = PcsrRuleFormat.BiomeSprint;
                return true;
            }
            if (ascent >= 1)
            {
                format = PcsrRuleFormat.HardcoreAscent4;
                return true;
            }
            format = PcsrRuleFormat.StandardAllPeak;
            return true;
        }
    }
}
