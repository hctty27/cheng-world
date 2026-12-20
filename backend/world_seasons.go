package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"io"
	"net/http"
	"time"
)

//go:embed migrations/004_world_seasons.sql
var worldSeasonMigration string

type seasonSchedule struct {
	Enabled bool   `json:"enabled"`
	From    string `json:"from"`
	Through string `json:"through"`
}
type seasonSettings struct {
	Revision int64 `json:"revision"`
	seasonSchedule
}

type seasonUpdate struct {
	Revision *int64 `json:"revision"`
	Enabled  *bool  `json:"enabled"`
	From     string `json:"from"`
	Through  string `json:"through"`
}

func recurringDate(s string) bool {
	d, err := time.Parse("2006-01-02", "2000-"+s)
	return err == nil && d.Format("01-02") == s
}

func (s postgresStore) readSeason(ctx context.Context) (seasonSettings, error) {
	var settings seasonSettings
	err := s.db.QueryRow(ctx, "SELECT revision, enabled, starts_on, ends_on FROM cheng_world_season WHERE id='riversideChristmas'").
		Scan(&settings.Revision, &settings.Enabled, &settings.From, &settings.Through)
	return settings, err
}

func (s postgresStore) saveSeason(ctx context.Context, settings seasonSettings) (bool, error) {
	changed, err := s.db.Exec(ctx, `UPDATE cheng_world_season
        SET enabled=$1, starts_on=$2, ends_on=$3, revision=revision+1
        WHERE id='riversideChristmas' AND revision=$4`,
		settings.Enabled, settings.From, settings.Through, settings.Revision)
	return changed.RowsAffected() == 1, err
}

func (a *adminHTTP) publicSeason(w http.ResponseWriter, r *http.Request) {
	if !a.allowPublic(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	settings, err := a.store.readSeason(ctx)
	if err != nil {
		adminError(w, 503, "节日设置暂不可用")
		return
	}
	writeAdminJSON(w, 200, settings.seasonSchedule)
}

func (a *adminHTTP) season(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		settings, err := a.store.readSeason(r.Context())
		if err != nil {
			adminError(w, 503, "读取节日设置失败")
			return
		}
		writeAdminJSON(w, 200, settings)
		return
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
	dec.DisallowUnknownFields()
	var input seasonUpdate
	if dec.Decode(&input) != nil || dec.Decode(new(any)) != io.EOF ||
		input.Revision == nil || *input.Revision < 0 || input.Enabled == nil ||
		!recurringDate(input.From) || !recurringDate(input.Through) {
		adminError(w, 400, "请填写有效的开始和结束日期")
		return
	}
	settings := seasonSettings{Revision: *input.Revision, seasonSchedule: seasonSchedule{
		Enabled: *input.Enabled, From: input.From, Through: input.Through,
	}}
	ok, err := a.store.saveSeason(r.Context(), settings)
	switch {
	case err != nil:
		adminError(w, 503, "保存节日设置失败")
	case !ok:
		adminError(w, 409, "节日设置已在另一处更新，请重新载入")
	default:
		settings.Revision++
		writeAdminJSON(w, 200, settings)
	}
}
