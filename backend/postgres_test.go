package main

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPostgreSQLLeaderboard(t *testing.T) {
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

	schema := pgx.Identifier{"cw_race_test_" + randomID(8)}.Sanitize()
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := admin.Exec(cleanup, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	}()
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
	for range 2 { // Idempotent migration.
		if err := store.migrate(ctx); err != nil {
			t.Fatal(err)
		}
	}
	ultra, yu7 := scope{trackID, "xiaomi-su7-ultra"}, scope{trackID, "xiaomi-yu7-2025"}
	d1, d2 := "2026-12-18", "2026-12-19"
	save := func(group scope, day, id, tag string, ms int32) {
		t.Helper()
		if err := store.insert(ctx, score{
			scope: group, Day: day, Visitor: id, Tag: tag, Country: "cn", Duration: ms,
			Splits: []int32{0, 400, 800, 1200, 1600, 2000, 2400, 2800, ms},
		}); err != nil {
			t.Fatal(err)
		}
	}
	save(ultra, d1, "a", "ONE", 5000)
	save(ultra, d1, "a", "BAD", 6400)
	save(ultra, d1, "a", "TIE", 5000)
	save(ultra, d1, "a", "NEW", 4900)
	save(yu7, d1, "a", "YU7", 4300)
	save(ultra, d1, "a", "OLD", 4600)
	save(ultra, d2, "a", "DAY", 4400)
	for i := range 12 {
		save(ultra, d1, randomID(8), "CAR", int32(5100+i*100))
	}
	board, err := store.top(ctx, trackID, d1)
	if err != nil || len(board) != 10 || board[0] != (row{"YU7", "cn", int32(4300)}) || board[9][2] != int32(5900) {
		t.Fatalf("top ten / best time: %v %v", board, err)
	}
	var savedCar string
	if err := db.QueryRow(ctx, "SELECT car FROM cheng_race_scores WHERE track=$1 AND race_day=$2::date AND visitor='a'", trackID, d1).Scan(&savedCar); err != nil || savedCar != yu7.Car {
		t.Fatalf("best time stored wrong car: %q %v", savedCar, err)
	}
	next, err := store.top(ctx, trackID, d2)
	if err != nil || len(next) != 1 || next[0] != (row{"DAY", "cn", int32(4400)}) {
		t.Fatalf("unexpected next day board: %v %v", next, err)
	}
	empty, err := store.top(ctx, trackID, "2026-12-20")
	if err != nil || empty == nil || len(empty) != 0 {
		t.Fatalf("expected populated empty list, got %v %v", empty, err)
	}
}
