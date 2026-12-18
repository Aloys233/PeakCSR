using HarmonyLib;
using RankedPeak.Timer;

namespace PeakCSR
{
    // 修 RANKED 在天底完赛时把最后一段命名为 PEAK 的问题
    //
    // RANKED 的 NadirDisplayName 用 progressPoints[currentSegment] 当段名,
    // 但跳入天底后 currentSegment 指向的是 PEAK 点(末点前一位), 于是显示成 PEAK;
    // 真正进入天底时应固定为 NADIR
    [HarmonyPatch(typeof(RaceTimer), "FinishRun")]
    public static class RankedNadirNamePatch
    {
        public static void Prefix(ref string finalSegmentName)
        {
            try
            {
                if (!MatchCoordinator.IsCurrentPeakCsrMatch()) return;
                MapHandler map = MapHandler.Instance;
                if (map == null || !map.inNadir) return;
                finalSegmentName = "NADIR";
            }
            catch
            {
            }
        }
    }
}
