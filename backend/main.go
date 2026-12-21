package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func parseOrigins(raw string) (map[string]bool, error) {
	allowed := make(map[string]bool)
	for _, item := range strings.Split(raw, ",") {
		origin := strings.TrimSpace(item)
		if origin == "" {
			continue
		}
		u, err := url.Parse(origin)
		if err != nil || u.Scheme != "http" && u.Scheme != "https" || u.Hostname() == "" ||
			u.User != nil || u.Path != "" || u.Fragment != "" || u.RawQuery != "" ||
			origin != u.Scheme+"://"+u.Host || strings.Contains(u.Host, "*") {
			return nil, fmt.Errorf("RACE_ALLOWED_ORIGINS must contain exact http(s) origins without paths or wildcards")
		}
		allowed[origin] = true
	}
	if len(allowed) == 0 {
		return nil, fmt.Errorf("RACE_ALLOWED_ORIGINS is required")
	}
	return allowed, nil
}

func parseTrustedProxies(raw string) ([]netip.Prefix, error) {
	var proxies []netip.Prefix
	for _, item := range strings.Split(raw, ",") {
		value := strings.TrimSpace(item)
		if value == "" {
			continue
		}
		prefix, err := netip.ParsePrefix(value)
		if err != nil || prefix.Bits() == 0 || prefix.Addr().Is4In6() {
			return nil, errors.New("RACE_TRUSTED_PROXY_CIDRS must contain explicit IPv4 or IPv6 CIDRs")
		}
		proxies = append(proxies, prefix.Masked())
	}
	return proxies, nil
}

func main() {
	migrate := flag.Bool("migrate", false, "apply schema to the explicitly configured DATABASE_URL and exit")
	admin := flag.String("whisper-admin", "", "whisper moderation: list, approve, delete or prune")
	id := flag.String("whisper-id", "", "ID for whisper approve or delete")
	flag.Parse()
	if err := runMain(*migrate, *admin, *id); err != nil {
		log.Fatal(err)
	}
}

func runMain(migrate bool, admin, id string) error {
	if admin != "" && migrate || admin == "" && id != "" {
		return errors.New("use migration or moderation separately")
	}
	if admin != "" {
		switch admin {
		case "approve", "delete":
			if len(id) != 22 || !requestIDOK(id) {
				return errors.New("valid -whisper-id is required")
			}
		case "list", "prune":
			if id != "" {
				return errors.New("whisper command takes no ID")
			}
		default:
			return errors.New("unknown -whisper-admin command")
		}
	}
	whispersEnabled := os.Getenv("WHISPERS_ENABLED") == "1"
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return errors.New("DATABASE_URL is required")
	}
	var secret []byte
	var origins map[string]bool
	var proxies []netip.Prefix
	var err error
	if !migrate && admin == "" {
		secret, err = base64.RawURLEncoding.DecodeString(os.Getenv("RACE_TOKEN_SECRET"))
		if err != nil || len(secret) < 32 {
			return errors.New("RACE_TOKEN_SECRET must be unpadded base64url encoding of at least 32 random bytes")
		}
		origins, err = parseOrigins(os.Getenv("RACE_ALLOWED_ORIGINS"))
		if err != nil {
			return err
		}
		proxies, err = parseTrustedProxies(os.Getenv("RACE_TRUSTED_PROXY_CIDRS"))
		if err != nil {
			return err
		}
	}

	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return errors.New("invalid DATABASE_URL")
	}
	config.MaxConns = 8
	config.ConnConfig.ConnectTimeout = 5 * time.Second
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	start, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(start, config)
	if err != nil {
		return errors.New("could not create PostgreSQL pool")
	}
	defer pool.Close()
	if err := pool.Ping(start); err != nil {
		return errors.New("could not connect to PostgreSQL")
	}
	store := postgresStore{pool}
	if migrate {
		if err := store.migrate(start); err != nil {
			return fmt.Errorf("could not apply migration: %w", err)
		}
		if err := store.applyWhisperMigration(start); err != nil {
			return fmt.Errorf("could not apply whispers migration: %w", err)
		}
		if _, err := store.db.Exec(start, portfolioMigration); err != nil {
			return fmt.Errorf("could not apply portfolio migration: %w", err)
		}
		if _, err := store.db.Exec(start, worldSeasonMigration); err != nil {
			return fmt.Errorf("could not apply world season migration: %w", err)
		}
		if _, err := store.db.Exec(start, worldShowcaseMigration); err != nil {
			return fmt.Errorf("could not apply world showcase migration: %w", err)
		}
		if _, err := store.db.Exec(start, visitorLogMigration); err != nil {
			return fmt.Errorf("could not apply visitor log migration: %w", err)
		}
		log.Print("race, whispers, portfolio, world season, showcase and visitor log schemas ready")
		return nil
	}

	if admin != "" {
		switch admin {
		case "list":
			rows, err := store.listWhispers(start, true)
			if err != nil {
				return err
			}
			return json.NewEncoder(os.Stdout).Encode(rows)
		case "prune":
			return store.pruneWhispers(start)
		case "approve", "delete":
			found, err := store.moderateWhisper(start, admin, id)
			if err != nil {
				return err
			}
			if !found {
				return errors.New("no whisper changed")
			}
			log.Print("whisper moderation saved")
			return nil
		}
	}
	if _, err := store.top(start, trackID, currentDay(time.Now())); err != nil {
		return errors.New("race schema unavailable; run the explicit -migrate command first")
	}
	address := os.Getenv("RACE_LISTEN_ADDR")
	if address == "" {
		address = "127.0.0.1:8080"
	}
	service := newRaceServer(store, secret, origins)
	service.trustedProxies = proxies
	if whispersEnabled {
		if _, err := store.publicWhispers(start); err != nil {
			return errors.New("whispers schema unavailable; run the explicit -migrate command first")
		}
		service.whispers = newWhispersHub(store, service, secret)
		go service.whispers.poll(ctx)
	}
	adminPanel, err := newAdminHTTP(store, origins, whispersEnabled)
	if err != nil {
		return err
	}
	// Preserve the existing WebSocket routes; only mount HTTP admin and portfolio routes here.
	mux := http.NewServeMux()
	adminPanel.register(mux)
	if _, err := store.db.Exec(start, "SELECT 1 FROM cheng_visitor_sessions LIMIT 0"); err != nil {
		return errors.New("visitor log schema unavailable; run the explicit -migrate command first")
	}
	visits := &visitorLogHTTP{store: store, race: service}
	mux.HandleFunc("POST /api/visits", visits.record)
	if adminPanel.authorize != nil {
		mux.HandleFunc("GET /api/admin/visits", adminPanel.protect(visits.admin))
	}
	go store.maintainVisitorLog(ctx)
	mux.Handle("/", service.handler())
	server := &http.Server{
		Addr: address, Handler: mux, ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16 << 10,
	}
	go service.rollover(ctx)
	done := make(chan struct{})
	go func() {
		defer close(done)
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdown)
		service.closeClients()
		if service.whispers != nil {
			service.whispers.close()
		}
	}()
	log.Printf("race service listening on %s", address)
	err = server.ListenAndServe()
	if errors.Is(err, http.ErrServerClosed) {
		<-done
		return nil
	}
	return err
}
