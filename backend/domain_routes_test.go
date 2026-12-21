package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGameRoutesUnderAPIPrefix(t *testing.T) {
	for _, enableWhispers := range []bool{false, true} {
		s := &raceServer{}
		if enableWhispers {
			s.whispers = &whispersHub{}
		}
		mux := s.handler().(*http.ServeMux)
		for _, prefix := range []string{"", "/api"} {
			for _, name := range []string{"race", "whispers", "healthz"} {
				path := prefix + "/" + name
				req := httptest.NewRequest(http.MethodGet, path, nil)
				_, pattern := mux.Handler(req)
				want := "GET " + path
				if name == "whispers" && !enableWhispers {
					want = ""
				}
				if pattern != want {
					t.Errorf("%s: got route %q, want %q", path, pattern, want)
				}
				if name == "healthz" {
					resp := httptest.NewRecorder()
					mux.ServeHTTP(resp, req)
					if resp.Code != http.StatusOK || resp.Body.String() != "ok\n" {
						t.Errorf("%s: unexpected health response %d", path, resp.Code)
					}
				}
			}
		}
	}
}
