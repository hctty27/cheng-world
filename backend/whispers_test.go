package main

import (
	"context"
	"encoding/hex"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/vmihailenco/msgpack/v5"
)

func TestWhispersBoundedBinary(t *testing.T) {
	msg := map[string]any{"type": "whispersInsert", "requestId": "w-1", "position": []any{float32(-2.4), int16(-7), 91}, "message": " 你好，深圳 ", "countryCode": "CN"}
	parse := func() (whisperRequest, bool) {
		raw, err := msgpack.Marshal(msg)
		if err != nil {
			t.Fatal(err)
		}
		req, err := decodeWhisper(raw)
		if err != nil {
			return req, false
		}
		return req.normalize()
	}
	r, ok := parse()
	if !ok || r.Message != "你好，深圳" || r.Country != "cn" || r.Position[1] != -7 || r.Position[2] != 91 {
		t.Fatalf("unicode and mixed-coordinate wire decoding: %+v, %v", r, ok)
	}
	msg["position"] = []float64{1, 2, math.Inf(1)}
	if _, ok := parse(); ok {
		t.Fatal("accepted nonfinite position")
	}
	msg["position"] = []float64{1, 2, 97}
	if _, ok := parse(); ok {
		t.Fatal("accepted outside world")
	}
	msg["position"] = []float64{1, 2, 3}
	for _, body := range []string{"<script>", strings.Repeat("程", 31), "\x00", "替\u202E换", "   ", string([]byte{0xff})} {
		msg["message"] = body
		if _, ok := parse(); ok {
			t.Fatalf("accepted %q", body)
		}
	}
	// Duplicate map keys, hostile coordinates array length, and trailing bytes.
	for _, data := range []string{"82a474797065ad776869737065727348656c6c6fa474797065ad776869737065727348656c6c6f", "81a8706f736974696f6eddffffffff", "81a474797065ad776869737065727348656c6c6f00"} {
		raw, err := hex.DecodeString(data)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := decodeWhisper(raw); err == nil {
			t.Fatalf("accepted hostile wire: %x", raw)
		}
	}
}

func TestWhispersModerationWebSocketPostgreSQL(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not configured")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
	defer cancel()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal("invalid test database configuration")
	}
	defer admin.Close()
	schema := pgx.Identifier{"cw_whispers_test_" + randomID(8)}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer func() {
		clean, end := context.WithTimeout(context.Background(), 5*time.Second)
		defer end()
		if _, err := admin.Exec(clean, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	}()
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	config.ConnConfig.RuntimeParams["search_path"] = schema
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	store := postgresStore{db}
	for range 2 {
		if err := store.applyWhisperMigration(ctx); err != nil {
			t.Fatal(err)
		}
	}

	const origin = "https://example.test"
	key := []byte(strings.Repeat("w", 32))
	srv := newRaceServer(store, key, map[string]bool{origin: true})
	disabled := httptest.NewRecorder()
	srv.handler().ServeHTTP(disabled, httptest.NewRequest("GET", "/whispers", nil))
	if disabled.Code != http.StatusNotFound {
		t.Fatalf("disabled route: %d", disabled.Code)
	}
	srv.whispers = newWhispersHub(store, srv, key)
	httpSrv := httptest.NewServer(srv.handler())
	defer httpSrv.Close()
	socket := "ws" + strings.TrimPrefix(httpSrv.URL, "http") + "/whispers"
	dial := func(v string) (*websocket.Conn, *http.Response, error) {
		return websocket.Dial(ctx, socket, &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {v}}})
	}
	if _, resp, err := dial("https://invalid.test"); err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("incorrect origin not rejected: %v %v", resp, err)
	}
	newClient := func(token string) (*websocket.Conn, map[string]any) {
		t.Helper()
		c, _, err := dial(origin)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = c.CloseNow() })
		wsSend(t, c, map[string]any{"type": "whispersHello", "token": token})
		return c, wsRecv(t, c, "whispersInit")
	}
	author, authorInit := newClient("")
	guest, guestInit := newClient("")
	defer author.CloseNow()
	defer guest.CloseNow()
	if !reflect.DeepEqual(guestInit["whispers"], []any{}) {
		t.Fatal(guestInit)
	}
	input := map[string]any{"type": "whispersInsert", "requestId": "w-1", "position": []any{2.25, -7, -63.5}, "message": "深圳你好", "countryCode": "CN"}
	wsSend(t, author, input)
	ack := wsRecv(t, author, "whispersAck")
	id, ok := ack["id"].(string)
	if !ok || len(id) != 22 || ack["ok"] != true || ack["status"] != "pending" {
		t.Fatal(ack)
	}
	srv.whispers.refresh(ctx)
	if pending := wsRecv(t, guest, "whispersSnapshot"); len(pending["whispers"].([]any)) != 0 {
		t.Fatal(pending)
	}
	_ = wsRecv(t, author, "whispersSnapshot")
	token := authorInit["token"].(string)
	reconnected, init := newClient(token)
	defer reconnected.CloseNow()
	if init["token"] != token || len(init["whispers"].([]any)) != 0 {
		t.Fatal(init)
	}
	wsSend(t, reconnected, input)
	if duplicate := wsRecv(t, reconnected, "whispersAck"); duplicate["id"] != id || duplicate["status"] != "pending" {
		t.Fatal(duplicate)
	}
	input["message"] = "changed"
	wsSend(t, reconnected, input)
	if conflict := wsRecv(t, reconnected, "whispersAck"); conflict["error"] != "conflict" {
		t.Fatal(conflict)
	}
	input["requestId"] = "w-2"
	wsSend(t, reconnected, input)
	if pending := wsRecv(t, reconnected, "whispersAck"); pending["error"] != "already_pending" {
		t.Fatal(pending)
	}
	rows, err := store.listWhispers(ctx, true)
	if err != nil || len(rows) != 1 || rows[0].Message != "深圳你好" {
		t.Fatalf("CLI pending: %v %v", rows, err)
	}
	if approved, err := store.moderateWhisper(ctx, "approve", id); err != nil || !approved {
		t.Fatalf("approve: %v %v", approved, err)
	}
	srv.whispers.refresh(ctx)
	for _, c := range []*websocket.Conn{author, guest, reconnected} {
		b := wsRecv(t, c, "whispersSnapshot")["whispers"].([]any)
		if len(b) != 1 {
			t.Fatal(b)
		}
		msg := b[0].(map[string]any)
		if msg["id"] != id || msg["message"] != "深圳你好" || msg["countryCode"] != "cn" || msg["createdAt"] == nil {
			t.Fatal(msg)
		}
	}
	if deleted, err := store.moderateWhisper(ctx, "delete", id); err != nil || !deleted {
		t.Fatalf("delete: %v %v", deleted, err)
	}
	srv.whispers.refresh(ctx)
	for _, c := range []*websocket.Conn{author, guest, reconnected} {
		if b := wsRecv(t, c, "whispersSnapshot")["whispers"].([]any); len(b) != 0 {
			t.Fatal(b)
		}
	}
	var saved string
	if err := db.QueryRow(ctx, "SELECT message FROM cheng_whispers WHERE id=$1", id).Scan(&saved); err != nil || saved != "" {
		t.Fatalf("deletion failed to redact: %q %v", saved, err)
	}
	for i := range 35 {
		_, err := db.Exec(ctx, `INSERT INTO cheng_whispers (id,visitor,peer_hash,request_id,payload_hash,x,y,z,message,country,status,approved_at)
		VALUES ($1,'test','test',$1,'test',0,0,0,'test','','approved',now()+$2*interval '1 second')`, randomID(16), i)
		if err != nil {
			t.Fatal(err)
		}
	}
	if latest, err := store.publicWhispers(ctx); err != nil || len(latest) != whisperLimit {
		t.Fatalf("capped public history: %v %v", len(latest), err)
	}
}
