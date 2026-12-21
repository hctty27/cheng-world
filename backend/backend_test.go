package main

import (
	"context"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"reflect"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/vmihailenco/msgpack/v5"
)

func TestWireValidation(t *testing.T) {
	packet := map[string]any{
		"type": "circuitInsert", "requestId": "request-1", "nonce": "server-token",
		"track": trackID, "car": "xiaomi-yu7-2025", "tag": "AAA", "countryCode": "cn",
		"duration": 8000, "checkpointTimings": []int32{0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000},
	}
	msg, err := msgpack.Marshal(packet)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := decodeRequest(msg)
	if err != nil || decoded.Type != "circuitInsert" || !decoded.scoreOK() {
		t.Fatalf("decode valid packet: %#v %v", decoded, err)
	}
	for _, splits := range [][]int32{
		{0, 7000, 8000}, {0, 1000, 2000, 3000, 3000, 5000, 6000, 7000, 8000},
		{0, 1000, 2000, 3000, 5000, 4000, 6000, 7000, 8000},
		{0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 7999},
	} {
		decoded.CheckpointTiming = splits
		if decoded.scoreOK() {
			t.Fatalf("accepted invalid splits %v", splits)
		}
	}
	for _, attack := range [][]byte{
		{0xdf, 0xff, 0xff, 0xff, 0xff},                              // map length
		{0x81, 0xa1, 'x', 0xdb, 0xff, 0xff, 0xff, 0xff},             // string length
		{0x81, 0xa1, 'x', 0xdd, 0xff, 0xff, 0xff, 0xff},             // array length
		{0x81, 0xa1, 'x', 0x91, 0x91, 0x00},                         // nested array
		{0x82, 0xa1, 'x', 0xa1, 'a', 0xa1, 'x', 0xa1, 'b'},          // duplicate key
		{0x81, 0xa1, 'x', 0xcf, 0, 0, 0, 1, 0, 0, 0, 3},             // out-of-range unsigned
		{0x81, 0xa1, 'x', 0xd3, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 3}, // negative signed
		append(slices.Clone(msg), 0x01),                             // trailing bytes
	} {
		if _, err := decodeRequest(attack); err == nil {
			t.Errorf("accepted malformed frame %x", attack)
		}
	}
}

func TestBrowserMsgpackLiteFixture(t *testing.T) {
	// Taken from the browser codec with no optional country flag selected.
	b, err := hex.DecodeString("89a474797065ad63697263756974496e73657274a5747261636bac636972637569742d6d61696ea3636172af7869616f6d692d7975372d32303235a9726571756573744964a6726163652d37a56e6f6e6365aa746573742d6e6f6e6365a3746167a3414141ab636f756e747279436f6465a0a86475726174696f6ecd1f40b1636865636b706f696e7454696d696e67739900cd03e8cd07d0cd0bb8cd0fa0cd1388cd1770cd1b58cd1f40")
	if err != nil {
		t.Fatal(err)
	}
	req, err := decodeRequest(b)
	if err != nil || !req.scoreOK() || req.RequestID != "race-7" || req.Country != "" {
		t.Fatalf("browser packet not accepted: %#v %v", req, err)
	}
}

func TestShanghaiMidnight(t *testing.T) {
	before := time.Date(2026, 12, 18, 15, 59, 59, 0, time.UTC)
	d1, start1 := raceDay(before)
	d2, start2 := raceDay(before.Add(time.Second))
	if d1 != "2026-12-18" || d2 != "2026-12-19" ||
		start2 != time.Date(2026, 12, 18, 16, 0, 0, 0, time.UTC).UnixMilli() ||
		start2-start1 != 86400000 {
		t.Fatalf("incorrect China day: %s %d → %s %d", d1, start1, d2, start2)
	}
}

func TestSignedVisitorAndProxy(t *testing.T) {
	signer := tokenSigner{[]byte(strings.Repeat("x", 32))}
	a, token := signer.visitor("")
	b, next := signer.visitor(token)
	if a != b || token != next {
		t.Fatal("signed visitor should survive reconnect")
	}
	fields := strings.Split(token, ".")
	fields[1] = strings.Repeat("a", 22)
	if id, _ := signer.visitor(strings.Join(fields, ".")); id == fields[1] || id == a {
		t.Fatal("modified token should not impersonate a visitor")
	}

	server := newRaceServer(nil, nil, nil)
	req := httptest.NewRequest("GET", "http://localhost/race", nil)
	req.RemoteAddr = "127.0.0.1:12345"
	req.Header.Set("CF-Connecting-IP", "203.0.113.8")
	if got := server.peerAddress(req); got != "127.0.0.1" {
		t.Fatal(got)
	}
	server.trustedProxies = []netip.Prefix{netip.MustParsePrefix("127.0.0.1/32")}
	if got := server.peerAddress(req); got != "203.0.113.8" {
		t.Fatal(got)
	}
	req.Header.Add("CF-Connecting-IP", "203.0.113.9")
	if got := server.peerAddress(req); got != "127.0.0.1" {
		t.Fatal(got)
	}
}

type fakeStore struct {
	mu      sync.Mutex
	results []score
	fail    bool
}

func (m *fakeStore) top(_ context.Context, track string, day string) ([]row, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	rows := make([]row, 0)
	for _, item := range m.results {
		if item.Track == track && item.Day == day {
			rows = append(rows, row{item.Tag, item.Country, item.Duration})
		}
	}
	return rows, nil
}

func (m *fakeStore) insert(_ context.Context, result score) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.fail {
		return errors.New("test PG unavailable")
	}
	for i, item := range m.results {
		if item.Track == result.Track && item.Day == result.Day && item.Visitor == result.Visitor {
			if result.Duration < item.Duration {
				m.results[i] = result
			}
			return nil
		}
	}
	m.results = append(m.results, result)
	return nil
}

func wsSend(t *testing.T, c *websocket.Conn, message map[string]any) {
	t.Helper()
	b, err := msgpack.Marshal(message)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err = c.Write(ctx, websocket.MessageBinary, b); err != nil {
		t.Fatal(err)
	}
}

func wsRecv(t *testing.T, c *websocket.Conn, kind string) map[string]any {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	mode, b, err := c.Read(ctx)
	if err != nil || mode != websocket.MessageBinary {
		t.Fatalf("read %s: mode %v, %v", kind, mode, err)
	}
	var payload map[string]any
	if err := msgpack.Unmarshal(b, &payload); err != nil || payload["type"] != kind {
		t.Fatalf("expected %s, got %v, %v", kind, payload, err)
	}
	return payload
}

func TestRaceWebSocket(t *testing.T) {
	const goodOrigin = "https://example.test"
	const ultra = "xiaomi-su7-ultra"
	const yu7 = "xiaomi-yu7-2025"
	base := time.Date(2026, 12, 18, 6, 0, 0, 0, time.UTC)
	var seconds atomic.Int64
	db := &fakeStore{}
	server := newRaceServer(db, []byte(strings.Repeat("s", 32)), map[string]bool{goodOrigin: true})
	server.clock = func() time.Time { return base.Add(time.Duration(seconds.Load()) * time.Second) }
	httpServer := httptest.NewServer(server.handler())
	defer httpServer.Close()
	wss := "ws" + strings.TrimPrefix(httpServer.URL, "http") + "/race"
	dial := func(origin string) (*websocket.Conn, *http.Response, error) {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		return websocket.Dial(ctx, wss, &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {origin}}})
	}
	for _, origin := range []string{"", "null", "https://example.test.evil", "http://example.test"} {
		bad, response, err := dial(origin)
		if bad != nil {
			bad.CloseNow()
		}
		if err == nil || response == nil || response.StatusCode != http.StatusForbidden {
			t.Fatalf("origin %s should be rejected; got %v %v", origin, response, err)
		}
	}
	conn, _, err := dial(goodOrigin)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	hello := map[string]any{"type": "circuitHello", "track": trackID, "car": ultra}
	wsSend(t, conn, hello)
	init := wsRecv(t, conn, "circuitInit")
	token, ok := init["token"].(string)
	if !ok || init["car"] != ultra || !reflect.DeepEqual(init["circuitLeaderboard"], []any{}) {
		t.Fatalf("wrong initial leaderboard: %v", init)
	}
	wsSend(t, conn, map[string]any{"type": "circuitRunStart", "requestId": "run-1", "track": trackID, "car": ultra})
	run := wsRecv(t, conn, "circuitRun")
	nonce, ok := run["nonce"].(string)
	if !ok || run["requestId"] != "run-1" || nonce == "" {
		t.Fatalf("wrong run: %v", run)
	}
	submit := map[string]any{
		"type": "circuitInsert", "requestId": "result-1", "track": trackID, "car": ultra,
		"nonce": nonce, "tag": "abc", "countryCode": "CN", "duration": 8000,
		"checkpointTimings": []int32{0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000},
	}
	wsSend(t, conn, submit)
	if early := wsRecv(t, conn, "circuitAck"); early["ok"] != false || early["error"] != "invalid_run" {
		t.Fatal(early)
	}
	seconds.Store(14)
	submit["car"] = yu7
	wsSend(t, conn, submit)
	if mismatched := wsRecv(t, conn, "circuitAck"); mismatched["ok"] != false || mismatched["error"] != "invalid_run" {
		t.Fatal(mismatched)
	}
	submit["car"] = ultra
	db.mu.Lock()
	db.fail = true
	db.mu.Unlock()
	wsSend(t, conn, submit)
	if failed := wsRecv(t, conn, "circuitAck"); failed["ok"] != false || failed["error"] != "unavailable" {
		t.Fatal(failed)
	}
	db.mu.Lock()
	db.fail = false
	db.mu.Unlock()
	wsSend(t, conn, submit)
	if ack := wsRecv(t, conn, "circuitAck"); ack["ok"] != true || ack["requestId"] != "result-1" {
		t.Fatal(ack)
	}
	if board := wsRecv(t, conn, "circuitUpdate"); board["car"] != ultra ||
		len(board["circuitLeaderboard"].([]any)) != 1 {
		t.Fatal(board)
	}
	wsSend(t, conn, submit)
	if repeated := wsRecv(t, conn, "circuitAck"); repeated["ok"] != true {
		t.Fatal(repeated)
	}
	submit["requestId"] = "another-id"
	wsSend(t, conn, submit)
	if replay := wsRecv(t, conn, "circuitAck"); replay["ok"] != false || replay["error"] != "invalid_run" {
		t.Fatal(replay)
	}
	wsSend(t, conn, map[string]any{"type": "circuitRead", "track": trackID, "car": yu7})
	if board := wsRecv(t, conn, "circuitUpdate"); board["car"] != yu7 ||
		len(board["circuitLeaderboard"].([]any)) != 1 {
		t.Fatal(board)
	}
	// Keep the original client on Ultra while the same visitor opens YU7.
	wsSend(t, conn, map[string]any{"type": "circuitRead", "track": trackID, "car": ultra})
	ultraBoard := wsRecv(t, conn, "circuitUpdate")
	another, _, err := dial(goodOrigin)
	if err != nil {
		t.Fatal(err)
	}
	defer another.CloseNow()
	hello["token"] = token
	hello["car"] = yu7
	wsSend(t, another, hello)
	if reconnect := wsRecv(t, another, "circuitInit"); reconnect["token"] != token || reconnect["car"] != yu7 ||
		!reflect.DeepEqual(reconnect["circuitLeaderboard"], ultraBoard["circuitLeaderboard"]) {
		t.Fatal(reconnect)
	}
	for i, ms := range []int32{7200, 9000} {
		seconds.Add(10)
		wsSend(t, another, map[string]any{"type": "circuitRunStart", "requestId": "yu7-run", "track": trackID, "car": yu7})
		yu7Run := wsRecv(t, another, "circuitRun")
		seconds.Add(10)
		tag := []string{"NEW", "OLD"}[i]
		wsSend(t, another, map[string]any{
			"type": "circuitInsert", "requestId": "yu7-result", "track": trackID, "car": yu7,
			"nonce": yu7Run["nonce"], "tag": tag, "countryCode": "CN", "duration": ms,
			"checkpointTimings": []int32{0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, ms},
		})
		if ack := wsRecv(t, another, "circuitAck"); ack["ok"] != true {
			t.Fatal(ack)
		}
		left, right := wsRecv(t, conn, "circuitUpdate"), wsRecv(t, another, "circuitUpdate")
		rows := left["circuitLeaderboard"].([]any)
		if left["car"] != ultra || right["car"] != yu7 || len(rows) != 1 || rows[0].([]any)[0] != "NEW" ||
			!reflect.DeepEqual(rows, right["circuitLeaderboard"]) {
			t.Fatalf("cars should see one shared personal best: %v %v", left, right)
		}
	}
	seconds.Add(86400)
	server.updateDay(context.Background())
	_, midnight := raceDay(server.clock())
	for c, car := range map[*websocket.Conn]string{conn: ultra, another: yu7} {
		payload := wsRecv(t, c, "circuitUpdate")
		if payload["car"] != car || payload["circuitResetTime"] != midnight || len(payload["circuitLeaderboard"].([]any)) != 0 {
			t.Fatalf("shared rollover: %v", payload)
		}
	}
	db.mu.Lock()
	defer db.mu.Unlock()
	if len(db.results) != 1 || db.results[0].Tag != "NEW" || db.results[0].Car != yu7 ||
		db.results[0].Country != "cn" || db.results[0].Duration != 7200 {
		t.Fatalf("invalid, duplicate or unnormalized save: %v", db.results)
	}
}

func TestGarageVehiclesUseSharedTrack(t *testing.T) {
	for _, item := range []scope{
		{trackID, "xiaomi-su7-ultra"},
		{trackID, "xiaomi-yu7-2025"},
		{trackID, "tesla-roadster-2020"},
		{trackID, "porsche-911-carrera-4s"},
		{trackID, "xiaomi-vision-gt"},
	} {
		if !item.valid() {
			t.Fatalf("vehicle must be accepted on the existing track: %v", item)
		}
	}
}
