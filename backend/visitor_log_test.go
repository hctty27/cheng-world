package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type memoryVisitorLog struct {
	visitor string
	ip      string
	writes  int
}

func (m *memoryVisitorLog) recordVisit(_ context.Context, visitor, phase, ip string) error {
	m.visitor, m.ip = visitor, ip
	m.writes++
	return nil
}
func (m *memoryVisitorLog) listVisitorLog(context.Context, int) (visitorLogPage, error) {
	return visitorLogPage{Rows: []visitorLogRow{{IP: m.ip}}}, nil
}

func TestVisitorLogOriginProxyPrivacyAndAdminIsolation(t *testing.T) {
	log := &memoryVisitorLog{}
	race := newRaceServer(nil, []byte(strings.Repeat("a", 32)), map[string]bool{"https://hcsi.cc": true})
	race.trustedProxies = []netip.Prefix{netip.MustParsePrefix("10.2.0.0/24")}
	v := &visitorLogHTTP{store: log, race: race}
	admin := &adminHTTP{authorize: func(r *http.Request) bool { return r.Header.Get("X-Test-Access") == "yes" }}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/visits", v.record)
	mux.HandleFunc("GET /api/admin/visits", admin.protect(v.admin))
	request := func(origin, peer, forwarded, gpc, token string) *httptest.ResponseRecorder {
		payload, _ := json.Marshal(map[string]string{"phase": "open", "token": token})
		r := httptest.NewRequest("POST", "/api/visits", strings.NewReader(string(payload)))
		r.RemoteAddr = peer
		r.Header.Set("Origin", origin)
		r.Header.Set("CF-Connecting-IP", forwarded)
		r.Header.Set("Sec-GPC", gpc)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	w := request("https://hcsi.cc", "10.2.0.5:2000", "203.0.113.42", "", "")
	if w.Code != 200 || log.ip != "203.0.113.42" || strings.Contains(w.Body.String(), log.ip) {
		t.Fatal("trusted full address must be stored but not returned by the public endpoint")
	}
	var data map[string]string
	if err := json.Unmarshal(w.Body.Bytes(), &data); err != nil {
		t.Fatal(err)
	}
	old := log.visitor
	w = request("https://hcsi.cc", "198.51.100.12:2000", "203.0.113.42", "", data["token"])
	if w.Code != 200 || log.ip != "198.51.100.12" || old != log.visitor {
		t.Fatal("ignore spoofed forwarding headers; keep the signed visitor across IP changes")
	}
	if got := request("https://elsewhere.test", "198.51.100.12:2000", "", "", ""); got.Code != 403 {
		t.Fatal("unexpected cross-origin write")
	}
	if got := request("https://hcsi.cc", "198.51.100.12:2000", "", "1", ""); got.Code != 204 || log.writes != 2 {
		t.Fatal("privacy signal must disable collection")
	}
	for _, authorized := range []bool{false, true} {
		r := httptest.NewRequest("GET", "/api/admin/visits", nil)
		if authorized {
			r.Header.Set("X-Test-Access", "yes")
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if authorized != (w.Code == 200 && strings.Contains(w.Body.String(), log.ip)) || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("admin log exposure or caching mismatch")
		}
	}
}

func TestVisitorPlayCreditDoesNotCountIdleGaps(t *testing.T) {
	now := time.Now()
	for _, test := range []struct {
		ago      time.Duration
		expected int64
	}{
		{30 * time.Second, 30000}, {80 * time.Second, 0}, {-time.Second, 0},
	} {
		last := now.Add(-test.ago)
		if got := visitorPlayCredit(&last, now); got != test.expected {
			t.Errorf("credit=%d want=%d", got, test.expected)
		}
	}
}

func TestPostgreSQLVisitorLog(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not configured")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal("invalid TEST_DATABASE_URL")
	}
	defer admin.Close()
	schema := pgx.Identifier{"cw_visits_test_" + randomID(8)}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer func() { _, _ = admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE") }()
	conf, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal("invalid TEST_DATABASE_URL")
	}
	conf.ConnConfig.RuntimeParams["search_path"] = schema
	db, err := pgxpool.NewWithConfig(ctx, conf)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	store := postgresStore{db}
	for range 2 {
		if _, err = db.Exec(ctx, visitorLogMigration); err != nil {
			t.Fatal(err)
		}
	}
	save := func(id, phase string) {
		t.Helper()
		if err := store.recordVisit(ctx, id, phase, "2001:db8::f"); err != nil {
			t.Fatal(err)
		}
	}
	save("abcd", "open")
	save("abcd", "drive")
	if _, err = db.Exec(ctx, "UPDATE cheng_visitor_sessions SET last_active_at=now()-interval '25 seconds'"); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	errs := make(chan error, 5)
	for range 5 {
		wg.Add(1)
		go func() { defer wg.Done(); errs <- store.recordVisit(ctx, "abcd", "active", "2001:db8::f") }()
	}
	wg.Wait()
	for range 5 {
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
	}
	save("efgh", "open")
	p, err := store.listVisitorLog(ctx, 0)
	if err != nil {
		t.Fatal(err)
	}
	if p.TodayVisitors != 2 || p.TodayDrivers != 1 || p.MedianSeconds < 25 || p.MedianSeconds > 28 || len(p.Rows) != 2 || p.Rows[1].IP != "2001:db8::f" || p.Rows[1].PlaySeconds < 25 || p.Rows[1].PlaySeconds > 28 {
		t.Fatalf("visitor summary or dedup mismatch: %#v", p)
	}
}
