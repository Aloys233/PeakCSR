// 云端接入点下发: 让"换中转节点"不需要发新版模组
// 直接读取 shared/cloud-endpoints.json 单一事实源, 避免两处漂移
//
// 字段说明:
//   relays   - 自动模式的优先通道列表 (新客户端读这个)
//   primary  - 主用地址 (兼容旧客户端)
//   fallback - 备用地址 (兼容旧客户端)
import { jsonResp } from "../lib/http.js";
import config from "../../../shared/cloud-endpoints.json";

const RELAYS = Array.isArray(config.relays) ? config.relays.filter(Boolean) : [];
const PRIMARY = String(config.primary || "");
const FALLBACK = String(config.fallback || "");
const VERSION = Number(config.version) || 2;
const NOTE = String(config.note || "");

export function handleEndpoints() {
  return jsonResp(
    {
      ok: true,
      version: VERSION,
      relays: RELAYS,
      primary: PRIMARY,
      fallback: FALLBACK,
      note: NOTE,
      checkedAt: Date.now(),
    },
    200,
    { "Cache-Control": "public, max-age=300" },
  );
}
