package live

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// DefaultSharedSalt 与 src/Ladder/CloudLadderClient.cs 和 cloudflare/src/lib/crypto.js 保持一致。
const DefaultSharedSalt = "PEAKCSR_CLOUD_V1_2026"

// ComputePushSignature 计算实时上报包的 16 位 hex SHA-256 签名：
// sha256Hex16(roomCode|steamId|phase|ts|salt)
func ComputePushSignature(roomCode, steamID, phase string, ts int64, salt string) string {
	raw := fmt.Sprintf("%s|%s|%s|%d|%s", roomCode, steamID, phase, ts, salt)
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:8])
}

// VerifyPushSignature 使用常量时间比较校验签名与时间窗（默认允许 ±5 分钟时钟偏差）。
func VerifyPushSignature(p *PushPayload, salt string, now time.Time, maxSkew time.Duration) bool {
	if p == nil || salt == "" || len(p.Sig) != 16 {
		return false
	}
	if maxSkew > 0 {
		diff := now.Sub(time.UnixMilli(p.TS))
		if diff < 0 {
			diff = -diff
		}
		if diff > maxSkew {
			return false
		}
	}
	expected := ComputePushSignature(p.RoomCode, p.SteamID, p.Phase, p.TS, salt)
	return subtle.ConstantTimeCompare([]byte(strings.ToLower(p.Sig)), []byte(expected)) == 1
}

// ExtractClientIP 在受信任本机反代（Caddy）后提取真实客户端 IP。
func ExtractClientIP(r *http.Request, trustProxy bool) string {
	if trustProxy {
		if cf := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); cf != "" {
			if ip := net.ParseIP(cf); ip != nil {
				return ip.String()
			}
		}
		if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
			first := strings.TrimSpace(strings.Split(xff, ",")[0])
			if ip := net.ParseIP(first); ip != nil {
				return ip.String()
			}
		}
		if xri := strings.TrimSpace(r.Header.Get("X-Real-IP")); xri != "" {
			if ip := net.ParseIP(xri); ip != nil {
				return ip.String()
			}
		}
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err == nil && host != "" {
		return host
	}
	return strings.TrimSpace(r.RemoteAddr)
}

type rateBucket struct {
	windowStart time.Time
	count       int
}

// RateLimiter 是有界内存滑动窗口限流器，防止单 IP 或单 SteamID 刷爆推送接口。
type RateLimiter struct {
	mu      sync.Mutex
	buckets map[string]*rateBucket
	limit   int
	window  time.Duration
	maxKeys int
}

func NewRateLimiter(limit int, window time.Duration, maxKeys int) *RateLimiter {
	if limit <= 0 {
		limit = 60
	}
	if window <= 0 {
		window = time.Minute
	}
	if maxKeys <= 0 {
		maxKeys = 4096
	}
	return &RateLimiter{
		buckets: make(map[string]*rateBucket, 128),
		limit:   limit,
		window:  window,
		maxKeys: maxKeys,
	}
}

func (rl *RateLimiter) Allow(key string, now time.Time) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	if len(rl.buckets) >= rl.maxKeys {
		for k, b := range rl.buckets {
			if now.Sub(b.windowStart) >= rl.window {
				delete(rl.buckets, k)
			}
		}
		// 仍超界时直接清理最旧的一批，防止内存无界增长
		if len(rl.buckets) >= rl.maxKeys {
			for k := range rl.buckets {
				delete(rl.buckets, k)
				if len(rl.buckets) < rl.maxKeys/2 {
					break
				}
			}
		}
	}

	b, ok := rl.buckets[key]
	if !ok || now.Sub(b.windowStart) >= rl.window {
		rl.buckets[key] = &rateBucket{windowStart: now, count: 1}
		return true
	}
	if b.count >= rl.limit {
		return false
	}
	b.count++
	return true
}
