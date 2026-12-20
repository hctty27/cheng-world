package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

//go:embed migrations/003_portfolio.sql
var portfolioMigration string

type portfolioProject struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	URL         string `json:"url"`
	Cover       string `json:"cover"`
	Visible     bool   `json:"visible"`
}

type portfolioDraft struct {
	Revision int64              `json:"revision"`
	Projects []portfolioProject `json:"projects"`
}

type portfolioPublic struct {
	Configured bool               `json:"configured"`
	Projects   []portfolioProject `json:"projects"`
}

func portfolioURL(s string) bool {
	if len(s) > 1024 || !strings.HasPrefix(s, "https://") || strings.ContainsAny(s, "\\<>\n\r\t") {
		return false
	}
	u, err := url.ParseRequestURI(s)
	return err == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && u.Opaque == ""
}

func normalizeProjects(projects []portfolioProject) error {
	if projects == nil || len(projects) > 40 {
		return errors.New("项目列表须为数组，最多 40 项")
	}
	for i := range projects {
		p := &projects[i]
		p.Title = strings.TrimSpace(p.Title)
		p.Description = strings.TrimSpace(p.Description)
		p.URL = strings.TrimSpace(p.URL)
		p.Cover = strings.TrimSpace(p.Cover)
		if p.Title == "" || utf8.RuneCountInString(p.Title) > 48 || utf8.RuneCountInString(p.Description) > 160 ||
			strings.IndexFunc(p.Title, unicode.IsControl) >= 0 || strings.IndexFunc(p.Description, unicode.IsControl) >= 0 {
			return errors.New("项目名称须为 1–48 字，简介最多 160 字，不能包含控制字符")
		}
		if (p.URL != "" || p.Visible) && !portfolioURL(p.URL) || p.Cover != "" && !portfolioURL(p.Cover) {
			return errors.New("项目链接和封面须使用 HTTPS，上架项目必须有链接")
		}
	}
	return nil
}

func (s postgresStore) readPortfolio(ctx context.Context) (portfolioDraft, error) {
	var d portfolioDraft
	err := s.db.QueryRow(ctx, "SELECT revision,draft FROM cheng_portfolio WHERE singleton").Scan(&d.Revision, &d.Projects)
	return d, err
}

func (s postgresStore) publicPortfolio(ctx context.Context) (portfolioPublic, error) {
	p := portfolioPublic{Projects: []portfolioProject{}}
	var data []byte
	err := s.db.QueryRow(ctx, "SELECT published FROM cheng_portfolio WHERE singleton").Scan(&data)
	if err != nil || data == nil {
		return p, err
	}
	p.Configured = true
	err = json.Unmarshal(data, &p.Projects)
	return p, err
}

func (s postgresStore) savePortfolio(ctx context.Context, d portfolioDraft, publish bool) (bool, error) {
	if !publish {
		res, err := s.db.Exec(ctx, "UPDATE cheng_portfolio SET draft=$1,revision=revision+1 WHERE singleton AND revision=$2", d.Projects, d.Revision)
		return res.RowsAffected() == 1, err
	}
	visible := make([]portfolioProject, 0, len(d.Projects))
	for _, p := range d.Projects {
		if p.Visible {
			visible = append(visible, p)
		}
	}
	res, err := s.db.Exec(ctx, "UPDATE cheng_portfolio SET draft=$1,published=$2,revision=revision+1 WHERE singleton AND revision=$3", d.Projects, visible, d.Revision)
	return res.RowsAffected() == 1, err
}

func (s postgresStore) moderationWhispers(ctx context.Context, status string, offset int) ([]whisperRow, error) {
	rows, err := s.db.Query(ctx, `SELECT id,x,y,z,message,country,created_at FROM cheng_whispers
	    WHERE status=$1 ORDER BY CASE WHEN $1='pending' THEN created_at END ASC,
	    created_at DESC,id DESC LIMIT 50 OFFSET $2`, status, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]whisperRow, 0)
	for rows.Next() {
		var w whisperRow
		var when time.Time
		if err := rows.Scan(&w.ID, &w.Position[0], &w.Position[1], &w.Position[2], &w.Message, &w.Country, &when); err != nil {
			return nil, err
		}
		w.CreatedAt = when.UnixMilli()
		out = append(out, w)
	}
	return out, rows.Err()
}
