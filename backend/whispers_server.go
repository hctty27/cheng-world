package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/vmihailenco/msgpack/v5"
)

type whispersHub struct {
	store   whisperStore
	host    *raceServer
	signer  tokenSigner
	peerKey []byte

	mu      sync.Mutex
	clients map[*whisperClient]struct{}
	last    []byte
}

func newWhispersHub(store whisperStore, host *raceServer, key []byte) *whispersHub {
	h := hmac.New(sha256.New, key)
	h.Write([]byte("cheng-whisper:v1:token"))
	return &whispersHub{store: store, host: host, signer: tokenSigner{h.Sum(nil)}, peerKey: key,
		clients: make(map[*whisperClient]struct{})}
}

type whisperClient struct {
	conn *websocket.Conn
	out  chan []byte
	ctx  context.Context
}

func (c *whisperClient) send(raw []byte) {
	select {
	case c.out <- raw:
	case <-c.ctx.Done():
	default:
		_ = c.conn.CloseNow()
	}
}

func (c *whisperClient) write(cancel context.CancelFunc) {
	defer cancel()
	for {
		select {
		case <-c.ctx.Done():
			return
		case raw := <-c.out:
			ctx, stop := context.WithTimeout(c.ctx, 3*time.Second)
			err := c.conn.Write(ctx, websocket.MessageBinary, raw)
			stop()
			if err != nil {
				return
			}
		}
	}
}

func (h *whispersHub) handle(w http.ResponseWriter, req *http.Request) {
	if !h.host.origins[req.Header.Get("Origin")] {
		http.Error(w, "origin not allowed", http.StatusForbidden)
		return
	}
	peer := h.host.peerAddress(req)
	if !h.host.reserve(peer) {
		http.Error(w, "too many connections", http.StatusTooManyRequests)
		return
	}
	defer h.host.release(peer, nil)
	conn, err := websocket.Accept(w, req, &websocket.AcceptOptions{
		InsecureSkipVerify: true, // Exact origin already checked above.
		CompressionMode:    websocket.CompressionDisabled,
	})
	if err != nil {
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(maxFrameBytes)
	ctx, cancel := context.WithCancel(req.Context())
	defer cancel()
	r, ok := readWhisper(ctx, conn, 8*time.Second)
	if !ok || r.Type != "whispersHello" {
		return
	}
	visitor, token := h.signer.visitor(r.Token)
	c := &whisperClient{conn: conn, out: make(chan []byte, 8), ctx: ctx}
	if !h.subscribe(c, token) {
		_ = conn.Close(websocket.StatusTryAgainLater, "whispers unavailable")
		return
	}
	defer func() {
		h.mu.Lock()
		delete(h.clients, c)
		h.mu.Unlock()
	}()
	go c.write(cancel)
	peerHash := whisperPeerKey(h.peerKey, peer)
	limiter := &client{srv: h.host, credits: messageBurst, last: h.host.clock()}
	for {
		r, ok = readWhisper(ctx, conn, 15*time.Minute)
		if !ok {
			return
		}
		if !limiter.allowMessage() || r.Type != "whispersInsert" {
			_ = conn.Close(websocket.StatusPolicyViolation, "whispers protocol violation")
			return
		}
		r, valid := r.normalize()
		ack := map[string]any{"type": "whispersAck", "requestId": r.RequestID, "ok": false}
		if !valid {
			ack["error"] = "invalid_message"
		} else {
			save, end := context.WithTimeout(ctx, 3*time.Second)
			id, status, code, err := h.store.submitWhisper(save, r, visitor, peerHash)
			end()
			if err != nil {
				code = "unavailable"
			}
			if code != "" {
				ack["error"] = code
			} else {
				ack["ok"], ack["id"], ack["status"] = true, id, status
			}
		}
		raw, _ := msgpack.Marshal(ack)
		c.send(raw)
	}
}

func readWhisper(ctx context.Context, conn *websocket.Conn, timeout time.Duration) (whisperRequest, bool) {
	read, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	mode, raw, err := conn.Read(read)
	if err != nil {
		return whisperRequest{}, false
	}
	if mode != websocket.MessageBinary {
		_ = conn.Close(websocket.StatusUnsupportedData, "expected binary")
		return whisperRequest{}, false
	}
	r, err := decodeWhisper(raw)
	if err != nil {
		_ = conn.Close(websocket.StatusPolicyViolation, "invalid whisper frame")
		return whisperRequest{}, false
	}
	return r, true
}

func (h *whispersHub) subscribe(c *whisperClient, token string) bool {
	// Serialize subscribe and publishes to avoid an out-of-order stale snapshot.
	h.mu.Lock()
	defer h.mu.Unlock()
	read, cancel := context.WithTimeout(c.ctx, 3*time.Second)
	defer cancel()
	list, err := h.store.publicWhispers(read)
	if err != nil {
		return false
	}
	packet, err := msgpack.Marshal(map[string]any{"type": "whispersInit", "token": token, "whispers": list})
	if err != nil {
		return false
	}
	h.clients[c] = struct{}{}
	c.send(packet)
	return true
}

func (h *whispersHub) refresh(ctx context.Context) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.clients) == 0 {
		h.last = nil
		return
	}
	read, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	list, err := h.store.publicWhispers(read)
	if err != nil {
		return
	}
	// Use ordered struct fields for a deterministic byte comparison.
	type snapshot struct {
		Type     string       `msgpack:"type"`
		Whispers []whisperRow `msgpack:"whispers"`
	}
	packet, err := msgpack.Marshal(snapshot{"whispersSnapshot", list})
	if err != nil || bytes.Equal(packet, h.last) {
		return
	}
	h.last = packet
	for c := range h.clients {
		c.send(packet)
	}
}

func (h *whispersHub) poll(ctx context.Context) {
	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			h.refresh(ctx)
		}
	}
}

func (h *whispersHub) close() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		_ = c.conn.CloseNow()
	}
}
