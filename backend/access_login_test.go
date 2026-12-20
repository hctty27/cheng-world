package main

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestAccessVerifierAndOriginProtection(t *testing.T) {
	signing, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKIXPublicKey(&signing.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	public := string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}))
	keys := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != accessKeysPath {
			t.Error("incorrect certificate path", r.URL.Path)
		}
		json.NewEncoder(w).Encode(map[string]any{"public_certs": []map[string]string{{"kid": "configured", "cert": public}}})
	}))
	defer keys.Close()
	v, err := newAccessVerifier("https://test-team.cloudflareaccess.com", strings.Repeat("a", 64), "owner@example.com")
	if err != nil {
		t.Fatal(err)
	}
	v.certsURL = keys.URL + accessKeysPath
	base := accessIdentity{Email: v.owner, Type: "app", RegisteredClaims: jwt.RegisteredClaims{
		Issuer: v.issuer, Audience: jwt.ClaimStrings{v.audience}, ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
		IssuedAt: jwt.NewNumericDate(time.Now().Add(-time.Minute)), NotBefore: jwt.NewNumericDate(time.Now().Add(-time.Minute)),
	}}
	encode := func(c accessIdentity, method jwt.SigningMethod, k any, kid string) string {
		t.Helper()
		s := jwt.NewWithClaims(method, c)
		s.Header["kid"] = kid
		raw, err := s.SignedString(k)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	valid := encode(base, jwt.SigningMethodRS256, signing, "configured")
	a := adminHTTP{authorize: v.authorize, adminOrigin: "https://admin.example"}
	handler := a.protect(func(w http.ResponseWriter, r *http.Request) {
		if _, ok := r.Context().Deadline(); !ok {
			t.Error("no request deadline")
		}
		w.WriteHeader(http.StatusNoContent)
	})
	request := func(method, token, origin, header string, code int) {
		t.Helper()
		r := httptest.NewRequest(method, "/api/admin/projects", nil)
		if token != "" {
			r.Header.Set(accessAssertion, token)
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		if header != "" {
			r.Header.Set("X-Cheng-Admin", header)
		}
		r.Header.Set("Authorization", "Bearer previous-credential")
		r.Header.Set("Cf-Access-Authenticated-User-Email", v.owner)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != code {
			t.Fatalf("%s from %s: %d want %d: %s", method, origin, w.Code, code, w.Body)
		}
	}
	request("GET", "", "", "", 401)
	request("GET", valid, "", "", 204)
	request("POST", valid, "https://admin.example", "1", 204)
	request("PUT", valid, "https://outside.example", "1", 403)
	request("PUT", valid, "https://admin.example", "", 403)
	request("POST", valid, "", "1", 403)
	t.Run("invalid tokens", func(t *testing.T) {
		mutations := map[string]func(*accessIdentity){
			"wrong audience":     func(c *accessIdentity) { c.Audience = jwt.ClaimStrings{"wrong"} },
			"wrong email":        func(c *accessIdentity) { c.Email = "other@example.com" },
			"missing email":      func(c *accessIdentity) { c.Email = "" },
			"org token":          func(c *accessIdentity) { c.Type = "org" },
			"wrong issuer":       func(c *accessIdentity) { c.Issuer = "https://wrong-team.cloudflareaccess.com" },
			"expired":            func(c *accessIdentity) { c.ExpiresAt = jwt.NewNumericDate(time.Now().Add(-time.Minute)) },
			"missing expiration": func(c *accessIdentity) { c.ExpiresAt = nil },
			"not valid yet":      func(c *accessIdentity) { c.NotBefore = jwt.NewNumericDate(time.Now().Add(time.Hour)) },
		}
		for name, mutate := range mutations {
			t.Run(name, func(t *testing.T) {
				c := base
				mutate(&c)
				request("GET", encode(c, jwt.SigningMethodRS256, signing, "configured"), "", "", 401)
			})
		}
		request("GET", encode(base, jwt.SigningMethodHS256, []byte("test"), "configured"), "", "", 401)
		other, err := rsa.GenerateKey(rand.Reader, 2048)
		if err != nil {
			t.Fatal(err)
		}
		request("GET", encode(base, jwt.SigningMethodRS256, other, "configured"), "", "", 401)
		request("GET", encode(base, jwt.SigningMethodRS256, signing, "unknown"), "", "", 401)
	})
	// Fail closed once cached certificates expire if their trusted endpoint is unavailable.
	keys.Close()
	v.mu.Lock()
	v.expires = time.Now().Add(-time.Minute)
	v.nextFetch = time.Time{}
	v.mu.Unlock()
	request("GET", valid, "", "", 401)
}

func TestAccessIssuerStrictlyConfigured(t *testing.T) {
	for _, s := range []string{"http://test.cloudflareaccess.com", "https://test.cloudflareaccess.com.evil", "https://test.cloudflareaccess.com@evil.com", "https://test.cloudflareaccess.com/"} {
		if _, err := newAccessVerifier(s, strings.Repeat("a", 64), "owner@example.com"); err == nil {
			t.Error("accepted issuer", s)
		}
	}
}

func TestLiveAccessCertificates(t *testing.T) {
	issuer := os.Getenv("TEST_ACCESS_ISSUER")
	if issuer == "" {
		t.Skip("TEST_ACCESS_ISSUER not configured")
	}
	v, err := newAccessVerifier(issuer, strings.Repeat("a", 64), "test@example.com")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	keys, err := v.refresh(ctx)
	if err != nil || len(keys) == 0 {
		t.Fatal("live Access certificates could not be parsed", err)
	}
}
