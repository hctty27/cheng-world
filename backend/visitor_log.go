package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/netip"
	"strconv"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

//go:embed migrations/006_visitor_log.sql
var visitorLogMigration string

const (
	visitorSessionGap = 30 * time.Minute
	visitorPulseGap   = 45 * time.Second
	visitorRetention  = 30 * 24 * time.Hour
	visitorPageSize   = 50
)

type visitorLogRow struct {
	ID          int64      `json:"id"`
	OpenedAt    time.Time  `json:"openedAt"`
	DrivingAt   *time.Time `json:"drivingAt"`
	LastSeenAt  time.Time  `json:"lastSeenAt"`
	PlaySeconds int64      `json:"playSeconds"`
	IP          string     `json:"ip"`
}
type visitorLogPage struct {
	Rows          []visitorLogRow `json:"rows"`
	TodayVisitors int             `json:"todayVisitors"`
	TodayDrivers  int             `json:"todayDrivers"`
	MedianSeconds int             `json:"medianSeconds"`
	HasMore       bool            `json:"hasMore"`
}

type visitorLogStore interface {
	recordVisit(context.Context, string, string, string) error
	listVisitorLog(context.Context, int) (visitorLogPage, error)
}

func visitorSubnet(raw string) string {
	ip, err := netip.ParseAddr(raw)
	if err != nil || ip.Zone() != "" {
		return ""
	}
	ip = ip.Unmap()
	if !ip.IsGlobalUnicast() || ip.IsPrivate() {
		return ""
	}
	bits := 48
	if ip.Is4() {
		bits = 24
	}
	return netip.PrefixFrom(ip, bits).Masked().String()
}

func visitorIPAddress(raw string) string {
	ip, err := netip.ParseAddr(raw)
	if err != nil || ip.Zone() != "" {
		return ""
	}
	ip = ip.Unmap()
	if !ip.IsGlobalUnicast() || ip.IsPrivate() {
		return ""
	}
	return ip.String()
}

// Per-minute counters bound both database work and the in-memory keyspace.
// Only masked prefixes are kept even in the limiter.
type visitorLogLimiter struct {
	mu     sync.Mutex
	minute int64
	total  int
	peers  map[string]int
}

func (l *visitorLogLimiter) allow(prefix string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if minute := now.Unix() / 60; minute != l.minute || l.peers == nil {
		l.minute, l.total, l.peers = minute, 0, make(map[string]int)
	}
	if l.total >= 900 || l.peers[prefix] >= 120 {
		return false
	}
	l.total++
	l.peers[prefix]++
	return true
}

type visitorLogHTTP struct {
	store visitorLogStore
	race  *raceServer
	limit visitorLogLimiter
}

func (v *visitorLogHTTP) record(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Vary", "Origin")
	w.Header().Set("Cache-Control", "no-store")
	origin := r.Header.Get("Origin")
	if !v.race.origins[origin] || origin == "" {
		adminError(w, 403, "origin not allowed")
		return
	}
	w.Header().Set("Access-Control-Allow-Origin", origin)
	if r.Header.Get("Sec-GPC") == "1" || r.Header.Get("DNT") == "1" {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	ip := visitorIPAddress(v.race.peerAddress(r))
	if !v.limit.allow(visitorSubnet(ip), time.Now()) {
		adminError(w, 429, "too many visits")
		return
	}
	var message struct {
		Token string `json:"token"`
		Phase string `json:"phase"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 512))
	dec.DisallowUnknownFields()
	if dec.Decode(&message) != nil || dec.Decode(new(any)) != io.EOF ||
		(message.Phase != "open" && message.Phase != "drive" && message.Phase != "active") {
		adminError(w, 400, "invalid visit")
		return
	}
	id, token := v.race.signer.visitor(message.Token)
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	if err := v.store.recordVisit(ctx, id, message.Phase, ip); err != nil {
		adminError(w, 503, "visitor log unavailable")
		return
	}
	writeAdminJSON(w, 200, map[string]string{"token": token})
}

func (v *visitorLogHTTP) admin(w http.ResponseWriter, r *http.Request) {
	page, err := strconv.Atoi(r.URL.Query().Get("page"))
	if err != nil {
		page = 0
	}
	if page < 0 || page > 200 {
		adminError(w, 400, "无效页码")
		return
	}
	result, err := v.store.listVisitorLog(r.Context(), page)
	if err != nil {
		adminError(w, 503, "访客日志暂不可用")
		return
	}
	writeAdminJSON(w, 200, result)
}

func visitorPlayCredit(previous *time.Time, now time.Time) int64 {
	if previous == nil {
		return 0
	}
	if delta := now.Sub(*previous); delta > 0 && delta <= visitorPulseGap {
		return delta.Milliseconds()
	}
	return 0
}

func (s postgresStore) recordVisit(ctx context.Context, visitor, phase, ip string) error {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Serialize writes across tabs and app replicas for the signed visitor.
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 831004))", visitor); err != nil {
		return err
	}
	now := time.Now().UTC()
	var id int64
	var opened, last time.Time
	var active *time.Time
	err = tx.QueryRow(ctx, `SELECT id,opened_at,last_seen_at,last_active_at FROM cheng_visitor_sessions
		WHERE visitor=$1 ORDER BY id DESC LIMIT 1`, visitor).Scan(&id, &opened, &last, &active)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	driving := phase != "open"
	if id == 0 || now.Sub(last) > visitorSessionGap || now.Sub(opened) >= 24*time.Hour {
		_, err = tx.Exec(ctx, `INSERT INTO cheng_visitor_sessions
			(visitor,opened_at,last_seen_at,driving_at,last_active_at,client_ip)
			VALUES ($1,$2::timestamptz,$2,CASE WHEN $3 THEN $2 END,CASE WHEN $3 THEN $2 END,$4)`, visitor, now, driving, ip)
	} else {
		var credit int64
		if phase == "active" {
			credit = visitorPlayCredit(active, now)
		}
		_, err = tx.Exec(ctx, `UPDATE cheng_visitor_sessions SET
			last_seen_at=GREATEST(last_seen_at,$2::timestamptz),
			driving_at=COALESCE(driving_at,CASE WHEN $3 THEN $2 END),
			last_active_at=CASE WHEN $3 THEN GREATEST(last_active_at,$2) ELSE last_active_at END,
			play_ms=play_ms+$4,
			client_ip=CASE WHEN $5 <> '' THEN $5 ELSE client_ip END
			WHERE id=$1`, id, now, driving, credit, ip)
	}
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s postgresStore) listVisitorLog(ctx context.Context, page int) (visitorLogPage, error) {
	out := visitorLogPage{Rows: []visitorLogRow{}}
	now := time.Now().UTC()
	zone := time.FixedZone("Asia/Shanghai", 8*60*60)
	local := now.In(zone)
	today := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, zone)
	if err := s.db.QueryRow(ctx, `SELECT count(*),count(*) FILTER (WHERE drove),
		COALESCE(round(percentile_cont(0.5) WITHIN GROUP (ORDER BY time_ms) FILTER (WHERE drove) / 1000),0)::int
		FROM (SELECT visitor,bool_or(driving_at IS NOT NULL) AS drove,sum(play_ms) AS time_ms
		FROM cheng_visitor_sessions WHERE opened_at >= $1 GROUP BY visitor) daily`, today).
		Scan(&out.TodayVisitors, &out.TodayDrivers, &out.MedianSeconds); err != nil {
		return out, err
	}
	rows, err := s.db.Query(ctx, `SELECT id,opened_at,driving_at,last_seen_at,play_ms/1000,client_ip
		FROM cheng_visitor_sessions WHERE opened_at >= $1
		ORDER BY opened_at DESC,id DESC LIMIT $2 OFFSET $3`, now.Add(-visitorRetention), visitorPageSize+1, page*visitorPageSize)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var row visitorLogRow
		if err := rows.Scan(&row.ID, &row.OpenedAt, &row.DrivingAt, &row.LastSeenAt, &row.PlaySeconds, &row.IP); err != nil {
			return out, err
		}
		out.Rows = append(out.Rows, row)
	}
	if len(out.Rows) > visitorPageSize {
		out.Rows = out.Rows[:visitorPageSize]
		out.HasMore = page < 200
	}
	return out, rows.Err()
}

func (s postgresStore) maintainVisitorLog(ctx context.Context) {
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for {
		prune, cancel := context.WithTimeout(ctx, 10*time.Second)
		_, err := s.db.Exec(prune, "DELETE FROM cheng_visitor_sessions WHERE opened_at < $1", time.Now().Add(-visitorRetention))
		cancel()
		if err != nil && ctx.Err() == nil {
			log.Print("visitor log retention cleanup failed")
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
