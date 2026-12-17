using RankedPeak.Ui.Native;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace PeakCSR
{
    // 资料卡纯展示格式化工具 (无实例状态, 可单测)
    public static class ProfileCardFormatting
    {
        // PB 表格列 (相对行左缘), 表头与数据行共用同一组常量
        // 5 列: 群系 | 冲刺PB | 达成时间 | 赛段PB | 达成时间
        public const float PbColSprint = 120f;
        public const float PbColSprintAt = 240f;
        public const float PbColSegment = 400f;
        public const float PbColSegmentAt = 520f;
        // 列宽基准: 窗口 840 - body 左右 26*2 = 788
        public const float PbInner = 788f;

        public static string FormatPb(long ms)
        {
            return ms > 0 ? PcsrColors.WrapNum(PcsrColors.Positive, CsrFormat.FormatClockMs(ms))
                          : PcsrColors.Wrap(PcsrColors.Muted, "--:--.---");
        }

        // 平均完赛时间: 整局类只看胜局完赛, 所以样本就是完赛次数
        // 没有样本时与"未达成"同样处理, 语义由位置表达, 不单独加标题
        public static string FormatAverage(long avgMs, int samples)
        {
            if (avgMs <= 0 || samples <= 0) return PcsrColors.Wrap(PcsrColors.Muted, "--:--.---");
            return PcsrColors.WrapNum(PcsrColors.Positive, CsrFormat.FormatClockMs(avgMs));
        }

        // 平均视图里"次列"显示样本数, 与最佳视图的达成时间同列同宽
        // withSuffix: 卡片主数值旁需要说明这是完赛次数, 表格列里只写数字
        public static string FormatSamples(int samples, bool withSuffix = false)
        {
            if (samples <= 0) return PcsrColors.Wrap(PcsrColors.Muted, CsrLoc.T("profile.pb.at_unset"));
            string text = withSuffix ? CsrLoc.T("profile.avg.samples", samples) : samples.ToString();
            return PcsrColors.Wrap(PcsrColors.Muted, text);
        }

        // 天阶卡 / 主卡在平均视图下的小字: "完成次数 N"
        public static string FormatRuns(int samples)
        {
            if (samples <= 0) return PcsrColors.Wrap(PcsrColors.Muted, CsrLoc.T("profile.pb.at_unset"));
            return PcsrColors.Wrap(PcsrColors.Muted, CsrLoc.T("profile.avg.runs", samples));
        }

        // 达成时间单元格: 没有成绩就没有时间; 有成绩但云端老数据缺时间时用 -- 占位
        public static string FormatAtCell(long pbMs, long atMs)
        {
            if (pbMs <= 0) return PcsrColors.Wrap(PcsrColors.Muted, CsrLoc.T("profile.pb.at_unset"));
            string text = CsrFormat.FormatAchievedAt(atMs);
            return PcsrColors.Wrap(PcsrColors.Muted,
                string.IsNullOrEmpty(text) ? CsrLoc.T("profile.pb.at_unset") : text);
        }

        // 卡片内的达成时间 (全山/天阶): 只有真的达成了才显示
        public static string FormatAchievedAt(long pbMs, long atMs)
        {
            if (pbMs <= 0) return "";
            string text = CsrFormat.FormatAchievedAt(atMs);
            if (string.IsNullOrEmpty(text)) return "";
            return PcsrColors.WrapNum(PcsrColors.Muted, CsrLoc.T("profile.pb.at", text));
        }

        public static string PbColumn(float x, string text)
        {
            int pct = Mathf.Clamp(Mathf.RoundToInt(x / PbInner * 100f), 0, 99);
            return "<pos=" + pct + "%>" + text;
        }

        // 4 个次级列名同一批传入: 最佳视图是两次"达成时间", 平均视图是两次"完赛次数"
        public static string BuildTableHeader(string sprintCol, string segmentCol, string sprintAtCol, string segmentAtCol)
        {
            return CsrLoc.T("profile.pb.table_header")
                + PbColumn(PbColSprint, sprintCol)
                + PbColumn(PbColSprintAt, sprintAtCol)
                + PbColumn(PbColSegment, segmentCol)
                + PbColumn(PbColSegmentAt, segmentAtCol);
        }

        // hex 串转 Color (PcsrColors 只提供 rich text 用的 hex 常量)
        public static Color HexColor(string hex)
        {
            Color c;
            return ColorUtility.TryParseHtmlString("#" + hex, out c) ? c : Color.white;
        }

        // 切换按钮: 选中 = 蓝底白字, 未选中 = 灰底白字
        public static void ApplyModeButtonStyle(Button pill, bool selected)
        {
            if (pill == null) return;
            // CreatePill 的底图不一定就在按钮本体上, targetGraphic 才是真正被染色的那张
            Image img = pill.targetGraphic as Image;
            if (img == null) img = pill.GetComponent<Image>();
            if (img != null)
            {
                // 默认的 ColorTint 会在鼠标状态切换时覆盖手动设色, 关掉才能稳定显示选中态
                pill.transition = Selectable.Transition.None;
                // 未选中用 PillIdle 灰 (与设置页开关按钮同色), 浅底上仍然清晰
                img.color = selected ? HexColor(PcsrColors.AccentBlue) : PeakWindowStyle.PillIdle;
            }
            TextMeshProUGUI label = pill.GetComponentInChildren<TextMeshProUGUI>(true);
            if (label != null)
            {
                label.color = selected ? Color.white : new Color(0.97f, 0.98f, 1f, 1f);
                label.fontStyle = selected ? FontStyles.Bold : FontStyles.Normal;
            }
        }

        public static void SetPillText(Button pill, string text)
        {
            if (pill == null) return;
            TextMeshProUGUI label = pill.GetComponentInChildren<TextMeshProUGUI>(true);
            if (label != null) label.text = text;
        }

        // isSelf 时"最常玩难度/模式"取本地推导结果
        public static string BuildFavoriteLine(CloudProfile p, bool isSelf)
        {
            bool zh = CsrLoc.Current == CsrLanguage.ZhCn;
            string favMap = p.FavoriteMap >= 0 && p.FavoriteMap < PcsrBiomes.Count
                ? PcsrBiomes.ColoredLabelBold(p.FavoriteMap, zh)
                : CsrLoc.T("profile.no_data");
            string dislikeMap = p.DislikedMap >= 0 && p.DislikedMap < PcsrBiomes.Count
                ? PcsrBiomes.ColoredLabelBold(p.DislikedMap, zh)
                : CsrLoc.T("profile.no_data");

            int favAscent = p.FavoriteAscent;
            int favFormat = p.FavoriteFormat;
            if (isSelf)
            {
                MatchCoordinator mc = MatchCoordinator.Instance;
                if (mc != null)
                {
                    // Profile.FavoriteAscent/Format 已是 Effective (按场次统计推导)
                    if (mc.Profile.FavoriteAscent > -900) favAscent = mc.Profile.FavoriteAscent;
                    if (mc.Profile.FavoriteFormat >= 0) favFormat = mc.Profile.FavoriteFormat;
                }
            }
            string favAsc = favAscent > -900 ? MatchNaming.GetAscentDisplayName(favAscent) : CsrLoc.T("profile.no_data");
            string favFmt = favFormat >= 0
                ? MatchNaming.GetFormatDisplayName((PcsrRuleFormat)favFormat, 0)
                : CsrLoc.T("profile.no_data");

            return CsrLoc.T("profile.favorite",
                favMap,
                dislikeMap,
                PcsrColors.WrapBold(PcsrColors.StreakNeutral, favAsc),
                PcsrColors.WrapBold(PcsrColors.StreakNeutral, favFmt));
        }
    }
}
