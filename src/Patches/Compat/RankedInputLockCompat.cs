using System;
using System.Reflection;
using HarmonyLib;
using RankedPeak.Live;
using RankedPeak.Services;
using RankedPeak.Ui;

namespace PeakCSR
{
    // PEAK 3.2.0 删掉了 CharacterInput.selectBackpackWasPressed
    // RANKED 1.6.0 的 RaceInputLockPatch.SamplePostfix 仍引用该字段, 导致 CharacterInput.Sample 的 Harmony 包装
    // 每次 JIT 都抛 MissingFieldException, CharacterMovement.Update 的后半段 (CameraLook/TryToJump/CalculateWorldMovementDir)
    // 全部被中断: 有行走动画却无位移、不能跳、不能转视角
    // 这里只在字段确实缺失时摘掉那个失效 postfix, 再用 3.2.0 的字段布局补一个等价实现
    internal static class RankedSamplePostfixCompat
    {
        public static bool Active { get; private set; }

        public static void Install(Harmony harmony)
        {
            try
            {
                if (harmony == null) return;
                // 3.2.0 以下字段仍在, RANKED 原补丁能正常工作
                if (AccessTools.Field(typeof(CharacterInput), "selectBackpackWasPressed") != null) return;

                MethodInfo sample = AccessTools.Method(typeof(CharacterInput), "Sample", new Type[] { typeof(bool) });
                if (sample == null) return;

                MethodInfo postfix = FindRankedPostfix(sample);
                if (postfix == null)
                {
                    PcsrLog.LogWarning("[PeakCSR] 未找到 RANKED 的 RaceInputLockPatch.SamplePostfix, 跳过输入兼容修复。");
                    return;
                }

                harmony.Unpatch(sample, postfix);
                Active = true;
                PcsrLog.LogInfo("[PeakCSR] 已解除 RANKED 失效的 RaceInputLockPatch (PEAK 3.2.0 移除了 selectBackpackWasPressed), 改用内置兼容实现。");
            }
            catch (Exception ex)
            {
                PcsrLog.LogWarning("[PeakCSR] 输入锁兼容修复失败: " + ex.Message);
            }
        }

        private static MethodInfo FindRankedPostfix(MethodBase sample)
        {
            // 先按类型名直接找, 找不到再扫 Sample 上的 postfix 列表兜底
            Type type = AccessTools.TypeByName("RankedPeak.Patches.RaceInputLockPatch");
            if (type != null)
            {
                MethodInfo m = AccessTools.Method(type, "SamplePostfix");
                if (m != null) return m;
            }
            Patches info = Harmony.GetPatchInfo(sample);
            if (info == null) return null;
            for (int i = 0; i < info.Postfixes.Count; i++)
            {
                Patch p = info.Postfixes[i];
                MethodInfo pm = p != null ? p.PatchMethod : null;
                if (pm != null && pm.DeclaringType != null
                    && pm.DeclaringType.Name == "RaceInputLockPatch"
                    && pm.Name == "SamplePostfix")
                {
                    return pm;
                }
            }
            return null;
        }
    }

    // 等价于 RANKED 1.6.0 的 SamplePostfix, 不再写已删除的 selectBackpackWasPressed
    [HarmonyPatch(typeof(CharacterInput), "Sample")]
    public static class RankedSamplePostfixCompatPatch
    {
        // ResetInput 是 internal, 只能反射调用
        private static MethodInfo _resetInput;

        public static void Postfix(CharacterInput __instance)
        {
            if (!RankedSamplePostfixCompat.Active) return;
            if (__instance == null) return;
            try
            {
                bool typingActive = LiveChatOverlay.TypingActive;
                if (!RaceInputLock.IsLocked && !typingActive) return;

                if (_resetInput == null) _resetInput = AccessTools.Method(typeof(CharacterInput), "ResetInput");
                if (_resetInput != null) _resetInput.Invoke(__instance, null);
                __instance.scrollInput = 0f;
                __instance.sprintToggleIsPressed = false;
                __instance.selectSlotForwardWasPressed = false;
                __instance.selectSlotBackwardWasPressed = false;
                __instance.unselectSlotWasPressed = false;
                __instance.scrollForwardWasPressed = false;
                __instance.scrollBackwardWasPressed = false;
                __instance.scrollForwardIsPressed = false;
                __instance.scrollBackwardIsPressed = false;
                if (SpectatorService.Instance != null && SpectatorService.Instance.Active)
                {
                    __instance.pauseWasPressed = false;
                }
                if (typingActive)
                {
                    __instance.pingWasPressed = false;
                }
            }
            catch (Exception ex)
            {
                if (DiagOnce.First("compat.samplepostfix"))
                {
                    PcsrLog.LogWarning("[PeakCSR] 输入锁兼容补丁异常: " + DiagOnce.Describe(ex, "compat.samplepostfix"));
                }
            }
        }
    }
}
