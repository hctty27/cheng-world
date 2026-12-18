package main

import (
	"context"
	_ "embed"
	"time"
	_ "time/tzdata"

	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations/001_race_leaderboard.sql
var migration string

var shanghai = func() *time.Location {
	tz, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		panic(err)
	}
	return tz
}()

type scope struct {
	Track string
	Car   string
}

func raceDay(now time.Time) (string, int64) {
	t := now.In(shanghai)
	y, m, d := t.Date()
	day := time.Date(y, m, d, 0, 0, 0, 0, shanghai)
	return day.Format("2006-01-02"), day.UnixMilli()
}

type score struct {
	scope
	Day, Visitor, Tag, Country string
	Duration                   int32
	Splits                     []int32
}

type row [3]any // Browser wire: [tag, country code, duration in ms]

type scoreStore interface {
	top(ctx context.Context, scope scope, day string) ([]row, error)
	insert(ctx context.Context, result score) error
}

type postgresStore struct{ db *pgxpool.Pool }

func (s postgresStore) migrate(ctx context.Context) error {
	_, err := s.db.Exec(ctx, migration)
	return err
}

func (s postgresStore) insert(ctx context.Context, result score) error {
	_, err := s.db.Exec(ctx, `
		INSERT INTO cheng_race_scores
			(track, car, race_day, visitor, tag, country, duration_ms, checkpoint_ms)
		VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8)
		ON CONFLICT (track, car, race_day, visitor) DO UPDATE
		SET tag = EXCLUDED.tag, country = EXCLUDED.country,
			duration_ms = EXCLUDED.duration_ms, checkpoint_ms = EXCLUDED.checkpoint_ms,
			recorded_at = now()
		WHERE EXCLUDED.duration_ms < cheng_race_scores.duration_ms
	`, result.Track, result.Car, result.Day, result.Visitor, result.Tag,
		result.Country, result.Duration, result.Splits)
	return err
}

func (s postgresStore) top(ctx context.Context, scope scope, day string) ([]row, error) {
	rows, err := s.db.Query(ctx, `
		SELECT tag, country, duration_ms FROM cheng_race_scores
		WHERE track = $1 AND car = $2 AND race_day = $3::date
		ORDER BY duration_ms, recorded_at, visitor
		LIMIT 10
	`, scope.Track, scope.Car, day)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	top := make([]row, 0, 10)
	for rows.Next() {
		var tag, country string
		var duration int32
		if err := rows.Scan(&tag, &country, &duration); err != nil {
			return nil, err
		}
		top = append(top, row{tag, country, duration})
	}
	return top, rows.Err()
}
