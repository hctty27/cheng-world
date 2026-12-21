package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/vmihailenco/msgpack/v5"
)

const (
	perPeerLimit = 12
	totalLimit   = 128
	messageBurst = 14
)

type raceServer struct {
	store          scoreStore
	signer         tokenSigner
	origins        map[string]bool
	clock          func() time.Time
	trustedProxies []netip.Prefix
	whispers       *whispersHub

	mu        sync.Mutex
	clients   map[*client]scope
	peers     map[string]int
	active    int
	resultsMu sync.Mutex
}

func newRaceServer(store scoreStore, secret []byte, origins map[string]bool) *raceServer {
	return &raceServer{
		store: store, signer: tokenSigner{secret}, origins: origins, clock: time.Now,
		clients: make(map[*client]scope), peers: make(map[string]int),
	}
}

type client struct {
	srv  *raceServer
	conn *websocket.Conn
	out  chan []byte
	ctx  context.Context

	visitor string
	run     *run
	receipt *receipt
	credits float64
	last    time.Time
}

type run struct {
	scope
	nonce  string
	issued time.Time
}

type receipt struct {
	id, nonce string
	scope
}

func (s *raceServer) reserve(peer string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.active >= totalLimit || s.peers[peer] >= perPeerLimit {
		return false
	}
	s.active++
	s.peers[peer]++
	return true
}

func (s *raceServer) release(peer string, c *client) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.active--
	s.peers[peer]--
	if s.peers[peer] == 0 {
		delete(s.peers, peer)
	}
	delete(s.clients, c)
}

// Only the directly connected, explicitly trusted proxy may provide the
// sanitized singleton CF-Connecting-IP header. Ignore arbitrary forwarded
// chains and all headers on direct connections.
func (s *raceServer) peerAddress(r *http.Request) string {
	peer, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		peer = r.RemoteAddr
	}
	ip, err := netip.ParseAddr(peer)
	if err != nil {
		return peer
	}
	ip = ip.Unmap()
	for _, proxy := range s.trustedProxies {
		if proxy.Contains(ip) {
			values := r.Header.Values("CF-Connecting-IP")
			if len(values) == 1 {
				if client, err := netip.ParseAddr(strings.TrimSpace(values[0])); err == nil && client.Zone() == "" {
					return client.Unmap().String()
				}
			}
			break
		}
	}
	return ip.String()
}

func (s *raceServer) race(w http.ResponseWriter, r *http.Request) {
	// Exact Origin, including scheme and port; reject absent/null origins.
	if !s.origins[r.Header.Get("Origin")] {
		http.Error(w, "origin not allowed", http.StatusForbidden)
		return
	}
	peer := s.peerAddress(r)
	if !s.reserve(peer) {
		http.Error(w, "too many connections", http.StatusTooManyRequests)
		return
	}
	var c *client
	defer func() { s.release(peer, c) }()
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		// Origin was already validated exactly above, not just by hostname.
		InsecureSkipVerify: true,
		CompressionMode:    websocket.CompressionDisabled,
	})
	if err != nil {
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(maxFrameBytes)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	c = &client{srv: s, conn: conn, out: make(chan []byte, 16), ctx: ctx, credits: messageBurst, last: s.clock()}
	go c.writeLoop(cancel)

	// A connection cannot keep a resource slot indefinitely before hello.
	helloCtx, helloCancel := context.WithTimeout(ctx, 8*time.Second)
	mode, raw, err := conn.Read(helloCtx)
	helloCancel()
	if err != nil {
		return
	}
	initial, err := decodeRequest(raw)
	if err != nil || mode != websocket.MessageBinary || initial.Type != "circuitHello" || !initial.scope().valid() {
		conn.Close(websocket.StatusPolicyViolation, "invalid hello")
		return
	}
	var token string
	c.visitor, token = s.signer.visitor(initial.Token)
	if !c.subscribe(initial.scope(), token) {
		// Return a short explicit error instead of a fabricated online chart.
		errCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		encoded, _ := msgpack.Marshal(map[string]any{"type": "circuitError", "code": "unavailable"})
		_ = conn.Write(errCtx, websocket.MessageBinary, encoded)
		conn.Close(websocket.StatusTryAgainLater, "leaderboard unavailable")
		return
	}

	for {
		readCtx, readCancel := context.WithTimeout(ctx, 15*time.Minute)
		mode, raw, err = conn.Read(readCtx)
		readCancel()
		if err != nil {
			return
		}
		if mode != websocket.MessageBinary {
			conn.Close(websocket.StatusUnsupportedData, "expected binary")
			return
		}
		if !c.allowMessage() {
			conn.Close(websocket.StatusPolicyViolation, "rate limited")
			return
		}
		req, err := decodeRequest(raw)
		if err != nil {
			conn.Close(websocket.StatusPolicyViolation, "invalid message")
			return
		}
		c.handle(req)
	}
}

func (c *client) allowMessage() bool {
	now := c.srv.clock()
	delta := now.Sub(c.last).Seconds()
	if delta > 0 {
		c.credits = min(messageBurst, c.credits+delta*3)
	}
	c.last = now
	if c.credits < 1 {
		return false
	}
	c.credits--
	return true
}

func (c *client) writeLoop(cancel context.CancelFunc) {
	defer cancel()
	for {
		select {
		case <-c.ctx.Done():
			return
		case message := <-c.out:
			ctx, end := context.WithTimeout(c.ctx, 3*time.Second)
			err := c.conn.Write(ctx, websocket.MessageBinary, message)
			end()
			if err != nil {
				return
			}
		}
	}
}

func (c *client) enqueue(message []byte) {
	select {
	case c.out <- message:
	case <-c.ctx.Done():
	default:
		// Backpressured clients reconnect rather than growing queues or blocking
		// submissions and other listeners in the room.
		_ = c.conn.CloseNow()
	}
}

func (c *client) send(value map[string]any) {
	msg, err := msgpack.Marshal(value)
	if err == nil {
		c.enqueue(msg)
	}
}

func rowsPacket(kind string, scope scope, reset int64, scores []row) map[string]any {
	return map[string]any{
		"type": kind, "track": scope.Track, "car": scope.Car,
		"circuitResetTime": reset, "circuitLeaderboard": scores,
	}
}

func (c *client) subscribe(group scope, token string) bool {
	if !group.valid() {
		return false
	}
	// Serialize against publish to keep a late read snapshot from replacing a
	// newer insert snapshot on the same connection.
	c.srv.resultsMu.Lock()
	defer c.srv.resultsMu.Unlock()
	day, reset := raceDay(c.srv.clock())
	ctx, cancel := context.WithTimeout(c.ctx, 3*time.Second)
	defer cancel()
	rows, err := c.srv.store.top(ctx, group.Track, day)
	if err != nil {
		return false
	}
	msg := rowsPacket("circuitUpdate", group, reset, rows)
	if token != "" {
		msg["type"] = "circuitInit"
		msg["token"] = token
	}
	c.srv.mu.Lock()
	c.srv.clients[c] = group
	c.srv.mu.Unlock()
	c.send(msg)
	return true
}

func (c *client) error(req request, code string) {
	c.send(map[string]any{"type": "circuitError", "code": code, "requestId": req.RequestID})
}

func (c *client) ack(req request, ok bool, reason string) {
	msg := map[string]any{
		"type": "circuitAck", "requestId": req.RequestID,
		"track": req.Track, "car": req.Car, "ok": ok,
	}
	if reason != "" {
		msg["error"] = reason
	}
	c.send(msg)
}

func (c *client) handle(req request) {
	switch req.Type {
	case "circuitRead":
		if !c.subscribe(req.scope(), "") {
			c.error(req, "unavailable")
		}
	case "circuitRunStart":
		if !requestIDOK(req.RequestID) || !req.scope().valid() {
			c.error(req, "invalid_run")
			return
		}
		c.run = &run{scope: req.scope(), nonce: randomID(24), issued: c.srv.clock()}
		c.send(map[string]any{
			"type": "circuitRun", "requestId": req.RequestID,
			"track": req.Track, "car": req.Car, "nonce": c.run.nonce,
		})
	case "circuitInsert":
		c.insert(req)
	default:
		c.error(req, "invalid_message")
	}
}

func (c *client) insert(req request) {
	req.Tag = strings.ToUpper(req.Tag)
	req.Country = strings.ToLower(req.Country)
	if !requestIDOK(req.RequestID) || !req.scoreOK() {
		c.ack(req, false, "invalid_score")
		return
	}
	if prev := c.receipt; prev != nil && prev.id == req.RequestID && prev.nonce == req.Nonce && prev.scope == req.scope() {
		c.ack(req, true, "")
		return
	}
	now := c.srv.clock()
	if run := c.run; run == nil || run.scope != req.scope() || run.nonce != req.Nonce ||
		now.Sub(run.issued) > maxRunAge || now.Sub(run.issued)+3*time.Second < time.Duration(req.Duration)*time.Millisecond {
		c.ack(req, false, "invalid_run")
		return
	}
	day, reset := raceDay(now)
	result := score{
		scope: req.scope(), Day: day, Visitor: c.visitor, Tag: req.Tag, Country: req.Country,
		Duration: req.Duration, Splits: req.CheckpointTiming,
	}
	c.srv.resultsMu.Lock()
	defer c.srv.resultsMu.Unlock()
	ctx, cancel := context.WithTimeout(c.ctx, 3*time.Second)
	defer cancel()
	if err := c.srv.store.insert(ctx, result); err != nil {
		c.ack(req, false, "unavailable")
		return
	}
	c.receipt = &receipt{id: req.RequestID, nonce: req.Nonce, scope: req.scope()}
	c.run = nil
	c.ack(req, true, "")
	rows, err := c.srv.store.top(ctx, result.Track, day)
	if err == nil && day == currentDay(c.srv.clock()) {
		c.srv.publish(result.Track, reset, rows)
	}
}

func currentDay(now time.Time) string {
	day, _ := raceDay(now)
	return day
}

func (s *raceServer) publish(track string, reset int64, rows []row) {
	s.mu.Lock()
	targets := make(map[*client]scope)
	for c, group := range s.clients {
		if group.Track == track {
			targets[c] = group
		}
	}
	s.mu.Unlock()
	// Same standings for the track; retain the connection's car in the
	// routing envelope for browser compatibility, not in the ranked rows.
	packets := make(map[scope][]byte)
	for c, group := range targets {
		p, ok := packets[group]
		if !ok {
			var err error
			p, err = msgpack.Marshal(rowsPacket("circuitUpdate", group, reset, rows))
			if err != nil {
				continue
			}
			packets[group] = p
		}
		c.enqueue(p)
	}
}

func (s *raceServer) updateDay(ctx context.Context) {
	s.resultsMu.Lock()
	defer s.resultsMu.Unlock()
	day, reset := raceDay(s.clock())
	read, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	rows, err := s.store.top(read, trackID, day)
	if err == nil {
		s.publish(trackID, reset, rows)
	}
}

func (s *raceServer) rollover(ctx context.Context) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	day := currentDay(s.clock())
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if next := currentDay(s.clock()); day != next {
				day = next
				s.updateDay(ctx)
			}
		}
	}
}

func (s *raceServer) handler() http.Handler {
	mux := http.NewServeMux()
	for _, prefix := range []string{"", "/api"} {
		mux.HandleFunc("GET "+prefix+"/race", s.race)
		if s.whispers != nil {
			mux.HandleFunc("GET "+prefix+"/whispers", s.whispers.handle)
		}
		mux.HandleFunc("GET "+prefix+"/healthz", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.Write([]byte("ok\n"))
		})
	}
	return mux
}

func (s *raceServer) closeClients() {
	s.mu.Lock()
	var clients []*client
	for c := range s.clients {
		clients = append(clients, c)
	}
	s.mu.Unlock()
	for _, c := range clients {
		if err := c.conn.CloseNow(); err != nil && !errors.Is(err, net.ErrClosed) {
			log.Printf("closing a race connection: %v", err)
		}
	}
}
