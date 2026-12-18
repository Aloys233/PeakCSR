using System;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using HarmonyLib;
using RankedPeak.Live;
using RankedPeak.Ui;
using RankedPeak.Ui.Native;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace PeakCSR
{
    // RANKED 左下角聊天室历史回滚增强
    //
    // 原版 LiveChatOverlay._entries 只保留 64 条且 Render() 永远从最新一条倒序铺满 160px 即止,
    // 旧消息被新消息顶出视口后无法再查看。
    //
    // 本补丁不改动非打字态的淡出与预览行为, 仅在打开聊天框 (打字态) 时提供:
    //   1. 历史归档扩容: 截留原版 64 条上限淘汰出的旧消息, 总历史上限扩展至 200 条 (切房自动清空)
    //   2. 向上平滑展开视口: 保持底边与输入框位置不动, 历史区向上多展开至最多 300px
    //   3. 滚轮与键盘回滚: 鼠标滚轮 (按住 Shift 加速)、PageUp/PageDown、↑/↓、Home/End (自动避让中文 IME 候选态)
    //   4. 阅读位置锚定: 向上回看时新消息到达不顶走当前视野, 顶栏提示未读条数, 滚动条实时指示位置
    internal static class LiveChatHistorySupport
    {
        private const int VanillaHistoryCap = 64;
        private const int ArchiveCap = 136; // 136 + 64 = 200 条历史

        private const float PanelWidth = 460f;
        private const float PanelPadding = 10f;
        private const float VanillaHistoryHeight = 160f;
        private const float VanillaInnerWidth = 440f;
        private const float WritingInnerWidth = 428f;
        private const float ExpandHeight = 140f;
        private const float TopScreenMargin = 12f;

        private const float HeaderTopGap = 6f;
        private const float HeaderHeight = 20f;
        private const float HeaderBottomGap = 4f;
        private const float HeaderMinTop = HeaderTopGap + HeaderHeight + HeaderBottomGap;

        private const float ScrollbarX = 444f;
        private const float ScrollbarWidth = 5f;
        private const float MinThumbHeight = 22f;

        private const int MaxVisibleRows = 16;
        private const float KeyRepeatDelay = 0.35f;
        private const float KeyRepeatInterval = 0.07f;

        private static readonly Color BgWritingColor = new Color(0.05f, 0.06f, 0.08f, 0.92f);
        private static readonly Color TextBodyColor = new Color(0.96f, 0.97f, 0.98f, 1f);
        private static readonly Color RowChipColor = new Color(0f, 0f, 0f, 0.55f);

        private static readonly Color HeaderIdleColor = new Color(0.72f, 0.76f, 0.82f, 0.88f);
        private static readonly Color HeaderViewingColor = new Color(1f, 0.85f, 0.42f, 0.98f);
        private static readonly Color HeaderUnreadColor = new Color(0.42f, 0.92f, 0.56f, 1f);
        private static readonly Color HeaderDividerColor = new Color(1f, 1f, 1f, 0.12f);

        private static readonly Color TrackColor = new Color(1f, 1f, 1f, 0.10f);
        private static readonly Color ThumbIdleColor = new Color(0.76f, 0.82f, 0.89f, 0.50f);
        private static readonly Color ThumbActiveColor = new Color(1f, 0.85f, 0.42f, 0.85f);

        private delegate string MeasureFn(LiveChatOverlay inst, ChatEntry entry, float width);
        private delegate void RenderInputFn(LiveChatOverlay inst, float now, float inner);
        private delegate void PlaceImeFn(LiveChatOverlay inst, RectTransform anchor);
        private delegate void SetRowVisibleFn(LiveChatOverlay inst, int index, bool visible);

        private static readonly ConditionalWeakTable<LiveChatOverlay, OverlayState> States
            = new ConditionalWeakTable<LiveChatOverlay, OverlayState>();

        private static bool _bindAttempted;
        private static bool _bindReady;

        private static AccessTools.FieldRef<LiveChatOverlay, List<ChatEntry>> _entriesRef;
        private static AccessTools.FieldRef<LiveChatOverlay, StringBuilder> _composingRef;
        private static AccessTools.FieldRef<LiveChatOverlay, RectTransform> _panelRef;
        private static AccessTools.FieldRef<LiveChatOverlay, Image> _backgroundRef;
        private static AccessTools.FieldRef<LiveChatOverlay, Image> _inputFillRef;
        private static AccessTools.FieldRef<LiveChatOverlay, List<TextMeshProUGUI>> _rowsRef;
        private static AccessTools.FieldRef<LiveChatOverlay, List<Image>> _rowChipsRef;
        private static AccessTools.FieldRef<LiveChatOverlay, TextMeshProUGUI> _inputLabelRef;
        private static AccessTools.FieldRef<LiveChatOverlay, TextMeshProUGUI> _hintLabelRef;
        private static AccessTools.FieldRef<LiveChatOverlay, bool> _writingRef;
        private static AccessTools.FieldRef<LiveChatOverlay, string> _historyRaceCodeRef;
        private static AccessTools.FieldRef<LiveChatOverlay, string> _lastCompositionRef;

        private static MeasureFn _measureFn;
        private static RenderInputFn _renderInputFn;
        private static PlaceImeFn _placeImeFn;
        private static SetRowVisibleFn _setRowVisibleFn;

        private sealed class OverlayState
        {
            public readonly List<ChatEntry> Archive = new List<ChatEntry>();
            public string LastRaceCode;
            public ChatEntry LastTailEntry;

            public int ScrollOffset;
            public int UnreadBelow;
            public int LastVisibleCount = 6;
            public bool WasWriting;

            public KeyCode RepeatKey = KeyCode.None;
            public float RepeatNextAt;

            public RectTransform AttachedPanel;
            public TextMeshProUGUI HeaderLabel;
            public Image HeaderDivider;
            public Image ScrollTrack;
            public Image ScrollThumb;

            public void ResetScroll()
            {
                ScrollOffset = 0;
                UnreadBelow = 0;
                RepeatKey = KeyCode.None;
                RepeatNextAt = 0f;
            }

            public void ClearAll()
            {
                Archive.Clear();
                LastTailEntry = null;
                ResetScroll();
            }
        }

        private static bool EnsureBindings()
        {
            if (_bindAttempted) return _bindReady;
            _bindAttempted = true;
            try
            {
                Type t = typeof(LiveChatOverlay);
                const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public;

                _entriesRef = AccessTools.FieldRefAccess<LiveChatOverlay, List<ChatEntry>>("_entries");
                _composingRef = AccessTools.FieldRefAccess<LiveChatOverlay, StringBuilder>("_composing");
                _panelRef = AccessTools.FieldRefAccess<LiveChatOverlay, RectTransform>("_panel");
                _backgroundRef = AccessTools.FieldRefAccess<LiveChatOverlay, Image>("_background");
                _inputFillRef = AccessTools.FieldRefAccess<LiveChatOverlay, Image>("_inputFill");
                _rowsRef = AccessTools.FieldRefAccess<LiveChatOverlay, List<TextMeshProUGUI>>("_rows");
                _rowChipsRef = AccessTools.FieldRefAccess<LiveChatOverlay, List<Image>>("_rowChips");
                _inputLabelRef = AccessTools.FieldRefAccess<LiveChatOverlay, TextMeshProUGUI>("_inputLabel");
                _hintLabelRef = AccessTools.FieldRefAccess<LiveChatOverlay, TextMeshProUGUI>("_hintLabel");
                _writingRef = AccessTools.FieldRefAccess<LiveChatOverlay, bool>("_writing");
                _historyRaceCodeRef = AccessTools.FieldRefAccess<LiveChatOverlay, string>("_historyRaceCode");
                _lastCompositionRef = AccessTools.FieldRefAccess<LiveChatOverlay, string>("_lastComposition");

                MethodInfo mMeasure = t.GetMethod("Measure", flags);
                MethodInfo mRenderInput = t.GetMethod("RenderInput", flags);
                MethodInfo mPlaceIme = t.GetMethod("PlaceImeWindow", flags);
                MethodInfo mSetRowVisible = t.GetMethod("SetRowVisible", flags);

                if (mMeasure != null) _measureFn = (MeasureFn)Delegate.CreateDelegate(typeof(MeasureFn), null, mMeasure);
                if (mRenderInput != null) _renderInputFn = (RenderInputFn)Delegate.CreateDelegate(typeof(RenderInputFn), null, mRenderInput);
                if (mPlaceIme != null) _placeImeFn = (PlaceImeFn)Delegate.CreateDelegate(typeof(PlaceImeFn), null, mPlaceIme);
                if (mSetRowVisible != null) _setRowVisibleFn = (SetRowVisibleFn)Delegate.CreateDelegate(typeof(SetRowVisibleFn), null, mSetRowVisible);

                _bindReady = _entriesRef != null
                    && _panelRef != null
                    && _backgroundRef != null
                    && _inputFillRef != null
                    && _rowsRef != null
                    && _rowChipsRef != null
                    && _inputLabelRef != null
                    && _hintLabelRef != null
                    && _writingRef != null
                    && _historyRaceCodeRef != null
                    && _measureFn != null
                    && _renderInputFn != null
                    && _placeImeFn != null
                    && _setRowVisibleFn != null;

                if (!_bindReady && DiagOnce.First("chat.history.bind"))
                {
                    PcsrLog.LogWarning("[PeakCSR] 聊天室历史回滚绑定未完整就绪, 已降级为 RANKED 原版渲染。");
                }
            }
            catch (Exception ex)
            {
                _bindReady = false;
                if (DiagOnce.First("chat.history.bind.ex"))
                {
                    PcsrLog.LogWarning("[PeakCSR] 聊天室历史回滚绑定异常: " + DiagOnce.Describe(ex, "chat.history.bind.ex"));
                }
            }
            return _bindReady;
        }

        private static OverlayState GetState(LiveChatOverlay inst)
        {
            OverlayState state;
            if (!States.TryGetValue(inst, out state))
            {
                state = new OverlayState();
                States.Add(inst, state);
            }
            return state;
        }

        // 在原版 OnEntry 向 _entries 追加并按 64 条裁剪之前, 将即将淘汰的旧条目转存进 Archive
        public static void BeforeOnEntry(LiveChatOverlay inst, ChatEntry entry)
        {
            if (inst == null || entry == null) return;
            if (!string.IsNullOrEmpty(entry.Body)
                && entry.Body.StartsWith(PcsrProtocol.PacketPrefix, StringComparison.Ordinal))
            {
                return;
            }
            if (!EnsureBindings()) return;

            OverlayState state = GetState(inst);
            List<ChatEntry> entries = _entriesRef(inst);
            if (entries == null) return;

            if (entries.Count >= VanillaHistoryCap)
            {
                int evictCount = entries.Count + 1 - VanillaHistoryCap;
                for (int i = 0; i < evictCount; i++)
                {
                    ChatEntry evicted = entries[i];
                    if (evicted != null) state.Archive.Add(evicted);
                }
                if (state.Archive.Count > ArchiveCap)
                {
                    state.Archive.RemoveRange(0, state.Archive.Count - ArchiveCap);
                }
            }

            // 玩家正在向上翻看历史时收到新消息: 锚定当前阅读位置并累记下方未读条数
            if (_writingRef(inst) && state.ScrollOffset > 0)
            {
                state.ScrollOffset++;
                state.UnreadBelow++;
            }

            state.LastTailEntry = entry;
        }

        // 每次 DropHistoryOnRaceChange 结束后同步房间号变化
        public static void AfterDropHistory(LiveChatOverlay inst)
        {
            if (inst == null || !EnsureBindings()) return;

            OverlayState state = GetState(inst);
            string code = _historyRaceCodeRef(inst);
            List<ChatEntry> entries = _entriesRef(inst);

            bool raceChanged = !string.Equals(code, state.LastRaceCode, StringComparison.Ordinal);
            bool entriesCleared = entries != null && entries.Count == 0 && state.Archive.Count > 0;
            if (raceChanged || entriesCleared)
            {
                state.LastRaceCode = code;
                state.ClearAll();
            }
        }

        public static void AfterStopWriting(LiveChatOverlay inst)
        {
            if (inst == null || !EnsureBindings()) return;
            OverlayState state = GetState(inst);
            state.WasWriting = false;
            state.ResetScroll();
        }

        // 返回 true 表示交给原版 Render; 返回 false 表示本补丁已完成渲染
        public static bool TryRender(LiveChatOverlay inst)
        {
            if (inst == null || !EnsureBindings()) return true;

            OverlayState state = GetState(inst);
            bool writing = _writingRef(inst);
            if (!writing || LiveChatOverlay.PreviewMode)
            {
                if (state.WasWriting)
                {
                    RestoreRowOverflow(_rowsRef(inst));
                }
                state.WasWriting = false;
                state.ResetScroll();
                SetChromeActive(state, false);
                return true;
            }

            RectTransform panel = _panelRef(inst);
            Image background = _backgroundRef(inst);
            List<ChatEntry> entries = _entriesRef(inst);
            List<TextMeshProUGUI> rows = _rowsRef(inst);
            List<Image> rowChips = _rowChipsRef(inst);
            if (panel == null || background == null || entries == null || rows == null || rowChips == null)
            {
                return true;
            }

            if (!state.WasWriting)
            {
                state.WasWriting = true;
                state.ResetScroll();
            }

            // 同步房间切换与绕过 OnEntry 的本地追加 (如 SeedHintOnce / 未连接提示)
            SyncHistoryDelta(inst, state, entries);

            // 展开高度: 保持底边和输入框屏幕位置不动, 只把历史区向上平滑展开
            Vector2 basePos = panel.anchoredPosition;
            float chatTopY = -basePos.y;
            float extra = Mathf.Min(ExpandHeight, Mathf.Max(0f, chatTopY - TopScreenMargin));
            if (extra > 0.01f)
            {
                panel.anchoredPosition = new Vector2(basePos.x, basePos.y + extra);
            }

            EnsureRowPoolCapacity(inst, panel, rows, rowChips);
            EnsureChrome(state, panel);

            int totalCount = state.Archive.Count + entries.Count;
            float minTop = HeaderMinTop;
            float historyBottom = PanelPadding + VanillaHistoryHeight + extra;
            float availHeight = Mathf.Max(20f, historyBottom - minTop);
            int maxSlots = rows.Count;

            int maxScroll = ComputeMaxScrollOffset(inst, state.Archive, entries, totalCount, availHeight, maxSlots);

            // 响应滚轮与键盘翻页
            HandleScrollInput(inst, state, maxScroll);
            state.ScrollOffset = Mathf.Clamp(state.ScrollOffset, 0, maxScroll);
            if (state.ScrollOffset <= 0)
            {
                state.UnreadBelow = 0;
            }
            else if (state.UnreadBelow > state.ScrollOffset)
            {
                state.UnreadBelow = state.ScrollOffset;
            }

            background.color = BgWritingColor;

            float now = Time.realtimeSinceStartup;
            float cursorY = historyBottom;
            int slot = 0;
            int endIndex = totalCount - 1 - state.ScrollOffset;
            int firstVisibleIndex = endIndex;

            for (int idx = endIndex; idx >= 0 && slot < maxSlots; idx--)
            {
                ChatEntry entry = GetEntryAt(state.Archive, entries, idx);
                if (entry == null) continue;

                if (!entry.Seen)
                {
                    entry.Seen = true;
                    entry.ReceivedAt = now;
                }

                string text = _measureFn(inst, entry, WritingInnerWidth);
                float h = Mathf.Max(20f, entry.LayoutHeight);
                if (slot > 0 && cursorY - h < minTop) break;

                float topY = Mathf.Max(minTop, cursorY - h);
                float drawH = Mathf.Max(20f, cursorY - topY);
                cursorY = topY;

                TextMeshProUGUI row = rows[slot];
                NativeUiFactory.Place((RectTransform)row.transform, PanelPadding, cursorY, WritingInnerWidth, drawH);
                row.overflowMode = (h > availHeight + 0.5f) ? TextOverflowModes.Truncate : TextOverflowModes.Overflow;
                row.text = text;
                row.alpha = 1f;
                if (!row.gameObject.activeSelf) row.gameObject.SetActive(true);

                Image chip = rowChips[slot];
                if (chip != null && chip.gameObject.activeSelf) chip.gameObject.SetActive(false);

                firstVisibleIndex = idx;
                slot++;
            }

            for (int k = slot; k < rows.Count; k++)
            {
                _setRowVisibleFn(inst, k, false);
            }

            state.LastVisibleCount = Mathf.Max(1, slot);

            UpdateChrome(state, totalCount, firstVisibleIndex, endIndex, slot, maxScroll, minTop, historyBottom);

            // 复用原版 RenderInput 绘制输入框、光标与提示, 再整体向下平移 extra 对齐底边
            _renderInputFn(inst, now, VanillaInnerWidth);
            if (extra > 0.01f)
            {
                ShiftInputDown(inst, panel, extra);
            }

            return false;
        }

        private static void SyncHistoryDelta(LiveChatOverlay inst, OverlayState state, List<ChatEntry> entries)
        {
            string code = _historyRaceCodeRef(inst);
            if (!string.Equals(code, state.LastRaceCode, StringComparison.Ordinal))
            {
                state.LastRaceCode = code;
                state.ClearAll();
            }

            if (entries.Count == 0)
            {
                if (state.Archive.Count > 0) state.ClearAll();
                return;
            }

            ChatEntry tail = entries[entries.Count - 1];
            if (object.ReferenceEquals(tail, state.LastTailEntry)) return;

            if (state.LastTailEntry != null && state.ScrollOffset > 0)
            {
                int added = 0;
                int total = state.Archive.Count + entries.Count;
                for (int idx = total - 1; idx >= 0; idx--)
                {
                    if (object.ReferenceEquals(GetEntryAt(state.Archive, entries, idx), state.LastTailEntry)) break;
                    added++;
                }
                if (added > 0 && added < total)
                {
                    state.ScrollOffset += added;
                    state.UnreadBelow += added;
                }
            }

            state.LastTailEntry = tail;
        }

        private static ChatEntry GetEntryAt(List<ChatEntry> archive, List<ChatEntry> entries, int index)
        {
            int aCount = archive.Count;
            if (index < aCount) return archive[index];
            int eIndex = index - aCount;
            if (eIndex >= 0 && eIndex < entries.Count) return entries[eIndex];
            return null;
        }

        // 计算允许的最大向上滚动条数: 滚到最顶时最老一条紧贴视口顶部, 不留大块空白
        private static int ComputeMaxScrollOffset(
            LiveChatOverlay inst, List<ChatEntry> archive, List<ChatEntry> entries,
            int totalCount, float availHeight, int maxSlots)
        {
            if (totalCount <= 1) return 0;

            float used = 0f;
            int minEndIndex = 0;
            int count = 0;
            for (int i = 0; i < totalCount && count < maxSlots; i++)
            {
                ChatEntry entry = GetEntryAt(archive, entries, i);
                if (entry == null) continue;
                _measureFn(inst, entry, WritingInnerWidth);
                float h = Mathf.Max(20f, entry.LayoutHeight);
                if (count > 0 && used + h > availHeight) break;
                used += h;
                minEndIndex = i;
                count++;
            }

            int maxScroll = (totalCount - 1) - minEndIndex;
            return maxScroll > 0 ? maxScroll : 0;
        }

        private static void HandleScrollInput(LiveChatOverlay inst, OverlayState state, int maxScroll)
        {
            if (maxScroll <= 0)
            {
                state.RepeatKey = KeyCode.None;
                return;
            }
            if (ModalGuard.AnyOpen) return;

            int delta = 0;

            // 1. 鼠标滚轮: 向上推 (y > 0) 回看更早历史, 向下拉 (y < 0) 朝底部移动
            float wheel = Input.mouseScrollDelta.y;
            if (Mathf.Abs(wheel) > 0.01f)
            {
                bool fast = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift);
                float mult = fast ? 5f : 2f;
                int step = Mathf.RoundToInt(wheel * mult);
                if (step == 0) step = wheel > 0f ? 1 : -1;
                delta += step;
            }

            // 2. 键盘翻页: 中文 IME 选词组合期间避让方向键/翻页键, 只保留滚轮
            if (!IsImeComposing(inst))
            {
                int pageStep = Mathf.Max(1, state.LastVisibleCount - 1);

                if (ConsumeRepeatableKey(state, KeyCode.PageUp)) delta += pageStep;
                else if (ConsumeRepeatableKey(state, KeyCode.PageDown)) delta -= pageStep;
                else if (ConsumeRepeatableKey(state, KeyCode.UpArrow)) delta += 1;
                else if (ConsumeRepeatableKey(state, KeyCode.DownArrow)) delta -= 1;

                if (Input.GetKeyDown(KeyCode.End) && state.ScrollOffset > 0)
                {
                    state.ScrollOffset = 0;
                    state.UnreadBelow = 0;
                    return;
                }

                // 仅在输入框为空时响应 Home 跳至最顶, 防止打字误触
                if (Input.GetKeyDown(KeyCode.Home) && IsInputEmpty(inst))
                {
                    state.ScrollOffset = maxScroll;
                    return;
                }
            }
            else
            {
                state.RepeatKey = KeyCode.None;
            }

            if (delta != 0)
            {
                state.ScrollOffset = Mathf.Clamp(state.ScrollOffset + delta, 0, maxScroll);
                if (state.ScrollOffset <= 0) state.UnreadBelow = 0;
            }
        }

        private static bool ConsumeRepeatableKey(OverlayState state, KeyCode key)
        {
            float now = Time.realtimeSinceStartup;
            if (Input.GetKeyDown(key))
            {
                state.RepeatKey = key;
                state.RepeatNextAt = now + KeyRepeatDelay;
                return true;
            }
            if (state.RepeatKey == key)
            {
                if (Input.GetKey(key))
                {
                    if (now >= state.RepeatNextAt)
                    {
                        state.RepeatNextAt = now + KeyRepeatInterval;
                        return true;
                    }
                }
                else
                {
                    state.RepeatKey = KeyCode.None;
                }
            }
            return false;
        }

        private static bool IsImeComposing(LiveChatOverlay inst)
        {
            try
            {
                string comp = Input.compositionString;
                if (!string.IsNullOrEmpty(comp)) return true;
            }
            catch
            {
            }
            if (_lastCompositionRef != null)
            {
                string last = _lastCompositionRef(inst);
                if (!string.IsNullOrEmpty(last)) return true;
            }
            return false;
        }

        private static bool IsInputEmpty(LiveChatOverlay inst)
        {
            if (_composingRef == null) return false;
            StringBuilder sb = _composingRef(inst);
            return sb == null || sb.Length == 0;
        }

        // 原版 BuildPanel 只建了 8 个槽位, 展开视口后按需补齐到 MaxVisibleRows
        private static void EnsureRowPoolCapacity(
            LiveChatOverlay inst, RectTransform panel,
            List<TextMeshProUGUI> rows, List<Image> rowChips)
        {
            if (rows.Count >= MaxVisibleRows) return;

            Image inputFill = _inputFillRef(inst);
            int insertIndex = inputFill != null ? inputFill.transform.GetSiblingIndex() : panel.childCount;

            while (rows.Count < MaxVisibleRows)
            {
                int i = rows.Count;

                Image chip = PeakWindowStyle.CreateSurface(panel, "Row" + i + "_Chip", RowChipColor, 5);
                NativeUiFactory.Place((RectTransform)chip.transform, 4f, PanelPadding, VanillaInnerWidth, 20f);
                chip.gameObject.SetActive(false);
                if (insertIndex >= 0 && insertIndex < panel.childCount)
                {
                    chip.transform.SetSiblingIndex(insertIndex++);
                }
                rowChips.Add(chip);

                TextMeshProUGUI row = PeakWindowStyle.CreateText(
                    panel, "Row" + i, string.Empty, 15f, TextBodyColor,
                    TextAlignmentOptions.TopLeft, false, 0f);
                row.textWrappingMode = TextWrappingModes.Normal;
                row.overflowMode = TextOverflowModes.Overflow;
                row.raycastTarget = false;
                NativeUiFactory.Place((RectTransform)row.transform, PanelPadding, PanelPadding, WritingInnerWidth, 20f);
                row.gameObject.SetActive(false);
                if (insertIndex >= 0 && insertIndex < panel.childCount)
                {
                    row.transform.SetSiblingIndex(insertIndex++);
                }
                rows.Add(row);
            }
        }

        private static void EnsureChrome(OverlayState state, RectTransform panel)
        {
            if (state.AttachedPanel == panel
                && state.HeaderLabel != null
                && state.HeaderDivider != null
                && state.ScrollTrack != null
                && state.ScrollThumb != null)
            {
                return;
            }

            state.AttachedPanel = panel;

            TextMeshProUGUI header = PeakWindowStyle.CreateText(
                panel, "PcsrHistoryHeader", string.Empty, 12f, HeaderIdleColor,
                TextAlignmentOptions.Left, false, 0f);
            header.textWrappingMode = TextWrappingModes.NoWrap;
            header.overflowMode = TextOverflowModes.Ellipsis;
            header.raycastTarget = false;
            NativeUiFactory.Place((RectTransform)header.transform, PanelPadding, HeaderTopGap, PanelWidth - PanelPadding * 2f, HeaderHeight);
            header.gameObject.SetActive(false);
            state.HeaderLabel = header;

            Image divider = PeakWindowStyle.CreateSurface(panel, "PcsrHistoryDivider", HeaderDividerColor, 1);
            NativeUiFactory.Place(divider.rectTransform, PanelPadding, HeaderTopGap + HeaderHeight + 1f, PanelWidth - PanelPadding * 2f, 1f);
            divider.gameObject.SetActive(false);
            state.HeaderDivider = divider;

            Image track = PeakWindowStyle.CreateSurface(panel, "PcsrHistoryTrack", TrackColor, 2);
            track.gameObject.SetActive(false);
            state.ScrollTrack = track;

            Image thumb = PeakWindowStyle.CreateSurface(panel, "PcsrHistoryThumb", ThumbIdleColor, 2);
            thumb.gameObject.SetActive(false);
            state.ScrollThumb = thumb;
        }

        private static void RestoreRowOverflow(List<TextMeshProUGUI> rows)
        {
            if (rows == null) return;
            for (int i = 0; i < rows.Count; i++)
            {
                TextMeshProUGUI row = rows[i];
                if (row != null && row.overflowMode != TextOverflowModes.Overflow)
                {
                    row.overflowMode = TextOverflowModes.Overflow;
                }
            }
        }

        private static void SetChromeActive(OverlayState state, bool active)
        {
            if (state.HeaderLabel != null && state.HeaderLabel.gameObject.activeSelf != active)
            {
                state.HeaderLabel.gameObject.SetActive(active);
            }
            if (state.HeaderDivider != null && state.HeaderDivider.gameObject.activeSelf != active)
            {
                state.HeaderDivider.gameObject.SetActive(active);
            }
            if (state.ScrollTrack != null && state.ScrollTrack.gameObject.activeSelf != active)
            {
                state.ScrollTrack.gameObject.SetActive(active);
            }
            if (state.ScrollThumb != null && state.ScrollThumb.gameObject.activeSelf != active)
            {
                state.ScrollThumb.gameObject.SetActive(active);
            }
        }

        private static void UpdateChrome(
            OverlayState state, int totalCount, int firstVisibleIndex, int endIndex,
            int visibleCount, int maxScroll, float minTop, float historyBottom)
        {
            if (state.HeaderLabel != null)
            {
                string label;
                Color color;

                if (state.ScrollOffset > 0 && state.UnreadBelow > 0)
                {
                    label = CsrLoc.T("chat.history.unread", firstVisibleIndex + 1, endIndex + 1, totalCount, state.UnreadBelow);
                    color = HeaderUnreadColor;
                }
                else if (state.ScrollOffset > 0)
                {
                    label = CsrLoc.T("chat.history.viewing", firstVisibleIndex + 1, endIndex + 1, totalCount);
                    color = HeaderViewingColor;
                }
                else if (maxScroll > 0)
                {
                    label = CsrLoc.T("chat.history.hint", totalCount);
                    color = HeaderIdleColor;
                }
                else
                {
                    label = CsrLoc.T("chat.history.all", totalCount);
                    color = HeaderIdleColor;
                }

                state.HeaderLabel.text = label;
                state.HeaderLabel.color = color;
                if (!state.HeaderLabel.gameObject.activeSelf) state.HeaderLabel.gameObject.SetActive(true);
            }

            if (state.HeaderDivider != null && !state.HeaderDivider.gameObject.activeSelf)
            {
                state.HeaderDivider.gameObject.SetActive(true);
            }

            bool showScrollbar = maxScroll > 0 && totalCount > 0;
            if (state.ScrollTrack != null)
            {
                if (state.ScrollTrack.gameObject.activeSelf != showScrollbar)
                {
                    state.ScrollTrack.gameObject.SetActive(showScrollbar);
                }
            }
            if (state.ScrollThumb != null)
            {
                if (state.ScrollThumb.gameObject.activeSelf != showScrollbar)
                {
                    state.ScrollThumb.gameObject.SetActive(showScrollbar);
                }
            }

            if (!showScrollbar || state.ScrollTrack == null || state.ScrollThumb == null) return;

            float trackH = Mathf.Max(20f, historyBottom - minTop);
            NativeUiFactory.Place(state.ScrollTrack.rectTransform, ScrollbarX, minTop, ScrollbarWidth, trackH);

            float ratio = Mathf.Clamp01((float)Mathf.Max(1, visibleCount) / (float)totalCount);
            float thumbH = Mathf.Clamp(trackH * ratio, MinThumbHeight, trackH);
            float progress = 1f - Mathf.Clamp01((float)state.ScrollOffset / (float)maxScroll);
            float thumbY = minTop + (trackH - thumbH) * progress;

            NativeUiFactory.Place(state.ScrollThumb.rectTransform, ScrollbarX, thumbY, ScrollbarWidth, thumbH);
            state.ScrollThumb.color = state.ScrollOffset > 0 ? ThumbActiveColor : ThumbIdleColor;
        }

        private static void ShiftInputDown(LiveChatOverlay inst, RectTransform panel, float extra)
        {
            Image inputFill = _inputFillRef(inst);
            TextMeshProUGUI inputLabel = _inputLabelRef(inst);
            TextMeshProUGUI hintLabel = _hintLabelRef(inst);

            if (inputFill != null)
            {
                RectTransform rt = (RectTransform)inputFill.transform;
                rt.anchoredPosition = new Vector2(rt.anchoredPosition.x, rt.anchoredPosition.y - extra);
            }
            if (inputLabel != null)
            {
                RectTransform rt = (RectTransform)inputLabel.transform;
                rt.anchoredPosition = new Vector2(rt.anchoredPosition.x, rt.anchoredPosition.y - extra);
            }
            if (hintLabel != null)
            {
                RectTransform rt = (RectTransform)hintLabel.transform;
                rt.anchoredPosition = new Vector2(rt.anchoredPosition.x, rt.anchoredPosition.y - extra);
            }

            Vector2 size = panel.sizeDelta;
            panel.sizeDelta = new Vector2(size.x, size.y + extra);

            // 输入框已下移, 同步刷新中文 IME 候选窗坐标
            if (inputFill != null)
            {
                _placeImeFn(inst, (RectTransform)inputFill.transform);
            }
        }
    }

    // 拦截 OnEntry 归档超出 64 条上限的历史消息, 优先级低于 ChatProtocolFilterPatch
    [HarmonyPatch(typeof(LiveChatOverlay), "OnEntry")]
    [HarmonyPriority(Priority.Low)]
    public static class LiveChatHistoryOnEntryPatch
    {
        public static void Prefix(LiveChatOverlay __instance, ChatEntry entry)
        {
            try
            {
                LiveChatHistorySupport.BeforeOnEntry(__instance, entry);
            }
            catch (Exception ex)
            {
                if (DiagOnce.First("chat.history.entry"))
                {
                    PcsrLog.LogWarning("[PeakCSR] 聊天历史归档异常: " + DiagOnce.Describe(ex, "chat.history.entry"));
                }
            }
        }
    }

    // 切房间时同步清空归档与滚动状态
    [HarmonyPatch(typeof(LiveChatOverlay), "DropHistoryOnRaceChange")]
    public static class LiveChatHistoryDropPatch
    {
        public static void Postfix(LiveChatOverlay __instance)
        {
            try
            {
                LiveChatHistorySupport.AfterDropHistory(__instance);
            }
            catch (Exception ex)
            {
                if (DiagOnce.First("chat.history.drop"))
                {
                    PcsrLog.LogWarning("[PeakCSR] 聊天历史重置异常: " + DiagOnce.Describe(ex, "chat.history.drop"));
                }
            }
        }
    }

    // 退出输入态时回到底部并清空未读状态
    [HarmonyPatch(typeof(LiveChatOverlay), "StopWriting")]
    public static class LiveChatHistoryStopWritingPatch
    {
        public static void Postfix(LiveChatOverlay __instance)
        {
            try
            {
                LiveChatHistorySupport.AfterStopWriting(__instance);
            }
            catch (Exception ex)
            {
                if (DiagOnce.First("chat.history.stop"))
                {
                    PcsrLog.LogWarning("[PeakCSR] 聊天滚动状态收尾异常: " + DiagOnce.Describe(ex, "chat.history.stop"));
                }
            }
        }
    }

    // 打字态接管 LiveChatOverlay.Render, 提供可回滚的扩展历史视图
    [HarmonyPatch(typeof(LiveChatOverlay), "Render")]
    public static class LiveChatHistoryRenderPatch
    {
        public static bool Prefix(LiveChatOverlay __instance)
        {
            try
            {
                return LiveChatHistorySupport.TryRender(__instance);
            }
            catch (Exception ex)
            {
                if (DiagOnce.First("chat.history.render"))
                {
                    PcsrLog.LogWarning("[PeakCSR] 聊天历史回滚渲染异常, 已回退原版: " + DiagOnce.Describe(ex, "chat.history.render"));
                }
                return true;
            }
        }
    }
}
