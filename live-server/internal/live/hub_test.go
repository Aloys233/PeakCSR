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
