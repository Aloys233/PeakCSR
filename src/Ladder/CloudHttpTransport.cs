using System;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;

namespace PeakCSR
{
    // 云端 HTTP 传输层: 通道健康排序 / 故障切换 / 请求串行闸门 / GET & POST 出口
    // 不关心业务语义, 只负责"把请求可靠地打到某一条可用通道"
    public static class CloudHttpTransport
    {
        // 兜底地址与 ModConfig 的默认值保持同一来源, 避免两处漂移
        private static readonly string DefaultWorkerUrl = ModConfig.DefaultCloudApiUrl;

        // ===== 超时策略 =====
        public const int PrimaryTimeoutSeconds = 30;
        // 自动模式下若有多条通道, 单条超时缩短
        private const int MultiChannelTimeoutSeconds = 10;

        // 当前应采用的单条请求超时
        public static int RequestTimeoutSeconds(int channelCount)
        {
            return channelCount > 1 ? MultiChannelTimeoutSeconds : PrimaryTimeoutSeconds;
        }

        // 内置默认地址
        public static string FallbackUrl()
        {
            string raw = "";
            try
            {
                if (Plugin.Instance != null && Plugin.Instance.CloudApiUrl != null)
                {
                    raw = NormalizeBase(Plugin.Instance.CloudApiUrl.Value);
                }
            }
            catch
            {
            }
            if (string.IsNullOrEmpty(raw))
            {
                raw = DefaultWorkerUrl;
            }
            int apiIdx = raw.IndexOf("/api/", StringComparison.OrdinalIgnoreCase);
            if (apiIdx > 0)
            {
                raw = raw.Substring(0, apiIdx);
            }
            return raw.TrimEnd('/');
        }

        // 读取玩家在手册里选的接入点策略; 任何异常都退回"自动"
        public static int EndpointMode()
        {
            try
            {
                if (Plugin.Instance != null && Plugin.Instance.CloudEndpointMode != null)
                {
                    return Mathf.Clamp(Plugin.Instance.CloudEndpointMode.Value,
                        ModConfig.EndpointAuto, ModConfig.EndpointLegacySelfHost);
                }
            }
            catch
            {
            }
            return ModConfig.EndpointAuto;
        }

        // ===== 通道故障切换状态 =====
        // 记录最近一次成功的地址, 下次请求优先从它开始, 避免每次先撞坏通道
        private static string _lastGoodBase = "";
        // 失败通道的冷却表 (地址 -> 失败时刻), 冷却期内排到链尾
        private static readonly Dictionary<string, float> _channelFailedAt = new Dictionary<string, float>();
        private const float ChannelCooldownSeconds = 60f;

        public static void MarkChannelOk(string baseUrl)
        {
            if (!string.IsNullOrEmpty(baseUrl)) _lastGoodBase = baseUrl;
            _channelFailedAt.Remove(baseUrl);
        }

        public static void MarkChannelFailed(string baseUrl)
        {
            if (string.IsNullOrEmpty(baseUrl)) return;
            _channelFailedAt[baseUrl] = Time.realtimeSinceStartup;
        }

        // 手册切接入点 / 玩家改配置后清掉记忆, 让新策略立即生效
        public static void ResetChannelState()
        {
            _lastGoodBase = "";
            _channelFailedAt.Clear();
        }

        private static void AddChannel(List<string> list, string raw)
        {
            string s = NormalizeBase(raw);
            if (string.IsNullOrEmpty(s)) return;
            for (int i = 0; i < list.Count; i++)
            {
                if (string.Equals(list[i], s, StringComparison.OrdinalIgnoreCase)) return;
            }
            list.Add(s);
        }

        // 当前接入模式对应的有序通道链 (索引越小越优先)
        public static List<string> ChannelChain(Func<string> baseUrlSource)
        {
            List<string> list = new List<string>();
            int mode = EndpointMode();

            if (mode == ModConfig.EndpointDirectCf)
            {
                AddChannel(list, ModConfig.LegacyWorkersDevUrl);
                return SortByHealth(list);
            }
            if (mode == ModConfig.EndpointLegacySelfHost)
            {
                AddChannel(list, ModConfig.LegacySelfHostUrl);
                return SortByHealth(list);
            }

            // 自动: 显式注入 / 玩家手填的地址最优先
            if (baseUrlSource != null)
            {
                AddChannel(list, baseUrlSource());
            }
            string fromCfg = "";
            try
            {
                if (Plugin.Instance != null && Plugin.Instance.CloudApiUrl != null)
                {
                    fromCfg = NormalizeBase(Plugin.Instance.CloudApiUrl.Value);
                }
            }
            catch
            {
            }
            // 玩家自己填的地址(非出厂值) -> 只走这一条, 尊重玩家选择
            if (!string.IsNullOrEmpty(fromCfg) && !IsStockBase(fromCfg))
            {
                AddChannel(list, fromCfg);
                return SortByHealth(list);
            }

            // 官方优先中转必须排第一, 再用远程下发补足后续通道
            AddChannel(list, ModConfig.DefaultRelayUrl);
            List<string> remote = CloudEndpointResolver.AutoChannels();
            for (int i = 0; i < remote.Count; i++)
            {
                // 旧自建隧道不在自动链内; Cloudflare 直连固定垫底, 避免远程把它提到中转前面
                if (IsLegacySelfHost(remote[i])) continue;
                if (IsCloudflareDirect(remote[i])) continue;
                AddChannel(list, remote[i]);
            }
            AddChannel(list, ModConfig.LegacyWorkersDevUrl);
            return SortByHealth(list);
        }

        // 按"上次成功优先 + 失败冷却后排"重排通道
        // 只允许非出厂通道被"上次成功"提前: 否则国内裸连失败一次后,
        // Cloudflare 直连会一直顶在中转前面, 首选项就名不副实了
        private static List<string> SortByHealth(List<string> list)
        {
            if (list.Count <= 1) return list;
            float now = Time.realtimeSinceStartup;
            List<string> ordered = new List<string>(list.Count);
            string anchor = _lastGoodBase;
            bool anchorIsStock = string.IsNullOrEmpty(anchor) || IsStockBase(anchor);
            // 1) 上次成功的地址 (仅限非出厂通道)
            if (!anchorIsStock)
            {
                for (int i = 0; i < list.Count; i++)
                {
                    if (string.Equals(list[i], anchor, StringComparison.OrdinalIgnoreCase))
                    {
                        ordered.Add(list[i]);
                        break;
                    }
                }
            }
            // 2) 其余未在冷却期的地址
            for (int i = 0; i < list.Count; i++)
            {
                string url = list[i];
                if (!anchorIsStock && string.Equals(url, anchor, StringComparison.OrdinalIgnoreCase)) continue;
                float failedAt;
                if (_channelFailedAt.TryGetValue(url, out failedAt) && now - failedAt < ChannelCooldownSeconds) continue;
                ordered.Add(url);
            }
            // 3) 冷却期内的地址垫底
            for (int i = 0; i < list.Count; i++)
            {
                string url = list[i];
                if (ordered.Contains(url)) continue;
                ordered.Add(url);
            }
            return ordered;
        }

        private static bool IsLegacySelfHost(string url)
        {
            return string.Equals(NormalizeBase(url), NormalizeBase(ModConfig.LegacySelfHostUrl),
                StringComparison.OrdinalIgnoreCase);
        }

        private static bool IsCloudflareDirect(string url)
        {
            return string.Equals(NormalizeBase(url), NormalizeBase(ModConfig.LegacyWorkersDevUrl),
                StringComparison.OrdinalIgnoreCase);
        }

        // 这个地址是不是"出厂值"(内置默认或旧版默认)
        private static bool IsStockBase(string normalized)
        {
            if (string.IsNullOrEmpty(normalized)) return true;
            string def = NormalizeBase(ModConfig.DefaultCloudApiUrl);
            string legacy = NormalizeBase(ModConfig.LegacyWorkersDevUrl);
            string selfHost = NormalizeBase(ModConfig.LegacySelfHostUrl);
            return string.Equals(normalized, def, StringComparison.OrdinalIgnoreCase)
                || string.Equals(normalized, legacy, StringComparison.OrdinalIgnoreCase)
                || string.Equals(normalized, selfHost, StringComparison.OrdinalIgnoreCase);
        }

        public static string NormalizeBase(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = raw.Trim();
            int apiIdx = s.IndexOf("/api/", StringComparison.OrdinalIgnoreCase);
            if (apiIdx > 0) s = s.Substring(0, apiIdx);
            return s.TrimEnd('/');
        }

        // 判断一次请求失败是否属于"通道不健康"(值得换通道重试)
        //   4xx   = 业务结论(参数错/签名错/不存在), 通道没问题, 绝不切换
        //   5xx   = 网关/上游故障, 尤其 502/503/504 必须切换
        //   无状态码 = 连接层失败, 切换
        public static bool IsConnectivityError(HttpResult r)
        {
            if (r == null) return true;
            if (r.Ok) return false;

            long code = r.Code;

            // 5xx: 服务端自身或它的上游挂了, 换条路走
            if (code == 502 || code == 503 || code == 504) return true;
            // 其他 5xx 也按"通道不健康"处理: 没理由指望换个地址会更糟
            if (code >= 500 && code <= 599) return true;
            // 4xx: 服务器正常应答并给出了业务结论, 通道是好的
            if (code >= 400 && code <= 499) return false;
            // 其他有状态码(2xx/3xx) 说明其实成功了
            if (code > 0) return false;

            // 没有状态码 = 根本没建立有效对话
            string e = (r.Error ?? "").ToLowerInvariant();
            return e.Contains("cannot resolve") || e.Contains("no address")
                || e.Contains("timeout") || e.Contains("timed out")
                || e.Contains("ssl") || e.Contains("tls") || e.Contains("certificate")
                || e.Contains("connection reset") || e.Contains("cannot connect")
                || e.Contains("network is unreachable") || e.Contains("connection refused");
        }

        // SSL 握手类错误: 值得换条新连接再试一次 (其他错误如 4xx/403 重试没有意义)
        public static bool IsTransientTlsError(string error)
        {
            if (string.IsNullOrEmpty(error)) return false;
            string e = error.ToLowerInvariant();
            return e.Contains("ssl") || e.Contains("tls") || e.Contains("certificate")
                || e.Contains("connection reset") || e.Contains("cannot connect");
        }

        // ===== 请求串行闸门 =====
        private static int _inFlightRequests;
        private static float _lastRequestEndedAt = -999f;
        // 两次请求之间的最小间隔: 给 frpc 留出建数据连接的时间
        private const float MinRequestGapSeconds = 0.35f;

        public static IEnumerator AcquireRequestSlot()
        {
            while (_inFlightRequests > 0)
            {
                yield return new WaitForSecondsRealtime(0.1f);
            }
            _inFlightRequests++;
            float gap = Time.realtimeSinceStartup - _lastRequestEndedAt;
            if (gap < MinRequestGapSeconds)
            {
                yield return new WaitForSecondsRealtime(MinRequestGapSeconds - gap);
            }
        }

        // 每帧兜底检查: 超过单次请求最坏耗时的两倍仍未归零, 就强制复位。
        private static float _slotLeakSince = -1f;

        public static void TickRequestSlotWatchdog()
        {
            if (_inFlightRequests <= 0)
            {
                _slotLeakSince = -1f;
                return;
            }
            float now = Time.realtimeSinceStartup;
            if (_slotLeakSince < 0f)
            {
                _slotLeakSince = now;
                return;
            }
            if (now - _slotLeakSince < PrimaryTimeoutSeconds * 2)
            {
                return;
            }
            PcsrLog.LogWarning("[PeakCSR] 请求闸门疑似泄漏 (在途 " + _inFlightRequests
                + ") 已强制复位，避免后续请求全部卡死。");
            _inFlightRequests = 0;
            _slotLeakSince = -1f;
        }

        public static void ReleaseRequestSlot()
        {
            if (_inFlightRequests > 0) _inFlightRequests--;
            _lastRequestEndedAt = Time.realtimeSinceStartup;
        }

        // ===== 所有 GET 端点的统一出口 =====
        // 返回值一定是 HttpResult 快照, 不再是会被 Dispose 的 UnityWebRequest
        public static IEnumerator GetWithFailover(string apiPath, Func<string> baseUrlSource, Action<HttpResult> onDone)
        {
            yield return AcquireRequestSlot();
            HttpResult snap = null;
            try
            {
                List<string> chain = ChannelChain(baseUrlSource);
                int timeoutSec = RequestTimeoutSeconds(chain.Count);
                for (int i = 0; i < chain.Count; i++)
                {
                    string baseUrl = chain[i];
                    string fullUrl = baseUrl + apiPath;

                    UnityWebRequest req = UnityWebRequest.Get(fullUrl);
                    req.timeout = timeoutSec;

                    // 让中转节点能在日志里区分"游戏"与"管理页"
                    req.SetRequestHeader("X-Pcsr-Client", "unity/" + Plugin.PluginVersion);

                    float t0 = Time.realtimeSinceStartup;
                    yield return req.SendWebRequest();
                    int elapsedMs = Mathf.RoundToInt((Time.realtimeSinceStartup - t0) * 1000f);

                    // Dispose 之前必须把一切都拷成纯数据, 详见 HttpResult 的注释
                    snap = Snapshot(req, fullUrl, elapsedMs);
                    req.Dispose();

                    if (snap.Ok)
                    {
                        MarkChannelOk(baseUrl);
                        // 成功一律安静: 天梯/战绩每 60s 就会拉一次, 无条件打日志会刷满屏幕
                        LogHttpVerbose("[PeakCSR] GET " + apiPath + " -> " + snap.Code + " " + elapsedMs
                            + "ms res=" + snap.Text.Length + "B @ " + baseUrl);
                        break;
                    }

                    if (IsConnectivityError(snap))
                    {
                        // 通道层失败: 标记冷却并尝试下一条
                        MarkChannelFailed(baseUrl);
                        PcsrLog.LogWarning("[PeakCSR] GET " + apiPath + " 通道失败 " + elapsedMs + "ms @ "
                            + baseUrl + " -> " + (snap.Code > 0 ? ("HTTP " + snap.Code) : snap.Error)
                            + (i + 1 < chain.Count ? ", 切换到下一条通道" : ", 已无可用通道"));
                        continue;
                    }

                    // 4xx 等业务结论: 通道本身没问题, 不再换道
                    break;
                }
            }
            finally
            {
                ReleaseRequestSlot();
            }

            if (onDone != null) onDone(snap);
        }

        // 把一次请求的所有事实拷出来; req 之后随时可以被 Dispose
        public static HttpResult Snapshot(UnityWebRequest req, string url, int elapsedMs)
        {
            HttpResult r = new HttpResult();
            r.Url = url;
            r.ElapsedMs = elapsedMs;
            if (req == null)
            {
                r.Error = "request was null";
                return r;
            }
            try
            {
                r.Ok = req.result == UnityWebRequest.Result.Success;
                r.Code = req.responseCode;
                r.Error = req.error ?? "";
                if (req.downloadHandler != null)
                {
                    string text = req.downloadHandler.text;
                    r.Text = text ?? "";
                }
            }
            catch (Exception ex)
            {
                // 拷贝阶段就炸了: 当成一次失败请求, 绝不把异常漏给协程
                r.Ok = false;
                r.Error = "snapshot failed: " + ex.Message;
                PcsrLog.LogWarning("[PeakCSR] 读取响应内容失败: " + ex.Message + " @ " + url);
            }
            return r;
        }

        // 详细请求日志开关 (cfg Cloud/VerboseHttpLog), 排查期打开
        public static void LogHttpVerbose(string line)
        {
            try
            {
                if (VerboseHttpLog()) PcsrLog.LogInfo(line);
            }
            catch
            {
            }
        }

        private static bool VerboseHttpLog()
        {
            try
            {
                if (Plugin.Instance == null) return false;
                BepInEx.Configuration.ConfigEntry<bool> e = Plugin.Instance.VerboseHttpLog;
                return e != null && e.Value;
            }
            catch
            {
                return false;
            }
        }

        // POST 的串行出口: 按通道链逐条尝试, 只有通道层失败才换道
        public static IEnumerator PostWithFailover(string apiPath, JObject payload, Func<string> baseUrlSource,
            Action<bool, string, string> onDone)
        {
            yield return AcquireRequestSlot();
            try
            {
                bool ok = false;
                string body = "";
                string error = null;

                List<string> chain = ChannelChain(baseUrlSource);
                int timeoutSec = RequestTimeoutSeconds(chain.Count);
                for (int i = 0; i < chain.Count; i++)
                {
                    string baseUrl = chain[i];
                    bool attemptOk = false;
                    string attemptBody = "";
                    string attemptErr = null;
                    long attemptCode = 0;

                    yield return PostJson(baseUrl + apiPath, payload, delegate (bool success, string b, string e, long code)
                    {
                        attemptOk = success; attemptBody = b; attemptErr = e; attemptCode = code;
                    }, timeoutSec);

                    ok = attemptOk; body = attemptBody; error = attemptErr;
                    if (attemptOk)
                    {
                        MarkChannelOk(baseUrl);
                        break;
                    }

                    // 只有连接层失败才值得换下一条; 4xx 等业务错误直接交回调用方
                    HttpResult probe = new HttpResult();
                    probe.Ok = false;
                    probe.Code = attemptCode;
                    probe.Error = attemptErr ?? "";
                    if (IsConnectivityError(probe))
                    {
                        MarkChannelFailed(baseUrl);
                        if (i + 1 < chain.Count)
                        {
                            PcsrLog.LogWarning("[PeakCSR] POST " + apiPath + " 通道失败 @ " + baseUrl
                                + ", 切换到下一条通道");
                            continue;
                        }
                    }
                    break;
                }

                if (onDone != null) onDone(ok, body, error);
            }
            finally
            {
                ReleaseRequestSlot();
            }
        }

        // onDone(success, body, error, code): code 让调用方区分 4xx 业务错误与 5xx 通道故障
        public static IEnumerator PostJson(string url, JObject payload, Action<bool, string, string, long> onDone, int timeoutSeconds = 10)
        {
            byte[] bodyBytes = Encoding.UTF8.GetBytes(payload.ToString());
            using (UnityWebRequest req = new UnityWebRequest(url, "POST"))
            {
                req.uploadHandler = new UploadHandlerRaw(bodyBytes);
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.SetRequestHeader("X-Pcsr-Client", "unity/" + Plugin.PluginVersion);
                req.timeout = timeoutSeconds;

                float t0 = Time.realtimeSinceStartup;
                yield return req.SendWebRequest();
                int ms = Mathf.RoundToInt((Time.realtimeSinceStartup - t0) * 1000f);

                HttpResult snap = Snapshot(req, url, ms);
                if (snap.Ok) LogHttpVerbose("[PeakCSR] POST " + UrlPath(url) + " -> " + snap.Code + " " + ms
                    + "ms res=" + snap.Text.Length + "B");
                else PcsrLog.LogWarning("[PeakCSR] POST " + UrlPath(url) + " 失败 " + ms + "ms -> "
                    + (snap.Code > 0 ? ("HTTP " + snap.Code) : snap.Error));

                if (onDone != null)
                {
                    if (snap.Ok) onDone(true, snap.Text, null, snap.Code);
                    else onDone(false, snap.Text, snap.Error, snap.Code);
                }
            }
        }

        // 日志里只打路径, 避免把长 query (steamId 等) 刷满屏幕
        public static string UrlPath(string url)
        {
            if (string.IsNullOrEmpty(url)) return "";
            try
            {
                int q = url.IndexOf('?');
                return q > 0 ? url.Substring(0, q) : url;
            }
            catch
            {
                return url;
            }
        }

        // UnityWebRequest 的 SSL 握手失败是"整条连接建不起来", 重发同一条请求多半还是失败。
        // 这里改用一次全新的长连接 (KeepAlive 关掉, 强制重建 TLS 会话) 再试一次
        public static IEnumerator PostJsonFreshTls(string url, JObject payload, Action<bool, string, string, long> onDone)
        {
            yield return new WaitForSecondsRealtime(0.6f);
            byte[] bodyBytes = Encoding.UTF8.GetBytes(payload.ToString());
            using (UnityWebRequest req = new UnityWebRequest(url, "POST"))
            {
                req.uploadHandler = new UploadHandlerRaw(bodyBytes);
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.SetRequestHeader("Connection", "close");
                req.SetRequestHeader("X-Pcsr-Client", "unity/" + Plugin.PluginVersion);
                req.disposeCertificateHandlerOnDispose = true;
                req.disposeDownloadHandlerOnDispose = true;
                req.timeout = 15;
                yield return req.SendWebRequest();

                HttpResult snap = Snapshot(req, url, 0);
                if (onDone != null)
                {
                    if (snap.Ok) onDone(true, snap.Text, null, snap.Code);
                    else onDone(false, snap.Text, snap.Error, snap.Code);
                }
            }
        }
    }
}
