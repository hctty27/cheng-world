package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestAdminRejectsUnauthenticatedRequestsBeforeStorage(t *testing.T) {
	m := http.NewServeMux()
	a := adminHTTP{authorize: func(r *http.Request) bool { return false }}
	a.register(m)
	for _, p := range []string{"/api/admin/projects", "/api/admin/whispers"} {
		r := httptest.NewRequest("GET", p, nil)
		r.Header.Set("Authorization", "Bearer wrong")
		w := httptest.NewRecorder()
		m.ServeHTTP(w, r)
		if w.Code != 401 || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	disabled := http.NewServeMux()
	(&adminHTTP{}).register(disabled)
	w := httptest.NewRecorder()
	disabled.ServeHTTP(w, httptest.NewRequest("GET", "/api/admin/projects", nil))
	if w.Code != 404 {
		t.Fatal(w.Code)
	}
}

func TestPortfolioAndWhisperAdminPostgres(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not configured")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	p, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer p.Close()
	schema := pgx.Identifier{"cw_admin_test_" + randomID(8)}.Sanitize()
	if _, err = p.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer func() {
		ctx, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		if _, err := p.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
	}()
	conf, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	conf.ConnConfig.RuntimeParams["search_path"] = schema
	db, err := pgxpool.NewWithConfig(ctx, conf)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	store := postgresStore{db}
	if err := store.applyWhisperMigration(ctx); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if _, err := db.Exec(ctx, portfolioMigration); err != nil {
			t.Fatal(err)
		}
	}
	id := randomID(16)
	if _, err := db.Exec(ctx, `INSERT INTO cheng_whispers
	(id,visitor,peer_hash,request_id,payload_hash,x,y,z,message,country)
	VALUES($1,'existing','p','request','payload',3,1,5,'已有留言','')`, id); err != nil {
		t.Fatal(err)
	}

	mux := http.NewServeMux()
	(&adminHTTP{store: store, authorize: func(r *http.Request) bool { return r.Header.Get(accessAssertion) == "fixture" }, adminOrigin: "https://admin.example", whispers: true,
		origins: map[string]bool{"https://game.example": true}}).register(mux)
	request := func(method, path, body string, code int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		if strings.HasPrefix(path, "/api/admin/") {
			r.Header.Set(accessAssertion, "fixture")
			r.Header.Set("Origin", "https://admin.example")
			r.Header.Set("X-Cheng-Admin", "1")
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != code {
			t.Fatalf("%s %s: got %d, want %d, %s", method, path, w.Code, code, w.Body)
		}
		return w
	}
	getPublic := func() portfolioPublic {
		req := httptest.NewRequest("GET", "/api/projects", nil)
		req.Header.Set("Origin", "https://game.example")
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		var pub portfolioPublic
		if w.Code != 200 || w.Header().Get("Access-Control-Allow-Origin") != "https://game.example" ||
			json.Unmarshal(w.Body.Bytes(), &pub) != nil {
			t.Fatalf("public: %d %s", w.Code, w.Body)
		}
		return pub
	}
	if getPublic().Configured {
		t.Fatal("season starts without a published portfolio")
	}
	req := httptest.NewRequest("GET", "/api/projects", nil)
	req.Header.Set("Origin", "https://other.example")
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, req)
	if w.Code != 403 || w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal(w.Code)
	}
	draft := `"projects":[{"title":"OpenShell","url":"https://example.com/","visible":true},{"title":"Private draft","visible":false}]`
	request("PUT", "/api/admin/projects", `{"revision":0,"projects":[{"title":"Invalid","visible":true,"url":"javascript:alert(1)"}]}`, 400)
	request("PUT", "/api/admin/projects", fmt.Sprintf(`{"revision":0,%s}`, draft), 200)
	if getPublic().Configured {
		t.Fatal("draft leaked")
	}
	request("POST", "/api/admin/projects/publish", fmt.Sprintf(`{"revision":0,%s}`, draft), 409)
	request("POST", "/api/admin/projects/publish", fmt.Sprintf(`{"revision":1,%s}`, draft), 200)
	if pub := getPublic(); !pub.Configured || len(pub.Projects) != 1 || pub.Projects[0].Title != "OpenShell" {
		t.Fatal(pub)
	}
	request("POST", "/api/admin/projects/publish", `{"revision":2,"projects":[]}`, 200)
	if pub := getPublic(); !pub.Configured || pub.Projects == nil || len(pub.Projects) != 0 {
		t.Fatal(pub)
	}
	if list := request("GET", "/api/admin/whispers?status=pending", "", 200); !strings.Contains(list.Body.String(), "已有留言") {
		t.Fatal(list.Body)
	}
	prefix := "/api/admin/whispers/" + id
	request("POST", prefix+"/approve", "", 200)
	if visible, err := store.publicWhispers(ctx); err != nil || len(visible) != 1 || visible[0].ID != id {
		t.Fatal(visible, err)
	}
	request("POST", prefix+"/approve", "", 409)
	request("POST", prefix+"/delete", "", 200)
	if visible, err := store.publicWhispers(ctx); err != nil || len(visible) != 0 {
		t.Fatal(visible, err)
	}
	if list := request("GET", "/api/admin/whispers?status=discarded", "", 200); strings.Contains(list.Body.String(), "已有留言") {
		t.Fatal(list.Body)
	}
}
