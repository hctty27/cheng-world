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
	for _, p := range []string{"/api/admin/projects", "/api/admin/whispers", "/api/admin/world-season", "/api/admin/world-showcase"} {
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

func TestPortfolioWhisperSeasonAndShowcaseAdminPostgres(t *testing.T) {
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
		for _, migration := range []string{portfolioMigration, worldSeasonMigration, worldShowcaseMigration} {
			if _, err := db.Exec(ctx, migration); err != nil {
				t.Fatal(err)
			}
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
	seasonPath := "/api/admin/world-season"
	var initial seasonSettings
	if err := json.Unmarshal(request("GET", seasonPath, "", 200).Body.Bytes(), &initial); err != nil ||
		initial.Revision != 0 || !initial.Enabled || initial.From != "12-01" || initial.Through != "12-31" {
		t.Fatal(initial, err)
	}
	const update = `{"revision":0,"enabled":false,"from":"12-29","through":"01-04"}`
	request("PUT", seasonPath, `{"revision":0,"enabled":true,"from":"02-30","through":"12-31"}`, 400)
	request("PUT", seasonPath, `{"revision":0,"from":"02-29","through":"12-31"}`, 400)
	request("PUT", seasonPath, `{"enabled":true,"from":"12-01","through":"12-31"}`, 400)
	for _, origin := range []string{"https://other.example", "https://admin.example"} {
		req := httptest.NewRequest("PUT", seasonPath, strings.NewReader(update))
		req.Header.Set(accessAssertion, "fixture")
		req.Header.Set("Origin", origin)
		if origin != "https://admin.example" {
			req.Header.Set("X-Cheng-Admin", "1")
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != 403 || w.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Fatalf("invalid write accepted: %d %s", w.Code, w.Body)
		}
	}
	request("PUT", seasonPath, update, 200)
	request("PUT", seasonPath, update, 409)
	if _, err := db.Exec(ctx, worldSeasonMigration); err != nil {
		t.Fatal(err)
	}
	for origin, code := range map[string]int{"https://game.example": 200, "https://other.example": 403} {
		req := httptest.NewRequest("GET", "/api/world-season", nil)
		req.Header.Set("Origin", origin)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != code {
			t.Fatal(w.Code, w.Body)
		}
		if code == 200 && (w.Header().Get("Access-Control-Allow-Origin") != origin ||
			strings.TrimSpace(w.Body.String()) != `{"enabled":false,"from":"12-29","through":"01-04"}`) {
			t.Fatal(w.Header(), w.Body)
		}
	}
	showcasePath := "/api/admin/world-showcase"
	readShowcase := func() showcaseDraft {
		t.Helper()
		var d showcaseDraft
		if err := json.Unmarshal(request("GET", showcasePath, "", 200).Body.Bytes(), &d); err != nil {
			t.Fatal(err)
		}
		return d
	}
	publicShowcase := func(origin string, status int) string {
		t.Helper()
		req := httptest.NewRequest("GET", "/api/world-showcase", nil)
		req.Header.Set("Origin", origin)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != status || (w.Header().Get("Access-Control-Allow-Origin") == origin) != (status == 200) {
			t.Fatal(w.Code, w.Header(), w.Body)
		}
		return strings.TrimSpace(w.Body.String())
	}
	d := readShowcase()
	if d.Published || d.Revision != 0 || len(d.Content.Social) != 1 || len(d.Content.Lab) != 13 {
		t.Fatal("default showcase not seeded in the editor")
	}
	payload := func(rev int64) string {
		t.Helper()
		data, err := json.Marshal(showcaseInput{Revision: &rev, Content: d.Content})
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}
	d.Content.Lab[0].Title = "Unpublished entry"
	d.Content.Lab[0].Visible = false
	first := payload(0)
	if w := publicShowcase("https://game.example", 200); w != `{"configured":false}` {
		t.Fatal(w)
	}
	publicShowcase("https://other.example", 403)
	req = httptest.NewRequest("PUT", showcasePath, strings.NewReader(first))
	req.Header.Set(accessAssertion, "fixture")
	req.Header.Set("Origin", "https://admin.example")
	w = httptest.NewRecorder()
	mux.ServeHTTP(w, req)
	if w.Code != 403 {
		t.Fatal("accepted write without required header", w.Code)
	}
	request("PUT", showcasePath, first, 200)
	if updated := readShowcase(); updated.Revision != 1 || updated.Published || updated.Content.Lab[0].Title != "Unpublished entry" {
		t.Fatal(updated)
	}
	if w := publicShowcase("https://game.example", 200); w != `{"configured":false}` {
		t.Fatal("draft became public", w)
	}
	request("POST", showcasePath+"/publish", first, 409)
	request("POST", showcasePath+"/publish", payload(1), 200)
	before := publicShowcase("https://game.example", 200)
	var published showcasePublic
	if err := json.Unmarshal([]byte(before), &published); err != nil || !published.Configured ||
		published.Content == nil || len(published.Content.Lab) != 12 || strings.Contains(before, "Unpublished entry") ||
		strings.Contains(before, `"revision"`) {
		t.Fatal(before, err)
	}
	savedLab := d.Content.Lab
	d.Content.Lab = []showcaseLab{}
	d.Content.Social = []showcaseSocial{}
	request("PUT", showcasePath, payload(2), 200)
	if after := publicShowcase("https://game.example", 200); before != after {
		t.Fatal("saved draft changed public snapshot", after)
	}
	request("POST", showcasePath+"/publish", payload(3), 200)
	if after := publicShowcase("https://game.example", 200); !strings.Contains(after, `"social":[],"lab":[]`) {
		t.Fatal(after)
	}
	d.Content.Lab = savedLab
	d.Content.Lab[1].URL = "javascript:alert(1)"
	request("PUT", showcasePath, payload(4), 400)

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
