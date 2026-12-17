namespace PeakCSR
{
    // 玩法维度: 与赛制/天阶/计分正交, 用于匹配隔离、PB 台账与 ELO 倍率
    public enum PcsrPlaystyle
    {
        Standard = 0,
        // 纯体术: 禁止开箱/开雕像, 只能靠场景自然刷新物与个人操作
        PureBody = 1
    }

    public static class Playstyles
    {
        // 房间魔数为后续玩法预留到下标 2; 当前仅 Standard / PureBody 可用
        public const int ReservedMaxIndex = 2;

        public static bool IsKnown(PcsrPlaystyle playstyle)
        {
            return playstyle == PcsrPlaystyle.Standard || playstyle == PcsrPlaystyle.PureBody;
        }

        public static PcsrPlaystyle Clamp(PcsrPlaystyle playstyle)
        {
            if (playstyle == PcsrPlaystyle.PureBody) return PcsrPlaystyle.PureBody;
            return PcsrPlaystyle.Standard;
        }

        // 线上传来的原始整数: 不认识的玩法统一当标准玩法处理
        public static PcsrPlaystyle FromInt(int value)
        {
            if (value == (int)PcsrPlaystyle.PureBody) return PcsrPlaystyle.PureBody;
            return PcsrPlaystyle.Standard;
        }

        // 房间魔数解析用: 只判断是否落在预留范围内
        public static bool IsEncodableIndex(int index)
        {
            return index >= 0 && index <= ReservedMaxIndex;
        }
    }
}
