package live

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func makeSignedPush(room, sid, opp, phase string, prog float64, now time.Time) PushPayload {
	ts := now.UnixMilli()
	p := PushPayload{
		SteamID:         sid,
		RoomCode:        room,
		OpponentSteamID: opp,
		Phase:           phase,
		Format:          0,
		Ascent:          4,
		Playstyle:       0,
		StartedAtMs:     ts - 60_000,
		Progress:        prog,
		Biome:           "ALPINE",
		Stamina: &StaminaPayload{
			Main:  72,
			Extra: 18,
			Aff:   map[string]int{"inj": 12, "wt": 10},
		},
		Inv: &InvPayload{
			Selected: 0,
			HasBag:   true,
			Slots: []*ItemSlot{
				{ID: 12, Key: "RopeShooter", Uses: 2},
				{ID: 45, Key: "Lollipop"},
				nil,
			},
			Bag: []*ItemSlot{
				{ID: 7, Key: "Bandages"},
			},
		},
		Splits: []SplitPoint{
			{Key: "SHORE", ElapsedMs: 180_000},
		},
		Name: "ClimberA",
		Elo:  1520,
		TS:   ts,
	}
	p.Sig = ComputePushSignature(room, sid, phase, ts, DefaultSharedSalt)
	return p
}

func TestPushSignatureAndValidation(t *testing.T) {
	now := time.Now()
	p := makeSignedPush("ABC123", "76561198000000001", "76561198000000002", "running", 0.45, now)
	if err := ValidateAndSanitizePush(&p); err != nil {
		t.Fatalf("expected valid push, got %v", err)
	}
	if !VerifyPushSignature(&p, DefaultSharedSalt, now, 5*time.Minute) {
		t.Fatalf("expected signature verification to pass")
	}
	p.Sig = "0000000000000000"
	if VerifyPushSignature(&p, DefaultSharedSalt, now, 5*time.Minute) {
		t.Fatalf("expected tampered signature to fail")
	}
}

func TestHubEndToEndSSEAndPrivacy(t *testing.T) {
	cfg := DefaultHubConfig()
	cfg.CoalesceWindow = 15 * time.Millisecond
	hub := NewHub(cfg, nil)
	defer hub.Close()

	mux := http.NewServeMux()
	h := NewHandler(hub, ServerConfig{
		SharedSalt:        DefaultSharedSalt,
		RequireSignature:  true,
		TrustProxy:        true,
		HeartbeatInterval: 2 * time.Second,
	})
	h.RegisterRoutes(mux)

	ts := httptest.NewServer(mux)
	defer ts.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, ts.URL+"/api/live/stream", nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := ts.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()

	if ct := resp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "text/event-stream") {
		t.Fatalf("unexpected content-type: %q", ct)
	}

	scanner := bufio.NewScanner(resp.Body)
	readEvent := func() (string, string) {
		var ev, data string
		for scanner.Scan() {
			line := scanner.Text()
			if line == "" {
				if ev != "" || data != "" {
					return ev, data
				}
				continue
			}
			if strings.HasPrefix(line, "event: ") {
				ev = strings.TrimPrefix(line, "event: ")
			} else if strings.HasPrefix(line, "data: ") {
				data = strings.TrimPrefix(line, "data: ")
			}
		}
		t.Fatalf("stream closed before event arrived: %v", scanner.Err())
		return "", ""
	}

	ev, data := readEvent()
	if ev != "snapshot" {
		t.Fatalf("expected initial snapshot event, got %q", ev)
	}
	var snap SnapshotEvent
	if err := json.Unmarshal([]byte(data), &snap); err != nil {
		t.Fatalf("unmarshal snapshot: %v", err)
	}
	if len(snap.Matches) != 0 {
		t.Fatalf("expected 0 initial matches, got %d", len(snap.Matches))
	}

	// 推送一场对局（含 oppHint，即使只有单方上报也能完整成局）
	now := time.Now()
	push := makeSignedPush("SECRET99", "76561198000000001", "76561198000000002", "running", 0.42, now)
	push.OppHint = &OpponentHint{
		SteamID:  "76561198000000002",
		Name:     "ClimberB",
		Elo:      1480,
		Progress: 0.39,
		Stamina:  65,
		Health:   90,
	}
	rawPush, _ := json.Marshal(push)
	postResp, err := ts.Client().Post(ts.URL+"/api/live/push", "application/json", bytes.NewReader(rawPush))
	if err != nil {
		t.Fatal(err)
	}
	postResp.Body.Close()
	if postResp.StatusCode != http.StatusOK {
		t.Fatalf("expected push 200, got %d", postResp.StatusCode)
	}

	ev, data = readEvent()
	if ev != "upsert" {
		t.Fatalf("expected upsert event, got %q", ev)
	}
	// 确认真实房间号 SECRET99 绝对不能出现在 SSE 公开载荷里
	if strings.Contains(data, "SECRET99") {
		t.Fatalf("roomCode leaked into public SSE stream: %s", data)
	}

	var up UpsertEvent
	if err := json.Unmarshal([]byte(data), &up); err != nil {
		t.Fatalf("unmarshal upsert: %v", err)
	}
	if len(up.Matches) != 1 {
		t.Fatalf("expected 1 match in upsert, got %d", len(up.Matches))
	}
	m := up.Matches[0]
	if len(m.Players) != 2 {
		t.Fatalf("expected 2 players, got %d", len(m.Players))
	}
	if m.Players[0].Stamina == nil || m.Players[0].Stamina.Extra != 18 {
		t.Fatalf("expected extra stamina preserved, got %+v", m.Players[0].Stamina)
	}
	if m.Players[0].Inv == nil || len(m.Players[0].Inv.Slots) != 3 || m.Players[0].Inv.Slots[0].Key != "RopeShooter" {
		t.Fatalf("expected inventory preserved, got %+v", m.Players[0].Inv)
	}

	// 观战者加入后计数应变为 1
	specTs := time.Now().UnixMilli()
	specPush := PushPayload{
		SteamID:  "76561198000000099",
		RoomCode: "SECRET99",
		Phase:    "spectating",
		TS:       specTs,
		Sig:      ComputePushSignature("SECRET99", "76561198000000099", "spectating", specTs, DefaultSharedSalt),
	}
	specRaw, _ := json.Marshal(specPush)
	specResp, err := ts.Client().Post(ts.URL+"/api/live/push", "application/json", bytes.NewReader(specRaw))
	if err != nil {
		t.Fatal(err)
	}
	specResp.Body.Close()

	ev, data = readEvent()
	if ev != "upsert" {
		t.Fatalf("expected spectator upsert, got %q", ev)
	}
	if err := json.Unmarshal([]byte(data), &up); err != nil {
		t.Fatal(err)
	}
	if up.Matches[0].Spectators != 1 {
		t.Fatalf("expected 1 spectator, got %d", up.Matches[0].Spectators)
	}
}

func TestPerIPConnectionLimit(t *testing.T) {
	cfg := DefaultHubConfig()
	cfg.MaxConnsPerIP = 2
	hub := NewHub(cfg, nil)
	defer hub.Close()

	s1, _, ok1 := hub.Subscribe("1.2.3.4")
	s2, _, ok2 := hub.Subscribe("1.2.3.4")
	_, _, ok3 := hub.Subscribe("1.2.3.4")
	if !ok1 || !ok2 || ok3 {
		t.Fatalf("expected limit 2 per IP, got ok1=%v ok2=%v ok3=%v", ok1, ok2, ok3)
	}
	hub.Unsubscribe(s1)
	s4, _, ok4 := hub.Subscribe("1.2.3.4")
	if !ok4 {
		t.Fatalf("expected subscribe after release to succeed")
	}
	hub.Unsubscribe(s2)
	hub.Unsubscribe(s4)
}

func TestLiveClimbCurveEndpointAndDecimation(t *testing.T) {
	cfg := DefaultHubConfig()
	hub := NewHub(cfg, nil)
	defer hub.Close()

	baseNow := time.UnixMilli(1700000100000)
	curNow := baseNow
	hub.nowFn = func() time.Time { return curNow }

	mux := http.NewServeMux()
	h := NewHandler(hub, ServerConfig{
		SharedSalt:       DefaultSharedSalt,
		RequireSignature: false,
		TrustProxy:       true,
	})
	h.RegisterRoutes(mux)
	ts := httptest.NewServer(mux)
	defer ts.Close()

	sidA := "76561198000000101"
	sidB := "76561198000000102"
	startMs := baseNow.UnixMilli() - 10_000

	// 推进 3 个采样点 + 对手 oppHint
	for i, prog := range []float64{0.12, 0.35, 0.62} {
		curNow = baseNow.Add(time.Duration(i*5) * time.Second)
		p := PushPayload{
			SteamID:         sidA,
			RoomCode:        "CURVE1",
			OpponentSteamID: sidB,
			Phase:           "running",
			Format:          0,
			Ascent:          2,
			StartedAtMs:     startMs,
			Progress:        prog,
			Down:            i == 1,
			Deaths:          map[int]int{2: 1}[i],
			Stamina: &StaminaPayload{
				Main: 60,
				Aff:  map[string]int{"pet": map[int]int{1: 40}[i]},
			},
			OppHint: &OpponentHint{
				SteamID:  sidB,
				Name:     "ClimberB",
				Progress: prog * 0.8,
			},
			Name: "ClimberA",
			TS:   curNow.UnixMilli(),
		}
		if err := ValidateAndSanitizePush(&p); err != nil {
			t.Fatalf("validate push %d: %v", i, err)
		}
		if _, ok := hub.IngestPush(&p); !ok {
			t.Fatalf("ingest push %d failed", i)
		}
	}

	// 选手 A 登顶封口
	curNow = baseNow.Add(25 * time.Second)
	peakPush := PushPayload{
		SteamID:         sidA,
		RoomCode:        "CURVE1",
		OpponentSteamID: sidB,
		Phase:           "finishing",
		Format:          0,
		Ascent:          2,
		StartedAtMs:     startMs,
		Progress:        1.0,
		PeakMs:          32_500,
		TS:              curNow.UnixMilli(),
	}
	_ = ValidateAndSanitizePush(&peakPush)
	matchID, ok := hub.IngestPush(&peakPush)
	if !ok || !IsValidMatchID(matchID) {
		t.Fatalf("unexpected matchID=%q ok=%v", matchID, ok)
	}

	// GET /api/live/curve
	resp, err := ts.Client().Get(ts.URL + "/api/live/curve?id=" + matchID)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
	var view CurveView
	if err := json.NewDecoder(resp.Body).Decode(&view); err != nil {
		t.Fatalf("decode curve: %v", err)
	}
	if !view.OK || view.ID != matchID || len(view.Players) != 2 {
		t.Fatalf("unexpected curve view: %+v", view)
	}
	ptsA := view.Players[0].Points
	ptsB := view.Players[1].Points
	if len(ptsA) != 4 {
		t.Fatalf("expected 4 points for player A (3 samples + peak seal), got %d: %+v", len(ptsA), ptsA)
	}
	lastA := ptsA[len(ptsA)-1]
	if lastA[0] != 32_500 || lastA[1] != 1000 {
		t.Fatalf("expected sealed peak [32500, 1000], got %+v", lastA)
	}
	if len(ptsB) != 3 {
		t.Fatalf("expected 3 oppHint points for player B, got %d: %+v", len(ptsB), ptsB)
	}
	evsA := view.Players[0].Events
	if len(evsA) != 3 {
		t.Fatalf("expected 3 events (down, petrify, death) for player A, got %d: %+v", len(evsA), evsA)
	}
	// 验证服务端兜底自动累加了昏迷、死亡与石化异常值
	snap := hub.Snapshot()
	if len(snap.Matches) != 1 || snap.Matches[0].Players[0].AffStats == nil {
		t.Fatalf("expected affStats on player snapshot")
	}
	affA := snap.Matches[0].Players[0].AffStats
	if affA.Downs != 1 || affA.Deaths != 1 || affA.Aff["pet"] != 40 {
		t.Fatalf("unexpected fallback affStats: %+v", affA)
	}

	// 非法 ID 返回 400
	badResp, err := ts.Client().Get(ts.URL + "/api/live/curve?id=bad")
	if err != nil {
		t.Fatal(err)
	}
	badResp.Body.Close()
	if badResp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid id, got %d", badResp.StatusCode)
	}

	// 验证超上限抽稀能保留首尾且不越界
	slot := &playerSlot{steamID: "test"}
	for i := 1; i <= MaxCurvePoints+50; i++ {
		appendCurvePoint(slot, int64(i)*2000, (i*1000)/(MaxCurvePoints+50))
	}
	if len(slot.curve) > MaxCurvePoints {
		t.Fatalf("curve exceeded max points: %d", len(slot.curve))
	}
	out := downsampleCurve(slot.curve, MaxCurveOutPoints)
	if len(out) != MaxCurveOutPoints {
		t.Fatalf("expected %d downsampled points, got %d", MaxCurveOutPoints, len(out))
	}
	if out[0][0] != slot.curve[0].t || out[len(out)-1][0] != slot.curve[len(slot.curve)-1].t {
		t.Fatalf("downsample did not preserve endpoints")
	}
}
