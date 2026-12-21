package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"strings"
	"time"

	"github.com/vmihailenco/msgpack/v5"
)

const (
	trackID       = "circuit-main"
	minDuration   = 3500
	maxDuration   = 600000
	splitCount    = 9
	maxFrameBytes = 4096
	maxRunAge     = 10 * time.Minute
)

type request struct {
	Type             string  `msgpack:"type"`
	RequestID        string  `msgpack:"requestId"`
	Token            string  `msgpack:"token"`
	Track            string  `msgpack:"track"`
	Car              string  `msgpack:"car"`
	Nonce            string  `msgpack:"nonce"`
	Tag              string  `msgpack:"tag"`
	Country          string  `msgpack:"countryCode"`
	Duration         int32   `msgpack:"duration"`
	CheckpointTiming []int32 `msgpack:"checkpointTimings"`
}

func (r request) scope() scope { return scope{r.Track, r.Car} }

func (s scope) valid() bool {
	return s.Track == trackID && (s.Car == "xiaomi-su7-ultra" || s.Car == "xiaomi-yu7-2025" || s.Car == "tesla-roadster-2020" || s.Car == "porsche-911-carrera-4s" || s.Car == "xiaomi-vision-gt")
}

func tagOK(value string) bool {
	if len(value) != 3 {
		return false
	}
	for _, c := range value {
		if !(c >= 'A' && c <= 'Z') && !(c >= '0' && c <= '9') {
			return false
		}
	}
	return true
}

func countryOK(value string) bool {
	return value == "" || len(value) == 2 && value[0] >= 'a' && value[0] <= 'z' &&
		value[1] >= 'a' && value[1] <= 'z'
}

func requestIDOK(id string) bool {
	if len(id) == 0 || len(id) > 64 {
		return false
	}
	for _, c := range id {
		if !(c >= 'a' && c <= 'z') && !(c >= 'A' && c <= 'Z') &&
			!(c >= '0' && c <= '9') && c != '_' && c != '-' {
			return false
		}
	}
	return true
}

func (r request) scoreOK() bool {
	if !r.scope().valid() || !tagOK(r.Tag) || !countryOK(r.Country) || r.Duration < minDuration ||
		r.Duration > maxDuration || len(r.CheckpointTiming) != splitCount {
		return false
	}
	var previous int32 = -1
	for _, split := range r.CheckpointTiming {
		if split <= previous || split > r.Duration {
			return false
		}
		previous = split
	}
	return previous == r.Duration
}

var b64 = base64.RawURLEncoding

func randomID(size int) string {
	raw := make([]byte, size)
	// Crypto/rand.Read, as of Go 1.24, either fills the buffer or irrecoverably fails.
	_, _ = rand.Read(raw)
	return b64.EncodeToString(raw)
}

type tokenSigner struct{ key []byte }

func (s tokenSigner) mac(id string) []byte {
	h := hmac.New(sha256.New, s.key)
	h.Write([]byte("cheng-race:v1:" + id))
	return h.Sum(nil)
}

func (s tokenSigner) visitor(token string) (id, signed string) {
	fields := strings.Split(token, ".")
	if len(fields) == 3 && fields[0] == "v1" && len(fields[1]) == 22 && len(fields[2]) == 43 {
		if sig, err := b64.DecodeString(fields[2]); err == nil && hmac.Equal(sig, s.mac(fields[1])) {
			return fields[1], token
		}
	}
	id = randomID(16)
	return id, "v1." + id + "." + b64.EncodeToString(s.mac(id))
}

// Reject excessive claimed collection/string lengths before MsgPack decoding.
// This endpoint only needs one map of short string/int values and an int array.
type cursor struct{ rest []byte }

func (c *cursor) take(n int) []byte {
	if n < 0 || n > len(c.rest) {
		return nil
	}
	value := c.rest[:n]
	c.rest = c.rest[n:]
	return value
}

func (c *cursor) count(n int) int {
	raw := c.take(n)
	if raw == nil {
		return -1
	}
	switch n {
	case 1:
		return int(raw[0])
	case 2:
		return int(binary.BigEndian.Uint16(raw))
	case 4:
		value := binary.BigEndian.Uint32(raw)
		if value > maxFrameBytes {
			return -1
		}
		return int(value)
	}
	return -1
}

func (c *cursor) str(code byte) []byte {
	size := -1
	switch {
	case code&0xe0 == 0xa0:
		size = int(code & 0x1f)
	case code >= 0xd9 && code <= 0xdb:
		size = c.count(1 << (code - 0xd9))
	}
	if size > 256 {
		return nil
	}
	return c.take(size)
}

func (c *cursor) value(code byte, arrays bool) bool {
	switch {
	case code <= 0x7f:
		return true
	case code >= 0xcc && code <= 0xd3:
		raw := c.take(1 << ((code - 0xcc) % 4))
		if raw == nil || (code >= 0xd0 && raw[0]&0x80 != 0) {
			return false
		}
		var n uint64
		for _, b := range raw {
			n = n<<8 | uint64(b)
		}
		return n <= maxDuration
	case arrays && (code&0xf0 == 0x90 || code == 0xdc || code == 0xdd):
		n := int(code & 0xf)
		if code >= 0xdc {
			n = c.count(2 << (code - 0xdc))
		}
		if n < 0 || n > splitCount {
			return false
		}
		for range n {
			b := c.take(1)
			if b == nil || !(b[0] <= 0x7f || b[0] >= 0xcc && b[0] <= 0xd3 || b[0] >= 0xe0) || !c.value(b[0], false) {
				return false
			}
		}
		return true
	default:
		return c.str(code) != nil
	}
}

func decodeRequest(raw []byte) (request, error) {
	packet := request{}
	c := cursor{rest: raw}
	first := c.take(1)
	if first == nil || len(raw) > maxFrameBytes {
		return packet, errors.New("invalid frame")
	}
	n := -1
	switch {
	case first[0]&0xf0 == 0x80:
		n = int(first[0] & 0xf)
	case first[0] == 0xde || first[0] == 0xdf:
		n = c.count(2 << (first[0] - 0xde))
	}
	if n < 1 || n > 12 {
		return packet, errors.New("invalid message")
	}
	keys := make(map[string]bool, n)
	for range n {
		code := c.take(1)
		if code == nil {
			return packet, errors.New("truncated key")
		}
		key := string(c.str(code[0]))
		code = c.take(1)
		if key == "" || keys[key] || code == nil || !c.value(code[0], true) {
			return packet, errors.New("invalid message")
		}
		keys[key] = true
	}
	if len(c.rest) != 0 {
		return packet, errors.New("trailing bytes")
	}
	d := msgpack.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields(true)
	err := d.Decode(&packet)
	return packet, err
}
