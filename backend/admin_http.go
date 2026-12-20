package main

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type adminStore interface {
	readPortfolio(context.Context) (portfolioDraft, error)
	publicPortfolio(context.Context) (portfolioPublic, error)
	savePortfolio(context.Context, portfolioDraft, bool) (bool, error)
	moderationWhispers(context.Context, string, int) ([]whisperRow, error)
	moderateWhisper(context.Context, string, string) (bool, error)
}

type adminHTTP struct {
	store    adminStore
	keyHash  [32]byte
	enabled  bool
	whispers bool
	ui       string
	origins  map[string]bool
}

func newAdminHTTP(store adminStore, origins map[string]bool, whispers bool) (*adminHTTP, error) {
	a := &adminHTTP{store: store, origins: origins, whispers: whispers, ui: strings.TrimSpace(os.Getenv("CHENG_ADMIN_UI_DIR"))}
	key := os.Getenv("CHENG_ADMIN_KEY")
	if key == "" {
		if a.ui != "" {
			return nil, errors.New("CHENG_ADMIN_UI_DIR requires CHENG_ADMIN_KEY")
		}
		return a, nil
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(key)
	if err != nil || len(raw) < 32 {
		return nil, errors.New("CHENG_ADMIN_KEY must contain at least 32 random bytes in unpadded base64url")
	}
	a.enabled = true
	a.keyHash = sha256.Sum256([]byte(key))
	if a.ui != "" {
		if f, err := os.Stat(filepath.Join(a.ui, "index.html")); err != nil || !f.Mode().IsRegular() {
			return nil, errors.New("admin UI build not found")
		}
	}
	return a, nil
}

func writeAdminJSON(w http.ResponseWriter, code int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(value)
}

func adminError(w http.ResponseWriter, code int, msg string) {
	writeAdminJSON(w, code, map[string]string{"error": msg})
}

func (a *adminHTTP) protect(f http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		key, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		candidate := sha256.Sum256([]byte(key))
		if !ok || subtle.ConstantTimeCompare(candidate[:], a.keyHash[:]) != 1 {
			adminError(w, http.StatusUnauthorized, "管理密钥无效")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		f(w, r.WithContext(ctx))
	}
}

func (a *adminHTTP) register(m *http.ServeMux) {
	m.HandleFunc("GET /api/projects", a.public)
	if !a.enabled {
		return
	}
	m.HandleFunc("GET /api/admin/projects", a.protect(a.projects))
	m.HandleFunc("PUT /api/admin/projects", a.protect(a.projects))
	m.HandleFunc("POST /api/admin/projects/publish", a.protect(a.projects))
	m.HandleFunc("GET /api/admin/whispers", a.protect(a.whisperList))
	m.HandleFunc("POST /api/admin/whispers/{id}/{action}", a.protect(a.whisperAction))
	if a.ui != "" {
		m.HandleFunc("GET /admin/{$}", a.securePage(func(w http.ResponseWriter, r *http.Request) {
			http.ServeFile(w, r, filepath.Join(a.ui, "index.html"))
		}))
		m.HandleFunc("GET /admin/assets/{file}", a.securePage(func(w http.ResponseWriter, r *http.Request) {
			name := r.PathValue("file")
			ext := filepath.Ext(name)
			if name != filepath.Base(name) || ext != ".js" && ext != ".css" {
				http.NotFound(w, r)
				return
			}
			http.ServeFile(w, r, filepath.Join(a.ui, "assets", name))
		}))
	}
}

func (a *adminHTTP) securePage(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
		next(w, r)
	}
}

func (a *adminHTTP) public(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Vary", "Origin")
	w.Header().Set("Cache-Control", "no-store")
	origin := r.Header.Get("Origin")
	if origin != "" {
		if !a.origins[origin] {
			adminError(w, 403, "origin not allowed")
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	p, err := a.store.publicPortfolio(ctx)
	if err != nil {
		adminError(w, 503, "项目暂不可用")
		return
	}
	writeAdminJSON(w, 200, p)
}

func (a *adminHTTP) projects(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		d, err := a.store.readPortfolio(r.Context())
		if err != nil {
			adminError(w, 503, "读取失败")
			return
		}
		writeAdminJSON(w, 200, d)
		return
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256<<10))
	dec.DisallowUnknownFields()
	var d portfolioDraft
	if dec.Decode(&d) != nil || dec.Decode(new(any)) != io.EOF {
		adminError(w, 400, "项目格式无效")
		return
	}
	if err := normalizeProjects(d.Projects); err != nil {
		adminError(w, 400, err.Error())
		return
	}
	ok, err := a.store.savePortfolio(r.Context(), d, r.Method == http.MethodPost)
	switch {
	case err != nil:
		adminError(w, 503, "保存失败")
	case !ok:
		adminError(w, 409, "项目已在另一处更新，请重新载入")
	default:
		d.Revision++
		writeAdminJSON(w, 200, d)
	}
}

func (a *adminHTTP) whisperList(w http.ResponseWriter, r *http.Request) {
	if !a.whispers {
		adminError(w, 404, "留言未启用")
		return
	}
	status := r.URL.Query().Get("status")
	if status == "" {
		status = "pending"
	}
	if status != "pending" && status != "approved" && status != "discarded" {
		adminError(w, 400, "无效状态")
		return
	}
	page := 0
	if raw := r.URL.Query().Get("page"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 0 || n > 10000 {
			adminError(w, 400, "无效页码")
			return
		}
		page = n
	}
	rows, err := a.store.moderationWhispers(r.Context(), status, page*50)
	if err != nil {
		adminError(w, 503, "读取失败")
		return
	}
	writeAdminJSON(w, 200, rows)
}

func (a *adminHTTP) whisperAction(w http.ResponseWriter, r *http.Request) {
	if !a.whispers {
		adminError(w, 404, "留言未启用")
		return
	}
	id, action := r.PathValue("id"), r.PathValue("action")
	if len(id) != 22 || !requestIDOK(id) || action != "approve" && action != "delete" {
		adminError(w, 400, "无效审核操作")
		return
	}
	ok, err := a.store.moderateWhisper(r.Context(), action, id)
	switch {
	case err != nil:
		adminError(w, 503, "审核失败")
	case !ok:
		adminError(w, 409, "留言状态已改变，请刷新")
	default:
		writeAdminJSON(w, 200, map[string]bool{"ok": true})
	}
}
