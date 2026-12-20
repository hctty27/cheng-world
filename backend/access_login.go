package main

import (
	"context"
	"crypto/rsa"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const accessAssertion = "Cf-Access-Jwt-Assertion"
const accessKeysPath = "/cdn-cgi/access/certs"

var teamHostname = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$`)

type accessIdentity struct {
	Email string `json:"email"`
	Type  string `json:"type"`
	jwt.RegisteredClaims
}

type accessVerifier struct {
	issuer   string
	audience string
	owner    string
	certsURL string
	client   *http.Client

	mu        sync.Mutex
	keys      map[string]*rsa.PublicKey
	expires   time.Time
	nextFetch time.Time
}

func newAccessVerifier(issuer, audience, owner string) (*accessVerifier, error) {
	u, err := url.Parse(issuer)
	if err != nil || u.Scheme != "https" || issuer != "https://"+u.Hostname() || !teamHostname.MatchString(u.Hostname()) {
		return nil, errors.New("CHENG_ADMIN_ACCESS_ISSUER must be an https Cloudflare Access team domain")
	}
	if raw, err := hex.DecodeString(audience); err != nil || len(raw) != 32 {
		return nil, errors.New("CHENG_ADMIN_ACCESS_AUD must be the Access application audience")
	}
	addr, err := mail.ParseAddress(owner)
	if err != nil || addr.Address != owner {
		return nil, errors.New("CHENG_ADMIN_ACCESS_EMAIL must be the one allowed administrator email")
	}
	return &accessVerifier{
		issuer: issuer, audience: audience, owner: owner, certsURL: issuer + accessKeysPath,
		client: &http.Client{Timeout: 3 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }},
	}, nil
}

func (v *accessVerifier) refresh(ctx context.Context) (map[string]*rsa.PublicKey, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.certsURL, nil)
	if err != nil {
		return nil, err
	}
	resp, err := v.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, errors.New("Access public certificates unavailable")
	}
	var jwks struct {
		Certs []struct {
			KID  string `json:"kid"`
			Cert string `json:"cert"`
		} `json:"public_certs"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 128<<10)).Decode(&jwks); err != nil {
		return nil, err
	}
	if len(jwks.Certs) == 0 || len(jwks.Certs) > 16 {
		return nil, errors.New("unexpected Access certificate count")
	}
	keys := make(map[string]*rsa.PublicKey, len(jwks.Certs))
	for _, c := range jwks.Certs {
		key, err := jwt.ParseRSAPublicKeyFromPEM([]byte(c.Cert))
		if err != nil || key.N.BitLen() < 2048 || c.KID == "" || len(c.KID) > 128 || keys[c.KID] != nil {
			return nil, errors.New("invalid Access certificate")
		}
		keys[c.KID] = key
	}
	return keys, nil
}

func (v *accessVerifier) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	if kid == "" || len(kid) > 128 {
		return nil, errors.New("invalid key ID")
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	now := time.Now()
	if key := v.keys[kid]; key != nil && now.Before(v.expires) {
		return key, nil
	}
	if now.Before(v.nextFetch) {
		return nil, errors.New("Access key unavailable")
	}
	// Refresh on expiry or unknown key ID; don't let malformed tokens repeatedly fetch keys.
	v.nextFetch = now.Add(10 * time.Second)
	keys, err := v.refresh(ctx)
	if err != nil {
		return nil, err
	}
	v.keys = keys
	v.expires = time.Now().Add(5 * time.Minute)
	if key := keys[kid]; key != nil {
		return key, nil
	}
	return nil, errors.New("unknown Access key")
}

func (v *accessVerifier) authorize(r *http.Request) bool {
	assertions := r.Header.Values(accessAssertion)
	if len(assertions) != 1 || len(assertions[0]) == 0 || len(assertions[0]) > 8192 {
		return false
	}
	claims := new(accessIdentity)
	token, err := jwt.ParseWithClaims(assertions[0], claims, func(token *jwt.Token) (any, error) {
		kid, _ := token.Header["kid"].(string)
		return v.key(r.Context(), kid)
	}, jwt.WithValidMethods([]string{"RS256"}), jwt.WithIssuer(v.issuer),
		jwt.WithAudience(v.audience), jwt.WithExpirationRequired(), jwt.WithIssuedAt())
	return err == nil && token.Valid && claims.Type == "app" && strings.EqualFold(claims.Email, v.owner)
}
