package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"time"

	"github.com/jackc/pgx/v5"
)

//go:embed migrations/002_whispers.sql
var whisperMigration string

type whisperRow struct {
	ID        string     `msgpack:"id" json:"id"`
	Position  [3]float64 `msgpack:"position" json:"position"`
	Message   string     `msgpack:"message" json:"message"`
	Country   string     `msgpack:"countryCode" json:"countryCode"`
	CreatedAt int64      `msgpack:"createdAt" json:"createdAt"`
}

type whisperStore interface {
	publicWhispers(context.Context) ([]whisperRow, error)
	submitWhisper(context.Context, whisperRequest, string, string) (id, status, code string, err error)
}

func (s postgresStore) applyWhisperMigration(ctx context.Context) error {
	_, err := s.db.Exec(ctx, whisperMigration)
	return err
}

func (s postgresStore) listWhispers(ctx context.Context, moderation bool) ([]whisperRow, error) {
	filter := "status='approved' ORDER BY approved_at DESC, id DESC LIMIT 30"
	if moderation {
		filter = "status='pending' ORDER BY created_at ASC, id ASC LIMIT 250"
	}
	rows, err := s.db.Query(ctx, "SELECT id, x, y, z, message, country, created_at FROM cheng_whispers WHERE "+filter)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]whisperRow, 0)
	for rows.Next() {
		var w whisperRow
		var when time.Time
		if err := rows.Scan(&w.ID, &w.Position[0], &w.Position[1], &w.Position[2], &w.Message, &w.Country, &when); err != nil {
			return nil, err
		}
		w.CreatedAt = when.UnixMilli()
		result = append(result, w)
	}
	return result, rows.Err()
}

func (s postgresStore) publicWhispers(ctx context.Context) ([]whisperRow, error) {
	return s.listWhispers(ctx, false)
}

func whisperFingerprint(r whisperRequest) string {
	for i, coordinate := range r.Position {
		// Normalize negative zero without reducing coordinate precision.
		if math.Signbit(coordinate) && coordinate == 0 {
			r.Position[i] = 0
		}
	}
	raw, _ := json.Marshal([]any{r.Message, r.Country, r.Position})
	digest := sha256.Sum256(raw)
	return hex.EncodeToString(digest[:])
}

func whisperPeerKey(secret []byte, peer string) string {
	h := hmac.New(sha256.New, secret)
	h.Write([]byte("cheng-whisper:peer:" + peer))
	return hex.EncodeToString(h.Sum(nil))
}

func (s postgresStore) submitWhisper(ctx context.Context, r whisperRequest, visitor, peer string) (id, status, code string, err error) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return "", "", "", err
	}
	defer tx.Rollback(ctx)
	// Admission is bounded and serialized across service processes: the pending
	// capacity and per-identity / peer windows cannot be exceeded by parallel submissions.
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(938431720)"); err != nil {
		return "", "", "", err
	}
	hash := whisperFingerprint(r)
	var oldHash string
	err = tx.QueryRow(ctx, "SELECT id, status, payload_hash FROM cheng_whispers WHERE visitor=$1 AND request_id=$2", visitor, r.RequestID).
		Scan(&id, &status, &oldHash)
	if err == nil {
		if hash != oldHash {
			return "", "", "conflict", nil
		}
		if status == "discarded" {
			return "", "", "discarded", nil
		}
		return id, status, "", nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", err
	}

	var pending bool
	var queue, fromVisitor, fromPeer int
	err = tx.QueryRow(ctx, `SELECT
		EXISTS (SELECT 1 FROM cheng_whispers WHERE status='pending' AND visitor=$1),
		(SELECT count(*) FROM cheng_whispers WHERE status='pending'),
		(SELECT count(*) FROM cheng_whispers WHERE visitor=$1 AND created_at>now()-interval '10 minutes'),
		(SELECT count(*) FROM cheng_whispers WHERE peer_hash=$2 AND created_at>now()-interval '10 minutes')`, visitor, peer).
		Scan(&pending, &queue, &fromVisitor, &fromPeer)
	if err != nil {
		return "", "", "", err
	}
	if pending {
		return "", "", "already_pending", nil
	}
	if fromVisitor >= 3 || fromPeer >= 10 {
		return "", "", "rate_limited", nil
	}
	if queue >= 250 {
		return "", "", "queue_full", nil
	}

	id = randomID(16)
	_, err = tx.Exec(ctx, `INSERT INTO cheng_whispers
		(id,visitor,peer_hash,request_id,payload_hash,x,y,z,message,country)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		id, visitor, peer, r.RequestID, hash, r.Position[0], r.Position[1], r.Position[2], r.Message, r.Country)
	if err != nil {
		return "", "", "", err
	}
	if err = tx.Commit(ctx); err != nil {
		return "", "", "", err
	}
	return id, "pending", "", nil
}

func (s postgresStore) moderateWhisper(ctx context.Context, action, id string) (bool, error) {
	sql := ""
	switch action {
	case "approve":
		sql = "UPDATE cheng_whispers SET status='approved', approved_at=now() WHERE id=$1 AND status='pending'"
	case "delete":
		sql = "UPDATE cheng_whispers SET status='discarded', message='', country='' WHERE id=$1 AND status<>'discarded'"
	default:
		return false, errors.New("unknown moderation action")
	}
	res, err := s.db.Exec(ctx, sql, id)
	return res.RowsAffected() == 1, err
}

func (s postgresStore) pruneWhispers(ctx context.Context) error {
	_, err := s.db.Exec(ctx, `DELETE FROM cheng_whispers
		WHERE (status='discarded' AND created_at < now()-interval '30 days')
		   OR (status='pending' AND created_at < now()-interval '7 days')
		   OR (status='approved' AND approved_at < now()-interval '365 days')`)
	return err
}
