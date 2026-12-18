package main

import (
	"encoding/binary"
	"errors"
	"math"
	"strings"
	"unicode"
	"unicode/utf8"
)

const whisperLimit = 30

type whisperRequest struct {
	Type, RequestID, Token, Message, Country string
	Position                                 [3]float64
	hasPosition                              bool
}

func (r whisperRequest) normalize() (whisperRequest, bool) {
	r.Message = strings.TrimSpace(r.Message)
	r.Country = strings.ToLower(r.Country)
	if r.Type != "whispersInsert" || !requestIDOK(r.RequestID) || !countryOK(r.Country) ||
		!r.hasPosition || !utf8.ValidString(r.Message) || utf8.RuneCountInString(r.Message) > 30 || r.Message == "" {
		return r, false
	}
	for _, ch := range r.Message {
		if unicode.IsControl(ch) || unicode.In(ch, unicode.Cf, unicode.Zl, unicode.Zp) || ch == '<' || ch == '>' {
			return r, false
		}
	}
	x, y, z := r.Position[0], r.Position[1], r.Position[2]
	valid := x >= -96 && x <= 96 && y >= -8 && y <= 24 && z >= -96 && z <= 96
	return r, valid
}

func (c *cursor) coordinate() (float64, bool) {
	b := c.take(1)
	if b == nil {
		return 0, false
	}
	switch code := b[0]; {
	case code <= 0x7f || code >= 0xe0:
		return float64(int8(code)), true
	case code >= 0xca && code <= 0xd3:
		width := 1 << ((code - 0xcc) % 4)
		if code == 0xca {
			width = 4
		} else if code == 0xcb {
			width = 8
		}
		raw := c.take(int(width))
		if raw == nil {
			return 0, false
		}
		if code == 0xca {
			return float64(math.Float32frombits(binary.BigEndian.Uint32(raw))), true
		}
		if code == 0xcb {
			return math.Float64frombits(binary.BigEndian.Uint64(raw)), true
		}
		var val uint64
		for _, v := range raw {
			val = val<<8 | uint64(v)
		}
		if code >= 0xd0 && raw[0]&0x80 != 0 {
			shift := 64 - len(raw)*8
			return float64(int64(val<<shift) >> shift), true
		}
		return float64(val), true
	default:
		return 0, false
	}
}

func decodeWhisper(raw []byte) (whisperRequest, error) {
	var r whisperRequest
	invalid := errors.New("invalid whisper packet")
	c := cursor{rest: raw}
	b := c.take(1)
	if len(raw) > maxFrameBytes || b == nil {
		return r, invalid
	}
	n := -1
	if b[0]&0xf0 == 0x80 {
		n = int(b[0] & 0xf)
	} else if b[0] == 0xde || b[0] == 0xdf {
		n = c.count(2 << (b[0] - 0xde))
	}
	if n < 1 || n > 6 {
		return r, invalid
	}
	keys := make(map[string]bool, n)
	for range n {
		b = c.take(1)
		if b == nil {
			return r, invalid
		}
		key := string(c.str(b[0]))
		b = c.take(1)
		if keys[key] || b == nil {
			return r, invalid
		}
		keys[key] = true
		if key == "position" {
			size := -1
			if b[0]&0xf0 == 0x90 {
				size = int(b[0] & 0xf)
			} else if b[0] == 0xdc || b[0] == 0xdd {
				size = c.count(2 << (b[0] - 0xdc))
			}
			if size != 3 {
				return r, invalid
			}
			for i := range r.Position {
				val, ok := c.coordinate()
				if !ok || math.IsNaN(val) || math.IsInf(val, 0) {
					return r, invalid
				}
				r.Position[i] = val
			}
			r.hasPosition = true
			continue
		}
		value := c.str(b[0])
		if value == nil || !utf8.Valid(value) {
			return r, invalid
		}
		switch key {
		case "type":
			r.Type = string(value)
		case "requestId":
			r.RequestID = string(value)
		case "token":
			r.Token = string(value)
		case "message":
			r.Message = string(value)
		case "countryCode":
			r.Country = string(value)
		default:
			return r, invalid
		}
	}
	if len(c.rest) != 0 {
		return r, invalid
	}
	if r.Type == "whispersHello" {
		if keys["requestId"] || keys["position"] || keys["message"] || keys["countryCode"] {
			return r, invalid
		}
	} else if r.Type == "whispersInsert" {
		if keys["token"] {
			return r, invalid
		}
	} else {
		return r, invalid
	}
	return r, nil
}
