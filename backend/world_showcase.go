package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

//go:embed migrations/005_world_showcase.sql
var worldShowcaseMigration string

//go:embed world_showcase_defaults.json
var worldShowcaseDefaults []byte

var showcaseID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`)

type showcaseProfile struct {
	Name        string `json:"name"`
	Role        string `json:"role"`
	Intro       string `json:"intro"`
	CareerTitle string `json:"careerTitle"`
}
type showcaseSocial struct {
	Name    string `json:"name"`
	URL     string `json:"url"`
	Slot    *int   `json:"slot"`
	Visible bool   `json:"visible"`
}
type showcaseLab struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	URL         string `json:"url"`
	Cover       string `json:"cover"`
	Visible     bool   `json:"visible"`
}
type showcaseContent struct {
	Profile map[string]showcaseProfile `json:"profile"`
	Social  []showcaseSocial           `json:"social"`
	Lab     []showcaseLab              `json:"lab"`
}
type showcaseDraft struct {
	Revision  int64           `json:"revision"`
	Content   showcaseContent `json:"content"`
	Published bool            `json:"published"`
}
type showcaseInput struct {
	Revision *int64          `json:"revision"`
	Content  showcaseContent `json:"content"`
}
type showcasePublic struct {
	Configured bool             `json:"configured"`
	Content    *showcaseContent `json:"content,omitempty"`
}

func showcaseText(s *string, max int, required bool) bool {
	*s = strings.TrimSpace(*s)
	return (!required || *s != "") && utf8.RuneCountInString(*s) <= max &&
		!strings.ContainsRune(*s, utf8.RuneError) && strings.IndexFunc(*s, unicode.IsControl) < 0
}
func normalizeShowcase(content *showcaseContent) error {
	if len(content.Profile) != 3 {
		return errors.New("需保留简体中文、繁体中文和英文三套资料")
	}
	for _, lang := range []string{"zh-CN", "zh-TW", "en"} {
		p := content.Profile[lang]
		if !showcaseText(&p.Name, 32, true) || !showcaseText(&p.Role, 64, true) ||
			!showcaseText(&p.Intro, 260, true) || !showcaseText(&p.CareerTitle, 36, true) {
			return errors.New("请填写三个语言的名称、职业、简介和展台名称，不要换行或超出对应字数")
		}
		content.Profile[lang] = p
	}
	if content.Social == nil || len(content.Social) > 8 || content.Lab == nil || len(content.Lab) > 24 {
		return errors.New("社交链接最多 8 条，实验室作品最多 24 个")
	}
	slots := make(map[int]bool)
	for i := range content.Social {
		p := &content.Social[i]
		p.URL = strings.TrimSpace(p.URL)
		if !showcaseText(&p.Name, 32, true) || p.Slot == nil || *p.Slot < 0 || *p.Slot > 7 || slots[*p.Slot] ||
			((p.URL != "" || p.Visible) && !portfolioURL(p.URL)) {
			return errors.New("社交台位必须在 1–8 之间且不重复；填写名称，上架链接必须为 HTTPS")
		}
		slots[*p.Slot] = true
	}
	ids := make(map[string]bool)
	for i := range content.Lab {
		p := &content.Lab[i]
		p.URL, p.Cover = strings.TrimSpace(p.URL), strings.TrimSpace(p.Cover)
		if !showcaseID.MatchString(p.ID) || ids[p.ID] {
			return errors.New("实验室作品标识无效或重复")
		}
		if !showcaseText(&p.Title, 64, true) || !showcaseText(&p.Description, 120, false) ||
			((p.URL != "" || p.Visible) && !portfolioURL(p.URL)) || (p.Cover != "" && !portfolioURL(p.Cover)) {
			return errors.New("实验室名称最多 64 字，介绍最多 120 字；链接及封面须为 HTTPS，上架必须有链接")
		}
		ids[p.ID] = true
	}
	return nil
}

func (c showcaseContent) forPublication() showcaseContent {
	p := showcaseContent{Profile: c.Profile, Social: []showcaseSocial{}, Lab: []showcaseLab{}}
	for _, row := range c.Social {
		if row.Visible {
			p.Social = append(p.Social, row)
		}
	}
	for _, row := range c.Lab {
		if row.Visible {
			p.Lab = append(p.Lab, row)
		}
	}
	return p
}

func (s postgresStore) readShowcase(ctx context.Context) (showcaseDraft, error) {
	var d showcaseDraft
	var data []byte
	err := s.db.QueryRow(ctx, "SELECT revision,draft,published IS NOT NULL FROM cheng_world_showcase WHERE singleton").Scan(&d.Revision, &data, &d.Published)
	if err == nil {
		if data == nil {
			data = worldShowcaseDefaults
		}
		err = json.Unmarshal(data, &d.Content)
	}
	return d, err
}
func (s postgresStore) publicShowcase(ctx context.Context) (showcasePublic, error) {
	var data []byte
	err := s.db.QueryRow(ctx, "SELECT published FROM cheng_world_showcase WHERE singleton").Scan(&data)
	if err != nil || data == nil {
		return showcasePublic{}, err
	}
	var content showcaseContent
	if err := json.Unmarshal(data, &content); err != nil {
		return showcasePublic{}, err
	}
	return showcasePublic{Configured: true, Content: &content}, nil
}
func (s postgresStore) saveShowcase(ctx context.Context, input showcaseInput, publish bool) (showcaseDraft, bool, error) {
	d := showcaseDraft{Revision: *input.Revision + 1, Content: input.Content}
	var public *showcaseContent
	if publish {
		p := input.Content.forPublication()
		public = &p
	}
	// A draft save keeps the last published snapshot. A publish replaces it atomically.
	err := s.db.QueryRow(ctx, `UPDATE cheng_world_showcase
        SET revision=revision+1,draft=$1,published=CASE WHEN $2 THEN $3::jsonb ELSE published END
        WHERE singleton AND revision=$4 RETURNING published IS NOT NULL`,
		input.Content, publish, public, *input.Revision).Scan(&d.Published)
	if errors.Is(err, pgx.ErrNoRows) {
		return showcaseDraft{}, false, nil
	}
	return d, err == nil, err
}

func (a *adminHTTP) publicWorldShowcase(w http.ResponseWriter, r *http.Request) {
	if !a.allowPublic(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	p, err := a.store.publicShowcase(ctx)
	if err != nil {
		adminError(w, 503, "地图展台暂不可用")
		return
	}
	writeAdminJSON(w, 200, p)
}
func (a *adminHTTP) worldShowcase(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		d, err := a.store.readShowcase(r.Context())
		if err != nil {
			adminError(w, 503, "读取地图展台失败")
			return
		}
		writeAdminJSON(w, 200, d)
		return
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10))
	dec.DisallowUnknownFields()
	var input showcaseInput
	if dec.Decode(&input) != nil || dec.Decode(new(any)) != io.EOF || input.Revision == nil || *input.Revision < 0 {
		adminError(w, 400, "地图展台格式无效")
		return
	}
	if err := normalizeShowcase(&input.Content); err != nil {
		adminError(w, 400, err.Error())
		return
	}
	d, ok, err := a.store.saveShowcase(r.Context(), input, r.Method == http.MethodPost)
	switch {
	case err != nil:
		adminError(w, 503, "保存地图展台失败")
	case !ok:
		adminError(w, 409, "地图展台已在另一处更新，请重新载入")
	default:
		writeAdminJSON(w, 200, d)
	}
}
